<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import Icon from './Icon.vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import { createYardangScene } from './scene'
import { crossSection, stageAt, validConditions } from './formation'
import { DEFAULTS, DIRECTIONS, LAYERS, PROCESSES, QUESTIONS, SAND, SOURCES, WIND, describe } from './lesson'
import {FORMATION_STAGES,formationTimeline} from './timeline'
import type { Conditions, SavedCondition, View, YardangScene, MoveDirection, Process, ProcessPhase } from './types'
import './yardang.css'
import { useMobilePanels } from '@/components/common/landform-lab/mobile-panels'
import '@/components/common/landform-lab/mobile-panels.css'

const mobilePanels = useMobilePanels()

const host = ref<HTMLElement>(), dialog = ref<HTMLDialogElement>()
const ready = ref(false), error = ref(''), panelOpen = ref(true), playing = ref(false), walking = ref(false)
const flying = ref(false), controlCollapsed = ref(false)
const progress = ref(.88), speed = ref(1), view = ref<View>('landscape'), windVisible = ref(true), sectionVisible = ref(false)
const labelsVisible = ref(true)
const conditions = reactive<Conditions>({ ...DEFAULTS })
const records = ref<SavedCondition[]>([]), referenceId = ref(''), notice = ref(''), tab = ref('science'), expandedQuestion = ref(-1), modalOpen = ref(false)
const initialPreview = ref(true)
const processFocus = ref<Process | null>(null)
const processPhase = ref<ProcessPhase>('preparing'), processMessage = ref('')
const thermalStep = ref(0)
const weatherStages = [
  ['白昼受热', '岩面受热膨胀。先找到岩面上方的细缝，观察它怎样沿薄弱处向下延伸。'],
  ['夜间冷却', '岩面降温收缩，岩体各部分胀缩不一致。留意主裂隙的尖端和两侧的新分支。'],
  ['再次受热', '经过多次冷热交替，裂隙继续向两侧扩展，逐渐围出大小不同的岩片。'],
  ['再次冷却', '裂隙逐渐连通，岩片边缘翘起，缝内出现阴影。转动视角，观察岩片与岩面的间隙。'],
  ['反复胀缩后', '岩片已经松动，仍留在原处。风化使岩体破碎，风和流水可进一步搬走碎屑。'],
] as const
const weatherStage = computed(() => weatherStages[thermalStep.value]!)
const focusedProcess = computed(() => PROCESSES.find(p => p.key === processFocus.value))
const phaseLabel = computed(() => ({ preparing: '正在定位', running: playing.value ? '局部过程示意' : '动作已暂停', complete: '本次演示结束', unavailable: '当前条件暂不适合' })[processPhase.value])
const playLabel = computed(() => processFocus.value ? processPhase.value === 'preparing' ? '正在定位' : processPhase.value === 'complete' ? '重新演示' : processPhase.value === 'unavailable' ? '重新尝试' : playing.value ? '暂停动作' : '继续动作' : playing.value ? '暂停演变' : initialPreview.value || progress.value <= 0 ? '开始演变' : progress.value >= 1 ? '重新演变' : '继续演变')
const reference = computed(() => records.value.find(r => r.id === referenceId.value))
const stage = computed(() => focusedProcess.value?{number:'↗',title:focusedProcess.value.label,text:focusedProcess.value.text}:stageAt(progress.value, conditions))
const flow = computed(() => DIRECTIONS.find(d => d.value === conditions.direction)!)
const changedCount = computed(() => reference.value ? (Object.keys(DEFAULTS) as (keyof Conditions)[]).filter(k => reference.value!.conditions[k] !== conditions[k]).length : 0)
const percent = computed(() => Math.round(progress.value * 100))
const observationLabel = computed(() => processFocus.value ? '局部过程示意' : walking.value ? flying.value ? '自由飞行' : '地面漫游' : playing.value ? '演变中' : initialPreview.value ? '形态预览' : '观察地貌')
function sectionData(c: Conditions, p: number) {
  const samples=crossSection(p,c)
  const path=samples.map((v,i)=>`${i?'L':'M'}${(12+i*336/144).toFixed(1)},${(119-v.y/85*104).toFixed(1)}`).join(' ')
  const heights=samples.map(v=>v.y)
  return {path, relief:(Math.max(...heights)-Math.min(...heights)).toFixed(1)}
}
const currentSection=computed(()=>sectionData(conditions,progress.value))
const originalPath=sectionData(DEFAULTS,.34).path
const savedSection=computed(()=>reference.value?sectionData(reference.value.conditions,progress.value):null)

