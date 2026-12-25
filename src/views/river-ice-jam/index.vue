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
import {defaults,sample,titles,reading,temperature,type Defense,type Season} from './model'
import {threshold} from './terrain'
import IceSection from './IceSection.vue'
import StageChart from './StageChart.vue'
import {reach} from './scene'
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
const views=['河谷全景','俯瞰河道','跟随过程','低滩近看','防凌全景']
const tabs=['冰情变化','防凌对照','探究题']
const options=reactive(defaults()),answer=ref(-1)
const opening=computed(()=>options.season==='open')
const stops=computed(()=>titles(options))
const state=computed(()=>sample(options,s.progress,s.motion))
const story=computed(()=>reading(state.value))
const stations=computed(()=>{
  const v=state.value
  return [
    {name:'上游',lat:v.upLat,temp:v.upTemp,cover:v.upIce},
    {name:'下游',lat:v.downLat,temp:v.downTemp,cover:v.downIce}
  ]
})
function orient(direction:'north'|'south'){
  pause()
  if(options.direction===direction)return
  options.direction=direction
  if(s.view>1)scene?.refocus()
}
const sizes=[
  {label:'冰盖厚度',key:'thickness',values:['薄冰','中冰','厚冰']},
  {label:'来冰量',key:'iceLoad',values:['少冰','中量','多冰']},
  {label:'上游来水',key:'runoff',values:['偏少','中等','偏多']}
] as const
const channels=[['narrow','弯窄'],['wide','宽弯'],['straight','顺直']] as const
const digits=computed(()=>Math.abs(state.value.level-threshold)<.015?3:2)
const status=computed(()=>state.value.flooded?'标杆处受淹':'标杆处未淹')
const control=computed(()=>sample({...options,defense:'none'},s.progress))
const peak=computed(()=>{
  let high=0,position=0
  for(let i=0;i<=1000;i++){
    const v=sample(options,i/1000)
    if(v.level>high){high=v.level;position=v.progress}
  }
  return {high,position}
})
const measures:{id:Defense,name:string,why:string}[]=[
  {id:'none',name:'自然情景',why:'先观察冰堵上游水位最高时，低滩标杆有没有进水。'},
  {id:'store',name:'水库调度',why:'上游水库在关键时段适当减小下泄，减少到达阻冰河段的水量。'},
  {id:'divert',name:'应急分凌',why:'黄白界桩标出村庄对岸的预定分凌区。开闸后部分来水进入这片滩地，减轻村庄一侧的壅水。'}
]
const action=computed(()=>measures.find(a=>a.id===options.defense)!)
const quiz=computed(()=>opening.value?
  {ask:'开河时，弯道上游为什么容易涨水？',answers:['河水开始倒流','流冰受阻，过水断面变小','下游先解冻，水流加快'],key:1,why:'上游先解冻，流冰顺流而下，在弯窄河段和下游冰盖前堆积。'}:
  {ask:'本河段下游更冷时，封河期哪里先出现冰盖？',answers:['偏冷的下游','偏暖的上游','一定同时封冻'],key:0,why:'下游较冷，先形成冰盖，上游来冰可能在冰盖前缘堆积。'})
