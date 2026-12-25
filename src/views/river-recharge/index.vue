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
import {atMonth,baseline,colors,hydrograph,message,names,sources,visits,visual,type Sample} from './model'
import type {Focus,Source} from './visual'
import {basin} from './scene'
import Hydrograph from './Hydrograph.vue'
import './style.css'

const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>()
const panel=ref(true),folded=ref(false),failed=ref(false)
const guideCard=useGuidePosition(panel,92,150,stackedWaterLayout)
const inset=ref(115),marks=shallowRef<Label[]>([])
const s=reactive<WaterState>({view:0,source:1,condition:0,stage:0,progress:3/11,built:true,labels:true,motion:true,detail:true})
const playing=ref(false),speed=ref(1),tab=ref(0),focus=ref<Focus>('all')
const settings=reactive(baseline())
const graph=computed(()=>hydrograph(settings))
// 播放时保留连续进度，取样时与时间轴、曲线拖动共用 0.01 月的步长。
const sample=computed(()=>atMonth(graph.value,1+Math.round(1100*s.progress)/100))
const month=computed(()=>Math.round(sample.value.month))
const readingMonth=computed(()=>{
  const m=sample.value.month
  return Number.isInteger(m)?m+' 月':Math.floor(m)+' → '+Math.ceil(m)+' 月'
})
const checkpoint=shallowRef<Sample[]>()
const reference=computed(()=>checkpoint.value&&atMonth(checkpoint.value,sample.value.month))
const reading=computed(()=>message(sample.value,focus.value,settings.active))
const state=computed(()=>({...visual(sample.value,focus.value,s.motion),active:settings.active}))
const views=[{id:0,name:'流域全景',icon:'eye'},{id:1,name:'俯瞰水系',icon:'top'},{id:3,name:'河谷近看',icon:'walk'}]
const puzzles=[
  {q:'四月比三月暖，降水只略有增加。哪种补给贡献最大？',opts:['雨水','季节性积雪融水','冰川融水'],key:1,m:4,why:'越冬积雪在春季集中融化，四月积雪融水多于雨水和冰川融水。'},
  {q:'七月，加入湖泊调蓄后，下游月均流量会怎样变化？',opts:['降低','不变','升高'],key:0,m:7,why:'七月部分河水流入湖泊，下游月均流量降低。入秋后，湖泊又向河道回补。'},
  {q:'一月降水主要是雪。除了湖泊回补，哪种水还在持续入河？',opts:['冰川融水','直接雨水径流','地下水'],key:2,m:1,why:'含水层储存了前期入渗的水，冬季仍可缓慢排入河道。'}
]
const quiz=ref(0),answer=ref(-1)
const puzzle=computed(()=>puzzles[quiz.value]!)
let scene:ReturnType<typeof mountWater>|undefined
let narrow:MediaQueryList|undefined
function size(){inset.value=narrow?.matches?150:115}
function pause(){playing.value=false}
function seek(m:number){pause();s.progress=(m-1)/11}
function frame(dt:number){
  s.progress=Math.min(1,s.progress+dt*speed.value/22)
  if(s.progress>=1)pause()
}
function play(){
  if(playing.value)return pause()
  if(s.progress>=1)s.progress=0
  playing.value=true
}
function view(id=0,f:Focus='all'){s.view=id;focus.value=f;scene?.refocus()}
function observe(key:Source){
  if(focus.value===key){view();return}
  seek(visits[key]);view(0,key)
}
function restore(){pause();Object.assign(settings,baseline())}
function ask(i:number){
  restore();quiz.value=i;answer.value=-1
  seek(puzzle.value.m);view()
}
function snapshot(){
  return {settings:{...settings,active:{...settings.active}},progress:s.progress,view:s.view,focus:focus.value}
}
let experiment=snapshot()
function switchTab(i:number){
  if(i===tab.value)return
  if(i===2){
    experiment=snapshot()
    ask(0)
  }else if(tab.value===2){
    pause()
    Object.assign(settings,experiment.settings)
    s.progress=experiment.progress
    view(experiment.view,experiment.focus)
  }
  tab.value=i
}
function reset(){
  restore();seek(4);tab.value=0;checkpoint.value=undefined;view()
  speed.value=1;folded.value=false;panel.value=true;s.labels=s.motion=true
}
function openHelp(){pause();help.value?.showModal()}
const shown=(q:number)=>Math.abs(q)<.05?'0.0':q.toFixed(1)
const signed=(q:number)=>(q>=.05?'+':'')+shown(q)
const leader=(l:Label)=>({width:Math.hypot(l.dx,l.dy)+'px',transform:'rotate('+Math.atan2(l.dy,l.dx)+'rad)'})
watch([s,state,playing],()=>scene?.refresh(),{flush:'sync'})
onMounted(()=>{
  narrow=matchMedia(stackedWaterLayout);size();narrow.addEventListener('change',size)
  try{scene=mountWater(host.value!,basin(()=>state.value),()=>s,()=>playing.value,frame,a=>{marks.value=a})}
  catch(err){failed.value=true;console.error(err)}
})
onUnmounted(()=>{narrow?.removeEventListener('change',size);scene?.dispose()})
</script>

