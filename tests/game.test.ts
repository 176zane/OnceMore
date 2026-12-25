import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, createGame, nextRound, ready, record, stop, tension } from '../src/game'

// 固定随机源只用于重放，测试通过公开操作推进时间，不直接调用结算函数。
const fixed = () => 0.5
const single = () => createGame('solo', fixed)

test('水到杯沿才起包，临界值饱和', () => {
  const g = single()
  assert.equal(tension(g), 0)
  g.water = 100
  assert.equal(tension(g), 0)
  g.water = g.limit + 1
  assert.equal(tension(g), 1)
})

test('开场立即停水也会接一滴，重复点击无效，AI 回合无法代按', () => {
  const g = single()
  const first = g.drop
  assert.equal(stop(g), true)
  assert.equal(stop(g), false)
  advance(g, 1000)
  assert.equal(g.water, 90 + first)
  assert.equal(g.phase, 'settle')
  advance(g, 500)
  assert.equal(g.player, 1)
  assert.equal(stop(g), false)
  advance(g, 3400)
  assert.equal(g.player, 0)
})

test('已经接过水，下一滴未脱离时可以取消，恰好满杯不输', () => {
  const g = single()
  g.water = g.limit - g.drop
  advance(g, 1000)
  assert.equal(g.water, g.limit)
  assert.equal(stop(g), true)
  assert.equal(g.phase, 'settle')
  advance(g, 3500)
  assert.equal(g.phase, 'result')
  assert.deepEqual(g.score, [1, 0])
  assert.deepEqual(record(g, { streak: 2, best: 2 }), { streak: 3, best: 3 })
})

test('第二滴已经脱离，停水也算自己的，悬念后只结算一次', () => {
  const g = single()
  g.water = g.limit - g.drop
  advance(g, 1500)
  assert.equal(g.phase, 'fall')
  stop(g)
  advance(g, 300)
  assert.equal(g.phase, 'panic')
  advance(g, 10_000)
  assert.equal(g.phase, 'result')
  assert.deepEqual(g.score, [0, 1])
  assert.deepEqual(record(g, { streak: 2, best: 4 }), { streak: 0, best: 4 })
})

test('无人演示不影响成绩，拆帧不会改变结果', () => {
  const a = single(), b = single()
  advance(a, 12_000)
  for (let i = 0; i < 750; i++) advance(b, 16)
  assert.deepEqual(a, b)
  assert.equal(a.phase, 'result')
  assert.deepEqual(record(a, { streak: 5, best: 7 }), { streak: 5, best: 7 })
})

test('双人换手暂停、交替先发，1:1 后打决胜局，胜两局后不能继续计分', () => {
  const g = createGame('duo', fixed)
  stop(g)
  advance(g, 30_000)
  assert.equal(g.phase, 'ready')
  assert.equal(g.player, 1)
  assert.equal(g.total, 1)
  ready(g)
  advance(g, 12_000)
  assert.deepEqual(g.score, [1, 0])
  nextRound(g)
  assert.equal(g.player, 1)
  stop(g)
  advance(g, 3000)
  ready(g)
  advance(g, 12_000)
  assert.deepEqual(g.score, [1, 1])
  nextRound(g)
  assert.equal(g.player, 0)
  advance(g, 12_000)
  nextRound(g)
  assert.equal(g.phase, 'result')
  assert.deepEqual(g.score, [1, 2])
})