const STORE = 'geo-yardang-conditions-v1'
let scene: YardangScene | undefined, raf = 0, previousFrame = 0, noticeTimer: ReturnType<typeof setTimeout> | undefined
let panelBeforeWalk = true, sectionBeforeWalk = false, sectionBeforeInspect = false
function tell(message: string) { clearTimeout(noticeTimer); notice.value = message; noticeTimer = setTimeout(() => notice.value = '', 4800) }
function sync() { scene?.update({ progress: progress.value, conditions: { ...conditions }, windVisible: windVisible.value, labelsVisible: labelsVisible.value, sectionVisible: sectionVisible.value, active: !modalOpen.value, playing: playing.value, speed: speed.value, focus: processFocus.value }) }
watch(() => [progress.value, conditions.wind, conditions.sand, conditions.layers, conditions.direction, conditions.runoff, conditions.weathering, conditions.collapse, windVisible.value, labelsVisible.value, sectionVisible.value, modalOpen.value, playing.value, speed.value, processFocus.value], sync)
function clearProcess() {
  if (!processFocus.value) return
  playing.value = false; processFocus.value = null; processPhase.value = 'preparing'; processMessage.value = ''; sectionVisible.value = sectionBeforeInspect
}
function changeView(v: View) {
  clearTimeout(noticeTimer); notice.value = ''
  clearProcess()
  if (walking.value) { walking.value = false; panelOpen.value = panelBeforeWalk; sectionVisible.value = sectionBeforeWalk }
  view.value = v; scene?.fly(v)
}
function handleProcessState(process: Process, phase: ProcessPhase, message = '', step?: number) {
  if (process !== processFocus.value) return
  if (step !== undefined) thermalStep.value = step
  processPhase.value = phase; processMessage.value = message
  if (phase === 'complete' || phase === 'unavailable') playing.value = false
  if (message) tell(message)
}
async function inspectProcess(process: Process) {
  if (!ready.value) return
  const enabled = process === 'wind' ? conditions.wind > 0 : conditions[process] > 0
  if (!enabled) { tell(`请先开启${PROCESSES.find(p => p.key === process)!.label}，再演示它的作用。`); return }
  exitWalk(); if (!processFocus.value) sectionBeforeInspect = sectionVisible.value
  thermalStep.value = 0
  sectionVisible.value = false; processFocus.value = process; processPhase.value = 'preparing'; processMessage.value = ''; initialPreview.value = false; progress.value = process==='runoff'?.75:process==='wind'?.78:process==='weathering'?.83:.90; playing.value = true
  if (process === 'wind') windVisible.value = true
  await nextTick(); if (processFocus.value !== process || walking.value) return
  scene?.inspect(process)
  tell('正在飞近观察区域。镜头到位后开始演示，可暂停、调整倍速或返回全景。')
}
function exitWalk() { if (!walking.value) return; walking.value = false; panelOpen.value = panelBeforeWalk; sectionVisible.value = sectionBeforeWalk; view.value = 'landscape'; scene?.walk(false) }
function enterWalk() {
  if (!ready.value) return
  if (walking.value) { exitWalk(); return }
  clearProcess(); panelBeforeWalk = panelOpen.value; sectionBeforeWalk = sectionVisible.value
  playing.value = false; processFocus.value = null; walking.value = true; panelOpen.value = false; sectionVisible.value = false; sync(); scene?.walk(true)
  tell('拖动环视，WASD 移动。按空格 / E 起飞上升，Q 下降，Shift 加速；也可使用左下按钮。')
}
function setCondition(key: keyof Conditions, value: number) {
  if (conditions[key] === value) return
  exitWalk(); if(processFocus.value)changeView('landscape'); processFocus.value = null; playing.value = false; initialPreview.value = false; conditions[key] = value
  if (comparing.value) { tell('进度已暂停，可对照同一时刻的地表起伏。'); return }
  progress.value = 0
  nextTick(()=>scene?.visitStage(0));tell('条件已改变，回到相同河湖沉积起点。点击开始演变，再比较结果。')
}
function togglePlay() {
  if (!ready.value) return
  exitWalk()
  if (processFocus.value) {
    if (processPhase.value === 'complete' || processPhase.value === 'unavailable') { void inspectProcess(processFocus.value); return }
    if (processPhase.value !== 'preparing') playing.value = !playing.value
    return
  }
  if (initialPreview.value || progress.value >= .999) { progress.value = 0; initialPreview.value = false }
  playing.value = !playing.value
}
function seek(value: number) { exitWalk(); if(processFocus.value)changeView('landscape'); playing.value = false;const p=Math.max(0, Math.min(1, value)),changed=formationTimeline(p).stage!==formationTimeline(progress.value).stage; initialPreview.value = false; progress.value = p;if(changed)nextTick(()=>scene?.visitStage(formationTimeline(p).stage)) }
function jumpStage(index:number){seek(FORMATION_STAGES[index]!.p);nextTick(()=>scene?.visitStage(index))}
function restart() { exitWalk(); playing.value = false; initialPreview.value = false; progress.value = 0; Object.assign(conditions, DEFAULTS); changeView('landscape');nextTick(()=>scene?.visitStage(0));tell('已恢复河湖沉积起点和默认条件，对照记录保留。') }
const narrow=ref(false)
function resizePanels() { narrow.value=window.innerWidth<880 }
// 窄屏上切回条件面板只隐藏图表，保留已选的对照和演变进度。
const showData=computed(()=>!narrow.value || !panelOpen.value)
const comparisonCollapsed=ref(false)
const comparing=computed(()=>Boolean(reference.value && sectionVisible.value && (narrow.value || !comparisonCollapsed.value)))
function persistRecords() {
  try { localStorage.setItem(STORE, JSON.stringify(records.value)); return true }
  catch { tell('本机存储不可用，本次改动仅在当前页面有效。'); return false }
}
function openComparison() {
  if (processFocus.value) changeView('landscape')
  sectionVisible.value=true
  comparisonCollapsed.value=false
  if (narrow.value) { playing.value=false; panelOpen.value=false }
}
function keepReference() {
  openComparison()
  const same=records.value.find(r=>describe(r.conditions)===describe(conditions))
  if (same) {
    referenceId.value=same.id
    tell('这组条件已存在，已选中'+same.name+'。')
    return
  }
  const n=records.value.reduce((max,r)=>Math.max(max,Number(r.name.replace(/\D/g,''))||0),0)+1
  const row={id:Date.now()+'-'+n,name:'对照 '+n,conditions:{...conditions}}
  const full=records.value.length>=4
  records.value=[...records.value.slice(-3),row]
  // 继续使用原对照，避免新记录和当前条件完全相同。
  if (!reference.value) referenceId.value=records.value[records.value.length-2]?.id || row.id
  if (persistRecords()) tell('已保留'+row.name+(full?'，仅保留最近四组。':'。')+'改变一项条件，比较相同进度的结果。')
}
function setSectionVisible(value: boolean) { if(value) openComparison(); else sectionVisible.value=false }
function removeReference() {
  if (!reference.value) return
  const name=reference.value.name
  records.value=records.value.filter(r=>r.id!==referenceId.value)
  const recent=[...records.value].reverse()
  referenceId.value=(recent.find(r=>describe(r.conditions)!==describe(conditions))||recent[0])?.id||''
  if (persistRecords()) tell('已删除'+name+'。')
}