<template>
  <main class="water-lab recharge-lab">
    <div ref="host" class="ws-world" aria-label="拖动观察河流补给，滚轮缩放"></div>
    <div v-if="failed" class="ws-box ws-error">场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in marks" :key="l.name" class="ws-mark" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="leader(l)"/><span :style="{left:l.dx+'px',top:l.dy+'px'}">{{l.name}}</span>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>陆地水体 · 补给与径流</small><h1>河流补给与流量的季节变化</h1></div>
    </header>
    <nav class="ws-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="openHelp"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside v-mobile-story class="ws-story ws-box">
      <div class="ws-over"><b>{{readingMonth}}</b><i/><small>气温 {{shown(sample.temperature)}} ℃ · 降水 {{Math.round(sample.precip)}} mm</small></div>
      <h2>{{tab===2?'从流量曲线寻找证据':reading[0]}}</h2>
      <p v-if="tab!==2">{{reading[1]}}</p>
      <div class="rr-reading">断面流量 <strong>{{shown(sample.flow)}}</strong> m³/s</div>
      <Hydrograph :series="graph" :other="tab===2?undefined:checkpoint" :s="sample" @seek="seek"/>
      <div class="ws-key"><b>月均流量 · m³/s</b><span v-if="tab!==2&&reference" class="rr-diff">比虚线 {{signed(sample.flow-reference.flow)}}</span><span v-else>横轴为月份</span></div>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="流域实验室" :initial-top="92" :initial-right="22" :min-width="266" :min-height="210" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="(a,i) in ['水源追踪','调节条件','读图挑战']" :key="a" :aria-pressed="tab===i" @click="switchTab(i)">{{a}}</button></div>
        <template v-if="tab===0">
          <div class="ws-caption">点击追踪水源 <small>代表月份 · m³/s</small></div>
          <button v-for="k in sources" :key="k" class="ws-station" :aria-label="names[k]" :aria-pressed="focus===k" @click="observe(k)">
            <i class="rr-dot" :style="{background:colors[k]}"/>{{names[k]}}<b>{{!settings.active[k]?'已关闭':k==='lake'?signed(sample[k]):shown(sample[k])}}</b>↗
          </button>
          <p>河湖交换的正值表示湖水入河，负值表示河水入湖。点击同一水源可回到全景。</p>
        </template>
        <template v-else-if="tab===1">
          <label for="rr-temp" class="ws-caption">气温变化 <b>{{settings.temp}} ℃</b></label>
          <input id="rr-temp" aria-label="气温变化" type="range" step="1" min="-4" max="4" v-model.number="settings.temp" @input="pause">
          <label for="rr-wet" class="ws-caption">降水量 <b>基准年的 {{settings.precip}}%</b></label>
          <input id="rr-wet" aria-label="降水量" type="range" step="5" min="40" max="160" v-model.number="settings.precip" @input="pause">
          <div class="ws-caption">计入流量的路径 <small>可逐项排除</small></div>
          <div class="ws-flags"><button v-for="k in sources" :key="k" role="switch" :aria-checked="settings.active[k]" :aria-pressed="settings.active[k]" @click="pause();settings.active[k]=!settings.active[k]"><i/>{{names[k]}}</button></div>
          <div class="ws-row"><button @click="checkpoint=graph">{{checkpoint?'更新对照':'保留对照'}}</button><button v-if="checkpoint" @click="checkpoint=undefined">清除对照</button><button @click="restore">恢复条件</button></div>
          <p>先保留当前曲线，再单独改变一项，比较峰值和出现月份。</p>
        </template>
        <template v-else>
          <div class="ws-caption">基准年 · 第 {{quiz+1}} / 3 题 <small>退出后恢复实验条件</small></div>
          <h3>{{puzzle.q}}</h3>
          <button v-for="(o,i) in puzzle.opts" :key="o" :aria-pressed="answer===i" class="ws-station" @click="answer=i">{{o}}</button>
          <p aria-live="polite">{{answer<0?'拖动月份，结合流域中的变化判断。':answer===puzzle.key?'答对了。'+puzzle.why:'再想想，观察'+puzzle.m+'月的气温、水源和流向。'}}</p>
          <div class="ws-row"><button @click="seek(puzzle.m)">回到题中月份</button><button v-if="answer===puzzle.key" @click="ask((quiz+1)%3)">{{quiz===2?'再试一次':'下一题'}}</button></div>
        </template>
        <div class="ws-flags">
          <button role="switch" :aria-checked="s.labels" :aria-pressed="s.labels" @click="s.labels=!s.labels"><i/>场景标注</button>
          <button role="switch" :aria-checked="s.motion" :aria-pressed="s.motion" @click="s.motion=!s.motion"><i/>水流动效</button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box"><button v-for="v in views" :key="v.id" :aria-pressed="s.view===v.id&&focus==='all'" @click="view(v.id)"><Icon :name="v.icon" :size="16"/>{{v.name}}</button></nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" @click="play"><Icon :name="playing?'pause':'play'" :size="15"/>{{playing?'暂停':s.progress>=1?'重播':'播放全年'}}</button>
      <div class="ws-time">
        <div><strong>{{readingMonth}} · {{shown(sample.flow)}} m³/s</strong><small>北半球假想流域 · 月间平滑过渡</small></div>
        <input type="range" min="1" max="12" step=".01" aria-label="观测月份" :value="sample.month" :style="{'--done':s.progress*100+'%'}" @input="seek(($event.target as HTMLInputElement).valueAsNumber)">
        <div><button v-for="i in 12" :key="i" :aria-pressed="month===i&&Math.abs(sample.month-i)<.005" @click="seek(i)">{{i}}月</button></div>
      </div>
      <button aria-label="切换速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>自然地理 · 陆地水体</small>
      <h2>同一条河为什么有两个流量峰？</h2>
      <p>在这个冬季积雪、夏季多雨的假想山区，先比较四月和七月。春季融雪和夏季降雨都能形成流量峰。各地的气候和水源不同，峰值出现的时间也会不同。</p>
      <h3>怎样读图？</h3>
      <p>气温和流量取月均值，降水量为全月累计。拖动到两个月之间时，各项读数按相邻月份插值，画面展示季节过渡，不能据此判断某一天的雨雪。蓝线表示下游断面的流量，橙色虚线表示保留的对照。地下水剖面展示水位高于河面的情景，河水位较高时也可能反向补给地下水。</p>
      <h3>实验条件怎样起作用？</h3>
      <p>假想流域面积为 2,592 平方千米，每月按 30 天折算。全流域产生 1 毫米径流深，相当于月均流量 1 立方米每秒。降水可积存为雪，也可下渗、蒸发或形成径流。</p>
      <p>模型逐月结转积雪、地下蓄水和湖泊蓄水。调节气温或降水会重算全年。关闭路径只移除该项直接贡献，河湖交换随来水重新计算。冰川供水取自多年冰储量，不能用单年的升温实验推断长期变化。</p>
    </dialog>
  </main>
</template>
