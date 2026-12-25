// 按原版 576×1024 坐标绘制厨房、角色、玻璃杯和水面。UI 由场景另行绘制。
import { duration, hangingVolume, MAX_DROP, RIM_LEVEL, tension } from './game.js'

const tau = Math.PI * 2
const rim = 509
const center = 288
const clamp = (n) => Math.max(0, Math.min(1, n))

function gradient(c, x, y, w, h, colors) {
  const fill = c.createLinearGradient(x, y, x + w, y + h)
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color))
  return fill
}

function oval(c, x, y, rx, ry, color) {
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, tau)
  c.fillStyle = color
  c.fill()
}

function stroke(c, color, width = 1) {
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}

// 只合成杯内局部区域，不读取宿主的变换矩阵。以双倍精度保留弧顶边缘。
const BAKE_W = 208
const BAKE_H = 284
const BAKE_X = 184
const BAKE_Y = 424
let bakeCanvas = null
let bakeCtx = null
let dropSprite = null
let offscreenFailed = false

function fillGradientDirect(target, drawPath, colors, x, y, w, h) {
  drawPath(target)
  target.globalAlpha = 1
  target.fillStyle = gradient(target, x, y, w, h, colors)
  target.fill()
}

function isolatedGradientFill(target, drawPath, colors, x, y, w, h) {
  if (offscreenFailed) return fillGradientDirect(target, drawPath, colors, x, y, w, h)
  try {
    if (!bakeCanvas) {
      bakeCanvas = document.createElement('canvas')
      bakeCanvas.width = BAKE_W * 2
      bakeCanvas.height = BAKE_H * 2
      bakeCtx = bakeCanvas.getContext('2d')
      if (!bakeCtx) throw new Error('水面画布不可用')
      bakeCtx.setTransform(2, 0, 0, 2, -BAKE_X * 2, -BAKE_Y * 2)
    }
    bakeCtx.clearRect(BAKE_X, BAKE_Y, BAKE_W, BAKE_H)
    fillGradientDirect(bakeCtx, drawPath, colors, x, y, w, h)
    target.drawImage(bakeCanvas, BAKE_X, BAKE_Y, BAKE_W, BAKE_H)
  } catch (error) {
    offscreenFailed = true
    console.warn('[绘制] 离屏渐变失败，改回直接填充', error)
    fillGradientDirect(target, drawPath, colors, x, y, w, h)
  }
}

function dropletPath(c) {
  c.beginPath()
  c.moveTo(0, -2.4)
  c.bezierCurveTo(0.08, -1.15, 1, -0.96, 1, 0)
  c.bezierCurveTo(1, 1.34, -1, 1.34, -1, 0)
  c.bezierCurveTo(-1, -0.96, -0.08, -1.15, 0, -2.4)
  c.closePath()
}

function waterPath(surface) {
  return function (c) {
    c.beginPath()
    c.moveTo(192, surface)
    c.lineTo(209, 687)
    c.bezierCurveTo(216, 704, 360, 704, 367, 687)
    c.lineTo(384, surface)
  }
}

function paintDrop(c) {
  // 玻璃蓝的背光轮廓包住浅青色透光区。尖端仍在 -2.4，晃动时不会离开出水口。
  fillGradientDirect(c, dropletPath,
    ['#cbfaff', '#63dafa', '#239ee8', '#1268bd', '#54cafa'], -0.78, -1.1, 1.52, 1.98)
  stroke(c, '#327bb6c9', 0.15)
  stroke(c, '#ecffff', 0.085)

  // 底部的弯月形折射和左上方的窗光一起强调水珠的球面，缩小后仍能看清。
  c.beginPath()
  c.moveTo(-0.88, 0.08)
  c.bezierCurveTo(-0.6, 0.71, 0.49, 0.71, 0.85, -0.12)
  c.bezierCurveTo(0.92, 1.04, -0.72, 1.27, -0.88, 0.08)
  c.fillStyle = gradient(c, 0, 0.06, 0, 0.82, ['#26c8ff', '#63f2ff', '#ecffff'])
  c.fill()
  c.beginPath()
  c.ellipse(-0.41, -0.42, 0.18, 0.39, 0.47, 0, tau)
  c.fillStyle = '#ffffff'
  c.fill()
  oval(c, -0.61, 0.12, 0.088, 0.088, '#f4ffff')
  oval(c, 0.43, 0.34, 0.13, 0.085, '#ffffff')
  c.beginPath()
  c.moveTo(0.26, -1.05)
  c.quadraticCurveTo(0.73, -0.59, 0.76, -0.23)
  stroke(c, '#c0faffbc', 0.07)
}

