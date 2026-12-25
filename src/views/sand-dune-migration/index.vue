<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import {computed,nextTick,onBeforeUnmount,onMounted,reactive,ref,watch} from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from './Icon.vue'
import {createDuneScene} from './scene'
import type {AnnotationTarget} from './annotations'
import {DUNE_KINDS,FORM_COPY,formFeatures,formMechanismText,FORM_WINDS,FORM_SOURCES,isFormFeature,type DuneKind,type FormFeature} from './dune-forms'
import {DEFAULTS,FEATURES,H0,SOURCES,STAGES,SUPPLY_NAMES,WIND_NAMES,clamp,profile,stageIndex,stateAt,validConditions,type Conditions,type Feature,type Mode,type Motion,type View} from './model'
import './sand-dune.css'
import { useMobilePanels } from '@/components/common/landform-lab/mobile-panels'
import '@/components/common/landform-lab/mobile-panels.css'

const mobilePanels = useMobilePanels()
const allSources=[...SOURCES,...FORM_SOURCES].filter((source,index,list)=>list.findIndex(item=>item.url===source.url)===index)
const host=ref<HTMLElement>(),dialog=ref<HTMLDialogElement>(),ready=ref(false),error=ref('')
const kind=ref<DuneKind>('barchan'),formProgress=ref(1),formPlaying=ref(false),formWind=ref(0),formSelected=ref<FormFeature|null>(null),exploring=computed(()=>kind.value!=='barchan')
const formCopy=computed(()=>kind.value==='barchan'?null:FORM_COPY[kind.value]),formItems=computed(()=>kind.value==='barchan'?[]:formFeatures(kind.value,formProgress.value,formWind.value)),formWinds=computed(()=>kind.value==='barchan'?[]:FORM_WINDS[kind.value])
const formMechanism=computed(()=>kind.value==='barchan'?null:formMechanismText(kind.value,formProgress.value,formWind.value))
let formClock=0,mainVisual={wind:true,sand:true,labels:true}
const mode=ref<Mode>('formation'),conditions=reactive<Conditions>({...DEFAULTS}),progress=ref(.68),preview=ref(true),playing=ref(false),speed=ref(1)
const dune=computed(()=>stateAt(mode.value,progress.value,conditions)),step=computed(()=>stageIndex(progress.value,conditions)),stage=computed(()=>STAGES[step.value]!)
const panelOpen=ref(true),collapsed=ref(false),labels=ref(true),wind=ref(true),sand=ref(true),trace=ref(false),section=ref(false),autoTour=ref(true),roaming=ref(false),modalOpen=ref(false),infoTab=ref('lesson'),notice=ref('')
const view=ref<View|'feature'>('overview'),focus=ref<Feature|null>(null),focused=computed(()=>FEATURES.find(f=>f.id===focus.value))
const percent=computed(()=>Math.round(progress.value*100)),playLabel=computed(()=>playing.value?'暂停':preview.value?'开始演变':progress.value>=1?'重新播放':progress.value>0?'继续':'开始')
const experiment=computed(()=>mode.value==='experiment'),changedCount=computed(()=>reference.value?Number(reference.value.conditions.wind!==conditions.wind)+Number(reference.value.conditions.supply!==conditions.supply):0)
type Saved={id:string;name:string;conditions:Conditions}
const STORE='geo-sand-dune-conditions-v1',records=ref<Saved[]>([]),referenceId=ref(''),compareOpen=ref(false),reference=computed(()=>records.value.find(r=>r.id===referenceId.value))
const referenceState=computed(()=>reference.value?stateAt('experiment',progress.value,reference.value.conditions):null)
let scene:ReturnType<typeof createDuneScene>|undefined,raf=0,previous=0,timer:ReturnType<typeof setTimeout>|undefined,panelBeforeRoam=true,panelBeforeTrace=true
function tell(text:string){clearTimeout(timer);notice.value=text;timer=setTimeout(()=>notice.value='',5000)}
function sync(){scene?.update({kind:kind.value,formProgress:formProgress.value,formWind:formWind.value,detailView:trace.value||Boolean(focus.value)||Boolean(formSelected.value)||['close','transport'].includes(view.value),selected:exploring.value?formSelected.value:focus.value,dune:dune.value,active:!modalOpen.value,playing:exploring.value?formPlaying.value:playing.value,preview:exploring.value?false:preview.value,labels:labels.value,wind:wind.value,sand:sand.value,trace:trace.value,section:section.value,origin:experiment.value||progress.value>.7})}
watch(()=>[kind.value,formProgress.value,formPlaying.value,formWind.value,formSelected.value,focus.value,view.value,dune.value,modalOpen.value,playing.value,preview.value,labels.value,wind.value,sand.value,trace.value,section.value],sync)
watch(trace,(enabled,wasEnabled)=>{if(enabled){panelBeforeTrace=panelOpen.value;panelOpen.value=false;compareOpen.value=false}else if(wasEnabled)panelOpen.value=panelBeforeTrace},{flush:'sync'})

