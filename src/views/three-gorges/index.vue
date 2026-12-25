<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import {computed,nextTick,onMounted,onUnmounted,reactive,ref,shallowRef,watch} from 'vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import {useGuidePosition} from '@/components/common/landform-lab/guidePosition'
import {mountWater,stackedWaterLayout,type Label} from '@/components/common/landform-lab/water-stage'
import type {WaterState} from '@/components/common/landform-lab/water-types'
import '@/components/common/landform-lab/lesson-logo.css'
import '@/components/common/landform-lab/water.css'
import {levels,peaks,discharge,principles,floodNames,powerNames,chambers,routeFlood,outputMW,actionText,lockPhase,annualCycle,autumnLevels,seasonStops,stations,townPhases,sedimentPhases,plainLevel,levelNote,readReservoir,levelReading,spaceReading,floodExplanation,type Mode} from './model'
import {riverStage} from './floodplain'
import {lockState} from './locks'
import {createScene,type Snapshot} from './scene'
import LockCut from './LockCut.vue'
import './style.css'

const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>()
const panel=ref(true),folded=ref(false),failed=ref(false)
const guideCard=useGuidePosition(panel,92,150,stackedWaterLayout)
const inset=ref(115),marks=shallowRef<Label[]>([])
const mode=ref<Mode>('ship'),modes=['ship','flood','power','season','town','sediment'] as const
const names={ship:'船过大坝',flood:'水库调洪',power:'水力发电',season:'四季调度',town:'库区迁建',sediment:'泥沙冲淤'}
const views=computed(()=>{
  if(mode.value==='town')return ['库湾全景','俯瞰两岸','库区村镇']
  if(mode.value==='sediment')return ['河段全景','斜看河床','河床剖面']
  const downstream=mode.value==='season'||mode.value==='flood'
  return ['枢纽全景','俯瞰两岸',mode.value==='ship'?'跟随船只':mode.value==='power'?'机组剖面':'下游村镇',...(downstream?['坝前近看']:[])]
})
const floodPreview=ref(false)
const descending=ref(false),speed=ref(1),playing=ref(false),limit=ref(1),message=ref('')
const defaults=():WaterState=>({view:0,source:1,condition:0,stage:0,progress:0,built:true,labels:true,motion:true,detail:true})
const s=reactive(defaults())
const initial=computed(()=>levels[s.condition]!)
const withReservoir=computed(()=>routeFlood(initial.value,peaks[s.source]!,true))
const flood=computed(()=>s.built?withReservoir.value:routeFlood(initial.value,peaks[s.source]!,false))
const hour=computed(()=>s.progress*288)
const river=computed(()=>readReservoir(flood.value,hour.value,'hour'))
// 两位小数会把接近库容边界的来水和下泄显示为同一个值。
const flowDigits=computed(()=>{
  const {incoming,release,net}=river.value
  return net!==0&&(incoming/10000).toFixed(2)===(release/10000).toFixed(2)?4:2
})
const peakOut=computed(()=>Math.round(Math.max(...flood.value.map(f=>f.release))))
const flow=computed(()=>discharge[s.source]!)
const watts=computed(()=>outputMW(flow.value,initial.value))
const ship=computed(()=>lockState(mode.value==='ship'?s.progress:0,13,1.7,descending.value))
const seasons=['春季','汛前','汛期','秋季','枯水期']
const stageNames=computed(()=>{
  switch(mode.value){
    case 'ship':return descending.value?chambers:[...chambers].reverse()
    case 'power':return powerNames
    case 'flood':return floodNames
    case 'season':return s.built?stations.season:seasons
    default:return stations[mode.value]
  }
})
const step=computed(()=>lockPhase(s.progress))
const control=computed(()=>actionText(s.progress,descending.value))
// 章节按钮是观测日期，当前状态由这一刻的水量收支决定。
const stageName=computed(()=>{
  if(!s.built&&(mode.value==='town'||mode.value==='sediment'))return '无坝对照'
  if(mode.value!=='season'||!s.built)return stageNames.value[s.stage]!
  const {net}=today.value
  if(net<0)return day.value>243?'补水':day.value<33?'消落':day.value<100?'腾库':'退水'
  if(net>0)return day.value<161?'拦洪':'蓄水'
  return '进出平衡'
})
const lift=computed(()=>Math.abs(ship.value.y-(descending.value?13:1.7))*10)
const operation=computed(()=>{
  if(s.progress>=1)return '船舶已通过五级船闸，可以试试反方向。'
  const down=descending.value
  return [
    '驶入闸室后先停船，等船尾完全越过人字门。',
    '关闭船后的闸门，隔开刚驶来的那一侧水域。',
    down?'打开输水廊道，水流向下游较低的一侧，船随水面下降。':'打开输水廊道，高处的水流入本室，船随水面上升。',
    '两侧水面已经齐平。打开船前的人字门，准备移船。'
  ][control.value.action]!
})
const floodTip=computed(()=>floodExplanation(river.value,s.built))
const yearly=computed(()=>annualCycle(autumnLevels[s.condition]))
const day=computed(()=>s.progress*364)
// 阶段按已经过的天数或进度切换，避免日期和百分比四舍五入提前进入下一段。
const today=computed(()=>({...readReservoir(yearly.value,day.value,'day'),date:yearly.value[Math.floor(day.value)]!.date}))
const progressTick=computed(()=>Math.round(s.progress*1000))
// 部分观测日、整点不落在整数刻度上。让自动播放、拖动和点击章节
// 在同一格取同一个精确样本，尤其不要把洪峰日错取成相邻两天之间。
const observationStops=computed(()=>mode.value==='season'?seasonStops.map(d=>d/364):
  mode.value==='flood'?[0,72,108,168,264].map(h=>h/288):undefined)
