import test from 'node:test'
import assert from 'node:assert/strict'
import * as rules from '../xiaozhan/game.js'

const { createGame, duration, stop, advance, ready, nextRound, record } = rules
const finishPhase = game => advance(game, duration(game) - game.elapsed)

test('蓄水超过一秒，随机脱离体积和时间不同，大小随实际体积增长', () => {
  const small = createGame('duo', () => 0)
  const large = createGame('duo', () => 0.99)
  assert.ok(duration(small) > 1000 && duration(large) > duration(small))
  assert.ok(large.drop > small.drop)
  const initial = rules.hangingVolume(large)
  advance(large, 800)
  assert.ok(initial < rules.hangingVolume(large) && rules.hangingVolume(large) < large.drop)
  finishPhase(large)
  assert.equal(large.phase, 'fall')
  assert.equal(rules.hangingVolume(large), large.drop)
})

test('关水后冻结水量，等摇摆结束才抽签，首滴也可以收回并安全交接', () => {
  let calls = 0
  const g = createGame('duo', () => { calls++; return 0.99 })
  const initial = g.water
  advance(g, 470)
  assert.ok(stop(g))
  assert.equal(g.phase, 'sway')
  const before = calls
  const amount = g.drop
  assert.equal(stop(g), false)
  advance(g, duration(g) - 1)
  assert.equal(g.drop, amount)
  assert.equal(calls, before)
  assert.equal(g.phase, 'sway')
  advance(g, 1)
  assert.equal(calls, before + 1)
  assert.equal(g.phase, 'retract')
  advance(g, 2000)
  assert.equal(g.phase, 'ready')
  assert.equal(g.player, 1)
  assert.equal(g.water, initial)
  assert.equal(g.total, 0)
})

test('晃动后掉落只计关水时的体积，吸收入杯的水量连续增长，正好到极限不输', () => {
  const g = createGame('duo', () => 0)
  advance(g, 574)
  const partial = rules.hangingVolume(g)
  assert.ok(partial < g.drop)
  g.water = g.limit - partial
  stop(g)
  finishPhase(g)
  assert.equal(g.phase, 'fall')
  assert.equal(g.drop, partial)
  finishPhase(g)
  assert.equal(g.total, 1)
  advance(g, duration(g) / 2)
  assert.ok(g.water > g.limit - partial && g.water < g.limit)
  finishPhase(g)
  assert.equal(g.water, g.limit)
  assert.equal(g.phase, 'settle')
  advance(g, 900)
  assert.equal(g.player, 1)
})

test('已脱离的水不能撤回；溢出归关水一方，重开和三局两胜不串分', () => {
  const g = createGame('duo', () => 0.5)
  finishPhase(g)
  g.water = g.limit - g.drop + 1
  stop(g)
  assert.equal(g.phase, 'fall')
  advance(g, 3000)
  assert.deepEqual(g.score, [0, 1])
  nextRound(g)
  assert.equal(g.player, 1)
  advance(g, 35000)
  assert.deepEqual(g.score, [1, 1])
  nextRound(g)
  advance(g, 35000)
  assert.equal(rules.finished(g), true)
  assert.deepEqual(g.score, [1, 2])
  nextRound(g)
  ready(g)
  assert.equal(g.phase, 'result')
})

test('AI 同样要等悬滴判定，不能由玩家代按；拆帧和大步推进结果一致', () => {
  const make = () => createGame('solo', () => 0.5)
  const a = make(), b = make()
  for (const g of [a, b]) stop(g)
  let sawAI = false
  for (let i = 0; i < 3000; i++) {
    advance(a, 16)
    if (a.player === 1 && a.phase === 'sway') {
      sawAI = true
      assert.equal(stop(a), false)
    }
  }
  advance(b, 48000)
  assert.ok(sawAI)
  assert.equal(a.phase, 'result')
  assert.deepEqual({ ...a, random: null }, { ...b, random: null })
  const demo = make()
  advance(demo, 40000)
  assert.deepEqual(record(demo, { streak: 2, best: 3 }), { streak: 2, best: 3 })
})