function showInfo(which = 'science') { playing.value = false; modalOpen.value = true; tab.value = which; nextTick(() => dialog.value?.showModal()) }
function closeInfo() { dialog.value?.close(); modalOpen.value = false }
function directionDown(event: PointerEvent, direction: MoveDirection) {
  event.preventDefault(); (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); scene?.move(direction, true)
}
function directionUp(direction: MoveDirection) { scene?.move(direction, false) }
function keyHandler(e: KeyboardEvent) { if (e.key === 'Escape' && walking.value && !modalOpen.value) exitWalk() }
function animate(time: number) {
  const dt = Math.min(.5, (time - (previousFrame || time)) / 1000); previousFrame = time
  if (playing.value && !processFocus.value && !document.hidden && !modalOpen.value) {
    progress.value = Math.min(1, progress.value + dt * speed.value / 100)
    if (progress.value >= 1) { playing.value = false; tell('本轮演变结束。可进入地面漫游，或只改变一项作用再做对照。') }
  }
  raf = requestAnimationFrame(animate)
}
onMounted(() => {
  resizePanels()
  window.addEventListener('resize', resizePanels)
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE) || '[]')
    if (Array.isArray(raw)) records.value = raw.map(r => r && typeof r === 'object' && r.conditions ? { ...r, conditions: { runoff: 0, weathering: 0, collapse: 0, ...r.conditions } } : r).filter((r): r is SavedCondition => r && typeof r.id === 'string' && typeof r.name === 'string' && validConditions(r.conditions)).slice(-4)
    referenceId.value = records.value[records.value.length - 1]?.id || ''
  } catch { records.value = [] }
  try { if (host.value) { scene = createYardangScene(host.value, enabled => flying.value = enabled, handleProcessState, message => { playing.value = false; tell(message) }); ready.value = true; sync() } } catch (e) { error.value = '三维场景未能启动，请检查浏览器是否开启硬件加速后刷新。'; console.error(e) }
  window.addEventListener('keydown', keyHandler); raf = requestAnimationFrame(animate)
})
onBeforeUnmount(()=>{
  window.removeEventListener('resize',resizePanels)
  cancelAnimationFrame(raf); clearTimeout(noticeTimer); window.removeEventListener('keydown', keyHandler); scene?.dispose() })