const measured=computed(()=>mode.value==='season'?today.value:river.value)
const outflow=computed(()=>s.built?measured.value.release:measured.value.incoming)
const compareRates=computed(()=>[measured.value.incoming,mode.value==='season'?today.value.release:readReservoir(withReservoir.value,hour.value,'hour').release])
// 流量差线性变化，积分后水位为二次曲线。相邻两天之间的控制点为前一天末水位。
const yearlyLine=computed(()=>{
  const y=(h:number)=>66-(h-145)*1.7
  return yearly.value.map((_,i)=>{
    const control=i?'Q'+(9+(i-.5)*.77)+' '+y(yearly.value[i-1]!.height)+' ':'M'
    return control+(9+i*.77)+' '+y(readReservoir(yearly.value,i,'day').height)
  }).join(' ')
})
const seasonText=computed(()=>{
  const {net}=today.value
  if(!s.built)return ['江水随来水涨落','没有水库调节，来水直接下泄。观察夏季洪水漫滩和冬季沙洲出露，比较同一天的水位。']
  if(net<0){
    if(day.value>243)return ['枯水期，水从哪里来？','上游来水少，释放汛末存下的水，库水位降低。下游水深增加，有利于航运和沿岸取水。']
    return [day.value<100?'汛前为什么降低水位？':'洪峰过后逐步退水',day.value<100?'水库逐步腾出空间，下泄的水还可供沿江农田春灌。':'出库流量大于入库流量，库水位降低，为下一次洪水腾出空间。']
  }
  if(net>0)return day.value<161?
    ['洪峰到来，水去哪了？','暂时把一部分水留在库中，减小下游洪峰。防洪库容有限，仍要留意下游支流来水。']:
    ['汛末为什么重新蓄水？','洪水风险降低后，部分来水留在库中，为枯水期的供水、通航和发电做准备。']
  return day.value<162?['低水位等待洪水','保持较低的库水位，预留防洪库容。汛前腾库时，下泄的水也能支持下游春灌。']:['高水位储备','水库蓄到较高水位后，进出流量大致平衡。枯水期可以动用这部分储水。']
})
const localText=computed(()=>{
  if(mode.value==='town')return s.built?townPhases[s.stage]!:['保留原来的河谷','保持蓄水前的河道与居民点，没有因水库蓄水而发生的淹没和搬迁。']
  return s.built?sedimentPhases[s.stage]!:['泥沙沿天然河道搬运','保持同样的上游来沙，少了库区拦沙。图中只比较建坝带来的附加变化，天然河道也会冲淤。']
})
const factor=computed(()=>[.56,1,1.47][s.source]!)
const compare=computed(()=>mode.value!=='ship'&&mode.value!=='power')
const downstream=computed(()=>mode.value==='flood'||mode.value==='season')
const isDetail=computed(()=>mode.value==='town'||mode.value==='sediment')
const result=computed<Snapshot>(()=>{
  const q=downstream.value?outflow.value:0
  const level=plainLevel(q)
  const gen=mode.value==='power'
  return {mode:mode.value,ship:ship.value,descending:descending.value,level,load:factor.value,
    up:downstream.value?(measured.value.height-45)/10:gen?(initial.value-45)/10:13,
    down:downstream.value?riverStage(level):gen?2:1.7,
    spill:downstream.value?Math.min(1,Math.max(0,(q-24000)/45000)):0,
    power:gen?flow.value/12000:downstream.value?Math.min(1,q/24000):.48}
})
const graph=(key:'release'|'incoming')=>flood.value.map((v,i)=>(i?'L':'M')+(6+i)+' '+(95-v[key]/1000)).join(' ')
const inflowPath=computed(()=>graph('incoming')),outflowPath=computed(()=>graph('release'))
const wrong=['闸门已开，先让船身完全通过。','船已经就位，先隔开后方水域。','水位还没齐平，暂时不能开门。','水位已经齐平，不用再充水或泄水。']
let scene:ReturnType<typeof mountWater>|undefined
let narrow:MediaQueryList|undefined
function size(){inset.value=narrow?.matches?150:115}
function pause(){playing.value=false}
// 只让播放时钟累加不足一格的余量，模型、字幕和水位共用滑块刻度。
let playhead=0
function seek(p:number){
  playhead=Math.max(0,Math.min(p,1))
  const tick=Math.round(playhead*1000)
  s.progress=observationStops.value?.find(t=>Math.round(t*1000)===tick)??tick/1000
  s.stage=mode.value==='flood'?Math.min(4,[48,108,144,216].filter(h=>hour.value>=h).length):mode.value==='season'?[33,103,162,244].filter(d=>day.value>=d).length:step.value.i
}
function scrub(p:number){floodPreview.value=false;pause();message.value='';seek(p)}
function frame(dt:number){
  const total=mode.value==='ship'?55:mode.value==='season'?36:mode.value==='power'?22:24
  seek(Math.min(limit.value,playhead+dt*speed.value/total))
  if(playhead>=limit.value||s.progress>=limit.value)pause()
}
function play(){
  if(playing.value){pause();return}
  if(s.progress>=1||floodPreview.value)seek(0)
  floodPreview.value=false
  message.value='';limit.value=1;playing.value=true
  if(mode.value==='ship'&&s.view===0)setView(3)
}
function setView(view:number){s.view=view;scene?.refocus()}
function setStep(i:number){
  scrub(observationStops.value?.[i]??(isDetail.value?(i+.85)/5:i/5))
  if(!downstream.value&&!isDetail.value)setView(3)
}
function start(modeName:Mode){
  mode.value=modeName;descending.value=false;s.built=true
  s.source=1;s.condition=modeName==='power'||modeName==='season'?2:0
  scrub(modeName==='flood'?108/288:0)
  floodPreview.value=modeName==='flood'
  setView(modeName==='ship'?0:3)
  nextTick(()=>host.value?.parentElement?.querySelectorAll('.ws-story,.feature-card-content').forEach(el=>{el.scrollTop=0}))
}
function reset(){
  Object.assign(s,defaults());panel.value=true;folded.value=false;speed.value=1
  start('ship')
}
function direction(down:boolean){descending.value=down;scrub(0);setView(3)}
function command(i:number){
  if(s.progress>=1&&i===0){direction(descending.value);return}
  if(i!==control.value.action||s.progress>=1){
    message.value=s.progress>=1?'本次已过坝，请重新通航。':wrong[control.value.action]+' 先选“'+control.value.actions[control.value.action]+'”。'
    return
  }
  message.value=''
  if(s.view===0)setView(3)
  limit.value=step.value.stop;playing.value=true
}
function toggleWorks(active:boolean){pause();s.built=active}
function openHelp(){pause();help.value?.showModal()}
const leader=(l:Label)=>({width:Math.hypot(l.dx,l.dy)+'px',transform:'rotate('+Math.atan2(l.dy,l.dx)+'rad)'})
watch([s,mode,descending,playing],()=>scene?.refresh(),{flush:'sync'})
onMounted(()=>{
  narrow=matchMedia(stackedWaterLayout);size();narrow.addEventListener('change',size)
  try{scene=mountWater(host.value!,createScene(()=>result.value),()=>s,()=>playing.value,frame,a=>{marks.value=a})}
  catch(err){failed.value=true;console.error(err)}
})
onUnmounted(()=>{narrow?.removeEventListener('change',size);scene?.dispose()})
</script>

