// 开发版或独立 Astro 预览。验证首拖时播放按钮改字不推移滑轨、横屏标题不盖住讲解。
// node scripts/check-batch8-progress.mjs [volcano ...]，默认从目录取第八批全部路由。
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const { chromium } = createRequire(import.meta.url)('playwright')
const base = (process.env.COURSE_URL || 'http://localhost:5173').replace(/\/$/, '')
const routes = readFileSync(new URL('../src/routes/index.ts', import.meta.url), 'utf8')
const lessons = routes.split(/^\s*path:\s*'\//m).slice(1)
  .filter(entry => /tags:\s*\[[^\]]*'第八批'/.test(entry)).map(entry => entry.split("'")[0])
const ids = process.argv.length > 2 ? process.argv.slice(2) : lessons
assert(ids.length && ids.every(id => lessons.includes(id)), '请指定有效的第八批路由')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH, headless: true, args: ['--enable-unsafe-swiftshader'],
})
const timeline = ['进度', '垂直升降', '考察海拔', '观测月份']
  .map(name => 'input[type=range][aria-label*="' + name + '"]:visible').join(',')

async function check(page, id) {
  await page.goto(base + '/' + id + '/', {waitUntil: 'domcontentloaded'})
  const input = page.locator(timeline)
  await input.waitFor()
  await page.locator('canvas:visible').first().waitFor()
  const position = () => input.evaluate(e => (e.valueAsNumber - Number(e.min)) / (Number(e.max) - Number(e.min)))
  const initial = await input.boundingBox()
  const vertical = initial.height > initial.width
  // 从首屏的真实位置拖动，避免先点击滑轨让“从头演示”提前变成“继续”。
  const point = t => vertical
    ? [initial.x + initial.width / 2, initial.y + initial.height * (1 - t)]
    : [initial.x + 7.5 + (initial.width - 15) * t, initial.y + initial.height / 2]
  await page.mouse.move(...point(await position()))
  await page.mouse.down()
  try {
    await page.mouse.move(...point(.25), {steps: 5})
  } finally {
    await page.mouse.up()
  }
  const after = await input.boundingBox()
  assert(Math.abs(initial.x - after.x) <= 1 && Math.abs(initial.width - after.width) <= 1, '首拖时进度条偏移')
  const actual = await position()
  assert(Math.abs(actual - .25) < .02, '拖到四分之一处，实际进度 ' + actual)
  for (const [width, height] of [[568, 320], [667, 375], [1024, 768]]) {
    await page.setViewportSize({width, height})
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert(Math.abs(await position() - actual) < .0001, '调整窗口时进度变化')
    const overlap = await page.evaluate(() => {
      const header = document.querySelector('.ws-brand')?.getBoundingClientRect()
      const story = document.querySelector('.ws-story')?.getBoundingClientRect()
      return header && story ? header.bottom - story.top : 0
    })
    assert(overlap <= 1, width + 'px 宽时讲解卡与页眉重叠 ' + overlap + 'px')
  }
  if (id === 'dujiangyan' || id === 'karez') {
    for (const tick of [199, 200, 995, 999, 1000, 199]) {
      await input.evaluate((e, t) => {
        e.valueAsNumber = t
        e.dispatchEvent(new Event('input', {bubbles: true}))
      }, tick)
      const label = await page.locator('.ws-time strong').innerText()
      assert(label.endsWith(' ' + tick / 10 + '%'), tick + ' 对应读数不正确 ' + label)
    }
  }
}

try {
  for (const id of ids) {
    const page = await browser.newPage({viewport: {width: 390, height: 844}})
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    try {
      await check(page, id)
      assert.deepEqual(errors, [])
      console.log(id, 'PASS')
    } catch (error) {
      console.error(id, error.message)
      process.exitCode = 1
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}