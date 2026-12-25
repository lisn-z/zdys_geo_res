<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Focus, Minus, Plus } from 'lucide'
import LessonIcon from './LessonIcon.vue'
import { seaStatus, type Conditions, type Result } from './model'
import { createTerrain, type BayTerrain } from './terrain'
import { createProcessOverlay } from './process-overlay'

const props = defineProps<{
  params: Conditions
  result: Result
  paused: boolean
  panels: boolean
  controlsFolded: boolean
  dataFolded: boolean
}>()
const host = ref<HTMLElement>()
const overlay = ref<HTMLCanvasElement>()
const labels = ref<HTMLElement>()
const switches = ref<HTMLElement>()
const iceBadge = ref<HTMLElement>()
const arrows = ref(true)
const section = ref(false)
const reading = ref(false)
const failed = ref(false)
let terrain: BayTerrain | undefined
let processes: ReturnType<typeof createProcessOverlay> | undefined
let pins: HTMLElement[] = []
let frame = 0
let last = 0
let elapsed = 0
let interactiveUntil = 0
let reduced: MediaQueryList

function reset() {
  arrows.value = true
  section.value = reading.value = false
  terrain?.resetView()
}
defineExpose({ reset })

// 低角度下，距离很远的地物也可能投影在一起。只移动文字与引线，圆点留在原位。
let lastLayout = ''
function moveLabels() {
  if (!terrain) return
  const points = pins.map(el => {
    const name = el.dataset.anchor!
    const p = terrain!.project(name)
    const visible = p.visible && p.y > 105 && el.style.display !== 'none' && (arrows.value || name === 'observation')
    return { el, name, visible, x: Math.round(p.x), y: Math.round(p.y) }
  })
  const key = [window.innerWidth, window.innerHeight, reading.value, props.params.opening, props.params.evap, props.params.ice,
    ...points.map(p => p.visible ? p.x + '/' + p.y : '-')].join(',')
  if (lastLayout === key) return
  lastLayout = key

  const placed: { x: number; y: number; w: number; h: number }[] = []
  for (const control of [switches.value, iceBadge.value]) {
    if (!control) continue
    const { left, top, width, height } = control.getBoundingClientRect()
    placed.push({ x: left + width / 2, y: top + height / 2, w: width, h: height })
  }
  const measured = points.map(p => {
    const chip = p.el.firstElementChild as HTMLElement
    return { ...p, w: chip.offsetWidth, h: chip.offsetHeight }
  })
  for (const { el, name, visible, x, y, w, h } of measured) {
    el.style.visibility = visible ? 'visible' : 'hidden'
    if (!visible) continue
    const stem = name === 'evap' ? 22 : name === 'river' ? 49 : 40
    const limit = (cx: number) => Math.max(w / 2 + 6, Math.min(window.innerWidth - w / 2 - 6, cx))
    const offsets = name === 'river' ? [-w * .65, w * .65, 0] : [0, -w * .78, w * .78]
    let dx = 0, dy = stem
    search: for (const rise of [stem, stem + h + 10, -h / 2, stem + 2 * h + 20]) {
      const candidates = rise < 0 ? [w, -w, w * 1.8, -w * 1.8] : offsets
      for (const offset of candidates) {
        const cx = limit(x + offset), cy = y - rise - h / 2
        if (rise < 0 && Math.abs(cx - x) < w / 2 + 14) continue
        if (cy < 90 || placed.some(r => Math.abs(cx - r.x) < (w + r.w) / 2 + 9 && Math.abs(cy - r.y) < (h + r.h) / 2 + 8)) continue
        if (measured.some(p => p.visible && p.el !== el && Math.abs(cx - p.x) < w / 2 + 5 && Math.abs(cy - p.y) < h / 2 + 5)) continue
        dx = cx - x
        dy = rise
        break search
      }
    }
    placed.push({ x: x + dx, y: y - dy - h / 2, w, h })
    el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
    el.style.setProperty('--offset', dx + 'px')
    el.style.setProperty('--stem', dy + 'px')
    el.style.setProperty('--length', Math.hypot(dx, dy) + 'px')
    el.style.setProperty('--slope', Math.atan2(dx, dy) + 'rad')
  }
}
function interact() {
  interactiveUntil = performance.now() + 480
}
function render(now: number) {
  if (!terrain || !processes || document.hidden || props.paused) return
  frame = requestAnimationFrame(render)
  if (now > interactiveUntil && now - last < 1000 / 30 - 1) return
  if (!reduced.matches && last) elapsed += Math.min(now - last, 100) / 1000
  last = now
  terrain.update(elapsed, props.params, {
    state: props.result, section: section.value,
    panels: props.panels && (!props.controlsFolded || !props.dataFolded),
  })
  processes.update(elapsed, props.params, { arrows: arrows.value, reducedMotion: reduced.matches })
  moveLabels()
}
function schedule() {
  cancelAnimationFrame(frame)
  last = 0
  if (!props.paused && !document.hidden && terrain && processes) frame = requestAnimationFrame(render)
}
watch(() => props.paused, schedule)
watch([() => props.params, section, arrows], interact)
onMounted(() => {
  if (!host.value || !overlay.value || !labels.value) return
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  try {
    terrain = createTerrain(host.value)
    processes = createProcessOverlay(overlay.value, terrain)
    pins = Array.from(labels.value.querySelectorAll<HTMLElement>('[data-anchor]'))
    document.addEventListener('visibilitychange', schedule)
    schedule()
  } catch (error) {
    failed.value = true
    console.error('海湾三维场景加载失败', error)
  }
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  document.removeEventListener('visibilitychange', schedule)
  terrain?.dispose()
})
</script>

