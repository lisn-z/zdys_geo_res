<script setup lang="ts">
import { computed, ref } from 'vue'
import { BID_TYPES, MAX_DISTANCE, bids, clampDistance, leaders, rentAt, type LandUse } from './model'

const props = defineProps<{ distance: number }>()
const emit = defineEmits<{ select: [distance: number] }>()
const svg = ref<SVGSVGElement | null>(null)
const activePointer = ref<number | null>(null)
const bounds = { left: 76, right: 906, top: 54, bottom: 380 }
const current = computed(() => clampDistance(props.distance))
const values = computed(() => bids(current.value))
const winners = computed(() => leaders(current.value))
const winnerText = computed(() => winners.value.length
  ? `${BID_TYPES.filter(type => winners.value.includes(type.id)).map(type => type.name).join('与')}出价最高${winners.value.length > 1 ? '，形成分界' : ''}`
  : '各类付租能力均降至零')
const ticks = [0, 20, 40, 60, 80, 100, 120]
const boundaries = [{ name: 'A', distance: 3 }, { name: 'B', distance: 7 }, { name: 'C', distance: 10 }]
const formulas: Record<LandUse, string> = {
  commercial: '104 − 18d', residential: '71 − 7d', industrial: '50 − 4d', agricultural: '15 − 0.5d',
}
const segments: { id: LandUse; from: number; to: number }[] = [
  { id: 'commercial', from: 0, to: 3 },
  { id: 'residential', from: 3, to: 7 },
  { id: 'industrial', from: 7, to: 10 },
  { id: 'agricultural', from: 10, to: MAX_DISTANCE },
]
function x(distance: number) { return bounds.left + distance / MAX_DISTANCE * (bounds.right - bounds.left) }
function y(value: number) { return bounds.bottom - value / 120 * (bounds.bottom - bounds.top) }
function line(id: LandUse, from = 0, to = MAX_DISTANCE) {
  // Include the zero crossing, so the losing line never dips below the axis.
  const zero = { commercial: 104 / 18, residential: 71 / 7, industrial: 12.5, agricultural: 30 }[id]
  const distances = [from, ...(zero > from && zero < to ? [zero] : []), to]
  return distances.map((distance, index) => `${index ? 'L' : 'M'} ${x(distance)} ${y(bids(distance)[id])}`).join(' ')
}
function choose(event: PointerEvent) {
  const element = svg.value
  const transform = element?.getScreenCTM()
  if (!element || !transform) return
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse())
  emit('select', Math.round(clampDistance((point.x - bounds.left) / (bounds.right - bounds.left) * MAX_DISTANCE) * 100) / 100)
}
function startDrag(event: PointerEvent) {
  if (event.button !== 0 || activePointer.value !== null) return
  activePointer.value = event.pointerId
  svg.value?.setPointerCapture(event.pointerId)
  choose(event)
}
function drag(event: PointerEvent) {
  if (event.pointerId === activePointer.value) choose(event)
}
function endDrag(event: PointerEvent) {
  if (event.pointerId !== activePointer.value) return
  if (svg.value?.hasPointerCapture(event.pointerId)) svg.value.releasePointerCapture(event.pointerId)
  activePointer.value = null
}
function keydown(event: KeyboardEvent) {
  const changes: Record<string, number> = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }
  if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    emit('select', event.key === 'Home' ? 0 : MAX_DISTANCE)
  } else if (changes[event.key] !== undefined) {
    event.preventDefault()
    emit('select', Math.round(clampDistance(current.value + changes[event.key]!) * 100) / 100)
  }
}
</script>