// 所有水滴共享一张小贴图。溢出时即使同时画出几十颗水珠，也不进行全屏拷贝。
function droplet(c, x, y, size, stretch) {
  if (size < 0.05) return
  if (!offscreenFailed) {
    try {
      if (!dropSprite) {
        dropSprite = document.createElement('canvas')
        dropSprite.width = 96
        dropSprite.height = 152
        const ctx = dropSprite.getContext('2d')
        if (!ctx) throw new Error('水滴画布不可用')
        ctx.setTransform(40, 0, 0, 40, 48, 102)
        paintDrop(ctx)
      }
      c.drawImage(dropSprite, x - 1.2 * size, y - 2.55 * size * stretch,
        2.4 * size, 3.8 * size * stretch)
      return
    } catch (error) {
      offscreenFailed = true
      console.warn('[绘制] 水滴缓存不可用，使用路径绘制', error)
    }
  }
  c.save()
  c.translate(x, y)
  c.scale(size, size * stretch)
  paintDrop(c)
  c.restore()
}

// 水位仍由实际体积驱动。杯壁的折射沿横向分层，深度色沿纵向变化。
function drawWater(c, surface, bulge, impact) {
  isolatedGradientFill(c, waterPath(surface), [
    '#2476b7ee', '#80dfffef', '#45baf3ed', '#4abcf1ee', '#57caffed', '#349fe7ed', '#197cc8ed', '#96edff',
  ], 192, 0, 192, 0)
  isolatedGradientFill(c, waterPath(surface),
    ['#d3ffffa8', '#57dcff35', '#166ac441', '#45d9ff60', '#b4fffacc'], 0, surface, 0, 700 - surface)

  // 厚杯底把桌面和窗光折成两道浅弧。少量大小不一的气泡仅作透视参照。
  oval(c, center, 688, 77, 10, '#ccffff68')
  stroke(c, '#edffffbc', 2)
  for (const [x, y, r] of [[238, 607, 6], [249, 590, 3], [336, 648, 4.5], [345, 636, 2.5]]) {
    oval(c, x, y, r, r, '#1178c82b')
    stroke(c, '#d5ffffaa', 1.4)
    oval(c, x - r * 0.3, y - r * 0.34, r * 0.32, r * 0.24, '#ffffff')
  }
  // 与水体共用局部画布，避免原生 Canvas 把气泡的透明度继承到渐变水面。
  const surfacePath = (ctx) => {
    ctx.beginPath()
    ctx.ellipse(center, surface, 96, 13, 0, 0, tau)
  }
  isolatedGradientFill(c, surfacePath, ['#52b6ec', '#9ef7ff', '#deffff'], 0, surface - 13, 0, 26)
  surfacePath(c)
  stroke(c, '#efffff', 2.5)
  if (bulge > 0) {
    const cap = function (ctx) {
      ctx.beginPath()
      ctx.moveTo(192, surface)
      ctx.bezierCurveTo(210, surface - bulge * 1.33, 366, surface - bulge * 1.33, 384, surface)
    }
    isolatedGradientFill(c, cap, ['#e8ffff', '#72dfff', '#36aff1', '#9eefff'], 0, surface - bulge, 0, bulge)
    cap(c)
    stroke(c, '#f4ffff', 3)
    c.beginPath()
    c.moveTo(218, surface - bulge * 0.43)
    c.quadraticCurveTo(235, surface - bulge * 0.75, 267, surface - bulge * 0.82)
    stroke(c, '#ffffffe0', 5)
  }
  // 入水后波纹沿弧面向外扩散，外环先淡出；避开杯口前缘，保持水位可读。
  for (const delay of [0, 115]) {
    const p = (impact - delay) / 480
    if (p <= 0 || p >= 1) continue
    c.beginPath()
    c.ellipse(center, surface - bulge * (1 - p * p), 86 * p, 11 * p, 0, 0, tau)
    stroke(c, 'rgba(255,255,255,' + (1 - p) + ')', 4 - 2 * p)
  }
}

