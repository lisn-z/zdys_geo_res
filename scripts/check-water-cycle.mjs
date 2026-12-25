// node scripts/check-water-cycle.mjs [1..5|all] （默认依次五轮）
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

const lesson='water-recycle'
const choice=process.argv[2]||'all'
assert(/^(all|[1-5])$/.test(choice),'用法见文件头')
const out=process.env.COURSE_REPORT||join(tmpdir(),'zdys-water-review')
mkdirSync(out,{recursive:true})
const url=(process.env.COURSE_URL||'http://localhost:5173').replace(/\/$/,'')+'/'+lesson+'/'

const model=buildSync({
  alias:{'@':fileURLToPath(new URL('../src',import.meta.url))},
  stdin:{
    resolveDir:fileURLToPath(new URL('../src/views/water-recycle/',import.meta.url)),
    contents:`export * from './model'
      export {watershed} from './scene'
      export {faceZ} from './section'
      export {groundY,riverZ,shoreX,waterY} from './terrain'
      export {Vector3,PerspectiveCamera,Raycaster} from 'three'`,
  },
  format:'esm',bundle:true,write:false,platform:'node',
})
const {routes,modes,available,layers,phases,partition,questions,stationIndex,stationProgress,watershed,
  faceZ,groundY,riverZ,shoreX,waterY,Vector3,PerspectiveCamera,Raycaster}=
  await import('data:text/javascript;base64,'+Buffer.from(model.outputFiles[0].contents).toString('base64'))

// 独立于页面读数，逐格检查每个模式各层的权重、禁用图层与站点边界。
function verifyPaths(){
  const enabled=Object.fromEntries(Object.keys(layers).map(k=>[k,true]))
  const summary={}
  for(const [mode,stops] of Object.entries(routes)){
    const active=available(mode)
    const boundaries=[]
    let last=0
    for(let tick=0;tick<=1000;tick++){
      const i=stationIndex(mode,tick/1000)
      assert(Math.abs(i-tick*(stops.length-1)/1000)<=.500001)
      if(i!==last){boundaries.push(tick);assert.equal(i,last+1);last=i}
      const weights=phases(mode,tick/1000,enabled)
      for(const [k,value] of Object.entries(weights)){
        assert(value>=0&&value<=1)
        if(!active.includes(k))assert.equal(value,0)
      }
      assert(Object.values(weights).some(v=>v>=.49))
    }
    assert.equal(boundaries.length,stops.length-1)
    for(const [i,s] of stops.entries()){
      const p=stationProgress(mode,i)
      const weights=phases(mode,p,enabled)
      for(const k of s.active.length?s.active:active){
        assert.equal(weights[k],1)
        assert.equal(phases(mode,p,{...enabled,[k]:false})[k],0)
      }
    }
    summary[mode]={ticks:1001,boundaries}
  }
  return summary
}
const paths=verifyPaths()