<template>
  <main class="water-lab gorge-lab">
    <div ref="host" class="ws-world" aria-label="拖动观察三峡枢纽，滚轮缩放"></div>
    <div v-if="failed" class="ws-box ws-error">场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in marks" :key="l.name" class="ws-mark" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="leader(l)"/><span :class="{current:mode==='power'&&s.view===3&&l.stage===s.stage}" :style="{left:l.dx+'px',top:l.dy+'px'}">{{l.name}}</span>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>长江 · 西陵峡</small><h1>长江三峡工程</h1></div>
    </header>
    <nav class="ws-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="openHelp"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside v-mobile-story class="ws-story ws-box" :class="{'tg-hydro':downstream}">
      <template v-if="mode==='ship'">
        <div class="ws-over"><b>{{descending?'下行':'上行'}} · {{stageName}}</b><i/><small>第 {{s.stage+1}} / 5 级</small></div>
        <h2>{{s.progress===0?'船怎样跨过百米落差？':ship.text}}</h2>
        <p>{{step.u>=.78&&s.progress<1?'前门已打开，船可以沿齐平的水面驶出。':operation}}</p>
        <LockCut :ship="ship" :descending="descending"/>
        <div class="ws-key"><span>{{control.action===2?'廊道输水 →':'闸室纵剖面 · 示意'}}</span><b>已{{descending?'下降':'上升'}} {{lift.toFixed(1)}} 米</b></div>
      </template>
      <template v-else-if="mode==='flood'">
        <div class="ws-over"><b>{{s.built?'水库调蓄':'天然河道'}}</b><i/><small>第 {{(hour/24).toFixed(1)}} 天</small></div>
        <h2>{{s.view===3?levelNote(result.level):'同一场洪水，洪峰有多高？'}}</h2>
        <p>{{floodTip}}</p>
        <div class="ws-key"><b>来水</b><b class="tg-orange">下泄</b><span>万立方米 / 秒</span></div>
        <svg viewBox="0 0 300 113" role="img" aria-label="十二天内来水与下泄流量对比">
          <path d="M6 10V95H294M6 55H294M6 15H294" fill="none" stroke="#bdd2dc"/>
          <path :d="inflowPath" stroke="#117ba7" fill="none" stroke-width="3"/>
          <path :d="outflowPath" stroke="#d16b2d" fill="none" stroke-width="3" stroke-dasharray="6 3"/>
          <path :d="'M'+(hour+6)+' 6v89'" stroke="#254661" stroke-dasharray="2 2"/>
          <circle :cx="hour+6" :cy="95-river.release/1000" r="4" fill="#d16b2d"/>
          <text x="6" y="109">0 天</text><text x="266" y="109">12 天</text>
        </svg>
        <div class="ws-key"><span>来水 {{(river.incoming/10000).toFixed(flowDigits)}}</span><b class="tg-orange">下泄 {{(river.release/10000).toFixed(flowDigits)}}</b></div>
      </template>
      <template v-else-if="mode==='season'">
        <div class="ws-over"><b>{{today.date}}</b><i/><small>{{stageName}} · 示意年</small></div>
        <h2>{{seasonText[0]}}</h2>
        <p>{{seasonText[1]}}</p>
        <div class="ws-key"><span>来水 {{Math.round(today.incoming)}}</span><b>下泄 {{Math.round(outflow)}} m³/s</b></div>
        <svg viewBox="0 0 300 94" role="img" aria-label="四月至次年三月的库水位变化" v-if="s.built">
          <path d="M9 15H289M9 66H289" stroke="#94bbce" stroke-dasharray="4 4"/>
          <path :d="yearlyLine+'L289 66H9Z'" fill="#c6e5f4"/>
          <path :d="yearlyLine" fill="none" stroke="#1176aa" stroke-width="2.6"/>
          <path :d="'M'+(9+day*.77)+' 10V70'" stroke="#b36230"/>
          <circle :cx="9+day*.77" :cy="66-(today.height-145)*1.7" r="4" fill="#dd6c22"/>
          <text x="10" y="12">175 m</text><text x="245" y="62">145 m</text>
          <text x="8" y="85">4 月</text><text x="78" y="85">7 月</text><text x="145" y="85">10 月</text><text x="232" y="85">次年 1 月</text>
        </svg>
      </template>
      <template v-else-if="isDetail">
        <div class="ws-over"><b>{{s.built?stageName:'天然河谷'}}</b><i/><small>{{s.built?names[mode]:'无坝对照'}}</small></div>
        <h2>{{localText[0]}}</h2><p>{{localText[1]}}</p>
        <div v-if="mode==='town'" class="tg-trail">
          <span v-for="(label,i) in stations.town" :class="{on:(s.built?s.stage:0)===i}" :key="label">{{label}}</span>
        </div>
        <div v-else class="ws-key"><span>上游来沙</span><b>{{s.built?'库区留沙 + 下泄泥沙':'沿天然河道下移'}}</b></div>
      </template>
      <template v-else>
        <div class="ws-over"><b>{{stageName}}</b><i/><small>能量转化</small></div>
        <h2>{{principles[s.stage]!.title}}</h2>
        <p>{{flow?principles[s.stage]!.body:'机组进水关闭。即使上下游有水位差，没有水流推动转轮，也无法持续发电。'}}</p>
        <div class="ws-meter"><div>水位差<b>{{initial-65}} m</b></div><div>估算功率<b>{{watts}} MW</b></div></div>
        <p>水的势能 → 机械能 → 电能</p>
      </template>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="三峡枢纽" :initial-top="92" :initial-right="22" :min-width="240" :min-height="210" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="m in modes" :key="m" :aria-pressed="mode===m" @click="start(m)">{{names[m]}}</button></div>
        <template v-if="mode==='ship'">
          <div class="ws-caption">航行方向 <small>切换后从头开始</small></div>
          <div class="ws-row"><button v-for="(d,i) in ['上行 · 充水','下行 · 泄水']" :key="d" :aria-pressed="descending===!!i" @click="direction(!!i)">{{d}}</button></div>
          <div class="ws-caption">我来操作 <small>按顺序选下一步</small></div>
          <div class="ws-grid tg-actions">
            <button v-for="(a,i) in control.actions" :key="i" :disabled="playing" @click="command(i)">{{a}}</button>
          </div>
          <p class="tg-hint" role="status" :class="{warn:message}">{{message||(playing?ship.text:s.progress===1?'已通过五级船闸。':'下一步 · '+control.actions[control.action])}}</p>
          <div class="ws-caption">五级船闸 <small>点选闸室近看</small></div>
          <div class="ws-row tg-gates"><button v-for="(a,i) in stageNames" :key="a" :aria-label="'前往第'+a" :aria-pressed="s.stage===i" @click="setStep(i)">{{a[0]}}</button></div>
          <p>上游第一闸室，下游第五闸室。船从{{descending?'上游往下游走，水从闸室排向低处。':'下游往上游走，水从高处流入闸室。'}}</p>
        </template>
        <template v-else>
          <div v-if="compare" class="ws-row tg-works"><button v-for="(a,i) in ['有大坝','无大坝']" :key="a" :aria-pressed="s.built===!i" @click="toggleWorks(!i)">{{a}}</button></div>
          <template v-if="s.built&&(mode==='flood'||mode==='power')">
            <div class="ws-caption">{{mode==='flood'?'起始库水位':'上游水位'}}<small>米</small></div>
            <div class="ws-row"><button v-for="(l,i) in levels" :key="l" :aria-pressed="s.condition===i" @click="s.condition=i">{{l}} m</button></div>
          </template>
          <template v-if="mode==='flood'">
            <div class="ws-caption">来水洪峰 <small>万立方米 / 秒</small></div>
            <div class="ws-row"><button v-for="(q,i) in peaks" :key="q" :aria-pressed="s.source===i" @click="s.source=i">{{q/10000}}</button></div>
            <div v-if="s.built" class="ws-key"><span>当前库水位</span><b>{{levelReading(river.height,175,initial)}} 米</b></div>
            <div v-if="s.built" class="ws-key"><span>剩余防洪库容</span><b>{{spaceReading(river.free)}} 亿立方米</b></div>
            <div class="tg-hint">下泄峰值 {{(peakOut/10000).toFixed(2)}} 万立方米 / 秒</div>
            <p v-if="s.built">固定来水，改变起始库水位，比较下泄峰值。高水位迎洪仅作假设对照。</p>
            <p v-else>先观察天然洪峰。切回有大坝，比较同一场洪水下的下泄峰值。</p>
            <small>课堂假设情景，洪水过程与调度规则均为示意。</small>
          </template>
          <template v-else-if="mode==='season'">
            <div class="ws-caption">观察时段<small>4 月至次年 3 月</small></div>
            <div class="ws-row tg-dates"><button v-for="(dayName,i) in seasons" :key="dayName" :aria-pressed="s.stage===i" @click="setStep(i)">{{dayName}}</button></div>
            <template v-if="s.built">
              <div class="ws-caption">秋季蓄水目标<small>对照实验 · 米</small></div>
              <div class="ws-row tg-annual"><button v-for="(l,i) in autumnLevels" :key="l" :aria-pressed="s.condition===i" @click="s.condition=i">{{l}} m</button></div>
            </template>
            <div class="ws-key"><span>库水位</span><b>{{s.built?levelReading(today.height,autumnLevels[s.condition])+' 米':'无水库'}}</b></div>
            <div class="tg-hint">{{!s.built?'天然来水直接下泄':today.net<0?'动用蓄水':today.net>0?'拦蓄来水':'流入流出平衡'}}<span v-if="s.built&&today.net"> {{Math.abs(today.net)}} m³/s</span></div>
            <p>{{!s.built?'观察水位随来水涨落。切回有大坝，对比同一天的村镇和取水口。':s.stage===4?'固定当天来水，改变秋季蓄水目标。比较水尺和取水口，哪种情景能多补水？':'对比汛期的滩田与枯水期的沙洲。再试试秋季少蓄水，冬季还能补多少？'}}</p>
          </template>
          <template v-else-if="mode==='town'">
            <div class="ws-caption">对照河岸<small>移民安置示意</small></div>
            <p v-if="s.built">从老街走到新镇，留意哪些土地会在蓄水后消失。</p>
            <p v-else>时间轴标出有坝方案的阶段。比较同一时期老街的位置和河面高度。</p>
            <div class="tg-hint">{{s.built?'先选址、建镇、搬迁，清理旧址后蓄水。':'未建水库，老街和低处农田仍在。'}}</div>
            <p>再想一想，迁到高地后，居民怎样到达江边？原先靠种地生活的人还需要哪些支持？</p>
          </template>
          <template v-else-if="mode==='sediment'">
            <div class="ws-caption">上游来沙<small>相对量</small></div>
            <div class="ws-row"><button v-for="(a,i) in ['偏少','适中','偏多']" :key="a" :aria-pressed="s.source===i" @click="s.source=i">{{a}}</button></div>
            <div class="tg-hint">{{s.built?'比较坝前淤积与坝下冲刷。':'观察泥沙沿天然河床向下游移动。'}}</div>
            <p v-if="s.built">拖动时间轴，比较床面与原河床线。哪些颗粒留在库区，哪些随水离开？</p>
            <p v-else>时间轴标出有坝方案的阶段。无坝时只演示天然输沙，省略自然冲淤。</p>
            <small>纵向放大，重点展示可能的冲淤趋势。实际河段还受支流来沙和河床性质影响。</small>
          </template>
          <template v-else>
            <div class="ws-caption">通过机组的流量 <small>立方米 / 秒</small></div>
            <div class="ws-row"><button v-for="(q,i) in discharge" :key="q" :aria-pressed="s.source===i" @click="s.source=i">{{q}}</button></div>
            <div class="tg-hint">估算功率 {{watts}} 兆瓦</div>
            <p>先固定流量，改变上游水位。再固定水位，关闭进水，观察转轮和发电功率。</p>
            <small>下游水位固定为 65 米，效率按 90% 估算，忽略水头损失。流量为参与演示的机组合计值。</small>
          </template>
          <div class="tg-reach" v-if="downstream">
            <div class="ws-caption">下游河段<small>同一天 · 相同来水</small></div>
            <div v-for="(q,i) in compareRates" :key="i" class="tg-bar" :class="{on:s.built===!!i}">
              <span>{{i?'有坝':'无坝'}}</span><i><b :style="{width:Math.max(2,100*q/Math.max(...compareRates))+'%'}"/></i><strong>{{Math.round(q)}}</strong>
            </div>
            <small>单位 m³/s。坝下村镇与大坝的距离已压缩，未计支流与沿程调蓄。</small>
          </div>
        </template>
        <div class="ws-flags">
          <button :aria-pressed="s.labels" @click="s.labels=!s.labels"><i/>场景标注</button>
          <button :aria-pressed="s.motion" @click="s.motion=!s.motion"><i/>水流动效</button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box"><button v-for="(v,i) in views" :key="v" :aria-pressed="s.view===[0,1,3,4][i]" @click="setView(i>=2?i+1:i)"><Icon :name="['eye','top','walk','section'][i]!" :size="16"/>{{v}}</button></nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" @click="play"><Icon :name="playing?'pause':'play'" :size="15"/>{{playing?'暂停':floodPreview?'从头演示':s.progress>=1?'重播':s.progress>0?'继续':mode==='ship'?'自动过闸':'播放'}}</button>
      <div class="ws-time">
        <div><strong>{{stageName}} · {{progressTick/10}}%</strong><small>{{mode==='ship'?(descending?'下行':'上行'):names[mode]}}</small></div>
        <input type="range" min="0" max="1000" aria-label="演示进度" :value="progressTick" :style="{'--done':s.progress*100+'%'}" @input="scrub(($event.target as HTMLInputElement).valueAsNumber/1000)">
        <div><button v-for="(a,i) in stageNames" :key="a" :aria-pressed="s.stage===i" @click="setStep(i)">{{a}}</button></div>
      </div>
      <button aria-label="切换速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>中国地理 · 长江的开发与治理</small>
      <h2>高峡平湖，船怎样过坝？</h2>
      <p>三峡工程位于湖北宜昌长江西陵峡河段。双线五级船闸绕过拦江大坝，每线五个闸室、六道人字门。本课展示五级运行的情景，实际运行级数受水位等条件影响。另有垂直升船机可供符合条件的船舶过坝。</p>
      <h3>过闸时看哪里？</h3>
      <p>点“自动过闸”跟船看，或自己选择移船、关门、充水或泄水、开门。闸门关闭时，水通过输水廊道流动。上下游水位分别取 175 米和 62 米，简化为五次等高升降。时间、船型和地形比例均作了教学调整。</p>
      <h3>为什么汛前要腾出库容？</h3>
      <p>比较同一场洪水。模型把 145 米汛限水位至 175 米正常蓄水位之间的 221.5 亿立方米防洪库容作线性换算，以每秒 3.5 万立方米为假设控泄目标。按当前流量差估算，剩余库容不足以再拦蓄半天时逐步增泄，库满后全部来水下泄。退水时逐步放出暂存水量，12 天演示结束时仍可能留有部分洪水。无坝情景忽略河道调蓄。实际调度需综合流域雨情、水情和防洪要求。</p>
      <h3>枯水期的水从哪里来？</h3>
      <p>按示意年的每日来水与蓄水量变化推算下泄流量。秋季来水的一部分储存在水库，枯水期释放，可以改善下游取水和航运。改变秋季蓄水目标时，示意年按比例调整汛前和枯水期的可用库容，保持来水相同。实际蓄放水时间和幅度由流域水情决定。</p>
      <h3>建坝还改变了什么？</h3>
      <p>库区水位抬高，原有低地和居民点可能被淹，需提前安置居民。库区拦沙也会改变下游冲淤。下游村镇及水尺、库区聚落、泥沙纵剖面都是教学示意，不能据此判定某地是否会受淹。</p>
      <h3>怎样估算发电功率？</h3>
      <p>功率约为水的密度 × 重力加速度 × 过机流量 × 水位差 × 效率。注意区分通过水轮机的流量和直接从泄洪孔排出的流量。</p>
    </dialog>
  </main>
</template>
