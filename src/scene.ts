import { duration, tension, type Game } from './game'

type Context = CanvasRenderingContext2D
type Paint = string | CanvasGradient
const tau = Math.PI * 2
const rim = 509
const center = 288
const clamp = (n: number) => Math.max(0, Math.min(1, n))

// 各层沿用设计稿坐标，人物切换表情时不会改变杯口位置。
const files = import.meta.glob<string>('./art/*.webp', {
  eager: true, import: 'default', query: '?url',
})

async function loadImage(name: string) {
  const image = new Image()
  image.src = files[`./art/${name}.webp`]
  await image.decode()
  return image
}

function gradient(c: Context, x: number, y: number, w: number, h: number, colors: string[]) {
  const fill = c.createLinearGradient(x, y, x + w, y + h)
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color))
  return fill
}

function oval(c: Context, x: number, y: number, rx: number, ry: number, color: Paint) {
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, tau)
  c.fillStyle = color
  c.fill()
}

function stroke(c: Context, color: Paint, width = 1) {
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}

// 龙头下的水滴先拉伸再脱离，体积档位 2、3、4 对应肉眼能区分的轮廓。
function droplet(c: Context, x: number, y: number, size: number, stretch: number) {
  c.save()
  c.translate(x, y)
  c.scale(size, size * stretch)
  c.beginPath()
  c.moveTo(0, -2.4)
  c.bezierCurveTo(0.15, -1.1, 1, -0.85, 1, 0)
  c.bezierCurveTo(1, 1.38, -1, 1.38, -1, 0)
  c.bezierCurveTo(-1, -0.85, -0.15, -1.1, 0, -2.4)
  c.fillStyle = gradient(c, -1, 0, 2, 0, ['#448ab4', '#c5f6ff', '#77c9eccc', '#428dbe', '#d0faff'])
  c.fill()
  stroke(c, '#ffffffed', 0.065)
  oval(c, -0.45, -0.23, 0.16, 0.43, '#fff')
  oval(c, 0.28, 0.55, 0.23, 0.12, '#ecffff')
  c.restore()
}

function glass(c: Context, surface: number, bulge: number, impact: number) {
  const edge = gradient(c, 183, 0, 210, 0, [
    '#ffffff', '#66879d', '#f8ffff', '#9db0bb', '#ffffff', '#6b8ea5', '#ffffff',
  ])
  oval(c, 292, 715, 116, 16, '#62381239')
  oval(c, center, 707, 84, 14, '#accad8de')
  stroke(c, edge, 4)
  oval(c, center, rim, 103, 15, '#e6f7ff66')
  stroke(c, edge, 5)

  // 玻璃侧壁与厚底。水体前后各绘制一层高光，保留透明折射感。
  c.beginPath()
  c.moveTo(185, rim)
  c.lineTo(204, 707)
  c.bezierCurveTo(208, 725, 366, 725, 372, 707)
  c.lineTo(391, rim)
  c.fillStyle = '#f0fdff66'
  c.fill()
  stroke(c, edge, 5)
  c.beginPath()
  c.moveTo(192, surface)
  c.lineTo(209, 687)
  c.bezierCurveTo(216, 704, 360, 704, 367, 687)
  c.lineTo(384, surface)
  c.fillStyle = gradient(c, 192, 0, 192, 0, [
    '#397896ee', '#afe3efef', '#5fa4c2ed', '#78b5c9ed', '#a2d2deef', '#518eacfa', '#c9faff',
  ])
  c.fill()
  c.fillStyle = gradient(c, 0, 510, 0, 185, ['#a5edff4d', '#2281b52b', '#e8ffff66'])
  c.fill()
  oval(c, center, 689, 79, 10, '#e5fbff5e')
  stroke(c, '#ffffffaa', 2)
  oval(c, center, surface, 96, 13, '#a6e1f4')
  stroke(c, '#e8ffff', 2)

  // 液面到达杯沿后才画凸面。阻尼波只改变显示，不参与胜负判定。
  if (bulge > 0) {
    c.beginPath()
    c.moveTo(192, surface)
    c.bezierCurveTo(210, surface - bulge * 1.33, 366, surface - bulge * 1.33, 384, surface)
    c.fillStyle = gradient(c, 0, surface - bulge, 0, bulge, ['#ebfcffcc', '#75c5ecd9', '#96d8f4'])
    c.fill()
    stroke(c, '#f4ffff', 3)
    c.beginPath()
    c.moveTo(218, surface - bulge * 0.43)
    c.quadraticCurveTo(235, surface - bulge * 0.75, 267, surface - bulge * 0.82)
    stroke(c, '#ffffffe0', 5)
  }
  if (impact < 480) {
    const p = impact / 480
    oval(c, center, surface - bulge * (1 - p * p), 84 * p, 10 * p, 'transparent')
    stroke(c, `rgba(255,255,255,${1 - p})`, 3)
  }
  c.beginPath()
  c.ellipse(center, rim, 103, 15, 0, 0, Math.PI)
  stroke(c, '#34536b8c', 8)
  stroke(c, edge, 5)
  stroke(c, '#ffffffcc', 1.7)
  for (const [x, dx, width, length] of [[198, 14, 6, 150], [209, 8, 2, 95], [380, -14, 4, 156]]) {
    c.beginPath()
    c.moveTo(x, 526)
    c.lineTo(x + dx, 526 + length)
    stroke(c, gradient(c, x, 526, 0, length, ['#ffffffec', '#ffffff1a', '#ffffffc9']), width)
  }
  oval(c, center, 703, 80, 9, '#ffffff38')
  stroke(c, '#ffffffcc', 2)
}

