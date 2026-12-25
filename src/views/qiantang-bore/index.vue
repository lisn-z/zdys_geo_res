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
import {reach} from './scene'
import Formation from './Formation.vue'
import './style.css'
import {bed,gauges,profile as waveProfile,sample,stages,surface,type Options} from './model'

const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>()
const panel=ref(true),folded=ref(false),failed=ref(false),inset=ref(115)
const guideCard=useGuidePosition(panel,92,150,stackedWaterLayout)
const marks=shallowRef<Label[]>([])
const s=reactive<WaterState>({view:0,source:1,condition:0,stage:0,progress:0,built:true,labels:true,motion:true,detail:true})
const playing=ref(false),speed=ref(1),tab=ref(0),question=ref(0),answer=ref(-1)
let scene:ReturnType<typeof mountWater>|undefined
let narrow:MediaQueryList|undefined
function size(){inset.value=narrow?.matches?150:115}
let elapsed=0,guided=false
function pause(){
  if(playing.value)seek(Math.round(s.progress*1000)/1000)
}
function seek(p:number,stop=true){
  if(stop){playing.value=false;guided=false}
  s.progress=p
  s.stage=Math.round(p*4)
}
function takeCamera(){guided=false}
function frame(dt:number){
  const pace=elapsed<.125?72:elapsed>=.375&&elapsed<.625?40:24
  elapsed=Math.min(1,elapsed+dt*speed.value/pace)
  // 播放时按实际帧时间推进。暂停才对齐滑块，手动回到同一格可复现读数。
  seek(elapsed,false)
  if(guided&&s.progress>=.625)view(3)
  if(s.progress>=1)pause()
}
function play(){
  if(playing.value)return pause()
  if(s.progress>=1)seek(0)
  if(s.progress===0&&s.view===0){view(2);guided=true}
  elapsed=s.progress
  playing.value=true
}
function view(i:number){guided=false;s.view=i;scene?.refocus()}
function openHelp(){pause();help.value?.showModal()}
const leader=(l:Label)=>({width:Math.hypot(l.dx,l.dy)+'px',transform:'rotate('+Math.atan2(l.dy,l.dx)+'rad)'})
const views=['江湾全景','俯瞰河口','跟随潮头','岸边侧看']
const tabs=['潮波上溯','条件对照','探究题']
const defaults=():Options=>({mouth:2,depth:1,tide:2})
const options=reactive(defaults())
const saved=ref<Options>()
const factors=[
  {key:'mouth',title:'河口形态',labels:['等宽','缓收窄','强收窄']},
  {key:'depth',title:'沙坎段水深',labels:['浅','中','深']},
  {key:'tide',title:'外海潮差',labels:['小','中','大']}
] as const
const state=computed(()=>sample(options,s.progress))
const reference=computed(()=>saved.value&&sample(saved.value,s.progress))
const pretty=(o:Options)=>factors.map(f=>f.labels[o[f.key]]).join(' · ')
const points=Array.from({length:201},(_,i)=>i/200)
const y=(v:number)=>46-5.6*v
const profile=computed(()=>points.map(x=>[x*300,y(surface(state.value,x))].join(',')).join(' '))
const floor=computed(()=>points.map(x=>[x*300,y(bed(options,x))].join(',')).join(' '))
const strength=computed(()=>state.value.strength.toFixed(1))
const explanation=computed(()=>{
  const v=state.value
  if(v.progress<.125)return ['背向月球也会涨潮吗？',v.progress<.06?
    '月球和太阳对地球各处的引力有差异，产生引潮力。先看月球的作用，橙点经过向月侧的潮隆，出现第一次高潮。':
    '背月侧受到的月球引力比地心小，相对地心也有向外的引潮作用。橙点经过这侧的潮隆，又出现一次高潮。']
  if(v.progress<.375)return v.mouth===0?['等宽河道会怎样？','两岸保持等宽，缺少河口收窄带来的汇聚。切换强收窄，观察后续的潮头。']:
    ['宽湾收窄，潮波汇聚','东海涨潮时，潮波传入杭州湾。两岸越来越近，能量集中在更窄的水面。留意水面起伏，比较潮波的前部和后部。']
  if(v.progress<.625)return v.formed?
    ['缓坡变成一道陡坎','蓝点在前，水浅波慢。橙点在后，水深波快。两点靠近，水位在很短的距离内跃升，形成涌潮。']:
    ['为什么后部会追上来？','沙坎使水变浅，前部蓝点先减速。后部橙点处水更深，波传得快。看两点间距，这里还没有明显潮头。']
  if(s.view===3&&v.strength>48){
    // 用丙站本地的涨潮区间区分到达前、过站和过站后，与剖面和浮标共用同一波面。
    const distance=v.progress-gauges[2],{spread}=waveProfile(v,gauges[2])
    const gauge=distance<=-spread?'潮头正向丙站推进，留意水尺旁的浮标。':
      distance>=spread?'潮头已越过丙站，浮标停在较高水位。':'潮头经过丙站，水尺旁的浮标迅速上升。'
    return [v.progress>=.875?'潮头继续向上游推进':'潮头撞上海塘',gauge+'江水撞上海塘，沿坡冲高，碎成水花落回江面。']
  }
  if(v.formed)return [v.progress>=.875?'潮头继续向上游推进':'看，水面出现陡坎','潮波前缘变陡，经过时水位迅速升高。比较丙站在大潮差和小潮差下的变化。']
  return ['此处潮头不明显','涨潮仍会抬高水面。试着增大外海潮差，或改变河口宽度与沙坎段水深，比较同一位置。']
})
function capture(){pause();saved.value={...options}}
function restore(){Object.assign(options,defaults());saved.value=undefined}
function start(){seek(0);view(2);guided=true;play()}
const questions=[
  {ask:'外宽内窄的河口对潮波有什么作用？',items:['使水流汇聚','让潮汐消失','让江水永久倒流'],key:0,why:'潮波传入逐渐收窄的水域，潮差可能增大。',hint:'从俯视图看，两岸之间的距离怎样变化？'},
  {ask:'沙坎附近，潮波前缘为什么会变陡？',items:['江底突然抬升','后方水深，波传播较快','上游突然放水'],key:1,why:'水浅处长波传播较慢，波后较深处传播较快。',hint:'比较波前和波后的水深。'},
  {ask:'看见潮头向上游推进，说明什么？',items:['整条江改向了','河水不再入海','涨潮波正在向陆传播'],key:2,why:'潮波的传播方向和各处水流的方向要分开判断。',hint:'看看潮头前后两组箭头的方向。'}
]
function showCase(i:number){Object.assign(options,defaults());seek([.25,.55,.75][i]!);view(i===0?1:2)}
const quiz=computed(()=>questions[question.value]!)
function showQuestion(i:number){
  question.value=i;answer.value=-1
  showCase(i)
}
let experiment:{options:Options;progress:number;view:number}|undefined
function switchTab(i:number){
  pause()
  if(tab.value===i)return
  if(i===2){
    experiment={options:{...options},progress:s.progress,view:s.view}
    showQuestion(0)
  }else if(experiment){
    Object.assign(options,experiment.options)
    seek(experiment.progress);view(experiment.view)
    experiment=undefined
  }
  tab.value=i
}
function reset(){
  pause();speed.value=1;panel.value=true;folded.value=false;tab.value=0
  s.labels=s.motion=s.detail=true
  answer.value=-1;question.value=0
  experiment=undefined;restore()
  seek(0);view(0)
}
watch([s,state,playing],()=>scene?.refresh(),{flush:'sync'})
onMounted(()=>{
  narrow=matchMedia(stackedWaterLayout);size();narrow.addEventListener('change',size)
  try{scene=mountWater(host.value!,reach(()=>state.value),()=>s,()=>playing.value,frame,a=>{marks.value=a})}
  catch(err){failed.value=true;console.error(err)}
})
onUnmounted(()=>{narrow?.removeEventListener('change',size);scene?.dispose()})
</script>

