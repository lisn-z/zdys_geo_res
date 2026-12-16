<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BID_TYPES, MAX_DISTANCE, type LandUse } from './model'
import { useStudentCurveEditor, EDITOR_MAX_RENT, findCurveEndpointSnap, curveEndpointGuides, type CurveEndpointSnap } from './curves/editor'
import { CURVE_SAMPLES } from './curves/lesson'
import { CURVE_SCENARIOS, type CurveScenarioId } from './curves/scenarios'
import { curvePlotPoints, type CurveCityPlan } from './curves/model'
import type { CurvePoint } from './curves/document'
import { formatBidGap, formatPreferredRange } from './curves/presentation'

const emit = defineEmits<{ generated: [plan: CurveCityPlan]; restored: [plan: CurveCityPlan] }>()

const {
  points, selectedUse, selectedIndex, selectedPoint, completedCount, canSubmit,
  saving, loading, message, status, dirty, hintPlan, preferredRanges, selectedComparison,
  selectUse, addPoint, movePoint, selectPoint, updateSelectedPoint,
  removeSelectedPoint, clearCurrentCurve, loadScenario, submit, restore,
} = useStudentCurveEditor()
const plotHost = ref<HTMLElement>()
const svg = ref<SVGSVGElement>()
const plotSize = ref({ width: 900, height: 480 })
const activePointer = ref<number | null>(null)
const pointerPosition = ref<CurvePoint | null>(null)
const snapTarget = ref<CurveEndpointSnap | null>(null)
const inputDistance = ref(0)
const inputRent = ref(0)
const showPreferred = ref(true)
let observer: ResizeObserver | undefined
let dragOrigin: { x: number; y: number } | null = null
let dragged = false
const selectedType = computed(() => BID_TYPES.find(type => type.id === selectedUse.value)!)
const pointTypes = computed(() => [...BID_TYPES.filter(type => type.id !== selectedUse.value), selectedType.value])
const bounds = computed(() => ({ left: 58, right: plotSize.value.width - 26, top: 42, bottom: plotSize.value.height - 65 }))
const xTicks = [0, 2, 4, 6, 8, 10, 12, 14]
const yTicks = [0, 20, 40, 60, 80, 100, 120]
const totalPoints = computed(() => BID_TYPES.reduce((total, type) => total + points.value[type.id].length, 0))
const endpointGuides = computed(() => curveEndpointGuides(points.value, selectedUse.value, selectedIndex.value))
const hintLeaders = computed(() => selectedComparison.value?.leaders.map(use => BID_TYPES.find(type => type.id === use)!.name).join('、') ?? '')
const footerMessage = computed(() => message.value || (completedCount.value < 4
  ? '每类至少描出两个点，完成四条曲线后提交。'
  : dirty.value ? '四类曲线已画好，点击完成绘图。' : '可以继续拖点调整你的曲线。'))

watch(selectedPoint, point => {
  if (point) { inputDistance.value = point.distance; inputRent.value = point.rent }
}, { deep: true })