// 用页面挂载的同一套地表、天气、剖面和相机。只按图层权重检查名称会漏掉箭头倒流、雨滴落错区域等问题。
function verifyFrames(){
  let frame
  const scene=watershed(()=>frame)
  const enabled=Object.fromEntries(Object.keys(layers).map(k=>[k,true]))
  const rows=[],rainCases=[],overview={},targets={},seen=new Set()
  const count={samples:0,dropSites:0,downhill:0,arrows:0,disabled:0}
  function draw(mode,progress,{rain=1,urban=false,view=0,time=3,flags=enabled}={}){
    frame={mode,progress,time,urban,rain,heat:1,phase:phases(mode,progress,flags)}
    const s={view,stage:stationIndex(mode,progress),progress,built:urban}
    scene.frame(s,time)
    const meshes=new Map()
    scene.root.traverseVisible(o=>{
      if(o.isMesh&&o.name&&(!o.isInstancedMesh||o.count>0))meshes.set(o.name,o)
    })
    count.samples++
    return {s,meshes}
  }
  function checkDrops(o,mode){
    const {drop,position,uv,roofHit}=o.geometry.attributes
    const hits={rural:0,street:0}
    for(let i=0;i<drop.count;i+=4){
      if(uv.getY(i)>1)continue // 涟漪与雨丝复用落点
      const x=position.getX(i),z=position.getZ(i),end=position.getY(i)-drop.getX(i)
      assert.equal(x>=shoreX(z),mode==='ocean',mode+' 降水落点错误')
      assert(drop.getX(i)>0&&end>=groundY(x,z)-.01,mode+' 降水落入地底')
      if(mode==='ocean'){
        assert(Math.abs(end)<.01,'海上降水未到海面')
        assert(x-shoreX(z)>50,'海上内循环雨幕太靠岸')
      }
      if(mode==='urbanCompare'){
        for(const key of ['rural','street']){
          const hit=key==='rural'?roofHit.getX(i):roofHit.getY(i)
          if(hit<=0)continue
          const u=x+.058*hit,w=z-.011*hit
          const roof=scene.root.userData.roofs[key].find(r=>Math.abs(u-r.x)<r.w/2+.001&&Math.abs(w-r.z)<r.d/2+.001)
          assert(roof&&Math.abs(end+hit-roof.y+Math.abs(w-roof.z)*roof.pitch)<.01,'雨滴未落在对应屋顶')
          hits[key]++
        }
      }
      count.dropSites++
    }
    if(mode==='urbanCompare'){
      assert(hits.rural>0&&hits.street>hits.rural)
      targets.roofs=hits
    }
  }
  // 用实际动画顶点测量，防止仅改镜头，或把蒸发点推到错误的水体。
  function checkSpan(mode,meshes){
    const source={seaLand:'海面蒸发',land:'水面蒸发',ocean:'远海蒸发'}[mode]
    const {position:p,uv}=meshes.get(source).geometry.attributes
    const cloud=meshes.get('积云').position
    const sources=[]
    for(let i=0;i<p.count;i+=2){
      if(uv.getX(i))continue
      const x=p.getX(i),z=p.getZ(i)
      sources.push(x)
      if(mode==='land'){
        assert(x<shoreX(z)&&Math.abs(z-riverZ(x))<.01&&Math.abs(p.getY(i)-waterY(x))<.1,'水面蒸发偏离内陆河面')
      }else assert(x-shoreX(z)>(mode==='ocean'?110:40),'海面蒸发太靠岸')
    }
    const span=sources.reduce((sum,x)=>sum+x,0)/sources.length-cloud.x
    assert(span>{seaLand:115,land:44,ocean:60}[mode],mode+' 蒸发与降水间距不足')
    const air=[...meshes.values()].find(o=>o.name.includes('水汽输送')).geometry.attributes
    const pos=air.position
    let ends=0
    for(let i=0;i<pos.count;i+=2){
      if(air.uv.getX(i))assert(pos.getX(i)<pos.getX(i-2),mode+' 输送轨迹折返')
      if(i+2===pos.count||!air.uv.getX(i+2)){
        assert(new Vector3().fromBufferAttribute(pos,i).distanceTo(cloud)<4,'输送轨迹未到达云层')
        ends++
      }
    }
    assert.equal(ends,3)
    return span
  }
  function checkFocus(s,step){
    const label={蒸发:'海面蒸发',蒸散:'水面蒸发',输送:'水汽输送',成云:'凝结成云',降水:'降水',回海:'河流入海'}[step]
    if(!label)return
    const close={...s,view:2}
    const {eye,target}=scene.pose(close)
    const camera=new PerspectiveCamera(42,16/9,.09,1600)
    camera.position.fromArray(eye);camera.lookAt(...target);camera.updateMatrixWorld()
    const pin=scene.pins(close).find(p=>p.name===label)
    assert(pin,step+' 缺少过程标注 '+label)
    const point=new Vector3(...pin.at).project(camera)
    assert(Math.abs(point.x)<.4&&Math.abs(point.y)<.55&&Math.abs(point.z)<1,frame.mode+' 近看镜头偏离 '+label)
  }
  function checkRunoff(o){
    const {position:p,uv}=o.geometry.attributes
    // 每条光带首个顶点的累计里程为零。不同光带之间不连线。
    for(let i=2;i<p.count;i+=2){
      if(!uv.getX(i))continue
      assert(p.getY(i)<=p.getY(i-2)+.001,o.name+' 径流沿途爬升')
      if(o.name==='地表径流入海'){
        const x=p.getX(i)
        assert(x>p.getX(i-2)&&Math.abs(riverZ(x)-p.getZ(i))<.01,'河道光迹偏离主槽或流向错误')
      }
      count.downhill++
    }
    if(o.name==='地表径流入海'){
      const k=p.count-1
      assert(p.getX(0)<0&&p.getX(k)>shoreX(p.getZ(k)),'地表径流未到海洋')
    }
  }
  function checkSection(){
    let far=-Infinity,crossings=0
    const coast=shoreX(faceZ),prev=[]
    for(let i=0;i<64;i++){
      const {meshes}=draw('seaLand',1,{view:3,time:i*.125})
      for(const name of ['下渗','地下径流','地下水入海']){
        const arrows=meshes.get(name)
        assert(arrows?.isInstancedMesh&&arrows.count>0,name+' 剖面箭头缺失')
        const a=arrows.instanceMatrix.array
        for(let j=0;j<arrows.count;j++){
          const m=16*j,x=a[m+12],y=a[m+13],dx=a[m],dy=a[m+1]
          if(Math.hypot(dx,dy)<.02)continue
          if(name==='下渗')assert(dy<0,'下渗方向错误')
          else assert(dx>0,name+' 方向错误')
          if(name==='地下水入海'){
            assert(dy>=0,'排泄箭头误指向海床深处')
            const inSea=x>coast&&y>groundY(x,faceZ)&&y<=0
            if(inSea){
              far=Math.max(far,x-coast)
              if(prev[j]&&!prev[j].inSea&&prev[j].x<x)crossings++
            }
            prev[j]={x,inSea}
          }
          count.arrows++
        }
      }
    }
    assert(far>2&&crossings>0,'地下水排泄箭头未随时间穿过海床进入海水')
    // 验证从默认剖面相机到河口的视线。单看节点 visible 无法判断山体遮挡。
    const {s,meshes}=draw('seaLand',1,{view:3})
    const eye=new Vector3(...scene.pose(s).eye),ray=new Raycaster()
    const land=meshes.get('分水岭、雪峰和滨海台地')
    const sight=[]
    for(let x=-30;x<=26;x+=4){
      const point=new Vector3(x,waterY(x)+.17,riverZ(x))
      ray.set(eye,point.clone().sub(eye).normalize())
      ray.far=point.distanceTo(eye)-.01
      assert(!ray.intersectObject(land).some(hit=>hit.point.z<faceZ),'剖面河道被地形挡住 x='+x)
      sight.push(x)
    }
    targets.outlet={coast,reach:far,crossings,sight}
  }
  checkSection()
  const symbols={
    evaporation:/蒸发/,transpiration:/蒸腾/,transport:/输送/,condensation:/积云/,precipitation:/雨幕/,
    runoff:/汇流|浅流|地表径流|河水流至|镇旁河流/,infiltration:/下渗/,groundwater:/地下径流/,
  }
  for(const [mode,stops] of Object.entries(routes)){
    for(const [index,stop] of stops.entries()){
      const progress=stationProgress(mode,index)
      const {s,meshes}=draw(mode,progress)
      checkFocus(s,stop.name)
      const names=[...meshes.keys()]
      const section=mode==='ocean'?new Map():draw(mode,progress,{view:3}).meshes
      for(const [key,pattern] of Object.entries(symbols)){
        const objects=key==='infiltration'||key==='groundwater'?[...section.keys()]:names
        assert.equal(objects.some(n=>pattern.test(n)),frame.phase[key]>0,mode+' '+stop.name+' '+key)
        if(key==='infiltration')assert.equal(meshes.has('地表下渗示意'),frame.phase[key]>0)
      }
      if(mode==='ocean')assert(!names.some(n=>/河水|径流|下渗|蒸腾/.test(n)))
      assert.equal(section.has('地表径流入海'),mode==='seaLand'&&frame.phase.runoff>0)
      assert.equal(section.has('地下水入海'),mode==='seaLand'&&frame.phase.groundwater>0)
      rows.push({mode,station:stop.name,objects:names.filter(n=>Object.values(symbols).some(re=>re.test(n)))})
    }
    const {s,meshes}=draw(mode,1)
    const {eye,target}=scene.pose(s),camera=new PerspectiveCamera(42,16/9,.09,1600)
    camera.position.fromArray(eye);camera.lookAt(...target);camera.updateMatrixWorld()
    const distance=camera.position.distanceTo(new Vector3(...target))
    const pins=scene.pins(s).map(({name,at})=>{
      const p=new Vector3(...at).project(camera)
      assert(Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1,mode+' 全景超出取景范围 '+name)
      return name
    })
    const near=scene.pose({...s,view:2})
    assert(distance>new Vector3(...near.eye).distanceTo(new Vector3(...near.target)),mode+' 全景比近景更近')
    overview[mode]={distance,pins}
    if(mode!=='urbanCompare')overview[mode].span=checkSpan(mode,meshes)
    // 以旧版默认相机到轨道中心的距离为基准，确认四种模式都向外留出空间。
    assert(distance>{seaLand:151.18,land:124.57,ocean:100.35,urbanCompare:80.96}[mode],mode+' 全景没有拉远')
    checkDrops(meshes.get('云下雨幕'),mode)
    for(const [name,mesh] of meshes){
      if(!/蒸发|蒸腾|水汽输送/.test(name))continue
      const {r,g,b}=mesh.material.uniforms.tint.value
      assert(/输送/.test(name)?b>r&&r>g:r>g&&g>b,name+' 颜色与图例不符')
    }
    for(const key of [...available(mode),'all']){
      const flags=Object.fromEntries(Object.keys(layers).map(k=>[k,k!==key&&key!=='all']))
      const {meshes:surface}=draw(mode,1,{flags})
      const below=mode==='ocean'?new Map():draw(mode,1,{flags,view:3}).meshes
      for(const disabled of key==='all'?available(mode):[key]){
        const re=symbols[disabled]
        assert(![...surface.keys(),...below.keys()].some(n=>re.test(n)),mode+' 未关掉 '+disabled)
        if(disabled==='groundwater')assert(!below.has('地下水入海'))
        count.disabled++
      }
    }
  }
  for(const rain of [.6,1,1.4]){
    for(const urban of [false,true]){
      const mode='urbanCompare'
      const {meshes}=draw(mode,1,{rain,urban})
      for(const n of ['农田与田间小路','农宅与院落','田间浅流'])assert.equal(meshes.has(n),!urban,n+' 应只在乡村显示')
      for(const n of ['街道、庭院与住宅','街道汇流'])assert.equal(meshes.has(n),urban,n+' 应只在城镇显示')
      const flow=meshes.get(urban?'街道汇流':'田间浅流').material.uniforms
      const budget=partition(urban,rain)
      const state={rain,urban,budget,flow:flow.widthScale.value,
        seep:meshes.get('地表下渗示意').material.uniforms.widthScale.value,
        transpiration:meshes.get('植物蒸腾').material.uniforms.opacity.value,
        evaporation:meshes.get('地表蒸发').material.uniforms.opacity.value,
        river:meshes.get('水面蒸发').material.uniforms.opacity.value,
        rainfall:meshes.get('云下雨幕').material.uniforms.amount.value}
      assert.equal(state.rainfall,rain)
      assert.equal(meshes.get('云下雨幕').material.uniforms.urban.value,urban)
      const before=flow.travel.value
      draw(mode,1,{rain,urban,time:3.1})
      state.travel=flow.travel.value-before
      assert(state.travel>0,'地表汇水未推进')
      const cut=draw(mode,1,{rain,urban,view:3}).meshes
      state.infiltration=cut.get('下渗').count
      assert.equal(cut.has('街区下渗绿带'),urban)
      if(urban){
        const a=cut.get('下渗').instanceMatrix.array
        for(let i=0;i<state.infiltration;i++){
          const ray=new Raycaster(new Vector3(a[16*i+12],14,faceZ),new Vector3(0,-1,0))
          assert(ray.intersectObject(cut.get('街区下渗绿带')).length,'下渗箭头偏离绿带')
          assert(!ray.intersectObject(cut.get('街道、庭院与住宅')).length,'下渗箭头穿过硬化路面')
        }
        const rural=rainCases[rainCases.length-1]
        assert(state.infiltration<rural.infiltration&&state.seep<rural.seep)
        assert(state.transpiration<rural.transpiration&&state.evaporation<rural.evaporation)
        assert.equal(state.river,rural.river)
        assert(state.flow>rural.flow&&state.travel>rural.travel)
      }
      const lighter=rainCases[rainCases.length-2]
      if(lighter){
        // 读数是每场雨的比例，等历时的下渗量须折算总雨量。
        assert(state.flow>lighter.flow&&budget.runoff>lighter.budget.runoff)
        assert(rain*budget.infiltration+.001>=lighter.rain*lighter.budget.infiltration)
        assert(state.infiltration>=lighter.infiltration&&state.seep>=lighter.seep)
      }
      rainCases.push(state)
    }
  }
  for(const [mode,urban] of [['seaLand',false],['land',false],['urbanCompare',false],['urbanCompare',true]]){
    const {meshes}=draw(mode,1,{urban})
    for(const [name,mesh] of meshes){
      if(!mesh.geometry.attributes.flowDir||!/汇流|浅流|径流|河流|河水/.test(name)||seen.has(mesh))continue
      checkRunoff(mesh)
      seen.add(mesh)
    }
  }
  scene.dispose?.()
  return {rows,rainCases,overview,count,targets}
}
const sceneFrames=verifyFrames()

