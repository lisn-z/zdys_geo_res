// 一次一轮。COURSE_URL 传 zdys 开发地址或隔离 Astro 的 /geo 前缀。
// ROUND=1..5 默认使用项目检查表中的窗口尺寸。也可设置 WIDTH 和 HEIGHT。
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const { chromium } = createRequire(import.meta.url)('playwright')
const { COURSE_URL = 'http://localhost:5173', COURSE_REPORT = join(tmpdir(), 'front-checks'),
  CHROME_PATH, ROUND = 1, WIDTH, HEIGHT } = process.env
const sizes = [[1440, 850], [1170, 760], [1024, 768], [390, 844], [1640, 960]]
const size = sizes[+ROUND - 1] ?? sizes[0]
const width = +(WIDTH ?? size[0]), height = +(HEIGHT ?? size[1])
const mobile = width <= 640 || (width <= 940 && height <= 540)
const url = COURSE_URL.replace(/\/$/, '') + '/frontal-system/'
const dir = join(COURSE_REPORT, 'round-' + ROUND)
mkdirSync(dir, { recursive: true })

// 直接加载同一份模型，独立读取屏幕上的参数和刻度，核对站点面板。
const { outputFiles } = buildSync({
  stdin: {
    resolveDir: fileURLToPath(new URL('../src/views/frontal-system/', import.meta.url)),
    contents: "export * from './model'; export * from './lesson'",
  },
  platform: 'node', format: 'esm', bundle: true, write: false,
})
const { modes, initial, observe, taskFor, briefing, features, windName, windSpeed, milestones, passageTicks,
  center, frontX, warmX, stationX } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
const log = { url, width, height, mobile, round: +ROUND, clicks: [], drags: [], shots: [],
  readings: [], motion: [], errors: [], warnings: [], misses: [] }
