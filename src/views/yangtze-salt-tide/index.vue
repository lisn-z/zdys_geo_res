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
import './style.css'
import {defaults,indexAt,indexLabel,intake,sample,stages,stations,tideAt,type Plan} from './model'

const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>()
const panel=ref(true),folded=ref(false),failed=ref(false),inset=ref(115)
const guideCard=useGuidePosition(panel,92,150,stackedWaterLayout)
const marks=shallowRef<Label[]>([])
const s=reactive<WaterState>({view:0,source:1,condition:0,stage:0,progress:0,built:true,labels:true,motion:true,detail:true})
const playing=ref(false),speed=ref(1),tab=ref(0),question=ref(0),answer=ref(-1)
let scene:ReturnType<typeof mountWater>|undefined
let narrow:MediaQueryList|undefined
function size(){inset.value=narrow?.matches?150:115}
function pause(){playing.value=false}
function seek(p:number,stop=true){
  if(stop)pause()
  s.progress=p
  s.stage=p===0?0:p<.5?1:p===.5?2:p<1?3:4
}
let elapsed=0
function frame(dt:number){
  elapsed=Math.min(1,elapsed+dt*speed.value/24)
  seek(Math.round(elapsed*1000)/1000,false)
  if(s.progress>=1)pause()
}
function play(){
  if(playing.value)return pause()
  if(s.progress>=1)seek(0)
  elapsed=s.progress
  playing.value=true
}
function view(i:number){s.view=i;scene?.refocus()}
function openHelp(){pause();help.value?.showModal()}
const leader=(l:Label)=>({width:Math.hypot(l.dx,l.dy)+'px',transform:'rotate('+Math.atan2(l.dy,l.dx)+'rad)'})
const views=['河口全景','俯瞰江口','取水泵闸','岛上水库']
const tabs=['追踪咸潮','调度实验','探究题']
const options=reactive(defaults()),plan=ref<Plan>('auto'),schedule=ref([true,false,false,true])
const factors=[
  {key:'runoff',title:'长江来水',labels:['偏枯','平水','丰水']},
  {key:'tide',title:'潮差',labels:['小','中','大']},
  {key:'wind',title:'偏北风',labels:['微弱','持续','持续较强']}
] as const
const plans=[{id:'auto',name:'避咸取淡'},{id:'manual',name:'我来排班'},{id:'closed',name:'全程停取'}] as const
const state=computed(()=>sample(options,s.progress,plan.value,schedule.value))
const end=computed(()=>sample(options,1,plan.value,schedule.value))
const phase=computed(()=>stages[s.stage]!)
// 余量和缺口接近零时保留积分刻度精度，避免泵仍在输水却显示 0.0。
const amount=(n:number)=>n.toFixed(n>0&&n<.1?3:1)
const gate=computed(()=>state.value.blocked?'超线保护停取':state.value.open?'开闸取水':'关闸停取')
const flow=computed(()=>Math.abs(state.value.current)<=.055?'近于停流':state.value.current<0?'向上游':'向东海')
const story=computed(()=>{
  const v=state.value
  if(v.short>0){
    const low=indexAt(tideAt(options,0),intake)
    return ['本轮曾出现供水缺口',low>=50?'本轮没有达到取水条件的时段。需要提前蓄淡或调配其他水源。':
      plan.value==='auto'?'可取水时间有限，仅靠这一处水源难以满足全部需求。':'检查取水时段，对照自动方案，比较累计缺水量。']
  }
  if(!v.clean)return ['闸外盐度达到停取线','暂停从江中取水，改用库中储备。等盐度回落到线下，才有机会补水。']
  if(indexAt(v,intake,1)>=50)return ['底层盐水比表层更深入','较咸的水密度较大，可沿河床向上游伸展。比较闸前上下两层的颜色。']
  if(options.runoff===2)return ['江水把分界推向海侧','长江来水增多，向海输送淡水的作用增强。保持潮差不变，切回偏枯比较。']
  if(s.progress===.5)return ['高潮时闸外仍较淡','金线还在取水闸下游。保持潮差和风不变，把来水改为偏枯，再看闸外指数。']
  return s.progress<.5?['涨潮时能一直取水吗？','拖到高潮，观察金线与取水闸的位置。江水偏枯时，咸水更容易向上游推进。']:
    ['退潮后何时能补水？','金线向海退去。取水要看闸外监测值，不能只凭潮位高低。']
})
const questions=[
  {ask:'保持潮差不变，怎样让咸水退向海侧？',items:['减少来水','增加来水','关闭取水闸'],key:1,why:'较多的淡水向海输送，抵抗盐水向上游入侵。',hint:'闸门只控制入库水，想想哪股水流向海。'},
  {ask:'闸外达到停取线，如何维持供水？',items:['先用库内的淡水','继续抽取咸水','等海水自然变淡再供水'],key:0,why:'平时蓄淡，咸潮期间可以暂时停取。',hint:'看看库内还有多少可用淡水。'},
  {ask:'两种水相遇时，哪一层盐水伸得更远？',items:['表层','始终一样','本剖面中的底层'],key:2,why:'盐水密度较大，混合较弱时盐水楔更明显。',hint:'看蓝色水体沿河床伸到哪里。'}
]
function restore(){Object.assign(options,defaults());plan.value='auto';schedule.value=[true,false,false,true]}
function showCase(i:number){restore();if(i===2)options.tide=0;seek(i===2?.37:.5);view(i===1?2:0)}
function choose(id:Plan){pause();plan.value=id}
const px=(x:number)=>146+1.84*x
const wedge=computed(()=>[px(state.value.front)+',15',px(state.value.front-state.value.wedge)+',63','300,63','300,15'].join(' '))
const quiz=computed(()=>questions[question.value]!)
function showQuestion(i:number){
  question.value=i;answer.value=-1
  showCase(i)
}
// 探究题使用独立预设。切题、重答都不应覆盖进入探究前的方案。
const snapshot=()=>({options:{...options},plan:plan.value,schedule:[...schedule.value],progress:s.progress,view:s.view})
let experiment:ReturnType<typeof snapshot>|undefined
function switchTab(i:number){
  pause()
  if(i===tab.value)return
  if(i===2){
    experiment=snapshot()
    showQuestion(0)
  }else if(experiment){
    Object.assign(options,experiment.options)
    plan.value=experiment.plan
    schedule.value=experiment.schedule
    seek(experiment.progress)
    view(experiment.view)
    experiment=undefined
  }
  tab.value=i
}
function reset(){
  pause();speed.value=1;panel.value=true;folded.value=false;tab.value=0
  experiment=undefined
  s.labels=s.motion=s.detail=true
  answer.value=-1;question.value=0
  restore()
  seek(0);view(0)
}
watch([s,state,playing],()=>scene?.refresh(),{flush:'sync'})
onMounted(()=>{
  narrow=matchMedia(stackedWaterLayout);size();narrow.addEventListener('change',size)
  const isPlaying=()=>playing.value
  try{scene=mountWater(host.value!,reach(()=>state.value,isPlaying),()=>s,isPlaying,frame,a=>{marks.value=a})}
  catch(err){failed.value=true;console.error(err)}
})
onUnmounted(()=>{narrow?.removeEventListener('change',size);scene?.dispose()})
</script>

