// node scripts/check-water-camera.mjs [three-gorges ...]
// 用与 check-water-lessons.mjs 相同的运行环境。看截图确认运动目标没有被陡坡遮挡。
import {createRequire} from 'node:module'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
const {chromium}=require('playwright'),{PNG}=require('pngjs')
const lessons=['three-gorges','south-north-water','river-ice-jam','river-recharge','dujiangyan','karez','qiantang-bore','yangtze-salt-tide']
const ids=process.argv.length>2?process.argv.slice(2):lessons
assert(ids.every(id=>lessons.includes(id)))
const out=join(process.env.COURSE_REPORT||join(tmpdir(),'zdys-water-review'),'camera')
mkdirSync(out,{recursive:true})
const base=(process.env.COURSE_URL||'http://localhost:5173').replace(/\/$/,'')
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1200,height:680}})
const wait=ms=>page.waitForTimeout(ms)
const errors=[],checks=[]
let lesson=''
page.on('pageerror',e=>errors.push([lesson,e.message]))
page.on('console',m=>{if(m.type()==='error')errors.push([lesson,m.text().slice(0,300)])})
async function drag(dx,dy){
  await page.mouse.move(600,345)
  await page.mouse.down()
  await page.mouse.move(600+dx,345+dy,{steps:7})
  await page.mouse.up()
  await wait(360)
}
async function zoom(delta){
  await page.mouse.move(600,345)
  await page.mouse.wheel(0,delta)
  await wait(380)
}
async function check(view){
  // 整个 WebGL 帧仍在绘制时，穿入山体也可能露出大块纯背景。取两张面板之间的下半部。
  const image=await page.screenshot()
  const {data,width}=PNG.sync.read(image)
  const colors=new Map()
  let samples=0,dominant=0
  for(let y=320;y<543;y+=2)for(let x=276;x<853;x+=2){
    const k=data.readUInt32LE((width*y+x)*4)
    const n=(colors.get(k)||0)+1
    colors.set(k,n);samples++;dominant=Math.max(dominant,n)
  }
  const ratio=dominant/samples
  // 坎儿井为敞开式剖切模型，剖面以外原本就有留白。
  const pass=ratio<(lesson==='karez'?.58:.25)
  checks.push({lesson,view,ratio,pass})
  writeFileSync(join(out,lesson+'-'+view+'.png'),image)
  if(!pass)errors.push([lesson,view,'检查地形背面或画布露底',ratio])
}

// 只在测试页控制着色器时钟，实际渲染两帧，检查累积时间是否拉长、反转箭头。
function boreClock(){
  if(!location.pathname.includes('qiantang-bore'))return
  const gl=WebGL2RenderingContext.prototype
  const lookup=gl.getUniformLocation,send=gl.uniform1f,clocks=new WeakSet()
  gl.getUniformLocation=function(program,name){
    const loc=lookup.call(this,program,name)
    if(loc&&name==='clock')clocks.add(loc)
    return loc
  }
  gl.uniform1f=function(loc,value){
    if(clocks.has(loc)&&Number.isFinite(window.boreTime))value=window.boreRendered=window.boreTime
    return send.call(this,loc,value)
  }
}
function arrowShift(a,b,gold){
  // 俯视中外海在左。按列统计箭头颜色，允许箭头随河道中心线略微横移。
  const counts=({width,height,data})=>{
    const col=new Float32Array(width)
    for(let x=0;x<width;x++)for(let y=Math.floor(height*.43);y<height*.62;y++){
      const i=(y*width+x)*4,r=data[i],g=data[i+1],b=data[i+2]
      if(gold?r>211&&g>161&&b<159:r>202&&g>221&&b>224)col[x]++
    }
    return col
  }
  const left=counts(a),right=counts(b)
  let shift=0,score=0
  for(let dx=-13;dx<=13;dx++){
    let product=0,p=0,q=0
    for(let x=gold?335:796;x<(gold?710:980);x++){
      product+=left[x]*right[x+dx];p+=left[x]**2;q+=right[x+dx]**2
    }
    const correlation=product/Math.sqrt(p*q)
    if(correlation>score){score=correlation;shift=dx}
  }
  return {shift,score}
}
async function checkBoreFlow(){
  await page.getByRole('button',{name:'看丙站潮头',exact:true}).click()
  await page.getByRole('button',{name:'俯瞰河口',exact:true}).click()
  const hide=await page.addStyleTag({content:'.ws-world ~ * {visibility:hidden!important}'})
  await wait(1750)
  const shot=async t=>{
    await page.evaluate(sec=>window.boreTime=sec,t)
    await page.waitForFunction(sec=>window.boreRendered===sec,t,{timeout:5000})
    await wait(120)
    return PNG.sync.read(await page.screenshot())
  }
  try{
    for(const t of [0,120,600]){
      const a=await shot(t),b=await shot(t+1)
      const flood=arrowShift(a,b,true),river=arrowShift(a,b,false)
      const pass=flood.shift>=5&&flood.shift<=10&&river.shift<=-3&&river.shift>=-9&&Math.min(flood.score,river.score)>.75
      checks.push({lesson,view:'flow-'+t,flood,river,pass})
      if(!pass)errors.push([lesson,'检查潮后涨潮流、潮前江流方向及速度',t,flood,river])
    }
  }finally{
    await hide.evaluate(el=>el.remove())
    await page.evaluate(()=>delete window.boreTime)
  }
}
try{
  if(ids.includes('qiantang-bore'))await page.addInitScript(boreClock)
  if(process.env.NO_HMR==='1'&&new URL(base).origin==='http://localhost:5173'){
    await page.routeWebSocket(/^ws:\/\/localhost:5173\//,ws=>ws.send(JSON.stringify({type:'connected'})))
  }
  for(lesson of ids){
    await page.goto(base+'/'+lesson+'/',{waitUntil:'domcontentloaded'})
    await page.locator('.ws-world canvas').first().waitFor({timeout:20000})
    await wait(900)
    await check('default')
    await page.locator('.ws-flags button').nth(['qiantang-bore','yangtze-salt-tide'].includes(lesson)?1:-1).click()
    const marker=page.locator('.ws-time input')
    const start=await marker.inputValue()
    await zoom(3600);await drag(0,-301);await check('low')
    for(let i=1;i<=4;i++){await drag(302,0);await check('turn'+i)}
    await drag(0,286);await check('high')
    await zoom(-7000);await drag(0,-310);await check('close')
    assert.equal(await marker.inputValue(),start,'手动运镜改变了进度')
    await page.getByRole('button',{name:'复位',exact:true}).first().click()
    await wait(1750);await check('reset')
    if(lesson==='qiantang-bore')await checkBoreFlow()
    const results=checks.filter(test=>test.lesson===lesson)
    console.log(lesson,results.filter(test=>test.pass).length,'/'+results.length)
  }
  assert.deepEqual(errors,[])
}finally{
  writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors},null,2))
  await browser.close()
}
