export type Mode = 'solo' | 'duo'
export type Player = 0 | 1
export type Phase = 'grow' | 'fall' | 'settle' | 'ready' | 'panic' | 'spill' | 'result'
export interface Stats { streak: number; best: number }

export interface Game {
  mode: Mode
  player: Player
  score: [number, number]
  phase: Phase
  elapsed: number
  water: number
  limit: number
  drop: number
  total: number
  turnDrops: number
  closing: boolean
  played: boolean
  sinceImpact: number
  random: () => number
}

// 以十分之一滴附近的离散档位表示体积，用整数避免边界比较的浮点误差。
function volume(random: () => number) {
  return 2 + Math.floor(random() * 3)
}

export function createGame(mode: Mode, random = Math.random): Game {
  return {
    mode, random, player: 0, score: [0, 0], phase: 'grow', elapsed: 0,
    water: 90, limit: 113 + Math.floor(random() * 5), drop: volume(random),
    total: 0, turnDrops: 0, closing: false, played: false, sinceImpact: 2000,
  }
}

/** 只输出可见的鼓包比例。AI 不接触隐藏容量和未来水滴序列。 */
export function tension(g: Game) {
  return Math.min(1, Math.max(0, (g.water - 100) / (g.limit - 100)))
}

export const isAI = (g: Game) => g.mode === 'solo' && g.player === 1
export const finished = (g: Game) => g.mode === 'solo' || g.score.includes(2)

function aiStops(drops: number, bulge: number, random: () => number) {
  if (drops >= 3) return true
  if (bulge > 0.72) return random() < 0.82
  if (bulge > 0.32) return random() < (drops === 1 ? 0.38 : 0.85)
  return drops >= 2 && random() < 0.48
}

export function duration(g: Game) {
  switch (g.phase) {
    case 'grow': return 510
    case 'fall': return tension(g) > 0.66 ? 350 : 250
    case 'settle': return 480
    case 'panic': return 400
    case 'spill': return 850
    case 'ready':
    case 'result': return Infinity
  }
}

function enter(g: Game, phase: Phase) {
  g.phase = phase
  g.elapsed = 0
}

/** 停水不取消已脱离的水滴。零滴时预订停水，避免玩家必须点两次。 */
export function stop(g: Game): boolean {
  if (isAI(g) || g.closing || (g.phase !== 'grow' && g.phase !== 'fall')) return false
  g.played = true
  g.closing = true
  if (g.phase === 'grow' && g.turnDrops > 0) enter(g, 'settle')
  return true
}

export function ready(g: Game) {
  if (g.phase === 'ready') enter(g, 'grow')
}

export function nextRound(g: Game) {
  if (g.phase !== 'result' || finished(g)) return
  const score = g.score
  const player = (score[0] + score[1]) % 2
  Object.assign(g, createGame('duo', g.random), { score, player })
}

function land(g: Game) {
  g.water += g.drop
  g.total++
  g.turnDrops++
  g.sinceImpact = 0
  if (g.water > g.limit) {
    enter(g, 'panic')
  } else if (g.closing || (isAI(g) && aiStops(g.turnDrops, tension(g), g.random))) {
    enter(g, 'settle')
  } else {
    g.drop = volume(g.random)
    enter(g, 'grow')
  }
}

function transition(g: Game) {
  switch (g.phase) {
    case 'grow': enter(g, 'fall'); break
    case 'fall': land(g); break
    case 'settle':
      g.player = g.player === 0 ? 1 : 0
      g.closing = false
      g.turnDrops = 0
      g.drop = volume(g.random)
      enter(g, g.mode === 'duo' ? 'ready' : 'grow')
      break
    case 'panic': enter(g, 'spill'); break
    case 'spill':
      g.score[1 - g.player]++
      enter(g, 'result')
      break
  }
}

/** 消费确切的前台时间：一帧跨过落水点时，剩余时间交给下个阶段。 */
export function advance(g: Game, ms: number) {
  if (!Number.isFinite(ms)) return
  while (ms > 0 && g.phase !== 'ready' && g.phase !== 'result') {
    const span = duration(g)
    const delta = Math.min(ms, span - g.elapsed)
    g.elapsed += delta
    g.sinceImpact += delta
    ms -= delta
    if (g.elapsed >= span) transition(g)
  }
}

/** 每次进入结算时由调用方写入一次；演示局、双人局不影响个人连胜。 */
export function record(g: Game, stats: Stats): Stats {
  if (g.mode !== 'solo' || g.phase !== 'result' || !g.played) return stats
  const streak = g.player === 1 ? stats.streak + 1 : 0
  return { streak, best: Math.max(stats.best, streak) }
}