const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true, args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, locale: 'zh-CN' })
page.setDefaultTimeout(9000)
const cdp = await page.context().newCDPSession(page)
page.on('pageerror', e => log.errors.push(e.message.slice(0, 600)))
page.on('console', m => {
  const msg = m.text().slice(0, 500)
  if (m.type() === 'error') (msg.includes('Failed to load resource') ? log.warnings : log.errors).push(msg)
  if (m.type() === 'warning' && /WebGL|THREE|Vue warn/.test(msg)) log.warnings.push(msg)
})
page.on('response', r => {
  if (r.status() >= 400 && !r.url().includes('favicon')) {
    const same = r.url().startsWith(new URL(url).origin)
    const item = r.status() + ' ' + r.url().slice(0, 250)
    ;(same ? log.errors : log.warnings).push(item)
  }
})
if (url.startsWith('http://localhost:5173/')) {
  await page.routeWebSocket(/^ws:\/\/localhost:5173\//, ws => ws.send(JSON.stringify({ type: 'connected' })))
}

await page.addInitScript(() => {
  // 在实际绘制的一帧结束时抽样。WebGL 默认不保留上一帧的颜色缓冲。
  const sample = document.createElement('canvas')
  sample.width = 80; sample.height = 48
  const ctx = sample.getContext('2d', { willReadFrequently: true })
  const probe = window.probe = { frames: 0, dark: 0, flat: 0, lost: 0, resized: 0 }
  const gl = WebGL2RenderingContext.prototype, clear = gl.clear
  // 只在俯视双锋核验时采集两帧，避开标签、课件面板和 WebGL 自动清屏。
  const front = document.createElement('canvas')
  const fctx = front.getContext('2d', { willReadFrequently: true })
  let hidden
  function sampleFront(canvas) {
    front.width = canvas.width; front.height = canvas.height
    fctx.drawImage(canvas, 0, 0)
    const pixels = fctx.getImageData(0, 0, canvas.width, canvas.height).data
    if (window.frontCheck === 'off') hidden = pixels
    else if (hidden) {
      const counts = { blueWest: 0, redEast: 0 }
      for (let i = 0; i < pixels.length; i += 4) {
        const blue = pixels[i+2] - pixels[i]
        if (Math.abs(blue - (hidden[i+2] - hidden[i])) < 60) continue
        const west = (i / 4) % canvas.width < canvas.width / 2
        if (west && blue > 75) counts.blueWest++
        if (!west && blue < -75) counts.redEast++
      }
      window.frontResult = counts
      hidden = undefined
    }
    window.frontCheck = null
  }
  let previous, record, last = -Infinity, observer
  window.startDragProbe = () => { record = { frames: 0, peak: 0, lumaStep: 0 } }
  window.endDragProbe = () => { const r = record; record = null; return r }
  window.addEventListener('webglcontextlost', () => probe.lost++, true)
  gl.clear = function (...args) {
    const result = clear.apply(this, args), canvas = this.canvas
    if (!canvas.classList?.contains('fr-canvas')) return result
    if (window.frontCheck) queueMicrotask(() => {
      const state = document.querySelector('.fr-layers [role=switch]')?.getAttribute('aria-checked')
      if (window.frontCheck && state === String(window.frontCheck === 'on')) sampleFront(canvas)
    })
    if (!observer) {
      observer = new MutationObserver(records => { if (record) probe.resized += records.length })
      observer.observe(canvas, { attributeFilter: ['width', 'height'] })
    }
    if (!record && performance.now() - last < 165) return result
    last = performance.now()
    queueMicrotask(() => {
      ctx.drawImage(canvas, 0, 0, sample.width, sample.height)
      const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data
      const luma = new Uint8Array(pixels.length / 4)
      let min = 255, max = 0, diff = 0, sum = 0
      for (let i = 0; i < luma.length; i++) {
        const v = luma[i] = (pixels[4*i] + pixels[4*i+1]*2 + pixels[4*i+2]) >> 2
        min = Math.min(min, v); max = Math.max(max, v)
        if (record && record.frames && previous) {
          diff += Math.abs(previous[i] - v); sum += previous[i] - v
        }
      }
      if (max < 10) probe.dark++
      if (max - min < 4) probe.flat++
      if (record) {
        record.frames++
        record.peak = Math.max(record.peak, diff / luma.length)
        record.lumaStep = Math.max(record.lumaStep, Math.abs(sum) / luma.length)
      }
      previous = luma
      probe.frames++
    })
    return result
  }
  document.addEventListener('click', e => {
    if (window.wanted?.contains(e.target)) window.hit = true
  }, true)
})

let mode = 'cold'
const loc = (s, i = 0) => page.locator('main.front-lab ' + s).nth(i)
const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => done())))
const settle = async () => { await frame(); await frame() }
const ticks = async () => +(await loc('.fr-timeline input').inputValue())
async function shot(tag) {
  await settle()
  await page.screenshot({ path: join(dir, tag + '.jpg'), quality: 83 })
  log.shots.push(tag)
}
async function point(el) {
  return el.evaluate(e => {
    e.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    window.hit = false
    window.wanted = e
    const r = e.getBoundingClientRect()
    for (const v of [.5, .7, .3, .15, .85]) for (const u of [.5, .32, .61, .75, .18]) {
      const x = Math.floor(r.left + u * r.width), y = Math.floor(r.top + v * r.height)
      const target = document.elementFromPoint(x, y)
      if (target && e.contains(target) && !(e.matches('header') && target.closest('button'))) {
        return { x, y, left: r.left, width: r.width, tag: e.getAttribute('aria-label') || e.title || e.textContent.trim().slice(0, 30) }
      }
    }
    throw Error('控件被遮挡 ' + e.outerHTML.slice(0, 110) + JSON.stringify(r))
  })
}
async function click(selector, i = 0) {
  try {
    const p = await point(loc(selector, i))
    if (mobile) await page.touchscreen.tap(p.x, p.y)
    else await page.mouse.click(p.x, p.y)
    await page.waitForFunction(() => window.hit, null, { timeout: 1900 })
    log.clicks.push([mode, selector, i, p.tag])
  } catch (e) {
    log.misses.push([mode, selector, i, e.message.slice(0, 230)])
    throw e
  }
}

async function gesture(p, dx, dy, back = false) {
  const send = (type, f) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: f == null ? [] : [{ x: p.x + dx*f, y: p.y + dy*f }],
  })
  if (mobile) await send('touchStart', 0)
  else { await page.mouse.move(p.x, p.y); await page.mouse.down() }
  const n = back ? 9 : 4
  for (let i = 1; i <= (back ? 2*n : n); i++) {
    const f = Math.min(i, 2*n-i) / n
    if (mobile) await send('touchMove', f)
    else await page.mouse.move(p.x + dx*f, p.y + dy*f)
    if (back) await frame()
  }
  if (mobile) {
    await page.waitForTimeout(140)
    await send('touchEnd')
  } else await page.mouse.up()
  await settle()
}

