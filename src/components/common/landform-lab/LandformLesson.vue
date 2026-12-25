<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
const logoUrl='https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png'
import {computed,nextTick,onBeforeUnmount,onMounted,reactive,ref,watch} from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from './Icon.vue'
import ReactionLens from './ReactionLens.vue'
import {createScene} from './scene'
import {clamp,validConditions} from './math'
import type {Conditions,Lesson,Process} from './types'
import './lab.css'
import './mobile-panels.css'
import {useMobilePanels} from './mobile-panels'
const mobilePanels=useMobilePanels()
const props=defineProps<{lesson:Lesson}>(),lesson=props.lesson
const guideTabs=['形成过程','观察形态','条件对比']
const guideTab=ref(0)
const compareFolded=ref(false)
const narrow=ref(innerWidth<850)
function resizePanels(){narrow.value=innerWidth<850}
function togglePanel(){
  panel.value=!panel.value
}
function openComparison(){
  playing.value=false
  compareFolded.value=false
  compare.value=true
  if(narrow.value)panel.value=false
}
const guideBody=ref<HTMLElement>()
watch(guideTab,()=>{guideBody.value?.parentElement?.scrollTo(0,0)})
const initialProgress=clamp(lesson.initialProgress??0),demandTimeline=lesson.id==='danxia-landform'||lesson.id==='karst-evolution'
const host=ref<HTMLElement>(),dialog=ref<HTMLDialogElement>(),ready=ref(false),error=ref(''),conditions=reactive({...lesson.defaults}),progress=ref(initialProgress),playing=ref(false),preview=ref(false),speed=ref(1),panel=ref(true),collapsed=ref(false),labels=ref(true),rain=ref(initialProgress!==1),section=ref(false),autoTour=ref(lesson.id==='danxia-landform'),roaming=ref(false),modal=ref(false),infoTab=ref('lesson'),focus=ref(''),view=ref('overview'),notice=ref(''),compare=ref(false)
const compareVisible=computed(()=>compare.value&&!(narrow.value&&panel.value))
function resolvedProcess(p?:Process){return p&&lesson.processRange?{...p,...lesson.processRange(p,conditions)}:p}
const detail=ref(false),modelStatus=ref('');const processId=ref(''),activeProcess=computed(()=>resolvedProcess(lesson.processes?.find(p=>p.id===processId.value)))
const stageIndex=computed(()=>{let i=0;lesson.stages.forEach((s,n)=>{if(progress.value>=s.p-.001)i=n});return i}),stage=computed(()=>lesson.stages[stageIndex.value]!),focused=computed(()=>lesson.features.find(f=>f.id===focus.value)),playLabel=computed(()=>playing.value?'暂停':activeProcess.value?(progress.value>=activeProcess.value.to?'再看一次':'继续观察'):preview.value?'开始演变':progress.value>=1?'重新播放':progress.value>0?'继续':'开始')
type RecordItem={id:string;name:string;conditions:Conditions}
const records=ref<RecordItem[]>([]),referenceId=ref(''),reference=computed(()=>records.value.find(r=>r.id===referenceId.value)),changes=computed(()=>reference.value?lesson.parameters.filter(p=>reference.value!.conditions[p.id]!==conditions[p.id]).length:0),store='geo-'+lesson.id+'-v1'
let scene:ReturnType<typeof createScene>|undefined,raf=0,previous=0,timer:ReturnType<typeof setTimeout>|undefined,panelBeforeRoam=true
function tell(s:string){clearTimeout(timer);notice.value=s;timer=setTimeout(()=>notice.value='',4800)}
const conditionMessage=computed(()=>lesson.conditionMessage?.(conditions))
function sync(){scene?.update({progress:progress.value,conditions,active:!modal.value,playing:playing.value,labels:labels.value,rain:rain.value,section:section.value,focus:focus.value,detail:detail.value,eventActive:!activeProcess.value?.event||playing.value,eventProgress:activeProcess.value?.event?clamp((progress.value-activeProcess.value.from)/(activeProcess.value.to-activeProcess.value.from)):lesson.id==='danxia-landform'&&focus.value==='collapse'&&!activeProcess.value?clamp((progress.value-.83)/.1):undefined,tracking:Boolean(playing.value&&view.value!=='manual'&&(activeProcess.value||lesson.id==='danxia-landform'&&['river','gorge'].includes(view.value)))})}
watch(()=>[progress.value,...Object.values(conditions),modal.value,labels.value,rain.value,section.value,focus.value,processId.value,playing.value,detail.value,panel.value,collapsed.value,compare.value],sync)
// 拖动或缩放只接管镜头，保留正在演示的局部过程及播放状态。
function takeCamera(){autoTour.value=false;view.value='manual'}
function leaveRoam(){if(roaming.value){roaming.value=false;panel.value=panelBeforeRoam}}
function fly(id:string,manual=true){leaveRoam();if(manual){autoTour.value=false;processId.value='';if(id!=='section')detail.value=false};view.value=id;focus.value='';sync();scene?.fly(id)}
function choose(id:string){
 if(!ready.value)return;
 if(lesson.id==='karst-evolution'&&id==='limestone'){startProcess('rain-soil');return}
 const direct:Record<string,string>={sediment:'sediments',redbeds:'lithification',uplift:'uplift',weathering:'weathering',collapse:'cliff-collapse'};
 if(lesson.id==='danxia-landform'&&direct[id]){startProcess(direct[id]!);return}
 processId.value='';detail.value=Boolean(lesson.detail&&['cave','river','stalactite','stalagmite','column','flowstone'].includes(id));leaveRoam();playing.value=false;preview.value=false;autoTour.value=false;focus.value=id;view.value=id;
 const f=lesson.features.find(f=>f.id===id);if(f?.section)section.value=true;else if(lesson.sectionName)section.value=false;sync();
 if(scene&&!scene.available(id)){
  const old=progress.value,history:Record<string,number>={sediment:.08,redbeds:.20,uplift:.29};progress.value=lesson.id==='danxia-landform'&&id in history?history[id]!:1;sync();
  if(!scene.available(id)){progress.value=old;focus.value='';sync();tell(lesson.id==='karst-evolution'&&conditions.rock===0?'当前条件与演变时段内，这一形态尚未显现。可比较水量、二氧化碳不同的情况。':'当前岩石条件下不会形成这一形态。可切换可溶岩体后观察。');return}
  const formation=lesson.processes?.find(p=>p.view===id);if(formation){progress.value=old;startProcess(formation.id);return}
  preview.value=progress.value===1;tell('已进入形态观察；点击开始演变，可从起点观看形成过程。')
 }
 scene?.fly(id)
}
function seek(p:number){
 const danxia=lesson.id==='danxia-landform'
 const onCliff=danxia&&view.value==='collapse'&&p>=.83&&p<=.93
 processId.value=onCliff?'cliff-collapse':''
 playing.value=false;preview.value=false;progress.value=clamp(p);focus.value=onCliff?'collapse':''
 rain.value=danxia?p>=.335&&!onCliff:true
}
function visit(i:number){const s=lesson.stages[i]!
 if(lesson.id==='danxia-landform'&&s.view==='collapse'){startProcess('cliff-collapse');return}
 seek(s.p);if(lesson.sectionName)section.value=['section','soil','infiltration','cave','river'].includes(s.view);rain.value=lesson.id==='danxia-landform'?s.p>=.335:true;fly(s.view,false);if(['weathering','collapse'].includes(s.view)){focus.value=s.view;if(s.view==='collapse')scene?.demonstrate()}}
