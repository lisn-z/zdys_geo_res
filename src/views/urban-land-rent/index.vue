<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, type FunctionalComponent } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import RentChart from './RentChart.vue'
import StudentCurveEditor from './StudentCurveEditor.vue'
import StudentRentSurface from './StudentRentSurface.vue'
import DemoRentSurface from './DemoRentSurface.vue'
import { curveBids, curvePlanLeaders, type CurveCityPlan } from './curves/model'
import { formatZoneRange } from './curves/presentation'
import { BID_TYPES, MAX_DISTANCE, bids, leaders, rentAt, siteBids, type LandUse, type Mode, type TransportLevel } from './model'
import { createUrbanScene, type SceneLabel } from './scene'
import './rent.css'

function makeIcon(paths: string[]): FunctionalComponent<{ size?: number }> {
  return props => h('svg', { width: props.size ?? 20, height: props.size ?? 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, paths.map(d => h('path', { d })))
}
const Building2 = makeIcon(['M4 21V7h8v14M12 3h8v18H2m5-10h2m-2 4h2m-2-8h2m6 0h2m-2 4h2m-2 4h2'])
const ChartLine = makeIcon(['M3 3v18h18M6 7l5 5 4-3 6 7'])
const Mountain = makeIcon(['M2 20 10 4l4 9 3-5 5 12Z'])
const RotateCcw = makeIcon(['M3 10a9 9 0 1 1 2 8M3 4v6h6'])
const PanelRightClose = makeIcon(['M3 4h18v16H3ZM15 4v16m-7-9 3 3-3 3'])
const PanelRightOpen = makeIcon(['M3 4h18v16H3ZM15 4v16m-5-9-3 3 3 3'])
const Info = makeIcon(['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v6m0-10v.1'])
const Maximize = makeIcon(['M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5'])
const Eye = makeIcon(['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'])
const EyeOff = makeIcon(['M3 3 21 21M9 5c7-2 13 7 13 7l-3 4M6 6C3 8 2 12 2 12s4 7 10 7l4-1'])
const Play = makeIcon(['m8 4 12 8-12 8Z'])
const Pause = makeIcon(['M8 4v16M16 4v16'])
const Compass = makeIcon(['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M8 16l3-7 5-1-3 7Z'])
const Map = makeIcon(['M4 4h16v16H4ZM4 12h16M12 4v16'])
const LocateFixed = makeIcon(['M4 8V4h4m8 0h4v4M4 16v4h4m8 0h4v-4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'])
const Waves = makeIcon(['M2 6c3-4 7 4 10 0s7 4 10 0M2 12c3-4 7 4 10 0s7 4 10 0M2 18c3-4 7 4 10 0s7 4 10 0'])
const X = makeIcon(['m6 6 12 12M6 18 18 6'])
const ArrowUpRight = makeIcon(['M7 17 17 7M7 7h10v10'])

const root = ref<HTMLElement>()
const sceneHost = ref<HTMLElement>()
const infoDialog = ref<HTMLDialogElement>()
const experience = ref<'drawing' | 'student-city' | 'demo'>('drawing')
const studentPlan = shallowRef<CurveCityPlan | null>(null)
const isStudentCity = computed(() => experience.value === 'student-city' && studentPlan.value !== null)
const mode = ref<Mode>('city')
const distance = ref(2.2)
const transport = ref<TransportLevel>(0)
const labelsEnabled = ref(true)
const labels = shallowRef<SceneLabel[]>([])
const collapsed = ref(true)
const chartCollapsed = ref(true)
const demoSurface = ref<InstanceType<typeof DemoRentSurface>>()
const studentSurface = ref<InstanceType<typeof StudentRentSurface>>()
const cityCard = ref<InstanceType<typeof FloatingFeatureCard>>()
const curveCard = ref<InstanceType<typeof FloatingFeatureCard>>()
const running = ref(false)
const progress = ref(0)
const speed = ref(1)
const loading = ref(false)
const error = ref('')
const notice = ref('')
const cameraView = ref('overview')
const agriculturalFocus = ref(false)
let scene: ReturnType<typeof createUrbanScene> | undefined
let animation = 0
let previousTime = 0
let noticeTimer: ReturnType<typeof setTimeout> | undefined
const hasStarted = ref(false)

const modes: { id: Mode; title: string; caption: string; icon: typeof Building2 }[] = [
  { id: 'city', title: '城市沙盘', caption: '看功能区', icon: Building2 },
  { id: 'curves', title: '竞租曲线', caption: '找分界点', icon: ChartLine },
  { id: 'surface', title: '地租曲面', caption: '比交通条件', icon: Mountain },
]
const trafficOptions: { value: TransportLevel; text: string }[] = [
  { value: 0, text: '未通车' }, { value: 1, text: '一般' }, { value: 2, text: '显著' },
]
const stageNames: Record<Mode, string[]> = {
  city: ['从市中心出发', '商业与住宅交界', '住宅与工业交界', '工业与农业交界', '走向城郊田野'],
  curves: ['比较四条曲线', '观察 A 分界', '观察 B 分界', '观察 C 分界', '识别外围用途'],
  surface: ['比较等距地块', '改善甲地交通', '观察局部抬升', '对照甲乙两地'],
}
const zoneRanges: Record<LandUse, string> = {
  commercial: '0—3 km', residential: '3—7 km', industrial: '7—10 km', agricultural: `10—${MAX_DISTANCE} km`,
}
const zoneDistances: Record<LandUse, number> = {
  commercial: 1.5, residential: 5, industrial: 8.5, agricultural: 12.6,
}
const maximumRent = computed(() => isStudentCity.value && studentPlan.value
  ? Math.max(1, ...BID_TYPES.flatMap(type => studentPlan.value!.document.curves[type.id].map(point => point.rent)))
  : rentAt(0))
const stage = computed(() => mode.value === 'surface'
  ? Math.min(stageNames.surface.length - 1, Math.floor(progress.value / (100 / stageNames.surface.length)))
  : distance.value < 3 ? 0 : distance.value < 7 ? 1 : distance.value < 10 ? 2 : distance.value <= 10.0001 ? 3 : 4)
const currentStages = computed(() => stageNames[mode.value] ?? [])
const activeBids = computed(() => isStudentCity.value && studentPlan.value
  ? curveBids(studentPlan.value.document, distance.value)
  : mode.value === 'surface' ? siteBids('a', transport.value) : bids(distance.value))
const currentRent = computed(() => Math.max(...Object.values(activeBids.value)))
const aBids = computed(() => siteBids('a', transport.value))
const bBids = computed(() => siteBids('b', transport.value))
const aRent = computed(() => Math.max(...Object.values(aBids.value)))
const bRent = computed(() => Math.max(...Object.values(bBids.value)))
const activeLeaders = computed<LandUse[]>(() => {
  if (isStudentCity.value && studentPlan.value) return curvePlanLeaders(studentPlan.value, distance.value)
  if (mode.value !== 'surface') return leaders(distance.value)
  return BID_TYPES.filter(type => Math.abs(aBids.value[type.id] - aRent.value) < 0.0001).map(type => type.id)
})
function useName(id: LandUse) { return BID_TYPES.find(item => item.id === id)?.name ?? id }
const winnerText = computed(() => {
  const names = activeLeaders.value.map(useName)
  if (!names.length) return '当前无优势用途：各类竞租出价均为 0'
  if (names.length > 1) return `用途交界：${names.join(' / ')}`
  return `当前用地：${names[0]}区`
})
const story = computed(() => {
  if (isStudentCity.value) return {
    title: '你的曲线，生成你的城市',
    text: '每个距离上，出价最高的用地获得相应区域。建筑与农田按你的曲线布置；返回绘图修改曲线，再观察城市怎样变化。',
    eyebrow: '我的城市',
  }
  if (mode.value === 'city' && agriculturalFocus.value) return {
    title: '城市外围，田地与农舍相间',
    text: '农业同样需要支付地租。外围地租较低，适合面积较大的田地；农业付租能力下降较慢，超过工业后成为优势用途。观察田块、农舍与四类出价的对应关系。',
    eyebrow: `城郊农业 · 10—${MAX_DISTANCE} km`,
  }
  if (mode.value === 'surface') return {
    title: '同样的距离，不同的通达性',
    text: transport.value === 0 ? '甲、乙距市中心同为 8 千米。先保持交通条件相同，比较两地的最高付租能力；再只改善甲地交通。' : `甲地交通${transport.value === 1 ? '有所' : '显著'}改善，局部地租升高。乙地仍保持原交通条件，观察两地的差异。`,
    eyebrow: '交通与地租',
  }
  if (mode.value === 'curves') return {
    title: '每一处土地，谁的出价最高？',
    text: '拖动竖线比较商业、住宅、工业与农业的出价，点击 A、B、C 找到功能区分界。实线连接最高出价，虚线保留其他出价。',
    eyebrow: '竞租与分界',
  }
  if (activeLeaders.value.length > 1) return {
    title: '交点，也是用途转换的位置', text: winnerText.value + '。往两侧移动，看看最高出价如何改变。', eyebrow: '城市空间',
  }
  return {
    title: distance.value < 3 ? '从繁忙的市中心出发' : distance.value < 7 ? '走进城市的居住街区' : distance.value < 10 ? '来到工业厂房集中的地带' : '城市外围，田地与农舍相间',
    text: distance.value < 3 ? '中心区交通便利、客流集中，商业愿意支付较高地租。沿金色测线向外移动，比较商业、住宅、工业与农业的付租能力。' : distance.value < 7 ? '住宅兼顾通勤便利与居住成本。在这一距离范围，住宅付租能力高于其他用地，形成主要居住区。' : distance.value < 10 ? '工业占地较大，付租能力随距离下降较慢。在这一距离范围，工业的出价超过其他用地；继续向外，观察农业出价何时占优。' : '农业同样需要支付地租。在本模型的外围，农业付租能力高于其他三类用地。较低的地租适合大面积农田，田地、农舍和乡间道路构成城郊景观。',
    eyebrow: '城市空间',
  }
})
const rangeStyle = computed(() => ({ '--rent-progress': `${progress.value}%` }))
const distanceStyle = computed(() => ({ '--rent-progress': `${distance.value / MAX_DISTANCE * 100}%` }))
const modeNumber = computed(() => isStudentCity.value ? '03' : String(modes.findIndex(item => item.id === mode.value) + 1).padStart(2, '0'))
const shownLabels = computed(() => labelsEnabled.value && mode.value !== 'curves' ? labels.value.filter(item => item.visible && item.kind !== 'distance-marker') : [])
const distanceMarker = computed(() => labels.value.find(item => item.kind === 'distance-marker' && item.visible))

type PanelKey = 'city' | 'curve'
type PanelBounds = { x: number; y: number; width: number; height: number }
type PanelAnchor = { right: number; top: number }
const automaticPanelMoves = new globalThis.Map<PanelKey, { original: PanelAnchor; applied: PanelBounds }>()
const pendingPanelRestores = new globalThis.Map<PanelKey, PanelAnchor>()
const panelHeightLimit = ref<number>()
const phoneLayout = ref(false)
const phoneInset = ref(163)
const stackedCards = ref(false)
function updatePanelLayout() {
  phoneLayout.value = window.innerWidth <= 760 || (window.innerWidth <= 940 && window.innerHeight <= 540)
  stackedCards.value = window.innerWidth < 500
  const short = window.innerHeight <= 540 && window.innerWidth >= 500
  phoneInset.value = short ? (document.getElementById('__vue-devtools-container__') ? 145 : 111) : 163
}
function panelInset(key: PanelKey) {
  if (!phoneLayout.value) return key === 'city' ? 159 : 145
  const folded = key === 'city' ? collapsed.value : chartCollapsed.value
  return phoneInset.value + (stackedCards.value && !folded && experience.value === 'demo' ? 50 : 0)
}
const panelSizeStyle = computed(() => panelHeightLimit.value === undefined ? undefined : { maxHeight: `${panelHeightLimit.value}px`, minHeight: '0px' })
let panelLayoutVersion = 0
let lastOpenedPanel: PanelKey = 'city'
function panel(key: PanelKey) { return key === 'city' ? cityCard.value : curveCard.value }
function panelAnchor(bounds: PanelBounds): PanelAnchor { return { right: window.innerWidth - bounds.x - bounds.width, top: bounds.y } }
function sameBounds(a: PanelBounds, b: PanelBounds) {
  return Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1
}
function panelsOverlap(a: PanelBounds, b: PanelBounds) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}
function collectPanelRestores(resizing = false) {
  for (const [key, move] of automaticPanelMoves) {
    const bounds = panel(key)?.getBounds()
    // CSS sizes change before resize listeners run; position still identifies
    // an automatic move until the card applies its relative viewport position.
    const unchanged = bounds && (resizing
      ? Math.abs(bounds.x - move.applied.x) < 1 && Math.abs(bounds.y - move.applied.y) < 1
      : sameBounds(bounds, move.applied))
    if (unchanged && !pendingPanelRestores.has(key)) pendingPanelRestores.set(key, move.original)
  }
  automaticPanelMoves.clear()
}
async function arrangePanels() {
  const version = ++panelLayoutVersion
  await nextTick()
  await nextTick()
  if (version !== panelLayoutVersion) return
  panelHeightLimit.value = undefined
  await nextTick()
  if (version !== panelLayoutVersion) return
  for (const [key, anchor] of pendingPanelRestores) panel(key)?.moveTo(anchor)
  await nextTick()
  if (version !== panelLayoutVersion) return
  for (const [key, original] of pendingPanelRestores) {
    const applied = panel(key)?.getBounds()
    if (applied) automaticPanelMoves.set(key, { original, applied })
  }
  pendingPanelRestores.clear()
  if (phoneLayout.value) {
    // 两张标题条靠底分列。窄屏为另一张标题留一行，横屏在两侧并排。
    if (!collapsed.value && !chartCollapsed.value) {
      if (lastOpenedPanel === 'city') chartCollapsed.value = true
      else collapsed.value = true
      return
    }
    for (const key of ['curve','city'] as const) {
      const card = panel(key)
      const bounds = card?.getBounds()
      if (!bounds) continue
      const top = window.innerHeight - panelInset(key) - bounds.height
      const onRight = !stackedCards.value && !chartCollapsed.value ? key === 'curve' : key === 'city'
      card?.moveTo(onRight ? {right:12, top} : {left:12, top})
    }
    return
  }
  if (experience.value !== 'demo') return
  const city = cityCard.value?.getBounds(), curve = curveCard.value?.getBounds()
  if (!city || !curve) return
  if (!panelsOverlap(city, curve)) return
  const gap = 12, left = 10, right = window.innerWidth - 10
  const top = Math.max(62, (root.value?.querySelector('.rent-header')?.getBoundingClientRect().bottom ?? 72) + 8)
  const bottom = (key: PanelKey) => window.innerHeight - (key === 'city' ? 159 : 145)
  const move = (key: PanelKey, destination: { left?: number; top?: number }) => {
    const bounds = panel(key)?.getBounds()
    if (!bounds) return
    if (!automaticPanelMoves.has(key)) automaticPanelMoves.set(key, { original: panelAnchor(bounds), applied: bounds })
    panel(key)?.moveTo(destination)
  }
  if (!collapsed.value && !chartCollapsed.value) {
    if (city.width + curve.width + gap > right - left) {
      if (lastOpenedPanel === 'curve') collapsed.value = true
      else chartCollapsed.value = true
      return
    }
    if (city.x - curve.width - gap >= left) move('curve', { left: city.x - curve.width - gap })
    else if (city.x + city.width + gap + curve.width <= right) move('curve', { left: city.x + city.width + gap })
    else {
      move('curve', { left })
      move('city', { left: left + curve.width + gap })
    }
  } else {
    const foldedKey: PanelKey = collapsed.value ? 'city' : 'curve'
    const openKey: PanelKey = foldedKey === 'city' ? 'curve' : 'city'
    const folded = foldedKey === 'city' ? city : curve
    const opened = openKey === 'city' ? city : curve
    const candidates = [
      { left: folded.x, top: opened.y - folded.height - gap },
      { left: opened.x - folded.width - gap, top: folded.y },
      { left: opened.x + opened.width + gap, top: folded.y },
      { left: folded.x, top: opened.y + opened.height + gap },
    ]
    const destination = candidates.find(candidate => candidate.left >= left && candidate.left + folded.width <= right
      && candidate.top >= top && candidate.top + folded.height <= bottom(foldedKey)
      && !panelsOverlap({ ...folded, x: candidate.left, y: candidate.top }, opened))
    if (destination) move(foldedKey, destination)
    else {
      // A full-width chart needs a separate header row. Temporarily cap its
      // height so neither header nor the playback footer becomes unreachable.
      const openTop = top + folded.height + gap
      panelHeightLimit.value = Math.max(80, bottom(openKey) - openTop)
      await nextTick()
      if (version !== panelLayoutVersion) return
      move(foldedKey, { top })
      move(openKey, { top: openTop })
    }
  }
  await nextTick()
  if (version !== panelLayoutVersion) return
  for (const [key, entry] of automaticPanelMoves) {
    const applied = panel(key)?.getBounds()
    if (applied) entry.applied = applied
  }
}
// Capture anchors before child cards expand, and coalesce synchronous toggles.
// Automatic positions restore; subsequent manual drags/resizes are retained.
watch([collapsed, chartCollapsed, experience], (values, previous) => {
  collectPanelRestores()
  for (const [index, key] of [[0, 'city'], [1, 'curve']] as const) {
    if (previous[index] && !values[index]) {
      lastOpenedPanel = key
      const bounds = panel(key)?.getBounds()
      if (bounds && !pendingPanelRestores.has(key)) pendingPanelRestores.set(key, panelAnchor(bounds))
    }
  }
  void arrangePanels()
}, { flush: 'sync' })
function handlePanelViewportResize() {
  updatePanelLayout()
  collectPanelRestores(true)
  void arrangePanels()
}
onMounted(() => {
  updatePanelLayout()
  window.addEventListener('resize', handlePanelViewportResize)
})
onBeforeUnmount(() => {
  ++panelLayoutVersion
  window.removeEventListener('resize', handlePanelViewportResize)
})

