// node scripts/check-water-lessons.mjs river-recharge 1
// 依赖 playwright、pngjs，版本与项目开发工具分离。第二个参数为窗口序号 1–5。
// COURSE_URL 可指向本地 Astro 预览的 /geo 前缀。输出默认放在系统临时目录。
// 记录真实点击、文本溢出、清屏后未绘制的帧、面板缩放及各课关键水量关系。
// 上述监测不能发现全部闪烁，仍要检查截图与水位、道路等专项几何结果。
import {createRequire} from 'node:module'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
const {chromium}=require('playwright'),{PNG}=require('pngjs')
const round=Number(process.argv[3]),lesson=process.argv[2]
const cases=['river-recharge','south-north-water','river-ice-jam','yangtze-salt-tide','qiantang-bore']
assert(cases.includes(lesson)&&Number.isInteger(round)&&round>=1&&round<=5,'用法见文件头')
const out=process.env.COURSE_REPORT||join(tmpdir(),'zdys-water-review')
mkdirSync(out,{recursive:true})
const [width,height]=[[1440,850],[1170,760],[1024,768],[390,844],[1640,960]][round-1]
const url=(process.env.COURSE_URL||'http://localhost:5173').replace(/\/$/,'')+'/'+lesson+'/'
const name=join(out,lesson+'-round-'+round)
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--enable-unsafe-swiftshader','--no-first-run']})
const page=await browser.newPage({viewport:{width,height}})
page.setDefaultTimeout(4800)
const report={lesson,round,width,height,url,started:new Date().toISOString(),errors:[],warnings:[],overflow:[],science:[],quiz:[],marks:[],attempts:[],shots:[],gestures:[],textChecks:0}
page.on('pageerror',e=>report.errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,240));if(m.type()==='warning'&&/WebGL|shader/i.test(m.text())&&report.warnings.length<12)report.warnings.push(m.text().slice(0,180))})
const $=s=>page.locator(s), by=t=>page.getByRole('button',{name:t,exact:true})
const button=t=>typeof t==='string'?by(t):t
const click=t=>button(t).click()
const pressed=async(t,on=true)=>assert.equal(await button(t).getAttribute('aria-pressed'),String(on),String(t))
const select=async t=>{await click(t);await pressed(t)}
const pause=n=>page.waitForTimeout(n)
const shot=async id=>{const path=name+'-'+id+'.jpg';await page.screenshot({path,quality:87});report.shots.push(path)}
const tabs=$('.ws-tabs button'),views=$('.ws-views button'),stations=$('.ws-station'),steps=$('.ws-time button'),flags=$('.ws-flags button')
const body=$('.ws-body'),panel=$('.ws-guide'),range=$('.ws-time input'),play=$('.ws-play')

const marks=$('.ws-world canvas')
const tideLesson=['yangtze-salt-tide','qiantang-bore'].includes(lesson)
const motion=tideLesson?flags.nth(1):flags.last()
const num=s=>Number(String(s).replace(/−/g,'-').match(/[-+]?\d+(?:\.\d+)?/)?.[0]??NaN)
const progress=async()=>Number(await range.inputValue())
const seek=value=>range.evaluate((el,value)=>{
  const before=window.waterQA.renders
  el.value=value
  el.dispatchEvent(new Event('input',{bubbles:true}))
  return before
},value)