async function check(browser,round){
  const [width,height]=[[1440,850],[1170,760],[1024,768],[390,844],[1640,960]][round-1]
  const name=join(out,lesson+'-round-'+round)
  const page=await browser.newPage({viewport:{width,height}})
  page.setDefaultTimeout(4800)
  const report={lesson,round,width,height,url,started:new Date().toISOString(),errors:[],warnings:[],overflow:[],science:[],quiz:[],paths,sceneFrames,stages:[],layers:[],shots:[],gestures:[],textChecks:0}
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,240));if(m.type()==='warning'&&/WebGL|shader/i.test(m.text())&&report.warnings.length<12)report.warnings.push(m.text().slice(0,180))})
  const $=s=>page.locator(s), by=t=>page.getByRole('button',{name:t,exact:true})
  const button=t=>typeof t==='string'?by(t):t
  const click=t=>button(t).click()
  const pressed=async(t,on=true)=>assert.equal(await button(t).getAttribute('aria-pressed'),String(on),String(t))
  const select=async t=>{await click(t);await pressed(t)}
  const pause=n=>page.waitForTimeout(n)
  const shot=async id=>{const path=name+'-'+id+'.jpg';await page.screenshot({path,quality:87});report.shots.push(path)}
  const tabs=$('.ws-tabs button'),views=$('.ws-views button'),stations=$('.wc-steps button'),steps=$('.ws-time button'),flags=$('.ws-flags button')
  const body=$('.ws-body'),panel=$('.ws-guide'),range=$('.ws-time input'),play=$('.ws-play')

  const marks=$('.ws-world canvas')
  const modeButtons=$('.wc-modes button'), layerButtons=$('.wc-layers button')
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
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
      const area=el.closest('.ws-mark,.ws-views,.ws-time,.ws-deck,.ws-story,.ws-help,.ws-tabs,.ws-tools,.wc-modes,.wc-rain,.wc-steps,.wc-layers,.wc-land,.wc-questions,.ws-answers,.ws-feedback,.ws-flags,.ws-guide')
      return (area?.className.match(/w[sc]-[\w-]+/)?.[0]||'?')+' '+(el.getAttribute('aria-label')||el.innerText).trim().replace(/\s+/g,' ')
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
      for(const a of root.querySelectorAll('button,h1,h2,h3,p,.wc-steps,.wc-layers,.wc-questions,.wc-budget,.ws-answers,.ws-key,.ws-caption,.ws-meter div,.ws-meter,.ws-compare,.ws-over,.ws-actions,.ws-row,.ws-time>div,.ws-time,.ws-deck,.ws-views,.ws-story,.ws-guide,.feature-card-content,.feature-card-title-label,.ws-help')){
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
  async function snapshot(urban=false){
    const png=PNG.sync.read(await page.screenshot({clip:{
      x:Math.floor(width*.35),y:Math.floor(height*(urban&&width>640?.56:.35)),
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
    const speed=by('切换速度')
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
      const b=await range.boundingBox(),f=(await progress())/1000
      await drag(b.x+7.5+(b.width-15)*f,b.y+b.height*.5,(t-f)*(b.width-15),0,12)
      const actual=(await progress())/1000
      assert(Math.abs(actual-t)<.06,'进度条拖动失效 '+t+'→'+actual)
    }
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
    assert.equal(await progress(),1000)
  }

  async function inspect(mode,tick){
    const i=stationIndex(mode,tick/1000),expected=routes[mode][i]
    const state=await page.evaluate(()=>({
      time:document.querySelector('.ws-time strong').innerText,
      heading:document.querySelector('.ws-story h2').innerText,
      section:document.querySelectorAll('.ws-views button')[3]?.getAttribute('aria-pressed')==='true',
      current:[...document.querySelectorAll('.ws-time button')].findIndex(b=>b.getAttribute('aria-pressed')==='true'),
      labels:[...document.querySelectorAll('.ws-mark')].filter(el=>el.getClientRects().length).map(el=>el.innerText.trim()),
      renders:window.waterQA.renders,
    }))
    assert.equal(await progress(),tick)
    assert.equal(state.current,i)
    const shown=phases(mode,tick/1000,Object.fromEntries(Object.keys(layers).map(k=>[k,true])))
    const sectionActive=state.section&&(shown.infiltration>.2||shown.groundwater>.2)
    const sectionTitle={seaLand:'地表和地下的水怎样入海？',land:'雨水渗入地下后去了哪里？',urbanCompare:'同样的雨，哪里下渗更多？'}
    assert.equal(state.heading,sectionActive?sectionTitle[mode]:expected.title)
    assert(state.time.includes(expected.name))
    report.stages.push({mode,tick,...state})
  }
  async function boundaries(mode){
    const edges=paths[mode].boundaries.flatMap(tick=>[tick-1,tick])
    // 暂停时同一刻度不会触发重绘。先到终点再回拖，保证最后一个分界点也从两侧进入。
    for(const tick of [...edges,1000,...edges.reverse()]){
      const before=await seek(tick)
      await page.waitForFunction(n=>window.waterQA.renders>n,before)
      await inspect(mode,tick)
    }
  }

  async function inspectLayers(mode){
    await select(tabs.nth(1))
    const expected=available(mode).map(k=>layers[k])
    const count=await layerButtons.count()
    for(const [css,purple] of [['.wc-wind',true],['.wc-vapor',false]]){
      const colors=await $('.wc-layers '+css+',.wc-legend '+css).evaluateAll(items=>items.map(i=>getComputedStyle(i).backgroundColor))
      assert(colors.length>=(mode==='urbanCompare'?1:2),'缺少过程图例 '+css)
      for(const color of colors){
        const [r,g,b]=color.match(/\d+/g).map(Number)
        assert(purple?b>r&&r>g:r>g&&g>b,mode+' '+css+' 配色异常 '+color)
      }
    }
    const labels=[]
    for(let i=0;i<count;i++){
      const el=layerButtons.nth(i)
      if(!await el.isEnabled())continue
      const label=await el.innerText()
      labels.push(expected.find(k=>label.includes(k)))
      const tick=await progress()
      await click(el);await pressed(el,false)
      assert.equal(await progress(),tick)
      await select(el)
      assert.equal(await progress(),tick)
    }
    assert.deepEqual(labels.sort(),expected.sort())
    const tick=await progress()
    for(const off of [true,false]){
      for(let i=0;i<count;i++){
        const item=layerButtons.nth(i)
        await click(item);await pressed(item,!off)
      }
      await settle()
      if(off){
        assert((await $('.ws-story').innerText()).includes('隐藏'),'关闭全部图层后无提示')
        await checkText('全关 '+mode)
      }
      assert.equal(await progress(),tick)
    }
    report.layers.push({mode,labels})
    await checkText('图层 '+mode)
    await select(tabs.first())
  }

  async function inspectModes(){
    assert.equal(await modeButtons.count(),4)
    for(const [index,mode] of Object.keys(modes).entries()){
      await select(modeButtons.nth(index))
      const stops=routes[mode]
      await inspect(mode,mode==='urbanCompare'?500:1000)
      await pressed(views.nth(mode==='urbanCompare'?2:0))
      assert.equal(await stations.count(),stops.length)
      assert.equal(await steps.count(),stops.length)
      assert.equal(await views.count(),mode==='ocean'?3:4)
      for(const [i,station] of stops.entries()){
        const tick=Math.round(1000*stationProgress(mode,i))
        await select(stations.nth(i));await pressed(steps.nth(i))
        await settle()
        await inspect(mode,tick)
        await checkText(mode+' '+station.name)
        if(round===1||i===stops.length-1){
          await pause(750)
          await shot(mode+'-'+i)
        }
      }
      await click(play);await pause(200);assert(await progress()<200)
      await click(play)
      for(let i=stops.length-1;i>=0;i--){
        await select(steps.nth(i));await pressed(stations.nth(i))
        await inspect(mode,Math.round(1000*stationProgress(mode,i)))
      }
      for(let i=0;i<await views.count();i++){
        await select(views.nth(i))
        if(i===3){
          await pause(840)
          await shot(mode+'-section')
          if(mode==='seaLand'){
            await seek(1000);await select(views.nth(3));await settle()
            await checkText('全程剖面')
            await shot('outlets')
            const outlets=()=>$('.ws-mark').allInnerTexts()
            report.outlets=await outlets()
            for(const outlet of ['河流入海','地下水入海']){
              assert(report.outlets.includes(outlet),'默认剖面看不到 '+outlet)
            }
            await select(tabs.nth(1))
            for(const k of ['runoff','groundwater']){
              const button=layerButtons.filter({hasText:layers[k]})
              await click(button);await pressed(button,false)
              await settle();await shot('without-'+k)
              const absent=k==='runoff'?'河流入海':'地下水入海'
              assert(!(await outlets()).includes(absent),'关闭图层仍显示 '+absent)
              await select(button)
            }
            assert.equal(await progress(),1000)
            await select(tabs.first())
          }
        }
      }
      if(mode!=='ocean'){
        const ground=stops.findIndex(s=>s.name==='入地')
        // 手动在全程开剖面后直接回拖。高空过程若仍留在剖面，画面会失去相应的水汽动画。
        await seek(1000);await select(views.nth(3))
        await seek(0);await pressed(views.first())
        await inspect(mode,0)
        await select(stations.nth(ground));await pressed(views.nth(3))
        await seek(0);await pressed(views.first())
        await inspect(mode,0)
        await select(flags.last())
        await pressed(views.nth(2))
        await seek(Math.round(1000*stationProgress(mode,ground)))
        await pressed(views.nth(3))
        await seek(1000);await pressed(views.first())
        await click(flags.last());await pressed(flags.last(),false)
      }
      await select(views.first())
      await boundaries(mode)
      await seek(1000);await settle()
      await inspectLayers(mode)
      if(mode==='urbanCompare')await urban()
    }
  }
  async function urban(){
    const land=$('.wc-land button'),rain=$('.wc-rain button')
    assert.equal(await land.count(),2)
    assert.equal(await rain.count(),3)
    await seek(500)
    await select(views.nth(2))
    await pause(930)
    const sample=[]
    let village
    for(let j=0;j<3;j++){
      await select(rain.nth(j))
      for(let i=0;i<2;i++){
        await select(land.nth(i))
        await settle()
        assert.equal(await progress(),500)
        const values=(await $('.wc-budget span').allInnerTexts()).map(t=>Number(t.match(/\d+/)[0]))
        const expected=partition(Boolean(i),[.6,1,1.4][j])
        assert.deepEqual(values,[expected.runoff,expected.infiltration,expected.held])
        assert.equal(values.length,3)
        assert.equal(values.reduce((a,b)=>a+b,0),100)
        assert(values.every(v=>v>=0&&v<=100))
        if(i===1)assert(values[0]>sample[sample.length-1][0]&&values[1]<sample[sample.length-1][1])
        sample.push(values)
        report.science.push({rain:j,urban:Boolean(i),values})
        await checkText('雨量'+j+' 城镇'+i)
        if(j===1){
          await shot('urban-'+i)
          const now=await snapshot(true)
          if(!i)village=now
          else {
            report.landChange=delta(village,now)
            assert(report.landChange.mean>1,'城镇化前后场景无变化')
          }
        }
      }
    }
    for(let i=0;i<2;i++)assert(sample[i][0]<sample[2+i][0]&&sample[2+i][0]<sample[4+i][0])
    await select(views.nth(3));await settle()
    for(let i=0;i<2;i++){
      await select(land.nth(i))
      await settle();await shot('section-urban-'+i)
      assert.deepEqual((await $('.wc-budget span').allInnerTexts()).map(t=>Number(t.match(/\d+/)[0])),sample[4+i])
      assert.equal(await progress(),500)
    }
    await select(views.nth(2))
  }

  async function quiz(){
    await select(tabs.nth(2))
    const items=$('.wc-questions button'),answers=$('.ws-answers button')
    assert.equal(await items.count(),3)
    for(const [i,q] of questions.entries()){
      await select(items.nth(i))
      assert.equal(await answers.count(),3)
      for(let j=0;j<3;j++){
        await select(answers.nth(j))
        const text=await body.innerText()
        assert.equal(text.includes('答对了'),j===q.key)
        report.quiz.push({q:i,choice:j,correct:j===q.key})
        await checkText('探究'+i+' 选项'+j)
      }
    }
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
    await panelControl()
    await click('教材与说明');await checkText('说明');await click('关闭说明')
    for(const f of [flags.first(),flags.last()]){
      const initial=await f.getAttribute('aria-pressed')==='true'
      await click(f);await pressed(f,!initial)
      await click(f);await pressed(f,initial)
    }
    await playback()
    await inspectModes()
    await quiz()
    await select(tabs.first())
    await pressed(modeButtons.last());await pressed($('.wc-land button').last());await pressed($('.wc-rain button').last())
    await inspect('urbanCompare',500)
    await click('复位')
    await panelGestures()
    await readProbe()
    assert((await $('.lesson-brand-logo').evaluate(el=>el.naturalWidth))>0)
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.overflow,[])
    assert.deepEqual(report.uncovered,[])
    assert.equal(report.probe.blank,0);assert.equal(report.probe.lost,0)
    assert(report.probe.inputs>30&&report.probe.draws>100&&report.probe.renders>10)
    assert.equal(report.science.length,6);assert.equal(report.quiz.length,9)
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
