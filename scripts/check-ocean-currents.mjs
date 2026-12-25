// node scripts/check-ocean-currents.mjs [1 2 3 4 5]
// 外部依赖 playwright、pngjs。CHROME_PATH 指定 Chromium 可执行文件，COURSE_REPORT 指定输出目录。
// SOFTWARE_GL=1 强制 SwiftShader，NO_HMR=1 让开发中并行的文件变更不刷新测试页。
// COURSE_URL 默认为开发服务器，也可传入隔离 Astro 预览的 http://localhost:端口/geo。
// 并非所有闪烁都能靠帧计数检出，仍需查看每轮截图和对照实验的像素变化。
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdirSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const require = createRequire(import.meta.url)
const {chromium} = require('playwright')
const {PNG} = require('pngjs')
const out = process.env.COURSE_REPORT || join(tmpdir(), 'zdys-ocean-currents')
const url = (process.env.COURSE_URL || 'http://localhost:5173').replace(/\/$/, '') + '/ocean-currents/'
const sizes = [[1440,850],[1170,760],[1024,768],[390,844],[1640,960]]
const rounds = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [1,2,3,4,5]
assert(rounds.every(i => Number.isInteger(i) && i >= 1 && i <= sizes.length), '轮次为 1–5')
mkdirSync(out, {recursive:true})

// 在挂载前安装，覆盖首次绘制、不同场景使用的画布以及切换时才出现的按钮。
function installProbe() {
  const qa = window.oceanQA = {
    frames:0, draws:0, renders:0, blank:0, lost:0, resizes:0, inputs:0,
    clicks:[], seen:{}, drags:{}, blankAt:[],
  }
  const canvases = new Map()
  const get = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    const gl = get.call(this, type, ...args)
    if (type !== 'webgl2' || !this.classList.contains('oc-scene') || !gl || canvases.has(this)) return gl
    const state = {pending:false, screen:true, started:false}
    canvases.set(this,state)
    this.addEventListener('webglcontextlost', () => qa.lost++)
    for (const prop of ['width','height']) {
      const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,prop)
      Object.defineProperty(this,prop,{get:d.get, configurable:true, set(v) {
        if (state.started) { qa.resizes++; state.pending = true }
        d.set.call(this,v)
      }})
    }
    const bind = gl.bindFramebuffer, clear = gl.clear
    gl.bindFramebuffer = function(target, buffer) {
      if (target !== gl.READ_FRAMEBUFFER) state.screen = buffer == null
      return bind.apply(this,arguments)
    }
    gl.clear = function(bits) {
      if (state.screen && (bits & gl.COLOR_BUFFER_BIT)) { state.pending = true; qa.renders++ }
      return clear.apply(this,arguments)
    }
    for (const method of ['drawElements','drawArrays','drawArraysInstanced','drawElementsInstanced','blitFramebuffer']) {
      const draw = gl[method]
      gl[method] = function() {
        if (state.screen) { qa.draws++; state.started = true; state.pending = false }
        return draw.apply(this,arguments)
      }
    }
    return gl
  }
  function sample() {
    qa.frames++
    qa.frameTime = document.timeline.currentTime
    for (const [canvas,state] of canvases) {
      if (!state.started || !canvas.isConnected || !canvas.offsetWidth) continue
      if (state.pending || !canvas.width || !canvas.height) {
        qa.blank++
        if (qa.blankAt.length < 8) qa.blankAt.push({at:Math.round(performance.now()),frame:qa.frames,after:qa.clicks[qa.clicks.length-1]?.name})
      }
    }
    requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)

  // 记录实绘的字幕和跟踪标记，仅用于回读位置，不改动投影或时钟。
  const ctx = CanvasRenderingContext2D.prototype
  const clear = ctx.clearRect, ink = ctx.fillText, arc = ctx.arc
  qa.ink = []
  qa.paint = 0
  ctx.clearRect = function() {
    if (this.canvas.classList?.contains('oc-flow')) { qa.ink=[]; qa.dot=null; qa.windHeads=[]; qa.windGradients={}; qa.paint++
      if (qa.watchWinds) { qa.windTracks={}; qa.equatorY=null; qa.tropics=null; qa.windLabels=[] }
      if (qa.playback) queueMicrotask(()=> {
        if(document.querySelector('.oc-start')?.innerText.trim()==='暂停') qa.playback?.push({t:qa.frameTime, p:Number(document.querySelector('.oc-track input')?.value)})
      }) }
    return clear.apply(this,arguments)
  }
  ctx.fillText = function(text,x,y) {
    if (this.canvas.classList?.contains('oc-flow')) qa.ink.push({text,x,y})
    return ink.apply(this,arguments)
  }
  ctx.arc = function(x,y,radius) {
    if (this.canvas.classList?.contains('oc-flow') && radius===8.5) {
      qa.dot={x,y}
      qa.dotProgress=document.querySelector('.oc-track input')?.valueAsNumber
    }
    return arc.apply(this,arguments)
  }
  // 仅读取实际填充的四边形箭头，保留 Canvas 到截图的变换。
  // 北印度洋季风和常年风带采用独立颜色，不能用季风洋流的箭头替代。
  const seasonalColors = new Set(['#ac91ff','#ff6939','#d6ff61','#ff4f9a','#c166ff'])
  const windColors = new Set(['#65d9f5','#ff843f','#113fa8',...seasonalColors])
  const headPaths = new WeakMap()
  const firstY=new WeakMap(), move=Path2D.prototype.moveTo, rect=ctx.roundRect
  Path2D.prototype.moveTo=function(x,y) {
    if(!firstY.has(this))firstY.set(this,y)
    return move.apply(this,arguments)
  }
  ctx.roundRect=function(x,y,w,h) {
    if(qa.watchWinds && this.canvas.classList?.contains('oc-flow')) qa.windLabels.push({x,y,w,h})
    return rect.apply(this,arguments)
  }
  // 记录实际用于描边或填充的渐变。只创建了颜色或渐变对象不算画出风带。
  const gradients = new WeakMap(), addStop = CanvasGradient.prototype.addColorStop
  const axes = new WeakMap(), linear = ctx.createLinearGradient
  ctx.createLinearGradient = function(x0,y0,x1,y1) {
    const gradient=linear.apply(this,arguments)
    if(this.canvas.classList?.contains('oc-flow')) axes.set(gradient,{x0,y0,x1,y1})
    return gradient
  }
  const begin = ctx.beginPath, fill = ctx.fill, stroke = ctx.stroke
  function windColor(value) {
    const color=String(value).toLowerCase()
    const rgb=color.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/)
    const hex=rgb ? '#'+rgb.slice(1).map(c=>Number(c).toString(16).padStart(2,'0')).join('') : color.slice(0,7)
    if (windColors.has(hex)) return hex
  }
  CanvasGradient.prototype.addColorStop = function(offset,color) {
    const result=addStop.apply(this,arguments)
    if (axes.has(this)) {
      if (!gradients.has(this)) gradients.set(this,[])
      gradients.get(this).push({offset,color})
    }
    return result
  }
  function recordGradient(style,isRibbon) {
    const stops=gradients.get(style)
    if (!stops || stops.length<2) return
    // 越过赤道的风箭从信风青色变为季风色，所属类别取最后一个色标。
    const color=windColor(stops.at(-1).color)
    if (!color || !stops.some(s=>s.offset!==stops[0].offset && s.color!==stops[0].color)) return
    if(isRibbon) {
      const sample=qa.windGradients[color] ??= {count:0,stops}
      sample.count++
    }
    return color
  }
  ctx.stroke = function(path) {
    if (qa.watchWinds && this.canvas.classList?.contains('oc-flow')) {
      // 直接读展开图上实际绘出的赤道位置，缩放、面板尺寸和地图平移都可能改变它。
      const color=String(this.strokeStyle).replace(/\s/g,'')
      if(firstY.has(path) && color.startsWith('rgba(255,65,68,') && !this.getLineDash().length)
        qa.equatorY=firstY.get(path)
      if(firstY.has(path) && color.startsWith('rgba(255,222,67,') && this.getLineDash().length)
        qa.tropics={dash:this.getLineDash(),firstY:firstY.get(path)}
    }
    return stroke.apply(this,arguments)
  }
  ctx.beginPath = function() {
    if (qa.watchWinds && this.canvas.classList?.contains('oc-flow')) headPaths.set(this,[])
    return begin.apply(this,arguments)
  }
  for (const op of ['moveTo','lineTo']) {
    const line = ctx[op]
    ctx[op] = function(x,y) {
      if (qa.watchWinds) headPaths.get(this)?.push([x,y])
      return line.apply(this,arguments)
    }
  }
  ctx.fill = function() {
    const points = qa.watchWinds && headPaths.get(this)
    const ribbon=points?.length>=6 && points.length%2===0 && !arguments.length
    const shade = points && recordGradient(this.fillStyle,ribbon)
    if(seasonalColors.has(shade) && ribbon) {
      // 飘带边缘按两侧往返描绘，取两侧中点回读实际风路。
      const line=points.slice(0,points.length/2).map(([x,y],i)=>{
        const [u,v]=points[points.length-1-i]
        return {x:(x+u)/2,y:(y+v)/2}
      })
      const tracks=qa.windTracks[shade]??=[]
      tracks.push({line,stops:gradients.get(this.fillStyle),axis:axes.get(this.fillStyle)})
    }
    const color = points?.length===4 && (shade || windColor(this.fillStyle))
    if (color && !arguments.length) {
      const m=this.getTransform(), b=this.canvas.getBoundingClientRect()
      const [tip,left,tail,right] = points.map(([x,y])=>({
        x:b.x+(x*m.a+y*m.c+m.e)*b.width/this.canvas.width,
        y:b.y+(x*m.b+y*m.d+m.f)*b.height/this.canvas.height,
      }))
      // 截到地平线或经度切口时也会画四边形。只有完整箭头的中点位于箭长 98% 处。
      const dx=tip.x-(left.x+right.x)/2,dy=tip.y-(left.y+right.y)/2
      if(Math.hypot(tip.x-.98*dx-tail.x,tip.y-.98*dy-tail.y)<.02) {
        const head={color,tip,tail,dx,dy}
        if(shade && seasonalColors.has(shade)) {
          head.stops=gradients.get(this.fillStyle)
          head.axis=axes.get(this.fillStyle)
          if(qa.crossSeries && head.stops.some(s=>windColor(s.color)==='#65d9f5')) {
            const scale=(qa.equatorY-qa.tropics.firstY)/(23+26/60)
            const latitude=(qa.equatorY-tip.y)*(color==='#c166ff'?-1:1)/scale
            qa.crossSeries.push({time:document.timeline.currentTime,latitude,...head})
          }
        }
        qa.windHeads.push(head)
      }
    }
    return fill.apply(this,arguments)
  }
  const selector = 'button,[role="button"],[role="switch"],[role="tab"]'
  const key = el => {
    const label = (el.getAttribute('aria-label') || el.innerText || el.title || '').trim().replace(/\s+/g,' ')
    const area = el.closest('.ocean-lab')
    const prefix = el.closest('.oc-list') ? area.querySelector('.oc-basins [aria-pressed="true"]')?.innerText :
      el.closest('.oc-card,.oc-dock') ? (area.classList.contains('is-peru')?'剖面':'图谱') : ''
    const group = prefix + (el.parentElement?.classList[0] || el.parentElement?.tagName)
    return group + ' / ' + label
  }
  const seen = el => {
    if (el?.closest('.ocean-lab') && !el.disabled && el.getAttribute('aria-disabled') !== 'true'
      && el.getClientRects().length && getComputedStyle(el).visibility === 'visible') qa.seen[key(el)] = true
  }
  const observer = new MutationObserver(changes => {
    for (const change of changes) {
      const el = change.target.nodeType === 1 ? change.target : change.target.parentElement
      if (!el?.isConnected) continue
      seen(el.closest(selector))
      if (change.attributeName === 'style' || change.attributeName === 'hidden') {
        if (el.style?.display !== 'none') el.querySelectorAll(selector).forEach(seen)
      }
      for (const n of change.addedNodes) if (n.nodeType === 1 && n.isConnected) {
        if (n.matches(selector)) seen(n)
        n.querySelectorAll(selector).forEach(seen)
      }
    }
  })
  observer.observe(document, {subtree:true, childList:true, characterData:true, attributes:true,
    attributeFilter:['disabled','aria-disabled','aria-label','hidden','style']})
  document.addEventListener('click', ev => {
    const el = ev.target.closest(selector)
    if (!ev.isTrusted || !el?.closest('.ocean-lab')) return
    const event = {name:key(el), x:ev.clientX, y:ev.clientY, at:Math.round(performance.now())}
    qa.clicks.push(event)
    setTimeout(() => {
      event.pressed = el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected') ?? el.getAttribute('aria-checked')
      event.values = [...document.querySelectorAll('.ocean-lab input[type="range"]')].filter(e => e.offsetWidth).map(e => e.value)
    }, 0)
  }, true)
  document.addEventListener('pointerdown', ev => {
    if (ev.isTrusted) for (const s of ['input[type="range"]','.feature-card-head','.feature-resize-handle','canvas']) {
      if (ev.target.closest(s)) qa.drags[s] = (qa.drags[s] || 0) + 1
    }
  },true)
  document.addEventListener('input', ev => {
    if (ev.isTrusted && ev.target.matches('.ocean-lab input[type="range"]')) qa.inputs++
  },true)
}

