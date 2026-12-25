// node scripts/check-sponge-city.mjs [1..5|all] （默认依次五轮）
// 依赖 playwright、pngjs。CHROME_PATH 可指定浏览器，COURSE_URL 可含本地预览的 /geo 前缀。
// 真实鼠标点击、拖动和滚轮与程序化逐刻度定位分开记录。清屏与像素采样不能覆盖全部视觉伪影，保留截图人工核对。
import {createRequire} from 'node:module'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
const {chromium}=require('playwright'),{PNG}=require('pngjs')
import {buildSync} from 'esbuild'
import {fileURLToPath} from 'node:url'

const lesson='sponge-city'
const choice=process.argv[2]||'all'
assert(/^(all|[1-5])$/.test(choice),'用法见文件头')
const out=process.env.COURSE_REPORT||join(tmpdir(),'zdys-sponge-review')
mkdirSync(out,{recursive:true})
const url=(process.env.COURSE_URL||'http://localhost:5173').replace(/\/$/,'')+'/'+lesson+'/'

const model=buildSync({
  stdin:{
    resolveDir:fileURLToPath(new URL('../src/views/sponge-city/',import.meta.url)),
    contents:"export * from './hydrology';export {stops,visits,questions,projects,costs,underGround} from './lesson'",
  },
  format:'esm',bundle:true,write:false,platform:'node',
})
const {features,simulate,sample,pondArea,stops,visits,questions,projects,costs,underGround,defaults,rainEnd,rainNow,metrics}=
  await import('data:text/javascript;base64,'+Buffer.from(model.outputFiles[0].contents).toString('base64'))
const baseline=on=>Object.fromEntries(features.map(k=>[k,on]))
const additions=Object.keys(projects),choices=[...features,...additions]
const changed=on=>Object.fromEntries(additions.map(k=>[k,on]))