function glass(c, surface, bulge, impact) {
  c.globalAlpha = 1
  const edge = gradient(c, 183, 0, 210, 0, [
    '#f4ffff', '#76aed0', '#fffdf1', '#b8e2f4', '#ffffff', '#679cc0', '#f3ffff',
  ])
  // 从后往前绘制：接触阴影、后沿与透明杯身、水、前壁的窗光和杯唇。
  oval(c, 299, 716, 112, 15, '#7e40172b')
  oval(c, 290, 714, 91, 12, '#68361f40')
  oval(c, center, 706, 84, 15, '#83bad4cc')
  stroke(c, edge, 5)
  oval(c, center, rim, 103, 15, '#e6f7ff66')
  stroke(c, '#426888af', 9)
  stroke(c, edge, 6)
  stroke(c, '#ffffffef', 2)
  c.beginPath()
  c.moveTo(185, rim)
  c.lineTo(204, 704)
  c.bezierCurveTo(208, 727, 368, 727, 372, 704)
  c.lineTo(391, rim)
  c.fillStyle = '#e0faff66'
  c.fill()
  stroke(c, '#49759296', 8)
  stroke(c, edge, 5)
  drawWater(c, surface, bulge, impact)

  // 左侧宽亮斑与右侧细反光并不对称，方向与厨房左边的窗户一致。
  c.beginPath()
  c.moveTo(202, 538)
  c.quadraticCurveTo(222, 544, 234, 543)
  c.lineTo(244, 673)
  c.quadraticCurveTo(233, 677, 216, 669)
  c.closePath()
  c.fillStyle = '#ffffff38'
  c.fill()
  for (const [x, dx, width, length] of [[200, 13, 6, 142], [210, 5, 3, 59], [376, -14, 5, 148]]) {
    c.beginPath()
    c.moveTo(x, 531)
    c.lineTo(x + dx, 531 + length)
    stroke(c, gradient(c, x, 531, 0, length, ['#fffffffa', '#ffffff33', '#ffffffc9']), width)
  }
  oval(c, center, 703, 80, 10, '#e0ffff52')
  stroke(c, '#ffffffce', 2.5)
  c.beginPath()
  c.ellipse(center, rim, 103, 15, 0, 0, Math.PI)
  stroke(c, '#285c8799', 10)
  stroke(c, edge, 7)
  stroke(c, '#ffffffde', 2)
  c.beginPath()
  c.ellipse(center, rim, 103, 15, 0, 2.04, 2.76)
  stroke(c, '#ffffff', 5)
  oval(c, 207, 519, 5, 3, '#fffeeb')
}

function spill(c, t) {
  for (let i = 0; i < 34; i++) {
    const p = clamp((t - (i % 5) * 45) / 760)
    if (p === 0 || p === 1) continue
    const x = center + (i % 2 ? 1 : -1) * (30 + p * (95 + (i * 43) % 155))
    const y = rim - (170 + (i * 97) % 370) * p * (1 - p) + 220 * p * p
    droplet(c, x, y, 3 + (i % 6), 0.68)
  }
  for (const side of [-1, 1]) {
    const end = clamp(t / 350)
    const x = center + side * 94
    c.beginPath()
    c.moveTo(x, rim)
    c.bezierCurveTo(x + side * 30, rim + 25, x - side * 21, rim + 100 * end, x + side * 4, rim + 207 * end)
    stroke(c, '#7dc8edbd', 14)
    stroke(c, '#f8ffffdf', 3)
  }
}

function drawTapDrop(c, g, outlet, waterY, scale) {
  if (!['grow', 'sway', 'retract', 'fall'].includes(g.phase)) return
  const progress = g.elapsed / duration(g)
  const amount = hangingVolume(g) / MAX_DROP
  const radius = (5 + 21 * Math.sqrt(amount)) * scale
  if (g.phase === 'fall') {
    // 脱离后由水滴状逐渐变圆，底端恰好在触水时抵达水面。
    const stretch = 1 - 0.35 * Math.sin(progress * Math.PI / 2)
    const start = outlet + radius * 2.4
    const end = waterY - radius * stretch
    droplet(c, center, start + (end - start) * progress ** 2, radius, stretch)
    return
  }
  // 以出水口为摆轴，尖端始终贴紧龙头；直到摇摆结束才知道会落下还是收回。
  const swing = g.phase === 'sway' ? Math.sin(progress * Math.PI * 5) * (1 - progress * 0.65) : 0
  const size = radius * (g.phase === 'retract' ? 1 - progress ** 2 : 1)
  const stretch = 1 + Math.abs(swing) * 0.09
  c.save()
  c.translate(center, outlet)
  c.rotate(swing * 0.44)
  droplet(c, 0, 2.4 * size * stretch, size, stretch)
  c.restore()
}

function portrait(c, image, x, baseline, height) {
  const w = height * image.width / image.height
  oval(c, x, baseline - 3, w * 0.49, 8, '#71390e36')
  oval(c, x, baseline - 4, w * 0.42, 5, '#70330e46')
  c.drawImage(image, x - w / 2, baseline - height, w, height)
}

