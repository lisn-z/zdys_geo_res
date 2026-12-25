// node scripts/check-water-playback.mjs [qiantang-bore ...]
// 与 check-water-camera.mjs 共用浏览器配置。实拖场景、滚轮和时间轴，核对暂停状态及进度。
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const {chromium}=createRequire(import.meta.url)('playwright')
const lessons=['qiantang-bore','yangtze-salt-tide','dujiangyan','karez','three-gorges','river-recharge','river-ice-jam','south-north-water']
const selected=process.argv.length>2?process.argv.slice(2):lessons
assert(selected.every(id=>lessons.includes(id)),'请使用共享水利场景的课件路由')
const base=(process.env.COURSE_URL||'http://localhost:5173').replace(/\/$/,'')
const dir=join(process.env.COURSE_REPORT||join(tmpdir(),'zdys-water-review'),'playback')
mkdirSync(dir,{recursive:true})

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1440,height:850}})
page.setDefaultTimeout(7500)
const play=page.locator('.ws-play'),range=page.locator('.ws-time input[type=range]')
const progress=async()=>Number(await range.inputValue())
const playing=async()=>/^暂停/.test(await play.innerText())
const heading=()=>page.evaluate(()=>window.waterYaw)
const yawDelta=(a,b)=>Math.abs((a-b+540)%360-180)
// 首个值为章节交界的演示刻度，第二个值留出约 2.5 秒完成手动转动。河流补给按月计。
const boundary={
  'qiantang-bore':[625,104],'yangtze-salt-tide':[500,104],dujiangyan:[200,71],karez:[200,71],
  'three-gorges':[200,45],'river-recharge':[6,1.25],'river-ice-jam':[625,104],'south-north-water':[625,89]
}
const results=[],errors=[]
page.on('pageerror',err=>errors.push([page.url(),err.message]))
page.on('console',msg=>{if(msg.type()==='error')errors.push([page.url(),msg.text().slice(0,200)])})

function observeCamera(){
  // 通过 Three.js 提供的观察入口读取实际渲染相机，避免把课件内水流变化误判为镜头移动。
  const devtools=window.__THREE_DEVTOOLS__=new EventTarget()
  devtools.addEventListener('observe',({detail:scene})=>{
    if(!scene.isScene)return
    const previous=scene.onAfterRender
    scene.onAfterRender=function(renderer,world,camera,...args){
      if(camera.isPerspectiveCamera&&renderer.domElement.closest('.ws-world')){
        const m=camera.matrixWorld.elements
        window.waterYaw=Math.atan2(m[8],m[10])*180/Math.PI
      }
      previous.call(this,renderer,world,camera,...args)
    }
  })
}

async function advance(report,action) {
  const from=await progress()
  assert(await playing(),action+'后已暂停')
  await page.waitForFunction(n=>document.querySelector('.ws-time input').valueAsNumber>n,from)
  assert(await playing(),action+'后停止推进')
  report[action]=[from,await progress()]
}

async function check(report) {
  await page.goto(base+'/'+report.lesson+'/',{waitUntil:'domcontentloaded'})
  await page.locator('.ws-world canvas').first().waitFor({timeout:20000})
  const point=await page.evaluate(()=>{
    const canvas=document.querySelector('.ws-world canvas')
    for(const y of [416,366,470,320,530]){
      if(document.elementFromPoint(720,y)===canvas)return {x:720,y}
    }
    throw Error('画布中央被遮挡')
  })
  const {x,y}=point
  await page.locator('.ws-world canvas').first().evaluate(canvas=>{
    window.sceneEvents={press:0,drag:0,wheel:0}
    canvas.addEventListener('pointerdown',()=>window.sceneEvents.press++)
    canvas.addEventListener('pointermove',event=>{if(event.buttons)window.sceneEvents.drag++})
    canvas.addEventListener('wheel',()=>window.sceneEvents.wheel++)
  })
  const [edge,lead]=boundary[report.lesson]
  await range.evaluate((el,n)=>{
    el.value=n
    el.dispatchEvent(new Event('input',{bubbles:true}))
  },edge-lead)
  // 三峡自动过闸时会自行切到跟船视角。
  if(report.lesson!=='three-gorges')await page.locator('.ws-views button').nth(2).click()
  await play.click()
  await advance(report,'启动')
  await page.waitForTimeout(850)
  const preset=await heading()
  await page.mouse.move(x,y)
  await page.mouse.down()
  try{
    await page.mouse.move(x+105,y-38,{steps:7})
    await advance(report,'拖动中')
  }finally{await page.mouse.up()}
  await advance(report,'松开')
  await page.mouse.wheel(0,-340)
  await advance(report,'放大')
  await page.mouse.wheel(0,340)
  await advance(report,'缩小')
  const manual=await heading()
  assert(yawDelta(manual,preset)>5,'场景未跟随手动旋转')
  report.events=await page.evaluate(()=>window.sceneEvents)
  assert(report.events.press===1&&report.events.drag>0&&report.events.wheel>=2,'未收到完整场景手势')
  assert(await progress()<edge,'拖动太慢，未覆盖指定章节边界')
  await page.waitForFunction(n=>document.querySelector('.ws-time input').valueAsNumber>n,edge)
  await page.waitForTimeout(750)
  const after=await heading()
  report.camera={edge,preset,manual,after}
  assert(yawDelta(after,manual)<1,'自动过章后镜头偏离了手动方位')
  assert(await playing(),'自动过章后暂停')

  const box=await range.boundingBox(),cy=box.y+box.height/2
  await page.mouse.move(box.x+.38*box.width,cy)
  await page.mouse.down()
  try{await page.mouse.move(box.x+.62*box.width,cy,{steps:6})}finally{await page.mouse.up()}
  const paused=await progress()
  assert(!await playing(),'时间轴拖动后未暂停')
  const ratio=await range.evaluate(el=>(el.valueAsNumber-Number(el.min))/(Number(el.max)-Number(el.min)))
  assert(Math.abs(.62-ratio)<.03,'进度未停在选中的刻度')
  await page.waitForTimeout(330)
  assert.equal(await progress(),paused,'暂停后进度漂移')
  await play.click()
  await advance(report,'恢复播放')
  await play.click()
  assert(!await playing(),'暂停按钮未生效')
  if(['dujiangyan','karez','river-ice-jam','south-north-water'].includes(report.lesson)){
    // 明确点选站点仍应重新定位，并允许再次自动运镜。
    await page.locator('.ws-time button').nth(edge===200?0:2).click()
    await page.waitForTimeout(1100)
    report.camera.refocused=await heading()
    assert(yawDelta(report.camera.refocused,preset)<3,'点击章节未恢复站点预设视角')
  }
  report.ok=true
}

try{
  await page.addInitScript(observeCamera)
  if(process.env.NO_HMR==='1'&&new URL(base).origin==='http://localhost:5173'){
    await page.routeWebSocket(/^ws:\/\/localhost:5173\//,ws=>ws.send(JSON.stringify({type:'connected'})))
  }
  for(const lesson of selected){
    const report={lesson,ok:false}
    results.push(report)
    try{await check(report)}
    catch(e){
      report.failure=e.message
      errors.push([lesson,e.message])
      await page.screenshot({path:join(dir,lesson+'-failed.png')}).catch(()=>{})
    }
    console.log(lesson,report.ok?'PASS':report.failure)
  }
  assert.deepEqual(errors,[])
}finally{
  writeFileSync(join(dir,'report.json'),JSON.stringify({results,errors},null,2))
  await browser.close()
}
