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
import {modes,layers,available,routes,questions,partition,phases,stationIndex,stationProgress,
  type Mode,type Layer,type CycleFrame} from './model'
import {watershed} from './scene'
import './style.css'

const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>()
const panel=ref(true),folded=ref(false),failed=ref(false)
const guideCard=useGuidePosition(panel,92,150,stackedWaterLayout)
const inset=ref(115),marks=shallowRef<Label[]>([])
let scene:ReturnType<typeof mountWater>|undefined,narrow:MediaQueryList|undefined
function size(){inset.value=narrow?.matches?150:115}
const s=reactive<WaterState>({view:0,stage:routes.seaLand.length-1,progress:1,built:false,source:1,condition:0,labels:true,motion:true,detail:false})
const mode=ref<Mode>('seaLand'), tab=ref(0), playing=ref(false), speed=ref(1)
const tabs=['循环路径','图层','探究题']
const views=['流域全景','俯瞰水系','近看过程','地下剖面']
const rain=computed(()=>[.6,1,1.4][s.source]!)
const urban=computed(()=>mode.value==='urbanCompare'&&s.built)
const routesHere=computed(()=>routes[mode.value])
const stop=computed(()=>routesHere.value[s.stage]!)
const shown=computed(()=>available(mode.value))
const enabled=reactive(Object.fromEntries(Object.keys(layers).map(k=>[k,true])) as Record<Layer,boolean>)
const budget=computed(()=>partition(urban.value,rain.value))
const question=ref(0),answer=ref(-1)
const task=computed(()=>questions[question.value]!)
const phase=computed(()=>phases(mode.value,s.progress,enabled))
const frame=computed<CycleFrame>(()=>({
  mode:mode.value,urban:urban.value,progress:s.progress,time:0,rain:rain.value,heat:1,phase:phase.value,
}))
const inSection=computed(()=>s.view===3)
const hiddenHint=computed(()=>{
  const hidden=shown.value.filter(k=>!enabled[k])
  if(!hidden.length)return ''
  const focus=stop.value.active.length?stop.value.active:shown.value
  const off=focus.filter(k=>!enabled[k]&&(inSection.value
    ?k==='infiltration'||k==='groundwater'||k==='runoff'
    :k!=='groundwater'))
  const what=off.length?off.slice(0,2).map(k=>layers[k]).join('、')+(off.length>2?'等':''):hidden.length+' 个图层'
  return '已隐藏'+what+'，请在“图层”中恢复'
})
const canCut=computed(()=>mode.value!=='ocean'&&(!stop.value.active.length||
  stop.value.active.includes('infiltration')||stop.value.active.includes('groundwater')))
const sectionStory=computed(()=>inSection.value&&canCut.value)
const sectionTitle=computed(()=>mode.value==='seaLand'?'地表和地下的水怎样入海？':
  mode.value==='urbanCompare'?'同样的雨，哪里下渗更多？':'雨水渗入地下后去了哪里？')
const explanation=computed(()=>{
  const town=mode.value==='urbanCompare'
  if(sectionStory.value){
    if(town)return urban.value
      ?'楼房、道路占地多，雨水更多沿路汇流，渗入土层的水减少。已有地下水仍在缓慢流动。'
      :'村庄周围的农田、草地能让更多雨水下渗。部分水继续向下，补给地下水。'
    if(mode.value==='land')return '部分雨水留在土壤中，供植物吸收。另一部分继续下渗，补给地下水。浅色箭头表示地下径流。'
    return '沿河道看地表径流入海。再看含水层，地下水可穿过海床入海，也可先补给河流。'
  }
  if(town){
    switch(stop.value.name){
      case '降水':return urban.value?'相同强度、相同历时的雨落在屋顶、道路和少量绿地上。观察雨水在哪里汇集。':'同一场雨落在村庄、农田和林地上。部分水被枝叶截留，余下的雨水到达地面。'
      case '汇流':return urban.value
        ?`屋顶和硬化路面增多，雨水更快汇入河道。同一场雨，地表径流从乡村的 ${partition(false,rain.value).runoff} 份增至 ${budget.value.runoff} 份。`
        :'农田和草地能让雨水下渗，地表水沿田间低处缓慢汇入河流。切换到城市，看看水路怎样变。'
      case '全程':return urban.value
        ?'农田变成街区，地表径流增多，下渗减少。绿地减少也使本例中地表蒸发和植物蒸腾减弱。'
        :'村庄周围有大片农田和草地。与同一场雨下的城市相比，乡村下渗较多，地表径流较少。'
      case '蒸散':return urban.value?'绿地减少，地表蓄水也少了。在相同天气且没有额外灌溉时，地表蒸发和植物蒸腾通常减弱。':'雨后湿润的农田和河面向大气蒸发水分。树木吸收的水分也会从叶片散出。'
    }
  }
  return stop.value.body
})
const rainHint=computed(()=>phase.value.precipitation||phase.value.infiltration||phase.value.runoff
  ?'同一时段对比':'在降水环节观察')
