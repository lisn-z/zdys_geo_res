// 第七、八批手机面板回归。用 Chromium 触摸事件下拖、拉回、滚动和旋屏。
// NODE_PATH 指向独立测试环境，支持 CHROME_PATH、COURSE_URL、COURSE_REPORT。
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
const base = (process.env.COURSE_URL || 'http://localhost:5173').replace(/\/$/, '')
const out = process.env.COURSE_REPORT || join(tmpdir(), 'zdys-mobile-panels')
mkdirSync(out, {recursive:true})
const entries = readFileSync(new URL('../src/routes/index.ts', import.meta.url), 'utf8')
  .split(/^\s*path:\s*'\//m).slice(1).filter(entry => /tags:\s*\[[^\]]*'第[七八]批'/.test(entry))
const ids = process.argv.length > 2 ? process.argv.slice(2) : entries.map(entry => entry.split("'")[0])
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--enable-unsafe-swiftshader']})

async function check(page, id, log) {
  const client = await page.context().newCDPSession(page)
  const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  const shot = tag => page.screenshot({path:join(out,id+'-'+tag+'.jpg'), quality:86})
  const cards = page.locator('.floating-feature-card:visible')
  if(base==='http://localhost:5173')await page.routeWebSocket(/^ws:\/\/localhost:5173\//,ws=>ws.send(JSON.stringify({type:'connected'})))
  await page.goto(base+'/'+id+'/',{waitUntil:'domcontentloaded'})
  if(id==='urban-land-rent')await page.getByRole('button',{name:'模型演示',exact:true}).tap()
  await page.locator('canvas:visible').first().waitFor({timeout:20000})
  if(id==='ocean-currents')await page.locator('.oc-loading').waitFor({state:'hidden',timeout:20000})
  await page.waitForTimeout(350)
  assert(await cards.count()>0,'首次打开没有显示面板')
  await settle()
  const card = await page.locator('.floating-feature-card.variant-control:visible').count()
    ? page.locator('.floating-feature-card.variant-control:visible').first() : cards.first()
  const toggle = card.locator('.collapse-btn').first()
  const head = card.locator('.feature-card-head')
  const content = card.locator('.feature-card-content')
  const bounds = async tag => {
    const r = await card.boundingBox()
    log[tag] = r
    const size = page.viewportSize()
    assert(r && r.x>=-1 && r.y>=-1 && r.x+r.width<=size.width+1 && r.y+r.height<=size.height+1,tag+' 越界 '+JSON.stringify(r))
    return r
  }
  const swipe = async (el, dy, dx=0) => {
    const point = await el.evaluate(e=>{
      const r=e.getBoundingClientRect()
      for(const y of [.5,.68,.35,.16]) for(const x of [.33,.45,.25,.12,.58,.025]) {
        const a=r.x+x*r.width,b=r.y+y*r.height, hit=document.elementFromPoint(a,b)
        if(hit && e.contains(hit) && !hit.closest('canvas,input,select,.collapse-btn,.demo-surface-host'))return {x:a,y:b}
      }
    })
    assert(point,'控件被遮挡 '+await el.getAttribute('class'))
    const send = (type,t) => client.send('Input.dispatchTouchEvent',{type,touchPoints:t===undefined?[]:[{x:point.x+t*dx,y:point.y+t*dy}]})
    await send('touchStart',0)
    for(let k=1;k<=5;k++)await send('touchMove',k/5)
    await send('touchEnd')
    await settle()
  }
  assert(await content.isVisible(),'首次打开主面板未展开')
  const heightGrip=card.locator('.feature-height-grip')
  const checkGrip=async tag=>{
    assert(await heightGrip.isVisible(),tag+'没有高度调节条')
    const visible=await heightGrip.evaluate(el=>{
      const r=el.getBoundingClientRect(), bar=getComputedStyle(el,'::before')
      return bar.content!=='none' && parseFloat(bar.width)>0 && parseFloat(bar.height)>0 &&
        bar.backgroundColor==='rgb(54, 138, 206)' && Number(bar.opacity)>0 &&
        el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
    })
    assert(visible,tag+'蓝色短横条不可见或被遮挡')
  }
  await settle()
  const start = await bounds('start')
  await checkGrip('首次打开')
  await shot('open')
  if (id==='seawater-salinity'||id==='urban-land-rent') {
    const second=await page.locator('.floating-feature-card.collapsed:visible').first().boundingBox()
    assert(second && (second.x+second.width<=start.x+1 || start.x+start.width<=second.x+1 ||
      second.y+second.height<=start.y+1 || start.y+start.height<=second.y+1),'首屏副卡遮挡主操作面板')
  }
  const story = page.locator('[data-mobile-story]').first()
  const hasStory = !['seawater-salinity','atmosphere-vertical-layers','ocean-currents'].includes(id)
  const checkStory = async (tag,r) => {
    if(!hasStory) return
    assert(await story.isVisible(),tag+' 打开操作后讲解消失')
    const s=await story.boundingBox()
    log[tag+'Story']=s
    assert(s.x+s.width<=r.x+1 || r.x+r.width<=s.x+1 || s.y+s.height<=r.y+1 || r.y+r.height<=s.y+1,tag+' 讲解与操作重叠')
  }
  await checkStory('start',start)
  if(hasStory) {
    const grip=story.locator('h2:visible,[data-story-grip]:visible,.ws-over:visible').first()
    await swipe(grip,36)
    assert(Math.abs((await story.boundingBox()).y-log.startStory.y-36)<2,'讲解标题无法移动')
    await swipe(grip,-36)
  }
  const header = await head.boundingBox()
  const dy = Math.min(100,Math.floor((start.height-header.height)*.68))
  await swipe(head,dy)
  const down = await bounds('down')
  assert(dy>8 && down.y-start.y>=dy-2,'标题向下拖动受限')
  await checkGrip('部分下拖后')
  await swipe(head,844-down.y-header.height/2-2)
  const last = await bounds('limit')
  await shot('limit')
  assert(last.height>=header.height-1 && last.y>=down.y-1,'标题丢失')
  assert(!await heightGrip.isVisible(),'仅剩标题时仍显示高度条')
  assert.equal(await toggle.getAttribute('aria-expanded'),'false','拖到底后没有恢复入口')
  await swipe(head,start.y-last.y)
  const back = await bounds('back')
  assert(Math.abs(back.y-start.y)<2 && Math.abs(back.height-start.height)<2,'拉回未恢复')
  const scrollArea = id==='atmosphere-vertical-layers' ? card.locator('.ae-sheet') : content
  const overflow = await scrollArea.evaluate(e=>{e.scrollTop=0;return e.scrollHeight-e.clientHeight})
  if(overflow>4) {
    await swipe(scrollArea,-Math.min(100,(await scrollArea.boundingBox()).height*.7))
    await page.waitForTimeout(280)
    log.scroll = await scrollArea.evaluate(e=>e.scrollTop)
    assert(log.scroll>0,'正文无法触摸滚动')
    assert(Math.abs((await card.boundingBox()).y-start.y)<2,'滚动正文移动了面板')
  }
  await toggle.tap()
  await content.waitFor({state:'hidden'})
  await bounds('folded')
  if(id==='ocean-currents') {
    const region = await page.locator('.oc-window').boundingBox()
    assert(Math.abs(region.y+region.height/2-422)<1,'折叠后球心偏移')
    assert(log.folded.y>region.y+region.height,'标题遮住球面')
  }
  await page.setViewportSize({width:844,height:390})
  await settle()
  assert(!await content.isVisible(),'转屏没有保留折叠状态')
  await toggle.tap()
  await content.waitFor({state:'visible'})
  await settle()
  await shot('landscape')
  await checkStory('landscape',await bounds('landscape'))
  assert(await content.isVisible(),'未能重新展开')
  await page.setViewportSize({width:360,height:740})
  await settle()
  await shot('portrait')
  await checkStory('portrait',await bounds('portrait'))
  assert(await content.isVisible(),'转屏没有保留展开状态')
  const bar = await head.boundingBox()
  await swipe(head,740-bar.y-bar.height/2-2)
  await content.waitFor({state:'hidden'})
  await toggle.tap()
  await content.waitFor({state:'visible'})
  const restored = await bounds('restored')
  assert(restored.height >= log.portrait.height-2,'点加号后高度未还原')
  // 不先挪标题。下方没有余量时也能通过底边拉高，横向的手指偏移不能改变宽度。
  await swipe(heightGrip,52,22)
  const fromBottom=await bounds('fromBottom')
  assert(fromBottom.height-restored.height>=50 && Math.abs(fromBottom.width-restored.width)<1,'贴底时无法单独拉高')
  await swipe(heightGrip,-52)
  const resetHeight=await bounds('resetHeight')
  assert(Math.abs(resetHeight.height-restored.height)<2,'底边拉回高度有误')
  // 即使已经拉到最宽，纵向缩放仍须独立生效。
  await swipe(head,Math.min(0,74-resetHeight.y))
  const handle=card.locator('.feature-resize-handle')
  const before=await bounds('beforeResize')
  const side=(await handle.boundingBox()).x>before.x+before.width/2?1:-1
  await swipe(handle,0,side*140)
  const wide=await bounds('wide')
  assert(Math.abs(before.height-wide.height)<2,'横向缩放时高度跳变')
  await swipe(handle,76,side*8)
  const taller=await bounds('taller')
  assert(Math.abs(taller.width-wide.width)<2,'宽度到顶后漂移')
  assert(taller.height-wide.height>=74,'拉满宽度后不能继续增高')
  await swipe(handle,-56)
  const smaller=await bounds('smaller')
  assert(taller.height-smaller.height>=54,'拉满宽度后不能缩短')
  if (id==='water-recycle'||id==='sponge-city') {
    // 窄长桌面窗口，先在上方放好实验室，再向左或右拉至最宽，保持按住继续向下拉。
    await page.setViewportSize({width:480,height:1396})
    await settle()
    const mouseDown = async el => {
      const r=await el.boundingBox()
      await page.mouse.move(r.x+r.width/2,r.y+r.height/2)
      await page.mouse.down()
      return r
    }
    const title=await mouseDown(head)
    await page.mouse.move(title.x+title.width/2,263+title.height/2,{steps:6})
    await page.mouse.up()
    await settle()
    const grip=await mouseDown(handle)
    const x=grip.x>240 ? 479 : 1
    const y=grip.y+grip.height/2
    await page.mouse.move(x,y,{steps:5})
    await settle()
    const max=await bounds('mouseWide')
    await page.mouse.move(x,y+310,{steps:8})
    await page.mouse.up()
    await settle()
    const grown=await bounds('mouseTall')
    assert(Math.abs(max.width-grown.width)<1 && grown.height-max.height>=308,'窄长窗口拉宽后不能继续增高')
    await shot('resized')
    // 从圆角内缘拖起，不能只测小图标的中心点。
    const cornerX=grip.x>240 ? grown.x+grown.width-8 : grown.x+8
    const cornerY=grown.y+grown.height-8
    await page.mouse.move(cornerX,cornerY)
    await page.mouse.down()
    await page.mouse.move(cornerX,cornerY+96,{steps:6})
    await page.mouse.up()
    await settle()
    const corner=await bounds('outerCorner')
    assert(Math.abs(corner.width-grown.width)<1 && corner.height-grown.height>=94,'在缩放图标外侧拖动未生效')
  }
}
try {
  for(const id of ids){
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN'})
    page.setDefaultTimeout(5000)
    const log={id,errors:[]}
    page.on('pageerror',e=>log.errors.push(e.message))
    try {
      await check(page,id,log)
      assert.deepEqual(log.errors,[])
      console.log(id,'PASS')
    } catch(error) {
      log.failure = error.message
      console.error(id,error.message.slice(0,260))
      await page.screenshot({path:join(out,id+'-fail.jpg')}).catch(()=>{})
      process.exitCode=1
    } finally {
      writeFileSync(join(out,id+'.json'),JSON.stringify(log,null,2))
      await page.close()
    }
  }
}finally{await browser.close()}
