<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import {computed,nextTick,onBeforeUnmount,onMounted,reactive,ref,watch} from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from './Icon.vue'
import {createGlacialScene} from './scene'
import {DEFAULTS,SOURCES,clamp,evolution,climateSeries,climateVolume,climateState,lengthPercent,stageAt,validConditions,snowfallAmount,type Mode,type View,type Motion,type Conditions} from './model'
import {landmarksAt,isErosionLandmark,type LandmarkId} from './landmarks'
import './glacial.css'
import { useMobilePanels } from '@/components/common/landform-lab/mobile-panels'
import '@/components/common/landform-lab/mobile-panels.css'

const mobilePanels = useMobilePanels()

const host=ref<HTMLElement>(),dialog=ref<HTMLDialogElement>(),ready=ref(false),error=ref('')
const mode=ref<Mode>('landform'),progress=ref(.68),initialPreview=ref(true),playing=ref(false),speed=ref(1),showIce=ref(true)
const conditions=reactive<Conditions>({...DEFAULTS}),series=computed(()=>climateSeries(conditions)),volume=computed(()=>climateVolume(series.value,progress.value))
const terrain=computed(()=>mode.value==='landform'?evolution(progress.value):climateState(series.value,progress.value))
const visibleTerrain=computed(()=>showIce.value?terrain.value:{...terrain.value,ice:0})
const stage=computed(()=>stageAt(progress.value,mode.value,volume.value,conditions)),features=computed(()=>landmarksAt(terrain.value))
const featureGroups=computed(()=>[
  {title:'侵蚀留下的形态',items:features.value.filter(f=>isErosionLandmark(f.id))},
  {title:'搬运与堆积',items:features.value.filter(f=>['lateral','medial','terminal','moraineLake'].includes(f.id))},
  {title:'观察冰体',items:features.value.filter(f=>f.id==='front')},
].filter(g=>g.items.length))
const panelOpen=ref(true),collapsed=ref(false),section=ref(false),flow=ref(true),labels=ref(true),autoTour=ref(true),roaming=ref(false),modalOpen=ref(false),infoTab=ref('lesson'),notice=ref('')
const snow=ref(true),weather=computed(()=>snow.value&&showIce.value?snowfallAmount(mode.value,progress.value,conditions):0)
const view=ref<View|'landmark'>('overview'),focus=ref<LandmarkId|null>(null),focused=computed(()=>features.value.find(f=>f.id===focus.value)),compareOpen=ref(false)
type RecordRow={id:string;name:string;conditions:Conditions;selected?:boolean}
const records=ref<RecordRow[]>([]),referenceId=ref(''),reference=computed(()=>records.value.find(r=>r.id===referenceId.value)),savedSeries=computed(()=>reference.value?climateSeries(reference.value.conditions):null)
const changed=computed(()=>reference.value?Number(conditions.temperature!==reference.value.conditions.temperature)+Number(conditions.snowfall!==reference.value.conditions.snowfall):0)
const percent=computed(()=>Math.round(progress.value*100)),playLabel=computed(()=>playing.value?'暂停':initialPreview.value?'开始演变':progress.value>=1?'重新播放':progress.value>0?'继续':'开始')
const currentLength=computed(()=>lengthPercent(volume.value).toFixed(1)),savedLength=computed(()=>savedSeries.value?lengthPercent(climateVolume(savedSeries.value,progress.value)).toFixed(1):'')
const STORE='geo-glacial-landform-conditions-v1'
let scene:ReturnType<typeof createGlacialScene>|undefined,raf=0,previous=0,timer:ReturnType<typeof setTimeout>|undefined,panelBeforeRoam=true
function tell(text:string){clearTimeout(timer);notice.value=text;timer=setTimeout(()=>notice.value='',5500)}
function sync(){scene?.update({terrain:visibleTerrain.value,physical:terrain.value,active:!modalOpen.value,labels:labels.value,flow:flow.value,section:section.value,focus:focus.value,snowfall:weather.value,process:{progress:progress.value,mode:mode.value,showIce:showIce.value,flow:flow.value,snowfall:weather.value,climateTitle:stage.value.title}})}
watch(()=>[visibleTerrain.value,modalOpen.value,labels.value,flow.value,section.value,focus.value,weather.value],sync)
function leaveRoam(){if(roaming.value){roaming.value=false;panelOpen.value=panelBeforeRoam}}
function go(v:View,manual=true){leaveRoam();if(manual)autoTour.value=false;focus.value=null;showIce.value=true;view.value=v;if(v!=='section')section.value=false;sync();scene?.fly(v)}
function choose(id:LandmarkId){if(!ready.value)return;leaveRoam();playing.value=false;autoTour.value=false;focus.value=id;view.value='landmark';notice.value='';showIce.value=!(isErosionLandmark(id)&&id!=='tarn'&&terrain.value.erosion>.18&&terrain.value.ice>(id==='cirque'?.26:.00001));section.value=id==='valley';sync();if(section.value)scene?.fly('section');else scene?.focus(id)}
function switchMode(next:Mode){if(mode.value===next)return;leaveRoam();playing.value=false;mode.value=next;progress.value=next==='landform'?.68:0;initialPreview.value=next==='landform';focus.value=null;showIce.value=true;section.value=false;compareOpen.value=false;sync();go('overview',false)}
function pauseForCondition(){
  playing.value=false
  if(!comparing.value)progress.value=0
  initialPreview.value=false
  focus.value=null
}
function setCondition(key:keyof Conditions,value:number){
  if(conditions[key]===value)return
  pauseForCondition()
  conditions[key]=value
}
function preset(temperature:number,snowfall:number){
  pauseForCondition()
  Object.assign(conditions,{temperature,snowfall})
}
function seek(value:number){leaveRoam();playing.value=false;initialPreview.value=false;progress.value=clamp(value);focus.value=null}
function visitStage(value:number){seek(value);section.value=false;showIce.value=true;go(value<.14?'head':value<.43?'overview':value<.73?'valley':'overview',false)}
function watchMoraineLake(){mode.value='landform';progress.value=.72;initialPreview.value=false;section.value=false;showIce.value=true;autoTour.value=false;speed.value=2;go('moraineLake',false);playing.value=true;tell('观察终碛垄内侧：冰舌退缩，露出洼地，融水逐渐汇集成湖。')}
function watchDebris(){mode.value='landform';progress.value=.62;initialPreview.value=false;section.value=false;showIce.value=true;flow.value=true;autoTour.value=false;speed.value=1;go('terminus',false);playing.value=true;tell('灰褐岩屑随冰向下游移动；边缘消融时释放并落定。粒径与速度已作观察增强。')}
function play(){if(!ready.value)return;leaveRoam();focus.value=null;if(!section.value)showIce.value=true;if(!playing.value&&(initialPreview.value||progress.value>=1)){progress.value=0;initialPreview.value=false;focus.value=null;if(mode.value==='landform'&&autoTour.value)go('overview',false)}playing.value=!playing.value}
function reset(){leaveRoam();playing.value=false;progress.value=0;initialPreview.value=false;Object.assign(conditions,DEFAULTS);section.value=false;autoTour.value=true;focus.value=null;sync();go('overview',false);tell('已回到相同起点，保留的对照条件仍可使用。')}
function toggleSection(){if(!ready.value)return;playing.value=false;leaveRoam();section.value=!section.value;focus.value=null;autoTour.value=false;view.value=section.value?'section':'overview';sync();scene?.fly(view.value)}
function enterRoam(){if(!ready.value)return;playing.value=false;section.value=false;autoTour.value=false;focus.value=null;showIce.value=true;panelBeforeRoam=panelOpen.value;panelOpen.value=false;compareOpen.value=false;roaming.value=true;sync();scene?.roam();tell('拖动环视；WASD 移动，E / 空格上升，Q 下降，Shift 加速。')}