const stepHints:Record<string,string>={
  蒸发:'海面吸热',蒸散:'水面与植被',输送:'随风移动',成云:'冷却凝结',降水:'水滴下落',
  入地:'看地下剖面',汇流:'沿地表入河',回海:'河流与地下水',全程:'连起各环节',
}
let elapsed=0
function view(i:number){
  s.view=i
  scene?.refocus()
}
function follow(){
  if(!s.detail)return
  const step=stop.value.name
  view(step==='全程'?0:step==='入地'||step==='回海'?3:2)
}
function update(t:number){
  s.progress=Math.max(0,Math.min(1,Math.round(t*1000)/1000))
  const i=stationIndex(mode.value,s.progress)
  if(s.stage!==i){
    s.stage=i
    if(s.detail)follow()
    else if(inSection.value&&!canCut.value)view(0)
  }
}
function seek(t:number){
  playing.value=false
  update(t)
}
function visit(i:number){
  const same=s.stage===i
  seek(stationProgress(mode.value,i))
  // 显式点选时恢复取景，包括手动转动后再点同一站。连续播放和拖动进度保留手动镜头。
  if(s.detail){
    if(same)follow()
  }else if(stop.value.name==='入地')view(3)
  else if(stop.value.name==='全程'||(inSection.value&&stop.value.name!=='回海'))view(0)
  else scene?.refocus()
}
function switchMode(k:Mode){
  mode.value=k
  playing.value=false
  // 对比时先看同一场降水的汇流，避开蒸散轨迹与雨幕交错。
  s.stage=k==='urbanCompare'?routes[k].findIndex(a=>a.name==='汇流'):routes[k].length-1
  s.progress=stationProgress(k,s.stage);s.motion=true
  view(k==='urbanCompare'?2:0)
}
function play(){
  if(playing.value){playing.value=false;s.motion=false;return}
  if(s.progress===1){view(0);update(0)}
  else if(s.detail)follow()
  elapsed=s.progress
  s.motion=playing.value=true
}
function step(dt:number){
  elapsed+=dt*speed.value/(4*(routesHere.value.length-1))
  update(elapsed)
  if(s.progress===1)playing.value=false
}
function selectView(i:number){
  s.detail=false
  if(i===3&&!canCut.value){
    const station=routesHere.value.findIndex(a=>a.name==='入地')
    if(station>=0)seek(stationProgress(mode.value,station))
  }
  view(i)
}
function showAll(){for(const k of Object.keys(layers) as Layer[])enabled[k]=true}
function ask(i:number){
  question.value=i;answer.value=-1
  showAll();s.source=1;s.built=i===2;s.detail=false
  switchMode(task.value.mode)
}
let saved: {mode:Mode,state:WaterState,layers:Record<Layer,boolean>,speed:number}|undefined
function chooseTab(i:number){
  if(tab.value===i)return
  if(i===2){
    saved={mode:mode.value,state:{...s},layers:{...enabled},speed:speed.value}
    ask(0)
  }else if(saved){
    mode.value=saved.mode;speed.value=saved.speed
    Object.assign(s,saved.state);Object.assign(enabled,saved.layers)
    saved=undefined;playing.value=false;scene?.refocus()
  }
  tab.value=i
}
function reset(){
  saved=undefined;tab.value=question.value=0;answer.value=-1
  s.source=speed.value=1;s.built=s.detail=folded.value=false;s.labels=panel.value=true
  showAll();switchMode('seaLand')
}
let resumeAfterHelp=false
function openHelp(){
  resumeAfterHelp=playing.value
  playing.value=false
  help.value?.showModal()
}
function closeHelp(){
  playing.value=resumeAfterHelp
  resumeAfterHelp=false
}
const leader=(l:Label)=>({width:Math.hypot(l.dx,l.dy)+'px',transform:'rotate('+Math.atan2(l.dy,l.dx)+'rad)'})
watch([s,frame,playing],()=>scene?.refresh(),{flush:'sync'})
onMounted(()=>{
  narrow=matchMedia(stackedWaterLayout);size();narrow.addEventListener('change',size)
  try{scene=mountWater(host.value!,watershed(()=>frame.value),()=>s,()=>playing.value,step,a=>{marks.value=a})}
  catch(err){failed.value=true;console.error(err)}
})
onUnmounted(()=>{narrow?.removeEventListener('change',size);scene?.dispose()})
</script>

