// 与 check-ocean-impact-ui.mjs 共用 COURSE_URL / COURSE_REPORT / CHROME_PATH / WIDTH / HEIGHT。
// 关闭环境动效往返拖动，比较起终点的像素；再检查播放中的拖动与镜头切换中途接管。
import {createRequire} from 'node:module'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const {CHROME_PATH,COURSE_URL='http://localhost:5173',COURSE_REPORT=join(tmpdir(),'ocean-impacts'),WIDTH=1200,HEIGHT=740}=process.env
const close=process.env.CLOSE_VIEW==='1'
const width=+WIDTH,height=+HEIGHT,mobile=width<=640||height<=540
const browser=await chromium.launch({executablePath:CHROME_PATH,headless:true,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile})
const cdp=await page.context().newCDPSession(page)
const log={width,height,close,errors:[],checks:[]}
page.setDefaultTimeout(10000)
page.on('pageerror',e=>log.errors.push(e.message))
page.on('console',e=>{if(e.type()==='error'&&/GL_|THREE|shader/i.test(e.text()))log.errors.push(e.text().slice(0,300))})
if(COURSE_URL.startsWith('http://localhost:5173'))await page.routeWebSocket(/^ws:\/\/localhost:5173\//,ws=>ws.send(JSON.stringify({type:'connected'})))
await page.addInitScript(()=>{
  const gl=WebGL2RenderingContext.prototype,original=gl.clear
  const sample=document.createElement('canvas')
  sample.width=112;sample.height=64
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  const audit=window.audit={frames:0,blank:0,resize:0,lost:0}
  window.addEventListener('webglcontextlost',()=>audit.lost++,true)
  let first,last,record,observer
  window.record=()=>{
    first=last
    record={frames:0,peakDelta:0,returnDelta:0,peakLumaStep:0}
    if(!observer){
      observer=new MutationObserver(changes=>audit.resize+=changes.length)
      observer.observe(document.querySelector('canvas.oi-surface'),{attributeFilter:['width','height']})
    }
  }
  window.finish=()=>{const result=record;record=null;return result}
  gl.clear=function(...args){
    const r=original.apply(this,args),c=this.canvas
    if(c.classList?.contains('oi-surface'))queueMicrotask(()=>{
      ctx.drawImage(c,0,0,sample.width,sample.height)
      const rgba=ctx.getImageData(0,0,sample.width,sample.height).data
      const luma=new Uint8Array(rgba.length/4)
      let lo=255,hi=0,previous=0,change=0,back=0
      for(let i=0;i<luma.length;i++){
        const v=luma[i]=(rgba[4*i]+rgba[4*i+1]*2+rgba[4*i+2])>>2
        lo=Math.min(lo,v);hi=Math.max(hi,v)
        if(record&&last&&first){
          previous+=Math.abs(v-last[i]);change+=v-last[i];back+=Math.abs(v-first[i])
        }
      }
      if(hi-lo<5||hi<15)audit.blank++
      audit.frames++
      if(record){
        record.frames++
        record.peakDelta=Math.max(record.peakDelta,previous/luma.length)
        record.peakLumaStep=Math.max(record.peakLumaStep,Math.abs(change)/luma.length)
        record.returnDelta=back/luma.length
      }
      last=luma
    })
    return r
  }
})
const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
async function click(selector,i=0){
  await page.locator('main.oi-lab '+selector).nth(i).click()
  await settle()
}
const tick=async()=>+(await page.locator('.oi-track input').inputValue())
async function rotate(n,dx){
  const x=Math.floor(width*.48),y=Math.floor(height*.49)
  assert(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.matches('canvas.oi-surface'),[x,y]),'拖动起点被遮挡')
  const touch=(type,ox)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:ox==null?[]:[{x:x+ox,y}]})
  if(mobile)await touch('touchStart',0)
  else{await page.mouse.move(x,y);await page.mouse.down()}
  for(let i=1;i<=n*2;i++){
    const ox=Math.min(i,n*2-i)*dx
    if(mobile)await touch('touchMove',ox)
    else await page.mouse.move(x+ox,y)
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>done())))
  }
  if(mobile)await touch('touchEnd')
  else await page.mouse.up()
  await settle()
}
try{
  await page.goto(COURSE_URL.replace(/\/$/,'')+'/ocean-impacts/',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.audit.frames>0)
  for(const [i,mode] of ['气候','航运','北海道','秘鲁','污染'].entries()){
    await click('.oi-scenes button',[0,1,2,2,3][i])
    if(i===2||i===3)await click('.oi-set button',i-2)
    await click('.oi-flags button',2)
    await click('.oi-tools button',2)
    await click('.oi-stops button',i===1?2:4)
    if(close)await click('.oi-cam button',2)
    if(close||i===2||i===3)await page.waitForTimeout(1150)
    await settle()
    await page.evaluate(()=>window.record())
    // 近景下先横拖。若机位本身超出手势限制，首帧会突然改变俯仰角，往返后也无法对齐。
    if(close)await rotate(i===2||i===3?16:35,Math.min(3,Math.max(1,Math.floor(height/200))))
    else await rotate(12,4)
    const still=await page.evaluate(()=>window.finish())
    const row={mode,still}
    log.checks.push(row)
    assert(still.frames>=12&&still.peakDelta>.05,'场景没有随拖动重绘')
    assert(still.peakDelta<24&&still.peakLumaStep<9,'连续帧突变')
    assert(still.returnDelta<1.5,'往返后画面不一致')
    await page.evaluate(()=>window.record())
    await click('.oi-stops button',0)
    await click('.oi-stops button',i===1?2:4)
    row.replay=await page.evaluate(()=>window.finish())
    assert(row.replay.frames>=2&&row.replay.returnDelta<1,'回到相同进度时图像变化')
    await click('.oi-stops button',0)
    await click('.oi-play')
    await click('.oi-cam button',close?1:2)
    const before=await tick()
    await page.evaluate(()=>window.record())
    await rotate(4,2)
    row.playing=await page.evaluate(()=>window.finish())
    assert(row.playing.peakLumaStep<12,'接管镜头亮度突变')
    assert(await tick()>before,'拖动导致播放中断')
    assert.equal(await page.locator('.oi-cam [aria-pressed=true]').count(),0)
    await click('.oi-play')
    console.log(mode,still.frames,still.peakDelta.toFixed(2),still.returnDelta.toFixed(2))
  }
  log.result=await page.evaluate(()=>window.audit)
  assert.equal(log.result.resize+log.result.blank+log.result.lost,0,'拖动中画布重设、空帧或上下文丢失')
  assert.deepEqual(log.errors,[])
  log.pass=true
}catch(e){
  log.failure=e.stack;process.exitCode=1;console.error(e.message,log.checks.at(-1))
}finally{
  mkdirSync(COURSE_REPORT,{recursive:true})
  writeFileSync(join(COURSE_REPORT,(close?'close-':'motion-')+width+'.json'),JSON.stringify(log,null,2))
  console.log(log.result,log.pass?'PASS':'FAIL')
  await browser.close()
}