async function dragRange(selector, index, fraction) {
  const el = loc(selector, index), p = await point(el)
  const { min, max, value } = await el.evaluate(e => ({ min: +e.min, max: +e.max, value: +e.value }))
  const left = p.left + 8, span = p.width - 16
  p.x = left + span * (value - min) / (max - min)
  assert(await el.evaluate((e, p) => e.contains(document.elementFromPoint(p.x, p.y)), p), '滑块被遮挡 ' + selector)
  await gesture(p, left + fraction * span - p.x, 0)
  const now = +(await el.inputValue())
  log.drags.push([mode, selector, index, value, now, fraction])
  assert(Math.abs((now-min)/(max-min) - fraction) < .06, '滑轨与数值不符 ' + [mode, selector, value, now, fraction])
  return now
}

async function verify(tag) {
  const ui = await page.evaluate(() => {
    const all = s => Array.from(document.querySelectorAll('main.front-lab ' + s))
    const active = s => all(s + ' button').findIndex(b => b.getAttribute('aria-pressed') === 'true')
    const [strength, humidity] = all('.fr-params input').map(e => +e.value / 100)
    return {
      index: active('.fr-models'), station: active('.fr-stations'), south: active('.fr-hemisphere') === 1,
      heading: all('.fr-story h2')[0]?.innerText, strength, humidity, tick: +all('.fr-timeline input')[0].value,
      data: all('.fr-readings strong').map(el => el.textContent.trim()),
      stage: all('.fr-stops button[aria-current=step]')[0]?.textContent.trim(),
      cursor: all('.fr-chart g path')[0]?.getAttribute('d'),
      summary: all('.fr-features button span')[0].textContent.trim(),
      dials: all('.fr-pins button.station').map(pin => [Number(pin.dataset.site),pin.querySelector('.fr-dial').dataset.bearing]),
      dial: all('.fr-wind .fr-dial')[0].dataset.bearing,
      wind: all('.fr-wind span')[0]?.textContent.trim(), copy: all('.fr-story p')[0]?.textContent.trim(),
    }
  })
  log.readings.push({ mode, tag, ...ui })
  assert.equal(modes[ui.index], mode, '当前系统和高亮不一致')
  assert(ui.station >= 0 && ui.station <= 2, '观测站未选中')
  assert(ui.heading && !/NaN|undefined|Infinity|\[object Object\]/.test(ui.heading), '讲解标题异常')
  const s = { ...initial(mode), ...ui, t: ui.tick / 1000 }
  const w = observe(s)
  assert.deepEqual([ui.heading.trim(), ui.copy], briefing(s), '讲解与观测站或进度不符')
  const stops = passageTicks(mode,s.station,s.strength)
  const event = stops.findIndex(t => Math.abs(ui.tick-t)<=5)
  assert.equal(ui.stage,milestones[mode][event],'高亮刻度与本站进度不符')
  assert(Math.abs(Number(ui.cursor?.match(/^M([.\d]+)/)?.[1]) - s.t*280) < .01, '曲线时标与进度不符')
  assert.equal(ui.wind, windName(w.windX, w.windZ) + ' · ' + windSpeed(w.windX, w.windZ).toFixed(1) + ' m/s', '风向或风速与观测站不符')
  assert.equal(ui.summary,'特点'+features(mode,s.south).summary,'特点与所选天气系统或半球不符')
  for (const [station,bearing] of [[ui.station,ui.dial], ...ui.dials]) {
    const {windX,windZ}=observe({...s,station})
    const speed=Math.hypot(windX,windZ)
    if(speed<.3)assert.equal(bearing,'calm')
    else {
      const a=Number(bearing)*Math.PI/180
      assert(Math.abs(Math.sin(a)+windX/speed)<1e-6 && Math.abs(Math.cos(a)-windZ/speed)<1e-6,'站点风向盘未指向本站来风')
    }
  }
  const actual = ui.data.map(text => Number(text.replace('−','-').match(/-?\d+\.?\d*/)?.[0]))
  const expected = [w.temp, w.pressure, 100*w.rain]
  for (const [i, precision] of [.051, .501, .501].entries()) {
    assert(Math.abs(actual[i] - expected[i]) <= precision,
      [mode, tag, ui.tick, ui.data, expected].join(' '))
  }
  return ui
}
async function stops() {
  for (let i = 0; i < 5; i++) {
    await click('.fr-stops button', i)
    const ui = await verify('阶段 ' + i)
    assert.equal(ui.tick, passageTicks(mode,ui.station,ui.strength)[i], '阶段点击与本站事件不一致')
    assert.equal(ui.stage,milestones[mode][i],'点击后没有高亮事件')
  }
}
async function replay() {
  const slider = '.fr-timeline input'
  await dragRange(slider, 0, .37)
  const a = await verify('回拖前')
  await dragRange(slider, 0, .81)
  await verify('回拖中')
  await dragRange(slider, 0, .37)
  const b = await verify('回拖后')
  assert(Math.abs(a.tick - b.tick) <= 8, '相同位置回拖后进度偏移')
  if (a.tick === b.tick) assert.deepEqual(a.data, b.data, '相同进度读数不一致')
  await click('.fr-stops button', 2)
  const first = await verify('精确 50%')
  await click('.fr-stops button', 0)
  await click('.fr-stops button', 2)
  assert.deepEqual((await verify('回到 50%')).data, first.data)
  if (+ROUND === 2) {
    const range = loc(slider)
    for (const [key, target] of [['ArrowLeft',499], ['ArrowRight',500], ['ArrowRight',501]]) {
      await range.press(key)
      assert.equal((await verify('临界进度')).tick, target)
    }
  }
}

