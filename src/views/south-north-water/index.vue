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
import {balance,focusStage,stations,texts,type Route,type Transfer} from './model'
import {works} from './scene'
import Profile from './Profile.vue'
import './style.css'

const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>()
const panel=ref(true),folded=ref(false),failed=ref(false)
const guideCard=useGuidePosition(panel,92,150,stackedWaterLayout)
const inset=ref(115),marks=shallowRef<Label[]>([])
const s=reactive<WaterState>({view:0,source:1,condition:0,stage:0,progress:0,built:true,labels:true,motion:true,detail:true})
const playing=ref(false),speed=ref(1),tab=ref(0)
let scene:ReturnType<typeof mountWater>|undefined
let narrow:MediaQueryList|undefined
function size(){inset.value=narrow?.matches?150:115}
function pause(){playing.value=false}
const views=['工程全景','俯瞰干线','沿线近看']
const tabs=['沿线考察','供需实验','探究题']
const route=ref<Route>('middle'),pump=ref(true),cut=ref(false)
const available=ref(55),need=ref(80),answer=ref(-1)
const middle=computed(()=>route.value==='middle')
const line=computed(()=>middle.value?'中线':'东线')
const stops=computed(()=>stations[route.value])
const budget=computed(()=>balance(route.value,s.built,pump.value,available.value,need.value))
const state=computed<Transfer>(()=>({route:route.value,progress:s.progress,stage:s.stage,amount:budget.value.amount,
  motion:s.motion,cut:cut.value,built:s.built,pump:pump.value}))
const reading=computed(()=>texts[route.value][s.stage]!)
const status=computed(()=>!s.built?'暂停调水':!middle.value&&!pump.value?'泵站停运':!budget.value.diverted?'无须外调':'正在调水')
const quiz=computed(()=>middle.value?
  {ask:'穿黄隧洞的出口比洞底高，为什么水还能流出？',answers:['借黄河水推送','进口渠道水位较高','全线靠泵站提升'],key:1,why:'进出口渠道的水位差足以克服沿程和局部阻力。打开穿黄剖面，比较两端水位。'}:
  {ask:'为什么东线南段不能直接自流北上？',answers:['地势总体向北升高','长江水太少','运河只能向南流'],key:0,why:'南段需要分级提水。试着停泵，再看受水区的供水缺口。'})
// 自动播放保留帧间余量，剖面、场景、站点和手动拖动共用千分位刻度。
let playhead=0
function seek(p:number,stop=true){
  if(stop)pause()
  playhead=p
  s.progress=Math.round(p*1000)/1000
  s.stage=focusStage(s.progress)
}
function choose(r:Route){
  if(r===route.value)return
  pause();route.value=r;answer.value=-1;cut.value=false;scene?.refocus()
}
function section(){
  cut.value=!cut.value
  if(!cut.value){
    if(s.view===2&&s.stage===3)scene?.refocus()
    return
  }
  const target=middle.value||s.stage===3?3:1
  // 在当前隧洞或泵站展开剖面，保留学生正在查看的巡查位置。
  if(s.stage===target){pause();view(2)}
  else go(target)
}

function frame(dt:number){
  seek(Math.min(1,playhead+dt*speed.value/28),false)
  if(s.progress>=1)pause()
}
function play(){
  if(playing.value)return pause()
  if(s.progress>=1)seek(0)
  playing.value=true
}
function view(i:number){s.view=i;scene?.refocus()}
function go(i:number){seek(i/4);view(2)}
function reset(){
  pause();speed.value=1;panel.value=true;folded.value=false;tab.value=0
  s.labels=s.motion=s.built=true
  route.value='middle';pump.value=true;cut.value=false;available.value=55;need.value=80;answer.value=-1
  seek(0);view(0)
}
function openHelp(){pause();help.value?.showModal()}
const leader=(l:Label)=>({width:Math.hypot(l.dx,l.dy)+'px',transform:'rotate('+Math.atan2(l.dy,l.dx)+'rad)'})
watch([s,state,playing],()=>scene?.refresh(),{flush:'sync'})
onMounted(()=>{
  narrow=matchMedia(stackedWaterLayout);size();narrow.addEventListener('change',size)
  try{scene=mountWater(host.value!,works(()=>state.value),()=>s,()=>playing.value,frame,a=>{marks.value=a})}
  catch(err){failed.value=true;console.error(err)}
})
onUnmounted(()=>{narrow?.removeEventListener('change',size);scene?.dispose()})
</script>

