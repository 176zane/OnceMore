// Feed 只接受单击。「更多玩法」本身是唯一的自绘详情入口，不在 Feed 打开菜单。
import { createTap, drawPlay, playLayout, playTap } from '../play.js'
import { session, tick } from '../session.js'

export function createScene() {
  let app
  let layout
  const tap = createTap()

  return {
    mount(next) {
      app = next
      session.openOptions = false
      layout = playLayout(app)
    },
    unmount: tap.cancel,
    cancelPress: tap.cancel,
    onLayout() {
      tap.cancel()
      layout = playLayout(app)
    },
    update(dt) {
      if (session.images && !session.openOptions) tick(dt)
      return true
    },
    onPointer(type, point) {
      if (!session.images || !tap.accept(app, type, point)) return
      return playTap(layout, point, () => 'enter-detail')
    },
    render(ctx) {
      drawPlay(ctx, app, layout)
    },
  }
}
