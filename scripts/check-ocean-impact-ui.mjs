// 一次运行检查一轮。COURSE_URL 可为本地开发根目录或 Astro 的 /geo 前缀。
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const { chromium }=createRequire(import.meta.url)('playwright')
const {COURSE_URL='http://localhost:5173',COURSE_REPORT=join(tmpdir(),'ocean-impacts'),CHROME_PATH,WIDTH=1440,HEIGHT=850,ROUND=1}=process.env
const dir=join(COURSE_REPORT,'round-'+ROUND)
mkdirSync(dir,{recursive:true})
const width=+WIDTH,height=+HEIGHT
const browser=await chromium.launch({executablePath:CHROME_PATH,headless:true,args:['--enable-unsafe-swiftshader']})
const mobile=width<=640||height<=540
const page=await browser.newPage({viewport:{width,height},locale:'zh-CN',isMobile:mobile,hasTouch:true})
page.setDefaultTimeout(7000)
const url=COURSE_URL.replace(/\/$/,'')+'/ocean-impacts/'
const log={url,width,height,round:ROUND,clicks:[],drags:[],timeline:[],shots:[],errors:[],warnings:[]}
page.on('pageerror',e=>log.errors.push(e.message))
page.on('console',m=>{
  if(m.type()==='error') (m.text().includes('Failed to load resource')?log.warnings:log.errors).push(m.text().slice(0,400))
})
if(url.startsWith('http://localhost:5173/'))await page.routeWebSocket(/^ws:\/\/localhost:5173\//,ws=>ws.send(JSON.stringify({type:'connected'})))
await page.addInitScript(()=>{
  // WebGL 默认不保留帧缓冲。仅在本帧确实重绘后、浏览器合成前抽样。
  const gl=WebGL2RenderingContext.prototype,clear=gl.clear
  let last=-Infinity
  const probe=document.createElement('canvas')
  probe.width=20;probe.height=12
  const ctx=probe.getContext('2d',{willReadFrequently:true})
  window.probe={frames:0,dark:0,flat:0,minimum:255,peak:0}
  gl.clear=function(...args){
    const r=clear.apply(this,args),c=this.canvas
    if(c.classList?.contains('oi-surface')&&performance.now()-last>225){
      last=performance.now()
      queueMicrotask(()=>{
        ctx.drawImage(c,0,0,20,12)
        const data=ctx.getImageData(0,0,20,12).data
        let min=255,max=0,sum=0
        for(let i=0;i<data.length;i+=4){
          const v=(data[i]+data[i+1]+data[i+2])/3
          sum+=v;min=Math.min(min,v);max=Math.max(max,v)
        }
        const m=window.probe
        m.frames++;m.minimum=Math.min(m.minimum,sum/240);m.peak=Math.max(m.peak,sum/240)
        if(max<12)m.dark++
        if(max-min<3)m.flat++
      })
    }
    return r
  }
  window.clickNo=0
  document.addEventListener('click',e=>{if(e.target.closest('.oi-lab button'))window.clickNo++},true)
  window.addEventListener('webglcontextlost',()=>window.probe.lost=true,true)
})
const loc=(s,i=0)=>page.locator('.oi-lab '+s).nth(i)
const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
const text=(s,i=0)=>loc(s,i).evaluate(e=>e.textContent.trim())
const stats=(ref=false)=>page.locator(ref?'.oi-stat b':'.oi-stat strong').allTextContents()
const ticks=()=>loc('.oi-track input').inputValue()
const shot=async tag=>{
  await settle()
  await page.screenshot({path:join(dir,tag+'.jpg'),quality:84})
  log.shots.push(tag)
}
async function point(el){
  return el.evaluate(e=>{
    e.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
    const r=e.getBoundingClientRect()
    for(const v of [.5,.75,.25,.9,.1])for(const u of [.5,.33,.21,.62,.77]){
      const x=Math.floor(r.left+r.width*u),y=Math.floor(r.top+r.height*v)
      if(e.contains(document.elementFromPoint(x,y)))return {x,y,left:r.left,width:r.width,tag:e.getAttribute('aria-label')||e.title||e.textContent.trim().slice(0,36),n:window.clickNo}
    }
    throw Error('遮挡 '+e.outerHTML.slice(0,160)+' '+JSON.stringify(r))
  })
}
let mode=''
async function click(s,i=0){
  const el=loc(s,i)
  const p=await point(el)
  if(mobile)await page.touchscreen.tap(p.x,p.y)
  else await page.mouse.click(p.x,p.y)
  await page.waitForFunction(n=>window.clickNo>n,p.n,{timeout:1600}).catch(()=>assert.fail(p.tag+' 点击未命中'))
  log.clicks.push([mode,p.tag])
  if(/oi-(scenes|set|cam|tabs|task|path)/.test(s))assert.equal(await el.getAttribute('aria-pressed'),'true',p.tag)
}
const cdp=await page.context().newCDPSession(page)
async function drag(x,y,dx,dy){
  if(mobile){
    const send=(type,t)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:t==null?[]:[{x:x+dx*t,y:y+dy*t}]})
    await send('touchStart',0)
    for(let i=1;i<=4;i++)await send('touchMove',i/4)
    // 松手前停住，防止 Chromium 识别成惯性滑动而把下一次点按当作刹停。
    await page.waitForTimeout(240)
    await send('touchEnd')
  }else{
    await page.mouse.move(x,y);await page.mouse.down()
    await page.mouse.move(x+dx,y+dy,{steps:4});await page.mouse.up()
  }
  await settle()
}
async function range(s,t){
  const e=loc(s),p=await point(e)
  const r=await e.evaluate(e=>({min:+e.min,max:+e.max,now:+e.value}))
  const left=p.left+8,d=p.width-16,x=left+d*(r.now-r.min)/(r.max-r.min)
  await drag(x,p.y,left+d*t-x,0)
  const val=+(await e.inputValue())
  log.drags.push([mode,p.tag,r.now,val])
  assert(Math.abs((val-r.min)/(r.max-r.min)-t)<.07,p.tag+' 滑条未对齐 '+val)
  return val
}
async function select(a,i){
  const e=page.locator('.oi-guide .oi-set').nth(a).locator('button').nth(i)
  const p=await point(e)
  if(mobile)await page.touchscreen.tap(p.x,p.y)
  else await page.mouse.click(p.x,p.y)
  assert.equal(await e.getAttribute('aria-pressed'),'true',p.tag)
  log.clicks.push([mode,p.tag])
}
const stop=async i=>{
  await click('.oi-stops button',i)
  const t=+(await ticks())
  assert.equal(t,i*250)
  assert.equal(await loc('.oi-stops button',i).getAttribute('aria-current'),'step')
  const label=await loc('.oi-track input').getAttribute('aria-valuetext')
  assert.equal(label,mode==='voyage'?(22.5*i).toFixed(1)+' 小时':mode==='spill'?(12*i).toFixed(1)+' 小时':25*i+'%')
  const values=await stats()
  assert(values.length>=2 && !/NaN|undefined|Infinity/.test(values.join('')))
  log.timeline.push([mode,i,label,values,await text('.oi-story p')])
}
async function cases(){
  if(mode==='climate'){
    const rain=[]
    for(let i=0;i<3;i++){
      await select(0,i)
      const [name,r]=await stats()
      assert.equal(name,['偏冷','基准','偏暖'][i])
      rain.push(+r)
    }
    assert(rain[0]<rain[1]&&rain[1]<rain[2])
    await select(1,1)
    assert(+(await stats())[1]<rain[2])
    await select(1,0)
  }else if(mode==='voyage'){
    await select(0,0)
    await click('.oi-path',0)
    assert.deepEqual((await stats()).slice(0,2),['8 节','90.0 h'])
    await click('.oi-path',1)
    assert.deepEqual((await stats()).slice(0,2),['12 节','67.5 h'])
    await click('.oi-path',0);await select(0,1)
    assert.equal((await stats())[1],'45.0 h')
    const a='input[aria-label="对水船速"]',b='input[aria-label="洋流流速"]'
    await range(a,1);await range(b,0)
    assert.deepEqual((await stats()).slice(0,2),['20 节','36.0 h'])
    await range(a,0);await range(b,1)
  }else if(mode==='fish'){
    for(let coast=0;coast<2;coast++){
      await select(0,coast)
      for(let i=0;i<3;i++){
        await select(1,i)
        assert.deepEqual(await stats(),Array(3).fill(String(Math.round(100*(.23+i*.385)))))
      }
      await page.waitForTimeout(940)
      await shot(coast?'peru':'hokkaido')
    }
  }else{
    for(let i=0;i<3;i++){
      await select(0,i);await select(1,i)
      if(i!==2)await select(2,i)
      const ss=(await text('.oi-shore')).match(/\d+/g).map(Number)
      const n=ss.reduce((a,b)=>a+b)
      assert(n>=0&&n<=720)
      assert.equal((await stats())[1],n>0&&n<7.2?'<1%':n>712.8&&n<720?'>99%':Math.round(100*n/720)+'%')
      if(i===2)assert(n>0,'向岸风未触岸')
    }
  }
}
async function exercise(i){
  mode=['climate','voyage','fish','spill'][i]
  await click('.oi-scenes button',i)
  await click('.oi-tools button',0)
  assert.equal(await page.locator('.oi-guide .oi-set').count(),[2,1,2,3][i],'实验显示了其他场景的控件')
  assert.match(await text('.oi-story h2'),[/同纬度/,/航程/,/海水运动/,/污染/][i])
  for(let j=0;j<5;j++)await stop(j)
  await cases()
  const base=await stats()
  await click('.oi-save');await select(0,0)
  const changed=await stats()
  assert.deepEqual(await stats(true),base)
  await click('.oi-compare button',0)
  assert.deepEqual(await stats(),base);assert.deepEqual(await stats(true),changed)
  await click('.oi-compare button',1)
  assert.equal(await loc('.oi-key:not(.oi-plankton)').count(),0)
  await click('.oi-tabs button',1)
  for(let j=0;j<3;j++){
    await click('.oi-task button',j)
    assert.equal(await text('.oi-answer b'),j===[1,2,0,1][i]?'判断正确':'再想一想')
  }
  await click('.oi-tabs button',0)
  for(let j=0;j<3;j++){
    const sw='.oi-flags button'
    for(const v of ['false','true']){
      await click(sw,j)
      assert.equal(await loc(sw,j).getAttribute('aria-checked'),v)
      if(j===0)assert.equal(await loc('.oi-pins').count(),Number(v==='true'))
    }
  }
  await click('.oi-play')
  await page.waitForFunction(()=>+document.querySelector('.oi-track input').value>0)
  assert.equal(await text('.oi-play'),'暂停')
  await click('.oi-play')
  const fixed=await ticks()
  await page.waitForTimeout(110)
  assert.equal(await ticks(),fixed)
  await click('.oi-play');await click('.oi-play')
  for(const k of [2,4,1]){
    await click('.oi-speed')
    assert.equal(await text('.oi-speed'),k+'×')
  }
  await range('.oi-track input',.37)
  const before=await stats()
  await range('.oi-track input',.81)
  await range('.oi-track input',.37)
  assert.deepEqual(await stats(),before,'进度回拖后指标不一致')
  await stop(i===1?2:4)
  for(const j of [1,2,0]){
    await click('.oi-cam button',j)
    await page.waitForTimeout(955)
    await shot(mode+'-view'+j)
  }
  assert(!/NaN|undefined|Infinity|\[object Object\]/.test(await page.locator('.oi-lab').innerText()))
  console.log('通过',mode,log.clicks.length)
}
try{
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await loc('.oi-surface').waitFor({timeout:20000})
  await page.waitForTimeout(420)
  assert.equal(await loc('.oi-error').count(),0)
  assert(await loc('.feature-height-grip').isVisible())
  await shot('initial')
  await click('.oi-tools button',1)
  assert(await loc('dialog').isVisible())
  assert.match(await text('dialog'),/营养盐/)
  await click('dialog button')
  for(let i=0;i<4;i++)await exercise(i)
  await click('.oi-tools button',2)
  assert(!await loc('.oi-guide').isVisible())
  const canvasPoint=await point(loc('canvas'))
  await drag(canvasPoint.x,canvasPoint.y,32,12)
  assert.equal(await loc('.oi-cam button[aria-pressed="true"]').count(),0)
  await click('.oi-tools button',2)
  const header='.feature-card-head'
  const p=await point(loc(header))
  const pos=async()=>loc('.oi-guide').boundingBox()
  const a=await pos(),dy=a.y>100?-23:23
  await drag(p.x,p.y,0,dy)
  assert(Math.abs((await pos()).y-a.y)>8,'面板不能拖动')
  const grip=await point(loc('.feature-height-grip')),b=await pos()
  await drag(grip.x,grip.y,0,b.height>258?-25:29)
  assert(Math.abs((await pos()).height-b.height)>9,'蓝条不能调高')
  const corner=await point(loc('.feature-resize-handle'))
  await drag(corner.x,corner.y,corner.x>width/2?-15:15,14)
  await click('.collapse-btn')
  assert(!await loc('.feature-card-content').isVisible())
  await click('.collapse-btn')
  assert(await loc('.feature-card-content').isVisible())
  log.probe=await page.evaluate(()=>window.probe)
  assert(log.probe.frames>5&&!log.probe.dark&&!log.probe.flat&&!log.probe.lost,JSON.stringify(log.probe))
  assert.deepEqual(log.errors,[])
  log.pass=true
}catch(error){
  log.failure=error.stack
  console.error(log.clicks.slice(-3),error)
  await shot('failure').catch(()=>{})
  process.exitCode=1
}finally{
  writeFileSync(join(dir,'report.json'),JSON.stringify(log,null,2))
  console.log('轮次',ROUND,'按钮',log.clicks.length,'滑条',log.drags.length,log.probe,log.pass?'PASS':'FAIL')
  await browser.close()
}

