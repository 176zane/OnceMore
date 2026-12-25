import './style.css'
import { advance, createGame, finished, isAI, nextRound, ready, record, stop, tension,
  type Mode, type Stats } from './game'
import { createScene } from './scene'

const tasks = ['洗碗', '遛狗', '买奶茶', '倒垃圾', '按摩十分钟', '请吃饭']
const feed = new URLSearchParams(location.search).has('feed')
const stage = document.querySelector<HTMLElement>('#game')!
const action = document.querySelector<HTMLButtonElement>('#action')!
const menu = document.querySelector<HTMLDialogElement>('#menu')!
const sound = document.querySelector<HTMLButtonElement>('#sound')!
const options = document.querySelector<HTMLButtonElement>('#options')!
const title = document.getElementById('title')!
const tip = document.getElementById('tip')!
const score = document.getElementById('score')!
const turn = document.getElementById('turn')!
const tease = document.getElementById('tease')!
const key = 'once-more:stats:1'

function readStats(): Stats {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (Number.isSafeInteger(data?.streak) && Number.isSafeInteger(data?.best)
      && data.streak >= 0 && data.best >= data.streak) return data
  } catch {
    // 无痕浏览、file:// 存储受限或旧存档损坏时仍允许开局。
  }
  return { streak: 0, best: 0 }
}

let stats = readStats()
let game = createGame('solo')
let task = tasks[0]
let selectedMode: Mode = 'solo'
let selectedTask = task
let lastFrame: number | undefined
let time = 0
let demoTime = 0
let demo = true
let draw: Awaited<ReturnType<typeof createScene>>
let audio: AudioContext | undefined
let audible = false

// 仅在主动开启声音时创建音频上下文。音效失败时视觉提示仍是完整的。
function tone(frequency: number, seconds = 0.13) {
  if (!audio || !audible || audio.state !== 'running') return
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  const now = audio.currentTime
  osc.frequency.setValueAtTime(frequency, now)
  osc.frequency.exponentialRampToValueAtTime(frequency * 1.7, now + seconds)
  gain.gain.setValueAtTime(0.08, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + seconds)
  osc.connect(gain).connect(audio.destination)
  osc.start(now)
  osc.stop(now + seconds)
}

sound.onclick = async () => {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') await audio.resume()
    audible = !audible
    sound.setAttribute('aria-pressed', String(audible))
    sound.setAttribute('aria-label', audible ? '关闭声音' : '开启声音')
    tone(580)
  } catch {
    sound.disabled = true
    sound.setAttribute('aria-label', '当前设备不支持音效')
    tip.textContent = '音效不可用，可继续静音游戏'
  }
}

function updateUI() {
  const { mode, player, phase, total, closing } = game
  const duo = mode === 'duo'
  const names = duo ? ['黄方', '粉方'] : ['你', 'TA']
  const who = names[player]
  const result = phase === 'result'
  const waiting = phase === 'ready'
  const settling = phase === 'settle'
  const overflow = phase === 'panic' || phase === 'spill'
  const someoneElse = isAI(game)
  const danger = tension(game) > 0.6
  const done = finished(game)

  stage.dataset.phase = phase
  stage.dataset.player = String(player)
  title.textContent = `谁溢出来谁${task}`
  score.textContent = duo
    ? `黄方 ${game.score[0]} : ${game.score[1]} 粉方　·　三局两胜`
    : `连胜 ${stats.streak}　·　最佳 ${stats.best}`
  turn.hidden = result || phase === 'spill'
  turn.textContent = overflow ? '糟了！' : settling ? '稳住了！' : `轮到${who}`
  tease.hidden = feed || duo || someoneElse || total < 2 || closing || phase !== 'grow'
  tease.textContent = danger ? '敢再来吗？' : '手别抖呀～'
  action.disabled = !result && !waiting && (someoneElse || closing || settling || overflow)
  action.textContent = '点一下停水'
  tip.textContent = danger ? '小心！落下的水滴收不回' : '每人至少接一滴，溢出就输'
  if (result) {
    const winner = names[1 - player]
    title.textContent = done ? `${who}去${task}！` : `${winner}赢了这局！`
    action.textContent = !done ? '下一局' : player === 0 && !duo ? '不服，再来！' : '再来一局'
    tip.textContent = !done ? `第 ${total} 滴溢出 · 下一局换先手`
      : duo ? `${winner}拿下两局！` : `第 ${total} 滴溢出 · ${player === 0 ? '就差这一滴！' : '今晚你赢了！'}`
    if (demo && !game.played) {
      title.textContent = '水溢出来了！'
      tip.textContent = '点一下就能关水，来试试吧'
      action.textContent = '开始挑战'
    }
  } else if (waiting) {
    action.textContent = `${who}开始`
    tip.textContent = `请把手机交给${who}，准备好再点`
  } else if (overflow) {
    action.textContent = phase === 'panic' ? '撑住…' : '溢出来了！'
    tip.textContent = `第 ${total} 滴`
  } else if (settling || closing) {
    action.textContent = settling ? '稳住了！' : '关水了…'
    tip.textContent = settling ? `接住了 ${game.turnDrops} 滴` : '这一滴落下后换人'
  } else if (someoneElse) {
    action.textContent = 'TA 在加水'
    tip.textContent = '猜猜 TA 还敢接几滴？'
  }
}

