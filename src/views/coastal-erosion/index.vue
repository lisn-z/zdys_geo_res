<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import {computed,nextTick,onBeforeUnmount,onMounted,reactive,ref,watch} from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from './Icon.vue'
import {createCoastalScene} from './scene'
import {DEFAULTS,CLIFF_FAILURE,CLIFF_SETTLED,COLLAPSE,ARCH_SETTLED,STACK_FAILURE,STACK_SETTLED,advanceProgress,WAVE_NAMES,ROCK_NAMES,JOINT_NAMES,QUESTIONS,SOURCES,stateAt,metrics,describe,validConditions,dose,cliffFace,coastX,type Conditions,type Focus,type View,type Motion} from './model'
import type {ReferenceView} from './model'
import './coastal.css'
import { useMobilePanels } from '@/components/common/landform-lab/mobile-panels'
import '@/components/common/landform-lab/mobile-panels.css'

const mobilePanels = useMobilePanels()

const host=ref<HTMLElement>(),dialog=ref<HTMLDialogElement>(),ready=ref(false),error=ref('')
const conditions=reactive<Conditions>({...DEFAULTS}),progress=ref(.57),playing=ref(false),speed=ref(1),initialPreview=ref(true)
const panelOpen=ref(true),collapsed=ref(false),compareOpen=ref(false),original=ref(false),wavesMoving=ref(true),roaming=ref(false),modalOpen=ref(false)
const labelsVisible=ref(true),lowTide=ref(false)
const focus=ref<Focus>('headland'),view=ref<View|'landmark'>('overview'),notice=ref(''),infoTab=ref('lesson'),question=ref(-1)
type RecordRow={id:string;name:string;conditions:Conditions;selected?:boolean}
const records=ref<RecordRow[]>([]),referenceId=ref(''),reference=computed(()=>records.value.find(r=>r.id===referenceId.value))
const examples=[
  {view:'cliffCave',label:'海蚀洞',title:'海蚀洞向崖内凹入',text:'看洞内较暗的岩壁。这里背后仍有厚实基岩，洞穴没有贯通。'},
  {view:'archRock',label:'海蚀拱桥',title:'海水穿过拱门',text:'从侧面看，洞口已经贯通，顶部仍有连续的岩石相连。转动镜头观察拱顶与两侧岩脚。'},
  {view:'twinStacks',label:'两座海蚀柱',title:'离岸而立的海蚀柱',text:'这两座岩柱已与陆地分开。比较它们的高矮、轮廓和近水面处的凹槽。'},
] satisfies {view:ReferenceView;label:string;title:string;text:string}[]
const example=computed(()=>examples.find(item=>item.view===view.value))
const stage=computed(()=>example.value?{...example.value,number:'观'}:stateAt(progress.value,conditions,focus.value)),percent=computed(()=>Math.round(progress.value*100))
const playLabel=computed(()=>playing.value?'暂停演变':initialPreview.value||progress.value===0?'开始演变':progress.value>=1?'重新演变':'继续演变')
const currentMetrics=computed(()=>metrics(progress.value,conditions)),savedMetrics=computed(()=>reference.value?metrics(progress.value,reference.value.conditions):null)
const changed=computed(()=>reference.value?(['waves','resistance','joints'] as const).filter(k=>conditions[k]!==reference.value!.conditions[k]).length:0)
const STORE='geo-coastal-erosion-conditions-v1'
const fields = [
  {key:'waves', label:'浪高', hint:'相同波周期下比较', options:WAVE_NAMES},
  {key:'resistance', label:'岩石抗蚀性', hint:'抵抗侵蚀的能力', options:ROCK_NAMES},
  {key:'joints', label:'裂隙发育程度', hint:'沿薄弱部位侵蚀', options:JOINT_NAMES},
] as const
type Moment={label:string;hint:string;at:number;view:View;from?:number;until?:number}
const moments:Record<Focus,Moment[]>={
  headland:[
    {label:'初始岩岸',hint:'海浪冲击',at:0,view:'headland'},
    {label:'海蚀洞',hint:'洞穴扩大',from:.12,at:.44,view:'headland'},
    {label:'海蚀拱桥',hint:'洞穴贯通',from:.69,at:.88,view:'headland'},
    {label:'拱顶崩塌',hint:'动态演示',at:COLLAPSE-.05,until:ARCH_SETTLED,view:'headland'},
    {label:'海蚀柱',hint:'柱基掏蚀',from:ARCH_SETTLED,at:ARCH_SETTLED+.015,view:'stack'},
    {label:'柱身崩落',hint:'动态演示',at:STACK_FAILURE-.06,until:STACK_SETTLED,view:'stack'},
    {label:'低矮残礁',hint:'柱基残留',at:STACK_SETTLED,view:'stack'},
  ],
  cliff:[
    {label:'初始岩岸',hint:'海浪冲击',at:0,view:'cliff'},
    {label:'崖脚掏蚀',hint:'凹槽加深',from:.12,at:CLIFF_FAILURE-.04,view:'cliff'},
    {label:'崖壁崩落',hint:'动态演示',at:CLIFF_FAILURE-.06,until:CLIFF_SETTLED,view:'cliff'},
    {label:'崖前平台',hint:'退潮观察',at:CLIFF_SETTLED,view:'platform'},
  ],
}
const maxDose=computed(()=>dose(1,conditions))
let stopDose:number|undefined
let scene:ReturnType<typeof createCoastalScene>|undefined,raf=0,previous=0,timer:ReturnType<typeof setTimeout>|undefined,panelBeforeRoam=true
function tell(text:string){clearTimeout(timer);notice.value=text;timer=setTimeout(()=>notice.value='',4500)}
function sync(){scene?.update({progress:progress.value,conditions:{...conditions},active:!modalOpen.value,original:original.value,wavesMoving:wavesMoving.value,labelsVisible:labelsVisible.value,lowTide:lowTide.value,reference:example.value?.view})}
watch(()=>[progress.value,conditions.waves,conditions.resistance,conditions.joints,modalOpen.value,original.value,wavesMoving.value,labelsVisible.value,lowTide.value,example.value?.view],sync)
function go(v:View){stopDose=undefined;if(roaming.value){roaming.value=false;panelOpen.value=panelBeforeRoam}if(v==='cliff'&&lowTide.value)v='platform';view.value=v;if(v==='headland'||v==='stack')focus.value='headland';if(v==='cliff'||v==='platform')focus.value='cliff';scene?.fly(v);notice.value=''}
function toggleTide(){lowTide.value=!lowTide.value;if(lowTide.value){playing.value=false;if(!example.value)go(focus.value==='headland'&&dose(progress.value,conditions)>=STACK_FAILURE?'stack':'platform')}else tell('海水逐渐回升，当前岩岸形态和演变进度保持不变。')}
function unavailable(m:Moment){return maxDose.value<(m.until??m.from??m.at)}
function compareShape(v:ReferenceView){playing.value=false;go(v)}
function observe(moment:Moment){
  if(!ready.value||unavailable(moment))return
  lowTide.value=moment.view==='platform'
  seek(moment.at===0?0:(moment.at+1e-7)/maxDose.value)
  go(moment.view)
  if(moment.until){stopDose=moment.until;playing.value=true}
}
function enterRoam(){if(!ready.value)return;if(roaming.value){go('overview');return}playing.value=false;panelBeforeRoam=panelOpen.value;panelOpen.value=false;compareOpen.value=false;roaming.value=true;scene?.roam(true);tell('拖动环视，WASD 移动，E / 空格上升，Q 下降，Shift 加速。也可使用左下按钮。')}
function setCondition(key:keyof Conditions,value:number){
  if(conditions[key]===value)return
  stopDose=undefined
  lowTide.value=false
  playing.value=false
  initialPreview.value=false
  conditions[key]=value
  if(!comparing.value)progress.value=0
  if(!comparing.value||example.value)go(focus.value)
  tell(comparing.value?'进度保持不变，可对照剖面和岬角形态。':'已回到相同初始岩岸。开始演变后，可比较同一进度下的变化。')
}
function play(){if(!ready.value)return;if(example.value)go(focus.value);if(!playing.value&&lowTide.value){lowTide.value=false;go(focus.value)}if(roaming.value)go('overview');if(!playing.value&&(initialPreview.value||progress.value>=1||progress.value===0)){progress.value=0;initialPreview.value=false;go(focus.value)}playing.value=!playing.value;if(conditions.waves===0&&playing.value)tell('静水条件下没有海浪侵蚀，进度仍可推进，便于与有浪条件对照。')}
function seek(value:number){if(example.value)go(focus.value);if(roaming.value)go('overview');stopDose=undefined;playing.value=false;initialPreview.value=false;progress.value=Math.max(0,Math.min(1,value))}
function reset(){stopDose=undefined;playing.value=false;lowTide.value=false;initialPreview.value=false;progress.value=0;Object.assign(conditions,DEFAULTS);focus.value='headland';go('overview');tell('已恢复初始岩岸和默认条件，对照记录保留。')}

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
  stopDose=undefined
  initialPreview.value=false
  if(example.value)go(focus.value)
  const same=records.value.find(r=>describe(r.conditions)===describe(conditions))
  if(same)referenceId.value=same.id
  else{
    const number=records.value.reduce((n,r)=>Math.max(n,Number(r.name.replace(/\D/g,''))||0),0)+1
    const row={id:String(Date.now()),name:`对照 ${number}`,conditions:{...conditions}}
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
function profile(c:Conditions,p=progress.value){const e=dose(p,c),points:string[]=[];for(let y=106;y>=-3;y-=2){const x=cliffFace(y,-270,e);points.push(`L${(250+(x-coastX(-270,0))*2).toFixed(1)},${(112-y*.91).toFixed(1)}`)}return 'M24,16 '+points.join(' ')+' L320,119'}
const currentProfile=computed(()=>profile(conditions)),savedProfile=computed(()=>reference.value?profile(reference.value.conditions):''),originalProfile=profile(DEFAULTS,0)
function showInfo(){playing.value=false;modalOpen.value=true;nextTick(()=>dialog.value?.showModal())}
function closeInfo(){dialog.value?.close();modalOpen.value=false}
function motionDown(event:PointerEvent,direction:Motion){event.preventDefault();(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);scene?.move(direction,true)}
function motionUp(direction:Motion){scene?.move(direction,false)}
function keyHandler(e:KeyboardEvent){if(e.key==='Escape'&&roaming.value&&!modalOpen.value)go('overview')}
function visibility(){previous=0}
function animate(t:number){
  const dt=Math.min(.1,(t-(previous||t))/1000);previous=t
  if(playing.value&&!document.hidden&&!modalOpen.value&&!(stopDose!==undefined&&scene?.flying)){
    const next=advanceProgress(progress.value,conditions,dt,speed.value)
    if(stopDose!==undefined&&dose(next,conditions)>=stopDose){
      progress.value=Math.min(1,(stopDose+1e-6)/maxDose.value);playing.value=false;stopDose=undefined
    }else progress.value=next
    if(progress.value>=1){playing.value=false;tell('本轮结束。可漫游观察，或只改变一项条件再比较。')}
  }
  raf=requestAnimationFrame(animate)
}
onMounted(async()=>{
  restore()
  window.addEventListener('resize',viewport)
  await nextTick();try{if(host.value){scene=createCoastalScene(host.value,(_id,nextFocus)=>{playing.value=false;if(roaming.value){roaming.value=false;panelOpen.value=panelBeforeRoam}view.value=_id==='cliffCave'||_id==='twinStacks'||_id==='archRock'?_id:'landmark';if(nextFocus)focus.value=nextFocus;notice.value='';sync()});ready.value=true;sync()}}catch(e){console.error(e);error.value='三维场景未能启动，请检查硬件加速后刷新。'}
  window.addEventListener('keydown',keyHandler);document.addEventListener('visibilitychange',visibility);raf=requestAnimationFrame(animate)
})
onBeforeUnmount(()=>{window.removeEventListener('resize',viewport);cancelAnimationFrame(raf);clearTimeout(timer);window.removeEventListener('keydown',keyHandler);document.removeEventListener('visibilitychange',visibility);scene?.dispose()})
</script>

<template>
  <main data-landform-panels class="coastal-page" :class="{'is-roaming':roaming,'is-comparing':compareVisible&&!compareCollapsed}" @contextmenu.prevent>
    <div ref="host" class="coastal-scene" />
    <div class="coastal-vignette" aria-hidden="true" />
    <header class="coastal-header">
      <div class="coastal-brand"><img src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" alt="智地有申" draggable="false" /><div><p>海浪与岩岸</p><h1>海蚀地貌的形成与演变</h1><span>形成与演变</span></div></div>
      <div class="coastal-header-actions"><button class="c-icon-button c-glass" title="重新开始" aria-label="重新开始" :disabled="!ready" @click="reset"><Icon name="reset" /></button><button class="c-icon-button c-glass" title="教材说明" aria-label="教材说明" @click="showInfo"><Icon name="info" /></button><button class="c-panel-button c-glass" :aria-label="panelOpen?'收起操作':'展开操作'" :title="panelOpen?'收起操作':'展开操作'" :aria-expanded="panelOpen" aria-controls="coastal-controls" @click="panelOpen=!panelOpen"><Icon name="panel" /><span>{{ panelOpen?'收起操作':'展开操作' }}</span></button></div>
    </header>
    <section v-mobile-story class="coastal-stage" aria-live="polite"><div class="c-stage-heading"><span>{{ stage.number }}</span><div><small>{{ roaming?'自由漫游':example?'同岸对照':lowTide?'退潮观察':initialPreview?'形态预览':playing?'演变中':'观察地貌' }}</small><h2>{{ stage.title }}</h2><p>{{ example?'保留形态':focus==='headland'?'岬角演变':'海崖后退' }}<span>·</span>{{ WAVE_NAMES[conditions.waves] }}<template v-if="lowTide"><span>·</span>低潮水位</template></p></div></div><p v-if="!roaming" class="c-stage-note c-glass">{{ !example&&lowTide&&focus==='cliff'?'海水逐渐退去，观察崖脚向海伸展的缓倾岩面。退潮使平台显露，平台由长期侵蚀形成。':stage.text }}</p></section>
    <div v-if="!ready" class="coastal-loading" role="status"><Icon name="wind" :size="32" /><p>{{ error||'正在进入岩岸…' }}</p></div>

    <FloatingFeatureCard mobile-slide v-show="panelOpen" id="coastal-controls" v-model:collapsed="collapsed"
      title="岩岸导览" variant="control" class="coastal-control"
      :initial-top="92" :initial-bottom="mobilePanels?148:undefined" :initial-right="mobilePanels?10:24" :bottom-inset="mobilePanels?148:127" :min-width="280" :min-height="260">
      <template #title-prefix>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2 13c5 0 6-9 12-9a6 6 0 0 1 6 5c-2-2-5-1-5 1.5 0 2 2.5 3.5 6.5 2.5M2 17c2 1.5 4.5 1.5 6.5 0s4.5-1.5 6.5 0 4.5 1.5 6.5 0"/>
        </svg>
      </template>
      <div class="c-control-body">
        <div class="c-focus-options" role="group" aria-label="观察区域">
          <button :aria-pressed="focus==='headland'" title="近看岬角的洞穴、拱桥、岩柱和残礁" @click="go('headland')">岬角演变</button>
          <button :aria-pressed="focus==='cliff'" title="近看崖脚掏蚀、崖壁崩落和平台形成" @click="go('cliff')">海崖后退</button>
        </div>
        <div class="c-route" role="group" aria-label="地貌演变阶段">
          <button v-for="(moment,i) in moments[focus]" :key="moment.label"
            :disabled="!ready||unavailable(moment)" :aria-pressed="!example && Number(stage.number)===i+1 && !unavailable(moment)"
            :title="unavailable(moment)?'当前条件下尚未形成':moment.until?'播放崩落过程':'飞近观察'" @click="observe(moment)">
            <small>{{ String(i+1).padStart(2,'0') }}</small>
            {{ moment.label }}
            <span><Icon v-if="moment.until" name="play" :size="12"/>{{ moment.hint }}</span>
          </button>
        </div>
        <p v-if="moments[focus].some(unavailable)" class="c-condition-note">灰色项目在当前条件和演变时段内尚未形成。</p>
        <div class="c-examples">
          <p class="c-eyebrow">同岸对照<span>保留形态 · 点击飞近</span></p>
          <div class="c-moments">
            <button v-for="item in examples" :key="item.view" :disabled="!ready" :aria-pressed="view===item.view" @click="compareShape(item.view)">{{ item.label }}</button>
          </div>
        </div>
        <div class="c-experiment">
          <fieldset v-for="field in fields" :key="field.key" :title="field.hint">
            <legend>{{ field.label }}</legend>
            <div class="c-options">
              <button v-for="(name,i) in field.options" :key="name"
                :aria-pressed="conditions[field.key]===i" @click="setCondition(field.key,i)">{{ name }}</button>
            </div>
          </fieldset>
          <button class="c-keep" title="保留当前条件，与其他条件在同一进度下比较" @click="keep"><Icon name="save" :size="16" />保留条件作对照</button>
          <p class="c-compare-note">
            {{ reference ? `与 ${reference.name} 相比，改变了 ${changed} 项条件。` : '先保留条件，再只改一项，比较同一进度的结果。' }}
            <button v-if="records.length||compareOpen" @click="toggleComparison">{{ compareVisible&&!compareCollapsed?'收起对照':'查看对照' }}</button>
          </p>
        </div>
        <div class="c-switches">
          <button class="c-switch c-tide" role="switch" aria-label="退潮观察" :aria-checked="lowTide" :disabled="!ready"
            title="暂停演变、降低水位，保持当前岩岸形态。" @click="toggleTide">
            <i aria-hidden="true" /><span>退潮观察</span><small>{{ lowTide?'点击恢复水位':'露出海蚀平台' }}</small>
          </button>
          <button class="c-switch" role="switch" :aria-checked="wavesMoving" title="只控制波浪动画，不改变侵蚀条件" @click="wavesMoving=!wavesMoving"><i aria-hidden="true" /><span>波浪动画</span></button>
          <button class="c-switch" role="switch" :aria-checked="original" title="岸线虚线表示海崖初始位置" @click="original=!original"><i aria-hidden="true" /><span>原始岸线</span></button>
        </div>
      </div>
    </FloatingFeatureCard>

    <FloatingFeatureCard mobile-slide v-if="compareVisible&&!roaming" v-model:collapsed="compareCollapsed"
      title="海崖剖面对照" variant="data" light class="coastal-compare"
      :initial-left="28" :initial-bottom="190" :bottom-inset="mobilePanels?148:180" :min-width="290" :min-height="225">
      <template #header-meta>
        <button aria-label="关闭对照" title="关闭对照" class="c-small-close" @pointerdown.stop @click="compareOpen=false">
          <Icon name="close" :size="17" />
        </button>
      </template>
      <div class="c-compare-body">
        <div class="c-legend">
          <span>初始岩岸</span><span class="current">当前</span><span v-if="reference" class="reference">{{ reference.name }}</span>
          <strong>进度 {{ percent }}%</strong>
        </div>
        <svg class="c-profile" viewBox="0 0 340 135" role="img" aria-label="固定断面上同一进度的海崖后退示意">
          <path d="M15 112H325" class="c-waterline"/>
          <text x="13" y="38">陆侧</text><text x="302" y="38">海侧</text>
          <path :d="originalProfile" class="c-original-path"/>
          <path :d="currentProfile" class="c-current-path"/>
          <path v-if="reference" :d="savedProfile" class="c-reference-path"/>
        </svg>
        <div class="c-results">
          <span>当前岬角<strong>{{ currentMetrics.form }}</strong></span>
          <span v-if="savedMetrics" class="reference">{{ reference?.name }}<strong>{{ savedMetrics.form }}</strong></span>
        </div>
        <p class="c-difference">{{ !reference?'保留当前条件，再改变一项参数。':!changed?'条件相同，两条剖面线重合。':`相差 ${changed} 项条件，同一断面比较海崖后退。` }}</p>
        <select v-if="records.length" v-model="referenceId" aria-label="选择对照条件" @change="persist">
          <option v-for="r in records" :key="r.id" :value="r.id">{{ r.name }} · {{ describe(r.conditions) }}</option>
        </select>
        <div class="c-records">
          <button v-if="reference" class="c-delete" @click="remove"><Icon name="trash" :size="15"/>删除所选对照</button>
          <small>本机记录 {{ records.length }} / 4</small>
        </div>
      </div>
    </FloatingFeatureCard>

    <nav v-if="!roaming" class="coastal-views c-glass" aria-label="场景观察方式"><button :class="{selected:view==='overview'}" @click="go('overview')"><Icon name="eye" :size="17" />全景</button><button :class="{selected:view==='top'}" @click="go('top')"><Icon name="top" :size="17" />俯视</button><button :class="{selected:view==='headland'}" @click="go('headland')">近看岬角</button><button @click="enterRoam"><Icon name="walk" :size="17" />自由漫游</button><button class="c-switch c-label-toggle" role="switch" aria-label="地貌标注" :aria-checked="labelsVisible" @click="labelsVisible=!labelsVisible"><i aria-hidden="true" /><span>标注</span></button></nav>
    <div v-else class="coastal-roam"><div class="c-dpad c-glass"><button v-for="(d,i) in (['forward','left','back','right'] as Motion[])" :key="d" :class="d" :aria-label="['向前移动','向左移动','向后移动','向右移动'][i]" @pointerdown="motionDown($event,d)" @pointerup="motionUp(d)" @pointercancel="motionUp(d)" @lostpointercapture="motionUp(d)"><Icon name="arrow" :size="18" /></button></div><div class="c-vertical c-glass"><button aria-label="上升" @pointerdown="motionDown($event,'up')" @pointerup="motionUp('up')" @pointercancel="motionUp('up')" @lostpointercapture="motionUp('up')">↑ 上升</button><button aria-label="下降" @pointerdown="motionDown($event,'down')" @pointerup="motionUp('down')" @pointercancel="motionUp('down')" @lostpointercapture="motionUp('down')">↓ 下降</button></div><button class="c-glass c-exit" @click="go('overview')">返回全景</button><span>WASD 移动 · E / 空格上升 · Q 下降 · Shift 加速</span></div>

    <footer v-if="!roaming" class="coastal-timeline">
      <button class="c-play" :aria-label="playLabel" :title="playLabel" :disabled="!ready" @click="play">
        <Icon :name="playing?'pause':'play'" :size="19" /><span>{{ playLabel }}</span>
      </button>
      <div class="c-time-track">
        <div class="c-time-copy">
          <span>演变进度</span><strong>{{ percent }}%</strong>
          <span class="c-time-scope">{{ initialPreview?'当前为形态预览，开始后从初始岩岸演变':'地质过程加速示意 · 不对应实际年数' }}</span>
        </div>
        <input :value="progress*100" :style="{ '--coast-pct': progress*100+'%' }" type="range" min="0" max="100" step=".1"
          aria-label="演变进度" @input="seek(Number(($event.target as HTMLInputElement).value)/100)" />
        <div class="c-time-stops">
          <button v-for="(label,i) in ['初始岩岸','早期','中期','后期']" :key="label"
            :class="{active:Math.round(progress*3)===i}" @click="seek(i/3)">{{ label }}</button>
        </div>
      </div>
      <button class="c-speed" :aria-label="`播放速度 ${speed} 倍，点击切换`" @click="speed=speed===4?1:speed*2">{{ speed }}×</button>
    </footer>
    <Transition name="coast-notice"><div v-if="notice" class="coastal-notice c-glass" role="status">{{ notice }}</div></Transition>

    <dialog ref="dialog" class="coastal-dialog" aria-labelledby="coastal-info-title" @close="modalOpen=false" @click="($event.target===dialog)&&closeInfo()"><div class="c-dialog-inner"><header><div><small>海蚀地貌 · 教材与原理</small><h2 id="coastal-info-title">海浪怎样塑造岩岸？</h2></div><button aria-label="关闭说明" @click="closeInfo"><Icon name="close" /></button></header><nav><button :class="{selected:infoTab==='lesson'}" @click="infoTab='lesson'">教材与探究</button><button :class="{selected:infoTab==='sources'}" @click="infoTab='sources'">资料来源</button></nav><div v-if="infoTab==='lesson'" class="c-dialog-copy"><p>对应上海高中《地理·选择性必修1 自然地理基础》第42页“侵蚀作用”：基岩海岸受海浪侵蚀，形成海蚀柱、海蚀崖、海蚀洞等地貌。</p><h3>同岸对照</h3><p>同一海岸的不同岩段可以保留不同形态。近处的拱桥、两座海蚀柱和海崖上的盲洞供全程对照。时间轴演示另一段岬角与海崖的变化。</p><h3>观察两种演变</h3><p>沿海蚀崖观察崖脚掏蚀、崖顶裂隙张开、上部岩体崩落和平台扩展。在岬角观察两侧洞穴贯通成拱桥，拱顶崩塌后留下海蚀柱，柱身继续遭侵蚀并崩落，柱基成为低矮残礁。拱桥和残礁属于拓展观察，具体演变因岩岸条件而异。</p><h3>怎样动手比较？</h3><p>先点击“保留条件作对照”，只改浪高、岩石抗蚀性或裂隙中的一项，比较同一进度的剖面和岬角形态。对照展开时，修改条件会暂停演变并保持进度。选择静水，可检验本模型没有波浪侵蚀时的变化。</p><h3>退潮看平台</h3><p>开启“退潮观察”，海面逐渐下降，露出向海缓倾的海蚀平台；再次点击，海水逐渐回升。切换时暂停演变并保留当前进度。退潮只使已有岩面显露，平台来自长期侵蚀与海崖后退。初始场景也保留了已有的崖前岩台。</p><h3>模型范围</h3><p>场景表现海浪冲击、磨蚀与重力崩塌的关系。波浪和崩塌动作放大展示，地质演变时间被压缩。此处不是某一海岸的实测复原，不用于预测真实侵蚀年限、距离或危险范围；潮位切换用于观察平台，水位落差和变化时间均为示意，不对应某地实测潮汐，也不参与侵蚀速率计算；岩层倾向和海平面长期变化暂未作为控制变量。</p><h3>想一想</h3><div v-for="(q,i) in QUESTIONS" :key="q.q" class="c-question"><button :aria-expanded="question===i" @click="question=question===i?-1:i">{{ q.q }}<span>{{ question===i?'−':'＋' }}</span></button><p v-if="question===i">{{ q.a }}</p></div></div><ul v-else class="c-sources"><li v-for="s in SOURCES" :key="s.url"><a :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.label }} ↗</a></li></ul></div></dialog>
  </main>
</template>