<template>
  <main class="water-lab ys-lab">
    <div ref="host" class="ws-world" aria-label="拖动观察长江口咸潮入侵与上海供水，滚轮缩放"></div>
    <div v-if="failed" class="ws-box ws-error">场景加载失败，请检查浏览器对 WebGL 2 的支持。</div>
    <div v-for="l in marks" :key="l.name" class="ws-mark" :style="{left:l.x+'px',top:l.y+'px'}">
      <i :style="leader(l)"/><span :class="{active:s.stage===l.stage}" :style="{left:l.dx+'px',top:l.dy+'px'}">{{l.name}}</span>
    </div>
    <header class="ws-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>上海 · 青草沙水库</small><h1>长江口咸潮入侵与上海供水</h1></div>
    </header>
    <nav class="ws-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="openHelp"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside v-mobile-story class="ws-story ws-box">
      <div class="ws-over"><b>{{phase}}</b><i/><small>表层流向 · {{flow}}</small></div>
      <h2>{{story[0]}}</h2><p>{{story[1]}}</p>
      <div class="ws-key"><b>纵剖面 · 表层与底层</b><span>盐度指数</span></div>
      <svg class="ys-cut" viewBox="0 0 300 89" role="img" aria-label="较咸水体从右侧东海伸向上游的纵剖面">
        <defs><clipPath id="ys-river"><rect x="0" y="15" width="300" height="48" rx="4"/></clipPath></defs>
        <g clip-path="url(#ys-river)">
          <rect y="15" width="300" height="48" fill="#50beaf"/>
          <polygon :points="wedge" fill="#2268ac"/>
          <path :d="'M'+px(state.front)+' 15L'+px(state.front-state.wedge)+' 63'" stroke="#ffda65" stroke-width="3"/>
          <line :x1="px(intake)" :x2="px(intake)" y1="14" y2="64" stroke="white" stroke-dasharray="3 2"/>
        </g>
        <g v-for="(x,i) in stations" :key="x" :transform="'translate('+px(x)+' 0)'" text-anchor="middle">
          <text y="11">{{['上游','闸外','近海'][i]}}</text><circle cy="16" r="3" fill="#eeac45"/>
          <text y="37" fill="white" font-weight="bold" font-size="15">{{indexLabel(indexAt(state,x))}}</text>
        </g>
        <text y="80" fill="#167669">上游 · 较淡</text><text x="150" y="80" text-anchor="middle">金线 50</text><text x="300" y="80" text-anchor="end" fill="#1961a0">较咸 · 东海</text>
      </svg>
      <div class="ws-key"><b :class="{warn:!state.clean}">闸外 {{indexLabel(state.salt)}} · {{gate}}</b><span>储备 {{amount(state.stock)}}</span></div>
      <div class="ys-stock"><i :style="{width:state.stock+'%'}"/></div>
    </aside>
    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ws-guide" light variant="control"
      title="河口观测站" :initial-top="92" :initial-right="22" :min-width="266" :min-height="210" :bottom-inset="inset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="ws-body">
        <div class="ws-row ws-tabs"><button v-for="(a,i) in tabs" :key="a" :aria-pressed="tab===i" @click="switchTab(i)">{{a}}</button></div>
        <template v-if="tab===0">
          <div v-for="f in factors" :key="f.key">
            <div class="ws-caption">{{f.title}}<small v-if="f.key==='wind'">正面入侵情景</small></div>
            <div class="ws-row"><button v-for="(a,i) in f.labels" :key="a" :aria-pressed="options[f.key]===i" @click="pause();options[f.key]=i">{{a}}</button></div>
          </div>
          <p>青绿较淡，蓝色较咸。金线标出表层指数 50 的位置，白箭头指示局部表流。转流前后，两者移动方向可能不同。</p>
          <div class="ws-row"><button @click="seek(.5);view(2)">高潮看闸</button><button @click="switchTab(1)">试做调度</button></div>
        </template>
        <template v-else-if="tab===1">
          <div class="ws-caption">取水方案<small>{{factors[0].labels[options.runoff]}} · {{factors[1].labels[options.tide]}}潮差 · 偏北风{{factors[2].labels[options.wind]}}</small></div>
          <div class="ws-row"><button v-for="a in plans" :key="a.id" :aria-pressed="plan===a.id" @click="choose(a.id)">{{a.name}}</button></div>
          <template v-if="plan==='manual'">
            <div class="ws-caption">点击时段安排取水<small>重算整个潮周期</small></div>
            <div class="ws-grid"><button v-for="(k,i) in ['初涨','后涨','初落','后落']" :key="k" :aria-pressed="schedule[i]" @click="pause();schedule[i]=!schedule[i]">{{k}} · {{schedule[i]?'取':'停'}}</button></div>
          </template>
          <p>起始储备 56 份，全程需水 78 份。闸外指数达到 50 时保护停取。{{plan==='auto'?'线下自动取水。':plan==='manual'?'高盐时即使排了班也会停取。':'只用库内储备。'}}</p>
          <div class="ws-caption">本轮结束预测<small>相对水量 · 份</small></div>
          <div class="ws-meter"><div>补入<b>{{amount(end.taken)}}</b></div><div>剩余<b>{{amount(end.stock)}}</b></div><div>缺水<b>{{amount(end.short)}}</b></div></div>
          <div class="ws-row"><button @click="seek(0);view(2);play()">从头看闸</button><button @click="seek(1);view(3)">看期末储备</button></div>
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
          <button role="switch" :aria-checked="s.detail" :aria-pressed="s.detail" @click="s.detail=!s.detail"><i/>江面流向</button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="ws-views ws-box"><button v-for="(v,i) in views" :key="v" :aria-label="v" :aria-pressed="s.view===i" @click="view(i)"><Icon :name="['eye','top','walk','section'][i]!" :size="16"/><span>{{v}}</span><span class="brief">{{['全景','俯瞰','泵闸','水库'][i]}}</span></button></nav>
    <div class="ws-deck ws-box">
      <button class="ws-play" @click="play"><Icon :name="playing?'pause':'play'" :size="15"/>{{playing?'暂停':s.progress>=1?'重播':s.progress>0?'继续':'观察一潮'}}</button>
      <div class="ws-time">
        <div><strong>{{phase}} · {{+(s.progress*100).toFixed(1)}}%</strong><small>一轮潮汐 · {{gate}}</small></div>
        <input type="range" min="0" max="1000" aria-label="演示进度" :value="Math.round(s.progress*1000)" :style="{'--done':s.progress*100+'%'}" @input="seek(($event.target as HTMLInputElement).valueAsNumber/1000)">
        <div><button v-for="(a,i) in stages" :key="a" :aria-pressed="s.stage===i" @click="seek(i/4)">{{a}}</button></div>
      </div>
      <button aria-label="切换速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ws-help ws-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>上海 · 青草沙水库</small>
      <h2>上海怎样避咸蓄淡？</h2>
      <p>青草沙水库位于长兴岛北侧。取水泵闸在水质适合时补充原水，咸潮来临时可暂停取水，由储备供水。原水经输水系统进入水厂处理。储备只计可调用的淡水。储备耗尽时输水停止，模型仍保留库底水层。</p>
      <h3>潮位、流向和盐度要分开看</h3>
      <p>涨潮时向陆的潮流会与向海的径流叠加。白箭头表示两者合成后的表层流向。水色表示相对盐度，金线是过渡带中的一条等值线。本例小潮时混合较弱，较咸的水更易沿底层深入。增大潮差后，盐度分界往复移动的范围加大，底层与表层的差异缩小。</p>
      <p>本课只演示北港下游正面入侵。实际还会发生北支倒灌，风、潮汐混合、前期径流都会影响盐度。小潮也可能发生咸潮。</p>
      <h3>如何做对照？</h3>
      <p>在高潮固定潮差和风，改变来水，再把来水设为偏枯，比较持续偏北风的影响。切换方案会从同一起点重算。颜色、闸外表层指数、停取线、库水消耗和地形比例都是教学假设，不能据此判断实际水质或指导调度。</p>
    </dialog>
  </main>
</template>