<template>
  <main class="water-lab sn-lab">
    <div ref="host" class="ws-world" aria-label="拖动观察南水北调工程，滚轮缩放"></div>
    <div v-if="failed" class="ws-box ws-error">场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in marks" :key="l.name" class="ws-mark" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="leader(l)"/><span :class="{active:s.stage===l.stage}" :style="{left:l.dx+'px',top:l.dy+'px'}">{{l.name}}</span>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>跨流域调水 · 从南到北</small><h1>南水北调工程</h1></div>
    </header>
    <nav class="ws-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="openHelp"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside v-mobile-story class="ws-story ws-box">
      <div class="ws-over"><b>{{line}} · {{stops[s.stage]}}</b><i/><small>{{status}}</small></div>
      <h2>{{reading[0]}}</h2>
      <p>{{reading[1]}}</p>
      <Profile :middle="middle" :p="s.progress" :flowing="budget.diverted>0"/>
      <div class="ws-key"><span>南 · 取水口</span><b>输水纵剖面</b><span>北 · 受水区</span></div>
      <div v-if="tab===1||budget.diverted===0" class="ws-meter">
        <div>当地能力<b>{{budget.local}}</b></div><div>外调到达<b>{{+budget.delivered.toFixed(1)}}</b></div><div>缺口<b>{{+budget.shortfall.toFixed(1)}}</b></div>
      </div>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="调水实验室" :initial-top="92" :initial-right="22" :min-width="266" :min-height="210" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="(a,i) in tabs" :key="a" :aria-pressed="tab===i" @click="tab=i">{{a}}</button></div>
        <div class="ws-row sn-lines">
          <button :aria-pressed="middle" @click="choose('middle')">中线 · 自流</button>
          <button :aria-pressed="!middle" @click="choose('east')">东线 · 提水</button>
        </div>
        <template v-if="tab===0">
          <div class="ws-caption">{{middle?'汉江 · 丹江口水库':'长江 · 江都'}}<small>点击近看</small></div>
          <button v-for="(a,i) in stops" :key="a" :aria-label="'观察'+a" :aria-pressed="s.stage===i" class="ws-station" @click="go(i)"><small>0{{i+1}}</small>{{a}}<small>↗</small></button>
          <p>{{middle?'从高处向低处输水，遇到河谷和大河时，分别如何通过？':'打开工程剖面可看泵站和穿黄段。图中四段提水概括一期的 13 级泵站。'}}</p>
        </template>
        <template v-else-if="tab===1">
          <label class="ws-caption" for="sn-water">水源地可调水量 <b>{{available}}</b></label>
          <input id="sn-water" type="range" min="10" max="85" step="5" v-model.number="available" @input="pause">
          <label class="ws-caption" for="sn-need">受水区需水量 <b>{{need}}</b></label>
          <input id="sn-need" type="range" min="35" max="120" step="5" v-model.number="need" @input="pause">
          <div class="ws-caption">需水与供水 <small>教学相对量</small></div>
          <div class="sn-balance"><i :style="{width:Math.min(1,budget.local/need)*100+'%'}"/><i :style="{width:budget.delivered/need*100+'%'}"/></div>
          <div class="ws-key"><span>当地</span><span>外调</span><span>缺口</span></div>
          <p>调出 {{+budget.diverted.toFixed(1)}}，途中损失 {{+budget.loss.toFixed(1)}}。{{budget.shortfall>.01?'供水仍有缺口，试着降低需求。':'当前需求已满足。'}}</p>
          <div class="ws-row"><button :disabled="need<=35" @click="need=Math.max(35,need-10)">减少需求</button><button @click="available=55;need=80;pump=s.built=true">恢复供需</button></div>
        </template>
        <template v-else>
          <h3>{{quiz.ask}}</h3>
          <button v-for="(a,i) in quiz.answers" :key="a" class="ws-station" :aria-pressed="answer===i" @click="answer=i">{{a}}</button>
          <p aria-live="polite">{{answer===-1?'根据左侧纵剖面判断。':answer===quiz.key?'答对了。'+quiz.why:'再看看起点和终点的高低。'}}</p>
        </template>
        <div class="ws-flags">
          <button role="switch" :aria-pressed="s.built" :aria-checked="s.built" @click="s.built=!s.built"><i/>开启调水</button>
          <button role="switch" :aria-pressed="cut" :aria-checked="cut" @click="section"><i/>{{middle?'穿黄剖面':'工程剖面'}}</button>
          <button v-if="!middle" role="switch" :aria-pressed="pump" :aria-checked="pump" @click="pump=!pump"><i/>泵站运行</button>
        </div>
        <div class="ws-flags">
          <button role="switch" :aria-checked="s.labels" :aria-pressed="s.labels" @click="s.labels=!s.labels"><i/>场景标注</button>
          <button role="switch" :aria-checked="s.motion" :aria-pressed="s.motion" @click="s.motion=!s.motion"><i/>水流动效</button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box"><button v-for="(v,i) in views" :key="v" :aria-pressed="s.view===i" @click="view(i)"><Icon :name="['eye','top','walk'][i]!" :size="16"/>{{v}}</button></nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" @click="play"><Icon :name="playing?'pause':'play'" :size="15"/>{{playing?'暂停':s.progress>=1?'重播':s.progress>0?'继续':'沿线考察'}}</button>
      <div class="ws-time">
        <div><strong>{{stops[s.stage]}} · {{+(s.progress*100).toFixed(1)}}%</strong><small>{{line}} · 南 → 北 · 位置示意</small></div>
        <input type="range" min="0" max="1000" aria-label="演示进度" :value="Math.round(s.progress*1000)" :style="{'--done':s.progress*100+'%'}" @input="seek(($event.target as HTMLInputElement).valueAsNumber/1000)">
        <div><button v-for="(a,i) in stops" :key="a" :aria-pressed="s.stage===i" @click="go(i)">{{a}}</button></div>
      </div>
      <button aria-label="切换速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>中国地理 · 资源跨区域调配</small>
      <h2>长江水怎样到达北方？</h2>
      <p>我国水资源空间分布不均。南水北调总体规划包括东、中、西三线。这里展示东、中线一期的典型工程，东线选取穿黄北送方向，省略沿线分支。西线只作规划背景。</p>
      <h3>在纵剖面上追踪水路</h3>
      <p>从左向右沿线考察。中线借地势自流，渡槽从河谷上方跨过。东线一期黄河以南分级提水，利用已有河道与湖泊。剖面线表示输水路径，穿黄段画的是有压隧洞的位置，比较水位要看两端的明渠。高差、距离和进度不按实地比例。</p>
      <h3>调水就能解决缺水吗？</h3>
      <p>用同一假想受水区比较两种方式。设当地供水能力为 36，输水能力上限为 60，途中损失为调出量的 10%。这些相对数值只用于课堂实验。停泵按东线全线停止输送的稳态简化，渠道内仍有存水。</p>
      <p>可调水量已经扣除水源区自身需求和生态用水。调水还要考虑泵站用电、沿线水质与水源区保护。试着降低受水区需水量，比较供水缺口。</p>
    </dialog>
  </main>
</template>
