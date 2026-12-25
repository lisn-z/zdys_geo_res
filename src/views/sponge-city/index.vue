<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import {computed,onMounted,onUnmounted,reactive,ref,shallowRef,watch} from 'vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import {useGuidePosition} from '@/components/common/landform-lab/guidePosition'
import {mountWater,stackedWaterLayout,type Label} from '@/components/common/landform-lab/water-stage'
import type {WaterState} from '@/components/common/landform-lab/water-types'
import '@/components/common/landform-lab/lesson-logo.css'
import '@/components/common/landform-lab/water.css'
import {city} from './scene'
import {costs,projects,questions,presentAt,stops,upgrades,visits,type Frame,type Upgrade} from './lesson'
import {features,pondArea,area,districtHardFloor,extraCapacity,passLimit,streetLimits,hardPercent,vaultInlet,vaultOutlet,type Conditions} from './hydrology'
import {budget,buildable,choices,experiment,projectName,spend} from './experiment'
import './style.css'

const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>()
const body=ref<HTMLElement>(),story=ref<HTMLElement>()
const panel=ref(true),folded=ref(false),failed=ref(false)
const guideCard=useGuidePosition(panel,92,150,stackedWaterLayout)
const inset=ref(115),marks=shallowRef<Label[]>([])
let scene:ReturnType<typeof mountWater>|undefined,narrow:MediaQueryList|undefined
function size(){inset.value=narrow?.matches?150:115}
const s=reactive<WaterState>({view:0,stage:0,progress:.375,built:true,source:0,condition:0,labels:true,motion:true,detail:false})
const {weather,tab,challenge,chosen,plan,c,enabled,intensity,rain,currentRain,tick,clock,minute,active,
  preset,scheme,phase,stamp,water,before,result,compare,top,oldLine,line,used,saved,allowed,flip,save,clear,setPlan,restore}=experiment()
const tabs=['巡游','改造','环境','规划','探究'],views=['城市全景','俯瞰街区','近看设施','地下剖面']
const flags=['本场降雨','雨水路径','设施标注','自动巡游']
const speed=ref(1),playing=ref(false),paths=ref(true)
const question=ref(0),answer=ref(-1),task=computed(()=>questions[question.value]!)
const frame=computed<Frame>(()=>({plan:plan.value,conditions:c.value,currentRain:currentRain.value,
  minute:minute.value,rain:rain.value,water:water.value,paths:paths.value,speed:speed.value}))
const stop=computed(()=>visits[s.stage]!)
const present=computed(()=>presentAt(stop.value.key,plan.value,c.value))
const section=computed(()=>s.view===3)
const poolSpilling=computed(()=>water.value.storageOverflow>0)
const siteNames=['下穿立交','地铁口','小区旁']
const savedItems=computed(()=>{
  const d=saved.value
  if(!d)return ''
  return buildable.filter(k=>d[k]).map(k=>k==='strip'?`生物滞留带（${siteNames[d.site]}）`:projectName(k)).join('、')||'未建设施'
})
const maintainsIntake=computed(()=>features.some(k=>plan.value[k])||c.value.estate||c.value.park||c.value.strip)
const title=computed(()=>!enabled.value?'取消降雨后，哪里还有水？':section.value?'地面下的水去了哪里？':s.view===2?stop.value.title:
  challenge.value?'怎样用 100 点护住街区？':!tick.value||preset.value&&tab.value===0?'什么是海绵城市？':'同一场雨，街道会积水吗？')