function setCondition(id:string,value:number){
  if(conditions[id]===value)return
  processId.value='';detail.value=false;playing.value=false;preview.value=false;conditions[id]=value
  if(compare.value&&!compareFolded.value&&reference.value){
    tell('已暂停在相同进度，可拖动时间轴比较两组条件。')
    return
  }
  progress.value=0;rain.value=lesson.id==='karst-evolution';section.value=false;fly('overview',false)
  tell('已回到同一起点。其余条件保持不变，可保留条件做对比。')
}
function play(){if(!ready.value)return;detail.value=false;leaveRoam();if(activeProcess.value){if(!playing.value&&progress.value>=activeProcess.value.to){progress.value=activeProcess.value.from;if(activeProcess.value.event)scene?.demonstrate()}playing.value=!playing.value;return;}if(!autoTour.value||!['weathering','collapse'].includes(view.value))focus.value='';if(!playing.value&&(preview.value||progress.value>=1)){progress.value=0;rain.value=lesson.id==='karst-evolution';preview.value=false;section.value=false;fly('overview',false)}playing.value=!playing.value}
function reset(){guideTab.value=0;detail.value=false;processId.value='';playing.value=false;preview.value=false;progress.value=initialProgress;Object.assign(conditions,lesson.defaults);rain.value=initialProgress!==1;section.value=false;autoTour.value=lesson.id==='danxia-landform';compare.value=false;fly('overview',false);tell(initialProgress===1?'已恢复完整地貌全景，点击重新播放可查看形成过程。':'已复位到全景起点，保留的实验条件仍可用于对比。')}
function startProcess(id:string){const p=resolvedProcess(lesson.processes?.find(p=>p.id===id));if(!p||!ready.value)return;notice.value='';leaveRoam();playing.value=false;detail.value=false;processId.value=id;preview.value=false;autoTour.value=false;progress.value=p.from;section.value=Boolean(p.section);rain.value=Boolean(p.rain);fly(p.view,false);if(p.event)scene?.demonstrate();focus.value=p.view;playing.value=true;}
function nextProcess(){const ps=lesson.processes||[],i=ps.findIndex(p=>p.id===processId.value);if(ps.length)startProcess(ps[(i+1)%ps.length]!.id)}
function toggleSection(){processId.value='';section.value=!section.value;detail.value=Boolean(lesson.detail&&section.value);playing.value=false;fly(section.value?'section':'overview')}
function action(){if(!lesson.action)return;if(lesson.id==='danxia-landform'){startProcess('cliff-collapse');return;}playing.value=false;section.value=false;fly(lesson.action.view);scene?.demonstrate();focus.value=lesson.action.view;tell(lesson.action.note)}
function roam(){detail.value=false;processId.value='';playing.value=false;section.value=false;focus.value='';autoTour.value=false;panelBeforeRoam=panel.value;panel.value=false;compare.value=false;roaming.value=true;sync();scene?.roam()}
function motionDown(e:PointerEvent,id:string){e.preventDefault();(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);scene?.move(id,true)}
function motionUp(id:string){scene?.move(id,false)}
function describe(c:Conditions){return lesson.parameters.map(p=>p.values[c[p.id]!]).join(' · ')}
watch(referenceId,id=>{
  try{
    if(id)localStorage.setItem(store+'-selected',id)
    else localStorage.removeItem(store+'-selected')
  }catch{ /* 受限模式下仍可在本页切换。 */ }
})
function persist(){
  try{localStorage.setItem(store,JSON.stringify(records.value));return true}
  catch{tell('本机存储不可用，改动仅在当前页面生效。');return false}
}
function keep(){
  const found=records.value.find(r=>lesson.parameters.every(p=>r.conditions[p.id]===conditions[p.id]))
  const previous=referenceId.value
  if(found){
    referenceId.value=found.id
    openComparison()
    tell('已选中相同的记录。改变一项条件，观察两条曲线。')
    return
  }
  const n=records.value.reduce((m,r)=>Math.max(m,Number(r.name.replace(/\D/g,''))||0),0)+1
  const record={id:String(Date.now()),name:'记录 '+n,conditions:{...conditions}}
  records.value=[...records.value.slice(-3),record]
  referenceId.value=records.value.some(r=>r.id===previous)?previous:records.value[records.value.length-2]?.id??record.id
  openComparison()
  if(persist())tell('已保留条件。拖动时间轴，可同步更新两组剖面。')
}
function remove(){
  records.value=records.value.filter(r=>r.id!==referenceId.value)
  referenceId.value=records.value[records.value.length-1]?.id||''
  persist()
  if(!records.value.length)compare.value=false
}
// 三条曲线共用一组坐标轴，避免条件变化后峰顶或谷底被裁掉。
const profiles=computed(()=>{
  const initial=lesson.profile(lesson.referenceProgress??0,lesson.defaults)
  const current=lesson.profile(progress.value,conditions)
  const saved=lesson.profile(progress.value,reference.value?.conditions??lesson.defaults)
  const min=Math.min(0,...initial,...current,...saved)
  const max=Math.max(1,...initial,...current,...saved)
  const path=(ys:number[])=>ys.map((y,i)=>(i?'L':'M')+(8+i/(ys.length-1)*284).toFixed(2)+','+
    (126-(y-min)/(max-min)*116).toFixed(2)).join(' ')
  return {initial:path(initial),current:path(current),saved:path(saved)}
})
function showInfo(){playing.value=false;modal.value=true;nextTick(()=>dialog.value?.showModal())}
function closeInfo(){dialog.value?.close();modal.value=false}
function keys(e:KeyboardEvent){if(e.key==='Escape'&&roaming.value&&!modal.value)fly('overview')}
function scheduleTimeline(){if(!demandTimeline)return;cancelAnimationFrame(raf);raf=0;previous=0;if(playing.value&&!modal.value&&!document.hidden)raf=requestAnimationFrame(frame)}
watch(()=>[playing.value,modal.value],scheduleTimeline)
function visibility(){previous=0;scheduleTimeline()}
watch(stageIndex,n=>{if(!playing.value||activeProcess.value)return;const s=lesson.stages[n]!;rain.value=lesson.id==='danxia-landform'?s.p>=.335:true;if(autoTour.value){section.value=Boolean(lesson.sectionName&&['section','soil','infiltration','cave','river'].includes(s.view));fly(s.view,false);if(['weathering','collapse'].includes(s.view)){focus.value=s.view;if(s.view==='collapse')scene?.demonstrate()}}})
function frame(t:number){const dt=Math.min(.25,(t-(previous||t))/1000);if(t-previous<50){raf=requestAnimationFrame(frame);return}previous=t;if(playing.value&&!modal.value&&!document.hidden){const p=activeProcess.value,end=p?.to??1,rate=p?(p.to-p.from)/p.duration:1/lesson.duration;const waitingForCliff=lesson.id==='danxia-landform'&&focus.value==='collapse'&&scene?.isFlying()
 if(!waitingForCliff)progress.value=Math.min(end,progress.value+dt*speed.value*rate);if(progress.value>=end){playing.value=false;if(!p?.event)tell(p?'本段观察结束，可再看一次或选择其他过程。':'本轮结束。可以保留条件，再改变一项比较。')}}if(!demandTimeline||playing.value&&!modal.value&&!document.hidden)raf=requestAnimationFrame(frame)}