<template>
  <div ref="host" class="bay-host" @pointerdown="interact" @pointermove="e => e.buttons && interact()" @wheel.passive="interact" />
  <canvas ref="overlay" class="bay-overlay" aria-hidden="true" />
  <div v-if="failed" class="bay-error" role="alert">三维场景未能加载，请检查浏览器的 WebGL 和硬件加速设置。仍可调整环境参数查看盐度。</div>
  <div v-else class="bay-display">
    <div ref="labels" class="bay-labels">
      <div v-show="params.river > 0" data-anchor="river"><span>河流汇入</span></div>
      <div v-show="params.evap > 0" data-anchor="evap"><span>蒸发 · {{ params.evap }}%</span></div>
      <div v-show="params.current !== 'none'" data-anchor="exchange">
        <span :class="params.current">{{ params.current === 'warm' ? '暖流' : '寒流' }}</span>
      </div>
      <div data-anchor="strait"><span>海区 · {{ seaStatus(params.opening) }}</span></div>
      <div data-anchor="observation">
        <button title="查看观测点盐度" :aria-pressed="reading" @click="reading = !reading">
          观测点 A <b v-show="reading">{{ result.salinity.toFixed(2) }}‰</b>
        </button>
      </div>
    </div>
    <div ref="switches" class="bay-switches">
      <button :aria-pressed="arrows" @click="arrows = !arrows"><i />过程箭头</button>
      <button :aria-pressed="section" @click="section = !section"><i />水体剖面</button>
    </div>
    <div v-if="params.ice !== 'none'" ref="iceBadge" class="ice-info">
      {{ params.ice === 'freeze' ? '结冰' : '融冰' }} · {{ params.iceRate }}%
    </div>
    <div class="bay-tools" :class="{ inset: panels && !dataFolded }">
      <button title="放大" aria-label="放大" @click="terrain?.zoom(.15)"><LessonIcon :icon="Plus" /></button>
      <button title="缩小" aria-label="缩小" @click="terrain?.zoom(-.15)"><LessonIcon :icon="Minus" /></button>
      <button title="视角复位" aria-label="视角复位" @click="terrain?.resetView()"><LessonIcon :icon="Focus" /></button>
    </div>
  </div>
</template>