const compareCollapsed=ref(false)
const compact=ref(window.innerWidth<760)
const comparing=computed(()=>compareOpen.value&&!compareCollapsed.value)
const compareVisible=computed(()=>compareOpen.value&&!(compact.value&&panelOpen.value))
function viewport(){compact.value=window.innerWidth<760}
function showComparison(){
  if(compact.value)panelOpen.value=false
  compareCollapsed.value=false
  compareOpen.value=true
}
function toggleComparison(){
  if(compareVisible.value&&!compareCollapsed.value)compareOpen.value=false
  else showComparison()
}
function restore(){
  try{
    const stored:unknown=JSON.parse(localStorage.getItem(STORE)||'[]')
    if(!Array.isArray(stored))return
    records.value=stored.filter((r):r is RecordRow=>r&&typeof r.id==='string'&&r.id&&typeof r.name==='string'&&validConditions(r.conditions)).slice(-4)
    referenceId.value=records.value.find(r=>r.selected)?.id||records.value[records.value.length-1]?.id||''
  }catch{/* The comparison can still run in memory. */}
}
function persist(){
  try{
    localStorage.setItem(STORE,JSON.stringify(records.value.map(r=>({...r,selected:r.id===referenceId.value}))))
    return true
  }catch{
    tell('浏览器未能保存，本次更改只在当前页面有效。')
    return false
  }
}
function keep(){
  playing.value=false
  const same=records.value.find(r=>describe(r.conditions)===describe(conditions))
  if(same)referenceId.value=same.id
  else{
    const number=records.value.reduce((n,r)=>Math.max(n,Number(r.name.replace(/\D/g,''))||0),0)+1
    const row={id:String(Date.now()),name:`条件 ${number}`,conditions:{...conditions}}
    // Keep the selected baseline while collecting several trials.
    if(records.value.length===4)records.value.splice(records.value.findIndex(r=>r.id!==referenceId.value),1)
    records.value.push(row)
    if(!reference.value)referenceId.value=row.id
  }
  showComparison()
  if(persist())tell(same?'已选中相同条件的记录。':records.value.length===1?'已保留。改变一个条件，比较同一进度的结果。':'已保存新条件，仍与原来选中的条件对照。')
}
function remove(){
  const index=records.value.findIndex(r=>r.id===referenceId.value)
  if(index<0)return
  records.value.splice(index,1)
  referenceId.value=records.value[index]?.id||records.value[records.value.length-1]?.id||''
  if(persist())tell(records.value.length?'已删除所选条件。':'已删除最后一组对照。')
}
function describe(c:Conditions){return `气温 ${c.temperature>0?'+':''}${c.temperature}℃，降雪 ${c.snowfall}%`}
const extent=computed(()=>{const values=[...series.value,...(savedSeries.value||[])].map(lengthPercent);return {min:Math.floor((Math.min(...values)-4)/10)*10,max:Math.ceil((Math.max(...values)+4)/10)*10}})
function graphY(v:number){return 129-(v-extent.value.min)/(extent.value.max-extent.value.min)*103}
function graphPath(data:number[]){const end=Math.floor(progress.value*100),points=data.slice(0,end+1).map((v,i)=>`${i?'L':'M'}${37+i*2.48},${graphY(lengthPercent(v)).toFixed(2)}`);if(progress.value*100>end)points.push(`L${37+progress.value*248},${graphY(lengthPercent(climateVolume(data,progress.value))).toFixed(2)}`);return points.join(' ')}
const chartCurrent=computed(()=>graphPath(series.value)),chartSaved=computed(()=>savedSeries.value?graphPath(savedSeries.value):'')
watch(()=>stage.value.number,(n)=>{if(playing.value&&mode.value==='landform'&&autoTour.value&&!section.value){const v:Record<string,View>={'01':'overview','02':'head','03':'valley','04':'overview'};go(v[n]||'overview',false)}})
function showInfo(){playing.value=false;modalOpen.value=true;nextTick(()=>dialog.value?.showModal())}
function closeInfo(){dialog.value?.close();modalOpen.value=false}
function motionDown(e:PointerEvent,m:Motion){e.preventDefault();(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);scene?.move(m,true)}
function motionUp(m:Motion){scene?.move(m,false)}
function keyHandler(e:KeyboardEvent){if(e.key==='Escape'&&roaming.value&&!modalOpen.value)go('overview')}
function visibility(){previous=0}
function animate(t:number){const dt=Math.min(.08,(t-(previous||t))/1000);previous=t;if(playing.value&&!modalOpen.value&&!document.hidden){progress.value=Math.min(1,progress.value+dt*speed.value/(mode.value==='landform'?76:38));if(progress.value>=1){playing.value=false;tell(mode.value==='landform'?'冰退后仍保留被塑造的地貌。点击标注可飞近观察。':'本轮结束。保留条件，再改变一项比较末端位置。')}}raf=requestAnimationFrame(animate)}
onMounted(async()=>{
  restore()
  window.addEventListener('resize',viewport)
  await nextTick();try{if(host.value){scene=createGlacialScene(host.value,choose,()=>{autoTour.value=false;view.value='landmark'});ready.value=true;sync()}}catch(e){console.error(e);error.value='场景未能启动，请刷新后重试。'}
  window.addEventListener('keydown',keyHandler);document.addEventListener('visibilitychange',visibility);raf=requestAnimationFrame(animate)
})
onBeforeUnmount(()=>{window.removeEventListener('resize',viewport);cancelAnimationFrame(raf);clearTimeout(timer);scene?.dispose();window.removeEventListener('keydown',keyHandler);document.removeEventListener('visibilitychange',visibility)})
</script>