const note=computed(()=>{
  if(!enabled.value)return '已取消整场降雨。'+(plan.value.wetland?'湿地原有的水和江水仍在。':'江水仍在。')+'本场雨带来的径流和蓄水归零。'
  if(section.value)return (plan.value.paving?(paths.value?'碎石层暂存雨水。步道下方的箭头越多，当前下渗越快。':'碎石层暂存雨水，部分雨水继续下渗。打开雨水路径可看流向。'):'密实路基不设碎石蓄渗层。')+
    (c.value.vault?'中间大池分流，管网有余力才缓排。':'')+(poolSpilling.value?'右侧回用池蓄满，多余的水经溢流管流向雨水管。':plan.value.storage?'右侧回用池收集屋面雨水，雨后浇灌。':'回用池尚未启用。')
  if(s.view===2&&stop.value.key==='storage'&&poolSpilling.value)
    return '回用池的容量有限。蓄满后，剩余雨水经溢流管进入雨水管。切到地下剖面，看看水往哪边流。'
  if(s.view===2&&stop.value.key==='outlet'&&c.value.tide===2)
    return !c.value.pump?'高潮位时水闸关闭，雨水不能自排。打开泵站强排，再观察旁边的排口。':
      water.value.pumped>0?'高潮位时自排闸关闭。泵站将街区的水提升到江面以上，从旁边的强排口排出。':'高潮位时自排闸关闭。暂时没有需要外排的水，泵站待机。'
  if(s.view===2&&stop.value.key==='filter'&&!water.value.rate)
    return c.value.tide===2&&!c.value.pump?'高潮闭闸，当前没有雨水排入江中。启用泵站，观察强排口附近的含沙水带。':'目前没有外排水流。调到有径流排出的时刻，开关生态岸线，比较经过示范岸段后水中的泥沙。'
  if(s.view===2&&stop.value.key==='network'&&!water.value.capacity)
    return '高潮位时自排闸关闭，泵站未启用。管网暂时不能向江中排水。可降低潮位或开启泵站，再看排水和路面积水的变化。'
  if(s.view===2&&stop.value.key==='vault'&&c.value.vault&&!water.value.capacity)
    return water.value.vaultLevel>=1?'高潮闭闸，调蓄池已满。外排能力没有恢复，雨停后仍有存水。可开启泵站再观察。':
      '高潮闭闸，调蓄池可先接纳来水。江面降低或启用泵站后，管网有余力才能缓排。'
  if(s.view===2&&stop.value.key==='vault'&&c.value.vault&&!plan.value.storage)
    return '来水集中时先分流进池，主管有余力时再缓排。开启“雨水回用”后，可以对照两个水池的用途。'
  if(s.view===2&&stop.value.key==='park'&&!currentRain.value&&water.value.parkInflow>0)
    return '雨停后，上游设施暂存的水仍在缓慢流入公园。流入量超过下渗和排出的总量时，公园水位还会升高。'
  if(s.view===2&&stop.value.key==='estate'&&tab.value===2)return '观察住宅楼前和庭院两侧。原硬化率越高，保留的草地越少，同一场雨中能直接渗入土壤的水通常越少。'
  if(s.view===2&&stop.value.key==='garden'&&c.value.worn&&present.value)return !currentRain.value?'入口留有淤积。调回降雨时段，观察雨水怎样绕过堵塞的开口。':'泥沙和枯枝堵住一侧开口，部分雨水绕过花园。清理入口后，同一场雨能有更多水进入绿地。'
  if(s.view===2)return present.value?stop.value.after:stop.value.before
  if(challenge.value)return '在预算内选设施、给滞留带选址。先保存一组，再换一种布局，看同一场雨下哪些路还能通行。'
  if(!currentRain.value&&water.value.ponded>0&&!water.value.capacity)return '雨已经停了，江面仍高，闸门关闭。试着启用泵站，观察道路积水能否排出。'
  if(!tick.value||preset.value&&tab.value===0)return '让屋顶、道路、绿地和水系像海绵一样吸收、暂存、净化雨水，再回用或缓慢排出。切换改造前后，比较同一场雨的积水深度。'
  if(!currentRain.value)return water.value.ponded>0?'雨停了，路面仍有积水。观察管网排水与设施缓排怎样共同影响退水。':
    water.value.stored>0?'路面没有积水，设施中仍有存水。观察雨停后水量怎样变化。':'路面没有积水。试试增加雨量，再对比两种方案。'
  if(water.value.ponded>0)return active.value?'调蓄与排水赶不上来水，低处仍有积水。比较两条曲线，找出积水开始的时间。':'硬地径流集中进入管网，排不及的水留在低处。切到海绵城市，看相同时间的街道。'
  if(clock.value.days)return '每天降雨量相同。对照三次降雨结束时的积水与设施存水，看看前一场雨留下了哪些影响。'
  return weather.pattern===1?'短时间内来水集中。试着保持雨量不变，延长降雨时间，比较积水峰值。':'目前道路没有积水。保持总雨量，试着改成短时暴雨，看看管网和低处会怎样变化。'
})
// 流量和存量很小时，避免把仍在发生的缓排、下渗或蓄水显示为零。
function reading(value:number,places=0){
  const text=value.toFixed(places)
  return value>0&&Number(text)===0?'<'+(1/10**places):text
}
const brief=computed(()=>{
  const h=water.value
  if(section.value)return '管网负荷 '+pct(h.pipeLevel)+(plan.value.paving?' · 步道下渗 '+reading(h.pavingSeep,2)+' m³/min':' · 累计下渗 '+reading(h.soaked)+' m³')
  if(s.view!==2)return ''
  switch(stop.value.key){
    case 'pass':return '桥下 '+cm(h.passCm,passLimit)+' · '+(h.passCm>=passLimit?'道路封闭':'可通行')
    case 'board':return '站外 '+cm(h.metroOutsideCm,h.sill)+' · '+(h.metroCm>0?'越过门槛 '+cm(h.metroCm):'未进水')
    case 'estate':return '原硬化率 '+hardPercent[c.value.hard]+'% · '+(c.value.estate?'庭院暂存 '+reading(h.estateLevel*extraCapacity.estate)+' m³':'硬质庭院')
    case 'park':return c.value.park?'调蓄占用 '+pct(h.parkLevel)+' · '+reading(h.parkLevel*extraCapacity.park)+' m³'+(!currentRain.value&&h.parkInflow>0?' · 来水 '+reading(h.parkInflow,1)+' m³/min':''):'未设置可淹低地'
    case 'pump':case 'outlet':return '自排 '+reading(h.gravity,1)+' · 泵排 '+reading(h.pumped,1)+' m³/min'
    case 'filter':return h.rate>0?'相对含沙量 · 排口 '+pct(h.outletSilt)+' → 岸段下游 '+pct(h.silt):'暂无外排水流'
    case 'network':return '管网负荷 '+pct(h.pipeLevel)+' · '+(h.overflow>.001?'积水增加':h.drawdown>0?'积水回落':h.ponded?'积水滞留':'路面无积水')
    case 'storage':return present.value?'已蓄 '+pct(h.level.storage)+' · '+(poolSpilling.value?'溢流入管网':h.reuseRate>0?'正在浇灌':!h.level.storage?'池中无水':currentRain.value?'雨中收集':'暂停回用'):''
    case 'vault':return c.value.vault?'存水 '+reading(h.vaultLevel*extraCapacity.vault)+' m³ · '+(h.vaultFlow>0?'进水':h.vaultFlow<0?'缓排':!h.capacity&&h.vaultLevel?'闭闸暂存':'无进出水'):'尚未建设调蓄池'
    default:return present.value?'当前调蓄空间已用 '+pct(h.level[stop.value.key]):''
  }
})
const pct=(ratio:number)=>{
  const n=Math.round(100*ratio)
  return n===100&&ratio<1?'>99%':!n&&ratio>0?'<1%':n+'%'
}
// 先按未取整的水深作判定，临界读数避免把“接近”显示为“已经到达”。
const depth=(n:number,limits:readonly number[]=streetLimits)=>{
  const rounded=n.toFixed(1)
  if(n>0&&Number(rounded)===0)return '<0.1'
  return n!==Number(rounded)&&limits.includes(Number(rounded))?(n<Number(rounded)?'<':'>')+Number(rounded):rounded
}
const cm=(n:number,limit?:number)=>depth(n,limit===undefined?streetLimits:[limit])+' cm'
const drainTime=(n:number|null)=>!rain.value?'无降雨':n===null?'超 60 分':n+' 分'
const stationPeak=(cmOver:number)=>cmOver>0?cm(cmOver,0):'未越槛'
const sediment=(n:number|null)=>n===null?'未外排':reading(n*100,1)+'%'
const reuse=(n:number)=>rain.value?reading(n,1)+'%':'无降雨'
const scores=computed(()=>{
  const a=compare.value,b=result.value
  return [
    ['平均积水峰值',cm(a.peakCm),cm(b.peakCm)],
    ['最大受淹面积',Math.round(a.area)+' ㎡',Math.round(b.area)+' ㎡'],
    ['最多中断道路',a.roads+' 条',b.roads+' 条'],
    ['雨停后退水',drainTime(a.clear),drainTime(b.clear)],
    ['站口越槛峰值',stationPeak(a.metroPeak),stationPeak(b.metroPeak)],
    ['岸段平均含沙量',sediment(a.meanSilt),sediment(b.meanSilt)],
    ['雨水回用率',reuse(a.use),reuse(b.use)],
    ['建设成本',(saved.value?spend(saved.value):0)+' 点',used.value+' 点'],
  ]
})
const minuteMarks=computed(()=>clock.value.days?[0,300,700,1100,1200]:[0,300,600,900,1200])
const stateIndex=computed(()=>clock.value.days?(tick.value===0?0:tick.value===1200?4:1+Math.floor(minute.value/1440)):
  tick.value===0?0:tick.value<600?1:tick.value===600?2:tick.value<1200?3:4)