async function rotate() {
  const canvas = loc('.fr-canvas')
  const p = await point(canvas)
  await page.evaluate(() => window.startDragProbe())
  await gesture(p, Math.min(width * .09, 50), 8, true)
  const probe = await page.evaluate(() => window.endDragProbe())
  log.motion.push({ mode, ...probe })
  assert(probe.frames >= 6 && probe.peak > .02, '拖动未带动画面 ' + JSON.stringify(probe))
  assert(probe.peak < 37 && probe.lumaStep < 12, '拖动时画面突变 ' + JSON.stringify(probe))
}

async function stationFlights() {
  const t=await ticks()
  // 标签必须真的能触发飞行。记录落点的投影并核对切站不会推动时间。
  for (const i of [0,1,2]) {
    const selector='.fr-pins button[data-site="'+i+'"]'
    await click(selector)
    assert.equal(await page.locator('main.front-lab').getAttribute('data-view'), 'station')
    assert.equal((await verify('点选场景观测站')).station, i)
    await page.waitForFunction(k => {
      const pin=document.querySelector('.fr-pins button[data-site="'+k+'"]')
      if(!pin)return false
      return Math.abs(parseFloat(pin.style.left)-innerWidth/2)<2
    }, i)
    await page.waitForTimeout(180)
    assert.equal(await ticks(),t)
    if(mode==='cold')await shot('visit-'+i)
    await click('.fr-camera button',0)
    await page.waitForTimeout(1050)
    assert.equal(await page.locator('main.front-lab').getAttribute('data-view'),'world')
    assert.equal(await ticks(),t)
  }
}
async function conditions() {
  const start = await ticks()
  for (const i of [0,2,1]) {
    await click('.fr-stations button', i)
    assert.equal((await verify('切站')).station, i)
    assert.equal(await page.locator('main.front-lab').getAttribute('data-view'), 'station')
  }
  if (['cyclone', 'high', 'frontal'].includes(mode)) {
    for (const i of [1,0]) {
      await switchHalf(i)
    }
  } else assert.equal(await page.locator('.fr-hemisphere button:visible').count(), 0, '半球开关泄漏')
  for (const i of [0,1]) {
    for (const value of [0,1]) {
      await dragRange('.fr-params input', i, value)
      await verify('参数 ' + i + ' / ' + value)
    }
  }
  assert.equal(await ticks(), start, '改变条件意外改动进度')
  const original = await verify('隐藏前')
  const switches = '.fr-layers button[role=switch]'
  assert.equal(await page.locator(switches).count(), 5, '应有五个独立图层开关')
  for (let i = 0; i < 5; i++) {
    const button = loc(switches, i)
    const previous = await button.getAttribute('aria-checked')
    assert(['true','false'].includes(previous))
    for (const v of [previous === 'true' ? 'false' : 'true', previous]) {
      await click(switches, i)
      assert.equal(await button.getAttribute('aria-checked'), v, '图层开关未切换 ' + i)
      assert.deepEqual((await verify('图层 ' + i)).data, original.data, '开关图层导致读数改变')
    }
  }
  const sound=loc('.fr-thunder')
  for (const active of ['false','true']) {
    await click('.fr-thunder')
    assert.equal(await sound.getAttribute('aria-pressed'),active,'雷声开关状态错误')
    assert.deepEqual((await verify('雷声开关')).data, original.data)
  }
  await quiz(original.south)
  assert.equal(await ticks(), start)
}