<template>
  <div class="bid-chart">
    <div class="bid-chart-heading"><div><span class="bid-chart-eyebrow">距离 · 竞争 · 分界</span><h2>谁能付出更高的地租？</h2></div><span class="bid-chart-hint">拖动竖线比较</span></div>
    <svg ref="svg" class="bid-chart-svg" viewBox="0 0 960 470" role="slider" tabindex="0" aria-label="距市中心距离" aria-valuemin="0" :aria-valuemax="MAX_DISTANCE" :aria-valuenow="current" :aria-valuetext="`${current.toFixed(1)} 千米，${winnerText}`" @pointerdown.prevent="startDrag" @pointermove="drag" @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="activePointer = null" @keydown="keydown">
      <title>商业、住宅、工业与农业竞租曲线</title>
      <desc>实线为当前位置最高付租能力，虚线为其他竞租。商业与住宅在 3 千米处相交，住宅与工业在 7 千米处相交，工业与农业在 10 千米处相交。使用方向键调整距离。</desc>
      <text x="76" y="25" class="axis-title">付租能力（相对值）</text>
      <g v-for="tick in ticks" :key="tick"><line :x1="bounds.left" :y1="y(tick)" :x2="bounds.right" :y2="y(tick)" class="grid-line"/><text :x="bounds.left - 16" :y="y(tick) + 5" text-anchor="end" class="tick-label">{{ tick }}</text></g>
      <path :d="`M ${bounds.left} ${bounds.top} V ${bounds.bottom} H ${bounds.right}`" class="axis-line" />
      <g v-for="boundary in boundaries" :key="boundary.name"><line :x1="x(boundary.distance)" :y1="y(rentAt(boundary.distance))" :x2="x(boundary.distance)" :y2="bounds.bottom + 17" class="boundary-line"/></g>
      <path v-for="type in BID_TYPES" :key="type.id" :d="line(type.id)" fill="none" :stroke="type.color" class="bid-line-losing"/>
      <path v-for="(segment, index) in segments" :key="segment.id" :d="line(segment.id, segment.from, segment.to)" fill="none" :stroke="BID_TYPES[index]?.color" class="bid-line-winning"/>
      <circle v-for="boundary in boundaries" :key="`point-${boundary.name}`" :cx="x(boundary.distance)" :cy="y(rentAt(boundary.distance))" r="7" class="boundary-point" />
      <line :x1="x(current)" :y1="bounds.top" :x2="x(current)" :y2="bounds.bottom" class="cursor-line"/>
      <g v-for="type in BID_TYPES" :key="`cursor-${type.id}`"><circle v-if="winners.includes(type.id)" :cx="x(current)" :cy="y(values[type.id])" r="11" class="winner-ring"/><circle :cx="x(current)" :cy="y(values[type.id])" r="6" :fill="type.color" class="cursor-point"/></g>
      <g :transform="`translate(${Math.max(bounds.left + 38, Math.min(bounds.right - 38, x(current)))}, ${bounds.top - 12})`"><rect x="-39" y="-20" width="78" height="30" rx="15" class="cursor-pill"/><text y="0" text-anchor="middle" class="cursor-value">{{ current.toFixed(1) }} km</text></g>
      <text :x="bounds.left" :y="bounds.bottom + 31" text-anchor="middle" class="tick-label">0</text>
      <text v-for="boundary in boundaries" :key="`axis-${boundary.name}`" :x="x(boundary.distance)" :y="bounds.bottom + 31" text-anchor="middle" class="tick-label">{{ boundary.name }} · {{ boundary.distance }}</text>
      <text :x="bounds.right" :y="bounds.bottom + 31" text-anchor="middle" class="tick-label">{{ MAX_DISTANCE }}</text>
      <text :x="bounds.right" y="449" text-anchor="end" class="axis-title">距市中心距离（千米）→</text>
      <g v-for="(segment, index) in segments" :key="`zone-${segment.id}`"><line :x1="x(segment.from)" y1="462" :x2="x(segment.to)" y2="462" :stroke="BID_TYPES[index]?.color" stroke-width="4"/></g>
    </svg>
    <div class="bid-readouts"><div v-for="type in BID_TYPES" :key="type.id" class="bid-readout" :class="{ 'is-leading': winners.includes(type.id) }" :style="{ '--bid-color': type.color }"><div><i></i><span>{{ type.name }}</span><strong>{{ values[type.id].toFixed(1) }}</strong></div><small>R = max(0, {{ formulas[type.id] }})</small></div></div>
    <div class="bid-chart-footer"><span>{{ winnerText }}</span><div class="bid-boundaries"><button v-for="boundary in boundaries" :key="boundary.name" type="button" :class="{ active: Math.abs(current - boundary.distance) < 0.01 }" @click="emit('select', boundary.distance)" :aria-label="`查看 ${boundary.name} 分界，距市中心 ${boundary.distance} 千米`">{{ boundary.name }} · {{ boundary.distance }} km</button></div></div>
  </div>
</template>