function start(mode: Mode) {
  game = createGame(mode)
  // 主动开局就算参与；即使一直没关水，溢出也应结束当前连胜。
  game.played = true
  demo = false
  demoTime = 0
  lastFrame = undefined
  updateUI()
}

function act() {
  if (!draw || menu.open || document.hidden || action.disabled) return
  if (game.phase === 'result') {
    if (finished(game)) start(game.mode)
    else nextRound(game)
  } else if (game.phase === 'ready') ready(game)
  else stop(game)
  updateUI()
}

// 不在 pointerdown 时判定，给滚动/长按留出取消机会。结算与换手必须点明确按钮。
action.onclick = event => {
  if (event.detail < 2) act()
}
stage.addEventListener('click', event => {
  if (event.target !== stage.querySelector('canvas') || event.detail > 1) return
  if (game.phase === 'grow' || game.phase === 'fall') act()
})

const taskPicker = document.getElementById('tasks')!
for (const label of tasks) {
  const button = document.createElement('button')
  button.textContent = label
  button.onclick = () => { selectedTask = label; refreshMenu() }
  taskPicker.append(button)
}
const modeButtons = menu.querySelectorAll<HTMLButtonElement>('[data-mode]')
modeButtons.forEach(button => {
  button.onclick = () => {
    selectedMode = button.dataset.mode === 'duo' ? 'duo' : 'solo'
    refreshMenu()
  }
})

function refreshMenu() {
  modeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === selectedMode)))
  taskPicker.querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.textContent === selectedTask))
  })
  document.getElementById('history')!.textContent = `当前连胜 ${stats.streak}　·　历史最佳 ${stats.best}`
  document.getElementById('rules')!.textContent = selectedMode === 'duo'
    ? '轮流接水，三局两胜。黄方先手。' : '单击停水，已落下的那滴也算你的。'
}

options.parentElement!.hidden = feed
options.onclick = () => {
  selectedMode = game.mode
  selectedTask = task
  refreshMenu()
  menu.showModal()
}
document.getElementById('close')!.onclick = () => menu.close()
document.getElementById('start')!.onclick = () => {
  task = selectedTask
  menu.close()
  start(selectedMode)
}
menu.addEventListener('close', () => { lastFrame = undefined })
document.addEventListener('visibilitychange', () => { lastFrame = undefined })

function frame(now: number) {
  requestAnimationFrame(frame)
  if (document.hidden || menu.open) {
    lastFrame = undefined
    return
  }
  // 不追赶长时间离开的帧，避免切回前台时一次性落入多滴。
  const delta = lastFrame === undefined ? 0 : Math.min(100, now - lastFrame)
  lastFrame = now
  time += delta
  const before = game.phase
  const drops = game.total
  advance(game, delta)
  if (before !== game.phase) {
    if (drops !== game.total) tone(430 + game.drop * 50)
    if (game.phase === 'spill') tone(90, 0.45)
    if (game.phase === 'result') {
      stats = record(game, stats)
      try { localStorage.setItem(key, JSON.stringify(stats)) } catch { /* 继续使用内存成绩 */ }
    }
    updateUI()
  }
  // 只有初次进入且未参与的演示局会循环；玩家主动开局后保留结果。
  if (demo && !game.played && game.phase === 'result') {
    demoTime += delta
    if (demoTime >= 1800) {
      game = createGame('solo')
      demoTime = 0
      updateUI()
    }
  }
  draw(game, time)
}

createScene(stage.querySelector('canvas')!).then(scene => {
  draw = scene
  updateUI()
  requestAnimationFrame(frame)
}).catch(error => {
  console.error('游戏初始化失败', error)
  title.textContent = '画面加载失败'
  tip.textContent = '请检查浏览器是否支持 Canvas 和 WebP'
  action.textContent = '重新加载'
  action.disabled = false
  action.onclick = () => location.reload()
})