async function quiz(south, reset = false) {
  await click('.fr-tabs button', 1)
  const [question, choices, answer, reason] = taskFor(mode, south)
  if (reset) {
    assert.equal(await page.locator('.fr-answer').count(), 0, '切换半球后仍显示旧答案')
    assert.equal(await page.locator('.fr-task button[aria-pressed=true]').count(), 0, '切换半球后仍选中旧答案')
  }
  if (mode === 'frontal' && south) assert(question.includes('南侧'), '南半球题干仍沿用北半球路径')
  assert((await loc('.fr-task').textContent()).includes(question), '题目与当前系统不符')
  for (let i = 0; i < 3; i++) {
    assert((await loc('.fr-task button', i).textContent()).includes(choices[i]), '选项与当前系统不符')
    await click('.fr-task button', i)
    assert(await loc('.fr-answer').isVisible(), '探究任务没有反馈')
    assert.equal((await loc('.fr-answer').textContent()).trim(), (i === answer ? '判断正确' : '再想一想') + reason, '反馈与作答结果不符')
  }
  await click('.fr-tabs button', 0)
}

async function switchHalf(index) {
  const before = await verify('切换半球前')
  const state = () => page.evaluate(() => ({
    view: document.querySelector('main.front-lab').dataset.view,
    layers: Array.from(document.querySelectorAll('.fr-layers [role=switch]'), el => el.getAttribute('aria-checked')),
    sound: document.querySelector('.fr-thunder').getAttribute('aria-pressed'),
  }))
  const keep = await state()
  await click('.fr-hemisphere button', index)
  const after = await verify('切换半球')
  assert.equal(after.south, index === 1)
  assert.equal(await loc('.fr-hemisphere button', index).getAttribute('aria-pressed'), 'true')
  for (const key of ['station','tick','strength','humidity']) {
    assert.equal(after[key], before[key], '切换半球重置了 ' + key)
  }
  assert.deepEqual(await state(), keep, '切换半球改变了机位、图层或雷声')
  return after
}

async function pairMap(south) {
  const side = south ? 'south' : 'north'
  const ui = await verify('双锋俯视 ' + side)
  assert.equal(ui.south, south)
  assert.equal(ui.tick, 500)
  assert.equal(await page.locator('main.front-lab').getAttribute('data-view'), 'top')
  assert(ui.heading.includes('暖区'), '中站此时应在暖区')
  await page.waitForTimeout(1050)
  await shot('frontal-top-' + side)
  const low = await page.locator('.fr-pins span').filter({hasText:'低压中心'}).boundingBox()
  const row = await loc('.fr-pins [data-site="1"]').boundingBox()
  assert(low && row && (south ? low.y > row.y : low.y < row.y), '低压中心与观测线方位不符')
  if (mobile && height > 540) {
    const card = await loc('.fr-story').boundingBox(), guide = await loc('.fr-guide').boundingBox()
    for (const pin of [low, row]) {
      assert(pin.y >= card.y + card.height && pin.y + pin.height + 18 < guide.y, '低压中心或河谷站被面板遮挡')
    }
  }

  // 暂时隐藏并恢复锋线，差分排除地形与建筑色块，检查画布左右两支同时存在。
  for (const state of ['off', 'on']) {
    await page.evaluate(value => { window.frontCheck = value }, state)
    await click('.fr-layers button[role=switch]', 0)
    await page.waitForFunction(() => !window.frontCheck)
  }
  const pixels = await page.evaluate(() => window.frontResult)
  log.fronts ??= {}
  log.fronts[side] = pixels
  assert(pixels.blueWest > 20 && pixels.redEast > 20, '俯视双锋缺失 ' + side + JSON.stringify(pixels))
}