function spill(c: Context, t: number) {
  // 只用时间和粒子序号计算轨迹，保证低帧率下水花仍连续，不消耗对局随机数。
  for (let i = 0; i < 34; i++) {
    const p = clamp((t - (i % 5) * 45) / 760)
    if (p === 0 || p === 1) continue
    const x = center + (i % 2 ? 1 : -1) * (30 + p * (95 + (i * 43) % 155))
    const y = rim - (170 + (i * 97) % 370) * p * (1 - p) + 220 * p * p
    droplet(c, x, y, 3 + i % 6, 0.68)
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

export async function createScene(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')
  if (!c) throw new Error('浏览器无法启动画布')
  const [bg, left, right, leftWon, rightWon, leftLost, rightLost] = await Promise.all(
    ['kitchen', 'left', 'right', 'left-won', 'right-won', 'left-lost', 'right-lost'].map(loadImage),
  )
  c.scale(2, 2)
  c.lineCap = 'round'
  return (g: Game, time: number) => {
    const result = g.phase === 'result'
    const spilled = g.phase === 'spill' || result
    const t = result ? 1000 : g.elapsed
    const risk = tension(g)
    const wobble = Math.sin(g.sinceImpact / 40) * Math.exp(-g.sinceImpact / 200)
    const shake = g.phase === 'panic' ? 5 : risk ** 3 * 1.6
    const bulge = spilled ? 0 : Math.max(0, risk * (60 + 9 * wobble + shake * Math.sin(time / 20)))
    const surface = rim + (spilled ? 18 : Math.max(0, 100 - g.water) * 2.3)
    c.drawImage(bg, 0, 0)
    const bob = Math.sin(time / 390) * 1.4
    if (spilled && g.player === 0) {
      // 抱头姿势的底边比常态短一截，向下贴齐台面阴影。
      c.drawImage(leftLost, 0, 10)
    } else {
      c.drawImage(spilled ? leftWon : left, 0, bob)
    }
    c.drawImage(spilled ? (g.player === 1 ? rightLost : rightWon) : right, 0, -bob)
    if (spilled) {
      const p = clamp((t - 300) / 500)
      oval(c, center, 720, p * 191, p * 24, '#82c7e293')
      stroke(c, '#e2ffff', 2)
    }
    glass(c, surface, bulge, g.sinceImpact)
    if (spilled) spill(c, t)
    if (g.phase === 'grow' || g.phase === 'fall') {
      const p = g.elapsed / duration(g)
      const falling = g.phase === 'fall'
      const size = (9 + g.drop * 2.6) * (falling ? 1 : 0.38 + 0.62 * p)
      const start = 284 + size * 2.4
      const y = falling ? start + (surface - bulge - start) * p * p : start
      droplet(c, center, y, size, falling ? 0.83 : 1.08)
    }
  }
}
