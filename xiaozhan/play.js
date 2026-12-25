// 两个场景共用对局画面和按钮。更多玩法的去向由各自场景决定。
import { drawButton, drawWorld, hit, roundRect } from './render.js'
import { act, hud, session, toggleSound, unlockAudio } from './session.js'

export function playLayout(app) {
  const footer = app.placeCenteredHitbox({
    width: 282, height: 88, hardMinWidth: 192, preferredY: app.safe.bottom - 68, bottomGap: 24,
  })
  const button = app.placeCenteredHitbox({
    width: 300, height: 88, hardMinWidth: 164, preferredY: footer.cy - 136,
    bottomGap: app.safe.bottom - footer.y + 48,
  })
  const top = app.safe.top + 30
  return {
    top,
    stageTop: top + 68,
    stageBottom: button.y - 17,
    visibleWidth: app.visibleWidth,
    action: { x: button.x, y: button.y, w: button.width, h: button.height },
    options: { x: footer.x, y: footer.y, w: footer.width - 96, h: 88 },
    sound: { x: footer.x + footer.width - 88, y: footer.y, w: 88, h: 88 },
  }
}

// 整个手势都在安全区才认作一次点击。即便滑出后原路返回也不能触发关水。
export function createTap() {
  let down = null
  return {
    cancel() { down = null },
    accept(app, type, point) {
      if (type === 'pointercancel' || !app.isPointInteractive(point)) {
        down = null
        return false
      }
      if (type === 'pointerdown') {
        down = { ...point, time: performance.now() }
        return false
      }
      if (!down) return false
      if (Math.hypot(point.x - down.x, point.y - down.y) > 22 || performance.now() - down.time > 650) {
        down = null
        return false
      }
      if (type !== 'pointerup') return false
      down = null
      return true
    },
  }
}

export function playTap(layout, point, more) {
  // 第一次点按先解锁音频，再处理关水、菜单或喇叭。默认开声也要等这一下。
  unlockAudio()
  if (hit(layout.sound, point)) return toggleSound()
  if (hit(layout.options, point)) return more()
  // 仍可轻触场景关水，但交接、重开必须点明确按钮以免误操作。
  const phase = session.game.phase
  if (hud().enabled && (hit(layout.action, point) || ['grow', 'fall', 'absorb'].includes(phase))) act()
}

export function pill(c, x, y, w, h, fill, border, radius = h / 2) {
  roundRect(c, x, y, w, h, radius)
  c.fillStyle = fill
  c.fill()
  if (border) {
    c.strokeStyle = border
    c.lineWidth = 2.5
    c.stroke()
  }
}

export function text(c, font, label, x, y, size, width, color = '#65351e') {
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = color
  c.font = '800 ' + size + 'px ' + font
  const measured = c.measureText(label).width
  if (measured > width) c.font = '800 ' + Math.floor(size * width / measured) + 'px ' + font
  c.fillText(label, x, y)
}

function footer(c, font, { options, sound }) {
  const cy = sound.y + 44
  const cx = sound.x + 44
  const mx = options.x + options.w / 2
  // 保留原版奶油色小胶囊和圆形喇叭，触摸区域独立扩至至少 88 高。
  for (const [x, w] of [[mx, options.w], [cx, 64]]) {
    pill(c, x - w / 2, cy - 27, w, 64, '#85411a42')
    const active = x === cx && session.soundOn
    pill(c, x - w / 2, cy - 32, w, 64, active ? '#ffce8a' : '#fff3da', '#fffaf0')
  }
  const showIcon = options.w >= 146
  text(c, font, '更多玩法', mx + (showIcon ? 18 : 0), cy, 24, options.w - (showIcon ? 55 : 12))
  c.lineWidth = 3
  c.strokeStyle = '#66371e'
  c.lineJoin = 'round'
  if (showIcon) {
    const x = mx - 56
    for (const offset of [-7, 7]) {
      c.beginPath()
      c.moveTo(x - 13, cy + offset)
      c.lineTo(x + 13, cy + offset)
      c.stroke()
      c.beginPath()
      c.arc(x + offset * 0.65, cy + offset, 3.5, 0, Math.PI * 2)
      c.fillStyle = '#fff3da'
      c.fill()
      c.stroke()
    }
  }
  c.beginPath()
  c.moveTo(cx - 14, cy - 5)
  c.lineTo(cx - 8, cy - 5)
  c.lineTo(cx, cy - 12)
  c.lineTo(cx, cy + 12)
  c.lineTo(cx - 8, cy + 5)
  c.lineTo(cx - 14, cy + 5)
  c.closePath()
  if (session.soundOn) {
    for (const r of [8, 15]) {
      c.moveTo(cx + r * 0.7, cy - r * 0.7)
      c.quadraticCurveTo(cx + r * 1.4, cy, cx + r * 0.7, cy + r * 0.7)
    }
  } else {
    c.moveTo(cx + 6, cy - 4)
    c.lineTo(cx + 14, cy + 4)
    c.moveTo(cx + 14, cy - 4)
    c.lineTo(cx + 6, cy + 4)
  }
  c.stroke()
}

function turnBubble(c, app, layout, label) {
  const y = layout.stageTop + 35
  const band = app.centeredBand(y - 26, y + 40)
  const side = session.game.player === 0 ? -1 : 1
  const cx = band.cx + side * Math.max(0, Math.min(layout.visibleWidth * 0.265, band.width / 2 - 75))
  const color = side < 0 ? '#ff6536' : '#e85470'
  pill(c, cx - 69, y - 26, 138, 52, color, '#fff8e9')
  c.beginPath()
  c.moveTo(cx - 11, y + 25)
  c.lineTo(cx, y + 36)
  c.lineTo(cx + 11, y + 25)
  c.fill()
  c.stroke()
  text(c, app.font, label, cx, y, 26, 122, '#ffffff')
}

export function drawPlay(c, app, layout) {
  app.applyDesignTransform(c)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  if (!session.images) return
  drawWorld(c, session.game, session.time, session.images, layout)
  const view = hud()
  const { top, action } = layout
  const band = app.centeredBand(top - 28, top + 69)
  const size = Math.min(45, (band.width - 22) / view.title.length)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '900 ' + size + 'px ' + app.font
  c.lineWidth = 9
  c.strokeStyle = '#863215'
  c.strokeText(view.title, band.cx, top + 4)
  c.strokeStyle = '#aa421b'
  c.strokeText(view.title, band.cx, top)
  c.fillStyle = '#fffaf0'
  c.fillText(view.title, band.cx, top)
  const scoreW = Math.min(236, band.width)
  pill(c, band.cx - scoreW / 2, top + 32, scoreW, 36, '#fff4da')
  text(c, app.font, view.score, band.cx, top + 50, 21, scoreW - 18)
  if (!['result', 'spill'].includes(session.game.phase)) turnBubble(c, app, layout, view.turn)
  drawButton(c, action, view.action, app.font, view.enabled)
  const tipY = action.y + action.h + 26
  const tip = app.centeredBand(tipY - 14, tipY + 14)
  text(c, app.font, view.tip, tip.cx, tipY + 2, 21, tip.width - 8, '#fff4dc')
  text(c, app.font, view.tip, tip.cx, tipY, 21, tip.width - 8)
  footer(c, app.font, layout)
}