function inspectText() {
  const root = document.querySelector('.ocean-lab')
  const issues = []
  const invalid = root.innerText.match(/NaN|undefined|\bnull\b|\[object|�|Infinity/g)
  if (invalid) issues.push('无效读数 ' + invalid.join(','))
  if (document.documentElement.scrollWidth > innerWidth + 2 || document.documentElement.scrollHeight > innerHeight + 2) issues.push('整页溢出')
  for (const e of root.querySelectorAll('button,h1,h2,h3,p,output,summary,.feature-card-content,.feature-card-title-label,.oc-row,.oc-dock,.oc-legend,.oc-body,.oc-track')) {
    if (!e.clientWidth || !e.innerText.trim()) continue
    if (e.scrollWidth > e.clientWidth+2 || (e.scrollHeight > e.clientHeight+2 && !e.matches('.feature-card-content') && !['auto','scroll'].includes(getComputedStyle(e).overflowY))) {
      issues.push([e.className || e.nodeName,e.innerText.slice(0,55),e.scrollWidth,e.clientWidth,e.scrollHeight,e.clientHeight].join(' | '))
    }
  }
  for (const e of root.querySelectorAll(':scope > header,:scope > nav,.floating-feature-card,dialog,.oc-tools,.oc-legend,.oc-zoom,.oc-dock')) {
    const b = e.getBoundingClientRect()
    if (b.width && (b.left < -2 || b.top < -2 || b.right > innerWidth+2 || b.bottom > innerHeight+2)) issues.push(e.className+' 超出视口')
  }
  return issues
}

function compare(a,b) {
  assert.equal(a.data.length,b.data.length)
  let changed = 0, amount = 0
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.max(...[0,1,2].map(j => Math.abs(a.data[i+j]-b.data[i+j])))
    if (d > 8) changed++
    amount += d
  }
  return {changed, total:a.data.length/4, mean:+(amount*4/a.data.length).toFixed(4)}
}