function pause() { running.value = false; cancelAnimationFrame(animation); previousTime = 0 }
function selectDistance(value: number) {
  pause()
  agriculturalFocus.value = false
  if (mode.value === 'surface') mode.value = 'city'
  distance.value = Math.round(Math.min(MAX_DISTANCE, Math.max(0, value)) * 100) / 100
  progress.value = distance.value / MAX_DISTANCE * 100
  hasStarted.value = true
}
function readDistance(event: Event) { selectDistance(Number((event.target as HTMLInputElement).value)) }
function setMode(value: Mode) {
  pause()
  agriculturalFocus.value = false
  mode.value = value
  if (value === 'curves') chartCollapsed.value = false
  if (value === 'surface') collapsed.value = false
  hasStarted.value = true
  progress.value = value === 'surface' ? transport.value * 25 : distance.value / MAX_DISTANCE * 100
}
function setTransport(value: TransportLevel) {
  pause()
  mode.value = 'surface'
  transport.value = value
  progress.value = value === 0 ? 0 : value === 1 ? 30 : 65
  hasStarted.value = true
}
function applyProgress(value: number) {
  agriculturalFocus.value = false
  progress.value = Math.min(100, Math.max(0, value))
  if (mode.value === 'surface') transport.value = progress.value < 25 ? 0 : progress.value < 50 ? 1 : 2
  else distance.value = Math.round(progress.value / 100 * MAX_DISTANCE * 100) / 100
}
function scrub(event: Event) {
  pause()
  hasStarted.value = true
  applyProgress(Number((event.target as HTMLInputElement).value))
}
function selectStage(index: number) {
  pause()
  hasStarted.value = true
  const stops = mode.value === 'surface' ? [0, 27, 53, 80] : [0, 3, 7, 10, MAX_DISTANCE].map(value => value / MAX_DISTANCE * 100)
  applyProgress(stops[index] ?? 0)
}
function togglePlay() {
  if (running.value) { pause(); return }
  agriculturalFocus.value = false
  if (!hasStarted.value || progress.value >= 100) applyProgress(0)
  hasStarted.value = true
  previousTime = 0
  running.value = true
  animation = requestAnimationFrame(frame)
}
function reset() {
  pause()
  agriculturalFocus.value = false
  distance.value = 2.2
  transport.value = 0
  progress.value = 0
  hasStarted.value = false
  cameraView.value = 'overview'
  scene?.view('overview')
  demoSurface.value?.view('overview')
  studentSurface.value?.resetView()
}
function changeView(value: 'overview' | 'top' | 'street') {
  agriculturalFocus.value = false
  cameraView.value = value
  scene?.view(value)
}
function focus(value: 'commercial' | 'residential' | 'industrial' | 'agricultural' | 'a' | 'b') {
  pause()
  if (value === 'a' || value === 'b') {
    demoSurface.value?.focus(value)
    return
  }
  selectDistance(zoneDistances[value])
  agriculturalFocus.value = value === 'agricultural'
  cameraView.value = 'detail'
  scene?.focus(value)
}
function labelClick(id: string) {
  if (id.startsWith('student-zone-')) {
    selectStudentZone(Number(id.slice('student-zone-'.length)))
    return
  }
  if (id === 'river') {
    pause()
    agriculturalFocus.value = false
    cameraView.value = 'river'
    scene?.focus('river')
    return
  }
  if (id === 'commercial' || id === 'residential' || id === 'industrial' || id === 'agricultural' || id === 'a' || id === 'b') focus(id)
}
function labelPointerDown(event: PointerEvent, id: string) {
  if (id === 'selected') scene?.beginDistanceDrag(event)
}
function labelKeyDown(event: KeyboardEvent, id: string) {
  if (id !== 'selected') return
  const step = event.shiftKey ? 1 : .1
  if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
    event.preventDefault(); selectDistance(distance.value - step)
  } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
    event.preventDefault(); selectDistance(distance.value + step)
  }
}
function tell(message: string) {
  notice.value = message
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.value = '' }, 3500)
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (root.value?.requestFullscreen) await root.value.requestFullscreen()
    else tell('当前浏览器不支持全屏，可收起操作面板扩大观察区域。')
  } catch { tell('当前浏览器未能进入全屏，可收起面板继续观察。') }
}
function showInfo() { pause(); infoDialog.value?.showModal() }
function generatedCity(plan: CurveCityPlan) {
  studentPlan.value = plan
  mode.value = 'city'
  distance.value = 2.2
  experience.value = 'student-city'
}
function openStudentCity() {
  if (!studentPlan.value) return
  mode.value = 'city'
  experience.value = 'student-city'
}
function selectStudentZone(index: number) {
  const zone = studentPlan.value?.zones[index]
  if (!zone) return
  pause()
  agriculturalFocus.value = false
  distance.value = (zone.from + zone.to) / 2
  progress.value = distance.value / MAX_DISTANCE * 100
  hasStarted.value = true
  cameraView.value = 'detail'
  scene?.focus(`student-zone-${index}`)
}
function zoneName(uses: LandUse[]) { return uses.length ? uses.map(useName).join(' / ') : '暂无优势用途' }
function frame(time: number) {
  if (!running.value) return
  animation = requestAnimationFrame(frame)
  if (!previousTime) { previousTime = time; return }
  const delta = (time - previousTime) / 1000
  if (delta < 0.032) return
  previousTime = time
  applyProgress(progress.value + Math.min(delta, 0.15) * speed.value * 100 / 24)
  if (progress.value >= 100) pause()
}
watch([mode, distance, transport, labelsEnabled], () => {
  scene?.setState({ mode: 'city', distance: distance.value, transport: transport.value, labels: labelsEnabled.value })
})
function initializeScene() {
  if (!sceneHost.value || scene) return
  loading.value = true
  error.value = ''
  try {
    scene = createUrbanScene(sceneHost.value, selectDistance, value => { labels.value = value })
    scene.setState({ mode: 'city', distance: distance.value, transport: transport.value, labels: labelsEnabled.value })
  } catch (cause) {
    error.value = '三维场景未能启动，请确认浏览器已开启硬件加速后刷新页面。'
    console.error('Urban rent scene initialization failed', cause)
  }
  loading.value = false
}
watch([experience, studentPlan], async ([value, plan]) => {
  pause()
  if (value === 'drawing') return
  if (phoneLayout.value && !scene) collapsed.value = false
  if (value === 'demo') {
    if (!phoneLayout.value) collapsed.value = true
    chartCollapsed.value = true
    if (mode.value !== 'surface') progress.value = hasStarted.value ? distance.value / MAX_DISTANCE * 100 : 0
  }
  await nextTick()
  if (experience.value !== value || studentPlan.value !== plan) return
  initializeScene()
  if (!scene) return
  error.value = ''
  try {
    scene.setStudentPlan(value === 'student-city' ? plan : null)
    scene?.setState({ mode: 'city', distance: distance.value, transport: transport.value, labels: labelsEnabled.value })
    scene?.view('overview')
    cameraView.value = 'overview'
  } catch (cause) {
    error.value = '城市生成未能完成，请返回绘图后重试。'
    console.error('Student city generation failed', cause)
  }
})
onBeforeUnmount(() => {
  cancelAnimationFrame(animation)
  if (noticeTimer) clearTimeout(noticeTimer)
  scene?.dispose()
})
</script>

