<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import {computed,nextTick,onBeforeUnmount,onMounted,reactive,ref,watch} from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from './Icon.vue'
import {createMushroomScene} from './scene'
import {DEFAULTS,FEATURES,HEIGHT,ROCK,SAND,SOURCES,STAGES,WIND,clamp,doseAt,rockPoint,neckLoss,valid,type Conditions,type Feature,type Motion,type View} from './model'
import './mushroom.css'
import {WIND_FORMS,windFormStage,windFormLabels,type WindForm} from './wind-forms-model'
import {COMPLETE_FORMS,type FormProgress} from './landforms'
import { useMobilePanels } from '@/components/common/landform-lab/mobile-panels'
import '@/components/common/landform-lab/mobile-panels.css'

const mobilePanels = useMobilePanels()

const conditionTab=ref(false)
const formFocus=ref<WindForm|null>(null),formPlaying=ref(false),formsProgress=reactive<FormProgress>({...COMPLETE_FORMS}),visitedForms=new Set<WindForm>()
const formInfo=computed(()=>WIND_FORMS.find(f=>f.id===formFocus.value)),formStage=computed(()=>formFocus.value?windFormStage(formFocus.value,formsProgress[formFocus.value]):null)
const shownProgress=computed(()=>formFocus.value?formsProgress[formFocus.value]:wallOpen.value?micro.value:progress.value),isPlaying=computed(()=>formFocus.value?formPlaying.value:wallOpen.value?microPlaying.value:playing.value)
const formParts=computed(()=>formFocus.value?windFormLabels(formFocus.value,formsProgress[formFocus.value]):[])
const formPart=computed(()=>formParts.value.find(p=>focus.value===formFocus.value+':'+p.id))
const formWind = reactive(Object.fromEntries(WIND_FORMS.map(f=>[f.id,{...DEFAULTS}])) as Record<WindForm,Conditions>)
const currentConditions = computed(() => formFocus.value ? formWind[formFocus.value] : conditions)
const formInactive=computed(()=>currentConditions.value.wind===0||(formFocus.value!=='basin'&&currentConditions.value.sand===0))
function exploreForm(id:WindForm,part?:Feature){if(!ready.value)return;conditionTab.value=false;leaveRoam();playing.value=false;microPlaying.value=false;wallOpen.value=false;detail.value=false;autoTour.value=false;panelOpen.value=true;compareOpen.value=false;heightOpen.value=false;formFocus.value=id;focus.value=part??id;view.value='feature';if(!visitedForms.has(id)){visitedForms.add(id);formsProgress[id]=0;formPlaying.value=!formInactive.value}else formPlaying.value=false;sync();scene?.focus(part??id)}
function completeForm(){if(!formFocus.value||formInactive.value)return;formsProgress[formFocus.value]=1;formPlaying.value=false;sync();scene?.focus(formFocus.value)}