async function southernFront() {
  await click('.fr-stops button', 2)
  await pairMap(false)
  const south = await switchHalf(1)
  await pairMap(true)
  assert((await loc('.fr-kicker').textContent()).includes('南半球'))
  await click('.fr-story .fr-features button')
  const notes = await page.locator('.fr-story .fr-features dd').allTextContents()
  assert.deepEqual(notes, features(mode,true).notes.map(n => n[1]))
  const detail = [south.summary, south.copy, ...notes].join('')
  for (const word of ['南侧', '西北', '东北', '暖区', '顺时针']) assert(detail.includes(word), '南半球讲解缺少 ' + word)
  assert(!detail.includes('逆时针'), '南半球低压的旋向有误')
  await shot('frontal-south-notes')
  await click('.fr-story .fr-features button')
  await quiz(true, true)
  // 直接从界面三个风向盘还原吹向，检验低压近地面顺时针辐合。
  for (const i of [0,2,1]) {
    await click('.fr-stations button', i)
    const ui = await verify('南半球锋面气旋切站')
    assert(ui.south && ui.station === i && ui.tick === 500)
    const s = { ...initial(mode), ...ui, t: ui.tick/1000 }
    const c = center(s), x = stationX(s), dx = x - c.x, dz = -c.z
    assert(c.z > 0 && frontX(s) < c.x && warmX(s) > c.x, '低压应在观测线以南，两锋分伸西北和东北')
    if (i === 1) assert(x > frontX(s) && x < warmX(s), '河谷站不在两锋之间')
    const a = Number(ui.dial) * Math.PI / 180
    const wx = -Math.sin(a), wz = Math.cos(a)
    assert(dx*wx + dz*wz < 0 && dz*wx - dx*wz < 0, '南半球站点风向盘未呈顺时针辐合')
  }
  // 在非默认进度、非默认站点和两个极端条件下再切换，避免复位到默认值却通过。
  await click('.fr-stations button', 2)
  await click('.fr-stops button', 3)
  await switchHalf(0)
  await quiz(false, true)
  await click('.fr-stations button', 1)
  await click('.fr-stops button', 2)
}