async function run(browser, round) {
  const [width,height] = sizes[round-1]
  const page = await browser.newPage({viewport:{width,height}, locale:'zh-CN'})
  page.setDefaultTimeout(6500)
  const name = join(out, 'round-'+round)
  const report = {
    url,round,width,height,browser:browser.version(),softwareGL:process.env.SOFTWARE_GL==='1',started:new Date().toISOString(),
    errors:[],warnings:[],resources:[],textChecks:0,overflow:[],gestures:[],shots:[],pixels:[],science:[],
  }
  await page.addInitScript(installProbe)
  if (process.env.NO_HMR === '1' && new URL(url).origin === 'http://localhost:5173') {
    await page.routeWebSocket(/^ws:\/\/localhost:5173\//, ws => ws.send(JSON.stringify({type:'connected'})))
  }
  page.on('pageerror', e => report.errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') report.errors.push(m.text().slice(0,480))
    if (m.type() === 'warning' && report.warnings.length < 16) report.warnings.push(m.text().slice(0,240))
  })
  page.on('response', r => {
    if (r.status() >= 400) report.errors.push(r.status()+' '+r.url())
    if (r.request().resourceType() === 'image') report.resources.push([r.status(),r.url()])
  })
  page.on('requestfailed', r => report.errors.push([r.failure()?.errorText,r.url()]))
  const $ = selector => page.locator(selector)
  const by = name => page.getByRole('button',{name,exact:true})
  const button = t => typeof t === 'string' ? by(t) : t
  const click = t => button(t).click()
  const pause = ms => page.waitForTimeout(ms)
  const shot = async tag => {
    const path = name + '-' + tag + '.jpg'
    await page.screenshot({path,quality:90})
    report.shots.push(path)
  }
  const checkText = async tag => {
    report.textChecks++
    for (const issue of await page.evaluate(inspectText)) if (!report.overflow.some(v => v.issue === issue)) report.overflow.push({tag,issue})
  }
  const pressed = async (t, active=true) => {
    const current = await button(t).evaluate(el => el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected') ?? el.getAttribute('aria-checked'))
    assert.equal(current, String(active), String(t))
  }
  const select = async t => { await click(t); await pressed(t) }
  const drag = async (x,y,dx,dy,steps=9) => {
    await page.mouse.move(x,y)
    await page.mouse.down()
    try { await page.mouse.move(x+dx,y+dy,{steps}) } finally { await page.mouse.up() }
  }
  async function dragRange(input,target,tag) {
    await input.scrollIntoViewIfNeeded()
    const frac = () => input.evaluate(e => (Number(e.value)-Number(e.min))/(Number(e.max)-Number(e.min)))
    const start = await frac()
    const b = await input.boundingBox()
    const length = b.width - 14
    const before = await page.evaluate(() => window.oceanQA.inputs)
    await drag(b.x+7+length*start,b.y+b.height/2,length*(target-start)+(target===0?-4:target===1?4:0),0,9)
    const actual = await frac()
    const after = await input.boundingBox()
    const inputs = await page.evaluate(() => window.oceanQA.inputs) - before
    report.gestures.push({tag,start,target,actual,inputs,before:b,after})
    assert(Math.abs(target-actual) < .05 && (Math.abs(start-target) < .05 || inputs > 0), tag+' 滑块未响应 '+actual)
    assert(Math.abs(b.x-after.x) < 2 && Math.abs(b.width-after.width) < 2, tag+' 滑轨移动')
  }

  async function snapshot() {
    const b=await $('.oc-window').boundingBox()
    const clip={x:Math.floor(b.x+b.width*.14), y:Math.floor(b.y+b.height*.19), width:Math.floor(b.width*.72), height:Math.floor(b.height*.62)}
    const {data} = PNG.sync.read(await page.screenshot({clip}))
    const colors = new Set()
    for (let i = 0; i < data.length; i += 16) colors.add(data.readUInt32BE(i))
    assert(colors.size > 32, '模型区域颜色过少，检查空帧')
    return {data,colors:colors.size}
  }
  async function stability(tag, moving) {
    await pause(220)
    const frames = [await snapshot()]
    for (let i=0; i<2; i++) { await pause(140); frames.push(await snapshot()) }
    const deltas = [compare(frames[0],frames[1]),compare(frames[1],frames[2])]
    report.pixels.push({tag,colors:frames.map(f=>f.colors),deltas})
    assert(deltas.every(d => d.mean < (moving ? 16 : 1)), tag+' 中心区域出现跳变')
    if (moving) assert(deltas.some(d => d.changed > 10), tag+' 动画未推进')
  }
  async function readProbe() {
    const {seen,clicks,...probe} = await page.evaluate(() => window.oceanQA)
    const clicked = new Set(clicks.map(c => c.name))
    report.probe = probe
    report.clicks = clicks
    report.unique = clicked.size
    report.uncovered = Object.keys(seen).filter(key => !clicked.has(key))
  }
  const views = $('.oc-views button'), tabs = $('.oc-tabs button'), seasons = $('.oc-season button')
  const list = $('.oc-list button'), detail = $('.oc-detail'), track = $('.oc-track b')
  const stageButtons = $('.oc-stages button'), winds = $('.oc-wind button'), range = $('.oc-track input')
  const start = $('.oc-start'), speed = $('.oc-speed'), layers = $('.oc-layers button')
  const card = $('.oc-card'), content = $('.feature-card-content'), collapse = $('.collapse-btn')
  const tick = async () => Number(await range.inputValue())
  const btnText = async el => (await el.innerText()).trim()
  const isRunning = async () => await btnText(start) === '暂停'
  const stop = async () => { if (await isRunning()) await click(start) }
  const seek = async p => {
    await range.evaluate((el,n) => {
      el.value = String(n)
      el.dispatchEvent(new Event('input',{bubbles:true}))
    },p)
    assert.equal(await tick(),p)
  }
  const toggle = async t => {
    const old = await t.getAttribute('aria-checked')
    await click(t)
    await pressed(t,old==='false')
  }
  const dot = async () => {
    await pause(100)
    const point = await page.evaluate(() => window.oceanQA.dot)
    assert(point,'追踪点未绘出')
    return point
  }
  async function controls(peru) {
    const val = await tick()
    await click(collapse)
    assert(!await content.isVisible())
    await page.setViewportSize({width:width-4,height:height-6})
    await pause(100)
    assert(!await content.isVisible() && await $('.lesson-brand-logo').isVisible())
    await click(collapse)
    assert(await content.isVisible())
    await page.setViewportSize({width,height})
    await pause(120)
    await click('收起操作')
    assert(!await card.isVisible())
    await click('展开操作')
    assert(await content.isVisible())
    assert.equal(await tick(),val)
    for (let i=0;i<await layers.count();i++) {
      await toggle(layers.nth(i))
      await pause(80)
      if (!peru && i === 4) {
        assert.match(await $('.oc-legend').innerText(),/渔场/)
        await shot('fishing')
      }
      await toggle(layers.nth(i))
    }
    await toggle(layers.last())
    await pressed(layers.last(),false)
    await pause(850)
    await stability(peru?'剖面关闭动效':'地球关闭动效',false)
    const before = await page.evaluate(() => window.oceanQA.paint)
    await pause(220)
    assert.equal(await page.evaluate(() => window.oceanQA.paint),before,'暂停后仍在绘制')
    await checkText('图层')
  }

  async function camera(id) {
    const b = await $('.oc-window').boundingBox()
    const x = b.x+b.width/2, y = b.y+b.height/2
    const progress = await tick()
    await page.mouse.move(x,y)
    const a = await snapshot()
    await drag(x,y,b.width*.17,b.height*.12)
    await pause(210)
    const b1 = await snapshot()
    await page.mouse.move(x,y)
    await page.mouse.wheel(0,-310)
    await pause(180)
    const c = await snapshot()
    const d1 = compare(a,b1), d2 = compare(b1,c)
    report.gestures.push({tag:id,drag:d1,zoom:d2})
    assert(d1.changed>100 && d2.changed>100,id+' 镜头无变化')
    await shot(id+'-near')
    for (const label of ['缩小','放大','回到观察点']) {
      const before = await page.evaluate(() => window.oceanQA.draws)
      await click(label)
      await page.waitForFunction(n=>window.oceanQA.draws>n,before)
    }
    await pause(id==='peru'?170:880)
    assert.equal(await tick(),progress)
    await shot(id+'-focus')
  }

  async function playback(peru) {
    await seek(0)
    assert.equal(await btnText(start),peru?'演示':'追踪')
    const rates = []
    for (const rate of [1,2,.5]) {
      assert.equal(await btnText(speed),rate+'×')
      await page.evaluate(() => { window.oceanQA.playback=[] })
      await click(start)
      assert(await isRunning())
      const a = await tick()
      await page.waitForFunction(v=>Number(document.querySelector('.oc-track input').value)>v,a)
      await page.waitForFunction(()=>window.oceanQA.playback.length>=5)
      await pause(120)
      await click(start)
      const b = await tick()
      await pause(150)
      assert(b>a && b===await tick(),'播放暂停读数异常')
      const samples = await page.evaluate(() => {
        const values = window.oceanQA.playback
        delete window.oceanQA.playback
        return values
      })
      const first = samples[0], last = samples[samples.length-1]
      const dt = samples.slice(1).reduce((sum,v,i)=>sum+Math.min(.12,(v.t-samples[i].t)/1000),0)
      const expected = dt*rate*100/(peru?24:12)
      const actual = last.p-first.p
      rates.push({rate,a,b,dt,expected,actual})
      assert(samples.length>=2 && Math.abs(expected-actual)<.28,'倍速和实际进度不一致 '+JSON.stringify({samples,expected,actual}))
      await click(speed)
      assert.equal(await tick(),b)
    }
    report.gestures.push({tag:peru?'剖面速度':'追踪速度',rates})
    assert.equal(await btnText(speed),'1×')
    await seek(99.7)
    await click(start)
    await page.waitForFunction(() => document.querySelector('.oc-start').innerText.trim()==='重播')
    assert.equal(await tick(),100)
    await click(start)
    await pause(270)
    await click(start)
    assert(await tick()>0 && await tick()<40,'未从头重播')
    await click(start)
    await click('教材与说明')
    const opened = await tick()
    await pause(160)
    assert.equal(await tick(),opened)
    const dialog = $('.oc-help')
    assert(await dialog.isVisible())
    assert.match(await dialog.innerText(),/相对水温/)
    assert.match(await dialog.innerText(),/上升/)
    await checkText('教材与说明')
    if (!peru) await shot('help')
    await click('关闭说明')
    await page.waitForFunction(v=>Number(document.querySelector('.oc-track input').value)>v,opened)
    await click(start)
    const now = await tick(), text = await track.innerText()
    await seek(90)
    await seek(now)
    assert.equal(await track.innerText(),text,'同刻度手动和自动进度不同')
    await click(start)
    await dragRange(range,.25,'播放中拖到四分之一')
    assert(!await isRunning(),'拖动时未暂停')
    for (const dest of [1,0,.63,.14]) await dragRange(range,dest,peru?'剖面进度':'洋流进度')
  }

  async function panels(peru) {
    const before = await card.boundingBox()
    const bar = await $('.feature-card-head').boundingBox()
    await drag(bar.x+bar.width*.4,bar.y+bar.height/2,-16,-17)
    const moved = await card.boundingBox()
    assert(Math.abs(moved.x-before.x)+Math.abs(moved.y-before.y)>3,'卡片拖动无效')
    const handle = $('.feature-resize-handle')
    await click(handle)
    const h = await handle.boundingBox()
    await drag(h.x+h.width/2,h.y+h.height/2,h.x<width*.5?-16:16,-18)
    const resized = await card.boundingBox()
    report.gestures.push({tag:peru?'剖面卡片':'图谱卡片',before,moved,resized})
    assert(Math.abs(resized.width-moved.width)>3 || Math.abs(resized.height-moved.height)>3,'卡片缩放无效')
    await checkText('调整卡片')
    await click('收起操作')
    await click('展开操作')
  }

  async function exercise() {
    await dragRange(range,.25,'首屏直接拖到四分之一')
    await stability('默认洋流',true)
    await controls(false)
    await camera('globe')
    await fishingGrounds('globe')
    await playback(false)
    await panels(false)
    await select(views.nth(1))
    await pause(510)
    await shot('unfold')
    await pause(820)
    await camera('map')
    await atlas()
    await questions()
    await click('复位')
    await click($('.oc-case'))
    await stop()
    await coast()
    await reset()
  }
  // 画面上 y 向下。1 月东北风吹向左下，7 月西南风吹向右上。
  // 固定观察北印度洋，分别比对图例、实际箭头顶点和开关前后的屏幕像素。
  async function checkWinds() {
    const wind=layers.nth(2), motion=layers.last(), keys=$('.oc-legend .wind')
    const seasonKeys=$('.oc-legend :is(.monsoon,.east-asia,.australia)')
    const belts=[
      {key:'trade',name:'信风',color:'#65d9f5',east:false},
      {key:'westerly',name:'西风',color:'#ff843f',east:true},
      {key:'polar',name:'极地东风',color:'#113fa8',legendColor:'#487dee',east:false},
    ]
    const monsoons=summer=>[
      {key:'monsoon',name:summer?'南亚西南季风':'南亚东北季风',color:summer?'#ff6939':'#ac91ff',count:3,dx:summer?1:-1,dy:summer?-1:1},
      {key:'east-asia',name:summer?'东亚东南季风':'东亚西北季风',color:summer?'#ff4f9a':'#d6ff61',count:1,dx:summer?-1:1,dy:summer?-1:1},
      ...(summer?[]:[{key:'australia',name:'澳北西北季风',color:'#c166ff',count:1,dx:1,dy:1}]),
    ]
    const read=()=>page.evaluate(()=>window.oceanQA.windHeads)
    const frame=()=>page.evaluate(()=>{
      const {paint,frameTime,windHeads,windGradients}=window.oceanQA
      return {paint,frameTime,heads:windHeads,gradients:windGradients}
    })
    const legend=async (regions,summer)=>{
      assert.equal(await keys.count(),belts.length)
      assert.equal(await seasonKeys.count(),regions.length)
      assert.equal(await $('.oc-legend .australia').count(),summer?0:1,'澳北西北季风仅在 1 月显示')
      for (const {key,name,color,legendColor=color} of [...belts,...regions]) {
        const icon=$('.oc-legend .'+key)
        assert(await icon.isVisible(),name+' 图例缺失')
        assert.equal(await btnText(icon.locator('..')),name)
        if(regions.some(r=>r.key===key) && key!=='australia')
          assert(await icon.evaluate((el,season)=>el.classList.contains(season),summer?'summer':'winter'),name+' 图例季节错误')
        const rgb=[1,3,5].map(i=>parseInt(legendColor.slice(i,i+2),16)).join(', ')
        const bg=await icon.evaluate(el=>getComputedStyle(el).backgroundImage)
        assert(bg.includes('gradient') && bg.includes(rgb),name+' 图例渐变或颜色错误 '+bg)
      }
    }
    const capture=async tag=>{
      const path=name+'-'+tag+'.png'
      const png=PNG.sync.read(await page.screenshot({path}))
      report.shots.push(path)
      return png
    }
    const visibleHead=(head,on,off)=>{
      const {tip,tail,color}=head
      const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
      const x=Math.round((tip.x+tail.x)*.5),y=Math.round((tip.y+tail.y)*.5)
      let matching=0
      for(let j=y-4;j<=y+4;j++) for(let i=x-4;i<=x+4;i++) {
        if (i<0||j<0||i>=on.width||j>=on.height) continue
        const k=(j*on.width+i)*4
        if(rgb.every((v,c)=>Math.abs(on.data[k+c]-v)<65)
          && rgb.some((_,c)=>Math.abs(on.data[k+c]-off.data[k+c])>16)) matching++
      }
      return matching
    }
    const rgbOf=color=>color.startsWith('#')
      ? [1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
      : color.match(/[\d.]+/g).slice(0,3).map(Number)
    function crossPalette(tag,color,axis,stops,eq,scale,summer) {
      const sign=summer?1:-1
      const source=rgbOf('#65d9f5'), dest=rgbOf(color)
      const ratio=rgb=>{
        const d=dest.map((n,i)=>n-source[i])
        return d.reduce((sum,n,i)=>sum+n*(rgb[i]-source[i]),0)/d.reduce((sum,n)=>sum+n*n,0)
      }
      const stages=stops.map(({offset,color})=>{
        const rgb=rgbOf(color)
        const y=axis.y0+(axis.y1-axis.y0)*offset
        return {latitude:sign*(eq-y)/scale,offset,rgb,weight:ratio(rgb)}
      })
      const edge=stages.findIndex(s=>Math.abs(s.latitude)<.1)
      assert(edge>0 && stages[0].latitude<0,tag+' 渐变应由信风一侧开始，至赤道仍为青色')
      for(const s of stages.slice(0,edge+1))assert.deepEqual(s.rgb,source,tag+' 源区信风颜色错误')
      assert(Math.abs(stages.at(-1).latitude-5)<.1,tag+' 应在越过赤道 5° 附近完成换色')
      assert.deepEqual(stages.at(-1).rgb,dest,tag+' 季风区颜色错误')
      assert(stages.length>edge+2,tag+' 赤道与 5° 间缺少过渡色标')
      for(let i=edge+1;i<stages.length;i++){
        const a=stages[i-1],b=stages[i]
        assert(b.latitude>a.latitude && b.weight>a.weight,tag+' 跨赤道色标应逐步由青色过渡到季风色')
      }
      return stages
    }
    // 直接核对画面上飘带中心线附近的像素。带符号纬度正值指风吹向的半球。
    function crossPixels(tag,turn,on,off) {
      const {line,stages,equatorY,scale,sign}=turn
      const wanted=[-2,2.5,7]
      const matches=[]
      for(const latitude of wanted){
        const y0=equatorY-sign*latitude*scale
        let best=Infinity, sample
        for(let y=Math.floor(y0)-2;y<=Math.floor(y0)+2;y++) {
          const lat=sign*(equatorY-y-.5)/scale
          if(Math.abs(lat-latitude)>.9)continue
          const i=line.findIndex((p,i)=>i>0&&(p.y-y-.5)*(line[i-1].y-y-.5)<=0)
          if(i<1)continue
          const p=line[i-1],q=line[i]
          const x0=p.x+(q.x-p.x)*(y+.5-p.y)/(q.y-p.y)
          const k=stages.findIndex(s=>s.latitude>=lat)
          const u=k>0?stages[k-1]:stages.at(-1),v=k>0?stages[k]:u
          const expected=u.rgb.map((n,j)=>u===v?n:Math.round(n+(v.rgb[j]-n)*(lat-u.latitude)/(v.latitude-u.latitude)))
          for(let x=Math.floor(x0)-1;x<=Math.floor(x0)+1;x++){
            if(x<0||y<0||x>=on.width||y>=on.height)continue
            const key=(y*on.width+x)*4
            const actual=Array.from(on.data.subarray(key,key+3))
            if(!actual.some((n,j)=>Math.abs(n-off.data[key+j])>16))continue
            const error=Math.max(...actual.map((n,j)=>Math.abs(n-expected[j])))
            if(error<best){best=error;sample={x,y,lat,expected,actual,error}}
          }
        }
        assert(best<65,tag+' 跨赤道风路 '+latitude+'° 处颜色未匹配 '+JSON.stringify(sample))
        matches.push(sample)
      }
      return matches
    }
    function crossings(tag,summer,regions,tracks,equatorY,tropics,heads) {
      const result=[]
      assert(Number.isFinite(equatorY),tag+' 未绘制红色赤道实线')
      const scale=(equatorY-tropics.firstY)/(23+26/60)
      for(const {name,color,count} of regions) {
        const lines=tracks[color]??[]
        assert.equal(lines.length,count,tag+' '+name+' 飘带数量错误')
        const crossing=lines.filter(({line})=>(line[0].y-equatorY)*(line.at(-1).y-equatorY)<0)
        const expected=color==='#ff6939'?2:color==='#c166ff'?1:0
        assert.equal(crossing.length,expected,tag+' '+name+' 跨赤道风路数量不符')
        for(const {line,axis,stops} of crossing) {
          const start=line[0],end=line.at(-1)
          const turn=line.reduce((a,b)=>a.x<b.x?a:b)
          const distances=line.slice(1).map((b,i)=>Math.hypot(b.x-line[i].x,b.y-line[i].y))
          const length=distances.reduce((a,b)=>a+b,0)
          assert(Math.max(...distances)<length*.2,tag+' '+name+' 跨赤道飘带断开')
          assert(summer?start.y>equatorY&&end.y<equatorY:start.y<equatorY&&end.y>equatorY,
            tag+' '+name+' 穿越赤道方向错误')
          assert(turn.x<start.x-1 && turn.x<end.x-1 && Math.abs(turn.y-equatorY)<length*.15,
            tag+' '+name+' 应在赤道附近由向西转为向东')
          const head=heads.find(h=>h.color===color && Math.hypot(h.tail.x-end.x,h.tail.y-end.y)<1)
          assert(head?.axis,tag+' '+name+' 箭头缺少跨赤道渐变')
          assert.deepEqual(head.axis,axis,tag+' '+name+' 箭身与箭头渐变坐标不一致')
          assert.deepEqual(head.stops,stops,tag+' '+name+' 箭身与箭头色标不一致')
          const stages=crossPalette(tag,color,axis,stops,equatorY,scale,summer)
          result.push({name,start,turn,end,equatorY,points:line.length,length,line,axis,stops,stages,scale,sign:summer?1:-1})
        }
      }
      return result
    }
    // 动效会使洋流纹理同时移动。单独比较同色箭尖的位置，排除仅海水流动的情况。
    async function checkWindMotion(tag,view,regions,heads,turns) {
      const pos=await tick()
      if(turns.length)await page.evaluate(()=>{window.oceanQA.crossSeries=[]})
      await toggle(motion)
      await page.waitForFunction(()=>window.oceanQA.windHeads.length>0)
      await pause(190)
      const a=await capture(tag+'-moving-a')
      const frames=[await frame()]
      for(let i=0;i<2;i++) {
        await pause(180)
        frames.push(await frame())
      }
      const b=await capture(tag+'-moving-b')
      const sequences=[]
      if(turns.length) {
        await page.waitForFunction(xs=>xs.every(x=>{
          const rows=window.oceanQA.crossSeries.filter(h=>Math.abs(h.axis.x0-x)<.1)
          const a=rows.find(h=>h.latitude<0)
          const b=a&&rows.find(h=>h.time>a.time&&h.latitude>0&&h.latitude<5)
          return b&&rows.some(h=>h.time>b.time&&h.latitude>5)
        }),turns.map(t=>t.axis.x0),{timeout:10000})
        const series=await page.evaluate(()=>{
          const s=window.oceanQA.crossSeries
          delete window.oceanQA.crossSeries
          return s
        })
        for(const turn of turns) {
          const trace=series.filter(h=>Math.abs(h.axis.x0-turn.axis.x0)<.1)
          for(const h of trace) {
            assert.deepEqual(h.axis,turn.axis,tag+' 动效改变了跨赤道变色位置')
            assert.deepEqual(h.stops,turn.stops,tag+' 移动中箭头色标与箭身不一致')
          }
          sequences.push({name:turn.name,axis:turn.axis,trace:trace.map(({time,latitude,tip})=>({time,latitude,tip}))})
        }
      }
      await toggle(motion)
      await pause(200)
      const frozen=await read()
      assert.deepEqual(frozen,heads,tag+' 关闭动效后未恢复静态风向')
      await pause(210)
      assert.deepEqual(await read(),frozen,tag+' 关闭动效后风带仍在移动')
      assert.equal(await tick(),pos,tag+' 开关风带动效改变了洋流追踪进度')
      const delta=compare(a,b)
      const samples=[]
      for (const {name,color} of [...belts,...regions]) {
        const count=heads.filter(h=>h.color===color).length
        if(!count)continue // 球面会裁去地平线背后的风带。
        let moved=0,forward=0,maxMove=0
        const gradient=frames.find(f=>f.gradients[color])?.gradients[color]
        for (let i=1;i<frames.length;i++) {
          const next=frames[i].heads.filter(h=>h.color===color)
          if(!next.length)continue
          for(const h of frames[i-1].heads.filter(h=>h.color===color)){
            const distance=q=>Math.hypot(q.tip.x-h.tip.x,q.tip.y-h.tip.y)
            const near=next.reduce((a,b)=>distance(a)<distance(b)?a:b)
            const d=distance(near)
            if (d<.1)continue
            moved++
            maxMove=Math.max(maxMove,d)
            if((near.tip.x-h.tip.x)*h.dx+(near.tip.y-h.tip.y)*h.dy>0)forward++
          }
        }
        samples.push({name,color,count,moved,forward,maxMove,gradient})
      }
      const animation={samples,sequences,delta,paints:frames.map(f=>f.paint),times:frames.map(f=>f.frameTime)}
      report.gestures.push({tag,animation})
      assert(delta.changed>20 && frames.at(-1).paint>frames[0].paint,tag+' 无连续动画帧')
      for(const s of samples) {
        assert(s.gradient?.count>0 && s.gradient.stops.length>=3,tag+' '+s.name+' 未绘制渐变飘带')
        assert(s.moved>0,tag+' '+s.name+' 箭尖未移动')
        if(view==='map')assert(s.forward>0,tag+' '+s.name+' 没有顺风推进的箭尖')
      }
    }
    await page.evaluate(()=>{
      Object.assign(window.oceanQA,{watchWinds:true,windHeads:[],windGradients:{},windTracks:{},windLabels:[]})
    })
    await pressed(motion,false)
    for(const view of ['map','globe']) {
      if (view==='globe') await select(views.first())
      await pause(view==='globe'?1300:850)
      await pressed(tabs.nth(1))
      for(const summer of [false,true]) {
        const label=summer?'西南季风':'东北季风', regions=monsoons(summer)
        const tag='winds-'+view+'-'+(summer?'july':'january')
        await select(seasons.nth(Number(summer)))
        await pause(155)
        await pressed(wind)
        assert((await $('.oc-copy').innerText()).includes(label),tag+' 成因与季节不符')
        await legend(regions,summer)
        await checkText(tag)
        const heads=await read()
        const regular=heads.filter(h=>belts.some(b=>b.color===h.color))
        const monsoon=heads.filter(h=>h.color===regions[0].color)
        const {tracks,boxes,equatorY,tropics,latitudes}=await page.evaluate(()=>{
          const {windTracks,windLabels,equatorY,tropics,ink}=window.oceanQA
          return {tracks:windTracks,boxes:windLabels,equatorY,tropics,latitudes:ink.filter(l=>l.text.includes('°'))}
        })
        const turns=view==='map'?crossings(tag,summer,regions,tracks,equatorY,tropics,heads):[]
        if(view==='map') {
          assert(tropics?.dash.length && tropics.firstY<equatorY,tag+' 黄色虚线回归线缺失')
          for(const l of latitudes)assert.match(l.text,/^23°26′[NS]$/)
        }
        assert(regular.length>0,tag+' 未绘制常年风向')
        assert(heads.every(h=>[...belts,...regions].some(r=>r.color===h.color)),tag+' 季风颜色或季节不符')
        assert(Object.keys(tracks).every(c=>regions.some(r=>r.color===c)),tag+' 季风飘带未随季节切换')
        const regional=regions.map(r=>({...r,arrows:heads.filter(h=>h.color===r.color)}))
        for(const r of regional) {
          // 东亚与澳北可能在球面地平线外。平面图逐支核验，球面图按实际投影核对。
          if(view==='map'||r.color===regions[0].color)assert.equal(r.arrows.length,r.count,tag+' '+r.name+' 箭头数量错误')
          else assert(r.arrows.length<=r.count,tag+' '+r.name+' 箭头重复')
          for(const h of r.arrows) {
            if(view==='map'||r.color===regions[0].color)
              assert(h.dx*r.dx>0&&h.dy*r.dy>0,tag+' '+r.name+' 风向错误 '+JSON.stringify(h))
            assert(!boxes.some(b=>h.tip.x>=b.x&&h.tip.x<=b.x+b.w&&h.tip.y>=b.y&&h.tip.y<=b.y+b.h),
              tag+' '+r.name+' 箭尖被标签遮挡')
          }
        }
        const on=await capture(tag)
        await toggle(wind)
        await pause(155)
        assert.equal(await keys.count(),0,tag+' 关闭后常年风带图例残留')
        assert.equal(await seasonKeys.count(),0,tag+' 关闭后季风图例残留')
        assert.deepEqual(await read(),[],tag+' 关闭后画布仍有风向标记')
        assert.deepEqual((await frame()).gradients,{},tag+' 关闭后仍有风带渐变')
        const off=await capture(tag+'-off')
        for(const turn of turns)turn.pixels=crossPixels(tag,turn,on,off)
        const windPixels=regular.map(h=>visibleHead(h,on,off))
        const seasonalPixels=monsoon.map(h=>visibleHead(h,on,off))
        const categories=belts.map(({name,color,east})=>{
          const arrows=regular.filter(h=>h.color===color)
          const visible=regular.filter((h,i)=>h.color===color && windPixels[i]>0).length
          const direction=arrows.filter(h=>east?h.dx>0:h.dx<0).length
          return {name,color,count:arrows.length,visible,direction}
        })
        for (const r of regional)r.pixels=r.arrows.map(h=>visibleHead(h,on,off))
        report.science.push({tag,label,monsoon,windPixels,seasonalPixels,categories,regional,turns,equatorY,tropics,latitudes})
        if(view==='map') {
          for(const c of categories) {
            assert(c.count>0 && c.visible>0,tag+' '+c.name+' 无可见箭头 '+JSON.stringify(c))
            assert.equal(c.direction,c.count,tag+' '+c.name+' 存在东西向相反的箭头')
          }
        }
        assert(windPixels.some(n=>n>0),tag+' 未见常年风箭头变化')
        for(const r of regional)
          assert(r.pixels.every(n=>n>0),tag+' '+r.name+' 箭头被遮挡 '+r.pixels)
        await toggle(wind)
        await pause(155)
        await legend(regions,summer)
        assert.deepEqual(await read(),heads,tag+' 重新开启风带后箭头位置或方向不一致')
        await checkWindMotion(tag,view,regions,heads,turns)
      }
    }
    await page.evaluate(()=>{window.oceanQA.watchWinds=false})
  }

  // / 斜线在截图中向右上延伸。只计开启渔场后新增的玫红像素，
  // 比较右上与右下方向的连续像素，排除地名、洋流和旧版实心小圆。
  function hatchStats(off,on,rect) {
    const {width:w,height:h}=on
    const x0=Math.max(0,Math.floor(rect.x)), x1=Math.min(w,Math.ceil(rect.x+rect.width))
    const y0=Math.max(0,Math.floor(rect.y)), y1=Math.min(h,Math.ceil(rect.y+rect.height))
    const mask=new Uint8Array(w*h)
    let pixels=0,slash=0,reverse=0
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++) {
      const k=(y*w+x)*4
      const [r,g,b]=[on.data[k],on.data[k+1],on.data[k+2]]
      if(r>g+28 && b>g+4 && r-g>off.data[k]-off.data[k+1]+20) {
        mask[y*w+x]=1
        pixels++
      }
    }
    for(let y=y0+1;y<y1-1;y++)for(let x=x0;x<x1-1;x++)if(mask[y*w+x]) {
      slash+=mask[(y-1)*w+x+1]
      reverse+=mask[(y+1)*w+x+1]
    }
    return {pixels,slash,reverse}
  }

  async function fishingGrounds(view) {
    const flat=view==='map', tag='fish-'+view, button=layers.nth(4)
    const key=$('.oc-legend .fish')
    const box=await $('.oc-window').boundingBox()
    const clip={x:Math.ceil(box.x),y:Math.ceil(box.y),width:Math.floor(box.width)-1,height:Math.floor(box.height)-1}
    const labels=()=>page.evaluate(()=>window.oceanQA.ink.map(v=>v.text).filter(t=>t.endsWith('渔场')))
    // 主断言使用完整画面的实际像素。另取地球底图，防止文字移动掩盖条纹消失或残留。
    const capture=async (state,model=false)=>{
      const path=name+'-'+tag+'-'+state+(model?'-surface':'')+'.png'
      const style=model?'.ocean-lab :is(.oc-flow,.oc-legend,.oc-zoom) {visibility:hidden!important}':''
      const image=PNG.sync.read(await page.screenshot({path,clip,style}))
      report.shots.push(path)
      return image
    }
    await pressed(layers.last(),false)
    await pressed(button,false)
    assert(!await key.isVisible())
    assert.deepEqual(await labels(),[])
    const pos=await tick()
    const off=await capture('off'), base=await capture('off',true)
    await toggle(button)
    await pause(210)
    assert(await key.isVisible())
    assert.match(await btnText(key.locator('..')),/渔场/)
    const pattern=await key.evaluate(el=>getComputedStyle(el).backgroundImage)
    assert.match(pattern,/repeating-linear-gradient\(135deg/,'图例缺少右上方向的斜线纹样')
    assert.match(pattern,/rgb\(217, 19, 99\)/,'图例缺少玫红线条')
    await checkText(tag)
    await shot(tag+'-legend')
    const names=await labels()
    const on=await capture('on'), surface=await capture('on',true)
    const mapW=Math.min(box.width*.966,box.height*1.96)
    const centers=[['秘鲁渔场',-79,-12],['北海道渔场',146,42],['纽芬兰渔场',-52,47],['北海渔场',2,57]]
    const areas=[]
    for(const [label,lon,lat] of flat?centers:centers.slice(0,1)) {
      assert(names.includes(label),tag+' 缺少'+label)
      const radius=Math.max(9,mapW*14/360)
      const zone=flat?{
        x:box.width/2+(((lon-150+540)%360)-180)*mapW/360-radius,
        y:box.height/2-lat*mapW/360-radius,
        width:2*radius,height:2*radius,
      }:{x:on.width*.2,y:on.height*.2,width:on.width*.6,height:on.height*.6}
      const visible=hatchStats(off,on,zone), isolated=hatchStats(base,surface,zone)
      areas.push({label,visible,isolated})
    }
    await toggle(button)
    await pause(210)
    assert(!await key.isVisible())
    assert.deepEqual(await labels(),[])
    assert.equal(await tick(),pos)
    const restored=compare(base,await capture('back',true))
    report.pixels.push({tag,names,areas,restored,pattern})
    for(const {label,visible,isolated} of areas) {
      assert(isolated.pixels>=5 && visible.pixels>0,tag+' '+label+' 海面未见斜线 '+JSON.stringify({visible,isolated}))
    }
    for(const kind of ['visible','isolated']) {
      const diff=areas.reduce((sum,a)=>sum+a[kind].slash-a[kind].reverse,0)
      assert(diff>0,tag+' '+kind+' 未识别右上方向的斜纹')
    }
    assert(restored.mean<.1,tag+' 关闭渔场后底图没有还原')
  }

  async function antarctic() {
    await pause(830)
    await pressed('南大洋')
    assert.match(await track.innerText(),/南极环流/)
    const area=await $('.oc-window').boundingBox()
    const mapW=Math.min(area.width*.966,area.height*1.96)
    const route=[]
    for(const p of [5,25,50,75,95]) {
      const point=await tracePoint('南极环流',p)
      if (route.length) {
        const dx=point.x-route[route.length-1].x
        // 等经纬图跨越左右切口时把经度变化还原为连续的最短差。
        assert(dx-Math.round(dx/mapW)*mapW<0,'南极环流未向西追踪')
      }
      route.push(point)
      if (p===50) await shot('antarctic-map')
    }
    await select(views.first())
    await pause(1270)
    await pressed('南大洋')
    assert.equal(await tick(),95)
    await seek(0)
    await click(start)
    await pause(900)
    await stop()
    const reached=await tick()
    assert(reached>0 && reached<100,'南极环流未推进')
    const from=await tracePoint('南极环流',reached)
    await shot('antarctic-globe')
    const to=await tracePoint('南极环流',55)
    assert(Math.hypot(to.x-from.x,to.y-from.y)>15,'球面追踪标记未移动')
    report.science.push({tag:'南极环流',route,reached,from,to})
    await checkText('南大洋球面追踪')
    await select(views.nth(1))
    await pause(1270)
    assert.equal(await tick(),55)
  }

  async function upwelling() {
    const box=await $('.oc-window').boundingBox()
    const clip={x:Math.ceil(box.x),y:Math.ceil(box.y+box.height*.1),width:Math.floor(box.width)-1,height:Math.floor(box.height*.8)}
    const get=async()=>PNG.sync.read(await page.screenshot({clip}))
    await pressed(layers.nth(3))
    const on=await get()
    await shot('upwelling-on')
    await toggle(layers.nth(3))
    await pause(250)
    const off=await get()
    await shot('upwelling-off')
    await toggle(layers.nth(3))
    await pause(240)
    const back=await get()
    const area=compare(on,off), restored=compare(on,back)
    let arrows=0, retained=0
    const hue=(d,i)=>d[i]>212&&d[i+1]>109&&d[i+1]<208&&d[i+2]<145?1:d[i]<120&&d[i+1]>123&&d[i+1]<209&&d[i+2]>209?2:0
    for(let i=0;i<on.data.length;i+=4) {
      const before=hue(off.data,i)
      if (before) { arrows++; if (before===hue(on.data,i)) retained++ }
    }
    report.pixels.push({tag:'全球上升流色带',area,restored,arrows,retained})
    assert(area.changed>50 && restored.mean<.5,'开关上升流后图像无变化或未恢复')
    assert(arrows>50 && retained/arrows>.9,'上升流区域影响寒暖流箭带辨识')
  }

  async function tracePoint(label,p) {
    await seek(p)
    // 高负载时下一帧可能晚于 100ms。等画布真正画出当前进度后，再在对应像素取色。
    await page.waitForFunction(value => window.oceanQA.dot && window.oceanQA.dotProgress===value,p)
    const pt=await dot()
    const x=Math.round(pt.x), y=Math.round(pt.y)
    const {data}=PNG.sync.read(await page.screenshot({clip:{x,y,width:1,height:1}}))
    const color=Array.from(data.subarray(0,3))
    report.science.push({label,p,pt,color})
    assert(color[0]>225 && color[1]>176 && color[2]<210,label+' 的追踪标记在 '+p+'% 被遮挡 '+color.join(','))
    return pt
  }
  async function atlas() {
    await select(tabs.first())
    for (const [i,basin] of ['太平洋','大西洋','印度洋','南大洋'].entries()) {
      await select(basin)
      await pause(840)
      await shot('basin-'+i)
      if (i===0) {
        await upwelling()
        await fishingGrounds('map')
      }
      for (const summer of [false,true]) {
        await select(seasons.nth(Number(summer)))
        const names = await list.allInnerTexts()
        assert(names.length>=2)
        if (i===1 || i===2) assert.equal(names.some(n=>n.includes('赤道逆流')),i===1?summer:!summer)
        for (const [j,label] of names.entries()) {
          await select(list.nth(j))
          const info = await detail.innerText()
          const name = await track.innerText()
          assert(name.includes(label) && info.includes(label),label+' 与追踪进度或详情不一致')
          assert.equal(await tick(),0)
          const cold = /寒流|西风漂流|南极环流/.test(label) || (label==='索马里洋流' && summer)
          assert.equal(await btnText($('.oc-detail small')),cold?'寒流':'暖流')
          assert.equal(await list.nth(j).locator('i').getAttribute('class'),cold?'cold':'warm')
          if (!summer && (label==='日本暖流' || label==='秘鲁寒流')) {
            await pause(800)
            for (const p of [50,70,80,90,100]) await tracePoint(label,p)
            if (label==='秘鲁寒流') await shot('peru-trace-end')
          }
          if (/北印度洋季风洋流|索马里洋流/.test(label)) {
            if (label==='索马里洋流') assert.match(info,summer?/东北/:/西南/)
            else assert.match(info,summer?/呈顺时针/:/逆时针/)
            await pause(800)
            const from = await tracePoint(label,12)
            await tracePoint(label,50)
            const to = await tracePoint(label,82)
            assert(summer ? to.x>from.x : to.x<from.x,'季风洋流投影未随季节换向')
            if (label==='索马里洋流') assert(summer ? to.y<from.y : to.y>from.y)
            report.science.push({label,summer,from,to})
            await shot((label==='索马里洋流'?'somali':'monsoon')+Number(summer))
          }
          if (summer && label==='南极环流') await antarctic()
          await checkText(basin+label)
          report.science.push({basin,summer,label,cold,info})
        }
      }
    }
    await select('太平洋')
    await pause(850)
    const hit = await page.evaluate(()=>window.oceanQA.ink.find(v=>v.text==='日本暖流') ??
      window.oceanQA.ink.find(v=>v.text!=='秘鲁寒流' && /寒流|暖流/.test(v.text)))
    assert(hit,'地图中缺少可点字幕')
    await page.mouse.click(hit.x,hit.y)
    assert((await track.innerText()).includes(hit.text),'点击地图标签未选择洋流')
    report.gestures.push({tag:'点击地图',...hit})
    await select(tabs.nth(1))
    for (const [i,n] of ['太平洋北赤道暖流','北太平洋暖流','北印度洋季风洋流'].entries()) {
      await click($('.oc-causes button').nth(i))
      assert((await track.innerText()).includes(n))
      await pressed(layers.nth(2))
      await checkText(n+' 成因')
    }
    await checkWinds()
    await click($('.oc-case'))
    await stop()
    await pressed(views.nth(2))
    await select(views.nth(1))
    await pressed(tabs.nth(1))
    await pause(1250)
    await shot('cause')
  }

  async function questions() {
    await select(tabs.nth(2))
    for (const [i,correct] of [1,0,2].entries()) {
      await select($('.oc-problems button').nth(i))
      assert.equal(await $('.oc-copy').count(),0)
      for (let j=0;j<3;j++) {
        await select($('.oc-causes button').nth(j))
        const feedback = await $('.oc-copy').innerText()
        assert.match(feedback,correct===j?/答对了/:/再想一想/)
        report.science.push({question:i,choice:j,feedback})
        await checkText('问题'+i+'选项'+j)
        if (j===correct) await shot('quiz-'+i)
      }
      if (i===0) {
        await click($('.oc-case'))
        await pressed(views.nth(2))
        await select(views.first())
        await pressed(tabs.nth(2))
      }
      if (i===2) {
        const title=$('.oc-body > h3'), choices=$('.oc-causes button')
        await pressed(seasons.last())
        await pressed(choices.nth(2))
        const original=await title.innerText()
        assert.match(original,/北半球夏季.*索马里洋流/)
        const clearAnswer=async()=>{
          assert.equal(await $('.oc-copy').count(),0,'换月后仍显示上次答题反馈')
          assert.equal(await $('.oc-causes [aria-pressed="true"]').count(),0,'换月后仍选中旧答案')
        }
        await select(seasons.first())
        await clearAnswer()
        const winter=await title.innerText()
        assert.match(winter,/北半球冬季.*索马里洋流/)
        assert.match(await btnText(choices.first()),/^A\s*向西南流，呈暖流性质$/)
        await select(choices.first())
        const feedback=await $('.oc-copy').innerText()
        assert.match(feedback,/答对了/)
        await checkText('索马里洋流冬季答题')
        await shot('quiz-winter-a')
        await select(seasons.last())
        await clearAnswer()
        assert.equal(await title.innerText(),original,'返回 7 月后未恢复原题')
        await checkText('索马里洋流夏季重置')
        await shot('quiz-summer-reset')
        report.science.push({tag:'索马里洋流换月',original,winter,choice:'A',feedback})
      }
    }
  }
  async function coastShots() {
    const buttons = $('.oc-shots button')
    const [home,top,deep] = [0,1,2].map(i=>buttons.nth(i))
    await pressed(home)
    const original = await snapshot()
    let previous = original
    for (const [button,value,tag] of [[top,38.6,'overhead'],[deep,100,'underwater'],[home,100,'panorama']]) {
      const draws = await page.evaluate(()=>window.oceanQA.paint)
      await select(button)
      assert.equal(await tick(),value)
      await pause(140)
      await shot('coast-'+tag+'-moving')
      await pause(1150)
      const current = await snapshot()
      const delta = compare(previous,current)
      const frames = await page.evaluate(()=>window.oceanQA.paint)-draws
      report.gestures.push({tag,value,delta,frames})
      assert(frames>=4 && delta.changed>1000,'镜头未平滑转换 '+tag)
      await checkText(tag)
      await shot('coast-'+tag)
      if (round===4 && tag==='overhead') {
        // 竖屏俯视收起面板时，底部不得越过地层面露出纯蓝天空。
        await click('收起操作')
        for (const far of [false,true]) {
          if (far) { await page.mouse.move(170,226); await page.mouse.wheel(0,1200); await pause(260) }
          await shot('coast-folded-'+Number(far))
          const clip = {x:35,y:Math.floor(height*.67),width:width-70,height:Math.floor(height*.1)}
          const {data} = PNG.sync.read(await page.screenshot({clip}))
          let variation=0
          for (let i=0;i<data.length-4;i+=4) {
            if (Math.abs(data[i]-data[i+4])+Math.abs(data[i+1]-data[i+5])+Math.abs(data[i+2]-data[i+6])>4) variation++
          }
          const ratio=variation*4/data.length
          report.pixels.push({tag:'俯视折叠'+Number(far),ratio})
          assert(ratio>.001,'竖屏俯视时海床下方出现大块纯色，请检查露底')
        }
        await click('展开操作')
        await pressed(top)
        assert.equal(await tick(),value)
      }
      previous = current
    }
    assert(compare(original,previous).mean<1,'水下返回全景未回到原位')
    await seek(27.2)
    await select(top)
    assert.equal(await tick(),27.2)
    await seek(40)
    await pressed(home)
    await select(deep)
    assert.equal(await tick(),40)
    await seek(39.9)
    await pressed(home)
    await seek(100)
    await select(home)
    await pause(1200)
  }

  async function coast() {
    await pressed(views.nth(2))
    assert.match(await $('.oc-legend').innerText(),/面朝北/)
    await seek(100)
    await stability('剖面动态',true)
    await controls(true)
    await camera('peru')
    await coastShots()
    await playback(true)
    const stages = ['沿岸风','表水离岸','冷水上涌','浮游生物','鱼群聚集']
    for (let i=0;i<5;i++) {
      await select(stageButtons.nth(i))
      const p = await tick()
      assert.equal(Math.min(4,Math.floor(p/20)),i)
      const words = await detail.innerText()
      assert.match(words,[/沿岸向北/,/向西离岸/,/营养盐/,/浮游植物/,/饵料/][i])
      await pause(200)
      const labels = await page.evaluate(()=>window.oceanQA.ink.map(v=>v.text))
      assert(labels.includes(['东南信风','表水离岸','冷水上涌','浮游生物','鱼群'][i]),'剖面更新后标注没有同步')
      report.science.push({stage:stages[i],p,words,labels})
      await shot('stage-'+i)
      for (const wind of [0,2,1]) {
        await select(winds.nth(wind))
        assert.equal(await tick(),p)
        const description = await detail.innerText()
        if (wind===0) assert.notEqual(description,words)
        if (wind===2) assert.match(description,/增强/)
        if (wind===1) assert.equal(description,words)
        await checkText(stages[i]+' 风力'+wind)
      }
    }
    for (const mode of [0,2]) {
      await select(winds.nth(mode))
      for (const i of [4,3,2,1,0,4]) {
        await select(stageButtons.nth(i))
        const p = await tick()
        assert.equal(Math.min(4,Math.floor(p/20)),i)
        if (!mode) assert((await stageButtons.nth(i).innerText()).includes(['沿岸风弱','离岸减少','补给减弱','饵料减少','鱼群分散'][i]))
        await checkText('风力'+mode+'点击阶段'+i)
      }
    }
    let last
    for (const k of [0,1,2]) {
      await select(winds.nth(k))
      await pause(180)
      const img = await snapshot()
      if (last) {
        const d = compare(last,img)
        report.pixels.push({tag:'风力'+k,deltas:[d]})
        assert(d.changed>50,'剖面风力变化未画出')
      }
      await shot('wind-'+k)
      last=img
    }
    const boundaries = [0,19.9,20,20.1,39.9,40,40.1,59.9,60,60.1,79.9,80,80.1,99.5,99.9,100]
    for (const p of [...boundaries,...boundaries.slice().reverse()]) {
      await seek(p)
      const i = Math.min(4,Math.floor(p/20))
      await pressed(stageButtons.nth(i))
      const label = await btnText(track)
      assert(label.startsWith(stages[i]),'阶段名称与刻度不一致 '+label)
      assert.equal(Number(label.match(/([\d.]+)%/)?.[1]),p,'读数提前进位 '+label)
      if (p<100) assert.notEqual(await btnText(start),'重播')
      report.science.push({p,label})
    }
    await seek(71.4)
    await panels(true)
    await select(views.nth(1))
    assert.equal(await tick(),0)
    await seek(31.3)
    await select(views.nth(2))
    assert.equal(await tick(),71.4)
    await pressed(winds.last())
    await select(views.first())
    assert.equal(await tick(),31.3)
    await select(views.nth(2))
    await click($('.oc-case'))
    await pressed(views.first())
    assert.match(await track.innerText(),/秘鲁寒流/)
  }
  async function reset() {
    await select(seasons.nth(1))
    await select('印度洋')
    await seek(60)
    await click(speed)
    await click('收起操作')
    await click('复位')
    await pause(380)
    await pressed(views.first())
    await pressed(tabs.first())
    await pressed(seasons.first())
    await pressed('太平洋')
    assert.match(await track.innerText(),/秘鲁寒流/)
    assert.equal(await tick(),0)
    assert.equal(await btnText(speed),'1×')
    for (const [i,on] of [true,true,false,true,false,true].entries()) await pressed(layers.nth(i),on)
    await checkText('复位')
    await shot('reset')
    if (round===3) {
      // 竖屏平板仍有右侧图谱，长洋流的两个端点容易被面板盖住或超出左侧。
      await page.setViewportSize({width:820,height:1110})
      await pause(280)
      const area = await $('.oc-window').boundingBox()
      for(const label of ['北赤道暖流','赤道逆流','南赤道暖流']){
        await select(list.filter({hasText:label}))
        await pause(840)
        for(const progress of [0,50,100]){
          const pt=await tracePoint(label,progress)
          const margin=Math.min(pt.x-area.x,area.x+area.width-pt.x)
          assert(margin>=9,label+' 的追踪白圈超出可视区域 '+progress+'%')
        }
      }
      await shot('pacific-endpoint')
      await click('复位')
    }
    if (round===4) {
      for (const [w,h] of [[1440,850],[1024,768],[844,390],[667,375],[568,320],[390,844]]) {
        await page.setViewportSize({width:w,height:h})
        await pause(260)
        assert(await $('.lesson-brand-logo').isVisible())
        await checkText(w+'×'+h)
        await shot('resize-'+w)
        const area = await $('.oc-window').boundingBox()
        assert(area && area.width>=180 && area.height>=100,'模型区域过小 '+w+'×'+h)
        if (h<=390) {
          await dragRange(range,.25,'矮屏 '+w+' 追踪进度')
          await click(speed)
          await select(views.nth(2))
          await stop()
          await dragRange(range,.65,'矮屏 '+w+' 剖面进度')
          await select(winds.first())
          await select(stageButtons.last())
          await checkText('矮屏 '+w+' 剖面')
          await shot('resize-peru-'+w)
          await dragRange(range,.25,'矮屏 '+w+' 末态倒拖')
          await click('复位')
        }
      }
    }
  }
  try {
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000})
    await $('main.ocean-lab').waitFor({timeout:20000})
    await page.waitForFunction(() => window.oceanQA.draws > 0 && document.querySelector('.lesson-brand-logo')?.naturalWidth > 0, null, {timeout:30000})
    await $('.oc-loading').waitFor({state:'hidden',timeout:30000})
    // 任一地表纹理就绪即可交互。等待其余地表和星空载入，避免将首帧补图计为闪烁。
    await page.waitForFunction(() => {
      const urls = performance.getEntriesByType('resource').filter(r=>r.responseEnd>0).map(r=>r.name)
      return ['Material.001_diffuse.jpg','Material.002_diffuse.jpg','milky-way-6k.jpg'].every(file=>urls.some(url=>url.includes(file)))
    }, null, {timeout:40000})
    await page.evaluate(() => document.fonts.ready)
    await pause(450)
    await checkText('初始')
    await shot('default')
    await exercise()
    await readProbe()
    assert.deepEqual(report.errors,[])
    assert.deepEqual(report.overflow,[])
    assert.deepEqual(report.uncovered,[])
    assert.equal(report.probe.blank,0)
    assert.equal(report.probe.lost,0)
    assert(report.probe.renders > 10 && report.probe.draws > 100 && report.probe.inputs > 15)
    assert(report.science.length >= 5)
    assert(report.science.some(r=>r.tag==='南极环流'),'未覆盖南极环流追踪')
    assert.deepEqual(report.pixels.filter(r=>r.tag.startsWith('fish-')).map(r=>r.tag),['fish-globe','fish-map'])
    report.ok = true
  } catch(e) {
    report.ok = false
    report.failure = e.stack?.slice(0,1800) || String(e)
    console.error('第 '+round+' 轮',report.failure)
    await readProbe().catch(()=>{})
    await shot('fail').catch(()=>{})
    process.exitCode = 1
  } finally {
    report.finished = new Date().toISOString()
    writeFileSync(name+'.json',JSON.stringify(report,null,2))
    console.log(name,report.ok?'PASS':'FAIL',report.clicks?.length,report.unique,'空帧',report.probe?.blank,'掉线',report.probe?.lost,'未覆盖',report.uncovered,'文字',report.overflow,'错误',report.errors)
    await page.close()
  }
}

const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--enable-unsafe-swiftshader','--no-first-run',...(process.env.SOFTWARE_GL==='1'?['--use-angle=swiftshader','--use-gl=angle']:[])]})
try {
  for (const round of rounds) await run(browser,round)
} finally {
  await browser.close()
}