</script>

<template>
  <main data-landform-panels class="yardang-page" :class="{ 'is-walking': walking }" @contextmenu.prevent>
    <div ref="host" class="yardang-scene" />
    <div class="yardang-vignette" aria-hidden="true" />
    <header class="yardang-header">
      <div class="yardang-brand">
        <img src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" alt="智地有申" draggable="false" />
        <div><p>风、水与大地</p><h1>雅丹地貌的形成与演变</h1><span>形成与演变</span></div>
      </div>
      <div class="yardang-header-actions">
        <button class="y-icon-button" title="重新开始" aria-label="重新开始" :disabled="!ready" @click="restart"><Icon name="reset" /></button>
        <button class="y-icon-button" title="教材说明" aria-label="教材说明" @click="showInfo()"><Icon name="info" /></button>
        <button class="y-panel-button" :aria-label="panelOpen ? '收起操作' : '展开操作'" :title="panelOpen ? '收起操作' : '展开操作'" :aria-expanded="panelOpen" aria-controls="yardang-controls" @click="panelOpen = !panelOpen"><Icon name="panel" /><span>{{ panelOpen ? '收起操作' : '展开操作' }}</span></button>
      </div>
    </header>

    <div v-mobile-story class="yardang-stage" aria-live="polite">
      <div class="y-stage-heading"><span>{{ stage.number }}</span><div><small>{{ observationLabel }}</small><h2>{{ stage.title }}</h2><p v-if="processFocus==='weathering'" class="y-wind-reading">{{ weatherStage[0] }} · 裂隙与位移放大示意</p><p v-else class="y-wind-reading"><Icon name="wind" :size="16" />{{ !processFocus && progress < .50 ? '一种河湖相沉积地层的形成路径' : conditions.wind === 0 ? '无风' : `${flow.label} · 吹${flow.flow}` }}</p></div></div>
      <div v-if="!walking" class="y-stage-note y-glass">
        <strong v-if="focusedProcess">{{ focusedProcess.label }}<span>{{ phaseLabel }}</span></strong>
        <p>{{ focusedProcess ? processMessage || (processFocus === 'weathering' ? weatherStage[1] : focusedProcess.text) : stage.text }}</p>
        <button v-if="focusedProcess" @click="changeView('landscape')">返回全景</button>
      </div>
    </div>
    <div v-if="!ready" class="yardang-loading" role="status"><Icon name="wind" :size="32" /><p>{{ error || '正在进入雅丹荒漠…' }}</p></div>

    <FloatingFeatureCard mobile-slide v-if="panelOpen" v-model:collapsed="controlCollapsed" id="yardang-controls" class="yardang-floating-control" :title="narrow&&comparing?'雅丹形成条件':'哪些作用塑造雅丹？'" variant="control" :initial-top="92" :initial-bottom="mobilePanels?148:undefined" :initial-right="mobilePanels?10:24" :bottom-inset="mobilePanels?148:124" :min-width="280" :min-height="220">
      <template #title-prefix><Icon name="wind" :size="23" /></template>
      <template #header-meta><button v-if="narrow&&comparing" class="y-compare-link" @pointerdown.stop @click="openComparison">查看对照</button></template>
      <div class="yardang-controls" aria-label="实验条件">
      <fieldset class="y-process-switches"><legend>共同作用<span>可分别开关</span></legend><div class="y-options"><button v-for="factor in PROCESSES.slice(1)" :key="factor.key" :aria-pressed="conditions[factor.key] > 0" :class="{selected: conditions[factor.key] > 0}" @click="setCondition(factor.key, conditions[factor.key] ? 0 : 1)"><span>{{ factor.label }}</span><small>{{ conditions[factor.key] ? '已开启' : '已关闭' }}</small></button></div></fieldset>
      <fieldset><legend>局部过程<span>飞近并演示</span></legend><div class="y-options y-inspect-options"><button v-for="factor in PROCESSES" :key="factor.key" :class="{selected: processFocus === factor.key}" :aria-label="`演示${factor.label}`" @click="inspectProcess(factor.key)">{{ factor.short }}</button></div></fieldset>
      <fieldset><legend>风力<span>{{ conditions.wind === 0 ? '风蚀停止' : '影响物质起动与搬运' }}</span></legend><div class="y-options"><button v-for="(label, i) in WIND" :key="label" :class="{ selected: conditions.wind === i }" :aria-pressed="conditions.wind === i" @click="setCondition('wind', i)">{{ label }}</button></div></fieldset>
      <fieldset><legend>松散沙源<span>挟沙气流参与磨蚀</span></legend><div class="y-options"><button v-for="(label, i) in SAND" :key="label" :class="{ selected: conditions.sand === i }" :aria-pressed="conditions.sand === i" @click="setCondition('sand', i)">{{ label }}</button></div></fieldset>
      <fieldset><legend>地层抗蚀差异<span>观察坡面与层间变化</span></legend><div class="y-options"><button v-for="(label, i) in LAYERS" :key="label" :class="{ selected: conditions.layers === i }" :aria-pressed="conditions.layers === i" @click="setCondition('layers', i)">{{ label }}</button></div></fieldset>
      <fieldset><legend>主导风向<span>{{ flow.label }}，吹{{ flow.flow }}</span></legend><div class="y-options"><button v-for="d in DIRECTIONS" :key="d.value" :class="{ selected: conditions.direction === d.value }" :aria-pressed="conditions.direction === d.value" @click="setCondition('direction', d.value)">{{ d.label }}</button></div></fieldset>
      <p class="y-condition-note">{{ comparing?'对照时修改条件会暂停并保留当前进度。':'修改条件会回到同一河湖沉积起点。' }}</p>
      <button class="y-keep" @click="keepReference"><Icon name="save" :size="18" />保留条件作对照</button>
      <p v-if="reference" class="y-compare-note">与 {{ reference.name }} 相比，改变了 {{ changedCount }} 项条件。<span v-if="changedCount > 1">研究单个因素时，保持其他条件相同。</span></p>
      <div class="y-toggles">
        <button class="y-switch" role="switch" :aria-checked="labelsVisible" @click="labelsVisible = !labelsVisible"><span class="y-switch-track" aria-hidden="true"><i /></span><span>场景标注</span></button>
        <button class="y-switch" role="switch" :aria-checked="windVisible" @click="windVisible = !windVisible"><span class="y-switch-track" aria-hidden="true"><i /></span><span>风沙轨迹</span></button>
        <button class="y-switch" role="switch" :aria-checked="sectionVisible" @click="setSectionVisible(!sectionVisible)"><span class="y-switch-track" aria-hidden="true"><i /></span><span>横剖面</span></button>
      </div>
      <button class="y-question-link" @click="showInfo('difference')">雅丹和丹霞是同一种地貌吗？<Icon name="info" :size="15" /></button>
      </div>
    </FloatingFeatureCard>

    <FloatingFeatureCard mobile-slide v-if="showData&&sectionVisible" v-model:collapsed="comparisonCollapsed" class="yardang-floating-section" title="地表横剖面" variant="data" :initial-left="26" :initial-top="126" :bottom-inset="mobilePanels?148:193" :min-width="285" :min-height="260">
      <template #header-meta>
        <button v-if="narrow&&reference" class="y-compare-link" @pointerdown.stop @click="panelOpen=true;controlCollapsed=false">修改条件</button>
        <button aria-label="关闭横剖面" class="y-data-close" @pointerdown.stop @click="sectionVisible=false"><Icon name="close" :size="16"/></button>
      </template>
      <div class="yardang-section">
        <template v-if="reference">
          <div class="y-record-choice"><select id="y-record" aria-label="选择对照条件" v-model="referenceId" @change="playing=false"><option v-for="r in records" :key="r.id" :value="r.id" :title="describe(r.conditions)">{{ r.name }} · {{ describe(r.conditions).split(' · ').slice(0,4).join(' · ') }}</option></select><button class="y-remove" aria-label="删除所选对照" :title="'删除'+reference.name" @click="removeReference"><Icon name="trash" :size="15"/>删除</button></div>
          <p class="y-reference-detail">{{ describe(reference.conditions) }}</p>
        </template>
        <div class="y-chart-key"><span>当前</span><span v-if="reference" class="saved">{{ reference.name }}</span><span class="original">沉积完成</span><small>进度 {{ percent }}%</small></div>
        <svg class="y-chart" viewBox="0 0 360 135" role="img" aria-label="同一固定断面、同一演变进度的地表高度对照">
          <path d="M12 15V120H348M12 68H348" class="y-chart-grid" />
          <path :d="originalPath" class="y-chart-original" /><path :d="currentSection.path" class="y-chart-current"/><path v-if="savedSection" :d="savedSection.path" class="y-chart-reference"/>
          <text x="14" y="132">西</text><text x="340" y="132">东</text><text x="14" y="12">相对高低</text>
          </svg>
        <template v-if="reference">
          <div class="y-readings labels"><span>对比指标</span><b>当前</b><b>{{ reference.name }}</b></div>
          <div class="y-readings"><span>剖面高差（模型值）</span><b>{{ currentSection.relief }}</b><b>{{ savedSection?.relief }}</b></div>
          <p class="y-difference">{{ changedCount===0?'条件相同，剖面重合。修改一项观察差异。':'沿地表亮线观察同一时刻的垄脊和沟槽。' }}</p>
        </template>
        <p v-else class="y-difference">地表亮线标出固定断面。保留一组条件，再改变一项即可对照。</p>
      </div>
    </FloatingFeatureCard>

    <nav v-if="!walking" class="yardang-views y-glass" aria-label="场景观察方式">
      <button :class="{ selected: view === 'landscape' }" @click="changeView('landscape')"><Icon name="eye" :size="18" />全景</button>
      <button :class="{ selected: view === 'top' }" @click="changeView('top')"><Icon name="top" :size="18" />俯视</button>
      <button :class="{ selected: view === 'front' }" @click="changeView('front')"><Icon name="wind" :size="18" />迎风观察</button>
      <button @click="enterWalk"><Icon name="walk" :size="18" />地面漫游</button>
    </nav>
    <div v-else class="yardang-walk-controls">
      <div class="y-dpad y-glass"><button v-for="d in (['forward', 'left', 'back', 'right'] as const)" :key="d" :class="d" :aria-label="({forward:'向前移动',back:'向后移动',left:'向左移动',right:'向右移动'})[d]" @pointerdown="directionDown($event, d)" @pointerup="directionUp(d)" @pointercancel="directionUp(d)" @lostpointercapture="directionUp(d)"><Icon name="arrow" /></button></div>
      <div class="y-flight-pad y-glass">
        <button :aria-pressed="flying" @click="scene?.flight(!flying)">{{ flying ? '落地' : '起飞' }}</button>
        <button aria-label="上升" @pointerdown="directionDown($event, 'up')" @pointerup="directionUp('up')" @pointercancel="directionUp('up')" @lostpointercapture="directionUp('up')">↑ 上升</button>
        <button aria-label="下降" @pointerdown="directionDown($event, 'down')" @pointerup="directionUp('down')" @pointercancel="directionUp('down')" @lostpointercapture="directionUp('down')">↓ 下降</button>
      </div>
      <button class="y-exit-walk y-glass" @click="exitWalk"><Icon name="eye" :size="18" />返回全景</button><span>WASD 移动 · 空格 / E 上升 · Q 下降 · Shift 加速</span>
    </div>

    <footer class="yardang-timeline y-glass">
      <button class="y-play" :aria-label="playLabel" :title="playLabel" :disabled="!ready || Boolean(processFocus && processPhase === 'preparing')" @click="togglePlay"><Icon :name="playing ? 'pause' : 'play'" :size="21" /><span>{{ playLabel }}</span></button>
      <div class="y-time-track"><div class="y-time-copy"><span>演变进度</span><strong>{{ percent }}<small>%</small></strong><span class="y-time-scope">{{ processFocus ? '近看动作时，地貌进度保持不变' : initialPreview ? '形态预览 · 开始后从河湖沉积播放' : '典型路径示意，过程可交替或反复' }}</span></div><input :value="progress * 100" aria-label="演变进度" type="range" :style="{'--pct': `${progress * 100}%`}" min="0" max="100" step="0.1" @input="seek(Number(($event.target as HTMLInputElement).value) / 100)" /><div class="y-time-stops"><button v-for="(item, i) in FORMATION_STAGES" :key="item.short" :aria-current="formationTimeline(progress).stage === i ? 'step' : undefined" @click="jumpStage(i)">{{ item.short }}</button></div></div>
      <button class="y-speed" :aria-label="`播放速度 ${speed} 倍，点击切换`" @click="speed = speed === 4 ? 1 : speed * 2">{{ speed }}×</button>
    </footer>
    <Transition name="y-notice"><div v-if="notice" class="yardang-notice" role="status">{{ notice }}</div></Transition>

    <dialog ref="dialog" class="yardang-dialog" @close="modalOpen = false" @click="($event.target === dialog) && closeInfo()">
      <div class="y-dialog-inner"><header><div><small>雅丹地貌 · 教材与原理</small><h2>{{ tab === 'difference' ? '雅丹与丹霞，有何不同？' : '多种作用怎样塑造雅丹？' }}</h2></div><button aria-label="关闭说明" class="y-icon-button" @click="closeInfo"><Icon name="close" /></button></header>
      <nav class="y-dialog-tabs"><button :class="{ selected: tab === 'science' }" @click="tab = 'science'">教材与探究</button><button :class="{ selected: tab === 'difference' }" @click="tab = 'difference'">雅丹与丹霞</button><button :class="{ selected: tab === 'sources' }" @click="tab = 'sources'">资料来源</button></nav>
      <div v-if="tab === 'science'" class="y-dialog-copy"><p>对应上海高中地理《必修第一册》第 102 页“风成地貌”，以及《选择性必修 1》第 41—44 页的风化、侵蚀、搬运和沉积作用。雅丹作为典型案例展开。</p><h3>这个场景从哪里开始？</h3><p>本课选择一种河湖相沉积背景：河流把细砂和黏土带入湖盆，逐层沉积；水位下降后地表出露，裂隙逐渐张开；暴雨径流沿裂隙切出初沟，再观察定向风蚀扩大垄槽，以及温差风化与局部重力崩塌。这是一条便于观察的典型路径，不是所有雅丹必经的唯一顺序。</p><h3>四种作用怎样观察？</h3><p>底部五个阶段可直接定位，完整播放时镜头随阶段移动；拖动场景后可自由观察。风力可设为“无风”，径流、风化和崩塌可分别开关。“局部过程”会飞近观察区域，从代表性进度播放；底部暂停键同时暂停雨滴、水流和岩块下落动作。风沙轨迹只控制风的显示，不改变侵蚀条件。</p><h3>模型的范围</h3><p>这里演示不同作用之间的关系，不是某一处雅丹的实测复原。湖面下降、沉积面升高与沟槽下切使用同一地表。冷热光照示意昼夜变化，配合裂隙发展和岩块松动；风化本身不搬运物质，重力才使失稳岩块下落。流水与风可以交替、反复，热风化也可贯穿出露后的过程。没有求解真实降雨量、水量平衡或岩体稳定性，落石作慢动作示意。进度不换算实际年数，不同地点也不必经历完全相同的形态顺序。</p><h3>动手比较</h3><div v-for="(q, i) in QUESTIONS" :key="q.question" class="y-question"><button :aria-expanded="expandedQuestion === i" @click="expandedQuestion = expandedQuestion === i ? -1 : i">{{ q.question }}<span>{{ expandedQuestion === i ? '−' : '+' }}</span></button><p v-if="expandedQuestion === i">{{ q.answer }}</p></div></div>
      <div v-else-if="tab === 'difference'" class="y-dialog-copy"><p><strong>它们不是同一种地貌。</strong>判断时要结合地层、形态和形成作用，不能只看岩石的颜色。</p><table><thead><tr><th>比较</th><th>雅丹地貌</th><th>丹霞地貌</th></tr></thead><tbody><tr><th>地层基础</th><td>常见于河湖相沉积物或较易侵蚀的沉积地层</td><td>以红色陆相砂岩、砾岩等红层为基础</td></tr><tr><th>典型环境</th><td>干旱、植被稀少的地区</td><td>多种气候条件下均有分布</td></tr><tr><th>塑造作用</th><td>风蚀突出，也可能有流水、风化、重力参与</td><td>构造抬升背景下，流水侵蚀、风化、崩塌等共同作用</td></tr><tr><th>典型外形</th><td>相间排列的沟槽、垄脊与残丘</td><td>赤壁陡崖、方山、峰丛、石墙与石柱等</td></tr><tr><th>实例</th><td>敦煌雅丹、罗布泊雅丹</td><td>广东丹霞山</td></tr></tbody></table><p class="y-callout">雅丹中的残丘是原有地层被侵蚀后留下的，也要与风沙堆积形成的沙丘区分。</p></div>
      <div v-else class="y-dialog-copy"><p>教材确定学习范围，地貌研究与地质资料用于核对成因和模型边界。</p><ul><li v-for="source in SOURCES" :key="source.url"><a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.label }}</a></li></ul><p>场景为程序生成的地貌教学示意，不代表某一具体地点的测量复原。对照条件仅保存在本机浏览器。</p></div>
      </div>
    </dialog>
  </main>
</template>