const names=computed(()=>clock.value.days?['开始','首日','次日','第三天','结束']:
  !enabled.value?minuteMarks.value.map(n=>clock.value.at(n)+'分'):['开始','雨中','雨停','雨后','结束'])
const route=computed(()=>visits.slice(s.source*stops.length,(s.source+1)*stops.length))
const autoStage=(t:number)=>s.source*stops.length+Math.min(stops.length-1,Math.floor(t*stops.length/1200))
function view(i:number){s.view=i;s.detail=false;s.condition=0;scene?.refocus()}
function visit(i:number){
  if(!visits[i])return
  s.stage=i;s.source=Number(i>=stops.length);view(2)
}
function focus(key:typeof visits[number]['key']){visit(visits.findIndex(v=>v.key===key))}
function routeTo(i:number){s.source=i;s.stage=i*stops.length;view(s.view===1?1:0)}
const siteKeys=['pass','board','estate'] as const
function chooseSite(i:Conditions['site']){chosen.value.site=i;focus(siteKeys[i])}
function project(k:Upgrade){
  flip(k)
  if(k==='strip')chooseSite(chosen.value.site)
  else focus(k)
}
function setEnvironment(k:typeof choices[number]['key'],i:Conditions['soil']){
  weather[k]=i
  if(k==='tide')focus('pump')
  if(k==='hard')focus('estate')
  if(k==='drain')focus('network')
  if(k==='soil')view(3)
}
function inspectClog(){weather.clog=!weather.clog;focus('network');s.condition=1}
function testProposal(){seek(0);play()}
function locate(t:number){tick.value=Math.round(t);s.progress=tick.value/1200}
function seek(t:number){
  if(playing.value||t===1200)s.motion=false
  playing.value=false;locate(t)
  if(s.detail){s.stage=autoStage(t);scene?.refocus()}
}
let cursor=0
function play(){
  if(playing.value){playing.value=false;s.motion=false;return}
  if(tick.value===1200)seek(0)
  cursor=tick.value;s.motion=playing.value=true
}
function advance(dt:number){
  cursor=Math.min(1200,cursor+dt*30*speed.value)
  locate(cursor)
  if(s.detail)s.stage=autoStage(tick.value)
  if(cursor>=1200){playing.value=false;s.motion=false}
}
function toggle(i:number){
  if(i===0)enabled.value=!enabled.value
  if(i===1)paths.value=!paths.value
  if(i===2)s.labels=!s.labels
  if(i===3){
    s.detail=!s.detail
    if(s.detail){
      if(tick.value===1200)seek(0)
      s.condition=0;s.view=2;s.stage=autoStage(tick.value);scene?.refocus()
      if(!playing.value)play()
    }
  }
}
function reset(){
  s.detail=false;seek(450);s.motion=true;restore();speed.value=1;s.source=0
  s.stage=tab.value=question.value=0;answer.value=-1;folded.value=false
  panel.value=enabled.value=paths.value=s.labels=true;view(0);resetScroll()
}
const leader=(l:Label)=>({width:Math.hypot(l.dx,l.dy)+'px',transform:'rotate('+Math.atan2(l.dy,l.dx)+'rad)'})
let resume=false,resumeMotion=false
function openHelp(){
  resume=playing.value;resumeMotion=s.motion
  playing.value=s.motion=false
  help.value?.showModal()
  help.value?.scrollTo(0,0)
}
function closeHelp(){playing.value=resume;s.motion=resumeMotion}
function resetScroll(){
  body.value?.closest('.feature-card-content')?.scrollTo(0,0)
  story.value?.scrollTo(0,0)
}
watch(tab,resetScroll,{flush:'post'})
watch([()=>s.view,()=>s.stage],()=>story.value?.scrollTo(0,0),{flush:'post'})
watch([s,frame,playing],()=>scene?.refresh())
onMounted(()=>{
  narrow=matchMedia(stackedWaterLayout);size();narrow.addEventListener('change',size)
  try{scene=mountWater(host.value!,city(()=>frame.value),()=>s,()=>playing.value,advance,a=>{marks.value=a})}
  catch(err){failed.value=true;console.error(err)}
})
onUnmounted(()=>{narrow?.removeEventListener('change',size);scene?.dispose()})
</script>