<template>
  <main ref="root" class="rent-page" :class="[`rent-mode-${mode}`, { 'rent-panel-collapsed': collapsed, 'rent-student-mode': experience === 'drawing' }]">
    <div v-show="experience !== 'drawing'" ref="sceneHost" class="rent-scene" aria-label="可旋转和缩放的三维城市地租场景"></div>
    <div v-show="experience !== 'drawing'" class="rent-shade"></div>

    <header class="rent-header">
      <div class="rent-brand">
        <img src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" alt="智地有申" />
        <div><p>城市的空间秩序</p><h1>城市地租递减与土地利用分布</h1><span>距离 · 竞租 · 交通</span></div>
      </div>
      <div class="rent-header-actions">
        <nav class="rent-experience-switch rent-glass" aria-label="课件模式">
          <button :aria-pressed="experience === 'drawing'" @click="experience = 'drawing'">学生绘图</button>
          <button v-if="studentPlan" :aria-pressed="experience === 'student-city'" @click="openStudentCity">我的城市</button>
          <button :aria-pressed="experience === 'demo'" @click="experience = 'demo'">模型演示</button>
        </nav>
        <button v-if="experience !== 'drawing'" class="rent-glass rent-icon" aria-label="重置本模式" title="重置本模式" @click="reset"><RotateCcw :size="19" /></button>
        <button v-if="experience === 'demo'" class="rent-glass rent-icon" aria-label="打开模型说明" title="模型说明" @click="showInfo"><Info :size="19" /></button>
        <button class="rent-glass rent-icon rent-fullscreen" aria-label="切换全屏" title="切换全屏" @click="toggleFullscreen"><Maximize :size="19" /></button>
        <button v-if="experience !== 'drawing'" class="rent-glass rent-panel-toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed"><component :is="collapsed ? PanelRightOpen : PanelRightClose" :size="18" /><span>{{ collapsed ? '展开操作' : '收起操作' }}</span></button>
      </div>
    </header>

    <StudentCurveEditor v-show="experience === 'drawing'" @generated="generatedCity" @restored="studentPlan = $event" />

    <template v-if="experience !== 'drawing'">
    <section v-mobile-story class="rent-story" aria-live="polite">
      <div data-story-grip>
        <div class="rent-eyebrow"><b>{{ modeNumber }}</b><i></i><span>{{ story.eyebrow }}</span></div>
        <h2>{{ story.title }}</h2>
      </div>
      <p>{{ story.text }}</p>
      <small v-if="mode !== 'curves'">理想化城市模型 · 付租能力为相对值</small>
    </section>

    <div class="rent-labels" aria-label="场景标注">
      <div v-if="distanceMarker" class="rent-probe-ripple" aria-hidden="true" :style="{ transform: `translate(${distanceMarker.x}px, ${distanceMarker.y}px)` }"><span></span><span></span><span></span></div>
      <button v-for="label in shownLabels" :key="label.id" class="rent-marker" :class="`rent-marker-${label.id}`" :title="label.id === 'selected' ? '拖动测点或此标签调整距离，也可用方向键微调' : undefined" :style="{ transform: `translate(${label.x}px, ${label.y}px) translate(-50%, -100%)` }" @pointerdown="labelPointerDown($event, label.id)" @keydown="labelKeyDown($event, label.id)" @click="labelClick(label.id)"><i></i>{{ label.text }}</button>
    </div>

    <FloatingFeatureCard mobile-slide v-if="experience === 'demo'" ref="curveCard" v-model:collapsed="chartCollapsed" title="竞租曲线" subtitle="拖动标题移动 · 拖动边角调整大小" variant="track" class="rent-chart-card" :style="chartCollapsed ? undefined : panelSizeStyle" :initial-top="236" :initial-right="28" :bottom-inset="panelInset('curve')" :min-width="320" :min-height="400" aria-label="交互竞租曲线浮动面板">
      <div class="rent-chart-frame"><RentChart :distance="distance" @select="selectDistance" /></div>
    </FloatingFeatureCard>

    <FloatingFeatureCard mobile-slide ref="cityCard" v-model:collapsed="collapsed" title="城市探索" subtitle="改变条件，观察土地用途" variant="control" class="rent-control" :style="collapsed ? undefined : panelSizeStyle" :initial-top="146" :initial-right="28" :bottom-inset="panelInset('city')" :min-width="286" :min-height="310">
      <div class="rent-control-body">
        <section v-if="isStudentCity && studentPlan" class="rent-section rent-student-surface-section">
          <h3>我的地租曲面 <span>由我的曲线计算</span></h3>
          <div class="rent-student-surface-frame">
            <StudentRentSurface v-if="!collapsed" ref="studentSurface" :plan="studentPlan" :distance="distance" @select="selectDistance" />
          </div>
        </section>
        <section v-if="experience === 'demo'" class="rent-section rent-demo-surface-section">
          <h3>地租曲面 <span>比较同距地块的交通条件</span></h3>
          <div class="rent-traffic-options" role="group" aria-label="甲地交通改善程度"><button v-for="option in trafficOptions" :key="option.value" :aria-pressed="transport === option.value" @click="setTransport(option.value)">{{ option.text }}</button></div>
          <div class="rent-demo-surface-frame">
            <DemoRentSurface v-if="!collapsed" ref="demoSurface" :transport="transport" :distance="distance" :labels="labelsEnabled" />
          </div>
          <div class="rent-site-comparison">
            <button aria-label="近看甲地" @click="focus('a')"><span><i class="rent-dot-a"></i>甲地 <small>8 km</small></span><strong>{{ aRent.toFixed(1) }}</strong><ArrowUpRight :size="14" /></button>
            <button aria-label="近看乙地" @click="focus('b')"><span><i class="rent-dot-b"></i>乙地 <small>8 km</small></span><strong>{{ bRent.toFixed(1) }}</strong><ArrowUpRight :size="14" /></button>
          </div>
        </section>

        <section v-if="experience === 'demo' && mode !== 'city'" class="rent-section">
          <button class="rent-return-city" @click="setMode('city')"><Building2 :size="17" />返回城市沙盘</button>
        </section>

        <section v-if="isStudentCity && studentPlan" class="rent-section rent-student-zones">
          <h3>我的用地分布 <span>由当前曲线计算</span></h3>
          <button v-for="(zone, index) in studentPlan.zones" :key="index" @click="selectStudentZone(index)"><span><i :style="{ background: BID_TYPES.find(type => type.id === zone.uses[0])?.color ?? '#9da99b' }"></i>{{ zoneName(zone.uses) }}</span><small>{{ formatZoneRange(zone.from, zone.to) }}</small></button>
          <p v-if="studentPlan.zones.some(zone => zone.uses.length > 1)" class="rent-hint">并列出价的区域按不同扇区展示各类用地。</p>
        </section>

        <section v-if="mode !== 'surface'" class="rent-section">
          <h3><label for="rent-distance">距市中心距离</label><strong class="rent-distance-value">{{ distance.toFixed(1) }} <small>km</small></strong></h3>
          <input id="rent-distance" type="range" min="0" :max="MAX_DISTANCE" step="0.1" :value="distance" :style="distanceStyle" @input="readDistance" />
          <div class="rent-range-ends"><span>市中心</span><span>{{ isStudentCity ? '地形边缘' : '城郊农业区' }} · {{ MAX_DISTANCE }} km</span></div>
          <div v-if="experience === 'demo'" class="rent-boundary-buttons"><button @click="selectDistance(3)">A · 3 km</button><button @click="selectDistance(7)">B · 7 km</button><button @click="selectDistance(10)">C · 10 km</button></div>
        </section>

        <section class="rent-section">
          <h3>{{ mode === 'surface' ? '甲地的竞租出价' : '同一地块的竞租出价' }}<span>模拟相对值</span></h3>
          <div class="rent-bid-list">
            <div v-for="item in BID_TYPES" :key="item.id" class="rent-bid-row" :class="{ 'rent-bid-leading': activeLeaders.includes(item.id) }" :style="{ '--bid-color': item.color }"><span><i></i>{{ item.name }}</span><div class="rent-bid-track"><i :style="{ width: `${Math.min(100, activeBids[item.id] / maximumRent * 100)}%` }"></i></div><strong>{{ activeBids[item.id].toFixed(1) }}</strong></div>
          </div>
          <p class="rent-result" aria-live="polite"><strong>{{ winnerText }}</strong><br /><span>比较潜在出价，最高者决定模型中的用地。</span></p>
        </section>

        <section v-if="experience === 'demo' && mode === 'city'" class="rent-section rent-neighborhoods">
          <h3>走近街区<span>点击切换近景</span></h3>
          <button v-for="item in BID_TYPES" :key="item.id" :class="{ 'rent-agriculture-button': item.id === 'agricultural' }" :aria-pressed="item.id === 'agricultural' && agriculturalFocus" @click="focus(item.id)"><span :style="{ color: item.color }">●</span>{{ item.name }}区<small>{{ zoneRanges[item.id] }}</small><ArrowUpRight :size="14" /></button>
        </section>
        <div v-if="mode === 'surface'" class="rent-surface-key"><span>最高付租能力</span><i></i><div><small>低</small><small>高</small></div><p>曲面越高，最高出价越大。甲地的局部抬升表示交通改善带来的影响。</p></div>
        <p class="rent-hint">{{ mode === 'city' ? '拖动黄色测点选距 · 拖动空白处旋转 · 滚轮缩放' : mode === 'curves' ? '拖动浮窗中的竖线 · 点击 A、B、C 比较分界' : '在面板内拖动曲面旋转 · 滚轮缩放 · 点击甲乙近看' }}</p>
      </div>
    </FloatingFeatureCard>

    <nav class="rent-views rent-glass" aria-label="场景视角">
      <button :aria-pressed="cameraView === 'overview'" @click="changeView('overview')"><Compass :size="16" />全景</button>
      <button :aria-pressed="cameraView === 'top'" @click="changeView('top')"><Map :size="16" />俯视</button>
      <button :aria-pressed="cameraView === 'street'" @click="changeView('street')"><LocateFixed :size="16" />街区近景</button>
      <button :aria-pressed="cameraView === 'river'" @click="labelClick('river')"><Waves :size="16" />河流近景</button>
      <button :aria-pressed="labelsEnabled" @click="labelsEnabled = !labelsEnabled"><component :is="labelsEnabled ? Eye : EyeOff" :size="16" />标注</button>
    </nav>
    <div v-if="mode === 'city'" class="rent-selection rent-glass"><span>{{ distance.toFixed(1) }} <small>km</small></span><i></i><span>最高出价 <b>{{ currentRent.toFixed(1) }}</b></span></div>

    <footer v-if="experience === 'demo'" class="rent-footer rent-glass">
      <button class="rent-play" @click="togglePlay"><component :is="running ? Pause : Play" :size="19" /><span>{{ running ? '暂停' : progress >= 100 ? '重新演示' : hasStarted ? '继续' : '开始演示' }}</span></button>
      <div class="rent-progress">
        <div class="rent-progress-heading"><label for="rent-progress">演示进度 <strong>{{ Math.round(progress) }}<small>%</small></strong></label><span>{{ currentStages[stage] }}<small>{{ String(stage + 1).padStart(2, '0') }} / {{ String(currentStages.length).padStart(2, '0') }}</small></span></div>
        <input id="rent-progress" type="range" min="0" max="100" step="0.1" :value="progress" :style="rangeStyle" @input="scrub" />
        <div class="rent-stages" :style="{ '--rent-stage-width': `${100 / currentStages.length - 1}%` }"><button v-for="(name, index) in currentStages" :key="name" :aria-current="stage === index ? 'step' : undefined" @click="selectStage(index)"><small>0{{ index + 1 }}</small>{{ name }}</button></div>
      </div>
      <button class="rent-speed" :aria-label="`当前 ${speed} 倍速，点击切换`" @click="speed = speed === 4 ? 1 : speed * 2">{{ speed }}×</button>
    </footer>
    <footer v-else class="rent-footer rent-glass rent-student-city-footer">
      <div><strong>当前展示：我的曲线生成的城市</strong><p>返回修改曲线，再观察城市怎样变化。</p></div>
      <button class="rent-play" @click="experience = 'drawing'">返回修改曲线 <ArrowUpRight :size="17" /></button>
    </footer>

    <div v-if="notice" class="rent-notice rent-glass" role="status">{{ notice }}</div>
    <div v-if="loading || error" class="rent-loading" role="status"><Building2 :size="36" /><p>{{ error || '正在搭建三维城市…' }}</p><button v-if="error" @click="showInfo">查看课件说明</button></div>
    </template>

    <dialog ref="infoDialog" class="rent-dialog" aria-labelledby="rent-dialog-title" @click="($event.target === infoDialog) && infoDialog?.close()">
      <div class="rent-dialog-inner"><header><div><small>模型与操作说明</small><h2 id="rent-dialog-title">从距离到土地用途</h2></div><button aria-label="关闭模型说明" @click="infoDialog?.close()"><X :size="23" /></button></header>
        <h3>三个观察角度</h3><p>在城市沙盘中旋转、缩放、点选街区和农田，观察商业、住宅、工业与农业用地；在竞租曲线中比较四类用地的付租能力；在地租曲面中控制甲地交通条件，与同样距中心 8 千米的乙地对照。</p>
        <h3>曲线如何得到</h3><p>距离为 d（千米）时，商业为 max(0, 104 − 18d)，住宅为 max(0, 71 − 7d)，工业为 max(0, 50 − 4d)，农业为 max(0, 15 − 0.5d)。最高出价对应模型中的优势用途。A（3 千米）、B（7 千米）、C（10 千米）分别是商业与住宅、住宅与工业、工业与农业的分界。最外侧 {{ MAX_DISTANCE }} 千米处，农业付租能力仍为 {{ bids(MAX_DISTANCE).agricultural }}，并非没有地租。</p>
        <h3>模型的适用范围</h3><p>这里假定单一市中心、初始交通条件相同，用简化数值说明竞租关系。距离、地租和交通改善幅度均为教学设定，不是某座真实城市的测量或预测；现实城市的用途分布还受规划、历史、环境等条件影响，未必呈完整同心圆。</p>
        <h3>交通对照</h3><p>甲乙距离相同，只改变甲地通达性。甲地交通改善后，各类用地的出价响应不同，曲面显示四类出价中的最高值。曲面高度经过放大，以便观察；数值是相对值。</p>
        <p class="rent-dialog-tip">演示期间可以随时拖动进度。手动选点或改变交通条件会暂停演示，方便比较。</p>
      </div>
    </dialog>
  </main>
</template>
