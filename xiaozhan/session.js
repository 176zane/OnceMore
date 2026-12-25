// Feed 和详情页共用同一局进度。切场景不重开，除非玩家明确开始新挑战。
import { advance, createGame, finished, isAI, nextRound, ready, record, stop, tension } from './game.js'
import { createCloudProgress } from './cloud-progress.js'

export const TASKS = ['洗碗', '遛狗', '买奶茶', '倒垃圾', '按摩十分钟', '请吃饭']

export const session = {
  game: createGame('solo'),
  task: TASKS[0],
  stats: { streak: 0, best: 0 },
  demo: true,
  demoTime: 0,
  time: 0,
  images: null,
  recorded: false,
  // 默认开声。喇叭只负责关掉或重新打开，关水、重开、切页都不改这个偏好。
  soundOn: true,
  soundError: false,
  // 平台要求第一次点按之后才能出声。未解锁前即使默认开声也不播放。
  audioUnlocked: false,
  // Feed 不展示业务弹窗。这枚一次性标记只在点“更多玩法”切入详情时消费。
  openOptions: false,
}

const cloud = createCloudProgress(
  () => ({ streak: session.stats.streak, best: session.stats.best }),
  (data) => {
    if (!Number.isSafeInteger(data?.streak) || !Number.isSafeInteger(data?.best)) {
      throw new Error('云存档格式无效')
    }
    if (data.streak < 0 || data.best < data.streak) throw new Error('云存档数值无效')
    session.stats = {
      streak: Math.max(session.stats.streak, data.streak),
      best: Math.max(session.stats.best, data.best),
    }
  },
)

export function startCloud() {
  return cloud.start()
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('素材加载失败：' + src))
    image.src = src
  })
}

export async function loadImages() {
  if (session.images) return session.images
  const names = ['kitchen', 'left', 'right', 'left-tense', 'right-tense',
    'left-won', 'right-won', 'left-lost', 'right-lost']
  const loaded = await Promise.all(names.map((name) => loadImage('assets/' + name + '.png')))
  session.images = Object.fromEntries(names.map((name, i) => [name, loaded[i]]))
  return session.images
}

const clips = {}

function soundFailed(error) {
  session.soundOn = false
  session.soundError = true
  console.warn('[音效] 播放失败，可点击喇叭重试', error)
}

// 任意一次有效点按都算作用户手势，之后落水和溢出才能按默认开声播放。
export function unlockAudio() {
  session.audioUnlocked = true
}

function playClip(src) {
  if (!session.soundOn || !session.audioUnlocked) return
  try {
    // 复用同一条音轨，避免每次落水都新建播放器。
    if (!clips[src]) {
      const player = dy.createInnerAudioContext()
      player.onError?.(soundFailed)
      player.src = src
      clips[src] = player
    }
    const audio = clips[src]
    if (typeof audio.seek === 'function') audio.seek(0)
    const playing = audio.play()
    if (playing && typeof playing.catch === 'function') playing.catch(soundFailed)
  } catch (error) {
    soundFailed(error)
  }
}

// 默认开声，只有喇叭可以关掉或重新打开。关水、重开、换模式及切页都不改这个设置。
export function toggleSound() {
  unlockAudio()
  session.soundError = false
  session.soundOn = !session.soundOn
  if (session.soundOn) {
    playClip('assets/drop.mp3')
    return
  }
  for (const player of Object.values(clips)) {
    try {
      if (typeof player.stop === 'function') player.stop()
      else player.pause()
    } catch (error) {
      console.warn('[音效] 停止失败', error)
    }
  }
}

export function startRound(mode) {
  session.game = createGame(mode)
  session.game.played = true
  session.demo = false
  session.demoTime = 0
  session.recorded = false
}

export function tick(dt) {
  const g = session.game
  const before = g.phase
  const drops = g.total
  session.time += dt * 1000
  advance(g, dt * 1000)
  if (g.total !== drops) playClip('assets/drop.mp3')
  if (before !== 'spill' && g.phase === 'spill') playClip('assets/spill.mp3')
  if (g.phase === 'result' && !session.recorded) {
    session.recorded = true
    session.stats = record(g, session.stats)
    cloud.changed()
  }
  if (session.demo && !g.played && g.phase === 'result') {
    session.demoTime += dt * 1000
    if (session.demoTime >= 1800) {
      session.game = createGame('solo')
      session.demoTime = 0
      session.recorded = false
    }
  }
}

export function act() {
  const g = session.game
  if (g.phase === 'result') {
    if (finished(g)) startRound(g.mode)
    else nextRound(g)
    session.recorded = false
    return
  }
  if (g.phase === 'ready') {
    ready(g)
    return
  }
  stop(g)
}

export function hud() {
  const g = session.game
  const duo = g.mode === 'duo'
  const names = duo ? ['黄方', '粉方'] : ['你', 'TA']
  const who = names[g.player]
  const danger = tension(g) > 0.6
  let title = '谁溢出来谁' + session.task
  let action = '点一下停水'
  let tip = danger ? '水面鼓起来了，当心最后一滴' : '水滴越大，关水后越容易掉'
  let turn = g.phase === 'panic' || g.phase === 'spill' ? '糟了！' : g.phase === 'settle' ? '稳住了！' : '轮到' + who
  let enabled = true

  if (g.phase === 'result') {
    const winner = names[1 - g.player]
    const done = finished(g)
    title = done ? who + '去' + session.task + '！' : winner + '赢了这局！'
    action = !done ? '下一局' : g.player === 0 && !duo ? '不服，再来！' : '再来一局'
    tip = !done ? '下一局换先手' : duo ? winner + '拿下两局！' : '最后一滴没兜住！'
    if (session.demo && !g.played) {
      title = '水溢出来了！'
      tip = '点一下就能关水，来试试吧'
      action = '开始挑战'
    }
  } else if (g.phase === 'ready') {
    action = who + '开始'
    tip = '请把手机交给' + who + '，准备好再点'
  } else if (g.phase === 'panic' || g.phase === 'spill') {
    action = g.phase === 'panic' ? '撑住…' : '溢出来了！'
    tip = '水漫过杯沿了！'
    enabled = false
  } else if (g.phase === 'sway' || g.phase === 'retract') {
    const back = g.phase === 'retract'
    action = back ? '收回去了！' : '会掉吗？'
    turn = back ? '好险！' : '别掉呀…'
    tip = back ? '这滴没落下，不加水' : '已经关水，等它晃一晃'
    enabled = false
  } else if (g.phase === 'settle' || g.closing) {
    action = g.phase === 'settle' ? '稳住了！' : '关水了…'
    tip = g.phase === 'settle' ? '准备换人' : '已经脱离的水滴收不回'
    enabled = false
  } else if (isAI(g)) {
    action = 'TA 在加水'
    tip = '猜猜 TA 什么时候关水？'
    enabled = false
  }

  const score = duo
    ? '黄方 ' + g.score[0] + ' : ' + g.score[1] + ' 粉方'
    : '连胜 ' + session.stats.streak + ' · 最佳 ' + session.stats.best

  if (session.soundError) tip = '音效不可用，点喇叭重试'
  return { title, action, tip, turn, score, enabled, danger }
}