const drag=async(x,y,dx,dy,n=7)=>{
  await page.mouse.move(x,y);await page.mouse.down()
  try{await page.mouse.move(x+dx,y+dy,{steps:n})}finally{await page.mouse.up()}
}
const initProbe=()=>page.evaluate(()=>{
  const canvas=document.querySelector('.ws-world canvas'),gl=canvas.getContext('webgl2')
  const qa=window.waterQA={events:[],seen:{},draws:0,renders:0,frames:0,lost:0,blank:0,pending:false,inputs:0,resizes:0,drag:{},lastFrame:0}
  const key=el=>{
    const area=el.closest('.ws-mark,.ws-views,.ws-time,.ws-deck,.ws-story,.ws-help,.ws-tabs,.ws-tools,.ws-questions,.ws-answers,.ws-feedback,.ws-flags,.ws-guide')
    return (area?.className.match(/ws-\w+/)?.[0]||'?')+' '+(el.getAttribute('aria-label')||el.innerText).trim().replace(/\s+/g,' ')
  }
  const seen=el=>{if(!el.disabled&&el.getClientRects().length)qa.seen[key(el)]=true}
  for(const el of document.querySelectorAll('.water-lab button'))seen(el)
  const observer=new MutationObserver(changes=>{
    for(const c of changes){
      const el=c.target.nodeType===1?c.target:c.target.parentElement
      const b=el?.closest('button')
      if(b&&b.isConnected)seen(b)
      for(const item of c.addedNodes)if(item.nodeType===1&&item.isConnected){
        if(item.matches('button'))seen(item)
        for(const sub of item.querySelectorAll('button'))seen(sub)
      }
    }
  })
  observer.observe(document.querySelector('.water-lab'),{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled','aria-label']})
  document.addEventListener('click',ev=>{
    const el=ev.target.closest('button')
    if(el&&ev.isTrusted){
      const event={button:key(el),at:Math.round(performance.now()),x:ev.clientX,y:ev.clientY}
      qa.events.push(event)
      setTimeout(()=>{
        event.stage=document.querySelector('.ws-time strong')?.innerText
        event.conditions=document.querySelector('.ws-over small')?.innerText
        event.pressed=el.getAttribute('aria-pressed')
      },0)
    }
  },true)
  document.addEventListener('pointerdown',ev=>{
    if(ev.isTrusted)for(const s of ['.ws-time input','.feature-card-head','.feature-resize-handle','canvas'])
      if(ev.target.closest(s))qa.drag[s]=(qa.drag[s]||0)+1
  },true)
  document.addEventListener('input',ev=>{if(ev.isTrusted&&ev.target.matches('.ws-time input'))qa.inputs++},true)
  canvas.addEventListener('webglcontextlost',()=>qa.lost++)
  for(const prop of ['width','height']){
    const {get,set}=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,prop)
    Object.defineProperty(canvas,prop,{get,set(v){qa.pending=true;qa.resizes++;set.call(this,v)}})
  }
  const clear=gl.clear
  gl.clear=function(bits){if(bits&gl.COLOR_BUFFER_BIT){qa.pending=true;qa.renders++}return clear.apply(this,arguments)}
  for(const method of ['drawElements','drawArrays','drawArraysInstanced','drawElementsInstanced']){
    const fn=gl[method]
    gl[method]=function(){qa.draws++;qa.pending=false;return fn.apply(this,arguments)}
  }
  function frame(t){
    qa.frames++
    if(qa.pending||!canvas.width||!canvas.height||!canvas.isConnected)qa.blank++
    qa.lastFrame=t
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
})
async function checkText(tag){
  const {invalid,over}=await page.evaluate(()=>{
    const root=document.querySelector('.water-lab')
    const over=[]
    for(const a of root.querySelectorAll('button,h1,h2,h3,p,.ij-station,.ws-key,.ws-caption,.ws-meter div,.ws-meter,.ws-compare,.ws-over,.ws-actions,.ws-row,.ws-time>div,.ws-time,.ws-deck,.ws-views,.ws-story,.ws-guide,.feature-card-content,.feature-card-title-label,.ws-help')){
      if(!a.clientWidth||!a.innerText.trim())continue
      if(a.scrollWidth>a.clientWidth+2||(a.matches('button,h1,h2,h3,p')&&a.scrollHeight>a.clientHeight+2))
        over.push([a.className||a.nodeName,a.innerText.slice(0,60),a.scrollWidth,a.clientWidth,a.scrollHeight,a.clientHeight].join(' | '))
    }
    for(const a of root.querySelectorAll('.ws-story,.ws-tools,.ws-deck,.ws-brand,.ws-views,.ws-guide,.ws-help')){
      const b=a.getBoundingClientRect()
      if(b.width&&(b.left< -2||b.right>innerWidth+2||b.top< -2||b.bottom>innerHeight+2))over.push(a.className+' exceeds viewport')
    }
    return {invalid:root.innerText.match(/NaN|undefined|null|\[object|�|Infinity/g),over}
  })
  report.textChecks++
  assert(!invalid,String(invalid))
  for(const text of over)if(!report.overflow.some(e=>e.text===text))report.overflow.push({tag,text})
}
async function snapshot(){
  // 凌汛竖屏的上下卡片显示站点读数与控制项，仅比较两张卡片之间的模型画面。
  const narrowIce=lesson==='river-ice-jam'&&width<640
  const png=PNG.sync.read(await page.screenshot({clip:{x:Math.floor(width*.34),y:Math.floor(height*(narrowIce?.36:.32)),width:Math.floor(width*.31),height:Math.floor(height*(narrowIce?.16:width<640?.23:.34))}}))
  const data=png.data,colors=new Set()
  for(let i=0;i<data.length;i+=16)colors.add(data.readUInt32BE(i))
  return {data,colors:colors.size}
}
function delta(a,b){
  let diff=0,amount=0
  for(let i=0;i<a.data.length;i+=4){
    const d=Math.max(...[0,1,2].map(j=>Math.abs(a.data[i+j]-b.data[i+j])))
    if(d>8)diff++
    amount+=d
  }
  return {changed:diff,total:a.data.length/4,mean:Number((amount*4/a.data.length).toFixed(4))}
}
async function stable(){
  await page.waitForFunction(()=>window.waterQA.renders>0)
  await pause(200)
  const a=await snapshot();await pause(160);const b=await snapshot()
  report.pixels={pausedColors:[a.colors,b.colors],paused:delta(a,b)}
  assert(a.colors>15&&b.colors>15,'blank scene sample')
  assert(report.pixels.paused.mean<1,'paused scene changed')
}
// 仅检查默认布局。浮动卡片经手动拖动后允许覆盖其他面板。
async function checkBreakpoints(){
  for(const [w,h] of [[320,568],[360,740],[481,340],[568,320],[667,375],[width,height]]){
    await page.setViewportSize({width:w,height:h})
    await pause(300)
    await checkText(w+'×'+h)
    const conflicts=await page.evaluate(()=>{
      const areas=['brand','tools','story','guide','views','deck']
      const bounds=areas.map(k=>document.querySelector('.ws-'+k).getBoundingClientRect())
      const errors=[]
      bounds.forEach((b,i)=>{
        for(let j=0;j<i;j++){
          const a=bounds[j]
          if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>2 &&
            Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)errors.push([areas[j],areas[i]])
        }
      })
      return errors
    })
    assert.deepEqual(conflicts,[],w+'×'+h+' 面板重叠 '+JSON.stringify(conflicts))
    assert(await $('.lesson-brand-logo').isVisible())
  }
}

// 同一刻度先自动播放、再手动定位，核对文字和曲线坐标，防止舍入误差改变水位或阶段。
async function checkReplay(){
  const read=()=>page.evaluate(()=>({
    time:document.querySelector('.ws-time strong').textContent,
    story:document.querySelector('.ws-story').innerText,
    points:Array.from(document.querySelectorAll('.ws-story svg circle'),c=>[c.getAttribute('cx'),c.getAttribute('cy')])
  }))
  const month=lesson==='river-recharge'
  await seek(month?3.8:612)
  await click(play);await pause(340);await click(play)
  const tick=await progress(),auto=await read()
  assert(tick>(month?3.8:612),'自动播放未推进')
  await seek(month?1:0);await seek(tick)
  assert.deepEqual(await read(),auto,'自动与手动定位的读数或图表不一致')
  report.replay={tick,...auto}
  await click('复位')
}

// 从曲线找出千分刻度上首次受淹和首次退水的位置，双向测试前后各一格的实际读数。
async function checkIceTransitions(winter){
  await select('偏多') // 两季都达到淹没线，避免把中等来水时的安全低滩当作失败。
  await click('查看最高水位')
  const peak=await progress()
  const submerged=async tick=>{
    await seek(tick)
    return $('.ij-chart').evaluate(chart=>Number(chart.querySelector('circle').getAttribute('cy'))
      <=chart.querySelector('path[stroke="#bd6135"]').getPointAtLength(0).y)
  }
  assert(!await submerged(0)&&await submerged(peak)&&!await submerged(1000),'自然情景应有低滩受淹和退水过程')
  async function first(left,right,wet){
    while(right-left>1){
      const mid=Math.floor((left+right)/2)
      if(await submerged(mid)===wet)right=mid
      else left=mid
    }
    return right
  }
  const rise=await first(0,peak,true),fall=await first(peak,1000,false)
  await pressed(views.nth(3))
  await pause(1200)
  const around=[rise-1,rise,fall-1,fall]
  const captured=new Set()
  for(const tick of [...around,...around.slice().reverse().slice(1)]){
    // 取帧号和派发 input 必须在同一任务内完成，排除上一个刻度的水纹刷新。
    const before=await seek(tick)
    const wet=tick>=rise&&tick<fall
    await page.waitForFunction(n=>window.waterQA.renders>n,before,{timeout:3000})
    assert.equal(await progress(),tick)
    const state=await page.evaluate(()=>{
      const chart=document.querySelector('.ij-chart')
      const guide=chart.querySelector('path[stroke="#bd6135"]')
      const dot=chart.querySelector('circle')
      return {
        below:+dot.getAttribute('cy')>guide.getPointAtLength(0).y,
        label:[...document.querySelectorAll('.ws-mark span')].find(el=>el.textContent.startsWith('低滩标杆'))?.textContent,
        status:document.querySelector('.ws-key').innerText
      }
    })
    assert.equal(state.below,!wet,'曲线圆点与低滩线的位置错误')
    assert(state.status.includes(wet?'标杆处受淹':'标杆处未淹'))
    // 窄屏会避让遮挡，只在标杆标注露出时核对其文字。
    if(state.label)assert.equal(state.label,wet?'低滩标杆已进水':'低滩标杆')
    report.marks.push({winter,tick,...state})
    if(!captured.has(tick)){
      await shot('season'+Number(winter)+'-flood-'+tick)
      captured.add(tick)
    }
  }
  await select('中等')
}
// 从页面读取学生能看到的两站数据，与当前水位图、阶段名及冰盖读数交叉检查。
async function iceReading(tag,tick){
  const values=async selector=>(await $(selector).allInnerTexts()).map(num)
  const latitude=await values('.ij-station .ij-lat'),temp=await values('.ij-station .ij-temp')
  const ice=await values('.ws-body .ws-meter b')
  for(const pair of [latitude,temp,ice]){
    assert.equal(pair.length,2,tag+' 缺少两站读数')
    assert(pair.every(Number.isFinite),tag+' 两站数值无效')
  }
  const cover=await $('.ij-station em').evaluateAll(nodes=>nodes.map(el=>Math.round(parseFloat(el.style.width))))
  assert.deepEqual(cover,ice,tag+' 冰盖进度条与两站冰情不符')
  assert.equal(await $('.ij-route span').innerText(),latitude[0]<latitude[1]?'向北':'向南',tag+' 上下游纬度与流向不符')
  assert.equal(await progress(),tick,tag+' 切换条件后进度改变')
  const step=await steps.nth(Math.round(tick/250)).innerText()
  assert((await $('.ws-over').innerText()).includes(step),tag+' 阶段不一致')
  const dot=$('.ij-chart circle')
  const level=(88-Number(await dot.getAttribute('cy')))/19
  assert(Math.abs(Number(await dot.getAttribute('cx'))-12-.276*tick)<.01,tag+' 曲线进度')
  assert(Math.abs(num(await $('.ws-key b').first().innerText())-level)<.0051,tag+' 图表和涨幅不一致')
  await checkText(tag)
  const sample={tag,tick,step,latitude,temp,ice,level}
  report.science.push(sample)
  return sample
}
async function iceConditions(winter){
  const prefix=winter?'freeze-':'open-'
  const read=(tag,t)=>iceReading(prefix+tag,t)
  const defaults=['向北流','纬差较大','冬季结冰','弯窄','中冰','中量','中等']
  for(const choice of defaults)await pressed(choice)
  // 关动画、关标注，固定取景。避免把漂流、相机过渡或标签文字当成地形和冰况的变化。
  await click(motion);await pressed(motion,false)
  await click(flags.first());await pressed(flags.first(),false)
  await select(views.nth(1));await seek(500)
  const still=()=>page.waitForFunction(()=>{
    const qa=window.waterQA
    // 无头浏览器的六次 rAF 可能不足一帧场景刷新（32 ms）。等相机真正停稳再取样。
    if(qa.lastDrawCount!==qa.draws){
      qa.lastDrawCount=qa.draws
      qa.lastDrawAt=performance.now()
    }
    return performance.now()-qa.lastDrawAt>=120
  },null,{timeout:7000})
  async function capture(id,tick){
    await page.evaluate(()=>{window.waterQA.lastDrawCount=-1})
    await still()
    const state=await read(id,tick)
    const image=await snapshot()
    // 拍俯视图时恢复标注，验证改向后两岸站点的南北相对位置和温度读数。
    const tagged=id==='north'||id==='south'
    if(tagged){
      await click(flags.first());await pressed(flags.first())
      await page.waitForSelector('.ws-mark span')
      const pins=await $('.ws-mark').evaluateAll(nodes=>nodes.map(el=>({
        text:el.textContent,y:el.getBoundingClientRect().top
      })))
      state.pins=pins
      const pair=['上游','下游'].map((label,i)=>{
        const pin=pins.find(p=>p.text.startsWith(label)&&p.text.includes('°N'))
        if(pin){
          assert.equal(num(pin.text),state.latitude[i],label+' 站点纬度不符')
          assert.equal(num(pin.text.split('°N')[1]),state.temp[i],label+' 站点气温不符')
        }
        return pin
      })
      if(width>=1100)assert(pair.every(Boolean),'俯视图缺少上游或下游测站')
      if(pair.every(Boolean))assert.equal(pair[0].y>pair[1].y,id==='north','俯视图上游方向不符')
      const blockage=winter?'冰塞':'冰坝'
      assert.equal(pins.some(p=>p.text.includes(blockage)),id==='north')
      assert.equal((await $('.ij-cut').textContent()).includes(blockage),id==='north','阻冰形态与纵剖面不一致')
    }
    await shot(prefix+id)
    if(tagged){await click(flags.first());await pressed(flags.first(),false)}
    return {state,image}
  }
  async function compare(base,button,id){
    await select(button)
    const next=await capture(id,base.state.tick)
    const diff=delta(base.image,next.image)
    next.state.changedPixels=diff.changed
    assert(diff.changed>15,prefix+button+' 未改变场景中心区域')
    return next.state
  }
  const north=await capture('north',500)
  const {latitude,temp,ice,level}=north.state
  assert(latitude[0]<latitude[1]&&temp[0]>temp[1])
  assert.deepEqual(ice,[0,100])
  const south=await compare(north,'向南流','south')
  assert.deepEqual(south.latitude,latitude.slice().reverse())
  assert.deepEqual(south.temp,temp.slice().reverse())
  assert.deepEqual(south.ice,[100,0])
  assert(south.level<level)
  await select('向北流')
  const close=await compare(north,'纬差很小','small-gap')
  assert(Math.abs(close.latitude[0]-close.latitude[1])<latitude[1]-latitude[0])
  assert(Math.abs(close.temp[0]-close.temp[1])<temp[0]-temp[1])
  assert(close.ice[0]<close.ice[1]&&close.ice[1]-close.ice[0]<=15)
  assert(close.level<level)
  await select('纬差较大')
  const warm=await compare(north,'全程不冻','unfrozen')
  assert.deepEqual(warm.ice,[0,0]);assert.equal(warm.level,0)
  await select('冬季结冰')
  await seek(600)
  const base=await capture('default',600)
  for(const [a,b,normal,low,high] of [
    ['宽弯','顺直','弯窄','wide','straight'],
    ['薄冰','厚冰','中冰','thin','thick'],
    ['少冰','多冰','中量','few','many'],
    ['偏少','偏多','中等','low','high']
  ]){
    const left=await compare(base,a,low),right=await compare(base,b,high)
    assert(left.level<base.state.level,prefix+a+' 涨幅没有降低')
    if(normal==='弯窄')assert(right.level<base.state.level)
    else assert(right.level>base.state.level,prefix+b+' 涨幅没有增加')
    await select(normal)
  }
  await seek(80);await seek(600)
  const restored=await capture('restored',600)
  assert.deepEqual(restored.state.ice,base.state.ice)
  assert.equal(restored.state.level,base.state.level)
  const drift=delta(base.image,restored.image)
  restored.state.returnPixels=drift
  assert(drift.mean<1,'暂停时恢复同一组条件、进度，画面没有复现')
  await click(flags.first());await pressed(flags.first())
  await click(motion);await pressed(motion)
  for(const [choice,reset,kind] of [['向南流','向北流','south'],['全程不冻','冬季结冰','warm'],['纬差很小','纬差较大','small-gap']]){
    await select(choice)
    const first=[]
    for(let j=0;j<5;j++){
      await select(steps.nth(j))
      const s=await read(kind+'-stage-'+j,j*250)
      if(kind==='warm'){
        assert.deepEqual(s.ice,[0,0])
        assert.equal(s.level,0)
      }else if(kind==='small-gap')assert(s.ice[1]>=s.ice[0]&&s.ice[1]-s.ice[0]<=15)
      else assert(s.ice[0]>=s.ice[1])
      if(j===0)first.push(...s.temp)
      if(j===4)assert(s.temp.every((v,k)=>winter?v<first[k]:v>first[k]))
    }
    if(kind==='small-gap'){
      await click('查看最高水位')
      assert((await $('.ws-key').first().innerText()).includes('标杆处未淹'))
    }
    await select(reset)
  }
  for(const choice of defaults)await pressed(choice)
}
async function iceRoundTrip(){
  // 全程不冻时整条涨幅曲线相等。查看标杆、进出探究题都不应丢失实验。
  const chosen=['冬季封河','向南流','纬差很小','全程不冻','顺直','薄冰','多冰','偏多']
  for(const name of chosen)await select(name)
  await seek(671)
  await click('查看最高水位')
  await iceReading('无冰平水位',671)
  await select(views.nth(1))
  await select(tabs.nth(2))
  await select('春季开河')
  await select(tabs.nth(2))
  await select(tabs.first())
  for(const name of chosen)await pressed(name)
  await pressed(views.nth(1))
  await iceReading('退出探究题',671)
  await click('复位')
  await select(tabs.nth(1))
  await select('应急分凌')
  for(const j of [1,2,3,4,0]){
    await select(steps.nth(j))
    await pressed(views.nth(4))
    assert.equal(await progress(),j*250)
  }
  await seek(610)
  await select(tabs.nth(2))
  await select(tabs.nth(1))
  await pressed('应急分凌')
  await pressed(views.nth(4))
  assert.equal(await progress(),610)
  await click('近看河段')
  await pressed(views.nth(2))
  await click('复位')
  await select(tabs.nth(2))
  await click('复位')
  await select(tabs.nth(1))
  await pressed('自然情景')
  assert.equal(await progress(),0)
  await select(tabs.first())
}
async function panelControl(){
  await click('收起操作');assert(!await panel.isVisible())
  await click('展开操作');assert(await body.isVisible())
  await click($('.collapse-btn'));assert(!await body.isVisible())
  await page.setViewportSize({width:width-10,height:height-12});await pause(100)
  assert(!await body.isVisible());assert(await $('.lesson-brand-logo').isVisible())
  await click($('.collapse-btn'));assert(await body.isVisible())
  await page.setViewportSize({width,height});await pause(130)
}
const freeCanvas=async()=>page.evaluate(()=>{for(let y=innerHeight*.40;y<innerHeight*.65;y+=10)for(let x=innerWidth*.4;x<innerWidth*.7;x+=10)if(document.elementFromPoint(x,y)?.tagName==='CANVAS')return [x,y]})
async function zoom(ticks){await page.mouse.move(...await freeCanvas());await page.mouse.wheel(0,ticks*110);await pause(160)}
async function gestures(){
  const bounds=()=>panel.boundingBox()
  const before=await bounds(),header=await $('.feature-card-head').boundingBox()
  await drag(header.x+header.width*.38,header.y+header.height*.5,-10,-15)
  const moved=await bounds()
  assert(Math.abs(moved.y-before.y)+Math.abs(moved.x-before.x)>3,'panel failed to move')
  await click('拖动调整卡片大小')
  const h=await $('.feature-resize-handle').boundingBox()
  await drag(h.x+h.width/2,h.y+h.height/2,14,-20)
  const resized=await bounds()
  report.gestures.push({name:'面板拖动、调整大小',before,moved,resized})
  assert(Math.abs(resized.width-moved.width)>4,'panel failed to resize')
  await checkText('面板调整后')
  for(let i=1;i<=10;i++)await page.setViewportSize({width:width-(i%4)*4,height:height-(i%5)*3})
  await page.setViewportSize({width,height})
  await click('收起操作');await pause(300)
  await click('展开操作')
  await click(motion);await pressed(motion,false)
  await click('收起操作');await pause(180)
  const p=await freeCanvas()
  const a=await snapshot()
  await drag(...p,width*.11,18)
  await pause(160)
  const b=await snapshot()
  await zoom(-3)
  const c=await snapshot()
  report.gestures.push({name:'场景旋转与滚轮缩放',drag:delta(a,b),wheel:delta(b,c)})
  assert(delta(a,b).changed>100&&delta(b,c).changed>100)
  await click('复位');assert(await panel.isVisible());await pressed(views.first());await pressed(tabs.first());await pressed(flags.last())
  await pause(1350);await checkText('复位');await shot('final')
}
async function checkTides(){
  const estuary=lesson==='yangtze-salt-tide'
  const story=$('.ws-story')
  const readings=()=>story.locator(estuary?'svg circle':'.qb-cut circle').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('cy')))
  const current=()=>story.innerText()
  const details=async tag=>{
    await checkText(tag)
    report.science.push({tag,at:await progress(),text:await current(),stations:await readings()})
  }
  // 逐站验证时序；重复拖回相同刻度，监测点和剖面读数也必须复现。
  let previous
  for(let i=0;i<5;i++){
    await select(steps.nth(i))
    assert.equal(await progress(),i*250)
    const ys=(await readings()).map(Number)
    assert.equal(ys.length,3)
    if(estuary){
      assert((await current()).includes(i===2?'关闸停取':'开闸取水'))
      assert((await current()).includes(await steps.nth(i).innerText()))
    }else if(previous)ys.forEach((y,j)=>assert(y<=previous[j]+1e-7))
    previous=ys
    await details('观测点'+i)
  }
  await click(play);await pause(280);await click(play);assert(await progress()<180)
  await click('复位')
  await click(motion);await pressed(motion,false)
  if(estuary){
    await click('高潮看闸');await pause(1400)
    await pressed('取水泵闸');assert.equal(await progress(),500)
    const salt=await snapshot()
    await shot('closed')
    await select('丰水');await pause(240)
    assert((await current()).includes('开闸取水'))
    const fresh=await snapshot()
    report.change=delta(salt,fresh)
    assert(report.change.changed>100)
    await shot('open')
    for(const q of ['平水','偏枯','大','中','小','持续','持续较强']){
      await select(q);assert.equal(await progress(),500);await details(q)
    }
    await select(steps.last())
    assert((await current()).includes('本轮没有达到取水条件'))
    await select('微弱');await select('中')
    await click('试做调度');await pressed(tabs.nth(1))
    await select('全程停取')
    const values=async()=>(await $('.ws-body .ws-meter b').allInnerTexts()).map(Number)
    assert.deepEqual(await values(),[0,0,22])
    await select('我来排班')
    const slots=$('.ws-grid button')
    for(let i=0;i<4;i++){
      await click(slots.nth(i));await click(slots.nth(i))
    }
    await click(slots.nth(2));await seek(500)
    assert((await current()).includes('超线保护停取'))
    await shot('manual');await details('手工排班')
    await select('避咸取淡')
    const [added,left,gap]=await values()
    assert(Math.abs(56+added+gap-78-left)<.11)
    await click('从头看闸');await pause(320);await click(play);assert(await progress()<100)
    await click('看期末储备');await pressed('岛上水库');assert.equal(await progress(),1000)
    await pause(1250);await shot('storage');await details('自动方案')
    await select(tabs.first())
    for(const t of [1,249,250,499,500,501,750,999]){
      await seek(t)
      await pressed(steps.nth(t===500?2:t<500?1:3))
      assert((await $('.ws-time strong').innerText()).startsWith(await $('.ws-over b').innerText()))
    }
    await select('偏枯');await select('小');await select('持续')
  }else{
    // 形成导览的三个示意都和时间轴同步，避免在相同位置只改提示文字。
    const demo=story.locator('.qb-demo')
    const graphic=demo.locator('svg')
    await seek(0);assert.match(await current(),/引潮力/)
    for(const [p,label,cy] of [[0,'低潮',77],[30,'向月侧高潮',36],[60,'低潮',77],[90,'背月侧高潮',36],[120,'低潮',77]]){
      await seek(p)
      assert((await demo.innerText()).includes(label),'月潮示意应标明'+label)
      assert.equal(Number(await graphic.locator('.qb-reading').getAttribute('cy')),cy,'月潮曲线和旋转朝向应一致')
    }
    await seek(250);await select('等宽')
    assert.match(await demo.innerText(),/100%/)
    await select('强收窄');assert.doesNotMatch(await demo.innerText(),/100%/)
    const gap=async()=>num(await demo.locator('figcaption span').innerText())
    await seek(400);const initialGap=await gap()
    await seek(500);const closingGap=await gap()
    await seek(600);assert(initialGap>closingGap&&closingGap>await gap(),'高低水面追近没有显示在剖面上')
    await details('沙坎侧看')
    // 默认来潮在沙坎段就已出现陡坎，提示不能等到下一章才更新。
    await seek(550)
    assert.match(await current(),/陡坎/)
    const frontStrength=async()=>num(await story.locator('.ws-over small').innerText())
    assert(await frontStrength()>=26)
    await details('沙坎段已成涌')
    await select('小');assert.equal(await progress(),550);assert(await frontStrength()<26)
    assert.match(await current(),/没有明显潮头/)
    await details('沙坎段小潮')
    await select('大')
    await click('看丙站潮头');await pause(1380)
    await pressed('岸边侧看');assert.equal(await progress(),750)
    assert.match(await current(),/海塘/)
    assert.equal(await demo.count(),0)
    const strong=await snapshot()
    await shot('strong')
    await click('保留作对照');await pressed(tabs.nth(1))
    await select('小');await pause(250)
    const weak=await snapshot()
    report.change=delta(strong,weak)
    assert(report.change.changed>100)
    const strengths=async()=>(await $('.qb-bar b').allInnerTexts()).map(Number)
    const [small,large]=await strengths()
    assert(small<large&&small<26&&large>=26)
    await shot('weak');await details('小潮对照')
    await click('更新对照');assert.deepEqual(await strengths(),[small,small])
    await click('清除对照');assert.deepEqual(await strengths(),[small])
    await click('记录当前')
    for(const q of ['等宽','缓收窄','强收窄','浅','深','大']){
      await select(q);assert.equal(await progress(),750);await details(q)
    }
    await select(tabs.first())
    for(const i of [0,1,2])for(const b of await $('.qb-set').nth(i).locator('button').all())await select(b)
    await click('恢复条件')
    await click('从外海演示');await pause(380);await click(play);await pressed('跟随潮头')
    assert(await progress()<120)
    await seek(750);await pause(1380);await shot('follow')
  }
  await select(tabs.nth(1));await checkText('手动打开实验')
  if(estuary){
    await select('我来排班')
    const slots=$('.ws-grid button')
    for(let i=0;i<4;i++){
      const slot=slots.nth(i)
      if(await slot.getAttribute('aria-pressed')!==String(i===0))await click(slot)
      await pressed(slot,i===0)
    }
    // 只取初涨，899 格尚有 0.022 份，900 格耗尽。倒拖回去须恢复。
    for(const t of [899,900,899]){
      await seek(t)
      const remaining=await story.locator('.ws-key').last().innerText()
      const bar=await story.locator('.ys-stock i').evaluate(el=>parseFloat(el.style.width))
      if(t===899){
        assert.match(remaining,/储备\s*0\.022(?!\d)/)
        assert(Math.abs(bar-.022)<1e-5)
      }else{
        assert.match(remaining,/储备\s*0\.0(?!\d)/)
        assert.equal(bar,0)
      }
      await details('仅初涨取水 '+t)
    }
  }else{
    await click('记录当前');await select('小');await select('缓收窄')
    await seek(699)
    const [weak,strong]=(await $('.qb-bar b').allInnerTexts()).map(Number)
    assert(weak<26&&strong>=26)
  }
  // 题目会载入自己的条件。返回后必须恢复实验时刻、选中项、读数及对照。
  const experiment=async()=>({
    tick:await progress(),story:await current(),readings:await readings(),
    view:await $('.ws-views button[aria-pressed=true]').getAttribute('aria-label'),
    selected:await body.locator('button[aria-pressed=true]').allInnerTexts(),
    body:await body.innerText()
  })
  const beforeQuiz=await experiment()
  await select(tabs.last())
  const correct=estuary?[1,0,2]:[0,1,2]
  for(let i=0;i<3;i++){
    await click('回到题中情景')
    for(let k=0;k<3;k++){
      await select(stations.nth(k))
      assert.equal((await body.innerText()).includes('答对了'),k===correct[i])
      await checkText('探究'+i+'选项'+k)
    }
    report.quiz.push(i)
    await click(i===2?'再来一轮':'下一题')
  }
  await select(tabs.nth(1))
  assert.deepEqual(await experiment(),beforeQuiz,'探究题改写了当前实验')
  await details('答题后回到实验')
  if(estuary){
    await select(tabs.first())
    for(const q of ['偏枯','小','持续'])await pressed(q)
  }
  await click('复位')
  assert.equal(await progress(),0);await pressed(tabs.first())
  if(estuary){
    for(const q of ['偏枯','中','微弱'])await pressed(q)
    await select(tabs.nth(1));await pressed('避咸取淡')
    await select('我来排班')
    for(let i=0;i<4;i++)await pressed($('.ws-grid button').nth(i),i===0||i===3)
  }else{
    await pressed('强收窄');await pressed('大')
    await pressed($('.qb-set').nth(1).getByRole('button',{name:'中',exact:true}))
    await select(tabs.nth(1));assert.equal(await $('.qb-bar.saved').count(),0)
  }
  await details('复位清除实验')
}
async function readProbe(){
  const data=await page.evaluate(()=>window.waterQA)
  if(!data)return
  const {events,seen,...probe}=data
  report.events=events;report.probe=probe
  report.clicks=events.map(e=>e.button)
  report.unique=new Set(report.clicks).size
  report.uncovered=Object.keys(seen).filter(k=>!report.clicks.includes(k))
}
try{
  if(process.env.NO_HMR==='1'&&new URL(url).origin==='http://localhost:5173'){
    await page.routeWebSocket(/^ws:\/\/localhost:5173\//,ws=>ws.send(JSON.stringify({type:'connected'})))
    report.hotReloadDisabled=true
  }
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await marks.first().waitFor({timeout:20000})
  await initProbe()
  await pause(920);await checkText('打开');await shot('initial')
  if(round===4)await checkBreakpoints()
  await checkReplay()
  await panelControl()
  await click('教材与说明');await checkText('说明');await click('关闭说明')
  for(const f of [flags.first(),flags.last()]){await click(f);await pressed(f,false);await click(f);await pressed(f)}
  await click(motion);await pause(1100);await stable();await click(motion)
  for(let i=0;i<3;i++)await click('切换速度')
  await click('切换速度')
  const runRange=async(el,t)=>{
    await el.scrollIntoViewIfNeeded()
    const b=await el.boundingBox(),f=await el.evaluate(e=>(+e.value-+e.min)/(+e.max-+e.min))
    await drag(b.x+7.5+(b.width-15)*f,b.y+b.height*.5,(t-f)*(b.width-15),0,15)
    const actual=await el.evaluate(e=>(+e.value-+e.min)/(+e.max-+e.min))
    assert(Math.abs(actual-t)<.06,[t,actual,await el.inputValue()].join('!'))
  }
  await click(play);await pause(400);assert(await progress()>0)
  await click(play);const pos=await progress();await pause(90);assert.equal(await progress(),pos)
  for(const v of [0,1,.31,.95,.02])await runRange(range,v)
  for(let v=0;v<await views.count();v++)await select(views.nth(v))
  await click('复位')
  if(tideLesson){
    await checkTides()
  }else if(lesson==='river-recharge'){
    for(let i=1;i<=12;i++){
      await select(steps.nth(i-1))
      assert.equal(await progress(),i)
      const flows=(await stations.allInnerTexts()).map(num),total=num(await $('.rr-reading strong').innerText())
      assert(Math.abs(flows.reduce((a,b)=>a+b)-total)<.31,[i,flows,total])
      report.science.push({i,flows,total})
      await checkText('月份'+i)
    }
    assert(report.science[3].flows[1]>report.science[3].flows[0])
    assert(report.science[6].flows[3]<0&&report.science[9].flows[3]>0)
    assert(report.science[0].flows[4]>0&&report.science[0].flows[2]===0)
    await click(play);await pause(420);assert(await progress()<3);await click(play)
    for(let i=0;i<5;i++){
      await select(stations.nth(i));await pause(1360)
      assert.equal(await progress(),[7,4,8,10,1][i]);await checkText('补给'+i)
      await shot('source-'+i)
      await click(stations.nth(i));await pressed(views.first())
    }
    const chart=$('.rr-hydro');await chart.scrollIntoViewIfNeeded()
    const rect=await chart.boundingBox()
    await drag(rect.x+rect.width*.11,rect.y+rect.height*.5,rect.width*.59,0,10)
    assert(await progress()>7)
    await select(tabs.nth(1));await click('保留对照')
    const rr=$('.ws-body input')
    for(let i=0;i<2;i++)for(const t of [0,1,.5])await runRange(rr.nth(i),t)
    await click('更新对照');await checkText('对照')
    for(let i=0;i<5;i++){await click(flags.nth(i));await pressed(flags.nth(i),false)}
    assert.equal(await $('.rr-reading strong').innerText(),'0.0')
    await checkText('断流');await pause(900);await shot('dry')
    await click('清除对照');await click('恢复条件')
    await select(tabs.nth(2))
    for(let i=0;i<3;i++){
      await click('回到题中月份');assert.equal(await progress(),[4,7,1][i])
      for(let j=0;j<3;j++){
        await select(stations.nth(j))
        assert.equal((await body.innerText()).includes('答对了'),[1,0,2][i]===j)
        await checkText('题'+i+'.'+j)
      }
      await select(stations.nth([1,0,2][i]));await click(i===2?'再试一次':'下一题')
    }
    await select(tabs.first())
  }else if(lesson==='south-north-water'){
    await click(flags.nth(2));await pressed(flags.nth(2),false);await click(flags.nth(2))
    await select(steps.nth(1));await click('继续');await pause(260);await click('暂停')
    assert(await progress()>250)
    const toggle=t=>page.getByRole('switch',{name:t,exact:true})
    const meters=$('.ws-meter b')
    for(let r=0;r<2;r++){
      await select(tabs.first())
      await select(r?'东线 · 提水':'中线 · 自流')
      for(let i=0;i<5;i++){
        await select(stations.nth(i));assert.equal(await progress(),250*i)
        await pressed(steps.nth(i))
        await pause(1190)
        const tag=await steps.nth(i).innerText()
        assert((await $('.ws-over').innerText()).includes(tag))
        const px=Number(await $('.sn-profile circle').getAttribute('cx'))
        assert.equal(px,10+70*i)
        await checkText('路线'+r+'站点'+i)
        await shot('r'+r+'-'+i)
        report.science.push([r,i,tag,px])
      }
      await click(toggle(r?'工程剖面':'穿黄剖面'));await pause(1330);await shot('section'+r)
      await checkText('剖面'+r);await click(toggle(r?'工程剖面':'穿黄剖面'))
      if(r){await select(steps.nth(3));await click(toggle('工程剖面'));assert.equal(await progress(),750);await pause(1220);await shot('east-tunnel');await click(toggle('工程剖面'))}
    for(let i=4;i>=0;i--){await select(steps.nth(i));assert.equal(await progress(),i*250)}
      await select(tabs.nth(1));await click('恢复供需')
      const values=async()=>(await meters.allInnerTexts()).map(num)
      assert.deepEqual(await values(),[36,44,0])
      await click(toggle('开启调水'));assert.deepEqual(await values(),[36,0,44]);await click(toggle('开启调水'))
      if(r){
        await click(toggle('泵站运行'));assert.deepEqual(await values(),[36,0,44])
        await shot('pump-off');await click(toggle('泵站运行'))
      }
      const rr=$('.ws-body input')
      await runRange(rr.first(),0);await runRange(rr.last(),1)
      assert.deepEqual(await values(),[36,9,75])
      await click('减少需求');assert.deepEqual(await values(),[36,9,65]);await checkText('缺水')
      await runRange(rr.first(),1);await runRange(rr.last(),0)
      assert.deepEqual(await values(),[36,0,0]);await click('恢复供需');await shot('experiment'+r)
      await select(tabs.nth(2))
      for(let j=0;j<3;j++){
        await select(stations.nth(j));await checkText('选择题'+r+j)
        assert.equal((await body.innerText()).includes('答对了'),j===(r?0:1))
      }
      await select(tabs.first());await select(steps.last())
      await click(play);await pause(290);assert(await progress()<200);await click(play)
    }
  }else{
    const flood=async()=>(await $('.ws-key').first().innerText()).includes('标杆处受淹')
    for(let r=0;r<2;r++){
      await select(tabs.first())
      await select(r?'冬季封河':'春季开河')
      await checkIceTransitions(r===1)
      for(let j=0;j<5;j++){
        await select(steps.nth(j));await pause(1210)
        const {ice}=await iceReading('冰情'+r+'阶段'+j,j*250)
        if(j===2)assert.deepEqual(ice,[0,100])
        if(j===0)assert.deepEqual(ice,r?[0,0]:[100,100])
        if(j===4)assert.deepEqual(ice,r?[100,100]:[0,0])
        await shot('season'+r+'-'+j)
      }
      await click(play);await pause(245);assert(await progress()<180);await click(play)
      await click('继续');await pause(210);await click('暂停')
      await click('近看河段');assert.equal(await progress(),500)
      await iceConditions(r===1)
      for(const name of ['偏少','中等','偏多']){
        await select(name);await click('查看最高水位')
        const high=await iceReading('最高涨幅'+r+name,await progress())
        const threshold=num(await $('.ws-key').nth(1).innerText())
        assert.equal(await flood(),high.level>=threshold)
        if(name!=='中等')assert.equal(await flood(),name==='偏多')
        await checkText('最高水位'+name)
      }
      const full=await progress()
      await select(tabs.nth(1));await pause(1030);await shot('high'+r)
      for(const [i,n] of ['自然情景','水库调度','应急分凌'].entries()){
        await select(n);assert.equal(await progress(),full)
        assert.equal(await $('.ij-chart path[stroke="#65768e"]').count(),i?1:0)
        if(i)assert(num(await $('.ws-key').last().locator('b').innerText())>0)
        await checkText('对照'+i);if(i===1)await shot('reduced'+r)
        if(i===2){
          // 保持防凌全景，往返核查引渠通水、滩地蓄水和关闸留水。
          await pause(1400)
          for(const [tick,words] of [[300,'尚未开启'],[410,'逐渐提起'],[650,'积水范围扩大'],[980,'暂留在低地'],[300,'尚未开启']]){
            await seek(tick)
            await page.waitForFunction(txt=>document.querySelector('.ws-body').innerText.includes(txt),words)
            await pause(130)
            await checkText('分凌'+r+'-'+tick)
            if(tick!==300||!report.shots.some(s=>s.endsWith('divert'+r+'-300.jpg')))await shot('divert'+r+'-'+tick)
          }
          await seek(full)
        }
      }
      await select('自然情景')
      await select(tabs.nth(2))
      for(let i=0;i<3;i++){
        await select(stations.nth(i));await checkText('题目'+r+i)
        assert.equal((await body.innerText()).includes('答对了'),i===(r?0:1))
      }
      await select(tabs.first());await select('中等')
    }
    await iceRoundTrip()
    for(const choice of ['向南流','纬差很小','顺直','厚冰','多冰','偏多','全程不冻'])await select(choice)
    await click('复位')
    assert.equal(await progress(),0)
    for(const choice of ['春季开河','向北流','纬差较大','冬季结冰','弯窄','中冰','中量','中等'])await pressed(choice)
  }
  await click('复位');await gestures()
  await readProbe()
  assert((await $('.lesson-brand-logo').evaluate(el=>el.naturalWidth))>0)
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.overflow,[])
  assert.deepEqual(report.uncovered,[])
  assert.equal(report.probe.blank,0);assert.equal(report.probe.lost,0)
  assert(report.probe.inputs>30&&report.probe.draws>100&&report.probe.renders>10)
  assert(report.science.length>=5)
  report.ok=true
}catch(e){
  report.failure=e.stack?.slice(0,1600)||String(e)
  console.error('FAILED',lesson,round,report.failure)
  await readProbe().catch(()=>{})
  await shot('fail').catch(()=>{})
  process.exitCode=1
}finally{
  report.finished=new Date().toISOString()
  writeFileSync(name+'.json',JSON.stringify(report,null,2))
  console.log(name,report.ok?'PASS':'FAIL',report.clicks?.length,report.unique,report.probe,'missing',report.uncovered,'overflow',report.overflow)
  await browser.close()
}