async function exercise(i) {
  mode = modes[i]
  await click('.fr-models button', i)
  const opened = await verify('切换系统')
  assert.equal(opened.index, i)
  await click('.fr-story .fr-features button')
  const notes=features(mode,opened.south).notes
  assert.deepEqual(await page.locator('.fr-story .fr-features dd').allTextContents(),notes.map(n=>n[1]))
  if (mode==='frontal'||mode==='cyclone') await shot(mode+'-notes')
  await click('.fr-story .fr-features button')
  assert.equal(await page.locator('.fr-features dl').count(),0)
  assert.equal(await ticks(),opened.tick)
  await stops()
  await replay()
  await stationFlights()
  await conditions()
  if(!['cyclone','high'].includes(mode)){
    const layer='.fr-layers button[role=switch]'
    await click(layer,0)
    assert.equal(await loc(layer).getAttribute('aria-checked'),'false')
    await click('.fr-camera button',1)
    assert.equal(await loc(layer).getAttribute('aria-checked'),'true','剖面未恢复气团')
  }
  await click('.fr-camera button',0)
  await click('.fr-clear')
  assert.equal(await loc('.fr-clear').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.fr-pins').count(), 0)
  await page.waitForTimeout(1050)
  await shot(mode + '-sky')
  await click('.fr-clear')
  assert.equal(await loc('.fr-clear').getAttribute('aria-pressed'), 'false')
  for (const j of [1,2,0]) {
    await click('.fr-camera button', j)
    assert.equal(await loc('.fr-camera button', j).getAttribute('aria-pressed'), 'true')
    await page.waitForTimeout(1050)
    await verify('机位 ' + j)
    await shot(mode + '-' + ['world','section','top'][j])
    if (mode === 'frontal' && j === 2) await southernFront()
  }
  await click('.fr-stops button', 4)
  await click('.fr-play')
  await page.waitForFunction(() => +document.querySelector('.fr-timeline input').value < 900)
  const flying = await ticks()
  await click('.fr-stations button', 0)
  await page.waitForTimeout(340)
  assert(await ticks()>flying,'切换观测站中止了演变')
  await click('.fr-camera button', 0)
  await page.waitForTimeout(1050)
  const playing = await ticks()
  await rotate()
  assert(await ticks() > playing, '播放中拖动导致暂停')
  await click('.fr-play')
  const paused = await ticks()
  await page.waitForTimeout(130)
  assert.equal(await ticks(), paused, '暂停后仍然推进')
  await verify('播放后暂停')
  for (const rate of [2,4,1]) {
    await click('.fr-speed')
    assert.equal(parseFloat(await loc('.fr-speed').innerText()), rate, '倍速切换不正确')
  }
  const text = await loc('.fr-guide').innerText()
  assert(!/NaN|undefined|Infinity|\[object Object\]/.test(text), '面板文字包含异常值')
  console.log(mode, log.clicks.length, '通过')
}

async function panels() {
  const guide = loc('.fr-guide'), content = loc('.fr-guide .feature-card-content')
  const grip = loc('.fr-guide .feature-height-grip')
  const t = await ticks()
  assert(await guide.isVisible() && await content.isVisible(), '初始未展开主面板')
  assert(await grip.isVisible() && await grip.evaluate(el => {
    const bar = getComputedStyle(el,'::before')
    return parseFloat(bar.width) > 0 && parseFloat(bar.height) > 0 && Number(bar.opacity) > 0
  }), '调高横条没有显示')
  await click('.fr-tools button', 1)
  assert(await loc('dialog').isVisible())
  await click('dialog button')
  assert(!await loc('dialog').isVisible())
  await click('.fr-tools button', 2)
  assert(!await guide.isVisible(), '收起操作面板失败')
  await click('.fr-tools button', 2)
  assert(await guide.isVisible())
  const head = loc('.fr-guide .feature-card-head')
  const a = await guide.boundingBox()
  const dy = a.y > 100 ? -23 : 23
  await gesture(await point(head), 0, dy)
  const b = await guide.boundingBox()
  assert(Math.abs(b.y - a.y) > 8, '操作面板无法上下拖动')
  await gesture(await point(grip), 0, b.height > 225 ? -28 : 29)
  const c = await guide.boundingBox()
  assert(Math.abs(c.height - b.height) > 9, '横条未能调整高度')
  const handle = await point(loc('.fr-guide .feature-resize-handle'))
  await gesture(handle, handle.x > width/2 ? -16 : 16, 14)
  const d = await guide.boundingBox()
  log.panels = { a, b, c, d }
  await click('.fr-guide .collapse-btn')
  assert(!await content.isVisible())
  assert(await loc('.fr-story h2').isVisible(), '收起主面板时讲解消失')
  await click('.fr-guide .collapse-btn')
  assert(await content.isVisible())
  assert(await loc('.fr-story h2').isVisible(), '展开主面板时讲解消失')
  assert.equal(await ticks(), t, '面板操作改变了进度')
}

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await loc('.fr-canvas').waitFor({ timeout: 25000 })
  await page.waitForFunction(() => window.probe.frames > 0, null, { timeout: 18000 })
  await shot('initial')
  const first = await verify('首次进入')
  await panels()
  await dragRange('.fr-timeline input', 0, .25)
  await click('.fr-tools button')
  assert.equal((await verify('复位')).tick, first.tick, '复位后进度不正确')
  for (let i = 0; i < modes.length; i++) await exercise(i)
  assert.deepEqual(log.errors, [])
  log.probe = await page.evaluate(() => window.probe)
  const { frames, flat, dark, lost, resized } = log.probe
  assert(frames > 25 && !flat && !dark && !lost && !resized, '检测到空白、黑帧、上下文丢失或拖动重设画布 ' + JSON.stringify(log.probe))
  log.pass = true
} catch (error) {
  log.failure = error.stack
  log.probe = await page.evaluate(() => window.probe).catch(() => null)
  console.error(log.failure, log.errors.slice(0, 2))
  await page.screenshot({ path: join(dir, 'failure.jpg'), quality: 84 }).catch(() => {})
  process.exitCode = 1
} finally {
  writeFileSync(join(dir, 'report.json'), JSON.stringify(log, null, 2))
  console.log('轮次', ROUND, '点击', log.clicks.length, '滑轨', log.drags.length, '观测', log.readings.length, log.probe, log.pass ? '通过' : '失败')
  await browser.close()
}
