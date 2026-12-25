<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import '@/components/common/landform-lab/lesson-logo.css'
import { clamp, smooth } from '@/components/common/landform-lab/math'
import { createFlight, toDial, toHeight } from './flight'
import { relayAltitude } from './orbit'
import { layers, layerAt, missions, reading, regions, type Region } from './science'
import './explorer.css'

const viewport=ref<HTMLDivElement>(), tips=ref<HTMLDialogElement>()
const km=ref(2.2), target=ref<number>(), cruise=ref(false), speed=ref(1)
const inversion=ref(false), phenomena=ref(true), mixing=ref(false)
const region=ref<Region>(), radioNight=ref(false)
const special=computed(()=>region.value&&regions[region.value])
const nearGround=computed(()=>mixing.value&&km.value<=2)
const panel=ref<'explore'|'mission'|'record'|'guess'>('explore')
const folded=ref(false),adjusted=ref(false)
let moved=false
function onPanelPress(e:PointerEvent){
  // 初始高度给读数留白，主动拖动缩放把手后允许用户用满窗口。
  if(!(e.target instanceof Element))return
  if(e.target.closest('.feature-resize-handle, .feature-height-grip'))adjusted.value=true
  if(e.target.closest('.feature-card-head')&&!e.target.closest('button'))moved=true
}
const explorer=ref<InstanceType<typeof FloatingFeatureCard>>()
function panelOrigin(){
  if(typeof window==='undefined')return {left:24,top:104}
  const {innerWidth:w,innerHeight:h}=window
  const top=w<=540?62:w<770||h<=550?80:h<=825?98:112
  return {left:Math.max(10,w*.021),top}
}
const initial=panelOrigin()
const instruments=ref<HTMLElement>()
const instrumentInset=ref(10)
function alignPanel(){
  // 手机上下叠放时，给底部仪表和升降按钮保留操作区域。
  const box=instruments.value?.getBoundingClientRect()
  instrumentInset.value=box && (innerWidth<=640 || (innerWidth<=940 && innerHeight<=540))
    ? Math.ceil(innerHeight-box.top)+5 : 10
  // 公共浮卡先恢复相对坐标。未手动摆放的面板再按当前页眉高度对齐。
  if(!moved&&!adjusted.value)nextTick(()=>explorer.value?.moveTo(panelOrigin()))
}
const sheet=ref<HTMLElement>()
watch(panel,()=>nextTick(()=>sheet.value?.scrollTo(0,0)))
const mystery=ref(0),guess=ref<number>(),upper=ref(false),seenUpper=ref(false)
const blind=computed(()=>panel.value==='guess'&&guess.value!==mystery.value)
const unknown=computed(()=>missions[mystery.value]!)
function challenge(){
  halt()
  region.value=undefined
  mystery.value=(active.value+1+Math.floor(Math.random()*4))%5
  guess.value=undefined
  upper.value=seenUpper.value=inversion.value=mixing.value=false
  phenomena.value=true
  panel.value='guess'
  km.value=unknown.value.points[0]
  flight?.center()
}
function swapSample(){
  if(moving.value)return
  upper.value=!upper.value
  fly(unknown.value.points[upper.value?1:0])
}
function identify(i:number){
  if(!seenUpper.value||moving.value)return
  guess.value=i
}
const failed=ref(false)
let flight:ReturnType<typeof createFlight>|undefined
const active=computed(()=>layerAt(km.value))
// 高度包络由天空统一处理，常规飞行进入热层时极光已经可见。
const polar=computed(()=>phenomena.value && (!region.value || (region.value==='ion'&&radioNight.value)))
const current=computed(()=>layers[active.value]!)
const dial=computed(()=>toDial(km.value))
const data=computed(()=>reading(km.value,inversion.value))
const moving=computed(()=>target.value!==undefined||cruise.value)
const taskId=ref(0),task=computed(()=>missions[taskId.value]!)
const completed=ref<number[]>([])
const sample=ref<number[]>([]),answer=ref<number>()
const notes=ref<{km:number,inv:boolean}[]>([])
const chart=ref<'temperature'|'pressure'|'density'>('temperature')
const sensors=[
  {id:'temperature',name:'气温',unit:'℃'},
  {id:'pressure',name:'气压',unit:'hPa'},
  {id:'density',name:'密度',unit:'kg/m³'},
] as const
const encounters=[
  [{at:2.2,title:'对流云'},{at:10.4,title:'民航客机'}],
  [{at:regions.ozone.stop,title:'臭氧层'},{at:31,title:'探空气球'}],
  [{at:76,title:'流星烧蚀'},{at:regions.ion.stop,title:'电离层'}],
  [{at:160,title:'高纬极光'},{at:300,title:'航天飞机'},{at:400,title:'遥感卫星'}],
  [{at:relayAltitude,title:'通信卫星'},{at:3000,title:'回望地球'}],
]
const aboveInversion=computed(()=>nearGround.value&&inversion.value&&km.value>regions.inverse.top+1e-8)
const band=computed(()=>{
  if(aboveInversion.value)return '晴朗微风夜 · 已高于逆温层顶'
  if(nearGround.value&&inversion.value)return '晴朗微风夜 · 近地逆温'
  if(active.value===3&&polar.value)return '高纬夜侧情境 · 温压为参考值'
  if(km.value>=regions.ozone.bottom&&km.value<=regions.ozone.top)return '臭氧集中区 · 吸收紫外线'
  if(km.value>=regions.ion.bottom&&km.value<=regions.ion.top)return '电离层范围内 · 跨越多个温度分层'
  if(km.value>relayAltitude)return phenomena.value?'探测器高度 · 卫星轨道高约 1200 km':'探测器高度 · 远景示意'
  if(km.value>1000)return '逐渐过渡到太空 · 无明确上界'
  return '中纬度 · 示意大气'
})
const nextPoint=computed(()=>task.value.points.find(p=>!sample.value.includes(p)))
const onStation=computed(()=>task.value.points.find(p=>Math.abs(p-km.value)<.051&&!sample.value.includes(p)))
const items=layers.map((l,i)=>({...l,i})).reverse()
const skyLabel=computed(()=>aboveInversion.value&&region.value==='inverse'?'逆温层上方':special.value?.name??current.value.name)
function number(v:number,key:string){
  if(key==='temperature')return v.toFixed(1)
  return v>=10?v.toFixed(1):v>=.01?String(Number(v.toPrecision(3))):v.toExponential(1)
}
function station(k:number){
  const rounded=k.toFixed(k>=100?0:1)
  if((+rounded===regions.inverse.top||+rounded===1000)&&Math.abs(k-Number(rounded))>1e-8)
    return (k>Number(rounded)?'> ':'< ')+rounded
  return layerAt(+rounded)===layerAt(k)?rounded:'< '+rounded
}
function halt(){
  if(cruise.value)km.value=toHeight(Math.floor(dial.value*10000+1e-8)/10000)
  target.value=undefined;cruise.value=false
}
let from=0,duration=0,elapsed=0
function fly(k:number){
  halt()
  // 连续穿过各分界。用对数高度平衡地面和高空的速度，改选目的地时从当前位置起飞。
  from=km.value;elapsed=0
  duration=Math.min(5.6,1.12+Math.abs(toDial(from)-toDial(k))*1.13)
  flight?.center(Math.min(1.3,duration/speed.value))
  target.value=k
  if(k>2&&mixing.value){inversion.value=false;mixing.value=false}
  if(region.value&&k!==regions[region.value].stop)region.value=undefined
  flight?.redraw()
}
function goRegion(key:Region){
  folded.value=false
  panel.value='explore'
  sheet.value?.scrollTo(0,0)
  region.value=key
  phenomena.value=true
  radioNight.value=false
  mixing.value=inversion.value=key==='inverse'
  fly(regions[key].stop)
}
function observe(k:number){
  if(k===regions.ion.stop)return goRegion('ion')
  if(k===regions.ozone.stop)return goRegion('ozone')
  region.value=undefined
  phenomena.value=true
  fly(k)
}
function manual(v:number){
  if(blind.value)return
  halt()
  const layer=active.value
  km.value=toHeight(v)
  // 离开中波对照点即恢复按高度观察，避免白天情境一直压住热层极光。
  if(region.value==='ion'&&Math.abs(km.value-regions.ion.stop)>.1)region.value=undefined
  if(active.value===3&&layer!==3)flight?.center()
  if(region.value && !mixing.value){
    const r=regions[region.value]
    if(km.value<r.bottom||km.value>r.top)region.value=undefined
  }
  if(km.value>2&&mixing.value){
    region.value=undefined
    inversion.value=mixing.value=false
    if(panel.value==='mission'&&taskId.value===5)panel.value='explore'
  }
}
// 轻点刻度平滑抵达，拖动刻度直接跟手。按下时保留原高度，避免先跳到指针位置。
const track=ref<HTMLDivElement>()
let drag:{id:number,y:number,moved:boolean}|undefined
function trackDial(y:number){
  const box=track.value!.getBoundingClientRect()
  return clamp((box.bottom-y)/box.height)*5
}
function grab(e:PointerEvent){
  if(drag||e.button!==0)return
  halt()
  drag={id:e.pointerId,y:e.clientY,moved:false}
  const slider=e.currentTarget as HTMLElement
  slider.setPointerCapture(e.pointerId)
}
function scrub(e:PointerEvent){
  if(!drag||drag.id!==e.pointerId)return
  if(!drag.moved&&Math.abs(e.clientY-drag.y)<4)return
  drag.moved=true
  manual(trackDial(e.clientY))
}
function release(e:PointerEvent){
  if(!drag||drag.id!==e.pointerId)return
  const v=trackDial(e.clientY)
  if(drag.moved)manual(v)
  else {
    if(panel.value==='mission'&&taskId.value===5&&toHeight(v)>2)panel.value='explore'
    phenomena.value=true
    region.value=undefined
    fly(toHeight(v))
  }
  drag=undefined
}
function ungrab(){drag=undefined}
function navigate(i:number){
  if(blind.value){identify(i);return}
  region.value=undefined
  phenomena.value=true
  if(panel.value==='guess')panel.value='explore'
  if(panel.value==='mission'&&i===taskId.value)fly(nextPoint.value??task.value.points[0])
  else if(panel.value==='mission')startTask(i)
  else {inversion.value=false;mixing.value=false;fly(layers[i]!.stop)}
}
function tick(dt:number){
  if(target.value!==undefined){
    elapsed+=dt*speed.value
    const f=smooth(0,duration,elapsed)
    km.value=clamp((from+6)*Math.pow((target.value+6)/(from+6),f)-6,0,3000)
    if(f>=1){
      km.value=target.value
      if(blind.value&&upper.value)seenUpper.value=true
      halt()
    }
  }else if(cruise.value){
    km.value=toHeight(dial.value+dt*.126*speed.value)
    if(km.value>=3000)halt()
  }
}
function play(){
  if(moving.value){halt();return}
  region.value=undefined
  if(panel.value==='mission'&&taskId.value===5)panel.value='explore'
  if(km.value>=2999.99)km.value=.1
  inversion.value=mixing.value=false
  cruise.value=true
  flight?.center()
}
function startTask(i:number){
  panel.value='mission'
  region.value=undefined
  sheet.value?.scrollTo(0,0)
  taskId.value=i
  answer.value=undefined
  sample.value=[]
  inversion.value=mixing.value=i===5
  phenomena.value=true
  fly(task.value.points[0])
}
function detect(){
  if(onStation.value===undefined)return
  halt()
  const k=onStation.value
  km.value=k
  sample.value.push(k)
  record()
}
function record(){
  const k=km.value,inv=nearGround.value&&inversion.value
  notes.value=[{km:k,inv},...notes.value.filter(a=>station(a.km)!==station(k)||a.inv!==inv)].slice(0,12)
}
function grade(i:number){
  answer.value=i
  if(i===task.value.correct&&!completed.value.includes(taskId.value))completed.value.push(taskId.value)
  nextTick(()=>sheet.value?.scrollTo({top:sheet.value.scrollHeight,behavior:'smooth'}))
}
function showRecord(){
  folded.value=panel.value==='record'&&!folded.value
  panel.value='record'
}
function conditions(on:boolean){
  halt()
  region.value=on?'inverse':undefined
  inversion.value=on
  mixing.value=true
  if(km.value>1.5)fly(.1)
}
function reset(){
  halt()
  region.value=undefined
  km.value=2.2;speed.value=1
  panel.value='explore'
  taskId.value=0;sample.value=[];answer.value=undefined
  inversion.value=mixing.value=false;phenomena.value=true
  flight?.center()
}
function keys(e:KeyboardEvent){
  if(tips.value?.open||e.altKey||e.ctrlKey||e.metaKey||e.target instanceof HTMLInputElement)return
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){
    e.preventDefault()
    manual(dial.value+(e.key==='ArrowUp'?1:-1)*(km.value<1?.00833:.025))
  }
}
const scan=computed(()=>{
  const list=Array.from({length:161},(_,i)=>{
    const z=nearGround.value?i/80:toHeight(i/32)
    const raw=reading(z,inversion.value)[chart.value]
    return chart.value==='temperature'?Math.asinh(raw/40):Math.log(raw)
  })
  const lo=Math.min(...list),span=Math.max(...list)-lo
  return list.map((v,i)=>[14+(v-lo)*227/span,142-.81*i])
})
const marker=computed(()=>scan.value[Math.round(clamp(nearGround.value?km.value/2:dial.value/5)*160)]!)
function read(){return {km:km.value,inversion:inversion.value,phenomena:phenomena.value,mixing:mixing.value,moving:moving.value,polar:polar.value}}
watch(read,()=>flight?.redraw())
// 切换任务可能让浮卡变高，只在内容越界时把卡片移回窗口，不干涉用户拖动。
let panelObserver:ResizeObserver|undefined
onMounted(()=>{
  alignPanel()
  window.addEventListener('keydown',keys)
  window.addEventListener('resize',alignPanel)
  panelObserver=new ResizeObserver(()=>{
    const r=explorer.value?.getBounds()
    if(r&&r.y+r.height>window.innerHeight-9)explorer.value?.moveTo({top:window.innerHeight-10-r.height})
  })
  if(sheet.value)panelObserver.observe(sheet.value)
  try{flight=createFlight(viewport.value!,read,tick,d=>manual(dial.value+d))}
  catch(err){console.error(err);failed.value=true}
})
onUnmounted(()=>{
  window.removeEventListener('keydown',keys)
  window.removeEventListener('resize',alignPanel)
  panelObserver?.disconnect()
  flight?.dispose()
})
</script>