<template>
  <main class="water-lab qb-lab">
    <div ref="host" class="ws-world" @pointerdown="takeCamera" @wheel.passive="takeCamera" aria-label="拖动观察钱塘江涌潮的形成与传播，滚轮缩放"></div>
    <div v-if="failed" class="ws-box ws-error">场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in marks" :key="l.name" class="ws-mark" :class="{'qb-rear':l.name==='后部 · 高水面','qb-lead':l.name==='前部 · 低水面'}" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="leader(l)"/><span :class="{active:s.stage===l.stage}" :style="{left:l.dx+'px',top:l.dy+'px'}">{{l.name}}</span>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>杭州湾 · 海宁江段</small><h1>钱塘江涌潮的形成与传播</h1></div>
    </header>
    <nav class="ws-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="openHelp"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside v-mobile-story class="ws-story ws-box">
      <div class="ws-over"><b>{{stages[s.stage]}}</b><i/><small>前缘强度 · {{strength}}</small></div>
      <h2>{{explanation[0]}}</h2><p>{{explanation[1]}}</p>
      <Formation :state="state"/>
      <div class="ws-key"><b>纵剖面 · 高度夸大</b><span>外海 → 上游</span></div>
      <svg class="qb-cut" viewBox="0 0 300 94" role="img" aria-label="涌潮水面与水下沙坎纵剖面">
        <path :d="'M'+profile+' L300 85 H0Z'" fill="#72cce1"/>
        <path :d="'M'+floor+' L300 85 H0Z'" fill="#dbbc8b"/>
        <polyline :points="profile" fill="none" stroke="#0b6598" stroke-width="2"/>
        <g v-for="(x,i) in gauges" :key="x">
          <line :x1="300*x" :x2="300*x" y1="16" y2="75" stroke="#1c557f" stroke-dasharray="3 4"/>
          <text :x="300*x" y="12" text-anchor="middle">{{'甲乙丙'[i]}}站</text>
          <circle :cx="300*x" :cy="y(surface(state,x))" r="3.3" fill="white" stroke="#085389"/>
        </g>
        <line :x1="s.progress*300" :x2="s.progress*300" y1="15" y2="84" stroke="#db6519" stroke-width="2"/>
        <text x="215" y="77" text-anchor="middle">沙坎</text>
      </svg>
      <div class="ws-key"><span>相对水位</span><b v-for="(x,i) in gauges" :key="x">{{'甲乙丙'[i]}} {{surface(state,x).toFixed(2)}}</b></div>
      <div class="ws-actions"><button @click="start">从外海演示</button><button @click="seek(.75);view(3)">看丙站潮头</button></div>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="观潮实验室" :initial-top="92" :initial-right="22" :min-width="266" :min-height="210" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="(a,i) in tabs" :key="a" :aria-pressed="tab===i" @click="switchTab(i)">{{a}}</button></div>
        <template v-if="tab!==2">
          <div v-for="f in factors" :key="f.key" class="qb-set">
            <div class="ws-caption">{{f.title}}<small v-if="f.key==='mouth'">假设实验</small></div>
            <div class="ws-row"><button v-for="(a,i) in f.labels" :key="a" :aria-pressed="options[f.key]===i" @click="pause();options[f.key]=i">{{a}}</button></div>
          </div>
          <template v-if="tab===0">
            <p>浅色箭头表示潮前江水向海，金色箭头表示本情景中的涨潮流。白色浪头标出陡峭的前缘。</p>
            <div class="ws-row"><button @click="capture();switchTab(1)">保留作对照</button><button @click="pause();restore()">恢复条件</button></div>
          </template>
          <template v-else>
            <div class="ws-caption">同一位置比较<small>相对强度</small></div>
            <div class="qb-bar"><span>当前</span><div><i :style="{width:state.strength+'%'}"/></div><b>{{strength}}</b></div>
            <template v-if="reference&&saved">
              <div class="qb-bar saved"><span>对照</span><div><i :style="{width:reference.strength+'%'}"/></div><b>{{reference.strength.toFixed(1)}}</b></div>
              <p>对照为 {{pretty(saved)}}。{{pretty(saved)===pretty(options)?'改变一个条件，观察潮头。':'拖动滑块，两组沿程同步比较。'}}</p>
            </template>
            <p v-else>先记录当前条件，再改变一项。到丙站比较两次的潮头。</p>
            <div class="ws-row"><button @click="capture">{{saved?'更新对照':'记录当前'}}</button><button v-if="saved" @click="saved=undefined">清除对照</button></div>
          </template>
        </template>
        <template v-else>
          <div class="ws-caption">探究 {{question+1}} / {{questions.length}}<small>已载入题目情景</small></div>
          <h3>{{quiz.ask}}</h3>
          <button v-for="(a,i) in quiz.items" :key="a" class="ws-station" :aria-pressed="answer===i" @click="answer=i">{{a}}</button>
          <p aria-live="polite">{{answer===-1?'观察场景和剖面后选择。':answer===quiz.key?'答对了。'+quiz.why:quiz.hint}}</p>
          <div class="ws-row"><button @click="showQuestion(question)">回到题中情景</button><button @click="showQuestion((question+1)%questions.length)">{{question+1===questions.length?'再来一轮':'下一题'}}</button></div>
        </template>
        <div class="ws-flags">
          <button role="switch" :aria-checked="s.labels" :aria-pressed="s.labels" @click="s.labels=!s.labels"><i/>场景标注</button>
          <button role="switch" :aria-checked="s.motion" :aria-pressed="s.motion" @click="s.motion=!s.motion"><i/>水面动效</button>
          <button role="switch" :aria-checked="s.detail" :aria-pressed="s.detail" @click="s.detail=!s.detail"><i/>流向箭头</button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box"><button v-for="(v,i) in views" :key="v" :aria-label="v" :aria-pressed="s.view===i" @click="view(i)"><Icon :name="['eye','top','walk','section'][i]!" :size="16"/><span>{{v}}</span><span class="brief">{{['全景','俯瞰','跟随','侧看'][i]}}</span></button></nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" @click="play"><Icon :name="playing?'pause':'play'" :size="15"/>{{playing?'暂停':s.progress>=1?'重播':s.progress>0?'继续':'演示涨潮'}}</button>
      <div class="ws-time">
        <div><strong>{{stages[s.stage]}} · {{+(s.progress*100).toFixed(1)}}%</strong><small>潮波行程 · 由海向陆</small></div>
        <input type="range" min="0" max="1000" aria-label="演示进度" :value="Math.round(s.progress*1000)" :style="{'--done':s.progress*100+'%'}" @input="seek(($event.target as HTMLInputElement).valueAsNumber/1000)">
        <div><button v-for="(a,i) in stages" :key="a" :aria-pressed="s.stage===i" @click="seek(i/4)">{{a}}</button></div>
      </div>
      <button aria-label="切换速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>杭州湾 · 海宁江段</small>
      <h2>普通涨潮怎样形成涌潮？</h2>
      <p>日月对地球各处的引力存在差异，使海水发生潮汐运动。开场小图用理想海洋示意月球的作用。向月侧受到的月球引力比地心大，背月侧比地心小，两侧都形成潮隆。橙点在一个太阴日（约24小时50分）经历两次高潮、两次低潮。真实海岸还受海盆形状、水深等影响，潮次和潮高因地而异。主场景只跟踪一次涨潮。</p>
      <p>杭州湾外宽内窄，钱塘江河口有水下沙坎。潮波进入收窄、变浅的水域，受到汇聚、浅化等作用，前缘可能急剧变陡，形成向上游传播的涌潮。</p>
      <p>蓝橙两点跟踪同一道潮波上当地涨幅约为四分之一和四分之三的位置。它们先后到达同一地点。两点之间的水平距离越短，水面上升得越集中。</p>
      <h3>潮波和水流有什么区别？</h3>
      <p>观察甲、乙、丙站的水位先后变化，判断潮波传播方向。箭头示意局部水流。涨潮流可能逆着径流，潮波的传播速度和水流速度并不相同。</p>
      <h3>怎样读数？</h3>
      <p>进度表示沿程位置，未按真实时间换算。强度按前缘两侧固定距离的水面差折算，26 为本课辨识线。剖面、水位和强度均为教学相对值。真实涌潮还受径流、风、河床形态等影响，实际观潮请遵守当地安全规定。</p>
    </dialog>
  </main>
</template>
