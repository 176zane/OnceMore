import { drawButton, hit } from '../render.js'
import { createTap, drawPlay, pill, playLayout, playTap, text } from '../play.js'
import { TASKS, session, startRound, tick, unlockAudio } from '../session.js'

// 整张菜单作为一个安全区块定位，子项绘制和命中共用同一批矩形。
function menuLayout(app) {
  const bounds = app.box || app.safe
  const w = Math.min(430, bounds.right - bounds.left - 8)
  const h = Math.min(686, bounds.bottom - bounds.top - 8)
  const x = (bounds.left + bounds.right - w) / 2
  const y = (bounds.top + bounds.bottom - h) / 2
  const gap = 10
  const cellW = (w - 50) / 2
  const rowH = (h - 224) / 5
  const choices = ['挑战 AI', '双人同屏', ...TASKS].map((label, i) => {
    const row = Math.floor(i / 2)
    return {
      label, x: x + 20 + (i % 2) * (cellW + gap), w: cellW, h: rowH,
      y: y + 101 + row * (rowH + gap) + (row ? 69 : 0),
    }
  })
  return {
    x, y, w, h, choices,
    close: { x: x + w - 88, y, w: 88, h: 88 },
    start: { x: x + 20, y: y + h - rowH - 12, w: w - 40, h: rowH },
  }
}

function drawMenu(c, app, menu, selection) {
  const { x, y, w, h, choices, close, start } = menu
  const cx = x + w / 2
  const font = app.font
  c.fillStyle = '#35180880'
  c.fillRect(0, 0, app.W, app.H)
  pill(c, x, y, w, h, '#fff6de', '#fffdf2', 34)
  text(c, font, '再来一滴', cx, y + 36, 36, w - 142, '#b5411a')
  text(c, font, `连胜 ${session.stats.streak}   ·   最佳 ${session.stats.best}`, cx, y + 76, 19, w - 112)
  pill(c, close.x + 20, close.y + 16, 50, 50, '#ffebcb')
  text(c, font, '×', close.x + 45, close.y + 41, 34, 45)
  const rule = selection.mode === 'duo' ? '轮流接水，三局两胜，黄方先手' : '单击停水，悬着的水滴可能会掉'
  text(c, font, rule, cx, choices[0].y + choices[0].h + 21, 19, w - 36)
  text(c, font, '输了就去…', cx, choices[2].y - 22, 22, w - 40)
  choices.forEach((box, i) => {
    const selected = i < 2 ? selection.mode === (i ? 'duo' : 'solo') : selection.task === box.label
    pill(c, box.x, box.y, box.w, box.h, selected ? '#ffe1bd' : '#fffdf6',
      selected ? '#f47040' : '#eed4b2', 19)
    text(c, font, box.label, box.x + box.w / 2, box.y + box.h / 2,
      i < 2 ? 25 : 23, box.w - 10, selected ? '#a4300b' : '#65351e')
  })
  drawButton(c, start, '开始新挑战', font)
}

export function createScene() {
  const tap = createTap()
  let app, layout, menu
  let selection = null

  function relayout() {
    tap.cancel()
    layout = playLayout(app)
    menu = menuLayout(app)
  }

  function openMenu() {
    // 只暂存选项。关闭或返回 Feed 时不会丢失刚才那滴水，也不会改变本局家务。
    selection = { mode: session.game.mode, task: session.task }
  }

  return {
    mount(next) {
      app = next
      relayout()
      if (session.openOptions) openMenu()
      session.openOptions = false
    },
    unmount: tap.cancel,
    cancelPress: tap.cancel,
    onLayout: relayout,
    update(dt) {
      if (selection) return false
      if (session.images) tick(dt)
      return true
    },
    onPointer(type, point) {
      if (!session.images || !tap.accept(app, type, point)) return
      // 选单里的点按同样算第一次手势，避免开局后第一滴水仍被平台静音拦住。
      unlockAudio()
      // 选单打开期间暂停帧循环，选中、关闭和开局均需主动唤醒重绘。
      app.invalidate()
      if (!selection) return playTap(layout, point, openMenu)
      if (hit(menu.close, point)) {
        selection = null
      } else if (hit(menu.start, point)) {
        session.task = selection.task
        startRound(selection.mode)
        selection = null
      } else {
        const i = menu.choices.findIndex(box => hit(box, point))
        if (i < 0) return
        if (i < 2) selection.mode = i === 0 ? 'solo' : 'duo'
        else selection.task = TASKS[i - 2]
      }
    },
    render(ctx) {
      drawPlay(ctx, app, layout)
      if (selection) drawMenu(ctx, app, menu, selection)
    },
  }
}