async function check(browser,round){
  const [width,height]=[[1440,850],[1170,760],[1024,768],[390,844],[1640,960]][round-1]
  const name=join(out,lesson+'-round-'+round)
  const page=await browser.newPage({viewport:{width,height}})
  page.setDefaultTimeout(6500)
  const report={lesson,round,width,height,url,started:new Date().toISOString(),errors:[],warnings:[],overflow:[],science:[],quiz:[],spots:[],pins:[],shots:[],gestures:[],textChecks:0,planning:[],environment:[]}
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,240));if(m.type()==='warning'&&/WebGL|shader/i.test(m.text())&&report.warnings.length<12)report.warnings.push(m.text().slice(0,180))})
  const $=s=>page.locator(s), by=t=>page.getByRole('button',{name:t,exact:true})
  const button=t=>typeof t==='string'?by(t):t
  const click=t=>button(t).click()
  const pressed=async(t,on=true)=>assert.equal(await button(t).getAttribute('aria-pressed'),String(on),String(t))
  const select=async t=>{await click(t);await pressed(t)}
  const pause=n=>page.waitForTimeout(n)
  const shot=async id=>{const path=name+'-'+id+'.jpg';await page.screenshot({path,quality:87});report.shots.push(path)}
  const tabs=$('.ws-tabs button'),views=$('.ws-views button'),spots=$('.sc-spots button')
  const steps=$('.ws-time button'),flags=$('.ws-flags button'),labels=$('.ws-mark button')
  const body=$('.ws-body'),panel=$('.ws-guide'),range=$('.ws-time input'),play=$('.ws-play')
  const plans=$('.sc-plans button'),rain=$('.sc-rain input'),upgrades=$('.sc-upgrades button')
  const routes=$('.sc-route button'),extra=$('.sc-extra button'),sites=$('.sc-sites button')
  const patterns=$('.sc-pattern button'),build=$('.sc-build button')
  const marks=$('.ws-world canvas')
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  const progress=async()=>Number(await range.inputValue())
  const setInput=async (slider,value)=>{
    await slider.evaluate((el,n)=>{
      el.value=n
      el.dispatchEvent(new Event('input',{bubbles:true}))
    },String(value))
    assert.equal(Number(await slider.inputValue()),value,'滑块输入未生效')
  }
  const seek=tick=>setInput(range,tick)
  const drag=async(x,y,dx,dy,n=7)=>{
    await page.mouse.move(x,y);await page.mouse.down()
    try{await page.mouse.move(x+dx,y+dy,{steps:n})}finally{await page.mouse.up()}
  }
  const initProbe=()=>page.evaluate(()=>{
    const canvas=document.querySelector('.ws-world canvas'),gl=canvas.getContext('webgl2')
    const qa=window.waterQA={events:[],seen:{},draws:0,renders:0,frames:0,lost:0,blank:0,pending:false,inputs:0,rainInputs:0,resizes:0,drag:{},lastFrame:0}
    const key=el=>{
      const area=el.closest('.ws-mark,.ws-views,.ws-time,.ws-deck,.ws-story,.ws-help,.ws-tabs,.ws-tools,.sc-plans,.sc-route,.sc-spots,.sc-upgrades,.sc-extra,.sc-sites,.sc-pattern,.sc-soil,.sc-hard,.sc-drain,.sc-tide,.sc-clog,.sc-worn,.sc-build,.sc-save,.sc-clear,.sc-test,.sc-questions,.ws-answers,.ws-feedback,.ws-flags,.ws-guide')
      const group=area?.className.match(/sc-[\w-]+/)?.[0]||area?.className.match(/ws-[\w-]+/)?.[0]||'?'
      const context=group==='sc-sites'?(document.querySelector('.sc-build')?' 规划':' 改造'):''
      return group+context+' '+(el.getAttribute('aria-label')||el.innerText).trim().replace(/\s+/g,' ')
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
    document.addEventListener('input',ev=>{
      if(ev.isTrusted&&ev.target.matches('.ws-time input'))qa.inputs++
      if(ev.isTrusted&&ev.target.matches('.sc-rain input'))qa.rainInputs++
    },true)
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
      for(const a of root.querySelectorAll('button,h1,h2,h3,p,.sc-plans,.sc-spots,.sc-upgrades,.sc-questions,.sc-depth,.sc-extra,.sc-sites,.sc-route,.sc-pattern,.sc-soil,.sc-hard,.sc-drain,.sc-tide,.sc-build,.ws-answers,.ws-key,.ws-caption,.ws-meter div,.ws-meter,.ws-compare,.ws-over,.ws-actions,.ws-row,.ws-time>div,.ws-time,.ws-deck,.ws-views,.ws-story,.ws-guide,.feature-card-content,.feature-card-title-label,.ws-help')){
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
    const png=PNG.sync.read(await page.screenshot({clip:{
      x:Math.floor(width*.35),y:Math.floor(height*.35),
      width:Math.floor(width*.30),height:Math.floor(height*.19),
    }}))
    const data=png.data,colors=new Set()
    for(let i=0;i<data.length;i+=16)colors.add(data.readUInt32BE(i))
    assert(colors.size>15,'观察区出现空白或纯色')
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
      if(conflicts.length){
        report.overflow.push({tag:w+'×'+h,text:'面板重叠 '+JSON.stringify(conflicts)})
        await shot('overlap-'+w+'-'+h)
      }
      assert(await $('.lesson-brand-logo').isVisible())
    }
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
  async function panelGestures(){
    const bounds=()=>panel.boundingBox()
    const before=await bounds(),header=await $('.feature-card-head').boundingBox()
    await drag(header.x+header.width*.38,header.y+header.height*.5,-10,-15)
    const moved=await bounds()
    assert(Math.abs(moved.y-before.y)+Math.abs(moved.x-before.x)>3,'面板未移动')
    await click('拖动调整卡片大小')
    const h=await $('.feature-resize-handle').boundingBox()
    await drag(h.x+h.width/2,h.y+h.height/2,14,-65)
    const resized=await bounds()
    report.gestures.push({name:'面板拖动、调整大小',before,moved,resized})
    assert(Math.abs(resized.width-moved.width)>4,'面板未缩放')
    await checkText('面板调整后')
    const content=$('.ws-guide .feature-card-content')
    const overflow=await content.evaluate(el=>el.scrollHeight-el.clientHeight)
    if(overflow>1){
      await content.hover()
      const pos=()=>content.evaluate(el=>el.scrollTop)
      await page.mouse.wheel(0,-1000);await pause(160)
      const top=await pos()
      await page.mouse.wheel(0,1000);await pause(160)
      const bottom=await pos()
      assert(bottom>top,'面板有溢出但不能滚动')
      report.gestures.push({name:'面板滚动',top,bottom})
    }
    for(let i=1;i<=10;i++)await page.setViewportSize({width:width-(i%4)*4,height:height-(i%5)*3})
    await page.setViewportSize({width,height})
    await click('复位');await checkText('复位')
  }

  async function playback(){
    const read=()=>page.evaluate(()=>({
      time:document.querySelector('.ws-time strong').textContent,
      story:document.querySelector('.ws-story').innerText,
    }))
    const speed=$('[aria-label="切换速度"]')
    const initial=await speed.innerText()
    const speeds=[]
    do{
      await click(speed)
      speeds.push(await speed.innerText())
      assert(speeds.length<=6,'切换速度未循环')
    }while(speeds[speeds.length-1]!==initial)
    assert(new Set(speeds).size>=2)
    report.speeds=speeds
    await seek(612)
    await click(play);await pause(310);await click(play)
    const tick=await progress(),auto=await read()
    assert(tick>612,'自动播放未推进')
    await click(play);await pause(200);await click(play)
    assert(await progress()>tick,'继续按钮失效')
    await seek(0);await seek(tick)
    assert.deepEqual(await read(),auto,'回拖后读数与播放时不一致')
    report.replay={tick,...auto}

    await click('复位')
    await click(play);await pause(110)
    const p=await freeCanvas()
    assert(p,'面板遮挡了整个场景')
    await drag(...p,width*.105,18)
    const current=await progress()
    await pause(280)
    assert(await progress()>current,'转动视角意外暂停')
    await click(play)
    const paused=await progress()
    await pause(130);assert.equal(await progress(),paused)

    for(const t of [1,0,.31,.95,.02,1,0]){
      const b=await range.boundingBox(),f=(await progress())/1200
      await drag(b.x+7.5+(b.width-15)*f,b.y+b.height*.5,(t-f)*(b.width-15),0,12)
      const actual=(await progress())/1200
      assert(Math.abs(actual-t)<.06,'进度条拖动失效 '+t+'→'+actual)
    }
    await seek(1200);await click(play);await pause(240);await click(play)
    assert(await progress()<300,'重播未从头开始')
    await seek(0);await click(play);await pause(220);await click(play)
    await click('收起操作');await pause(300)
    await click('展开操作');await checkText('展开')
    await click('收起操作')
    const a=await snapshot()
    await drag(...await freeCanvas(),width*.12,14);await pause(230)
    const b=await snapshot()
    await zoom(-3)
    const c=await snapshot()
    report.gestures.push({name:'场景旋转与滚轮缩放',drag:delta(a,b),wheel:delta(b,c)})
    assert(delta(a,b).changed>100&&delta(b,c).changed>100)
    await click('复位')
    assert(await panel.isVisible())
    await pressed(tabs.first())
    assert.equal(await progress(),450)
  }

  // 深度与曲线均按同一时刻比较。另用 check-sponge-hydrology.mjs 独立审计水量平衡与设施有效容积。
  // 与展示组件独立换算。多日雨间的 100 刻度压缩了 23 小时，最后 100 刻度仅 1 小时。
  function clock(pattern,tick){
    if(pattern!==3){
      const end=[60,30,180][pattern]
      return Math.round(100*(tick<=600?tick*end/600:end+(tick-600)/10))/100
    }
    const day=Math.min(2,Math.floor(tick/400)),local=tick-day*400
    const minutes=local<=300?local/5:60+(local-300)*(day===2?.6:13.8)
    return Math.round(10*(day*1440+minutes))/10
  }
  let referenceColumn
  function results(m,cost,rain=60){
    const rounded=m.peakCm.toFixed(1)
    const peak=rounded==='0.0'&&m.peakCm>0?'<0.1':
      [15,30].includes(+rounded)&&+rounded!==m.peakCm?(m.peakCm<+rounded?'<':'>')+Number(rounded):rounded
    const small=n=>n>0&&+n.toFixed(1)===0?'<0.1':n.toFixed(1)
    return [peak+' cm',Math.round(m.area)+' ㎡',m.roads+' 条',
      !rain?'无降雨':m.clear===null?'超 60 分':m.clear+' 分',
      m.metroPeak?small(m.metroPeak)+' cm':'未越槛',
      m.meanSilt===null?'未外排':small(m.meanSilt*100)+'%',
      rain?small(m.use)+'%':'无降雨',cost+' 点']
  }
  async function depth(tag,plan,intensity,tick,conditions=defaults){
    const c={...defaults,...conditions},minute=clock(c.pattern,tick)
    const series=simulate(plan,intensity,c),state=sample(series,minute)
    assert.equal(await progress(),tick,tag+' 进度改变')
    const shown=await page.evaluate(()=>{
      const number=el=>el.textContent.trim().split(/\s/)[0]
      const dot=document.querySelector('.sc-graph circle')
      return {
        depth:document.querySelector('.sc-depth').textContent.trim(),
        roads:document.querySelector('.sc-stat span').textContent,
        budget:[...document.querySelectorAll('.sc-budget dd:last-child')].map(number),
        meters:[...document.querySelectorAll('.ws-meter b')].map(number),
        x:Number(dot?.getAttribute('cx')),y:Number(dot?.getAttribute('cy')),
        planning:document.querySelector('.ws-tabs button:nth-child(4)').getAttribute('aria-pressed')==='true',
        rows:[...document.querySelectorAll('.sc-results tbody tr')].map(row=>[...row.cells].map(cell=>cell.textContent)),
        intensity:document.querySelector('.ws-time small').textContent,
        time:document.querySelector('.ws-time strong').innerText,
        stage:[...document.querySelectorAll('.ws-time button')].findIndex(el=>el.getAttribute('aria-pressed')==='true'),
      }
    })
    const {budget,meters,x,y,time}=shown,expected=state.ponded*100/pondArea
    const cm=parseFloat(shown.depth.replace(/^[<>]/,''))
    if(shown.depth.startsWith('<'))assert(expected>0&&expected<cm&&cm-expected<.101,tag+' 积水上界不对')
    else if(shown.depth.startsWith('>'))assert(expected>cm&&expected-cm<.051,tag+' 积水下界不对')
    else assert(Math.abs(cm-expected)<=.050001,tag+' 积水显示 '+cm+'，模型值 '+expected)
    assert(shown.roads.includes('封闭 '+state.roads+' 条'),tag+' 道路封闭数不对')
    const stamp=c.pattern===3?'第'+(1+Math.floor(minute/1440))+'天 '+Number((minute%1440).toFixed(1))+'分':minute+' 分钟'
    assert(time.includes(stamp),tag+' 期望时间 '+stamp+'，实际 '+time)
    const phase=!intensity?'无降雨':!tick?'雨前':rainNow(c,intensity,minute)?'降雨中':minute<rainEnd(c)?'雨间':'雨后'
    assert(time.includes(phase),tag+' 预期 '+phase+'，实际 '+time)
    assert(shown.intensity.includes('雨强 '+Number(rainNow(c,intensity,minute).toFixed(1))+' mm/h'),tag+' 实时雨强不一致')
    const stage=c.pattern===3?(!tick?0:tick<400?1:tick<800?2:tick<1200?3:4):
      tick===0?0:tick<600?1:tick===600?2:tick<1200?3:4
    assert.equal(shown.stage,stage,'时间轴高亮提前或延后')
    const before=simulate(baseline(false),intensity,{...c,...changed(false)})
    const max=Math.max(2,Math.ceil(metrics(before).peakCm),Math.ceil(metrics(series).peakCm))
    if(shown.planning){
      const cost=choices.reduce((sum,k)=>sum+((k in plan?plan:c)[k]?costs[k]:0),0)
      assert.deepEqual(shown.rows.map(row=>row[2]),results(metrics(series),cost,intensity),tag+' 当前方案结果')
      assert.deepEqual(shown.rows.map(row=>row[1]),referenceColumn||results(metrics(before),0,intensity),tag+' 对照方案结果')
    }else{
      assert(Math.abs(x-tick/5)<.001&&Math.abs(y-(54-48*expected/max))<.001,tag+' 曲线标记未对齐 '+[x,y])
    }
    const quantity=(n,d)=>n>0&&n<.5*10**(-d)&&Number(n.toFixed(d))===0?d?'<0.1':'<1':n.toFixed(d)
    if(budget.length)assert.deepEqual(budget,['soaked','stored','ponded','out','reused'].map(k=>quantity(state[k],1)))
    if(meters.length)assert.deepEqual(meters,['stored','out','reused'].map(k=>quantity(state[k],0)))
    report.science.push({tag,plan:{...plan},intensity,minute,cm,expected,budget,meters,conditions:{...c}})
    return {state,result:metrics(series)}
  }

  async function inspectPlans(){
    await click('复位')
    assert.equal(await plans.count(),2)
    assert.equal(await flags.count(),4)
    assert.equal(await rain.inputValue(),'60')
    await pressed(plans.last())
    await depth('默认',baseline(true),60,450)
    await select(tabs.nth(1))
    assert.equal(await upgrades.count(),7)
    // 先逐一撤去设施，再逐一恢复。在满负荷状态下核验每一步的情景数值。
    await setInput(rain,120)
    await seek(600)
    const switches=baseline(true)
    for(const on of [false,true]){
      for(const [i,key] of features.entries()){
        await click(upgrades.nth(i));await pressed(upgrades.nth(i),on)
        switches[key]=on
        await depth(key+(on?' 开':' 关'),switches,120,600)
      }
      await checkText(on?'全部启用':'全部停用')
    }
    let reference
    for(const intensity of [10,60,120]){
      await setInput(rain,intensity)
      const lock=await progress()
      for(const i of [0,1]){
        await select(plans.nth(i))
        assert.equal(await progress(),lock,'方案切换时改变了进度')
        for(let j=0;j<features.length;j++)await pressed(upgrades.nth(j),i===1)
        const plan=baseline(i===1)
        for(const tick of [0,450,599,600,601,900,1200,600]){
          await seek(tick)
          await settle()
          await depth('时序',plan,intensity,tick)
        }
        await checkText('雨强'+intensity+' 方案'+i)
        if(intensity===60){
          await pause(250)
          await shot('plan-'+i)
          const live=await snapshot()
          if(!i)reference=live
          else{
            report.retrofit=delta(reference,live)
            assert(report.retrofit.mean>1,'同场雨切换前后场景无变化')
          }
        }
        if(intensity===120&&i===1){
          await pause(240)
          await shot('excess')
        }
        await seek(lock)
      }
    }
    // 积水首次出现、路面恢复无积水的两侧各取一个滑块最小刻度，正反向校核。
    await select(plans.first())
    await setInput(rain,60)
    const plain=baseline(false), series=simulate(plain,60)
    let last=series[0].ponded>0
    const edges=[]
    for(let i=1;i<=1200;i++){
      const wet=sample(series,i/10).ponded>0
      if(last!==wet)edges.push(i-1,i)
      last=wet
    }
    assert.equal(edges.length,4,'默认普通街区积水起止点缺失')
    for(const tick of [...edges,1200,...edges.reverse()]){
      await seek(tick);await settle()
      await depth('积水临界',plain,60,tick)
    }
    await select(steps.nth(3))
    await depth('无蓄水池退水',plain,60,900)
    await select(plans.last())
    await setInput(rain,120)
    // 固定刻度只切换整场降雨。雨后进度仍保留已降雨产生的存量。
    await seek(900)
    await click(flags.first());await pressed(flags.first(),false)
    for(const i of [0,1,2,4,3]){
      await select(steps.nth(i))
      await depth('无雨阶段 '+i,baseline(true),0,i*300)
    }
    await shot('dry')
    await select(flags.first())
    await depth('雨后',baseline(true),120,900)
    await checkText('雨后')
    await rain.scrollIntoViewIfNeeded()
    const b=await rain.boundingBox()
    await drag(b.x+b.width-7,b.y+b.height*.5,14-b.width,0,10)
    assert.equal(Number(await rain.inputValue()),10,'雨强下限')
    await drag(b.x+7,b.y+b.height*.5,b.width-14,0,10)
    assert.equal(Number(await rain.inputValue()),120,'雨强上限')
    await depth('拖动雨强',baseline(true),120,900)
  }

  async function inspectAdditions(){
    await click('复位')
    await select(tabs.nth(1))
    await setInput(rain,120)
    await seek(600)
    assert.equal(await extra.count(),additions.length)
    const c={...defaults},ordinary=baseline(false)
    await select(plans.first())
    for(const on of [true,false]){
      for(const [i,k] of additions.entries()){
        const item=extra.nth(i)
        assert.equal(await item.getAttribute('aria-label'),projects[k])
        await click(item);await pressed(item,on)
        c[k]=on
        await depth(projects[k]+(on?' 开':' 关'),ordinary,120,600,c)
      }
      await checkText(on?'全部增设':'取消增设')
      if(!on)continue
      assert.equal(await sites.count(),3)
      for(const site of [2,1,0]){
        await select(sites.nth(site));c.site=site
        await depth('改造选址 '+site,ordinary,120,600,c)
      }
      await select(views.last())
      await checkText('地下调蓄池')
      await settle();await shot('vault')
      await select(views.first())
    }
    assert(!await sites.first().isVisible(),'取消生物滞留带后仍在显示选址')
    await select(plans.last())
    for(const item of await extra.all())await select(item)
    await select(sites.first())
    await seek(450)
    await select(tabs.first())
    await select(routes.last())
    await outerTour(true)
  }

  async function inspectEnvironment(){
    await click('复位')
    await select(plans.first())
    await select(tabs.nth(2))
    const plan=baseline(false),c={...defaults}
    assert.equal(await patterns.count(),4)
    for(const pattern of [1,2,3,0]){
      await select(patterns.nth(pattern));c.pattern=pattern
      const marks=pattern===3?[0,300,700,1100,1200]:[0,300,600,900,1200]
      assert.equal(await steps.count(),5)
      for(const [i,tick] of marks.entries()){
        await select(steps.nth(i))
        const {state}=await depth('雨型 '+pattern+' 阶段 '+i,plan,60,tick,c)
        if(i===4)assert(Math.abs(state.input-(pattern===3?18000:6000))<1e-7,'总雨量不一致')
      }
      // 停雨、次日开雨的两侧，以及压缩的雨间阶段。按正向、反向跳转复核。
      const ticks=pattern===3?[299,301,399,400,401,699,701,799,800,801,1099,1101,1100,700,300]:[598,599,600,601,602,600]
      for(const tick of ticks){
        await seek(tick)
        await depth('雨型临界 '+pattern,plan,60,tick,c)
      }
      assert.equal(await rain.getAttribute('aria-label'),pattern===3?'设定每日雨量':'设定单场雨量')
      await checkText('雨型 '+pattern)
      if(pattern===3){
        await seek(1100);await shot('day-three')
      }
      await click(flags.first());await pressed(flags.first(),false)
      for(const [i,tick] of marks.entries()){
        await select(steps.nth(i))
        await depth('雨型 '+pattern+' 关闭降雨 '+i,plan,0,tick,c)
        assert((await $('.ws-story p').innerText()).includes('已取消整场降雨'))
      }
      await select(flags.first())
    }
    await seek(600)
    for(const key of ['soil','hard','drain','tide']){
      const options=$('.sc-'+key+' button')
      assert.equal(await options.count(),3)
      const depths=[]
      for(const level of [0,1,2]){
        await select(options.nth(level));c[key]=level
        const {state}=await depth(key+' '+level,plan,60,600,c)
        depths.push(state.streetCm)
      }
      if(key==='drain')depths.reverse()
      assert(depths[0]<depths[1]&&depths[1]<depths[2],key+' 对积水影响方向不正确')
      report.environment.push({key,depths})
      if(key!=='tide'){await select(options.nth(defaults[key]));c[key]=defaults[key]}
    }
    await pause(1180)
    await checkText('高潮闭闸')
    await shot('high-tide')
    await select(tabs.nth(1))
    await select(extra.nth(additions.indexOf('pump')));c.pump=true
    const raised=await depth('高潮泵排',plan,60,600,c)
    assert.equal(raised.state.gravity,0)
    assert(raised.state.pumped>0)
    await select(tabs.nth(2))
    await select($('.sc-tide button').first());c.tide=0
    await select(plans.last())
    Object.assign(c,changed(false))
    for(const key of ['clog','worn']){
      const option=$('.sc-'+key)
      await select(option);c[key]=true
      const degraded=await depth(key+' 开',baseline(true),60,600,c)
      await checkText('维护 '+key)
      await click(option);await pressed(option,false);c[key]=false
      const repaired=await depth(key+' 关',baseline(true),60,600,c)
      assert(degraded.state.streetCm>repaired.state.streetCm,key+' 维护后积水没有下降')
    }
  }

  async function inspectLimits(){
    await click('复位')
    await select(plans.first())
    await select(routes.last())
    // 普通街区 60 mm 均匀降雨。独立核算水深每分钟增加 0.42 cm。
    for(const [idx,tests] of [
      [0,[[297,'<20 cm','可通行'],[298,'>20 cm','道路封闭'],[297,'<20 cm','可通行']]],
      [1,[[238,'<10 cm','未进水'],[239,'>10 cm','越过门槛 <0.1 cm'],[238,'<10 cm','未进水']]],
      [6,[[599,'管网负荷','积水增加'],[600,'管网负荷','积水回落'],[1060,'管网负荷 0%','路面无积水']]],
    ]){
      await select(spots.nth(idx))
      for(const [tick,reading,status] of tests){
        await seek(tick)
        await depth('临界水深 '+idx,baseline(false),60,tick)
        const text=await $('.sc-focal').textContent()
        assert(text.includes(reading)&&text.includes(status),idx+' @ '+tick+' '+text)
      }
      await checkText('临界状态 '+idx)
    }
    await click('复位')
    await select(spots.nth(6))
    await setInput(rain,10)
    // 8 千平方米屋面收集 80 立方米。每分钟用水 2.5 立方米，停雨后 32 分钟恰好用完。
    for(const [tick,status] of [[599,'雨中收集'],[600,'正在浇灌'],[919,'正在浇灌'],[920,'池中无水'],[919,'正在浇灌'],[1200,'池中无水']]){
      await seek(tick)
      await depth('喷灌启停',baseline(true),10,tick)
      assert((await $('.sc-focal').textContent()).includes(status),'喷灌状态与存量不一致 '+tick)
    }
    await click('复位')
    await select(tabs.nth(2))
    for(const soil of [0,1,2]){
      await select($('.sc-soil button').nth(soil))
      const {state}=await depth('步道入渗 '+soil,baseline(true),60,450,{soil})
      assert((await $('.sc-focal').textContent()).includes(state.pavingSeep.toFixed(2)+' m³/min'))
      await checkText('下渗 '+soil)
    }
    await select(plans.first())
    await select($('.sc-tide button').last())
    await select(tabs.nth(1))
    await select(extra.nth(additions.indexOf('vault')))
    for(const [tick,state] of [[100,'进水'],[600,'闭闸暂存'],[1200,'闭闸暂存']]){
      await seek(tick)
      await depth('闭闸蓄水',baseline(false),60,tick,{tide:2,vault:true,soil:2})
      assert((await $('.sc-focal').textContent()).includes(state))
      await checkText('闭闸蓄水')
    }
  }
  async function inspectCombinations(){
    await click('复位')
    await select(plans.first())
    await select(routes.last())
    await select(spots.nth(5))
    await seek(870)
    await select(flags.last())
    const point=await freeCanvas()
    assert(point,'手动接管时画布不可达')
    await drag(...point,width*.07,8)
    await pressed(flags.last(),false)
    await page.waitForFunction(()=>+document.querySelector('.ws-time input').value>902,null,{timeout:5000})
    await click(play);await pressed(spots.nth(5))
    await pressed(views.nth(2))
    report.gestures.push({name:'自动巡游切站前手动转向',tick:await progress()})
    await select(tabs.nth(2))
    await select(patterns.nth(1))
    await setInput(rain,50)
    await select($('.sc-drain button').nth(1))
    for(const tick of [1199,1200,1199,1200]){
      await seek(tick)
      await depth('最后一分钟清空',baseline(false),50,tick,{pattern:1})
      const label=await $('.sc-focal').textContent()
      assert(label.includes(tick===1200?'管网负荷 0% · 路面无积水':'积水回落'),label)
    }
    await setInput(rain,120)
    await select($('.sc-drain button').first())
    await select($('.sc-clog'))
    await select($('.sc-tide button').last())
    await select($('.sc-drain button').nth(1))
    assert((await $('.ws-story p').innerText()).includes('管网暂时不能向江中排水'))
    await select($('.sc-drain button').first())
    await select(tabs.nth(1))
    const c={pattern:1,drain:0,clog:true,tide:2,vault:true}
    await select(extra.nth(additions.indexOf('vault')))
    await seek(20)
    const {state}=await depth('雨水口堵塞、高潮、暴雨和调蓄池',baseline(false),120,20,c)
    assert.equal(state.vaultFlow,20)
    assert.equal(state.ponded,377)
    await select(extra.nth(additions.indexOf('pump')));c.pump=true
    await select(extra.nth(additions.indexOf('board')));c.board=true
    await select(tabs.nth(2))
    await select(patterns.last());c.pattern=3
    for(const tick of [0,1,299,300,301,399,400,401,699,700,799,800,801,1099,1100,1200,400,0]){
      await seek(tick)
      await depth('连续三日混合条件',baseline(false),120,tick,c)
    }
    await checkText('极端条件')
    await click('复位')
  }
  async function inspectIntervals(){
    await click('复位')
    await select(tabs.nth(2));await select(patterns.last())
    await select($('.sc-tide button').last())
    await select(tabs.nth(1));await select(extra.nth(additions.indexOf('pump')))
    for(const tick of [370,399,400,770,799,800,399,0]){
      await seek(tick)
      const {state:h}=await depth('雨间微量强排',baseline(true),60,tick,{pattern:3,tide:2,pump:true})
      const value=tick%400!==0?'<0.1':h.pumped.toFixed(1)
      if(tick%400!==0)assert(h.pumped>0&&h.pumped<.05)
      assert((await $('.sc-focal').innerText()).includes('泵排 '+value+' m³/min'))
      assert((await body.innerText()).includes('当前外排 '+value+' m³/min'))
    }
    await click('复位')
    await select(plans.first());await select(tabs.nth(1))
    await select(extra.nth(additions.indexOf('vault')))
    assert(!(await $('.ws-story p').innerText()).includes('右侧'),'当前没有回用池')
    await select(tabs.nth(2));await select($('.sc-tide button').last())
    await select(tabs.first());await select(routes.first());await select(spots.last())
    assert((await $('.ws-story p').innerText()).includes('不能自排'),'闭闸时排口文案与画面不符')
    await click('复位')
    await select(tabs.nth(2));await select(patterns.nth(1))
    await select($('.sc-soil button').last());await setInput(rain,40)
    await select(tabs.nth(1));await select(extra.nth(additions.indexOf('park')))
    for(const tick of [599,600,900,1200,600]){
      await seek(tick)
      const {state}=await depth('雨后公园来水',baseline(true),40,tick,{pattern:1,soil:2,park:true})
      assert(state.parkInflow>0)
      assert.equal((await $('.sc-focal').innerText()).includes('来水'),tick>=600)
    }
    await checkText('雨后公园')
    await select(extra.nth(additions.indexOf('strip')))
    assert((await body.innerText()).includes('仍有上游缓排来水'))
    await click(flags.first())
    assert(!(await body.innerText()).includes('仍有上游缓排来水'))
    await click('复位')
    await select(plans.first());await select(tabs.nth(2))
    await select(patterns.nth(2));await select($('.sc-soil button').first())
    await select($('.sc-hard button').first());await seek(150)
    const c={pattern:2,soil:0,hard:0}
    await select(tabs.nth(1))
    const a=await depth('低硬化率原庭院',baseline(false),60,150,c)
    await select(extra.nth(additions.indexOf('estate')))
    const b=await depth('低硬化率改造后',baseline(false),60,150,{...c,estate:true})
    assert(b.state.soaked>a.state.soaked&&b.state.rate<a.state.rate)
    // 不暂停切换雨型、设施与潮位，比较暂停和反向定位到同一时刻的画面读数。
    await click(play)
    await select(tabs.nth(2));await select(patterns.last())
    await select($('.sc-tide button').last());await select(tabs.nth(1))
    await select(extra.nth(additions.indexOf('pump')))
    await pause(160)
    assert.equal(await play.innerText(),'暂停')
    await click(play)
    const finalTick=await progress()
    assert(finalTick>150)
    const config={...c,estate:true,pattern:3,tide:2,pump:true}
    const summary=await $('.ws-story').innerText()
    await depth('播放时切换雨型与泵站',baseline(false),60,finalTick,config)
    await seek(1199);await seek(0);await seek(finalTick)
    await depth('回拖核对雨型与泵站',baseline(false),60,finalTick,config)
    assert.equal(await $('.ws-story').innerText(),summary)
    await click('复位')
  }

  async function inspectClassroom(){
    await click('复位')
    await seek(600)
    await select(tabs.nth(3))
    await click($('.sc-save'))
    await select(build.nth(choices.indexOf('board')))
    await select(build.nth(choices.indexOf('filter')))
    const rows=()=>$('.sc-results tbody tr').evaluateAll(nodes=>Object.fromEntries(nodes.map(r=>[
      r.cells[0].textContent,[r.cells[1].textContent,r.cells[2].textContent]
    ])))
    const a=await rows()
    assert.deepEqual(a['站口越槛峰值'],['15.2 cm','未越槛'])
    assert.deepEqual(a['岸段平均含沙量'],['41.8%','12.5%'])
    assert.deepEqual(a['平均积水峰值'],['25.2 cm','25.2 cm'])
    assert.deepEqual(a['建设成本'],['0 点','16 点'])
    await click($('.sc-save'));await click($('.sc-clear'))
    const kept=await $('.sc-saved').innerText()
    assert(kept.includes('地铁挡板')&&kept.includes('生态岸线'))
    assert.deepEqual((await rows())['站口越槛峰值'],['未越槛','15.2 cm'])
    await click(flags.first())
    assert.deepEqual((await rows())['岸段平均含沙量'],['未外排','未外排'])
    assert.deepEqual((await rows())['雨水回用率'],['无降雨','无降雨'])
    for(const i of [2,3,4,0]){
      await select(tabs.nth(i));await settle()
      assert.equal(await $('.ws-guide .feature-card-content').evaluate(el=>el.scrollTop),0,'切页后保留上一页的滚动位置')
    }
    await click('复位');await setInput(rain,120)
    await select(spots.nth(6))
    for(const [t,msg] of [[299,'雨中收集'],[300,'溢流入管网'],[450,'溢流入管网'],[600,'正在浇灌'],[299,'雨中收集']]){
      await seek(t)
      assert((await $('.sc-focal').innerText()).includes(msg),t+' 回用池状态应为 '+msg)
      await depth('回用池溢流转场',baseline(true),120,t)
    }
    await select(views.last());await seek(450)
    assert((await $('.ws-story p').innerText()).includes('溢流管'))
    await pause(1200)
    await shot('storage-full')
    await click(play)
    await pause(150)
    await click('教材与说明')
    const idle=async tag=>{
      await pause(260)
      const sample=()=>page.evaluate(()=>[document.querySelector('.ws-time input').value,window.waterQA.renders])
      const start=await sample()
      await pause(250)
      assert.deepEqual(await sample(),start,tag+' 仍在推进或重绘')
    }
    const opened=await progress()
    await idle('阅读说明')
    await page.keyboard.press('Escape')
    await page.waitForFunction(t=>+document.querySelector('.ws-time input').value>t,opened,{timeout:3000})
    await click(play)
    await seek(320);await idle('暂停后回拖')
    await seek(1200);await idle('手动定位终点')
    await click('复位')
  }

  async function inspectPlanning(){
    await click('复位')
    await seek(600)
    await select(tabs.nth(3))
    assert.equal(await build.count(),14)
    const proposal=baseline(false),c={...defaults}
    let used=0
    async function verifyBudget(tag){
      const spent=await $('.sc-spent').innerText()
      assert.equal(spent.replace(/\s/g,''),used+'/100点',tag+' 预算显示不正确')
      const options=await build.evaluateAll(nodes=>nodes.map(el=>({on:el.getAttribute('aria-pressed'),disabled:el.disabled})))
      for(const [i,k] of choices.entries()){
        const on=(k in proposal?proposal:c)[k]
        assert.equal(options[i].on,String(on),k+' 开关与方案不一致')
        assert.equal(options[i].disabled,!on&&used+costs[k]>100,k+' 预算限制不正确')
      }
      report.planning.push({tag,used})
    }
    async function purchase(k){
      const button=build.nth(choices.indexOf(k)),object=k in proposal?proposal:c
      await click(button)
      object[k]=!object[k]
      used+=costs[k]*(object[k]?1:-1)
      await verifyBudget(k)
    }
    await verifyBudget('初次进入')
    // 两批挑选再逐一撤回，最后一组刚好用完预算。已选项目仍应允许撤销。
    for(const batch of [['roof','garden','bridge','wetland','paving','plaza'],['storage','estate','board','filter']]){
      for(const k of batch)await purchase(k)
      await depth('预算组合 '+used,proposal,60,600,c)
      for(const k of batch.reverse())await purchase(k)
    }
    for(const k of ['vault','pump','park','strip'])await purchase(k)
    assert.equal(used,100)
    assert.equal(await sites.count(),3)
    for(const site of [0,1,2]){
      await select(sites.nth(site));c.site=site
      await depth('规划选址 '+site,proposal,60,600,c)
    }
    await click($('.sc-save'))
    referenceColumn=results(metrics(simulate(proposal,60,c)),used)
    assert((await $('.sc-ref').innerText()).includes('已存方案'),'保存后缺少对照方案')
    const reference=await $('.sc-results').innerText()
    await checkText('已存方案')
    await pause(1160)
    await shot('budget')
    await click($('.sc-test'))
    await page.waitForFunction(()=>{
      const t=Number(document.querySelector('.ws-time input').value)
      return t>0&&t<600
    })
    await click(play)
    const testTick=await progress()
    assert(testTick>0&&testTick<600,'测试播放没有从头开始')
    await depth('规划播放',proposal,60,testTick,c)
    await seek(600)
    await click($('.sc-clear'))
    Object.assign(c,defaults);used=0
    await verifyBudget('清空重来')
    const current=await $('.sc-results').innerText()
    assert.notEqual(current,reference,'清空后结果表没有更新')
    assert((await $('.sc-ref').innerText()).includes('已存方案'),'清空重来误删了保存的对照方案')
    await depth('清空重来',proposal,60,600,c)
    report.planning.push({tag:'保存与清空',reference,current})
    // 离开规划、切换气象并改动普通方案，再回到规划。两个方案共用新环境，项目各自保留。
    await select(tabs.nth(2))
    await select(patterns.last())
    await select($('.sc-tide button').last())
    await select(plans.last())
    await setInput(rain,105)
    await seek(1100)
    await select(tabs.nth(3))
    const weather={pattern:3,tide:2}
    referenceColumn=results(metrics(simulate(baseline(false),105,{...defaults,...weather,vault:true,pump:true,park:true,strip:true,site:2})),100)
    await depth('保存后跨雨型重新试算',baseline(false),105,1100,weather)
    await verifyBudget('切换环境后保留空草案')
    referenceColumn=undefined
    await checkText('规划重来')
  }

  async function inspectTour(){
    await click('复位')
    assert.equal(await tabs.count(),5)
    assert.equal(await views.count(),4)
    assert.equal(stops.length,8)
    assert.equal(visits.length,16)
    assert.equal(await routes.count(),2)
    assert.equal(await spots.count(),stops.length)
    assert.equal(await steps.count(),5)
    await select(views.first())
    for(let i=0;i<5;i++){
      await select(steps.nth(i))
      await depth('阶段 '+i,baseline(true),60,i*300)
      await checkText('阶段 '+i)
    }
    await seek(450)
    await select(routes.first())
    for(const on of [false,true]){
      await select(plans.nth(+on))
      for(let i=0;i<stops.length;i++){
        const spot=spots.nth(i)
        await select(spot)
        await pressed(views.nth(2))
        assert.equal(await progress(),450)
        await pause(round===1&&on?960:120)
        const title=await $('.ws-story h2').innerText()
        assert.equal(title.trim(),stops[i].title,'设施与介绍不一致')
        report.spots.push({i,on,title,text:await spot.innerText()})
        await checkText('设施 '+i)
        if(round===1&&on)await shot('spot-'+i)
      }
    }
    for(let i=0;i<4;i++){
      await select(views.nth(i))
      await pause(i===3?520:240)
      await checkText('视角 '+i)
      if(i===3){
        await shot('section')
        for(const j of [0,1]){
          await select(plans.nth(j))
          await depth('剖面',baseline(j===1),60,450)
        }
      }
    }
    await select(views.first())
    for(let i=0;i<4;i++){
      const f=flags.nth(i), active=await f.getAttribute('aria-pressed')==='true'
      await click(f);await pressed(f,!active)
      await settle()
      if(i===2&&active)assert.equal(await $('.ws-mark').count(),0,'标注未关闭')
      if(i===3&&!active){
        for(const tick of [149,150,449,450,599,600,899,900,1199,1200,0]){
          await seek(tick)
          const stage=Math.min(stops.length-1,Math.floor(tick/150))
          await pressed(spots.nth(stage))
          assert.equal((await $('.ws-story h2').innerText()).trim(),stops[stage].title,'自动巡游与站点不同步')
        }
      }
      await click(f);await pressed(f,active)
    }
    await select(routes.last())
    await select(plans.first())
    await seek(450)
    await outerTour(false)
  }

  async function outerTour(on){
    await pressed(routes.last())
    assert.equal(await spots.count(),8)
    for(let i=0;i<8;i++){
      const stop=visits[i+8],spot=spots.nth(i)
      await select(spot)
      await pressed(views.nth(2))
      const title=(await $('.ws-story h2').innerText()).trim()
      assert.equal(title,stop.title,'防涝巡游与解说不一致 '+stop.key)
      assert.equal(await progress(),450,'切换防涝站点导致进度改变')
      report.spots.push({i:i+8,on,title,text:await spot.innerText()})
      await checkText('防涝 '+stop.key)
      if(round===1&&on){await pause(950);await shot('spot-'+(8+i))}
    }
    if(!on)return
    await select(flags.last())
    for(const tick of [0,149,150,300,450,600,750,899,900,1049,1050,1199,1200,0]){
      const stage=Math.min(7,Math.floor(tick/150))
      await seek(tick)
      await pressed(spots.nth(stage))
      assert.equal((await $('.ws-story h2').innerText()).trim(),visits[stage+8].title,'防涝自动巡游不同步')
    }
    await click(flags.last());await pressed(flags.last(),false)
  }

  async function quiz(){
    await select(tabs.last())
    const items=$('.sc-questions button'),answers=$('.ws-answers button')
    assert.equal(questions.length,6)
    assert.equal(await items.count(),questions.length)
    for(let i=0;i<questions.length;i++){
      await select(items.nth(i))
      assert.equal(await answers.count(),3)
      let count=0
      for(let j=0;j<3;j++){
        await select(answers.nth(j))
        const correct=(await body.innerText()).includes('答对了')
        assert.equal(correct,j===questions[i].answer,'探究题反馈与答案不一致')
        assert((await body.innerText()).includes(questions[i].why),'缺少答题说明')
        count+=Number(correct)
        report.quiz.push({i,j,correct,text:await answers.nth(j).innerText()})
        await checkText('探究'+i+' 选项'+j)
      }
      assert.equal(count,1,'每题应该恰有一个正确选项')
    }
    await select(tabs.first())
  }


  // 标注随视角动态显隐。先点当前尺寸下的可见按钮，遮挡的标注在宽屏俯视图复查。
  async function inspectPins(){
    await click('复位')
    const visible=visits.filter((_,i)=>!underGround(i))
    const expected=new Set(visible.flatMap(o=>[o.name,o.old]))
    async function visitVisible(view,route){
      await select(views.nth(view))
      for(let i=0;i<=stops.length;i++){
        await pause(480)
        const names=await labels.evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label')||el.innerText.trim()))
        const index=names.findIndex(t=>!report.pins.includes(t))
        if(index<0)break
        const t=names[index]
        const stage=visits.findIndex(o=>o.name===t||o.old===t)
        assert(stage>=0&&Math.floor(stage/8)===route,'标注与巡游组不一致 '+t)
        // 回到全景时，上一帧的标注顺序仍会因遮挡变化。按名称等待目标稳定。
        await click($('.ws-mark').getByRole('button',{name:t,exact:true}))
        await pressed(views.nth(2))
        await pressed(spots.nth(stage%8))
        assert.equal((await $('.ws-story h2').innerText()).trim(),visits[stage].title,'标注定位错误 '+t)
        report.pins.push(t)
        await select(views.nth(view))
      }
    }
    await visitVisible(0,0)
    await page.setViewportSize({width:2160,height:900})
    for(const i of [1,0]){
      await select(plans.nth(i))
      await visitVisible(1,0)
      await visitVisible(0,0)
    }
    await select(routes.last())
    await visitVisible(1,1)
    await visitVisible(0,1)
    await select(tabs.nth(1))
    for(const item of await extra.all())await select(item)
    await select(tabs.first())
    await select(routes.last())
    await visitVisible(1,1)
    await visitVisible(0,1)
    await page.setViewportSize({width,height})
    assert.deepEqual([...report.pins].sort(),[...expected].sort(),'未实际点齐两组地面标注')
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
    await page.waitForFunction(()=>document.querySelector('.lesson-brand-logo')?.naturalWidth>0,null,{timeout:12000})
    await pause(920);await checkText('打开');await shot('initial')
    if(round===4)await checkBreakpoints()
    await panelControl()
    await click('教材与说明');await checkText('说明');await click('关闭说明')
    await playback()
    await inspectTour()
    await inspectPlans()
    await inspectAdditions()
    await inspectEnvironment()
    await inspectLimits()
    await inspectCombinations()
    await inspectIntervals()
    await inspectClassroom()
    await inspectPlanning()
    await quiz()
    await inspectPins()
    await click('复位')
    await panelGestures()
    await readProbe()
    assert((await $('.lesson-brand-logo').evaluate(el=>el.naturalWidth))>0)
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.overflow,[])
    assert.deepEqual(report.uncovered,[])
    assert.equal(report.probe.blank,0);assert.equal(report.probe.lost,0)
    assert(report.probe.inputs>30&&report.probe.draws>100&&report.probe.renders>10)
    assert(report.science.length>100&&report.probe.rainInputs>4)
    assert.equal(report.spots.length,32)
    assert.equal(report.quiz.length,18)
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
    await page.close()
  }
}

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--enable-unsafe-swiftshader','--no-first-run']})
try{
  for(const round of choice==='all'?[1,2,3,4,5]:[Number(choice)])await check(browser,round)
}finally{
  await browser.close()
}