export function drawWorld(c, g, time, images, layout) {
  const result = g.phase === 'result'
  const spilled = g.phase === 'spill' || result
  const t = result ? 1000 : g.elapsed
  const risk = tension(g)
  const wobble = Math.sin(g.sinceImpact / 40) * Math.exp(-g.sinceImpact / 200)
  const shake = g.phase === 'panic' ? 5 : risk ** 3 * 1.6
  const bulge = spilled ? 0 : Math.max(0, risk * (60 + 9 * wobble + shake * Math.sin(time / 20)))
  const surface = rim + (spilled ? 18 : Math.max(0, RIM_LEVEL - g.water) * 0.23)
  const { stageTop, stageBottom, visibleWidth } = layout
  const scale = Math.min(1, (stageBottom - stageTop) / 485)
  const table = stageBottom - 72 * scale
  const outlet = stageTop + 111 * scale
  // 标题上方和桌面允许延展，龙头及角色按比例绘制，不被手机长宽比拉长。
  const k = images.kitchen
  const seam = outlet - 133 * scale
  const tapEnd = outlet + 26 * scale
  c.drawImage(k, 0, 0, k.width, 188, 0, 0, 576, seam + 1)
  c.drawImage(k, 0, 188, k.width, 199, 0, seam, 576, tapEnd - seam + 1)
  c.drawImage(k, 0, 387, k.width, 417, 0, tapEnd, 576, table - tapEnd + 1)
  c.drawImage(k, 0, 804, k.width, k.height - 804, 0, table, 576, 1024 - table)
  const tense = ['sway', 'retract', 'panic'].includes(g.phase) || risk > 0.67
  const face = i => spilled ? (g.player === i ? '-lost' : '-won') : tense ? '-tense' : ''
  const bounce = spilled ? Math.sin(Math.min(t / 440, 1) * Math.PI) * 14 : Math.sin(time / 445) * 1.6
  // 长屏详情的可用高度比宽度增长更快。按可见宽度限制杯口和人物间距，
  // 否则放大的玻璃杯会挡住眼睛，临近溢出时尤其看不清表情。
  const cupScale = Math.min(scale, visibleWidth / 665)
  const height = Math.min(345 * scale, visibleWidth * 0.65)
  const offset = Math.max(visibleWidth * 0.258, height * 0.425)
  portrait(c, images['left' + face(0)], center - offset, table + 12, height + bounce)
  portrait(c, images['right' + face(1)], center + offset, table + 12, height * 0.94 + (spilled ? bounce : -bounce))
  c.save()
  c.translate(center, stageBottom)
  c.scale(cupScale, cupScale)
  c.translate(-center, -730)
  if (spilled) {
    const p = clamp((t - 300) / 500)
    oval(c, center, 720, p * 191, p * 24, '#82c7e293')
    stroke(c, '#e2ffff', 2)
  }
  glass(c, surface, bulge, g.sinceImpact)
  if (spilled) spill(c, t)
  c.restore()
  drawTapDrop(c, g, outlet, stageBottom + (surface - bulge - 730) * cupScale, scale)
}

export function roundRect(c, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  c.beginPath()
  c.moveTo(x + radius, y)
  c.arcTo(x + w, y, x + w, y + h, radius)
  c.arcTo(x + w, y + h, x, y + h, radius)
  c.arcTo(x, y + h, x, y, radius)
  c.arcTo(x, y, x + w, y, radius)
  c.closePath()
}

export function drawButton(c, rect, label, font, enabled = true) {
  const { x, y, w, h } = rect
  const faceHeight = h - 6
  roundRect(c, x, y + 7, w, faceHeight, faceHeight / 2)
  c.fillStyle = enabled ? '#b94621' : '#a7612d'
  c.fill()
  roundRect(c, x, y, w, faceHeight, faceHeight / 2)
  c.fillStyle = gradient(c, 0, y, 0, h, enabled
    ? ['#ffb480', '#ff743d', '#ff592c', '#f8421b'] : ['#ffbf79', '#e47a30'])
  c.fill()
  stroke(c, '#fff2cc', 3.5)
  c.font = '900 ' + Math.min(38, (w - 32) / label.length) + 'px ' + font
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  // 只按橙色正面居中，不将下面的立体阴影计入高度。支持字形边界时，
  // 再校正中文字体上下留白；只返回 width 的移动端沿用 middle 基线。
  const metrics = c.measureText(label)
  const offsetY = (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
  const cx = x + w / 2
  const cy = y + faceHeight / 2 + (Number.isFinite(offsetY) ? offsetY : 0)
  c.fillStyle = '#bd461e'
  c.fillText(label, cx, cy + 2)
  c.fillStyle = '#fffdf4'
  c.fillText(label, cx, cy)
}

export function hit(rect, point) {
  return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h
}