function selectKind(value:DuneKind){if(value===kind.value)return;if(kind.value==='barchan')mainVisual={wind:wind.value,sand:sand.value,labels:labels.value};leaveRoam();playing.value=false;formPlaying.value=false;trace.value=false;section.value=false;compareOpen.value=false;focus.value=null;formSelected.value=null;kind.value=value;formProgress.value=0;formWind.value=0;formClock=0;if(value==='barchan'){wind.value=mainVisual.wind;sand.value=mainVisual.sand;labels.value=mainVisual.labels}else{wind.value=true;sand.value=true;labels.value=true;formPlaying.value=true}view.value='overview';sync();scene?.fly('overview')}
function playForm(){if(formProgress.value>=1){formProgress.value=0;formClock=0;formWind.value=0}formPlaying.value=!formPlaying.value;formSelected.value=null}
function seekForm(value:number){formProgress.value=clamp(value);formPlaying.value=false;formSelected.value=null}
function selectFormWind(value:number){formWind.value=value;formPlaying.value=false;formSelected.value=null}
function leaveRoam(){if(roaming.value){roaming.value=false;panelOpen.value=panelBeforeRoam}}
function go(v:View,manual=true){leaveRoam();formSelected.value=null;if(manual)autoTour.value=false;if(v!=='trace')trace.value=false;focus.value=null;view.value=v;section.value=v==='section';sync();scene?.fly(v)}
function choose(id:AnnotationTarget){if(!ready.value)return;if(isFormFeature(id)){if(!exploring.value)return;formPlaying.value=false;formSelected.value=id;view.value='feature';sync();scene?.focus(id);return}if(id==='transport'){playing.value=false;preview.value=false;go('transport');return}if(dune.value.shape<.5)return;leaveRoam();playing.value=false;preview.value=false;trace.value=false;autoTour.value=false;focus.value=id;section.value=false;view.value='feature';sync();scene?.focus(id)}
function switchMode(v:Mode){if(mode.value===v)return;leaveRoam();mode.value=v;if(v==='formation')Object.assign(conditions,DEFAULTS);progress.value=v==='formation'?.68:0;preview.value=v==='formation';playing.value=false;focus.value=null;section.value=false;compareOpen.value=false;go('overview',false)}
function setCondition(key:keyof Conditions,value:number) {
  leaveRoam()
  if (experiment.value&&conditions[key]===value) return
  playing.value=false;preview.value=false;mode.value='experiment';conditions[key]=value
  if (comparing.value) { tell('进度已暂停，可对照同一时刻的迁移距离和丘高。');return }
  progress.value=0;go('overview',false);tell('已回到相同的成熟沙丘起点，开始运行即可比较。')
}
function seek(value:number){leaveRoam();playing.value=false;preview.value=false;trace.value=false;progress.value=clamp(value);focus.value=null}
function visit(i:number){if(experiment.value){seek(i/3);go('overview',false);return}seek(STAGES[i]!.at);go(i===0?'transport':i===1?'top':i===2?'close':'overview',false)}
function play(){if(!ready.value)return;leaveRoam();focus.value=null;trace.value=false;if(!playing.value&&(preview.value||progress.value>=1)){progress.value=0;preview.value=false;go(experiment.value?'overview':'transport',false)}playing.value=!playing.value}
function reset(){if(exploring.value){formProgress.value=0;formWind.value=0;formClock=0;formPlaying.value=true;formSelected.value=null;go('overview');return}leaveRoam();playing.value=false;preview.value=false;progress.value=0;Object.assign(conditions,DEFAULTS);focus.value=null;section.value=false;trace.value=false;autoTour.value=true;go(experiment.value?'overview':'transport',false);tell('已复位到默认条件，保留的实验记录仍可使用。')}
function toggleSection(){playing.value=false;preview.value=false;if(narrow.value&&!section.value)panelOpen.value=false;go(section.value?'overview':'section')}
function toggleTrace(){trace.value=!trace.value;if(trace.value){sand.value=true;playing.value=false;preview.value=false;section.value=false;go('trace');tell('亮点与轨迹已放大，循环展示一组沙粒越脊、滑落并停积。')}}
function enterRoam(){if(!ready.value)return;playing.value=false;preview.value=false;trace.value=false;section.value=false;focus.value=null;autoTour.value=false;panelBeforeRoam=panelOpen.value;panelOpen.value=false;compareOpen.value=false;roaming.value=true;sync();scene?.roam()}
function motionDown(e:PointerEvent,m:Motion){e.preventDefault();(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);scene?.move(m,true)}
function motionUp(m:Motion){scene?.move(m,false)}
const narrow=ref(false)
function resizePanels() { narrow.value=window.innerWidth<850 }
// 窄屏上切回条件面板只隐藏图表，保留已选的对照和演变进度。
const showData=computed(()=>!narrow.value || !panelOpen.value)
const comparisonCollapsed=ref(false)
const comparing=computed(()=>Boolean(reference.value && compareOpen.value && !section.value && (narrow.value || !comparisonCollapsed.value)))
function persistRecords() {
  try { localStorage.setItem(STORE, JSON.stringify(records.value)); return true }
  catch { tell('本机存储不可用，本次改动仅在当前页面有效。'); return false }
}
function openComparison() {
  if (section.value) go('overview',false)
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
function removeRecord() {
  if (!reference.value) return
  const name=reference.value.name
  records.value=records.value.filter(r=>r.id!==referenceId.value)
  const recent=[...records.value].reverse()
  referenceId.value=(recent.find(r=>describe(r.conditions)!==describe(conditions))||recent[0])?.id||''
  if (!records.value.length) compareOpen.value=false
  if (persistRecords()) tell('已删除'+name+'。')
}

function describe(c:Conditions){return `${WIND_NAMES[c.wind]} · 供沙${SUPPLY_NAMES[c.supply]}`}
const chartMax=computed(()=>Math.ceil(Math.max(1,stateAt('experiment',1,conditions).travel/H0,reference.value?stateAt('experiment',1,reference.value.conditions).travel/H0:0)))
function chartY(v:number){return 130-v/chartMax.value*104}
function chartPath(c:Conditions){const n=Math.floor(progress.value*100),points=Array.from({length:n+1},(_,i)=>`${i?'L':'M'}${36+i*2.45},${chartY(stateAt('experiment',i/100,c).travel/H0).toFixed(2)}`);if(progress.value*100>n)points.push(`L${36+progress.value*245},${chartY(stateAt('experiment',progress.value,c).travel/H0)}`);return points.join(' ')}
const currentPath=computed(()=>chartPath(conditions)),savedPath=computed(()=>reference.value?chartPath(reference.value.conditions):'')
function profilePath(initial=false){const s=initial?stateAt('experiment',0,conditions):dune.value;return profile(s).map((p,i)=>`${i?'L':'M'}${18+i/160*294},${135-p.y/100*100}`).join(' ')}
const profileCurrent=computed(()=>profilePath()),profileInitial=computed(()=>profilePath(true))
const storyTitle=computed(()=>exploring.value?(formItems.value.find(f=>f.id===formSelected.value)?.name||formMechanism.value?.title):trace.value?'沙粒怎样堆成沙丘':focused.value?.name||(conditions.wind===0?'静风，沙粒停止搬运':experiment.value?'同一起点，改变条件':stage.value.title))
const storyBody=computed(()=>exploring.value?(formItems.value.find(f=>f.id===formSelected.value)?.detail||formMechanism.value?.body):trace.value?(sand.value?'跟着亮点看：沙粒沿迎风侧跃移，越过顶部后落向背风侧。颗粒到达坡脚后停积，再开始下一轮演示；持续的搬运、沉积和滑落使沙丘增长、迁移。':'风沙运动显示已关闭。重新开启后，可继续观察亮点越脊、滑落和停积。'):focused.value?.description||(conditions.wind===0?'没有起沙风时，这个模型中的风沙搬运与迁移停止。已有沙丘不会因此立刻消失。':experiment.value?'保留一组条件，每次只改变风力或供沙量中的一项，在相同的相对时间比较迁移距离与丘高。':stage.value.body))
watch(step,(n)=>{if(!exploring.value&&playing.value&&!experiment.value&&autoTour.value&&!section.value)go(n===0?'transport':n===1?'top':n===2?'close':'overview',false)})
function showInfo(){formPlaying.value=false;playing.value=false;modalOpen.value=true;nextTick(()=>dialog.value?.showModal())}
function closeInfo(){dialog.value?.close();modalOpen.value=false}
function keys(e:KeyboardEvent){if(e.key==='Escape'&&roaming.value&&!modalOpen.value)go('overview')}
function visibility(){previous=0}
function animate(t:number){const dt=Math.min(.08,(t-(previous||t))/1000);previous=t;if(exploring.value&&formPlaying.value&&!modalOpen.value&&!document.hidden){formProgress.value=Math.min(1,formProgress.value+dt/36);formClock+=dt;formWind.value=Math.floor(formClock/6)%Math.max(1,formWinds.value.length);if(formProgress.value>=1)formPlaying.value=false}if(!exploring.value&&playing.value&&!modalOpen.value&&!document.hidden){progress.value=Math.min(1,progress.value+dt*speed.value/(experiment.value?42:68));if(progress.value>=1){playing.value=false;tell(experiment.value?'本轮结束。可保留条件，改变一项后再次比较。':'演变结束。点击形态标签飞近观察，或进入迁移实验。')}}raf=requestAnimationFrame(animate)}
onMounted(async()=>{
  resizePanels()
  window.addEventListener('resize',resizePanels)
  try{const parsed:unknown=JSON.parse(localStorage.getItem(STORE)||'[]');if(Array.isArray(parsed))records.value=parsed.filter((r):r is Saved=>r&&typeof r.id==='string'&&r.id.length<80&&typeof r.name==='string'&&r.name.length<30&&validConditions(r.conditions)).slice(-4);referenceId.value=records.value[records.value.length-1]?.id||''}catch{}
  await nextTick();try{if(host.value){scene=createDuneScene(host.value,choose,()=>{autoTour.value=false;view.value='feature'},text=>{error.value=text;playing.value=false});ready.value=true;sync();scene.fly('overview')}}catch(e){console.error(e);error.value='场景未能启动，请刷新页面后重试。'}
  window.addEventListener('keydown',keys);document.addEventListener('visibilitychange',visibility);raf=requestAnimationFrame(animate)
})
onBeforeUnmount(()=>{
  window.removeEventListener('resize',resizePanels)
  cancelAnimationFrame(raf);clearTimeout(timer);scene?.dispose();window.removeEventListener('keydown',keys);document.removeEventListener('visibilitychange',visibility)})
</script>

<template>
  <main data-landform-panels class="dune-page" :class="{'is-roaming':roaming}" @contextmenu.prevent>
    <div ref="host" class="dune-scene"/><div class="dune-shade" aria-hidden="true"/>
    <header class="dune-header">
      <div class="dune-brand"><img src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" alt="智地有申" draggable="false"/><div><p>风经过的地方</p><h1>沙丘的形成与演变</h1><span>{{ exploring?'六类形态 · 风向、供沙与植被':'新月形沙丘 · 风的搬运与堆积' }}</span></div></div>
      <div class="d-header-actions"><button class="d-icon d-glass" title="复位" aria-label="复位" :disabled="!ready" @click="reset"><Icon name="reset"/></button><button class="d-icon d-glass" title="教材说明" aria-label="教材说明" @click="showInfo"><Icon name="info"/></button><button class="d-panel-button d-glass" :aria-expanded="panelOpen" :aria-label="panelOpen?'收起操作':'展开操作'" @click="panelOpen=!panelOpen"><Icon name="panel"/><span>{{ panelOpen?'收起操作':'展开操作' }}</span></button></div>
    </header>
    <section v-if="!roaming" v-mobile-story class="dune-story"><div class="d-eyebrow"><span>{{ exploring?'形态':trace||focus?'观察':experiment?'实验':`0${step+1}` }}</span><i/>{{ exploring?'风况与形态对照':experiment?'相同沙丘 · 相对时间':'形成与演变' }}</div><h2>{{ storyTitle }}</h2><p>{{ storyBody }}</p><button v-if="!exploring&&conditions.wind>0" class="d-process-button" :aria-pressed="trace" @click="toggleTrace"><Icon name="wind" :size="16"/>{{ trace?'退出沙粒追踪':'看沙粒怎样堆积' }}<span>↗</span></button><small v-if="exploring">风线随当前来风流动 · 沙粒跃移后落下停积</small><small v-else-if="trace">{{ sand?'沙粒与轨迹放大 · 地貌暂停，搬运与停积继续':'风沙运动显示已关闭 · 沙粒和示意路径已隐藏' }}</small><small v-else-if="experiment||progress>.7">浅色虚线标示起始丘脊在地面的投影</small><small v-else>沙粒放大示意 · 暂停地貌仍可观察搬运与停积</small></section>
    <div v-if="!ready||error" class="dune-loading"><Icon name="wind" :size="35"/><span>{{ error||'正在铺展沙海…' }}</span></div>
    <FloatingFeatureCard mobile-slide v-if="panelOpen&&!roaming" v-model:collapsed="collapsed" class="dune-control" title="探索风沙地貌" variant="control" :initial-top="92" :initial-bottom="mobilePanels?148:undefined" :initial-right="mobilePanels?10:24" :bottom-inset="mobilePanels?148:124" :min-width="280" :min-height="260">
      <template #title-prefix><Icon name="wind" :size="23" /></template>
      <template #header-meta><button v-if="narrow&&comparing" class="d-compare-link" @pointerdown.stop @click="openComparison">查看对照</button></template>
      <div class="d-control-body">

        <details :key="kind" class="d-kinds" :open="!exploring&&!experiment">
          <summary class="d-field-title">沙丘形态 <span>{{ DUNE_KINDS.find(item=>item.id===kind)?.name }} · 点击切换</span></summary>
          <div class="d-form-selector" role="group" aria-label="沙丘形态选择"><button v-for="item in DUNE_KINDS" :key="item.id" :class="{selected:kind===item.id}" :aria-pressed="kind===item.id" @click="selectKind(item.id)">{{ item.name }}</button></div>
        </details>
        <template v-if="!exploring">
        <div class="d-tabs" role="group" aria-label="探究模式"><button :aria-pressed="!experiment" :class="{selected:!experiment}" @click="switchMode('formation')">形成演变</button><button :aria-pressed="experiment" :class="{selected:experiment}" @click="switchMode('experiment')">迁移实验</button></div>
        <details class="d-fold" :open="!experiment">
          <summary class="d-field-title">读懂一座沙丘 <span>点击飞近</span></summary>
          <div class="d-feature-grid"><button v-for="f in FEATURES" :key="f.id" :disabled="!ready||dune.shape<.5" :class="{selected:focus===f.id}" @click="choose(f.id)"><span>{{ f.name }}<small>{{ f.short }}</small></span><span>↗</span></button></div>
          <p v-if="dune.shape<.5" class="d-note">新月轮廓形成后可观察各部位；迁移实验从成熟沙丘开始。</p>
        </details>
        <details class="d-fold d-condition-block" :open="experiment">
          <summary class="d-field-title">改变条件 <span>{{ comparing?'保持当前进度':'自动回到同一起点' }}</span></summary>
          <fieldset><legend>风力 <small>保持风向不变</small></legend><div class="d-options"><button v-for="(n,i) in WIND_NAMES" :key="n" :aria-pressed="conditions.wind===i" @click="setCondition('wind',i)">{{ n }}</button></div></fieldset>
          <fieldset><legend>供沙量 <small>相对于沙丘流出的沙量</small></legend><div class="d-options"><button v-for="(n,i) in SUPPLY_NAMES" :key="n" :aria-pressed="conditions.supply===i" @click="setCondition('supply',i)">{{ n }}</button></div></fieldset>
          <p class="d-note">沙粒粒径、干湿条件和主导风向保持一致。供沙偏多时沙丘可增大，并不等于一定移得更快。</p>
        </details>
        <div v-if="experiment" class="d-experiment"><div class="d-metrics"><div><span>迁移距离 / 初始丘高</span><strong>{{ (dune.travel/H0).toFixed(2) }}<small>倍</small></strong></div><div><span>丘高 / 初始丘高</span><strong>{{ (dune.height/H0).toFixed(2) }}<small>倍</small></strong></div></div><div class="d-store-actions"><button class="d-save" @click="keep"><Icon name="save" :size="16"/>保留条件并对比</button><button v-if="records.length&&!comparing" class="d-link" @click="openComparison">已存 {{ records.length }} 组</button></div></div>
        <div class="d-tools"><button class="d-switch" role="switch" :aria-checked="wind" @click="wind=!wind"><i/>风向与风线</button><button class="d-switch" role="switch" :aria-checked="sand" @click="sand=!sand"><i/>风沙运动</button><button class="d-switch" role="switch" :aria-checked="labels" @click="labels=!labels"><i/>过程与形态标注</button><button class="d-switch" role="switch" :aria-checked="section" @click="toggleSection"><i/>纵剖面</button><button class="d-switch d-wide" role="switch" :aria-checked="trace" :disabled="conditions.wind===0" @click="toggleTrace"><i/>放大追踪沙粒</button><button v-if="!experiment" class="d-switch d-wide" role="switch" :aria-checked="autoTour" @click="autoTour=!autoTour"><i/>随阶段飞近观察</button></div>
        <p class="d-note d-boundary">加速模拟仅比较趋势，不对应实际年份与迁移速率。</p>
        </template>
        <div v-else class="d-form-explorer">
          <div class="d-field-title">形成条件 <span>配套拓展</span></div><p class="d-form-condition">{{ formCopy?.condition }}</p>
          <div class="d-mechanism-key"><span>浅色风线：当前来风的流动方向</span><span>细沙粒：跃移、落下停积</span></div><div class="d-field-title">观察输沙方向 <span>场景只显示当前来风</span></div><div class="d-options d-form-winds"><button v-for="(item,i) in formWinds" :key="item.name" :aria-pressed="formWind===i" @click="selectFormWind(i)">{{ item.name }}</button></div>
          <p class="d-note">{{ formWinds.length>1?'观察形成时来风依次切换；已有沙脊记录多次作用，不能只看当前一股风。':'浅色风线表示主导风向。结合供沙或植被条件，对比沙脊与两翼的方向。' }}</p>
          <div class="d-field-title d-form-parts">辨认形态 <span>点击飞近</span></div><div class="d-feature-grid"><button v-for="f in formItems" :key="f.id" :class="{selected:formSelected===f.id}" @click="choose(f.id)">{{ f.name }}<span>↗</span></button></div>
          <div class="d-tools"><button class="d-switch" role="switch" :aria-checked="wind" @click="wind=!wind"><i/>风向与风线</button><button class="d-switch" role="switch" :aria-checked="sand" @click="sand=!sand"><i/>搬运沙粒</button><button class="d-switch" role="switch" :aria-checked="labels" @click="labels=!labels"><i/>形态标注</button></div>
          <p class="d-note d-boundary">三维模型用于辨形与解释条件，不是实地地形复刻或数值风场预测。各类型分别展示，不是互相演变的固定顺序。</p>
        </div>
      </div>
    </FloatingFeatureCard>
    <FloatingFeatureCard mobile-slide v-if="showData&&compareOpen&&reference&&experiment&&!roaming&&!section" v-model:collapsed="comparisonCollapsed" class="dune-compare" title="沙丘迁移对比" variant="data" :initial-left="26" :initial-top="126" :bottom-inset="mobilePanels?148:193" :min-width="285" :min-height="260">
      <template #header-meta>
        <button v-if="narrow" class="d-compare-link" @pointerdown.stop @click="panelOpen=true;collapsed=false">修改条件</button>
        <button aria-label="关闭条件对比" class="d-data-close" @pointerdown.stop @click="compareOpen=false"><Icon name="close" :size="16"/></button>
      </template>
      <div class="d-compare-body">
          <div class="d-record-choice"><select id="dune-record" aria-label="选择已存条件" v-model="referenceId" @change="playing=false"><option v-for="r in records" :key="r.id" :value="r.id">{{ r.name }} · {{ describe(r.conditions) }}</option></select><button class="d-remove" aria-label="删除所选记录" :title="'删除'+reference.name" @click="removeRecord"><Icon name="trash" :size="15"/>删除</button></div>
        <div class="d-chart-key"><span>当前</span><span v-if="reference" class="saved">{{ reference.name }}</span><small>进度 {{ percent }}%</small></div>
        <svg class="d-chart" viewBox="0 0 320 157" role="img" aria-label="当前与已存条件的迁移距离曲线，相对时间相同"><text x="36" y="13">迁移距离 / 初始丘高</text><g v-for="i in 3" :key="i"><path class="d-grid" :d="`M36,${26+(i-1)*52} H281`"/><text x="28" :y="30+(i-1)*52" text-anchor="end">{{ (chartMax*(3-i)/2).toFixed(1) }}</text></g><path class="d-chart-current" :d="currentPath"/><path class="d-chart-saved" :d="savedPath"/><path class="d-chart-cursor" :d="`M${36+progress*245},26 V130`"/><circle class="d-current-point" :cx="36+progress*245" :cy="chartY(dune.travel/H0)" r="3.4"/><circle v-if="referenceState" class="d-saved-point" :cx="36+progress*245" :cy="chartY(referenceState.travel/H0)" r="4.2"/><text x="36" y="146">0</text><text x="281" y="146" text-anchor="end">100</text><text x="160" y="146" text-anchor="middle">相对时间（%）</text></svg>
        <template v-if="reference">
          <div class="d-readings labels"><span>对比指标</span><b>当前</b><b>{{ reference.name }}</b></div>
          <div class="d-readings"><span>迁移距离 / 初始丘高</span><b>{{ (dune.travel/H0).toFixed(2) }} 倍</b><b>{{ ((referenceState?.travel||0)/H0).toFixed(2) }} 倍</b></div>
          <div class="d-readings"><span>丘高 / 初始丘高</span><b>{{ (dune.height/H0).toFixed(2) }} 倍</b><b>{{ ((referenceState?.height||0)/H0).toFixed(2) }} 倍</b></div>
          <p class="d-difference">{{ changedCount===0?'条件相同，曲线重合。修改一项观察差异。':changedCount===1?'仅改变一项，比较同一时刻的迁移距离和丘高。':'已改变两项。探究单项影响时，保持另一项不变。' }}</p>
        </template>
      </div>
    </FloatingFeatureCard>

    <FloatingFeatureCard mobile-slide v-if="showData&&section&&!roaming" class="dune-section" title="沿主导风向的纵剖面" subtitle="迎风坡缓，背风坡陡" variant="data" :initial-left="26" :initial-top="126" :bottom-inset="mobilePanels?148:193" :min-width="280" :min-height="220">
      <template #header-meta><button aria-label="关闭纵剖面" class="d-data-close" @click="toggleSection"><Icon name="close" :size="15"/></button></template>
      <div class="d-profile"><div class="d-chart-key"><span>当前剖面</span><span v-if="experiment" class="saved">初始剖面</span></div><svg class="d-chart" viewBox="0 0 330 161" role="img" aria-label="沙丘纵剖面，风从左向右，纵向放大约3.6倍"><path class="d-grid" d="M18 135H314"/><path v-if="experiment" class="d-chart-saved" :d="profileInitial"/><path class="d-chart-current" :d="profileCurrent"/><text x="18" y="18">主导风向 →</text><text x="18" y="151">迎风侧</text><text x="312" y="151" text-anchor="end">背风侧</text></svg><p>图表纵向放大约3.6倍，不能直接量取坡度；主场景按实际比例展示半座沙丘。</p></div>
    </FloatingFeatureCard>
    <nav v-if="!roaming" class="dune-views d-glass" aria-label="场景观察方式"><button :class="{selected:view==='overview'}" :disabled="!ready" @click="go('overview')"><Icon name="eye" :size="16"/>{{ exploring?'形态全景':'沙丘全景' }}</button><button :class="{selected:view==='top'}" :disabled="!ready" @click="go('top')"><Icon name="top" :size="16"/>俯视辨形</button><button v-if="!exploring" :class="{selected:view==='close'||view==='transport'}" :disabled="!ready" @click="go(dune.shape<.5?'transport':'close')"><Icon name="wind" :size="16"/>近看沙流</button><button v-if="exploring" :disabled="!ready" @click="formItems[0]&&choose(formItems[0].id)"><Icon name="wind" :size="16"/>近看沙体</button><button v-if="!exploring" :disabled="!ready" @click="enterRoam"><Icon name="walk" :size="16"/>自由漫游</button></nav>
    <footer v-if="!roaming&&!exploring" class="dune-footer d-glass"><button class="d-play" :aria-label="playLabel" :disabled="!ready" @click="play"><Icon :name="playing?'pause':'play'" :size="20"/><span>{{ playLabel }}</span></button><div class="d-track"><div class="d-track-copy"><span>{{ experiment?'相对时间':'演变进程' }}</span><strong>{{ percent }}<small>%</small></strong><span>{{ describe(conditions) }}</span></div><input :value="progress*100" type="range" :style="{'--pct':`${progress*100}%`}" min="0" max="100" step=".1" aria-label="演变进度" @input="seek(Number(($event.target as HTMLInputElement).value)/100)"/><div class="d-stops"><button v-for="(s,i) in STAGES" :key="i" :class="{selected:i===(experiment?Math.round(progress*3):step)}" @click="visit(i)"><small>0{{ i+1 }}</small>{{ experiment?['起点','前期','中期','末态'][i]:['搬运','成形','滑落','迁移'][i] }}</button></div></div><button class="d-speed" :aria-label="`播放速度 ${speed} 倍，点击切换`" @click="speed=speed===4?1:speed*2">{{ speed }}×</button></footer>
    <footer v-if="!roaming&&exploring" class="dune-footer d-glass"><button class="d-play" :aria-label="formPlaying?'暂停形成':'观察形成'" @click="playForm"><Icon :name="formPlaying?'pause':'play'" :size="20"/><span>{{ formPlaying?'暂停':'观察形成' }}</span></button><div class="d-track"><div class="d-track-copy"><span>形态生长示意</span><strong>{{ Math.round(formProgress*100) }}<small>%</small></strong><span>{{ formWinds[formWind]?.name }}</span></div><input :value="formProgress*100" type="range" :style="{'--pct':`${formProgress*100}%`}" min="0" max="100" step="1" aria-label="形态生长进度" @input="seekForm(Number(($event.target as HTMLInputElement).value)/100)"/><div class="d-stops"><button :class="{selected:formProgress<.25}" @click="seekForm(0)">初始沙体</button><button :class="{selected:formProgress>=.25&&formProgress<.75}" @click="seekForm(.5)">沙脊发育</button><button :class="{selected:formProgress>=.75}" @click="seekForm(1)">观察完整形态</button></div></div></footer>
    <div v-if="roaming" class="dune-roam"><div class="d-pad d-glass"><button v-for="m in ['forward','left','back','right'] as Motion[]" :key="m" :class="m" :aria-label="{forward:'前进',left:'左移',back:'后退',right:'右移'}[m as 'forward'|'left'|'back'|'right']" @pointerdown="motionDown($event,m)" @pointerup="motionUp(m)" @pointercancel="motionUp(m)" @lostpointercapture="motionUp(m)"><Icon name="arrow"/></button></div><div class="d-vertical d-glass"><button @pointerdown="motionDown($event,'up')" @pointerup="motionUp('up')" @pointercancel="motionUp('up')" @lostpointercapture="motionUp('up')">上升</button><button @pointerdown="motionDown($event,'down')" @pointerup="motionUp('down')" @pointercancel="motionUp('down')" @lostpointercapture="motionUp('down')">下降</button></div><button class="d-exit d-glass" @click="go('overview')">退出漫游</button><span>拖动环视 · WASD 移动 · E / 空格上升 · Q 下降 · Shift 加速</span></div>
    <Transition name="d-notice"><div v-if="notice" class="dune-notice d-glass" role="status">{{ notice }}</div></Transition>
    <dialog ref="dialog" class="dune-dialog" aria-labelledby="dune-dialog-title" @cancel="modalOpen=false" @close="modalOpen=false" @click="($event.target===dialog)&&closeInfo()"><div class="d-dialog-inner"><header><div><small>教材与科学原理</small><h2 id="dune-dialog-title">沙丘为什么会移动</h2></div><button aria-label="关闭说明" @click="closeInfo"><Icon name="close"/></button></header><nav><button :class="{selected:infoTab==='lesson'}" @click="infoTab='lesson'">教材与探究</button><button :class="{selected:infoTab==='science'}" @click="infoTab='science'">原理说明</button><button :class="{selected:infoTab==='sources'}" @click="infoTab='sources'">资料来源</button></nav>
      <div v-if="infoTab==='lesson'" class="d-dialog-copy"><p>对应高中地理的风沙地貌、风力搬运与沉积作用。上海《选择性必修1·自然地理基础》主题4讲述外力作用与地表形态变化，本课件以新月形沙丘迁移实验为主线，其他五类沙丘形态及条件对照为配套拓展。</p><h3>可以怎样探究</h3><ol><li>俯视观察迎风坡、背风坡、丘脊与两翼，判断主导风向。</li><li>追踪沙粒：沙从哪里离开，又在哪里堆积？</li><li>进入迁移实验，先保留中风、平衡供沙的条件，再只改变风力，比较同一相对时间的迁移距离。</li><li>保持风力不变，改变供沙量，比较丘高与迁移距离；解释“供沙更多是否一定移得更快”。</li></ol><p class="d-callout">风蚀地貌是原有地层被侵蚀后留下的形态；这里的沙丘由搬运来的松散沙粒堆积而成。</p></div>
      <div v-else-if="infoTab==='science'" class="d-dialog-copy"><h3>搬运、沉积与滑落共同发生</h3><p>沙粒沿迎风坡向丘顶输送，越脊后在背风侧沉积。局部沙层超过稳定坡度时发生重力滑落。真实过程往往连续或间歇地同时发生，四个演变阶段用于分步观察，并非严格分开的四道工序。</p><h3>为什么设置平衡、偏少与偏多供沙</h3><p>“平衡”表示本模型中进入沙丘与流出沙丘的沙量大致相抵；偏少使沙丘逐渐减小，偏多使沙丘逐渐增大。在其他条件相近时，较高的沙丘通常移动较慢。真实迁移还受风向变化、粒径、湿度和植被等共同影响。</p><h3>模型的适用范围</h3><p>新月形迁移实验表现干燥、少植被、较稳定主导风向下的孤立沙丘。供沙变化限制在仍保持该形态的范围；形态探索中的星状、格状、横向、纵向与抛物线形沙丘分别展示典型条件，不把它们混为一个演变序列。弱风代表超过本场景起沙条件的较弱风，静风不发生风沙搬运。</p><p>进度表示相对时间，距离用初始丘高归一化；没有将结果换算为真实的“米/年”。可视沙粒与追踪路径经过放大，便于观察。约32°的背风坡是代表性示意，实际休止角与沙粒性质有关。</p></div>
      <ol v-else class="d-source-list"><li v-for="s in allSources" :key="s.url"><a :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.title }} ↗</a><p>{{ s.note }}</p></li></ol>
    </div></dialog>
  </main>
</template>