const host=ref<HTMLElement>(),dialog=ref<HTMLDialogElement>(),ready=ref(false),error=ref(''),conditions=reactive<Conditions>({...DEFAULTS})
const progress=ref(0),playing=ref(false),preview=ref(false),speed=ref(1),panelOpen=ref(true),collapsed=ref(false),labels=ref(true),wind=ref(true),sand=ref(true),outline=ref(false),autoTour=ref(true),detail=ref(false),roaming=ref(false),modal=ref(false),infoTab=ref('lesson'),focus=ref<Feature|null>(null),view=ref<View|'feature'>('overview'),notice=ref(''),compareOpen=ref(false),heightOpen=ref(false)
const micro=ref(0),microPlaying=ref(false),wallOpen=ref(false)
const MICRO_STAGES=[
 {p:0,short:'原始岩壁',title:'从完整岩壁与孔隙开始',niche:'含沙气流到达岩面，沙粒撞击后反弹。完整岩壁还没有形成较大的凹穴。',honeycomb:'先看完整岩壁与原有孔隙。孔隙湿润是配套环境，蜂窝状孔洞尚未形成。'},
 {p:.12,short:'磨蚀与松动',title:'磨蚀持续，岩粒逐渐松动',niche:'沙粒持续撞击较易侵蚀的部位，岩面逐步后退；磨蚀留下的凹穴开始加深。',honeycomb:'盐结晶参与孔隙风化，使岩粒松动。右侧浅色颗粒表示放大的结晶示意，不能把它等同于风沙磨蚀。'},
 {p:.42,short:'剥落与搬运',title:'岩粒剥落，碎屑被搬走',niche:'磨下的碎屑离开岩面，凹穴继续向岩体内部扩大；沙粒撞击和反弹经过放大。',honeycomb:'松动的岩粒从孔隙边缘剥落，风把碎屑带走。不同部位后退程度不同，小孔洞逐渐显露。'},
 {p:.85,short:'凹穴与薄壁',title:'保留下来的凹穴与薄壁',niche:'较大的不规则凹穴加深，周围较耐蚀的岩体相对保留，呈现岩壁壁龛。',honeycomb:'大小不一的小孔洞之间保留薄壁，形成蜂窝状外观；不能将所有蜂窝状孔洞都归为单纯风蚀。'},
] as const
const microStageIndex=computed(()=>micro.value<.12?0:micro.value<.42?1:micro.value<.85?2:3),microStage=computed(()=>MICRO_STAGES[microStageIndex.value]!)
const wallStory=computed(()=>focus.value==='niche'?microStage.value.niche:focus.value==='honeycomb'?microStage.value.honeycomb:`左侧壁龛：${microStage.value.niche} 右侧蜂窝：${microStage.value.honeycomb}`)
const dose=computed(()=>doseAt(progress.value,conditions)),stageIndex=computed(()=>progress.value<.18?0:progress.value<.48?1:progress.value<.88?2:3),stage=computed(()=>STAGES[stageIndex.value]!),focused=computed(()=>FEATURES.find(f=>f.id===focus.value))
const inactive=computed(()=>conditions.wind===0||conditions.sand===0),playLabel=computed(()=>wallOpen.value?(microPlaying.value?'暂停形成':micro.value>=1?'重播形成':micro.value>0?'继续形成':'开始形成'):formFocus.value?(formPlaying.value?'暂停形成':shownProgress.value>=1?'重播形成':'播放形成'):playing.value?'暂停':preview.value?'开始演变':progress.value>=1?'重新播放':progress.value>0?'继续':'开始')
const storyTitle=computed(()=>wallOpen.value?`${focused.value?.name||'岩壁凹穴'} · ${microStage.value.title}`:(formPart.value?formInfo.value!.name+' · '+formPart.value.title:formStage.value?.title)||(view.value==='overview'||view.value==='top'?'同一岩原 · 多种风蚀形态':focused.value?.name)||(conditions.wind===0?'静风：磨蚀暂停':conditions.sand===0?'有风无沙：缺少磨蚀介质':detail.value?'跟着沙粒看磨蚀':stage.value.title))
const storyBody=computed(()=>wallOpen.value?wallStory.value:formFocus.value?(formInactive.value?'当前缺少作用条件，地形停止侵蚀。已有形态保留，调整风力或含沙量再观察。':formPart.value?.note||formStage.value!.text):((view.value==='overview'||view.value==='top')?'点击地貌标注或右侧名称，飞近观察原地表怎样被移除。不同岩性、节理与地表物质，形成不同地貌；这些不是一个先后阶段序列。':focused.value?.body)||(conditions.wind===0?'没有起沙风，本模型中的风沙搬运和磨蚀停止；已有岩体形状保持不变。':conditions.sand===0?'风线仍在流动，但没有沙粒冲击，模型不发生风沙磨蚀。现实中的其他风化作用不在这组实验中演示。':detail.value?'沙粒撞击岩石下部后反弹，磨下的碎屑离开岩面。注意：下部含沙量较大，不表示下部风速更大。':stage.value.body))
type RecordItem={id:string;name:string;conditions:Conditions}
const STORE='geo-wind-eroded-mushroom-v1',records=ref<RecordItem[]>([]),referenceId=ref(''),reference=computed(()=>records.value.find(r=>r.id===referenceId.value)),changes=computed(()=>reference.value?(['wind','sand','rock'] as const).filter(k=>reference.value!.conditions[k]!==conditions[k]).length:0)
let scene:ReturnType<typeof createMushroomScene>|undefined,raf=0,previous=0,timer:ReturnType<typeof setTimeout>|undefined,panelBeforeRoam=true,panelBeforeDetail=true
function tell(s:string){clearTimeout(timer);notice.value=s;timer=setTimeout(()=>notice.value='',4500)}
function sync(){scene?.update({dose:dose.value,conditions:{...(wallOpen.value?DEFAULTS:currentConditions.value),rock:conditions.rock},active:!modal.value,labels:labels.value,wind:wind.value,sand:sand.value,outline:outline.value,detail:detail.value,micro:micro.value,microActive:microPlaying.value,wallMode:wallOpen.value,formFocus:formFocus.value,formsProgress:{...formsProgress},overview:view.value==='overview'||view.value==='top'})}
watch(()=>[dose.value,conditions.rock,currentConditions.value.wind,currentConditions.value.sand,modal.value,labels.value,wind.value,sand.value,outline.value,detail.value,micro.value,microPlaying.value,wallOpen.value,formFocus.value,formsProgress.castle,formsProgress.basin,formsProgress.pillar,formsProgress.remnant,view.value],sync)
watch(detail,(v,old)=>{if(v){panelBeforeDetail=panelOpen.value;panelOpen.value=false;compareOpen.value=false;heightOpen.value=false}else if(old)panelOpen.value=panelBeforeDetail},{flush:'sync'})
function leaveRoam(){if(roaming.value){roaming.value=false;panelOpen.value=panelBeforeRoam}}
function go(v:View,manual=true){formFocus.value=null;formPlaying.value=false;const entering=v==='wall'&&!wallOpen.value;wallOpen.value=v==='wall';if(entering){conditionTab.value=false;micro.value=0}if(wallOpen.value){playing.value=false;preview.value=false;panelOpen.value=true;compareOpen.value=false;heightOpen.value=false}if(entering)microPlaying.value=true;else if(!wallOpen.value)microPlaying.value=false;leaveRoam();if(manual)autoTour.value=false;if(v!=='abrasion')detail.value=false;focus.value=null;view.value=v;if(wallOpen.value)panelOpen.value=true;sync();scene?.fly(v)}
function choose(id:Feature){if(!ready.value)return;const f=WIND_FORMS.find(f=>f.id===id.split(':')[0]);if(f){exploreForm(f.id,id);return}formFocus.value=null;formPlaying.value=false;const entering=(id==='niche'||id==='honeycomb')&&!wallOpen.value;wallOpen.value=id==='niche'||id==='honeycomb';if(wallOpen.value){playing.value=false;preview.value=false;panelOpen.value=true;compareOpen.value=false;heightOpen.value=false}if(entering)micro.value=0;if(entering)microPlaying.value=true;else if(!wallOpen.value)microPlaying.value=false;leaveRoam();playing.value=false;preview.value=false;detail.value=false;autoTour.value=false;focus.value=id;view.value='feature';if(wallOpen.value)panelOpen.value=true;sync();scene?.focus(id)}
function seek(p:number){if(formFocus.value){if(formInactive.value){formPlaying.value=false;tell(currentConditions.value.wind===0?'静风，当前地貌不发生风蚀。':'缺少沙粒，当前不发生风沙磨蚀。');return}formsProgress[formFocus.value]=clamp(p);formPlaying.value=false;return}if(wallOpen.value){micro.value=clamp(p);microPlaying.value=false;return}wallOpen.value=false;microPlaying.value=false;playing.value=false;preview.value=false;progress.value=clamp(p);focus.value=null;detail.value=false}
function visit(i:number){seek(STAGES[i]!.p);go(STAGES[i]!.view,false)}
function setCondition(k:keyof Conditions,v:number){if(currentConditions.value[k]===v)return
  if(formFocus.value){
    currentConditions.value[k]=v
    if(formInactive.value) formPlaying.value=false
    sync()
    tell(formInactive.value?'风蚀已暂停，保留当前形态。':'只改变当前地貌的风沙条件，保留已有侵蚀进度。')
    return
  }
  leaveRoam();playing.value=false;preview.value=false;detail.value=false
  conditions[k]=v
  if (comparing.value) { tell('进度已暂停，可对照同一时刻的轮廓。'); return }
  progress.value=0;go('mushroom',false);tell('已回到同一块原始岩体，其余条件保持不变。')
}
function play(){if(!ready.value)return;if(wallOpen.value){if(micro.value>=1)micro.value=0;microPlaying.value=!microPlaying.value;return}if(formFocus.value){if(formInactive.value){formPlaying.value=false;tell(currentConditions.value.wind===0?'静风，当前地貌不发生风蚀。':'缺少沙粒，当前不发生风沙磨蚀。');return}if(formsProgress[formFocus.value]>=1)formsProgress[formFocus.value]=0;formPlaying.value=!formPlaying.value;return}if(view.value==='overview'||view.value==='top')go('mushroom',false);wallOpen.value=false;microPlaying.value=false;leaveRoam();detail.value=false;focus.value=null;if(!playing.value&&(preview.value||progress.value>=1)){progress.value=0;preview.value=false;go('mushroom',false)}playing.value=!playing.value}
function reset(){for (const form of WIND_FORMS)Object.assign(formWind[form.id],DEFAULTS);Object.assign(formsProgress,COMPLETE_FORMS);visitedForms.clear();formFocus.value=null;formPlaying.value=false;wallOpen.value=false;microPlaying.value=false;micro.value=0;leaveRoam();playing.value=false;preview.value=false;detail.value=false;progress.value=0;Object.assign(conditions,DEFAULTS);outline.value=false;autoTour.value=true;go('mushroom',false);tell('已复位。保留的条件记录仍可用于对比。')}
function toggleDetail(){if(inactive.value)return;detail.value=!detail.value;if(detail.value){playing.value=false;preview.value=false;go('abrasion');tell('已飞近磨蚀面。沙粒与撞击点放大，岩体演变暂停。')}}
function toggleOutline(){outline.value=!outline.value;if(outline.value){playing.value=false;go('side');tell('虚线表示同一块岩体的原始侧面轮廓。')}}
function enterRoam(){formFocus.value=null;formPlaying.value=false;wallOpen.value=false;microPlaying.value=false;if(!ready.value)return;playing.value=false;detail.value=false;focus.value=null;autoTour.value=false;panelBeforeRoam=panelOpen.value;panelOpen.value=false;compareOpen.value=false;heightOpen.value=false;roaming.value=true;sync();scene?.roam()}
function motionDown(e:PointerEvent,m:Motion){e.preventDefault();(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);scene?.move(m,true)}
function motionUp(m:Motion){scene?.move(m,false)}
const narrow=ref(false)
function resizePanels() { narrow.value=window.innerWidth<850 }
// 窄屏上切回条件面板只隐藏图表，保留已选的对照和演变进度。
const showData=computed(()=>!narrow.value || !panelOpen.value)
const comparisonCollapsed=ref(false)
const comparing=computed(()=>Boolean(reference.value && compareOpen.value && (narrow.value || !comparisonCollapsed.value)))
function persistRecords() {
  try { localStorage.setItem(STORE, JSON.stringify(records.value)); return true }
  catch { tell('本机存储不可用，本次改动仅在当前页面有效。'); return false }
}
function openComparison() {
  heightOpen.value=false
  compareOpen.value=true
  comparisonCollapsed.value=false
  if (narrow.value) { playing.value=false; panelOpen.value=false }
}
function keep() {
  openComparison()
  const same=records.value.find(r=>describe(r.conditions)===describe(conditions))
  if (same) {
    referenceId.value=same.id
    tell('这组条件已存在，已选中'+same.name+'。')
    return
  }
  const n=records.value.reduce((max,r)=>Math.max(max,Number(r.name.replace(/\D/g,''))||0),0)+1
  const row={id:Date.now()+'-'+n,name:'记录 '+n,conditions:{...conditions}}
  const full=records.value.length>=4
  records.value=[...records.value.slice(-3),row]
  // 继续使用原对照，避免新记录和当前条件完全相同。
  if (!reference.value) referenceId.value=records.value[records.value.length-2]?.id || row.id
  if (persistRecords()) tell('已保留'+row.name+(full?'，仅保留最近四组。':'。')+'改变一项条件，比较相同进度的结果。')
}
function remove() {
  if (!reference.value) return
  const name=reference.value.name
  records.value=records.value.filter(r=>r.id!==referenceId.value)
  const recent=[...records.value].reverse()
  referenceId.value=(recent.find(r=>describe(r.conditions)!==describe(conditions))||recent[0])?.id||''
  if (!records.value.length) compareOpen.value=false
  if (persistRecords()) tell('已删除'+name+'。')
}