function seek(p:number,stop=true){
  if(stop)pause()
  s.progress=p;s.stage=Math.round(p*4)
}
function season(k:Season){
  if(options.season===k)return
  pause();options.season=k;answer.value=-1
}
function inspect(){
  // 无冰时涨幅全程为零，不把第一个刻度误当成唯一峰值。
  if(peak.value.high>0)seek(peak.value.position)
  else pause()
  view(tab.value===1?4:3)
}
const snapshot=()=>({options:{...options},progress:s.progress,view:s.view})
let experiment:ReturnType<typeof snapshot>|undefined
function panelTab(i:number){
  if(tab.value===i)return
  const saved=experiment
  tab.value=i
  if(i===2){
    experiment=snapshot()
    Object.assign(options,defaults(),{season:options.season})
    answer.value=-1
    go(2)
    return
  }
  if(saved){
    experiment=undefined
    Object.assign(options,saved.options)
    seek(saved.progress)
    view(i===1?4:saved.view)
    return
  }
  if(i===1)view(4)
  else if(s.view===4)view(0)
}
function chooseDefense(id:Defense){
  pause()
  options.defense=id
  if(s.view!==4)view(4)
}
const operation=computed(()=>{
  const v=state.value
  if(!v.winterIce)return '本次对照没有结冰和冰阻，保持正常过流，不启动防凌调度。'
  if(v.defense==='none')return v.flooded?'水已漫到低滩标杆，留意村庄前的滩地。':'沿河观察来水、河道和低滩标杆。'
  if(!v.delay||v.direction==='south')return '这组条件下冰阻较弱，本例不启动拦蓄或分凌。可改为向北流、纬差较大再对比。'
  if(v.defense==='store')return v.release<v.inflow
    ?v.progress<=.79?'部分来水留在库内。对比下游低滩的受淹范围。':'来冰减少，逐渐恢复下泄。'
    :v.storage?'已恢复正常下泄。':'观察闸下水流。来冰集中前，水库会先减少下泄。'
  if(v.gateOpen>0)return v.progress<.54?'分凌闸逐渐提起，部分来水经支渠流向对岸低滩。':v.progress<=.76?'部分来水流入分凌区，积水范围扩大。':'闸门逐渐关闭，分流水量减少。'
  return v.retained?'分凌闸已关闭，分出的水暂留在低地。':'分凌闸尚未开启。拖到进度条中段，观察闸后水流。'
})

// 累加时保留帧间余量，模型和图表共用滑块刻度，来回拖动能复现同一淹没状态。
let playhead=0
function frame(dt:number){
  playhead=Math.min(1,playhead+dt*speed.value/24)
  seek(Math.round(playhead*1000)/1000,false)
  if(s.progress>=1)pause()
}
function play(){
  if(playing.value)return pause()
  if(s.progress>=1)seek(0)
  playhead=s.progress
  playing.value=true
}
function view(i:number){s.view=i;scene?.refocus()}
function go(i:number){
  seek(i/4)
  // 防凌对照时不抢走闸门或低滩的观察视角。
  if(tab.value!==1)view(2)
}
function closeUp(){seek(.5);view(2)}
function reset(){
  pause();speed.value=1;panel.value=true;folded.value=false;tab.value=0
  s.labels=s.motion=s.built=true
  experiment=undefined
  Object.assign(options,defaults());answer.value=-1
  seek(0);view(0)
}
function openHelp(){pause();help.value?.showModal()}
const leader=(l:Label)=>({width:Math.hypot(l.dx,l.dy)+'px',transform:'rotate('+Math.atan2(l.dy,l.dx)+'rad)'})
watch([s,state,playing],()=>scene?.refresh(),{flush:'sync'})
onMounted(()=>{
  narrow=matchMedia(stackedWaterLayout);size();narrow.addEventListener('change',size)
  try{scene=mountWater(host.value!,reach(()=>state.value),()=>s,()=>playing.value,frame,a=>{marks.value=a})}
  catch(err){failed.value=true;console.error(err)}
})
onUnmounted(()=>{narrow?.removeEventListener('change',size);scene?.dispose()})
</script>