<template>
  <main class="water-lab sc-city">
    <!-- 手动接管镜头后不再自动换站或剖切，降雨与时间轴照常推进。 -->
    <div ref="host" class="ws-world" aria-label="拖动探索海绵城市，滚轮缩放"
      @pointerdown="s.detail=false" @wheel.passive="s.detail=false"></div>
    <div v-if="failed" class="ws-box ws-error">场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in marks" :key="l.name" class="ws-mark" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="leader(l)"/>
      <button v-if="s.view<2 && l.stage>=0" :style="{left:l.dx+'px',top:l.dy+'px'}" @click="visit(l.stage)">{{l.name}}</button>
      <span v-else :style="{left:l.dx+'px',top:l.dy+'px'}">{{l.name}}</span>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>滨江新城 · 雨洪管理</small><h1>海绵城市</h1></div>
    </header>
    <nav class="ws-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="openHelp"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside ref="story" v-mobile-story class="ws-story ws-box">
      <div class="ws-over"><b>{{s.view===2?(present?stop.name:stop.old):scheme}}</b><i/><small>{{phase}} · {{stamp}}</small></div>
      <h2>{{title}}</h2>
      <p>{{note}}</p>
      <div class="sc-focal" v-if="brief">{{brief}}</div>
      <div class="sc-stat"><span>道路平均积水 · 封闭 {{water.roads}} 条</span><strong class="sc-depth">{{depth(water.streetCm)}} <em>cm</em></strong></div>
      <table v-if="challenge" class="sc-results">
        <thead><tr><th>全程预估</th><th class="sc-ref">{{saved?'已存方案':'改造前'}}</th><th>当前方案</th></tr></thead>
        <tbody><tr v-for="row in scores" :key="row[0]"><td v-for="(value,i) in row" :key="i">{{value}}</td></tr></tbody>
      </table>
      <div v-else class="sc-graph">
        <div class="ws-key"><span>改造前 {{depth(before)}} cm</span><span>当前方案</span></div>
        <svg viewBox="0 0 240 60" role="img" aria-label="低洼道路积水深度变化，浅蓝底为降雨时段">
          <g v-if="rain"><rect v-for="x in clock.bands" :key="x" :x="x" :width="clock.width" height="54" fill="#d9effc"/></g>
          <path d="M0 30H240 M0 54H240" stroke="#bfd4dd" fill="none" stroke-dasharray="3 2"/>
          <polyline :points="oldLine" fill="none" stroke="#c56c2d" stroke-width="2.4" stroke-dasharray="4 2"/>
          <polyline :points="line" fill="none" stroke="#0d729d" stroke-width="2.1"/>
          <path :d="'M'+tick/5+' 1v54'" stroke="#31617d"/>
          <circle :cx="tick/5" :cy="54-48*water.streetCm/top" r="3.7" stroke="white" fill="#09628e"/>
        </svg>
        <div v-if="clock.days" class="ws-key sc-days-axis"><span>首日</span><span>次日</span><span>第三天</span></div>
        <div v-else class="ws-key"><span>0 分</span><span>{{clock.end}} 分</span><span>{{clock.end+60}} 分</span></div>
      </div>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="雨洪实验室" :initial-top="92" :initial-right="22" :min-width="246" :min-height="200" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div ref="body" class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="(a,i) in tabs" :key="a" :aria-pressed="tab===i" @click="tab=i">{{a}}</button></div>
        <template v-if="!challenge">
          <div class="ws-caption">同场雨对照<small>基础七项 · 当前共 {{active}} 项</small></div>
          <div class="ws-row sc-plans">
            <button :aria-pressed="active===0" @click="setPlan(false)">改造前</button>
            <button :aria-pressed="preset" @click="setPlan(true)">海绵城市</button>
          </div>
        </template>
        <div v-else class="sc-challenge">
          <div class="ws-caption">规划挑战<b class="sc-spent">{{used}} / {{budget}} 点</b></div>
          <progress :value="used" :max="budget" aria-label="已用预算"/>
          <p>比较道路积水、站口防护和水质。两组方案按当前环境试算，灰色项目超出预算。</p>
          <p v-if="saved" class="sc-saved">已存 · {{savedItems}}</p>
          <div class="ws-row">
            <button class="sc-save" @click="save">保存方案</button>
            <button class="sc-clear" @click="clear">清空重来</button>
            <button class="sc-test" @click="testProposal">测试方案</button>
          </div>
        </div>
        <label class="sc-rain">
          <span class="ws-caption">{{clock.days?'每日雨量':'单场雨量'}} {{intensity}} mm<small>{{enabled?(intensity*60/(clock.days?60:clock.end)).toFixed(weather.pattern===2?1:0)+' mm/h · '+(clock.days?'每天 1 小时':clock.end+' 分钟'):'已关闭'}}</small></span>
          <input type="range" min="10" max="120" step="5" v-model.number="intensity" :aria-label="clock.days?'设定每日雨量':'设定单场雨量'" :aria-valuetext="intensity+' 毫米'">
        </label>
        <template v-if="tab===0">
          <div class="ws-caption">沿街考察<small>点击飞近 · 每组 8 站</small></div>
          <div class="ws-row sc-route">
            <button v-for="(name,i) in ['海绵设施','防涝现场']" :key="i" :aria-pressed="s.source===i" @click="routeTo(i)">{{name}}</button>
          </div>
          <div class="ws-grid sc-spots">
            <button v-for="(o,i) in route" :key="o.key" :aria-label="o.name" :aria-pressed="s.view===2&&stop.key===o.key" @click="visit(i+s.source*stops.length)"><span>{{o.name}}</span><small>{{o.tag}}</small></button>
          </div>
          <div class="ws-meter"><div>设施暂存<b>{{reading(water.stored)}}</b>m³</div><div>累计外排<b>{{reading(water.out)}}</b>m³</div><div>累计回用<b>{{reading(water.reused)}}</b>m³</div></div>
          <p v-if="s.source">到“改造”增设设施，在“环境”切换潮位、降雨与堵塞状态。</p>
        </template>
        <template v-else-if="tab===1||challenge">
          <template v-if="challenge">
            <div class="ws-caption">选择建设项目<small>数字为模拟成本</small></div>
            <div class="ws-grid sc-build">
              <button v-for="k in buildable" :key="k" :aria-label="'建设'+projectName(k)" :aria-pressed="chosen[k]" :disabled="!allowed(k)" @click="k in projects?project(k as Upgrade):flip(k)">
                {{projectName(k)}}<span>{{chosen[k]?'✓ ':''}}{{costs[k]}}</span>
              </button>
            </div>
          </template>
          <template v-else>
            <div class="ws-caption">基础设施<small>逐项开关</small></div>
            <div class="ws-grid sc-upgrades">
              <button v-for="(k,i) in features" :key="k" :aria-pressed="plan[k]" @click="flip(k)">{{stops[i]!.name}}<span>{{plan[k]?'✓':'＋'}}</span></button>
            </div>
            <div class="ws-caption">街区防涝<small>改造并飞近</small></div>
            <div class="ws-grid sc-extra">
              <button v-for="k in upgrades" :key="k" :aria-label="projects[k]" :aria-pressed="c[k]" @click="project(k)">{{projects[k]}}<span>{{c[k]?'✓':'＋'}}</span></button>
            </div>
          </template>
          <template v-if="c.strip">
            <div class="ws-caption">滞留带选址<small>同一设施只能选一处</small></div>
            <div class="ws-row sc-sites"><button v-for="(a,i) in siteNames" :key="i" :aria-pressed="c.site===i" @click="chooseSite(i as Conditions['site'])">{{a}}</button></div>
            <p>已暂存 {{reading(water.stripLevel*extraCapacity.strip)}} m³，<template v-if="!currentRain&&water.stripInflow>0">仍有上游缓排来水 {{reading(water.stripInflow,1)}} m³/min，</template>桥下 {{cm(water.passCm,passLimit)}}，站外 {{cm(water.metroOutsideCm,water.sill)}}。</p>
          </template>
          <div class="ws-caption">雨水去向<small>累计降雨 {{Math.round(water.input)}} m³</small></div>
          <dl class="sc-budget">
            <div v-for="(name,k) in {soaked:'下渗',stored:'暂存',ponded:'积水',out:'外排',reused:'回用'}" :key="k">
              <dt>{{name}}</dt><dd><i :style="{width:100*water[k]/(water.input||1)+'%'}"/></dd><dd>{{reading(water[k],1)}} m³</dd>
            </div>
          </dl>
          <p>当前外排 {{reading(water.rate,1)}} m³/min，可用上限 {{water.capacity}} m³/min。</p>
        </template>
        <template v-else-if="tab===2">
          <div class="ws-caption">降雨过程<small>前三种总量相同</small></div>
          <div class="ws-row sc-pattern"><button v-for="(a,i) in ['均匀','短时暴雨','持续','连续三日']" :key="a" :aria-pressed="weather.pattern===i" @click="weather.pattern=i as Conditions['pattern']">{{a}}</button></div>
          <p v-if="clock.days">每日同一时段降雨 1 小时。保留前日余水，压缩两场雨之间的 23 小时。</p>
          <div v-for="row in choices" :key="row.key">
            <div class="ws-caption">{{row.title}}<small>{{({drain:'单位 m³/min',soil:'影响入渗',hard:'改造前',tide:'控制自排'})[row.key]}}</small></div>
            <div class="ws-row" :class="'sc-'+row.key">
              <button v-for="(a,i) in row.items" :key="a" :aria-label="row.title+a" :aria-pressed="weather[row.key]===i" @click="setEnvironment(row.key,i as Conditions['soil'])">{{a}}</button>
            </div>
          </div>
          <div class="ws-caption">日常维护<small>开启模拟失养</small></div>
          <div class="ws-row">
            <button class="sc-clog" :aria-pressed="weather.clog" @click="inspectClog">雨水口堵塞</button>
            <button class="sc-worn" :aria-pressed="weather.worn" @click="weather.worn=!weather.worn;if(plan.garden)focus('garden')">设施失养</button>
          </div>
          <p>当前外排上限 {{water.capacity}} m³/min。{{weather.tide===2?c.pump?'高潮闭闸，泵站按需强排。':'高潮闭闸，到“改造”开启泵排。':c.pump?'优先自排，泵站按需补充。':'当前只靠自排。'}}{{weather.worn?maintainsIntake?'失养使蓄渗设施的接纳比例减半。':'请先启用蓄渗设施再观察失养。':''}}{{weather.clog?'管网有效能力减半。':''}}</p>
        </template>
        <template v-else>
          <div class="ws-row sc-questions"><button v-for="(q,i) in questions" :key="q.q" :aria-pressed="question===i" @click="question=i;answer=-1">问题 {{i+1}}</button></div>
          <h3>{{task.q}}</h3>
          <div class="ws-answers"><button v-for="(a,i) in task.options" :key="a" :aria-pressed="answer===i" @click="answer=i">{{a}}</button></div>
          <p aria-live="polite">{{answer<0?'可以先调雨量、换方案，再作判断。':answer===task.answer?'答对了。'+task.why:'再想想，'+task.why}}</p>
        </template>
        <div class="ws-flags">
          <button v-for="(a,i) in flags" :key="a" role="switch" :aria-checked="[enabled,paths,s.labels,s.detail][i]" :aria-pressed="[enabled,paths,s.labels,s.detail][i]" @click="toggle(i)"><i/>{{a}}</button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box">
      <button v-for="(v,i) in views" :key="v" :aria-label="v" :aria-pressed="s.view===i" @click="view(i)">
        <Icon :name="['eye','top','walk','section'][i]!" :size="16"/><span>{{v}}</span>
      </button>
    </nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" @click="play"><Icon :name="playing?'pause':'play'" :size="15"/>{{playing?'暂停':tick===1200?'重新播放':s.motion?'播放过程':'继续'}}</button>
      <div class="ws-time">
        <div><strong>{{phase}} · {{stamp}}</strong><small>{{scheme}} · 雨强 {{+currentRain.toFixed(1)}} mm/h · 教学模拟</small></div>
        <input type="range" min="0" max="1200" aria-label="演示进度" :value="tick" :style="{'--done':tick/12+'%'}" @input="seek(($event.target as HTMLInputElement).valueAsNumber)">
        <div :class="{'sc-days':clock.days}"><button v-for="(a,i) in names" :key="a" :aria-pressed="i===stateIndex" @click="seek(minuteMarks[i]!)">{{a}}</button></div>
      </div>
      <button aria-label="切换速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box" @close="closeHelp">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>城市地理 · 水循环与人类活动</small>
      <h2>什么是海绵城市？</h2>
      <p>城市利用建筑、道路、绿地和河湖吸纳、暂存、净化雨水，再缓慢释放或回用。雨水超过这些空间的承受能力时，还要依靠管网、泵闸和安全的行洪通道。</p>
      <dl class="sc-six">
        <div v-for="(v,k) in {渗:'透水铺装让水入土',滞:'植草沟减慢汇流',蓄:'公园和水池暂时存水',净:'沉降和过滤减少泥沙',用:'处理达标后用于浇灌',排:'管网和泵闸排走余水'}" :key="k"><dt>{{k}}</dt><dd>{{v}}</dd></div>
      </dl>
      <h3>在同一场雨里做对照</h3>
      <p>在“巡游”选海绵设施或防涝现场。拖动或缩放场景会退出自动巡游，时间轴继续播放。蓝色箭头指水流，金色表示回用。曲线浅蓝底为降雨时段，竖线为当前时刻，雨后继续观察 60 分钟。“本场降雨”关闭会取消整场雨。</p>
      <p>两个预设分别关闭所有项目、只启用基础七项。到“改造”增设防涝设施。“规划”单独试建，离开后保留草案。保存后可以清空重选，两套方案按当前环境重新计算，复位清除本次记录。</p>
      <h3>怎样读懂数字？</h3>
      <p>汇水面积 {{area/10000}} 公顷。即使原硬化率降到 65%，老小区也至少保留 {{districtHardFloor/10000}} 公顷屋面和硬地。降雨分为已下渗、暂存、道路积水、已回用和已外排。道路平均水深按 {{pondArea/10000}} 公顷等效面积折算。下穿和站口是局部观测点。下穿水深达到 {{passLimit}} cm 时封闭，西、东两条低洼路分别在平均水深达到 {{streetLimits[0]}}、{{streetLimits[1]}} cm 时封闭。滞留带对邻近低点的额外减淹按 2000 ㎡ 折算。回用率为截至观察结束的回用量占累计降雨量的比例。</p>
      <p>站口越槛峰值表示站外水面超过台阶或挡板顶部的最大高度。含沙量用相对值示意。生态岸线只影响流经岸段后的含沙量，本例假设截留 70% 的泥沙。规划表按每分钟外排水量加权计算岸段下游的平均值。</p>
      <p>调蓄支管和外排主管并联。支管每分钟最多分流 {{vaultInlet}} m³，缓排 {{vaultOutlet}} m³。雨水口堵塞时，进水能力减半。管径示意输水能力，分流时，管中水位表示主管与进池支管中较高的负荷率。缓排时显示外排主管的负荷。</p>
      <p>地下构造在画面中放大，极端水深压缩显示，请以读数为准。模型简化了蒸散、汇流、土壤湿度与潮位过程，积水面积、道路中断和设施成本均为课堂假设，不用于实际预报或通行判断。</p>
      <a href="https://www.shanghai.gov.cn/cmsres/bc/bc39e0c015a146f88b260acbbfa2fd12/36ac5e01d862d87550eb6cbfb60e5ad4.pdf#page=25" target="_blank" rel="noopener noreferrer">上海市政府 · 海绵城市设计指引 ↗</a>
    </dialog>
  </main>
</template>