function x(distance: number) { return bounds.value.left + distance / MAX_DISTANCE * (bounds.value.right - bounds.value.left) }
function y(rent: number) { return bounds.value.bottom - rent / EDITOR_MAX_RENT * (bounds.value.bottom - bounds.value.top) }
function path(source: CurvePoint[]) {
  return source.map((point, i) => `${i ? 'L' : 'M'} ${x(point.distance)} ${y(point.rent)}`).join(' ')
}
function coordinates(event: PointerEvent): CurvePoint | null {
  const transform = svg.value?.getScreenCTM()
  if (!transform) return null
  const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse())
  return {
    distance: (position.x - bounds.value.left) / (bounds.value.right - bounds.value.left) * MAX_DISTANCE,
    rent: (bounds.value.bottom - position.y) / (bounds.value.bottom - bounds.value.top) * EDITOR_MAX_RENT,
  }
}
function capture(event: PointerEvent) {
  activePointer.value = event.pointerId
  dragOrigin = { x: event.clientX, y: event.clientY }
  dragged = false
  svg.value?.setPointerCapture(event.pointerId)
}
function focusSelectedPoint() {
  void nextTick(() => {
    const point = svg.value?.querySelector<SVGCircleElement>(`[data-curve-use="${selectedUse.value}"][data-point-index="${selectedIndex.value}"]`)
    const target = point ?? svg.value
    target?.focus({ preventScroll: true })
  })
}
function focusPoint(use: LandUse, index: number) {
  if (activePointer.value !== null && (use !== selectedUse.value || index !== selectedIndex.value)) stopPointer()
  selectUse(use)
  selectPoint(index)
}
function selectDrawingUse(use: LandUse) { stopPointer(); selectUse(use) }
function startPoint(event: PointerEvent, use: LandUse, index: number) {
  if (event.button !== 0 || activePointer.value !== null || saving.value) return
  selectUse(use)
  selectPoint(index)
  // pointerdown.prevent suppresses the browser's normal focus transfer.
  const target = event.currentTarget as SVGCircleElement
  target.focus({ preventScroll: true })
  focusSelectedPoint()
  capture(event)
}
function startBlank(event: PointerEvent) {
  if (event.button !== 0 || activePointer.value !== null || saving.value) return
  const point = coordinates(event)
  if (!point || point.distance < 0 || point.distance > MAX_DISTANCE || point.rent < 0 || point.rent > EDITOR_MAX_RENT) return
  if (addPoint(point.distance, point.rent)) { capture(event); focusSelectedPoint() }
}
function movePointer(event: PointerEvent) {
  const point = coordinates(event)
  if (!point) return
  pointerPosition.value = point.distance >= 0 && point.distance <= MAX_DISTANCE && point.rent >= 0 && point.rent <= EDITOR_MAX_RENT ? point : null
  if (activePointer.value === event.pointerId && selectedIndex.value !== null) {
    // Selecting a circle is not a drag, including a click near its edge.
    if (!dragged && dragOrigin && Math.hypot(event.clientX - dragOrigin.x, event.clientY - dragOrigin.y) < 3) return
    dragged = true
    const transform = svg.value?.getScreenCTM()
    snapTarget.value = transform ? findCurveEndpointSnap(points.value, selectedUse.value, selectedIndex.value, point, (a, b) => {
      const dx = x(a.distance) - x(b.distance)
      const dy = y(a.rent) - y(b.rent)
      return Math.hypot(transform.a * dx + transform.c * dy, transform.b * dx + transform.d * dy)
    }) : null
    const target = snapTarget.value?.point ?? point
    movePoint(selectedIndex.value, target.distance, target.rent)
  }
}
function endPointer(event: PointerEvent) {
  if (activePointer.value !== event.pointerId) return
  if (event.type === 'pointerup') movePointer(event)
  cancelPointer()
  if (svg.value?.hasPointerCapture(event.pointerId)) svg.value.releasePointerCapture(event.pointerId)
}
function cancelPointer() { activePointer.value = null; snapTarget.value = null; dragOrigin = null; dragged = false }
function stopPointer() {
  const pointer = activePointer.value
  cancelPointer()
  if (pointer !== null && svg.value?.hasPointerCapture(pointer)) svg.value.releasePointerCapture(pointer)
}
function deletePoint() {
  if (saving.value) return
  stopPointer()
  if (removeSelectedPoint()) focusSelectedPoint()
}
function plotKey(event: KeyboardEvent) {
  // Local SVG handler: number inputs and every other page keep their own Delete behaviour.
  if (event.defaultPrevented || event.repeat || saving.value || !selectedPoint.value
    || !['Delete', 'Del', 'Backspace'].includes(event.key)
    || !(event.target instanceof SVGElement)) return
  event.preventDefault()
  event.stopPropagation()
  deletePoint()
}
function pointKey(event: KeyboardEvent, use: LandUse, index: number) {
  const point = points.value[use][index]
  if (!point || saving.value) return
  const step = event.shiftKey ? 1 : 0.1
  const changes: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
  const change = changes[event.key]
  if (['Delete', 'Del', 'Backspace'].includes(event.key)) { focusPoint(use, index); return }
  if (!change && !['Enter', ' '].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  selectUse(use)
  selectPoint(index)
  if (change) movePoint(index, point.distance + change[0], point.rent + change[1])
}
function applyCoordinates() {
  if (selectedPoint.value) updateSelectedPoint({ distance: inputDistance.value, rent: inputRent.value })
  else addPoint(inputDistance.value, inputRent.value)
}
function newPoint() { selectPoint(null) }
function applyScenario(id: CurveScenarioId) {
  stopPointer()
  loadScenario(id)
}
async function finishDrawing() {
  const plan = await submit()
  if (plan) emit('generated', plan)
}

onMounted(() => {
  void restore().then(plan => { if (plan) emit('restored', plan) })
  if (plotHost.value) {
    observer = new ResizeObserver(entries => {
      const box = entries[0]?.contentRect
      if (box && box.width > 0 && box.height > 0) plotSize.value = { width: box.width, height: box.height }
    })
    observer.observe(plotHost.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <section class="student-curves" aria-label="学生绘图" :aria-busy="saving || loading">
    <div class="curve-board rent-glass">
      <div class="curve-board-heading">
        <div><p class="curve-eyebrow">从数据开始 · 自己建立模型</p><h2>画出你的竞租曲线</h2></div>
        <span class="curve-completion"><b>{{ completedCount }}</b> / 4 类</span>
      </div>
      <p class="curve-instruction">点击描点、拖动调整；端点靠近会吸附，选中后按 Delete 删除。也可输入坐标。</p>
      <div ref="plotHost" class="curve-plot">
        <svg ref="svg" class="curve-drawing-svg" :viewBox="`0 0 ${plotSize.width} ${plotSize.height}`" role="group" tabindex="0" aria-label="学生竞租曲线坐标系" @pointerdown.prevent="startBlank" @pointermove="movePointer" @pointerup="endPointer" @pointercancel="endPointer" @lostpointercapture="cancelPointer" @pointerleave="pointerPosition = null" @keydown="plotKey">
          <title>在坐标系中描绘商业、住宅、工业、农业的竞租曲线</title>
          <desc>横轴为距市中心距离，纵轴为可支付地租。点击描点，拖动圆点修改。仅在已描点覆盖的距离内参与竞租。选中圆点后也可用方向键调整，按 Delete 删除。</desc>
          <defs><clipPath id="student-curve-plot-clip"><rect :x="bounds.left" :y="bounds.top" :width="bounds.right - bounds.left" :height="bounds.bottom - bounds.top" /></clipPath></defs>
          <text :x="bounds.left" y="22" class="curve-axis-title">可支付地租（相对值）</text>
          <g v-for="tick in yTicks" :key="`y-${tick}`">
            <line :x1="bounds.left" :x2="bounds.right" :y1="y(tick)" :y2="y(tick)" class="curve-grid" />
            <text :x="bounds.left - 12" :y="y(tick) + 5" text-anchor="end" class="curve-tick">{{ tick }}</text>
          </g>
          <g v-for="tick in xTicks" :key="`x-${tick}`">
            <line :x1="x(tick)" :x2="x(tick)" :y1="bounds.top" :y2="bounds.bottom" class="curve-grid" />
            <text :x="x(tick)" :y="bounds.bottom + 24" text-anchor="middle" class="curve-tick">{{ tick }}</text>
          </g>
          <path :d="`M ${bounds.left} ${bounds.top} V ${bounds.bottom} H ${bounds.right}`" class="curve-axis" />
          <text :x="bounds.right" :y="plotSize.height - 12" text-anchor="end" class="curve-axis-title">距市中心距离（km）</text>
          <g clip-path="url(#student-curve-plot-clip)">
            <g v-if="hintPlan && showPreferred" class="curve-preferred-overlay" aria-hidden="true">
              <template v-for="(range, index) in preferredRanges" :key="index">
                <rect v-if="range.to > range.from" :x="x(range.from)" :y="bounds.top" :width="x(range.to) - x(range.from)" :height="bounds.bottom - bounds.top" :fill="selectedType.color" fill-opacity=".08" />
                <line :x1="x(range.from)" :x2="x(range.from)" :y1="bounds.top" :y2="bounds.bottom" :stroke="selectedType.color" />
                <line v-if="range.to > range.from" :x1="x(range.to)" :x2="x(range.to)" :y1="bounds.top" :y2="bounds.bottom" :stroke="selectedType.color" />
              </template>
            </g>
            <g v-for="guide in endpointGuides" :key="`guide-${guide.distance}`" class="curve-projection">
              <line :x1="x(guide.distance)" :x2="x(guide.distance)" :y1="y(guide.rent)" :y2="bounds.bottom" class="curve-endpoint-guide" />
              <line v-if="guide.selectedRent !== null" :x1="x(guide.distance)" :x2="x(guide.distance)" :y1="y(guide.selectedRent)" :y2="bounds.bottom" :style="{ stroke: selectedType.color }" class="curve-endpoint-guide is-selected" />
            </g>
            <g v-for="type in BID_TYPES" :key="type.id" :opacity="selectedUse === type.id ? 1 : 0.62">
              <path v-if="points[type.id].length >= 2" :d="path(curvePlotPoints(points[type.id]))" :stroke="type.color" class="curve-stroke" />
            </g>
          </g>
          <g v-for="type in pointTypes" :key="`points-${type.id}`">
            <g v-for="(point, index) in points[type.id]" :key="index" :transform="`translate(${x(point.distance)}, ${y(point.rent)})`">
              <circle v-if="selectedUse === type.id && selectedIndex === index" r="12" class="curve-selected-ring" :stroke="type.color" />
              <circle r="8" :fill="type.color" class="curve-point" role="button" :tabindex="selectedUse === type.id ? 0 : -1" :data-curve-use="type.id" :data-point-index="index" :aria-label="`${type.name}第${index + 1}个点，距离${point.distance}千米，地租${point.rent}`" @pointerdown.stop.prevent="startPoint($event, type.id, index)" @focus="focusPoint(type.id, index)" @keydown="pointKey($event, type.id, index)" />
            </g>
          </g>
          <circle v-if="snapTarget" :cx="x(snapTarget.point.distance)" :cy="y(snapTarget.point.rent)" r="17" class="curve-snap-target" />
          <g v-if="totalPoints === 0" class="curve-empty">
            <text :x="(bounds.left + bounds.right) / 2" :y="(bounds.top + bounds.bottom) / 2 - 10" text-anchor="middle">从一个数据点开始</text>
            <text :x="(bounds.left + bounds.right) / 2" :y="(bounds.top + bounds.bottom) / 2 + 20" text-anchor="middle" class="curve-empty-detail">根据右侧数据，在图中描点</text>
          </g>
        </svg>
      </div>
      <div class="curve-board-caption">
        <span>仅在已描点覆盖的距离内参与竞租</span>
        <div class="curve-selection-toolbar" aria-label="选中点工具">
          <template v-if="selectedPoint">
            <span class="curve-selected-readout"><b :style="{ color: selectedType.color }">{{ selectedType.name }}</b> · {{ selectedPoint.distance.toFixed(1) }} km · 地租 {{ selectedPoint.rent.toFixed(1) }}</span>
            <button class="curve-delete-point" type="button" :disabled="saving" @click="deletePoint">删除选中点</button>
          </template>
          <template v-else>
            <span>选中圆点可拖动或删除</span>
            <span v-if="pointerPosition" class="curve-cursor-readout">{{ pointerPosition.distance.toFixed(1) }} km · {{ pointerPosition.rent.toFixed(1) }}</span>
          </template>
        </div>
      </div>
    </div>

    <aside class="curve-tools rent-glass" aria-label="绘图工具与教学数据">
      <div class="curve-tool-section">
        <h3>选择用地 <span>每类至少 2 个点</span></h3>
        <div class="curve-type-tabs" role="group" aria-label="用地类型">
          <button v-for="type in BID_TYPES" :key="type.id" :aria-pressed="selectedUse === type.id" :style="{ '--curve-color': type.color }" @click="selectDrawingUse(type.id)"><i></i><strong>{{ type.name }}</strong><small>{{ points[type.id].length >= 2 ? '已连线' : `${points[type.id].length} 个点` }}</small></button>
        </div>
      </div>
      <div class="curve-tool-section">
        <h3>最优位置提示 <span>随当前曲线更新</span></h3>
        <div class="curve-optimal-hint" role="status" aria-live="polite">
          <p v-if="!hintPlan">四类用地各画出至少两个点后，自动比较占优位置。</p>
          <template v-else>
            <p v-if="preferredRanges.length"><b :style="{ color: selectedType.color }">{{ selectedType.name }}</b>在以下距离出价最高或并列最高：</p>
            <p v-else>按当前曲线，<b :style="{ color: selectedType.color }">{{ selectedType.name }}</b>暂无占优区间。可继续调整点位，观察与其他曲线的交点变化。</p>
            <div v-if="preferredRanges.length" class="curve-preferred-ranges"><span v-for="(range, index) in preferredRanges" :key="index">{{ formatPreferredRange(range) }}</span></div>
            <p v-if="selectedComparison && selectedPoint" class="curve-point-comparison">
              当前点 {{ selectedPoint.distance.toFixed(1) }} km：
              <template v-if="selectedComparison.status === 'matched'">{{ selectedType.name }}出价最高。</template>
              <template v-else-if="selectedComparison.status === 'tied'">{{ hintLeaders }}并列最高。</template>
              <template v-else-if="selectedComparison.status === 'no-bid'">各类用地都没有正出价。</template>
              <template v-else>{{ hintLeaders }}出价更高，相差 {{ formatBidGap(selectedComparison.gap) }}。</template>
            </p>
            <button v-if="preferredRanges.length" class="curve-hint-toggle" type="button" :aria-pressed="showPreferred" @click="showPreferred = !showPreferred">{{ showPreferred ? '隐藏图中优势区间' : '显示图中优势区间' }}</button>
            <small>依据你当前配置的曲线比较，不替你修改曲线。</small>
          </template>
        </div>
      </div>
      <div class="curve-tool-section">
        <h3>一键情境 <span>载入后可继续修改</span></h3>
        <div class="curve-scenario-buttons">
          <button v-for="scenario in CURVE_SCENARIOS" :key="scenario.id" :title="scenario.description" :disabled="saving" @click="applyScenario(scenario.id)">{{ scenario.title }}</button>
        </div>
      </div>
      <div class="curve-tool-section">
        <h3><span class="curve-use-name" :style="{ color: selectedType.color }">{{ selectedType.name }}</span>绘图数据 <small>教学模拟值</small></h3>
        <table class="curve-data-table"><thead><tr><th scope="col">距市中心 / km</th><th scope="col">可支付地租</th></tr></thead><tbody><tr v-for="point in CURVE_SAMPLES[selectedUse]" :key="point.distance"><td>{{ point.distance }}</td><td>{{ point.rent }}</td></tr></tbody></table>
        <p class="curve-data-note">先描两个点判断趋势，再用第三个点检查。各类数值使用同一尺度。</p>
      </div>
      <div class="curve-tool-section">
        <h3>{{ selectedPoint ? '调整选中点' : '按坐标描点' }}<button v-if="selectedPoint" class="curve-text-button" type="button" @click="newPoint">新描点</button></h3>
        <form class="curve-point-form" @submit.prevent="applyCoordinates">
          <label>距离 / km<input v-model.number="inputDistance" aria-label="描点距离" type="number" min="0" :max="MAX_DISTANCE" step="0.1" required /></label>
          <label>可支付地租<input v-model.number="inputRent" aria-label="描点地租" type="number" min="0" :max="EDITOR_MAX_RENT" step="0.1" required /></label>
          <button class="curve-coordinate-button" type="submit" :disabled="saving">{{ selectedPoint ? '更新坐标' : '描点' }}</button>
        </form>
        <div class="curve-edit-actions"><button :disabled="selectedIndex === null || saving" @click="deletePoint">删除选中点</button><button :disabled="points[selectedUse].length === 0 || saving" @click="clearCurrentCurve">清空{{ selectedType.name }}曲线</button></div>
      </div>
      <p class="curve-model-note">单一市中心、其他条件相同。数据用于探究竞租关系，不代表真实城市测量值。</p>
    </aside>

    <footer class="curve-submit-bar rent-glass">
      <div class="curve-finish-progress" aria-label="绘图完成情况"><span v-for="type in BID_TYPES" :key="type.id" :class="{ complete: points[type.id].length >= 2 }" :style="{ '--curve-color': type.color }"><i>{{ points[type.id].length >= 2 ? '✓' : '·' }}</i>{{ type.name }}</span></div>
      <p class="curve-feedback" :class="{ 'is-error': status === 'error' }" role="status">{{ footerMessage }}</p>
      <button class="curve-primary" :disabled="!canSubmit" @click="finishDrawing">{{ saving ? '正在生成…' : '完成并生成城市' }}<span aria-hidden="true">↗</span></button>
    </footer>
  </section>
</template>

<style scoped>
.student-curves{position:absolute;inset:164px 28px 22px;z-index:5;display:grid;grid-template-columns:minmax(0,1fr) 306px;grid-template-rows:minmax(0,1fr) auto;gap:16px;color:#f1ecdd;min-height:0}
.curve-board,.curve-tools,.curve-submit-bar{border-radius:12px}
.curve-board{display:flex;flex-direction:column;min-width:0;min-height:0;padding:23px 25px 14px;background:#203438f5}
.curve-board-heading{display:flex;align-items:center;justify-content:space-between;gap:15px}
.student-curves .curve-eyebrow{font-size:11px;letter-spacing:2px;color:#b0c2b8;margin-bottom:6px}
.student-curves h2{font:500 25px/1.4 "STZhongsong","SimSun",serif;letter-spacing:1px}
.curve-completion{font-size:12px;color:#b8c6be;white-space:nowrap}.curve-completion b{font:29px Georgia,serif;color:#edcf9b}
.student-curves .curve-instruction{font-size:13px;color:#c2cfc6;margin-top:10px;line-height:1.8}
.curve-plot{flex:1;min-height:240px;position:relative;margin-top:14px}
.student-curves .curve-drawing-svg{position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none;cursor:crosshair;overflow:visible}
.curve-grid{stroke:#bacdb5;stroke-opacity:.12;stroke-dasharray:3 5;pointer-events:none}.curve-axis{fill:none;stroke:#c6d1c2;stroke-width:1.3;pointer-events:none}
.curve-axis-title{fill:#d1dacd;font-size:13px}.curve-tick{fill:#a9bdb3;font-size:12px;font-variant-numeric:tabular-nums}.curve-axis-title,.curve-tick{pointer-events:none}
.curve-stroke{stroke-width:3;fill:none;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.curve-preferred-overlay{pointer-events:none}.curve-preferred-overlay line{stroke-width:1.4;stroke-dasharray:5 5;opacity:.65}
.curve-optimal-hint{font-size:12px;line-height:1.8;color:#d3ddcf}.curve-optimal-hint p{margin:0 0 8px}.curve-optimal-hint b{font-weight:500}.curve-preferred-ranges{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:9px}.curve-preferred-ranges span{padding:3px 7px;background:#d9c99c12;border:1px solid #d9c99c33;border-radius:4px;color:#e9d0a3;font-variant-numeric:tabular-nums}.curve-point-comparison{border-left:2px solid #e4c189;padding:5px 9px;background:#15292c66}.student-curves .curve-hint-toggle{font-size:11px;color:#efd29d;border:1px solid #dcc29655;border-radius:4px;padding:6px 9px;margin-bottom:8px}.curve-optimal-hint small{display:block;color:#a5b9ab;font-size:10px}
.curve-projection{pointer-events:none}.curve-endpoint-guide{stroke:#e0d4b5;stroke-width:1.2;stroke-dasharray:5 4;opacity:.78;pointer-events:none}.curve-endpoint-guide.is-selected{stroke-width:1.8;opacity:1}.curve-snap-target{fill:none;stroke:#ffe3a7;stroke-width:2;stroke-dasharray:3 3;pointer-events:none}
.curve-point{stroke:#f7f1df;stroke-width:2;cursor:grab;touch-action:none}.curve-point:active{cursor:grabbing}.curve-point:focus-visible{outline:none;stroke:#fff;stroke-width:4}
.curve-selected-ring{fill:none;stroke-width:1.5;opacity:.8;pointer-events:none}.curve-empty{fill:#8ea89c;font-size:19px;pointer-events:none}.curve-empty-detail{font-size:12px;fill:#7c968c}
.curve-board-caption{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px 12px;min-height:32px;font-size:11px;color:#a9bcb2;margin-top:7px}.curve-cursor-readout{color:#edcf9b;font-variant-numeric:tabular-nums}
.curve-selection-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;min-height:32px}.curve-selected-readout{color:#d3ddcf;font-variant-numeric:tabular-nums;white-space:nowrap}.curve-selected-readout b{font-weight:500}.student-curves .curve-delete-point{padding:7px 11px;border:1px solid #e89e7b;border-radius:5px;background:#704b3a;color:#ffe2ce;font-size:12px;line-height:1.3;white-space:nowrap}.student-curves .curve-delete-point:hover:not(:disabled){background:#916045}
.curve-tools{min-height:0;overflow:auto;padding:5px 20px 18px;scrollbar-width:thin;scrollbar-color:#637e72 transparent}
.curve-tool-section{padding:19px 0;border-bottom:1px solid #d7c9a824}.student-curves h3{display:flex;align-items:center;gap:5px;font-size:14px;font-weight:500;margin-bottom:13px}.student-curves h3>span:not(.curve-use-name),.student-curves h3>small{margin-left:auto;color:#b0bdb2;font-size:10px;font-weight:400}
.curve-type-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px}.student-curves .curve-type-tabs button{justify-content:flex-start;flex-wrap:wrap;gap:7px;padding:10px 11px;border:1px solid #d7c9a82e;border-radius:7px;background:#d5dbc606;color:#e4e8dc;min-height:58px}.student-curves .curve-type-tabs button[aria-pressed=true]{border-color:var(--curve-color);background:#c3d5c311;color:var(--curve-color)}
.curve-type-tabs i{width:7px;height:7px;background:var(--curve-color);border-radius:50%}.curve-type-tabs strong{font-size:13px;font-weight:500}.curve-type-tabs small{font-size:10px;display:block;width:100%;padding-left:14px;line-height:1;color:#bac6b9}
.curve-scenario-buttons{display:grid;grid-template-columns:1fr 1fr;gap:7px}.student-curves .curve-scenario-buttons button{padding:9px 6px;border:1px solid #cbb68b50;border-radius:5px;background:#dbc79b0b;color:#e2d0ae;font-size:11px;min-height:34px}.curve-scenario-buttons button:first-child{grid-column:1/-1}.student-curves .curve-scenario-buttons button:hover:not(:disabled){border-color:#e6c38c;background:#dbc79b20}
.curve-data-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;text-align:left}.curve-data-table th{font-size:11px;font-weight:400;color:#b3c0b6;padding:8px 3px;border-bottom:1px solid #e0d5b82e}.curve-data-table td{padding:9px 3px;font-size:16px;color:#eddbb8;border-bottom:1px solid #e0d5b812}.curve-data-table th:last-child,.curve-data-table td:last-child{text-align:right}
.student-curves .curve-data-note{font-size:11px;line-height:1.8;color:#aebdb3;margin-top:11px}.curve-point-form{display:grid;grid-template-columns:1fr 1fr;gap:9px}.curve-point-form label{font-size:11px;color:#bac9bf}.curve-point-form input{display:block;width:100%;min-width:0;margin-top:6px;padding:9px;border-radius:5px;border:1px solid #c4c7ac40;background:#16282b;color:#f2e4c6;font-size:15px;user-select:text}
.student-curves .curve-coordinate-button{grid-column:1/-1;min-height:34px;border:1px solid #c5b28b65;border-radius:5px;background:#d3bc8912;font-size:12px;color:#efd6a5}.student-curves .curve-text-button{font-size:11px;color:#e6c38c;margin-left:auto;padding:0}
.curve-edit-actions{display:flex;justify-content:space-between;gap:7px;margin-top:11px}.student-curves .curve-edit-actions button{font-size:10px;color:#b9c3b6;padding:5px 0}
.student-curves .curve-model-note{font-size:10px;line-height:1.8;color:#99aea2;margin-top:16px}
.curve-submit-bar{grid-column:1/-1;display:flex;align-items:center;gap:24px;padding:15px 20px;min-height:76px}
.curve-finish-progress{display:flex;gap:18px;flex-shrink:0}.curve-finish-progress>span{display:flex;align-items:center;gap:6px;font-size:12px;color:#9baea1}.curve-finish-progress i{font:14px/1 sans-serif;font-style:normal;width:19px;height:19px;display:grid;place-items:center;border:1px solid #b3c3b636;border-radius:50%}.curve-finish-progress .complete{color:#e5e5cf}.curve-finish-progress .complete i{border-color:var(--curve-color);color:var(--curve-color);background:#d3ddc611}
.student-curves .curve-feedback{flex:1;font-size:12px;color:#bdcdbf;line-height:1.7}.student-curves .curve-feedback.is-error{color:#f2ad91}.student-curves .curve-primary{flex-shrink:0;min-width:142px;min-height:44px;justify-content:space-between;gap:18px;padding:10px 18px;border-radius:7px;background:#e6c38c;color:#23352d;font-size:13px}.student-curves .curve-primary:hover:not(:disabled){background:#f4d7a6}.curve-primary>span{font-size:19px}
@media(min-width:1800px){.student-curves{grid-template-columns:minmax(0,1fr) 350px;gap:22px}.curve-tools{padding-inline:25px}.student-curves .curve-instruction{font-size:15px}.curve-tool-section{padding-block:23px}.student-curves h3{font-size:16px}.curve-data-table td{font-size:18px;padding-block:12px}.curve-type-tabs strong{font-size:15px}.student-curves .curve-data-note,.student-curves .curve-feedback{font-size:13px}}
@media(max-width:1100px){.student-curves{grid-template-columns:minmax(0,1fr) 270px;gap:12px;inset-inline:20px}.curve-board{padding:18px 15px 12px}.curve-tools{padding-inline:15px}.student-curves h2{font-size:22px}.curve-finish-progress{gap:10px}.curve-submit-bar{gap:16px;padding:13px 16px}.curve-instruction{max-width:420px}.student-curves .curve-feedback{font-size:11px}}
@media(max-width:760px){.student-curves{inset:149px 12px 12px;display:flex;flex-direction:column;overflow:auto;gap:12px;scrollbar-width:thin}.curve-board{flex:none;height:480px;padding:18px 12px 12px}.curve-plot{min-height:250px}.curve-tools{flex:none;overflow:visible;display:grid;grid-template-columns:1fr 1fr;gap:0 18px;padding:0 16px 15px}.curve-tool-section{padding-block:16px}.curve-tool-section:first-child{grid-column:1/-1}.curve-type-tabs{grid-template-columns:repeat(4,1fr)}.student-curves .curve-type-tabs button{padding:9px;gap:5px}.curve-type-tabs small{font-size:9px}.student-curves .curve-model-note{grid-column:1/-1;margin-top:12px}.curve-submit-bar{flex:none;position:sticky;bottom:0;flex-wrap:wrap;gap:9px 12px;background:#202e30;z-index:2}.curve-finish-progress{flex:1;gap:10px}.student-curves .curve-feedback{order:3;flex-basis:100%;font-size:11px}.student-curves .curve-primary{min-width:117px;min-height:39px;padding:8px 12px}.student-curves h2{font-size:22px}}
@media(max-width:460px){.curve-tools{grid-template-columns:1fr}.curve-tool-section:first-child,.student-curves .curve-model-note{grid-column:auto}.curve-type-tabs{grid-template-columns:1fr 1fr}.curve-board{height:440px;padding-inline:5px}.curve-board-heading,.student-curves .curve-instruction,.curve-board-caption{padding-inline:8px}.curve-board-caption{font-size:9px}.curve-completion{font-size:10px}.curve-completion b{font-size:24px}.curve-finish-progress{gap:9px;flex-basis:100%;justify-content:space-between}.student-curves .curve-feedback{order:0;flex-basis:0;font-size:10px}.student-curves .curve-primary{min-width:106px}.student-curves h2{font-size:20px}.student-curves .curve-instruction{font-size:12px}}
@media(max-height:700px) and (min-width:761px){.student-curves{inset-block:153px 14px}.curve-board{padding-block:13px 8px}.curve-board-heading h2{font-size:21px}.student-curves .curve-instruction{margin-top:6px;font-size:12px}.curve-plot{margin-top:6px;min-height:180px}.curve-submit-bar{min-height:63px;padding-block:10px}}
@media(max-width:760px){.curve-board{height:512px}.curve-board-caption{flex-shrink:0}.curve-selection-toolbar{width:100%;justify-content:space-between}}
@media(max-width:460px){.curve-board{height:472px}}
</style>