<template>
  <main class="water-lab ij-lab">
    <div ref="host" class="ws-world" aria-label="拖动观察河流凌汛的形成与防治，滚轮缩放"></div>
    <div v-if="failed" class="ws-box ws-error">场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in marks" :key="l.name" class="ws-mark" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="leader(l)"/><span :class="{active:s.stage===l.stage}" :style="{left:l.dx+'px',top:l.dy+'px'}">{{l.name}}</span>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>北半球 · 冰情示意</small><h1>河流凌汛的形成与防治</h1></div>
    </header>
    <nav class="ws-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="openHelp"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside v-mobile-story class="ws-story ws-box">
      <div class="ws-over"><b>{{!options.winterIce?'无冰对照':opening?'开河期':'封河期'}}</b><i/><small>{{stops[s.stage]}}</small></div>
      <h2>{{story[0]}}</h2>
      <div class="ij-weather">
        <div class="ij-station" v-for="a in stations" :key="a.name" :class="{warm:a.temp>=0}">
          <div>{{a.name}} <span class="ij-lat">{{a.lat}}°N</span></div>
          <b class="ij-temp">{{temperature(a.temp)}}</b>
          <i><em :style="{width:a.cover*100+'%'}"/></i>
        </div>
        <span class="ij-route"><span>{{options.direction==='north'?'向北':'向南'}}</span>→</span>
      </div>
      <p>{{story[1]}}</p>
      <IceSection :v="state"/>
      <StageChart :v="state" :options="options"/>
      <div class="ws-key"><b>涨幅 {{state.level.toFixed(digits)}} m</b><span :class="{'ij-wet':state.flooded}">{{status}}</span></div>
      <div class="ws-key"><span>标杆处地面高出初始水位 {{threshold.toFixed(digits)}} m</span></div>
      <div v-if="digits===3" class="ws-key"><span>水面{{state.flooded?'已到达标杆处地面':'还未到达标杆处地面'}}，高度差不足 1.5 厘米。</span></div>
      <div v-if="options.defense!=='none'" class="ws-key"><span>灰虚线 · 自然情景</span><b>降低 {{Math.max(0,control.level-state.level).toFixed(2)}} m</b></div>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="凌汛观测站" :initial-top="92" :initial-right="22" :min-width="266" :min-height="210" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="(a,i) in tabs" :key="a" :aria-pressed="tab===i" @click="panelTab(i)">{{a}}</button></div>
        <div class="ws-row ij-seasons">
          <button :aria-pressed="opening" @click="season('open')">春季开河</button>
          <button :aria-pressed="!opening" @click="season('freeze')">冬季封河</button>
        </div>
        <template v-if="tab===0">
          <div class="ws-caption">纬度与气温 <small>北半球 · 同季节对照</small></div>
          <div class="ws-row ij-option"><b>流向</b>
            <button :aria-pressed="options.direction==='north'" @click="orient('north')">向北流</button>
            <button :aria-pressed="options.direction==='south'" @click="orient('south')">向南流</button>
          </div>
          <div class="ws-row ij-option"><b>纬度差</b>
            <button :aria-pressed="options.delay" @click="pause();options.delay=true">纬差较大</button>
            <button :aria-pressed="!options.delay" @click="pause();options.delay=false">纬差很小</button>
          </div>
          <div class="ws-row ij-option"><b>冷暖</b>
            <button :aria-pressed="options.winterIce" @click="pause();options.winterIce=true">冬季结冰</button>
            <button :aria-pressed="!options.winterIce" @click="pause();options.winterIce=false">全程不冻</button>
          </div>
          <div class="ws-meter">
            <div>上游冰盖<b>{{Math.round(state.upIce*100)}}%</b></div>
            <div>下游冰盖<b>{{Math.round(state.downIce*100)}}%</b></div>
          </div>
          <div class="ws-caption">阻冰条件 <small>切换时保留当前进度</small></div>
          <div class="ws-row ij-option"><b>河道</b>
            <button v-for="[key,name] in channels" :key="key" :aria-pressed="options.channel===key" @click="pause();options.channel=key">{{name}}</button>
          </div>
          <div class="ws-row ij-option" v-for="row in sizes" :key="row.key">
            <b>{{row.label}}</b>
            <button v-for="(choice,i) in row.values" :key="choice" :aria-pressed="options[row.key]===i" @click="pause();options[row.key]=i">{{choice}}</button>
          </div>
          <p class="ij-note">{{options.winterIce?'黄箭头表示水流方向。冰厚与来冰量在有冰时起作用。':'全程不冻时没有河冰，冰厚与来冰量的设置暂不生效。'}}</p>
        </template>
        <template v-else-if="tab===1">
          <div class="ws-caption">选择措施 <small>保留同一进度</small></div>
          <div class="ij-measures">
            <button v-for="a in measures" :key="a.id" class="ws-station" :aria-pressed="a.id===options.defense" @click="chooseDefense(a.id)">{{a.name}}</button>
          </div>
          <p>{{action.why}}</p>
          <p>{{operation}}</p>
        </template>
        <template v-else>
          <h3>{{quiz.ask}}</h3>
          <button v-for="(a,i) in quiz.answers" :key="a" class="ws-station" :aria-pressed="answer===i" @click="answer=i">{{a}}</button>
          <p aria-live="polite">{{answer===-1?'本题设河流向北，纬差较大，河道弯窄。':answer===quiz.key?'答对了。'+quiz.why:'看看河水和冰块往哪里运动，哪一段更冷？'}}</p>
        </template>
        <div class="ws-caption">{{action.name}}<small>最高涨幅 {{peak.high.toFixed(2)}} m</small></div>
        <div class="ws-row"><button @click="inspect">查看最高水位</button><button @click="closeUp">近看河段</button></div>
        <div class="ws-flags">
          <button role="switch" :aria-checked="s.labels" :aria-pressed="s.labels" @click="s.labels=!s.labels"><i/>场景标注</button>
          <button role="switch" :aria-checked="s.motion" :aria-pressed="s.motion" @click="s.motion=!s.motion"><i/>冰水动效</button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box"><button v-for="(v,i) in views" :key="v" :aria-label="v" :aria-pressed="s.view===i" @click="view(i)"><Icon :name="['eye','top','arrow','walk','section'][i]!" :size="16"/><span>{{v}}</span><span class="ij-short">{{['全景','俯瞰','跟随','低滩','防凌'][i]}}</span></button></nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" @click="play"><Icon :name="playing?'pause':'play'" :size="15"/>{{playing?'暂停':s.progress>=1?'重播':s.progress>0?'继续':'演示凌汛'}}</button>
      <div class="ws-time">
        <div><strong>{{stops[s.stage]}} · {{+(s.progress*100).toFixed(1)}}%</strong><small>{{!options.winterIce?(opening?'无冰对照 · 春季':'无冰对照 · 冬季'):opening?'开河期':'封河期'}} · {{status}} · 过程示意</small></div>
        <input type="range" min="0" max="1000" aria-label="演示进度" :value="Math.round(s.progress*1000)" :style="{'--done':s.progress*100+'%'}" @input="seek(($event.target as HTMLInputElement).valueAsNumber/1000)">
        <div><button v-for="(a,i) in stops" :key="a" :aria-pressed="s.stage===i" @click="go(i)">{{a}}</button></div>
      </div>
      <button aria-label="切换速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>中国地理 · 黄河凌汛</small>
      <h2>冰怎样让河水涨起来？</h2>
      <p>在黄河宁蒙河段部分由南向北的河道，下游比上游冷，可能先封冻、后开河。流冰在弯窄处、冰盖前缘等位置受阻堆积，过水断面减小，水位可能迅速升高。</p>
      <h3>封河与开河都可能出现凌汛</h3>
      <p>冬季封河前常出现流凌，细碎冰凌可能在冰盖下聚集，形成冰塞。春季开河时，破碎冰块可能卡堵形成冰坝。并非所有向北流的河流都会发生凌汛，气温、来水、河道形态和冰量都会影响结果。这里固定冰情对比来水对壅水的影响，实际来水变化还会影响结冰和输冰。</p>
      <h3>为什么改变流向会改变风险？</h3>
      <p>本例假设北半球两站海拔接近、北冷南暖。向北流时，春季上游先开，下游仍封。改为向南流，下游先开，来冰较易通过。冰堵也受局部河形影响。这里比较的是两条坡降相反的假想河段。</p>
      <p>纬差较大时为 38°N 和 42°N，纬差很小时为 39.9°N 和 40.1°N。两站气温按季节演变，冰盖随持续升温或降温逐渐改变。蓝条表示冰盖覆盖率。气温、纬度、距离与冰厚均为教学设定，真实冰情还受水温、积温、海拔及流速等影响。</p>
      <h3>如何读图和比较？</h3>
      <p>分别播放两个季节。蓝线为标杆附近上游水位相对初始水位的涨幅，横轴是过程进度。达到橙色虚线时，水漫到低滩标杆。冰盖、水位、时间和地形均为教学示意，不用于实际预报。</p>
      <h3>防凌能做什么？</h3>
      <p>监测水情、气温和冰情有助于提前预警。防凌调度与应急分凌可以减轻壅水，实际效果受库容和河道等条件限制。对照时切换措施，观察同一时刻的水位和受淹情况。</p>
    </dialog>
  </main>
</template>
