import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

const entry = pathToFileURL(`${process.cwd()}/dist/index.html`)
assert.ok(existsSync(entry), '缺少离线入口 dist/index.html')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, offline: true })
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', req => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  // 控制动画帧而不改游戏时钟或规则，便于稳定复现换人和临界状态。
  await page.addInitScript(() => {
    let now = 0, frames = []
    window.requestAnimationFrame = fn => frames.push(fn)
    window.tick = ms => {
      for (let i = 0; i < ms; i += 50) {
        now += 50
        const batch = frames
        frames = []
        batch.forEach(fn => fn(now))
      }
    }
  })
  const tick = ms => page.evaluate(ms => window.tick(ms), ms)
  const phase = () => page.locator('#game').getAttribute('data-phase')
  const press = selector => page.locator(selector).evaluate(el => el.click())
  await page.goto(entry.href)
  await page.waitForSelector('#game[data-phase]')
  await tick(200)
  assert.equal(await phase(), 'grow')
  await press('#action')
  await tick(800)
  assert.equal(await phase(), 'settle')
  await press('#options')
  await tick(2000)
  assert.equal(await phase(), 'settle')
  await press('#close')
  await tick(600)
  assert.equal(await page.locator('#game').getAttribute('data-player'), '1')
  await tick(12000)
  assert.equal(await phase(), 'result')
  await press('#action')
  assert.equal(await phase(), 'grow')
  await press('#options')
  await press('[data-mode="duo"]')
  await page.getByText('买奶茶', { exact: true }).evaluate(el => el.click())
  await press('#start')
  await tick(100)
  assert.match(await page.locator('#title').innerText(), /买奶茶/)
  await press('#action')
  await tick(12000)
  assert.equal(await phase(), 'ready')
  await press('#action')
  await tick(12000)
  assert.equal(await phase(), 'result')
  assert.match(await page.locator('#action').innerText(), /下一局/)
  await press('#action')
  await tick(12000)
  assert.match(await page.locator('#title').innerText(), /买奶茶/)
  await press('#action')
  assert.equal(await phase(), 'grow')
  for (const [width, height] of [[320, 568], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    const rect = await page.locator('#action').boundingBox()
    assert.ok(rect && rect.x > 0 && rect.x + rect.width <= width - 44 && rect.y + rect.height <= height)
  }
  await page.goto(`${entry.href}?feed`)
  await page.waitForSelector('#game[data-phase]')
  assert.equal(await page.locator('#options').isVisible(), false)
  assert.deepEqual(errors, [])
  console.log('离线单人、暂停、双人换手、两胜结算、重开、尺寸和推荐流检查通过')
} finally {
  await browser.close()
}