function describe(c:Conditions){return `${WIND[c.wind]} · ${SAND[c.sand]} · ${ROCK[c.rock]}`}
function profilePath(c:Conditions,p=progress.value){
  const dose=doseAt(p,c),left:string[]=[],right:string[]=[]
  for(let j=0;j<=64;j++){
    const y=HEIGHT*j/64
    let low=Infinity,high=-Infinity
    for(let k=0;k<48;k++){
      const [x,,z]=rockPoint(y,k*Math.PI/24,dose,c.rock)
      const projection=-z*22/(22-x)
      low=Math.min(low,projection);high=Math.max(high,projection)
    }
    left.push(`${145+low*18},${172-y*18}`)
    right.push(`${145+high*18},${172-y*18}`)
  }
  return 'M'+[...left,...right.reverse()].join(' L')+' Z'
}
const currentProfile=computed(()=>profilePath(conditions)),savedProfile=computed(()=>reference.value?profilePath(reference.value.conditions):''),originalProfile=computed(()=>profilePath(DEFAULTS,0))
function showInfo(){playing.value=false;formPlaying.value=false;microPlaying.value=false;modal.value=true;nextTick(()=>dialog.value?.showModal())}
function closeInfo(){dialog.value?.close();modal.value=false}
function keys(e:KeyboardEvent){if(e.key==='Escape'&&roaming.value&&!modal.value)go('overview')}
function visibility(){previous=0}
watch(stageIndex,n=>{if(playing.value&&autoTour.value&&!inactive.value)go(STAGES[n]!.view,false)})
function animate(t:number){raf=0;const dt=Math.min(.08,(t-(previous||t))/1000);previous=t;if(formPlaying.value&&formFocus.value&&!formInactive.value&&!modal.value&&!document.hidden){const id=formFocus.value;formsProgress[id]=Math.min(1,formsProgress[id]+dt*speed.value/32*[0,.65,1,1.4][currentConditions.value.wind]!*(id==='basin'?1:[0,.8,1.2][currentConditions.value.sand]!));if(formsProgress[id]>=1){formPlaying.value=false;tell('形成演示完成。可自由旋转近看，风沙仍继续展示搬运作用。')}}if(wallOpen.value&&microPlaying.value&&!modal.value&&!document.hidden){micro.value=Math.min(1,micro.value+dt*speed.value/24);if(micro.value>=1)microPlaying.value=false}if(playing.value&&!modal.value&&!document.hidden){progress.value=Math.min(1,progress.value+dt*speed.value/52);if(progress.value>=1){playing.value=false;tell(inactive.value?'本轮结束：缺少风或沙，不发生本模型中的风沙磨蚀。':'本轮结束。保留条件，再改变一项进行对比。')}}raf=requestAnimationFrame(animate)}
onMounted(async()=>{
  resizePanels()
  window.addEventListener('resize',resizePanels)
  try{const parsed:unknown=JSON.parse(localStorage.getItem(STORE)||'[]');if(Array.isArray(parsed))records.value=parsed.filter((r):r is RecordItem=>r&&typeof r.id==='string'&&r.id.length<80&&typeof r.name==='string'&&r.name.length<30&&valid(r.conditions)).slice(-4);referenceId.value=records.value[records.value.length-1]?.id||''}catch{}await nextTick();try{if(host.value){scene=createMushroomScene(host.value,choose,()=>{autoTour.value=false;view.value='feature'},s=>{error.value=s;playing.value=false;formPlaying.value=false;microPlaying.value=false});ready.value=true;go('mushroom',false)}}catch(e){console.error(e);error.value='场景未能加载，请刷新后重试。'}window.addEventListener('keydown',keys);document.addEventListener('visibilitychange',visibility);raf=requestAnimationFrame(animate)})