<style scoped>
.bid-chart{color:#f4eee0;padding:clamp(4px,.7vw,10px);font-family:inherit;box-sizing:border-box;width:100%;height:100%;display:flex;flex-direction:column;min-height:0}.bid-chart-heading{display:flex;align-items:center;justify-content:space-between;gap:16px}.bid-chart-eyebrow{font-size:11px;letter-spacing:.2em;color:#b7c9be}.bid-chart h2{font-size:clamp(19px,1.7vw,27px);font-weight:500;letter-spacing:.04em;margin:8px 0 0}.bid-chart-hint{font-size:12px;color:#c3c7bb;white-space:nowrap}.bid-chart-svg{display:block;flex:1 1 auto;min-height:0;width:100%;height:0;max-height:none;margin:12px auto 3px;touch-action:none;cursor:ew-resize;overflow:visible}.bid-chart-svg:focus-visible{outline:2px solid #efca88;outline-offset:4px;border-radius:4px}.axis-title{fill:#d2dbcf;font-size:16px}.tick-label{fill:#b8c4ba;font-size:15px;font-variant-numeric:tabular-nums}.grid-line{stroke:#a6b9aa;stroke-opacity:.17;stroke-dasharray:4 7}.axis-line{fill:none;stroke:#c0cdc1;stroke-width:1.4}.boundary-line{stroke:#cdd3c4;stroke-opacity:.43;stroke-dasharray:4 6}.bid-line-losing{stroke-width:2.5;stroke-dasharray:8 7;stroke-linecap:round;opacity:.72}.bid-line-winning{stroke-width:5;stroke-linecap:round}.boundary-point{fill:#f4efdf;stroke:#34453f;stroke-width:2}.cursor-line{stroke:#efca88;stroke-width:2;stroke-dasharray:5 5}.cursor-point{stroke:#f9f6e9;stroke-width:2}.winner-ring{fill:none;stroke:#efca88;stroke-width:2;opacity:.9}.cursor-pill{fill:#efca88}.cursor-value{fill:#283b34;font-weight:700;font-size:15px;font-variant-numeric:tabular-nums}.bid-readouts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:8px}.bid-readout{border:1px solid rgba(221,229,208,.14);border-radius:7px;padding:10px 13px;background:rgba(18,35,29,.23)}.bid-readout.is-leading{border-color:var(--bid-color);background:rgba(230,235,216,.055)}.bid-readout>div{display:flex;align-items:center;gap:8px;font-size:14px}.bid-readout i{width:7px;height:7px;flex-shrink:0;border-radius:50%;background:var(--bid-color)}.bid-readout strong{margin-left:auto;color:var(--bid-color);font-size:21px;font-weight:500;font-variant-numeric:tabular-nums}.bid-readout small{display:block;margin-top:5px;font-size:11px;color:#afbdaf;white-space:nowrap}.bid-chart-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;font-size:13px;color:#efca88}.bid-boundaries{display:flex;gap:7px}.bid-boundaries button{color:#d6decf;background:rgba(215,227,210,.05);border:1px solid rgba(222,230,210,.2);border-radius:5px;padding:7px 12px;font:inherit;white-space:nowrap;cursor:pointer}.bid-boundaries button:hover,.bid-boundaries button.active{border-color:#efca88;color:#efca88;background:rgba(239,202,136,.09)}.bid-boundaries button:focus-visible{outline:2px solid #efca88;outline-offset:3px}@media(max-width:720px){.bid-chart{padding:6px}.bid-chart-hint{display:none}.bid-chart-svg{max-height:none;margin-top:12px}.bid-readouts{gap:6px}.bid-readout{padding:8px}.bid-readout>div{font-size:12px;gap:5px}.bid-readout strong{font-size:17px}.bid-readout small{font-size:9px;white-space:normal}.bid-readouts{grid-template-columns:repeat(2,minmax(0,1fr))}.bid-chart-footer{align-items:flex-start;flex-wrap:wrap}}
</style>

<style scoped>
/* Follow the floating panel's width, including manual resizing on a wide screen. */
.bid-chart{min-height:400px}
.bid-chart-svg{min-height:180px}
@container (max-width: 650px) {
  .bid-chart{min-height:460px}
  .bid-chart-hint{display:none}
  .bid-chart h2{font-size:19px}
  .bid-readouts{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
  .bid-readout{padding:6px 8px}
  .bid-readout strong{font-size:17px}
  .bid-readout small{font-size:10px;white-space:normal}
  .bid-chart-footer{flex-wrap:wrap;gap:6px;margin-top:8px;font-size:11px}
  .bid-boundaries{gap:5px}
  .bid-boundaries button{padding:5px 8px}
}
</style>