<style scoped>
.bay-host, .bay-overlay, .bay-display { position: absolute; inset: 0; width: 100%; height: 100%; }
.bay-display, .bay-overlay { pointer-events: none; }
.bay-display button { pointer-events: auto; cursor: pointer; border: 0; font: inherit; color: inherit; }
.bay-error { position: absolute; top: 40%; left: 50%; transform: translateX(-50%); color: #fff; width: min(350px, 42vw); }
.bay-labels > div { position: absolute; left: 0; top: 0; visibility: hidden; --stem: 42px; color: #244d62; }
.bay-labels > div::before { content: ''; position: absolute; width: 1px; bottom: 0; height: var(--length); transform: rotate(var(--slope)); transform-origin: center bottom; background: #e3ffffed; box-shadow: 0 0 3px #10455780; }
.bay-labels > div::after { content: ''; position: absolute; top: -4px; left: -3.5px; border-radius: 50%; width: 8px; height: 8px; background: #deffff; box-shadow: 0 1px 5px #083d57a1; }
.bay-labels span, .bay-labels button {
  position: absolute; left: var(--offset); bottom: var(--stem); transform: translateX(-50%);
  white-space: nowrap; padding: 5px 11px; border-radius: 7px; border: 1px solid #fff9;
  background: #f4fafaf0; box-shadow: 0 2px 12px #0b35432e;
  font-size: clamp(15px, 1.19vw, 19px); font-weight: 600;
}
.bay-labels [data-anchor="observation"]::after { display: none; }
.bay-labels b { color: #098099; margin-left: 6px; }
.bay-labels .warm { color: #b54f11; background: #ffefdb; }
.bay-labels .cold { color: #0b619f; background: #e5f3ff; }
.bay-switches, .bay-tools, .ice-info {
  display: flex; align-items: center; position: absolute;
  color: var(--sal-ink); background: var(--sal-surface); border: 1px solid #ffffffb3;
  backdrop-filter: blur(12px); box-shadow: 0 2px 9px #0a213420; border-radius: 10px;
}
.bay-switches, .ice-info { left: 50%; transform: translateX(-50%); white-space: nowrap; }
.bay-switches { top: var(--sal-top); padding: 3px; gap: 2px; }
.bay-switches button { display: flex; gap: 8px; padding: 6px 12px; align-items: center; border-radius: 7px; background: transparent; font-size: 14px; }
.bay-switches i { display: block; width: 28px; border-radius: 10px; padding: 3px; background: #a6bfcd; }
.bay-switches i::after { content: ''; display: block; background: white; border-radius: 50%; width: 11px; height: 11px; transition: transform .16s; }
.bay-switches [aria-pressed=true] i { background: var(--sal-teal); }
.bay-switches [aria-pressed=true] i::after { transform: translateX(11px); }
.ice-info { top: calc(var(--sal-top) + 54px); padding: 6px 14px; }
.bay-tools { right: 24px; bottom: 24px; flex-direction: column; overflow: hidden; }
.bay-tools.inset { right: calc(clamp(288px, 22.5vw, 335px) + 40px); }
.bay-tools button { display: grid; place-items: center; width: 40px; height: 40px; background: transparent; }
.bay-tools button + button { border-top: 1px solid var(--sal-line); }
:is(.bay-switches, .bay-tools) button:hover { background: var(--sal-control-hover); }
:is(.bay-switches, .bay-tools) button:active { background: var(--sal-control-pressed); }
.bay-labels button:hover { background: white; }
@media (max-width: 1080px) { .bay-tools.inset { right: 300px; } }
@media (max-width: 929px) {
  .bay-tools { right: 10px; bottom: 12px; flex-direction: row; }
  .bay-tools button { width: 33px; height: 36px; }
  .bay-tools button + button { border-top: 0; border-left: 1px solid var(--sal-line); }
  .bay-switches { top: auto; bottom: 12px; left: 10px; transform: none; }
  .ice-info { top: calc(var(--sal-top) + 110px); }
  .bay-labels span, .bay-labels button { font-size: 13px; padding: 4px 7px; }
}
@media (max-width: 390px) {
  .bay-switches button { gap: 4px; padding: 6px 4px; font-size: 12px; }
  .bay-tools button { width: 30px; }
}
@media (max-height: 570px) and (max-width: 929px) {
  .ice-info { top: auto; bottom: 62px; }
}
@media(max-width: 575px) {
  .bay-switches, .bay-tools { bottom: 41px; }
}
</style>