onBeforeUnmount(()=>{
  window.removeEventListener('resize',resizePanels)
  cancelAnimationFrame(raf);clearTimeout(timer);scene?.dispose();window.removeEventListener('keydown',keys);document.removeEventListener('visibilitychange',visibility)})
</script>

<template>
  <main data-landform-panels class="mushroom-page" @contextmenu.prevent>
    <div ref="host" class="mushroom-scene"/><div class="mushroom-shade"/>
    <header class="mushroom-header"><div class="m-brand"><img src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" alt="智地有申" draggable="false"/><div><p>风刻岩原</p><h1>风蚀地貌的形成与演变</h1><span>风沙磨蚀 · 差异侵蚀</span></div></div><div class="m-actions"><button class="m-icon m-glass" aria-label="复位" :disabled="!ready" @click="reset"><Icon name="reset"/></button><button class="m-icon m-glass" aria-label="教材说明" @click="showInfo"><Icon name="info"/></button><button class="m-panel-button m-glass" :aria-expanded="panelOpen" :aria-label="panelOpen?'收起操作':'展开操作'" @click="panelOpen=!panelOpen"><Icon name="panel"/><span>{{ panelOpen?'收起操作':'展开操作' }}</span></button></div></header>
    <section v-if="!roaming" v-mobile-story class="mushroom-story"><div class="m-eyebrow"><b>{{ wallOpen?`0${microStageIndex+1}`:formStage?.number||(focus||detail?'观察':`0${stageIndex+1}`) }}</b><i/>从岩体到风蚀地貌</div><h2>{{ storyTitle }}</h2><p>{{ storyBody }}</p><button v-if="!inactive&&!wallOpen&&!formFocus" class="m-detail-button" :aria-pressed="detail" @click="toggleDetail"><Icon name="wind" :size="17"/>{{ detail?'退出近观':'看沙粒怎样磨蚀' }}<span>↗</span></button><small>{{ wallOpen?'壁龛与蜂窝采用不同机制 · 底部时间轴控制形成过程':formFocus?(currentConditions.wind===0?'静风 · 吹蚀与磨蚀停止':formInactive?'有风无沙 · 磨蚀停止':formPlaying?'北风吹向南 · 风带走碎屑':'北风吹向南 · 形成暂停，风沙继续'):detail?'沙粒与撞击点放大 · 岩体演变暂停':outline?'浅色虚线：原始岩体轮廓':'主导风向保持不变 · 地质过程加速示意' }}</small></section>
    <div v-if="!ready||error" class="mushroom-loading" role="status"><Icon name="wind" :size="30"/><span>{{ error||'正在进入风蚀岩原…' }}</span></div>
    <FloatingFeatureCard mobile-slide v-if="panelOpen&&!roaming" v-model:collapsed="collapsed" class="mushroom-control" :title="wallOpen?'探索岩壁凹穴':'探索风沙磨蚀'" variant="control" :initial-top="92" :initial-bottom="mobilePanels?148:undefined" :initial-right="mobilePanels?10:24" :bottom-inset="mobilePanels?148:124" :min-width="285" :min-height="280">
      <template #title-prefix><Icon name="wind" :size="23" /></template>
      <template #header-meta><button v-if="narrow&&comparing" class="m-compare-link" @pointerdown.stop @click="openComparison">查看对照</button></template>
      <div class="m-control-body">
        <div v-if="!wallOpen" class="m-tabs" role="group" aria-label="风蚀探究">
          <button :aria-pressed="!conditionTab" @click="conditionTab=false">地貌观察</button>
          <button :aria-pressed="conditionTab" @click="conditionTab=true">{{ formFocus?'作用条件':'条件对比' }}</button>
        </div>
        <template v-if="!conditionTab||wallOpen">
          <details :key="formFocus??'main'" :open="!formInfo" class="m-relief">
            <summary class="m-field-title">{{ formInfo?.name||'同一岩原中的地貌' }} <span>{{ formInfo?'切换地貌':'点击飞近' }}</span></summary>
            <div class="m-feature-grid"><button :class="{selected:!formFocus&&!wallOpen&&view!=='overview'}" @click="go('mushroom')">风蚀蘑菇<span>↗</span></button><button v-for="f in WIND_FORMS" :key="f.id" :class="{selected:formFocus===f.id}" @click="exploreForm(f.id)">{{ f.name }}<span>↗</span></button><button :class="{selected:wallOpen}" @click="go('wall')">岩壁凹穴<span>↗</span></button></div>
          </details>
          <div v-if="formInfo" class="m-form-factors"><strong>形成条件</strong><p>{{ formInfo.setting }}</p><div class="m-feature-grid"><button v-for="part in formParts" :key="part.id" @click="choose((formFocus+':'+part.id) as Feature)">{{ part.title }}<span>↗</span></button></div><button class="m-save" :disabled="formInactive" @click="completeForm">看完整形态</button><p class="m-note">仅当前区域演变。暂停形成后，气流与沙粒仍显示搬运机制。</p></div>
          <div v-else-if="wallOpen" class="m-wall-guide"><div class="m-field-title">岩壁凹穴 <span>点击飞近</span></div><div class="m-feature-grid"><button :class="{selected:focus==='niche'}" @click="choose('niche')">岩壁壁龛<span>↗</span></button><button :class="{selected:focus==='honeycomb'}" @click="choose('honeycomb')">蜂窝状风化<span>↗</span></button></div><p>左侧观察含沙气流磨蚀岩壁；右侧以盐风化为例，观察岩粒松动后被风带走。两者在同一岩壁上对照。</p><p class="m-note">底部时间轴控制两侧形成进度。颗粒与运动经过放大；岩壁采用固定中风、含沙气流和含盐孔隙环境，它们不是蘑菇岩的后续阶段。</p></div>
          <template v-else><div class="m-field-title m-local-title">蘑菇岩各部位 <span>点击飞近</span></div><div class="m-feature-grid"><button v-for="f in FEATURES.filter(f=>f.id!=='niche'&&f.id!=='honeycomb')" :key="f.id" :class="{selected:focus===f.id}" :disabled="!ready" @click="choose(f.id)">{{ f.name }}<span>↗</span></button></div></template>
        </template>
        <template v-else>
          <div class="m-conditions"><div class="m-field-title">{{ formInfo?.name||'风蚀蘑菇' }} <span>{{ formFocus?'仅影响当前区域':comparing?'保持当前进度':'回到同一块原岩' }}</span></div><fieldset><legend>风力</legend><div class="m-options"><button v-for="(n,i) in WIND" :key="n" :aria-pressed="currentConditions.wind===i" @click="setCondition('wind',i)">{{ n }}</button></div></fieldset><fieldset v-if="formFocus!=='basin'"><legend>气流含沙量</legend><div class="m-options"><button v-for="(n,i) in SAND" :key="n" :aria-pressed="currentConditions.sand===i" @click="setCondition('sand',i)">{{ n }}</button></div></fieldset><p v-else class="m-note">风直接吹走地表松散细颗粒，粗砾较难搬走；不需要先输入外来沙粒。</p><fieldset v-if="!formFocus"><legend>岩体抗蚀差异</legend><div class="m-options"><button v-for="(n,i) in ROCK" :key="n" :aria-pressed="conditions.rock===i" @click="setCondition('rock',i)">{{ n }}</button></div></fieldset><p class="m-note">{{ formFocus?'既有节理、岩性及松散物质决定不同响应。地貌并非依次转化。':'保持初始形状、沙粒粒径与干湿条件一致。每次只改一项，比较同一相对时间。' }}</p></div>
          <template v-if="!formFocus"><div class="m-metric"><span>下部半径相对减少<small>固定高度处的模型值</small></span><strong>{{ neckLoss(progress,conditions).toFixed(1) }}<small>%</small></strong></div><div class="m-store-actions"><button class="m-save" @click="keep"><Icon name="save" :size="16"/>保留条件并对比</button><button v-if="records.length&&!comparing" class="m-link" @click="openComparison">已存 {{ records.length }} 组</button></div></template>
        </template>
        <div class="m-tools"><button role="switch" class="m-switch" :aria-checked="wind" @click="wind=!wind"><i/>风向与风线</button><button role="switch" class="m-switch" :aria-checked="sand" @click="sand=!sand"><i/>风沙运动</button><button role="switch" class="m-switch" :aria-checked="labels" @click="labels=!labels"><i/>形态标注</button><button v-if="!formFocus&&!wallOpen" role="switch" class="m-switch" :aria-checked="outline" @click="toggleOutline"><i/>原始轮廓</button><button v-if="!formFocus&&!wallOpen" role="switch" class="m-switch m-wide" :aria-checked="autoTour" @click="autoTour=!autoTour"><i/>随阶段飞近观察</button></div><button v-if="!formFocus&&!wallOpen" class="m-height-button" @click="heightOpen=!heightOpen;compareOpen=false;if(narrow&&heightOpen)panelOpen=false">为什么下部磨蚀更强？<span>↗</span></button><p v-if="!conditionTab" class="m-note m-boundary">地质过程加速示意，不对应真实年份。岩性、风化与已有裂隙共同影响地貌。</p>
      </div>
    </FloatingFeatureCard>
    <FloatingFeatureCard mobile-slide v-if="showData&&compareOpen&&reference&&!roaming" v-model:collapsed="comparisonCollapsed" class="mushroom-compare" title="同一岩体，条件对比" variant="data" :initial-left="26" :initial-top="126" :bottom-inset="mobilePanels?148:193" :min-width="285" :min-height="260">
      <template #header-meta>
        <button v-if="narrow" class="m-compare-link" @pointerdown.stop @click="panelOpen=true;collapsed=false">修改条件</button>
        <button aria-label="关闭条件对比" class="m-data-close" @pointerdown.stop @click="compareOpen=false"><Icon name="close" :size="16"/></button>
      </template>
      <div class="m-compare-body">
          <div class="m-record-choice"><select id="m-record" aria-label="选择已存条件" v-model="referenceId" @change="playing=false"><option v-for="r in records" :key="r.id" :value="r.id">{{ r.name }} · {{ describe(r.conditions) }}</option></select><button class="m-remove" aria-label="删除所选记录" :title="'删除'+reference.name" @click="remove"><Icon name="trash" :size="15"/>删除</button></div>
        <div class="m-chart-key"><span>当前</span><span v-if="reference" class="saved">{{ reference.name }}</span><span class="original">原岩</span><small>进度 {{ Math.round(progress*100) }}%</small></div>
        <svg class="m-chart" viewBox="20 46 250 135" role="img" aria-label="同一时刻原岩、当前和已存条件的侧面轮廓"><path class="m-grid" d="M35 173H255"/><path class="m-original" :d="originalProfile"/><path class="m-current" :d="currentProfile"/><path class="m-saved" :d="savedProfile"/></svg>
        <template v-if="reference">
          <div class="m-readings labels"><span>对比指标</span><b>当前</b><b>{{ reference.name }}</b></div>
          <div class="m-readings"><span>下部半径相对减少</span><b>{{ neckLoss(progress,conditions).toFixed(1) }}%</b><b>{{ neckLoss(progress,reference.conditions).toFixed(1) }}%</b></div>
          <p class="m-difference">{{ changes===0?'条件相同，轮廓重合。修改一项观察差异。':changes===1?'仅改变一项，比较同一时刻的磨蚀程度。':'已改变多项。探究单项影响时，保持其他条件不变。' }}</p>
        </template>
      </div>
    </FloatingFeatureCard>
    <FloatingFeatureCard mobile-slide v-if="showData&&heightOpen&&!roaming" class="mushroom-explain" title="含沙量与磨蚀高度" subtitle="示意趋势，不是实测剖面" variant="data" :initial-left="27" :initial-top="126" :bottom-inset="mobilePanels?148:193" :min-width="280" :min-height="270"><template #header-meta><button class="m-data-close" aria-label="关闭高度说明" @click="heightOpen=false"><Icon name="close" :size="15"/></button></template><div class="m-explain-body"><div v-for="(t,i) in ['较高处','中部','近地面']" :key="t" class="m-height-row"><span>{{ t }}</span><i :style="{width:`${[16,45,82][i]}%`}"/></div><p>近地面的沙粒较集中，冲击、摩擦岩面的机会更多；较高处的沙粒较少。</p><p>岩层抗蚀能力也影响后退速度。“均一岩体”仍可出现下部内凹；下部较易蚀时，差异会更明显。</p><strong>含沙量较大 ≠ 风速更大</strong><button class="m-save" :disabled="inactive" @click="heightOpen=false;toggleDetail()">飞近观察磨蚀</button></div></FloatingFeatureCard>
    <nav v-if="!roaming" class="mushroom-views m-glass" aria-label="场景观察方式"><button :class="{selected:view==='overview'}" :disabled="!ready" @click="go('overview')"><Icon name="eye" :size="16"/>岩原全景</button><button :class="{selected:view==='side'}" :disabled="!ready" @click="go('side')"><Icon name="section" :size="16"/>侧看轮廓</button><button :class="{selected:view==='top'}" :disabled="!ready" @click="go('top')"><Icon name="top" :size="16"/>俯视观察</button><button :class="{selected:wallOpen}" :disabled="!ready" @click="playing=false;go('wall')">岩壁凹穴</button><button :disabled="!ready" @click="enterRoam"><Icon name="walk" :size="16"/>自由漫游</button></nav>
    <footer v-if="!roaming" class="mushroom-footer m-glass"><button class="m-play" :aria-label="playLabel" :disabled="!ready" @click="play"><Icon :name="isPlaying?'pause':'play'"/><span>{{ playLabel }}</span></button><div class="m-track"><div class="m-track-copy"><span>{{ wallOpen?'岩壁凹穴形成':formInfo?formInfo.name+'形成':'蘑菇岩演变' }}</span><strong>{{ Math.round(shownProgress*100) }}<small>%</small></strong><span>{{ wallOpen?microStage.short+' · 固定中风与含沙气流':formFocus?WIND[currentConditions.wind]+(formFocus==='basin'?' · 吹蚀分选':' · '+SAND[currentConditions.sand]):describe(conditions) }}</span></div><input type="range" :style="{'--pct':`${shownProgress*100}%`}" :disabled="Boolean(formFocus)&&formInactive" :value="shownProgress*100" min="0" max="100" step=".1" :aria-label="wallOpen?'岩壁凹穴形成进度':formInfo?formInfo.name+'形成进度':'蘑菇岩演变进度'" @input="seek(Number(($event.target as HTMLInputElement).value)/100)"/><div v-if="wallOpen" class="m-stops"><button v-for="(s,i) in MICRO_STAGES" :key="s.short" :class="{selected:microStageIndex===i}" @click="seek(s.p)"><small>0{{ i+1 }}</small>{{ s.short }}</button></div><div v-else-if="formInfo" class="m-stops"><button v-for="(s,i) in formInfo.stages" :key="s[0]" :class="{selected:Number(formStage?.number)===i+1}" @click="seek(i/2)"><small>0{{ i+1 }}</small>{{ ['初始地表','侵蚀发展','残留形态'][i] }}</button></div><div v-else class="m-stops"><button v-for="(s,i) in STAGES" :key="s.short" :class="{selected:stageIndex===i}" @click="visit(i)"><small>0{{ i+1 }}</small>{{ s.short }}</button></div></div><button class="m-speed" :aria-label="`播放速度 ${speed} 倍，点击切换`" @click="speed=speed===4?1:speed*2">{{ speed }}×</button></footer>
    <div v-if="roaming" class="mushroom-roam"><div class="m-pad m-glass"><button v-for="m in ['forward','left','back','right'] as Motion[]" :key="m" :class="m" :aria-label="{forward:'前进',left:'左移',back:'后退',right:'右移'}[m as 'forward'|'left'|'back'|'right']" @pointerdown="motionDown($event,m)" @pointerup="motionUp(m)" @pointercancel="motionUp(m)" @lostpointercapture="motionUp(m)"><Icon name="arrow"/></button></div><div class="m-vertical m-glass"><button @pointerdown="motionDown($event,'up')" @pointerup="motionUp('up')" @pointercancel="motionUp('up')" @lostpointercapture="motionUp('up')">上升</button><button @pointerdown="motionDown($event,'down')" @pointerup="motionUp('down')" @pointercancel="motionUp('down')" @lostpointercapture="motionUp('down')">下降</button></div><button class="m-exit m-glass" @click="go('overview')">退出漫游</button><span>拖动环视 · WASD 移动 · E / 空格上升 · Q 下降 · Shift 加速</span></div>
    <Transition name="m-notice"><div v-if="notice" class="mushroom-notice m-glass" role="status">{{ notice }}</div></Transition>
    <dialog ref="dialog" class="mushroom-dialog" aria-labelledby="m-info-title" @cancel="modal=false" @close="modal=false" @click="($event.target===dialog)&&closeInfo()"><div class="m-dialog-inner"><header><div><small>教材与科学原理</small><h2 id="m-info-title">风怎样塑造不同地貌</h2></div><button aria-label="关闭说明" @click="closeInfo"><Icon name="close"/></button></header><nav><button :class="{selected:infoTab==='lesson'}" @click="infoTab='lesson'">教材与探究</button><button :class="{selected:infoTab==='science'}" @click="infoTab='science'">原理说明</button><button :class="{selected:infoTab==='sources'}" @click="infoTab='sources'">资料来源</button></nav><div v-if="infoTab==='lesson'" class="m-dialog-copy"><p>对应上海高中《选择性必修1·自然地理基础》主题4“地表形态的变化”，印刷页42的侵蚀作用。教材列举风蚀柱、风蚀蘑菇，本课件在同一岩原中对比蘑菇岩、风蚀柱、风蚀城堡、残丘和洼地，并观察各自的侵蚀过程。</p><h3>动手探究</h3><ol><li>开始演变，近看沙粒碰撞岩面，侧看下部怎样内凹。</li><li>先保留一组条件，再只改变含沙量。相同时间里，哪一组下部后退更多？</li><li>保持风力、含沙量不变，比较均一岩体与下部较易蚀的岩体。</li><li>设置有风无沙：风还在吹，为什么模型中的磨蚀停止？</li></ol><p class="m-callout">风蚀蘑菇：岩体被侵蚀后的残余形态。沙丘：搬运来的松散沙粒堆积而成。</p></div><div v-else-if="infoTab==='science'" class="m-dialog-copy"><h3>风沙磨蚀与抗蚀差异</h3><p>风挟带的沙粒冲击、摩擦岩石。近地面沙粒较集中，较高处沙粒较少，下部可比上部磨蚀得更快。上部并不是堆积的“蘑菇帽”，下部也不是突然抽走的支架。</p><p>均一岩体也可能形成上宽下窄的形态；如果下部更易被侵蚀，形态差异可进一步增强。上硬下软不是所有风蚀蘑菇的必要条件。</p><h3>壁龛与蜂窝状风化</h3><p>壁龛描述岩壁中较大的凹穴，蜂窝描述密集小凹穴及其间隔薄壁，术语的使用有时重叠。风沙磨蚀、盐风化和岩石胶结差异等都可能参与凹穴形成。配套对照不把它们讲成风蚀蘑菇的后续阶段，也不把所有孔洞归为风蚀。</p><h3>怎样理解这个模型</h3><p>模型把风力、含沙量与抗蚀差异分开控制，演变进度为相对时间，半径变化用于比较趋势，不换算为真实年份或实测侵蚀速率。沙粒、反弹和撞击点放大示意，长期风向变化、节理、风化、降水及后期崩塌未逐一模拟。</p><p>静风或无沙时，本模型的风沙磨蚀停止；这不表示自然界中的其他作用都停止。弱风指本场景中能够搬运沙粒的较弱风。</p><h3>外形相似，不等于成因相同</h3><p>蘑菇状岩体也可能受流水或差异风化等过程影响，判断具体岩体的成因需要结合岩性、环境和现场证据。本课件分别展示风沙磨蚀、松散颗粒吹蚀与差异侵蚀机制。</p></div><ol v-else class="m-source-list"><li v-for="s in SOURCES" :key="s.url"><a :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.title }} ↗</a><p>{{ s.note }}</p></li></ol></div></dialog>
  </main>
</template>