<template>
  <main class="air-explorer">
    <div class="ae-scene" ref="viewport" aria-label="第一人称大气探测，拖动环视，滚轮升降"></div>
    <div class="ae-shade"></div>
    <header class="ae-top">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png"/>
      <div><small>大气环境　 /　高空探测</small><h1>大气垂直分层</h1></div>
    </header>
    <div class="ae-tools">
      <button @click="showRecord" :aria-pressed="panel==='record'&&!folded"><Icon name="section" :size="17"/>观测记录{{notes.length?' · '+notes.length:''}}</button>
      <button aria-label="回到起点" title="回到起点" @click="reset"><Icon name="reset"/></button>
      <button aria-label="飞行指南" title="飞行指南" @click="halt();tips?.showModal()"><Icon name="info"/></button>
    </div>
    <div class="ae-reticle" aria-hidden="true" :style="{opacity:1-smooth(relayAltitude,1900,km)}"></div>
    <div class="ae-instruments" ref="instruments">
      <div class="ae-alt"><b>{{blind?'— —':station(km)}}</b> km <span>{{ moving?(target!==undefined&&target<km?'下降中':'上升中'):'悬停' }}</span></div>
      <div class="ae-readouts">
        <div v-for="sensor in sensors" :key="sensor.id"><small>{{sensor.name}} · {{sensor.unit}}</small><strong>{{km>1000?(sensor.id==='temperature'?'趋稳':'极低'):number(data[sensor.id],sensor.id)}}</strong></div>
      </div>
      <small class="ae-band">{{blind?'高度已隐藏 · 根据现象和测量辨层':band}}</small>
    </div>
    <FloatingFeatureCard mobile-slide ref="explorer" class="ae-panel" :class="{adjusted}" title="探测面板" light variant="data"
      @pointerdown.capture="onPanelPress"
      v-model:collapsed="folded" :initial-left="initial.left" :initial-top="initial.top"
      :bottom-inset="instrumentInset" :min-width="265" :min-height="225">
      <template #title-prefix><Icon name="section" :size="18"/></template>
      <div ref="sheet" class="ae-sheet">
      <div class="ae-row ae-tabs">
        <button :aria-pressed="panel==='explore'" @click="panel='explore'">自由探索</button>
        <button :aria-pressed="panel==='mission'" @click="startTask(inversion?5:active)">探究任务</button>
        <button :aria-pressed="panel==='record'" @click="panel='record'">测量</button>
      </div>
      <template v-if="panel==='explore'">
        <div class="ae-line"><h2>{{skyLabel}}</h2><span>{{special?.span??(current.bottom+(active===4?' km 以上':' – '+current.top+' km'))}}</span></div>
        <p>{{special?.description??current.explain}}</p>
        <template v-if="region==='ion'">
          <div class="ae-row">
            <button :aria-pressed="!radioNight" @click="radioNight=false">白天的中波</button>
            <button :aria-pressed="radioNight" @click="radioNight=true">夜间的中波</button>
          </div>
          <svg class="ae-radio" viewBox="0 0 264 82" role="img" aria-label="中波经电离层传播的昼夜对比示意">
            <path d="M0 16 Q132 -10 264 16L264 39 Q132 21 0 39Z" fill="#a6cbe8" />
            <path d="M0 47Q132 31 264 47" fill="none" stroke="#e7a552" stroke-width="9" :opacity="radioNight?.08:.64" />
            <path d="M0 76 Q132 57 264 76V82H0Z" fill="#99bf9d"/>
            <path d="M17 73L21 58L25 73M232 73L236 58L240 73" fill="none" stroke="currentColor" stroke-width="2"/>
            <path v-if="radioNight" d="M21 58 Q128 -20 236 58" stroke="#1f5789" fill="none" stroke-width="2" stroke-dasharray="4 2"/>
            <path v-else d="M21 58 Q46 40 64 36" stroke="#b54d17" fill="none" stroke-width="2" stroke-dasharray="4 2"/>
            <text x="52" y="23" text-anchor="middle" fill="currentColor" font-size="11">电离层</text>
          </svg>
          <small>{{radioNight?'夜间低部电离减弱，吸收减少，部分中波能经较高区域折返地面，传得更远。':'白天电离层低部对中波的吸收较强，远处电台的天波信号较弱。'}}</small>
        </template>
        <div class="ae-row" v-else-if="region==='ozone'">
          <button @click="fly(25)">回到 25 km</button><button @click="fly(45)">升至 45 km ↗</button>
        </div>
        <div class="ae-row ae-sights" v-else-if="!inversion">
          <button v-for="obj in encounters[active]" :key="obj.title" :title="obj.at===3000?'拉远观察完整轨道':'飞近观察 · '+obj.at+' km'"
            @click="observe(obj.at)">{{obj.title}} ↗</button>
        </div>
        <template v-if="phenomena&&!mixing&&!region">
          <small v-if="active===0">客机常在对流层上部或平流层下部巡航。本例在 10.4 km，点“民航客机”可飞近观察。</small>
          <small v-else-if="active===1">探空气球携带探空仪，测量气温、湿度和气压。悬线已缩短，仪器放大显示。</small>
          <small v-else-if="active===2">流星划过的高度与电离层下部有重叠。右侧橙色带标出了电离层的大致范围。</small>
          <small v-else-if="active===3">高纬夜侧可见极光。金色轨道上的遥感卫星约高 400 km，航天飞机约高 300 km（历史示意）。飞行器已放大。</small>
          <small v-else-if="active===4">蓝色圆轨道上的通信卫星距地面约 1200 km，与热层的遥感卫星同属低轨卫星。{{km>relayAltitude?'镜头拉远展示轨道，仪表仍显示探测器高度。':'点“回望地球”可查看完整轨道。'}}</small>
        </template>
        <div v-if="mixing" class="ae-row">
          <button :aria-pressed="!inversion" @click="conditions(false)">常规递减</button>
          <button :aria-pressed="inversion" @click="conditions(true)">晴夜逆温</button>
        </div>
        <div class="ae-divider"></div>
        <button class="ae-primary" @click="startTask(inversion?5:active)">开始探究 · {{missions[inversion?5:active]!.title}} <span>→</span></button>
        <button class="ae-challenge" @click="challenge">隐藏高度，挑战辨层 <span>◎</span></button>
        <button v-if="!region||mixing" class="ae-quiet" @click="mixing?(mixing=false,inversion=false,region=undefined):conditions(true)">{{mixing?'退出逆温实验':'对照实验 · 晴夜为什么容易积污？'}}</button>
      </template>
      <template v-else-if="panel==='guess'">
        <h2>{{blind?'探测器在哪一层？':'判断正确 · '+layers[mystery]!.name}}</h2>
        <p v-if="blind">先环视窗外，再升到同一层的高处。比较两个测点的气温和气压，在右侧选择你判断的层名。</p>
        <p v-else>{{layers[mystery]!.explain}}</p>
        <div class="ae-site ae-pair" v-for="(z,j) in unknown.points" :key="z">
          <b>{{blind?(j?'高处':'低处'):z+' km'}}</b>
          <span v-if="j===0||seenUpper">{{number(reading(z,false).temperature,'temperature')}} ℃ · {{number(reading(z,false).pressure,'pressure')}} hPa</span>
          <span v-else>待观测</span>
        </div>
        <p class="ae-feedback" v-if="guess!==undefined&&blind">{{layers[guess]!.name}}的证据还不够。{{layers[guess]!.clue}}</p>
        <button v-if="blind" class="ae-primary" :disabled="moving" @click="swapSample">{{moving?'移动中…':upper?'回到低处复查':'升到高处采样'}}</button>
        <button v-else class="ae-primary" @click="challenge">再挑战一次</button>
        <button class="ae-quiet" @click="panel='explore'">返回自由探索</button>
      </template>
      <template v-else-if="panel==='mission'">
        <div class="ae-line"><h2>{{task.title}}</h2><span>已完成 {{completed.length}} / 6</span></div>
        <div class="ae-row ae-progress"><button v-for="(m,i) in missions" :key="m.title" :title="m.title" :aria-pressed="taskId===i" @click="startTask(i)">{{completed.includes(i)?'✓':i+1}}</button></div>
        <p>{{task.question}}</p>
        <button class="ae-site" v-for="z in task.points" :key="z" @click="fly(z)">
          <b>{{z}} km</b>
          <span v-if="sample.includes(z)">{{number(reading(z,inversion).temperature,'temperature')}} ℃ · {{taskId>2&&taskId<5?number(reading(z,inversion).density,'density')+' kg/m³':number(reading(z,inversion).pressure,'pressure')+' hPa'}}</span>
          <span v-else>{{target===z?'飞行中':onStation===z?'已到达':'前往观测 ↗'}}</span>
        </button>
        <template v-if="nextPoint!==undefined">
          <button v-if="onStation!==undefined" class="ae-primary" @click="detect">采集 {{onStation}} km 数据</button>
          <button v-else class="ae-primary" @click="fly(nextPoint)">飞往 {{nextPoint}} km</button>
        </template>
        <template v-else>
          <button v-for="(item,i) in task.options" :key="item" class="ae-choice" :aria-pressed="answer===i" @click="grade(i)">{{'ABC'[i]}}　{{item}}</button>
          <p v-if="answer!==undefined" class="ae-feedback" aria-live="polite">{{answer===task.correct?'判断正确。'+task.reason:'再比较两次读数，留意高度差、数值方向和单位。'}}</p>
          <button v-if="answer===task.correct" class="ae-primary" @click="startTask((taskId+1)%6)">下一项 · {{missions[(taskId+1)%6]!.title}}</button>
        </template>
      </template>
      <template v-else>
        <div class="ae-line"><h2>垂直剖面</h2><span>{{nearGround?'近地 2 km':'五层等距示意'}}</span></div>
        <div class="ae-row"><button v-for="sensor in sensors" :key="sensor.id" :aria-pressed="chart===sensor.id" @click="chart=sensor.id">{{sensor.name}}</button></div>
        <svg viewBox="0 0 280 154" class="ae-profile" aria-label="随海拔升高的变化曲线">
          <g v-for="i in 6" :key="i" :transform="'translate(0,'+(142-25.92*(i-1))+')'">
            <path d="M10 0H245" stroke="#bfcedb" stroke-dasharray="3 4"/>
            <text x="249" y="3" fill="currentColor" font-size="10">{{nearGround?((i-1)*.4).toFixed(1):['0','12','50','85','500','3000'][i-1]}}</text>
          </g>
          <polyline :points="scan.map(v=>v.join(',')).join(' ')" stroke="var(--accent)" stroke-width="2.5" fill="none"/>
          <circle :cx="marker[0]" :cy="marker[1]" r="4.5" fill="#c4601a" stroke="white"/>
        </svg>
        <small>向上为海拔（km），向右数值增大。横轴压缩显示趋势。</small>
        <button class="ae-primary" @click="record">记录当前高度　{{station(km)}} km</button>
        <div v-if="notes.length" class="ae-log">
          <button v-for="n in notes" :key="n.km+String(n.inv)" @click="region=undefined;inversion=n.inv;mixing=n.inv;fly(n.km)">
            {{station(n.km)}} km {{n.inv?'· 晴夜':''}} <span>{{n.km>1000?'仅看趋势':number(reading(n.km,n.inv)[chart],chart)+' '+sensors.find(s=>s.id===chart)?.unit}} ↗</span>
          </button>
          <button @click="notes=[]">清除本次记录</button>
        </div>
      </template>
      </div>
    </FloatingFeatureCard>

    <nav class="ae-nav" aria-label="大气各层导航">
      <div class="ae-rail">
      <button v-for="l in items" :key="l.name" :aria-current="!blind&&active===l.i?'step':undefined"
        :disabled="blind&&(!seenUpper||moving)" :class="{'ae-missed':blind&&guess===l.i}"
        :aria-label="l.name" @click="navigate(l.i)">
        <b>{{l.name}}</b><small v-if="!blind">{{l.bottom}}{{l.i===4?' km 以上':' – '+l.top+' km'}}</small>
      </button>
      <div class="ae-track" ref="track">
        <em v-for="(r,id) in regions" :key="id" :class="id" :title="r.name+' · '+r.span"
          :style="{bottom:toDial(r.bottom)*20+'%',height:(toDial(r.top)-toDial(r.bottom))*20+'%'}"></em>
        <template v-if="!blind">
          <span v-if="target!==undefined" :style="{bottom:toDial(target)*20+'%'}"></span>
          <i :style="{bottom:dial*20+'%'}"></i>
        </template>
      </div>
      <input v-if="!blind" type="range" aria-label="垂直升降" :aria-valuetext="station(km)+' 千米'" :value="dial"
        min="0" max="5" step="0.0001" @input="manual(+($event.target as HTMLInputElement).value)"
        @pointerdown.prevent="grab" @pointermove="scrub" @pointerup="release" @lostpointercapture="ungrab"/>
      </div>
      <div class="ae-extra">
        <small>特殊区域</small>
        <button v-for="(r,id) in regions" :key="id" :disabled="blind" :class="id" :aria-pressed="region===id" :title="r.span" @click="goRegion(id)">{{r.name}} <span v-if="!blind">↗</span></button>
      </div>
    </nav>

    <div class="ae-hint">{{failed?'浏览器未能启动 WebGL 2':blind?(seenUpper?'点右侧层名作答':'先在左侧采集高处数据'):moving?'点击暂停，可在任意高度观测':'拖动环视　·　滚轮或 ↑ ↓ 升降'}}</div>
    <nav class="ae-dock" aria-label="飞行控制">
      <template v-if="!blind">
      <button @click="manual(dial-.05)" aria-label="下降" title="下降"><Icon class="ae-down" name="arrow"/></button>
      <button @click="manual(dial+.05)" aria-label="上升" title="上升"><Icon name="arrow"/></button>
      <button class="ae-main" @click="play"><Icon :name="moving?'pause':'play'" :size="17"/>{{ moving?'暂停飞行':'自动升空' }}</button>
      <button @click="speed=speed===1?2:speed===2?.5:1" title="切换速度">{{speed}}×</button>
      <i></i>
      </template>
      <button @click="flight?.center()" title="回正视角"><Icon name="reset" :size="16"/>回正</button>
      <button @click="phenomena=!phenomena" :aria-pressed="phenomena"><Icon name="eye" :size="17"/>现象</button>
    </nav>
    <dialog ref="tips" class="ae-guide">
      <button @click="tips?.close()" aria-label="关闭"><Icon name="close"/></button>
      <h2>带着问题升空</h2>
      <p>第一人称视角代表一台虚拟探测器。拖动画面改变视线，拖动右侧高度指示条或滚动滚轮升降，点击层名可以直达。用“回正”找回前方的观测对象。进入各层会自动展示典型现象，点名称可飞近或查看原理。“现象”可统一开关演示。</p>
      <p>选择探究任务，在两个高度各采集一次数据，再根据证据作答。“测量”会保留本页最近 12 个测点，点记录可以返回该高度。</p>
      <p>主导航按上海教材的中纬度示例展示五层，各层等距。中间层、热层和散逸层合称高层大气。常驻色带表示特殊区域的示意范围，其中逆温层只标出本次实验的情形。</p>
      <p>对流层顶在赤道地区约 17–18 km，中纬度约 10–12 km，高纬度约 8–9 km，也随季节变化。本例取约 500 km 为热层和散逸层的分界，实际高度随太阳活动等条件变化。散逸层逐渐过渡到太空，3000 km 是本次飞行终点。</p>
      <p>温压密度为示意值，尤其高空受太阳活动影响很大。臭氧集中区和电离层可与按气温划分的层次重叠。高纬夜侧的极光是典型情境。超过 1200 km 后镜头逐渐拉远，高度表始终显示探测器的高度。飞行器放大显示，轨道亮纹指示运动方向，速度仅作示意。</p>
      <small>上海《地理 必修第一册》主题 4 · 图 2-7、2-8、2-12　<a href="https://www.pdas.com/bigtables.html" target="_blank" rel="noopener">标准大气参考表</a></small>
    </dialog>
  </main>
</template>