<template>
  <main data-landform-panels class="glacier-page" :class="{'is-roaming':roaming,'is-comparing':compareVisible&&!compareCollapsed}" @contextmenu.prevent>
    <div ref="host" class="glacier-scene"/><div class="glacier-shade" aria-hidden="true"/>
    <header class="glacier-header">
      <div class="glacier-brand"><img src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" alt="智地有申" draggable="false"/><div><p>雪山之间 · 冰刻的山谷</p><h1>冰川地貌的形成与演变</h1><span>形成与演变</span></div></div>
      <div class="g-header-actions"><button class="g-icon g-glass" title="复位" aria-label="复位" :disabled="!ready" @click="reset"><Icon name="reset"/></button><button class="g-icon g-glass" title="教材说明" aria-label="教材说明" @click="showInfo"><Icon name="info"/></button><button class="g-panel-button g-glass" :aria-expanded="panelOpen" aria-controls="glacier-controls" :aria-label="panelOpen?'收起操作':'展开操作'" @click="panelOpen=!panelOpen"><Icon name="panel"/><span>{{panelOpen?'收起操作':'展开操作'}}</span></button></div>
    </header>
    <section v-mobile-story class="glacier-stage" aria-live="polite"><div class="g-stage-index">{{roaming?'漫游':focused?'观察':stage.number}}<span>{{mode==='landform'?'地貌演变':'冰量实验'}}</span></div><h2>{{focused?.name||stage.title}}</h2><p>{{focused?.description||stage.text}}</p><small v-if="section">横剖面对照 · 临时切去前方地形<span class="g-section-key g-section-lines"><i/>侵蚀前（虚线） <i/>现有谷底</span></small><small v-else-if="!showIce">暂隐冰体 · 观察冰下地形<br/>细线仅标示观察部位</small><small v-else-if="initialPreview">当前为盛冰期预览，开始后从积雪成冰演变</small><small v-else-if="mode==='climate'">地形保持不变 · 冰体始终向下游流动</small></section>
    <div v-if="!ready" class="glacier-loading" role="status"><Icon name="section" :size="32"/><p>{{error||'正在进入雪山与冰川…'}}</p></div>

    <FloatingFeatureCard mobile-slide v-show="panelOpen" id="glacier-controls" v-model:collapsed="collapsed" title="探索冰川山地" variant="control" class="glacier-control" :initial-top="92" :initial-bottom="mobilePanels?148:undefined" :initial-right="mobilePanels?10:24" :bottom-inset="mobilePanels?148:124" :min-width="280" :min-height="300">
      <template #title-prefix>
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
          <path d="M1 18 8 5l4 7 4-10 7 16zM5 11l3 1 2-3m4-2 2 2 2-2M4 21h16" />
        </svg>
      </template>
      <div class="g-control-body">
        <div class="g-mode-tabs" role="group" aria-label="探究模式"><button :class="{selected:mode==='landform'}" :aria-pressed="mode==='landform'" @click="switchMode('landform')">地貌演变</button><button :class="{selected:mode==='climate'}" :aria-pressed="mode==='climate'" @click="switchMode('climate')">冰量实验</button></div>
        <template v-if="mode==='landform'">
          <section v-for="group in featureGroups" :key="group.title" class="g-feature-group" :class="{single:group.items.length===1}"><p class="g-eyebrow">{{group.title}}<span>{{ group.items.find(f=>f.id===focus)?.cue||'点击飞近' }}</span></p>
          <div class="g-feature-grid"><button v-for="f in group.items" :title="f.cue" :key="f.id" :class="{selected:focus===f.id}" @click="choose(f.id)"><span>{{f.name}}<small v-if="f.cue">{{f.cue}}</small></span><span aria-hidden="true">↗</span></button></div></section>
          <div class="g-process-links">
            <button v-if="progress<.99" class="g-retreat-button" @click="visitStage(1)">观察退冰后的完整地貌 <span aria-hidden="true">↗</span></button>
            <button class="g-retreat-button" @click="watchMoraineLake">冰碛湖的形成 <span aria-hidden="true">↗</span></button>
            <button class="g-retreat-button" @click="watchDebris">岩屑的搬运与释放 <span aria-hidden="true">↗</span></button>
          </div>
          <details class="g-insight"><summary>怎样看清形状</summary><p>点击名称，飞近并查看形态与成因。冰斗湖位于上游凹盆；冰碛湖在终碛垄内侧积水。两者均可与残冰并存；观察被冰遮住的岩石地形时暂隐冰体。U 形谷可对照侵蚀前后的横剖面。</p></details>

        </template>
        <template v-else>
          <p class="g-eyebrow">参数预设<span>从相同冰川开始</span></p>
          <div class="g-presets"><button :aria-pressed="conditions.temperature===0&&conditions.snowfall===100" @click="preset(0,100)">基准条件</button><button :aria-pressed="conditions.temperature===2&&conditions.snowfall===100" @click="preset(2,100)">气温升高</button><button :aria-pressed="conditions.temperature===0&&conditions.snowfall===140" @click="preset(0,140)">降雪增多</button></div>
          <label class="g-field" for="glacier-temperature"><span>气温变化<small>相对基准气候</small></span><strong>{{conditions.temperature>0?'+':''}}{{conditions.temperature.toFixed(1)}}<em>℃</em></strong></label><input id="glacier-temperature" :value="conditions.temperature" type="range" :style="{'--pct':`${(conditions.temperature+2)*25}%`}" min="-2" max="2" step=".5" @input="setCondition('temperature',Number(($event.target as HTMLInputElement).value))"/><div class="g-range-ends"><span>降温 −2℃</span><span>升温 +2℃</span></div>
          <label class="g-field" for="glacier-snowfall"><span>高处降雪<small>相对基准降雪量</small></span><strong>{{conditions.snowfall}}<em>%</em></strong></label><input id="glacier-snowfall" :value="conditions.snowfall" type="range" :style="{'--pct':`${(conditions.snowfall-60)*1.25}%`}" min="60" max="140" step="10" @input="setCondition('snowfall',Number(($event.target as HTMLInputElement).value))"/><div class="g-range-ends"><span>少雪 60%</span><span>多雪 140%</span></div>
          <p class="g-condition-note">{{comparing?'改变参数会暂停并保持进度，可直接比较冰舌长度。':'改变参数后回到相同起点。先只改一项，观察末端位置。'}}</p>
          <div class="g-metric"><div><small>冰舌长度 · 初始为100</small><strong>{{currentLength}}</strong></div><span>{{stage.title}}</span></div>
          <div class="g-actions"><button class="g-save" @click="keep"><Icon name="save" :size="16"/>保留这组条件</button><button class="g-text-button" @click="toggleComparison">{{compareVisible&&!compareCollapsed?'收起对照曲线':'查看对照曲线'}}<span v-if="records.length">（{{records.length}}）</span></button></div>
        </template>
        <div class="g-tools"><button class="g-switch" role="switch" :aria-checked="showIce" @click="showIce=!showIce"><i aria-hidden="true"/><span>显示冰体</span></button><button class="g-switch" role="switch" :aria-checked="snow" @click="snow=!snow"><i aria-hidden="true"/><span>降雪效果</span></button><button class="g-switch" role="switch" :aria-checked="section" :disabled="!ready" @click="toggleSection"><i aria-hidden="true"/><span>横剖面</span><Icon name="section" :size="16"/></button><button class="g-switch" role="switch" :aria-checked="flow" @click="flow=!flow"><i aria-hidden="true"/><span>冰流轨迹</span></button><button class="g-switch" role="switch" :aria-checked="labels" @click="labels=!labels"><i aria-hidden="true"/><span>地貌标注</span></button><button v-if="mode==='landform'" class="g-switch g-tour-switch" title="演变时自动飞近" role="switch" :aria-checked="autoTour" @click="autoTour=!autoTour"><i aria-hidden="true"/><span>随阶段导览</span></button></div>
        <p class="g-note">{{mode==='landform'?'地质过程加速示意，形态并非都按同一顺序形成。':'冰量收支定性实验，不预测某条冰川的实际变化。'}}</p>
      </div>
    </FloatingFeatureCard>

    <FloatingFeatureCard mobile-slide v-if="compareVisible&&mode==='climate'&&!roaming" v-model:collapsed="compareCollapsed"
      title="冰舌长度对照" variant="data" light class="glacier-compare"
      :initial-left="28" :initial-bottom="194" :bottom-inset="mobilePanels?148:187" :min-width="290" :min-height="225">
      <template #header-meta>
        <button class="g-small-close" aria-label="关闭对照曲线" title="关闭对照曲线" @pointerdown.stop @click="compareOpen=false">
          <Icon name="close" :size="17"/>
        </button>
      </template>
      <div class="g-compare-body">
        <div class="g-legend">
          <span>当前条件</span><span v-if="reference" class="reference">{{reference.name}}</span><strong>进度 {{percent}}%</strong>
        </div>
        <svg class="g-length-chart" viewBox="0 0 310 154" role="img" aria-label="同一观察进度下当前与保留条件的冰舌长度对照">
          <g v-for="v in [extent.min,100,extent.max]" :key="v">
            <path :d="`M37,${graphY(v)}H285`" class="g-chart-grid"/><text x="27" :y="graphY(v)+3" text-anchor="end">{{v}}</text>
          </g>
          <text x="37" y="147">开始</text><text x="263" y="147">结束</text>
          <path :d="`M${37+progress*248},21V129`" class="g-chart-cursor"/>
          <path :d="chartCurrent" class="g-chart-current"/>
          <path v-if="savedSeries" :d="chartSaved" class="g-chart-saved"/>
          <circle v-if="savedSeries" :cx="37+progress*248" :cy="graphY(Number(savedLength))" r="4.5" class="g-chart-reference"/>
          <circle :cx="37+progress*248" :cy="graphY(Number(currentLength))" r="3" class="g-chart-dot"/>
        </svg>
        <div class="g-result">
          <span>当前长度<strong>{{currentLength}}</strong></span>
          <span v-if="reference" class="reference">{{reference.name}}<strong>{{savedLength}}</strong></span>
        </div>
        <p class="g-difference">初始长度为 100。{{ !reference?'先保留一组条件，再调整参数。':!changed?'条件相同，两条曲线重合。':`两组相差 ${changed} 项条件。` }}</p>
        <select v-if="records.length" v-model="referenceId" aria-label="选择保留条件" @change="persist">
          <option v-for="r in records" :key="r.id" :value="r.id">{{r.name}} · {{describe(r.conditions)}}</option>
        </select>
        <div class="g-records">
          <button v-if="reference" class="g-delete" @click="remove"><Icon name="trash" :size="15"/>删除所选条件</button>
          <small>本机记录 {{records.length}} / 4</small>
        </div>
      </div>
    </FloatingFeatureCard>

    <nav v-if="!roaming" class="glacier-views g-glass" aria-label="场景观察方式"><button :class="{selected:view==='overview'}" :disabled="!ready" @click="go('overview')"><Icon name="eye" :size="17"/>全景</button><button :class="{selected:view==='top'}" :disabled="!ready" @click="go('top')"><Icon name="top" :size="17"/>俯视</button><button :class="{selected:view==='terminus'}" :disabled="!ready" @click="go('terminus')">近看冰舌</button><button :disabled="!ready" @click="enterRoam"><Icon name="walk" :size="17"/>自由漫游</button></nav>
    <div v-else class="glacier-roam"><div class="g-dpad g-glass"><button v-for="(d,i) in (['forward','left','back','right'] as Motion[])" :key="d" :class="d" :aria-label="['向前移动','向左移动','向后移动','向右移动'][i]" @pointerdown="motionDown($event,d)" @pointerup="motionUp(d)" @pointercancel="motionUp(d)" @lostpointercapture="motionUp(d)"><Icon name="arrow" :size="18"/></button></div><div class="g-vertical g-glass"><button @pointerdown="motionDown($event,'up')" @pointerup="motionUp('up')" @pointercancel="motionUp('up')" @lostpointercapture="motionUp('up')">↑ 上升</button><button @pointerdown="motionDown($event,'down')" @pointerup="motionUp('down')" @pointercancel="motionUp('down')" @lostpointercapture="motionUp('down')">↓ 下降</button></div><button class="g-glass g-exit" @click="go('overview')">返回全景</button><span>WASD 移动 · E / 空格上升 · Q 下降</span></div>
    <footer v-if="!roaming" class="glacier-footer g-glass"><button class="g-play" :disabled="!ready" :aria-label="playLabel" @click="play"><Icon :name="playing?'pause':'play'" :size="21"/><span>{{playLabel}}</span></button><div class="g-track"><div class="g-track-copy"><span>{{mode==='landform'?'地貌演变':'观察进度'}}</span><strong>{{percent}}<small>%</small></strong><span>{{mode==='landform'?'长期侵蚀与冰退显露 · 加速示意':'相同地形 · 比较冰量收支'}}</span></div><input :value="progress*100" type="range" :style="{'--pct':`${progress*100}%`}" min="0" max="100" step=".1" :aria-label="mode==='landform'?'演变进度':'观察进度'" @input="seek(Number(($event.target as HTMLInputElement).value)/100)"/><div class="g-stops"><template v-if="mode==='landform'"><button v-for="(stop,i) in [{name:'积雪成冰',p:0},{name:'占据山谷',p:.30},{name:'侵蚀山地',p:.62},{name:'冰退显露',p:1}]" :key="stop.name" :aria-current="Number(stage.number)===i+1?'step':undefined" @click="visitStage(stop.p)"><small>0{{i+1}}</small>{{stop.name}}</button></template><template v-else><span>相同起点</span><span>中段</span><span>本轮结束</span></template></div></div><button class="g-speed" :aria-label="`播放速度 ${speed} 倍，点击切换`" @click="speed=speed===4?1:speed*2">{{speed}}×</button></footer>
    <Transition name="glacier-notice"><div v-if="notice" class="glacier-notice g-glass" role="status">{{notice}}</div></Transition>

    <dialog ref="dialog" class="glacier-dialog" aria-labelledby="glacier-info-title" @close="modalOpen=false" @click="($event.target===dialog)&&closeInfo()"><div class="g-dialog-inner"><header><div><small>冰川地貌 · 教材与原理</small><h2 id="glacier-info-title">冰，怎样雕刻山地？</h2></div><button aria-label="关闭教材说明" @click="closeInfo"><Icon name="close"/></button></header><nav><button :class="{selected:infoTab==='lesson'}" @click="infoTab='lesson'">教材与探究</button><button :class="{selected:infoTab==='sources'}" @click="infoTab='sources'">资料来源</button></nav>
      <div v-if="infoTab==='lesson'" class="g-dialog-copy"><p>对应上海高中《地理·选择性必修1 自然地理基础》第42页“侵蚀作用”：高原山地在冰川侵蚀作用下形成冰斗、刃脊、角峰。第43—44页介绍搬运与堆积。本课件中的 U 形谷、悬谷、冰斗湖、冰碛湖、羊背石与擦痕、冰碛及冰量实验为帮助理解过程的配套拓展。</p><h3>先观察地貌，再控制变量</h3><p>在“地貌演变”中，观察积雪成冰、冰川占据山谷、长期侵蚀和冰退后的地貌。点击地貌名称，可自动飞近、暂隐冰体并标出观察部位；这只是观察方式，不表示冰川消融。打开横剖面，对照侵蚀前的虚线和当前谷底的实线，可看见谷底的拓宽与加深。冰斗、刃脊、角峰可在不同部位同时发展，不是四个必须依次出现的阶段。</p><p>在“冰量实验”中，地形固定。先保留基准条件，再只升高气温或只增加降雪，播放到同一观察进度，在一张图中比较冰舌长度。</p><p>短线表示冰流方向，灰褐小块表示随冰搬运的岩屑；速度和粒径作了显示增强，不对应实测值。冰缘落定后淡出的颗粒用于说明释放过程，长期堆积由保留的冰碛垄表示。积雪压实与再结晶以积雪、冰体增厚概括。</p><h3>为什么退缩时，冰还在向前流？</h3><p>冰体受重力驱动，沿冰面总体坡降向下游流动。当消融超过积累，冰体变薄，末端可以后退；这不等于冰体向山顶倒流。基准气候下，流动也不会因为末端稳定而停止。</p><h3>观察形态，解释成因</h3><ul><li>谷底被拓宽、加深，谷壁变陡，形成 U 形横剖面；冰退后地貌继续保留。</li><li>相邻冰斗间的窄脊是刃脊；山峰受到多侧侵蚀可形成角峰。冰斗包括斗壁与斗底的整片围椅状凹地，轮廓线标示其整体范围。斗底退冰后，露出的凹盆可蓄水成湖；上游残冰与坡面积雪不必全部消失。</li><li>主、支冰川侵蚀深度有差异，较浅的支谷谷底高于主谷，形成悬谷。</li><li>羊背石的迎冰面缓而圆滑，背冰面陡而粗糙。冰底岩屑在基岩上留下擦痕，可帮助判断原冰流方向。</li><li>冰川搬运的岩屑可堆积成侧碛、中碛、终碛。冰碛常混杂不同大小的碎屑，不等同于流水分选的河床沉积。</li><li>末端岩屑堆成终碛垄，冰退后若垄体能阻水，垄内已有的洼地可拦蓄融水形成冰碛湖。水被拦蓄后积水成湖，不是水被拦住才凭空产生洼地；也不必等冰川全部消失。</li></ul><h3>示意范围</h3><p>场景是依据典型山地冰川构建的示意山地，并非某处真实地形复原。这里重点展示山地冰川侵蚀与堆积，不代表全部冰川地貌；海水淹没冰蚀谷形成的峡湾，以及大陆冰盖地区常见的鼓丘、蛇形丘等，不在本场景中。地貌演变压缩了很长的地质时间；冰量实验采用简化收支关系，气温影响消融，高处降雪影响积累。长度以初始为100，不对应具体冰川的米数、年数或未来预测。冰流轨迹是辅助观察线，流动与时间均做了加速。雪花表示高处降雪的相对强弱，按演变阶段和降雪参数变化；持续降雪与积雪压实成冰使用不同的时间尺度。观察冰下地形或横剖面时，暂时隐去雪花。</p></div>
      <ul v-else class="g-sources"><li v-for="source in SOURCES" :key="source.url"><a :href="source.url" target="_blank" rel="noopener noreferrer">{{source.title}} ↗</a><p>{{source.note}}</p></li></ul>
    </div></dialog>
  </main>
</template>