onMounted(async()=>{window.addEventListener('resize',resizePanels);try{const value:unknown=JSON.parse(localStorage.getItem(store)||'[]');if(Array.isArray(value))records.value=value.filter((r):r is RecordItem=>r&&typeof r.id==='string'&&r.id.length<80&&typeof r.name==='string'&&r.name.length<30&&validConditions(r.conditions,lesson.parameters)).slice(-4);const last=localStorage.getItem(store+'-selected');referenceId.value=records.value.find(r=>r.id===last)?.id||records.value[records.value.length-1]?.id||''}catch{}await nextTick();try{if(host.value){scene=createScene(host.value,lesson,choose,takeCamera,s=>error.value=s,s=>modelStatus.value=s);ready.value=true;sync();scene.fly('overview')}}catch(e){console.error(e);error.value='场景加载失败，请刷新后重试。'}window.addEventListener('keydown',keys);document.addEventListener('visibilitychange',visibility);if(demandTimeline)scheduleTimeline();else raf=requestAnimationFrame(frame)})
onBeforeUnmount(()=>{window.removeEventListener('resize',resizePanels);cancelAnimationFrame(raf);clearTimeout(timer);scene?.dispose();window.removeEventListener('keydown',keys);document.removeEventListener('visibilitychange',visibility)})
</script>
<template>
 <main class="lab-page" data-landform-panels :class="[lesson.id,{underground:section}]" :style="{'--l-accent':lesson.accent}" @contextmenu.prevent>
  <div ref="host" class="lab-scene"/><div class="lab-shade"/>
  <header class="lab-header"><div class="l-brand"><img :src="logoUrl" alt="智地有申" draggable="false"/><div><p>{{ lesson.kicker }}</p><h1>{{ lesson.title }}</h1><span>{{ lesson.subtitle }}</span></div></div><div class="l-actions"><button class="l-icon l-glass" aria-label="复位" :disabled="!ready" @click="reset"><Icon name="reset"/></button><button class="l-icon l-glass" aria-label="教材说明" @click="showInfo"><Icon name="info"/></button><button class="l-panel-button l-glass" :aria-expanded="panel" :aria-label="panel?'收起操作':'展开操作'" @click="togglePanel"><Icon name="panel"/><span>{{ panel?'收起操作':'展开操作' }}</span></button></div></header>
  <section v-if="!roaming&&(!compareVisible||compareFolded)" v-mobile-story class="lab-story"><div class="l-eyebrow"><b>{{ activeProcess?'过程 '+String((lesson.processes||[]).findIndex(p=>p.id===activeProcess?.id)+1).padStart(2,'0'):focused?'观察':`0${stageIndex+1}` }}</b><i/>{{ section?'剖开岩体，观察内部':'在地貌中寻找过程' }}</div><h2>{{ (detail?'精细剖面 · '+(focused?.name||'洞穴形态'):conditionMessage?.title||activeProcess?.title||focused?.name||stage.title) }}</h2><p>{{ (detail?(focused?.body||'近看洞厅起伏、洞顶滴石、洞底石笋和地下河。水滴从实际岩面落下；可点击标签飞近，或拖动旋转观察。'):conditionMessage?.body||activeProcess?.body||focused?.body||stage.body) }}</p><small>{{ detail?'已形成形态的精细参考模型 · 不对应时间轴当前进度':section?'剖切面用于观察；自然界的岩体并未被整齐切开。':'长期地质过程加速示意 · 不对应真实年份' }}</small><button v-if="lesson.id==='karst-evolution'&&!activeProcess&&progress<.20" class="l-detail-button" @click="startProcess('rain-soil')">观察降水吸收与入渗 ↗</button><button v-if="activeProcess" class="l-detail-button" @click="nextProcess">观察下一个过程 ↗</button><button v-if="lesson.action" class="l-detail-button" :disabled="!ready" @click="action"><Icon name="eye" :size="16"/>{{ lesson.action.name }} ↗</button><button v-if="lesson.sectionName" class="l-detail-button" :disabled="!ready" @click="toggleSection"><Icon name="section" :size="16"/>{{ section?'返回地表':lesson.sectionName }}</button></section>
  <div v-if="!ready||error" class="lab-loading" role="status"><Icon name="eye" :size="30"/><span>{{ error||'正在进入地貌场景…' }}</span></div>
  <FloatingFeatureCard mobile-slide v-if="panel&&!roaming" v-model:collapsed="collapsed" class="lab-control l-guide-card" :title="lesson.id==='danxia-landform'?'丹霞导览':'岩溶导览'" light
    variant="control" :initial-top="92" :initial-bottom="mobilePanels?148:undefined" :initial-right="mobilePanels?10:24" :bottom-inset="mobilePanels?148:132" :min-width="278" :min-height="240">
   <template #title-prefix>
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
     <path d="M2 17 5 6h5l2 6 3-9h4l3 14M3 13h8m3-5h6M2 20h20" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>
   </template>
   <template #header-meta><button v-if="narrow&&compare" class="l-edit-conditions" @pointerdown.stop @click="openComparison">查看对照</button></template>
   <div ref="guideBody" class="l-control-body">
    <nav class="l-guide-tabs" aria-label="导览内容">
     <button v-for="(tab,i) in guideTabs" :key="tab" :aria-pressed="guideTab===i" @click="guideTab=i">{{ tab }}</button>
    </nav>
    <ReactionLens v-if="guideTab!==2&&lesson.id==='karst-evolution'&&(section||focus==='limestone')" :progress="progress" :water="conditions.water!" :co2="conditions.co2!" :rock="conditions.rock!" :deposits="processId==='deposits'||['stalactite','stalagmite','column','flowstone'].includes(focus)" :running="playing"/>
    <div v-if="lesson.processes" v-show="guideTab===0" class="l-process-grid">
     <button v-for="(p,i) in lesson.processes" :key="p.id" :class="{selected:processId===p.id}" @click="startProcess(p.id)"><small>{{ String(i+1).padStart(2,'0') }}</small>{{ p.name }}<span>↗</span></button>
    </div>
    <div v-show="guideTab===1" class="l-feature-grid">
     <button v-for="f in lesson.features.filter(f=>!f.labelOnly)" :key="f.id" :class="{selected:focus===f.id}" :disabled="!ready" @click="choose(f.id)">{{ f.name }}<span>↗</span></button></div>
    <div v-show="guideTab===2">
    <div class="l-conditions"><div class="l-field-title">改变条件 <span>{{ compare&&!compareFolded?'保持相同进度':'从同一起点重新观察' }}</span></div><fieldset v-for="p in lesson.parameters" :key="p.id"><legend>{{ p.name }}</legend><div class="l-options"><button v-for="(name,i) in p.values" :key="name" :aria-pressed="conditions[p.id]===i" @click="setCondition(p.id,i)">{{ name }}</button></div><p class="l-note">{{ p.note }}</p></fieldset></div>
    <div class="l-metric"><span>{{ lesson.metricName }}<small>固定样线 · 模型相对值</small></span><strong>{{ lesson.metric(progress,conditions).toFixed(1) }}<small>%</small></strong></div><button class="l-save" @click="keep"><Icon name="save" :size="16"/>保留条件并对比</button><button v-if="records.length&&(!compareVisible||compareFolded)" class="l-link" @click="openComparison">查看 {{ records.length }} 组条件</button>
    </div>
    <div class="l-tools"><button role="switch" class="l-switch" :aria-checked="labels" @click="labels=!labels"><i/>形态标注</button><button role="switch" class="l-switch" :aria-checked="rain" @click="rain=!rain"><i/>{{ lesson.id==='danxia-landform'?'降水与坡面径流':'降水与水流' }}</button><button v-if="lesson.sectionName" role="switch" class="l-switch" :aria-checked="section" @click="toggleSection"><i/>地下剖面</button><button role="switch" class="l-switch l-wide" :aria-checked="autoTour" @click="autoTour=!autoTour"><i/>随阶段飞近观察</button></div><p class="l-note">{{ lesson.id==='danxia-landform'?'关闭降水后，河水仍会流动。上方的降水条件会影响流速和下切程度。':'降水、水流与湿润效果可开关，有效水量及累计侵蚀由上方条件控制。' }}</p><p class="l-note l-boundary">{{ lesson.boundary }}</p>
   </div>
  </FloatingFeatureCard>
  <FloatingFeatureCard mobile-slide v-if="compareVisible&&reference&&!roaming" v-model:collapsed="compareFolded"
    class="lab-compare" title="同进度剖面对照" light variant="data" :initial-left="27" :initial-top="130"
    :bottom-inset="mobilePanels?148:183" :min-width="280" :min-height="250">
   <template #header-meta>
    <button v-if="narrow" class="l-edit-conditions" @pointerdown.stop @click="guideTab=2;panel=true;collapsed=false">修改条件</button>
    <button class="l-close" aria-label="关闭条件对比" @pointerdown.stop @click="compare=false"><Icon name="close" :size="16"/></button>
   </template>
   <div class="l-compare-body">
    <label for="l-record">对照条件 <small>本机最多保留 4 组</small></label>
    <select id="l-record" v-model="referenceId">
     <option v-for="r in records" :key="r.id" :value="r.id">{{ r.name }} · {{ describe(r.conditions) }}</option>
    </select>
    <div class="l-chart-key"><span>当前</span><span>对照</span><span>{{ lesson.referenceProgress?'抬升后基准':'初始' }}</span></div>
    <svg class="l-profile" viewBox="0 0 300 136" role="img" aria-label="同一位置和同一进度的地形剖面">
     <path class="l-gridline" d="M8 12H292M8 50H292M8 88H292M8 126H292"/>
     <path class="l-original" :d="profiles.initial"/>
     <path class="l-current" :d="profiles.current"/>
     <path class="l-saved" :d="profiles.saved"/>
    </svg>
    <p class="l-note">{{ changes===0?'条件一致，曲线重合。试着改变一项条件。':changes===1?'已改变一项条件，可沿时间轴同步比较。':'多项条件不同，不能据此判断单一因素的影响。' }}</p>
    <div class="l-measure">{{ lesson.metricName }} <small>进度 {{ Math.round(progress*100) }}%</small></div>
    <div class="l-compare-numbers">
     <span>当前 <b>{{ lesson.metric(progress,conditions).toFixed(1) }}%</b></span>
     <span>对照 <b>{{ lesson.metric(progress,reference.conditions).toFixed(1) }}%</b></span>
    </div>
    <button class="l-delete" @click="remove"><Icon name="trash" :size="15"/>删除所选记录</button>
   </div>
  </FloatingFeatureCard>
  <nav v-if="!roaming" class="lab-views l-glass" aria-label="场景观察方式"><button v-for="v in lesson.views" :key="v.id" :class="{selected:view===v.id}" :disabled="!ready" @click="section=v.id==='section';detail=Boolean(lesson.detail&&section);fly(v.id)"><Icon :name="v.icon" :size="16"/>{{ v.name }}</button><button :disabled="!ready" @click="roam"><Icon name="walk" :size="16"/>自由漫游</button></nav>
  <footer v-if="!roaming&&!detail" class="lab-footer l-glass" :style="{'--progress':progress*100+'%'}">
   <button class="l-play" :aria-label="playLabel" :disabled="!ready" @click="play"><Icon :name="playing?'pause':'play'"/><span>{{ playLabel }}</span></button><div class="l-track"><div class="l-track-copy"><span>{{ activeProcess?.name || stage.name }}</span><strong>{{ Math.round(progress*100) }}<small>%</small></strong><span>{{ describe(conditions) }}</span></div><input type="range" :value="progress*100" min="0" max="100" step=".1" aria-label="演变进度" @input="seek(Number(($event.target as HTMLInputElement).value)/100)"/><div class="l-stops"><button v-for="(s,i) in lesson.stages" :key="s.name" :aria-current="stageIndex===i?'step':undefined" @click="visit(i)"><small>0{{ i+1 }}</small>{{ s.name }}</button></div></div><button class="l-speed" :aria-label="`播放速度 ${speed} 倍，点击切换`" @click="speed=speed===4?1:speed*2">{{ speed }}×</button></footer>
  <footer v-if="detail&&!roaming" class="lab-footer l-glass l-detail-footer"><span>精细形态观察<small>参考模型展示已形成的形态；形成过程可分段观察。</small></span><button class="l-save" @click="detail=false;section=true;fly('section',false)">返回形成过程</button></footer><div v-if="modelStatus" class="lab-notice l-glass" role="status">{{ modelStatus }}</div>
  <div v-if="roaming" class="lab-roam"><div class="l-pad l-glass"><button v-for="m in ['forward','left','back','right']" :key="m" :class="m" :aria-label="({forward:'前进',left:'左移',back:'后退',right:'右移'} as Record<string,string>)[m]" @pointerdown="motionDown($event,m)" @pointerup="motionUp(m)" @pointercancel="motionUp(m)" @lostpointercapture="motionUp(m)"><Icon name="arrow"/></button></div><div class="l-vertical l-glass"><button @pointerdown="motionDown($event,'up')" @pointerup="motionUp('up')" @pointercancel="motionUp('up')" @lostpointercapture="motionUp('up')">上升</button><button @pointerdown="motionDown($event,'down')" @pointerup="motionUp('down')" @pointercancel="motionUp('down')" @lostpointercapture="motionUp('down')">下降</button></div><button class="l-exit l-glass" @click="fly('overview')">退出漫游</button><span>拖动环视 · WASD 移动 · E / 空格上升 · Q 下降 · Shift 加速</span></div>
  <Transition name="l-notice"><div v-if="notice" class="lab-notice l-glass" role="status">{{ notice }}</div></Transition>
  <dialog ref="dialog" class="lab-dialog" aria-labelledby="l-info-title" @cancel="modal=false" @close="modal=false" @click="($event.target===dialog)&&closeInfo()"><div class="l-dialog-inner"><header><div><small>教材与科学原理</small><h2 id="l-info-title">{{ lesson.title }}</h2></div><button aria-label="关闭说明" @click="closeInfo"><Icon name="close"/></button></header><nav><button :class="{selected:infoTab==='lesson'}" @click="infoTab='lesson'">教材与探究</button><button :class="{selected:infoTab==='science'}" @click="infoTab='science'">原理说明</button><button :class="{selected:infoTab==='sources'}" @click="infoTab='sources'">资料来源</button></nav><div v-if="infoTab==='lesson'" class="l-dialog-copy"><p>{{ lesson.lesson }}</p><h3>动手探究</h3><ol><li v-for="q in lesson.questions" :key="q">{{ q }}</li></ol><p class="l-callout">{{ lesson.boundary }}</p></div><div v-else-if="infoTab==='science'" class="l-dialog-copy"><template v-for="p in lesson.principles" :key="p.title"><h3>{{ p.title }}</h3><p>{{ p.body }}</p></template></div><ol v-else class="l-source-list"><li v-for="s in lesson.sources" :key="s.url"><a :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.title }} ↗</a><p>{{ s.note }}</p></li></ol></div></dialog>
 </main>
</template>
