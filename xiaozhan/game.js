// 细分到原水量单位的十分之一。计分看实际入杯体积，不用滴数作阈值。
export const RIM_LEVEL = 1000
export const MAX_DROP = 68
const SEED_VOLUME = 4

export function volume(random) {
  return 26 + Math.floor(random() * (MAX_DROP - 25))
}

export function createGame(mode, random = Math.random) {
  const g = {
    mode,
    random,
    player: 0,
    score: [0, 0],
    phase: 'grow',
    elapsed: 0,
    water: 900,
    limit: 1130 + Math.floor(random() * 41),
    drop: 0,
    beforeImpact: 900,
    growMs: 0,
    aiStopMs: Infinity,
    swayMs: 0,
    total: 0,
    turnDrops: 0,
    closing: false,
    played: false,
    sinceImpact: 2000,
  }
  prepareDrop(g)
  return g
}

/** 只输出可见鼓包比例。AI 不读取隐藏容量。 */
export function tension(g) {
  return Math.min(1, Math.max(0, (g.water - RIM_LEVEL) / (g.limit - RIM_LEVEL)))
}

export function isAI(g) {
  return g.mode === 'solo' && g.player === 1
}

export function finished(g) {
  return g.mode === 'solo' || g.score.includes(2)
}

// AI 根据可见水面和自己已接的滴数安排反应时间，不偷看本滴的脱离时刻。
function prepareDrop(g) {
  g.drop = volume(g.random)
  g.growMs = 520 + 23 * g.drop + Math.floor(g.random() * 200)
  g.aiStopMs = Infinity
  if (!isAI(g)) return
  const risk = tension(g)
  if (g.turnDrops >= 2 || risk > 0.55 || (g.turnDrops && g.random() < 0.75)) {
    g.aiStopMs = Math.round(440 + (1 - risk) * 380 + g.random() * 650)
  }
}

// 画面和关水逻辑使用同一条成长曲线。关水后 drop 是冻结的实际体积。
export function hangingVolume(g) {
  if (g.phase !== 'grow') return g.drop
  return Math.round(SEED_VOLUME + (g.drop - SEED_VOLUME) * g.elapsed / g.growMs)
}

export function duration(g) {
  switch (g.phase) {
    case 'grow': return Math.min(g.aiStopMs, g.growMs)
    case 'sway': return g.swayMs
    case 'retract': return 320
    case 'fall': return tension(g) > 0.66 ? 440 : 340
    case 'absorb': return 220
    case 'settle': return 600
    case 'panic': return 400
    case 'spill': return 850
    default: return Infinity
  }
}

function enter(g, phase) {
  g.phase = phase
  g.elapsed = 0
}

function closeTap(g) {
  g.closing = true
  // 已经离开龙头或正在融入杯中的水无法撤回，等入杯完毕再交接。
  if (g.phase !== 'grow') return
  g.drop = hangingVolume(g)
  g.swayMs = 900 + Math.floor(g.random() * 701)
  enter(g, 'sway')
}

export function stop(g) {
  if (isAI(g) || g.closing || !['grow', 'fall', 'absorb'].includes(g.phase)) return false
  g.played = true
  closeTap(g)
  return true
}

export function ready(g) {
  if (g.phase === 'ready') enter(g, 'grow')
}

export function nextRound(g) {
  if (g.phase !== 'result' || finished(g)) return
  const score = g.score
  const player = (score[0] + score[1]) % 2
  Object.assign(g, createGame('duo', g.random), { score, player })
}

function transition(g) {
  switch (g.phase) {
    case 'grow':
      if (g.aiStopMs < g.growMs) closeTap(g)
      else enter(g, 'fall')
      break
    case 'sway': {
      // 仅在摇摆结束的瞬间抽签一次；越大的水滴越容易挣脱，首滴也能缩回。
      const chance = 0.08 + 0.86 * g.drop / MAX_DROP
      enter(g, g.random() < chance ? 'fall' : 'retract')
      break
    }
    case 'retract': enter(g, 'settle'); break
    case 'fall':
      g.beforeImpact = g.water
      g.sinceImpact = 0
      g.total++
      g.turnDrops++
      enter(g, 'absorb')
      break
    case 'absorb':
      if (g.water > g.limit) enter(g, 'panic')
      else if (g.closing) enter(g, 'settle')
      else {
        prepareDrop(g)
        enter(g, 'grow')
      }
      break
    case 'settle':
      g.player = g.player === 0 ? 1 : 0
      g.closing = false
      g.turnDrops = 0
      prepareDrop(g)
      enter(g, g.mode === 'duo' ? 'ready' : 'grow')
      break
    case 'panic': enter(g, 'spill'); break
    case 'spill':
      g.score[1 - g.player]++
      enter(g, 'result')
      break
  }
}

/** 按前台时间推进。一帧跨过落水点时，剩余时间交给下一阶段。 */
export function advance(g, ms) {
  if (!Number.isFinite(ms)) return
  while (ms > 0 && g.phase !== 'ready' && g.phase !== 'result') {
    const span = duration(g)
    const delta = Math.min(ms, span - g.elapsed)
    g.elapsed += delta
    g.sinceImpact += delta
    // 从触水前的基准量插值，最后一帧精确回到整数，避免拆帧产生累积误差。
    if (g.phase === 'absorb') {
      const progress = g.elapsed / span
      g.water = g.beforeImpact + g.drop * progress * (2 - progress)
    }
    ms -= delta
    if (g.elapsed >= span) transition(g)
  }
}

/** 演示局和双人局不改个人连胜。 */
export function record(g, stats) {
  if (g.mode !== 'solo' || g.phase !== 'result' || !g.played) return stats
  const streak = g.player === 1 ? stats.streak + 1 : 0
  return { streak, best: Math.max(stats.best, streak) }
}