<template>
  <main class="water-lab wc-lab">
    <div ref="host" class="ws-world" aria-label="拖动观察水循环，滚轮缩放"></div>
    <div v-if="failed" class="ws-box ws-error">场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in marks" :key="l.name" class="ws-mark" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="leader(l)"/><span :class="{active:s.stage===l.stage}" :style="{left:l.dx+'px',top:l.dy+'px'}">{{l.name}}</span>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>海洋 · 大气 · 陆地</small><h1>水循环</h1></div>
    </header>
    <nav class="ws-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="openHelp"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside v-mobile-story class="ws-story ws-box">
      <div class="ws-over"><b>{{modes[mode]}}</b><i/><small>{{inSection?'地下剖面':stop.name==='全程'?'全程观察':stop.name}}</small></div>
      <h2>{{sectionStory?sectionTitle:stop.title}}</h2>
      <p>{{explanation}}</p>
      <template v-if="mode==='urbanCompare'">
        <div class="ws-key"><b>{{urban?'城镇化后 · 城市':'城镇化前 · 乡村'}}</b><span>每场雨按 100 份示意</span></div>
        <div class="wc-strip"><i :style="{width:budget.runoff+'%'}"/><i :style="{width:budget.infiltration+'%'}"/><i :style="{width:budget.held+'%'}"/></div>
        <div class="wc-budget"><span>地表径流 {{budget.runoff}}</span><span>下渗 {{budget.infiltration}}</span><span>截留暂存 {{budget.held}}</span></div>
      </template>
      <div v-else class="wc-legend" :class="{'wc-below':inSection}">
        <template v-if="inSection">
          <span v-if="phase.infiltration"><i/>下渗</span><span v-if="phase.runoff"><i class="wc-surface"/>地表径流</span>
          <span v-if="phase.groundwater"><i class="wc-deep"/>地下径流</span>
        </template>
        <template v-else>
          <span :class="{'wc-dim':!phase.evaporation&&!phase.transpiration}"><i class="wc-vapor"/>{{mode==='land'?'蒸发与蒸腾':'蒸发'}}</span>
          <span :class="{'wc-dim':!phase.transport}"><i class="wc-wind"/>水汽输送</span>
          <span :class="{'wc-dim':!phase.precipitation&&!phase.runoff}"><i class="wc-water"/>{{mode==='ocean'?'降水':'降水与径流'}}</span>
        </template>
      </div>
      <small v-if="hiddenHint" class="wc-alert">{{hiddenHint}}</small>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="水循环实验室" :initial-top="92" :initial-right="22" :min-width="246" :min-height="200" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="(a,i) in tabs" :key="a" :aria-pressed="tab===i" @click="chooseTab(i)">{{a}}</button></div>
        <template v-if="tab===0">
          <div class="ws-grid wc-modes">
            <button v-for="(name,k) in modes" :key="k" :aria-pressed="mode===k" @click="switchMode(k)">{{name}}</button>
          </div>
          <div v-if="mode==='urbanCompare'" class="ws-row wc-land">
            <button v-for="(a,i) in ['城镇化前','城镇化后']" :key="a" :aria-pressed="urban===!!i" @click="s.built=!!i">{{a}}</button>
          </div>
          <div class="ws-caption">降雨强度<small>{{rainHint}}</small></div>
          <div class="ws-row wc-rain">
            <button v-for="(a,i) in ['小雨','中雨','大雨']" :key="a" :aria-pressed="s.source===i" @click="s.source=i">{{a}}</button>
          </div>
          <div class="ws-caption">沿途观察<small>点选环节定位</small></div>
          <div class="wc-steps">
            <button v-for="(a,i) in routesHere" :key="a.name" :aria-pressed="s.stage===i" @click="visit(i)">
              <span>0{{i+1}}</span><b>{{a.name}}</b><small>{{stepHints[a.name]}}</small>
            </button>
          </div>
        </template>
        <template v-else-if="tab===1">
          <div class="ws-caption">过程图层<small>{{modes[mode]}}</small></div>
          <div class="ws-grid wc-layers">
            <button v-for="k in shown" :key="k" :aria-pressed="enabled[k]" @click="enabled[k]=!enabled[k]"><i :class="enabled[k] && (k==='transport'?'wc-wind':k==='evaporation'||k==='transpiration'?'wc-vapor':'')"/>{{layers[k]}}</button>
          </div>
          <p>开关只控制显示。分步演示时仅显示相关过程。观察地下径流请切到地下剖面。剖面聚焦地表与地下，暂时隐去水汽和云。</p>
        </template>
        <template v-else>
          <div class="ws-row wc-questions">
            <button v-for="(a,i) in questions" :key="a.q" :aria-pressed="i===question" @click="ask(i)">问题 {{i+1}}</button>
          </div>
          <h3>{{task.q}}</h3>
          <div class="ws-answers"><button v-for="(a,i) in task.options" :key="a" :aria-pressed="answer===i" @click="answer=i">{{a}}</button></div>
          <p aria-live="polite">{{answer<0?'先观察场景中的水路，再选择答案。':answer===task.key?'答对了。'+task.why:'再看一看水从哪里来，流向哪里。'}}</p>
        </template>
        <div class="ws-flags">
          <button role="switch" :aria-checked="s.labels" :aria-pressed="s.labels" @click="s.labels=!s.labels"><i/>场景标注</button>
          <button role="switch" :aria-checked="s.detail" :aria-pressed="s.detail" @click="s.detail=!s.detail;follow()"><i/>跟随观察</button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box">
      <button v-for="(v,i) in views.slice(0,mode==='ocean'?3:4)" :key="i" :aria-label="v" :aria-pressed="s.view===i" @click="selectView(i)">
        <Icon :name="['eye','top','walk','section'][i]!" :size="16"/><span>{{v}}</span>
      </button>
    </nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" @click="play"><Icon :name="playing?'pause':'play'" :size="15"/>{{playing?'暂停':s.progress===1?'演示循环':s.progress>0?'继续':'开始演示'}}</button>
      <div class="ws-time">
        <div><strong>{{stop.name}} · {{+(s.progress*100).toFixed(1)}}%</strong><small>过程示意 · 自然界中多个环节可同时发生</small></div>
        <input type="range" min="0" max="1000" aria-label="演示进度" :value="Math.round(s.progress*1000)" :style="{'--done':s.progress*100+'%'}" @input="seek(($event.target as HTMLInputElement).valueAsNumber/1000)">
        <div><button v-for="(a,i) in routesHere" :key="a.name" :aria-pressed="s.stage===i" @click="visit(i)">{{a.name}}</button></div>
      </div>
      <button aria-label="切换速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box" @close="closeHelp">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>自然地理 · 地球上的水</small>
      <h2>一滴水只有一条回程路吗？</h2>
      <p>太阳辐射为蒸发等过程提供能量。水在重力作用下由高处向低处汇流。教材按水汽来源和降水落点区分海陆间循环、陆地内循环和海上内循环（也称海洋内循环）。</p>
      <h3>怎样观察？</h3>
      <p>切换循环类型，对比水汽来源和降水落点。金色光迹表示蒸发或植物蒸腾，紫色光迹表示风输送水汽。水汽本身不可见。各环节可以同时发生，演示时间不能用来比较实际流速。</p>
      <p>点选“入地”观察剖面。深蓝箭头表示下渗。海陆间循环中，浅色箭头沿含水层向海移动，黄色箭头穿过海床。蓝绿色表示含水层中充满水的部分，水主要沿土壤或岩石的孔隙、裂隙流动。图中箭头只示意方向。</p>
      <h3>为什么要保持相同的降雨条件？</h3>
      <p>本例用村庄、农田与城市街区作对照。同一档降雨下，雨量、历时、地形和土壤基底保持一致。按每场雨 100 份，示意最初的地表汇流、下渗和截留暂存。后续蒸散与地下排泄不重复计入。分配比例为教学假设。不同雨强的每一份水量不同，下渗占比变小不代表下渗水量减少。城市是否积水还取决于地势、排水能力和绿化等因素。</p>
      <p>教材依据为中国地图出版社、中华地图学社《地理》必修第一册第 71 页，图 3-7 与图 3-8。图中的地表蒸发和植物蒸腾可在“蒸散”环节对比。</p>
      <a href="https://www.usgs.gov/water-science-school/science/surface-runoff-and-water-cycle" target="_blank" rel="noopener noreferrer">水循环与地表径流 · USGS ↗</a>
    </dialog>
  </main>
</template>
