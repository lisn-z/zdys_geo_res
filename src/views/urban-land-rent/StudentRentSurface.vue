<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BID_TYPES } from './model'
import { curveBids, type CurveCityPlan } from './curves/model'
import { createStudentRentSurfaceScene } from './curves/surfaceScene'

const props = defineProps<{ plan: CurveCityPlan; distance: number }>()
const emit = defineEmits<{ select: [distance: number] }>()
const host = ref<HTMLElement>()
const failed = ref(false)
const maximum = computed(() => Math.max(0, ...BID_TYPES.flatMap(({ id }) => props.plan.document.curves[id].map(point => point.rent))))
const selectedRent = computed(() => Math.max(...Object.values(curveBids(props.plan.document, props.distance))))
let scene: ReturnType<typeof createStudentRentSurfaceScene> | undefined
function resetView() { scene?.resetView() }
defineExpose({ resetView })

onMounted(() => {
  if (!host.value) return
  try {
    scene = createStudentRentSurfaceScene(host.value, distance => emit('select', distance))
    scene.setPlan(props.plan)
    scene.setDistance(props.distance)
  } catch {
    scene?.dispose()
    failed.value = true
  }
})
watch(() => props.plan, plan => scene?.setPlan(plan))
watch(() => props.distance, distance => scene?.setDistance(distance))
onBeforeUnmount(() => scene?.dispose())
</script>

<template>
  <section class="student-rent-surface" aria-label="自己的地租曲面">
    <div class="surface-summary">
      <span><b>{{ distance.toFixed(1) }}</b> km <i>·</i> 最高地租 <b>{{ selectedRent.toFixed(1) }}</b></span>
      <button type="button" @click="resetView">复位视角</button>
    </div>
    <div class="surface-stage">
      <div ref="host" class="surface-host" @wheel.stop></div>
      <p v-if="failed" class="surface-empty">暂时无法显示三维曲面</p>
      <p v-else-if="maximum === 0" class="surface-empty">当前曲线没有正地租</p>
      <span class="surface-radius">距市中心 0—14 km</span>
    </div>
    <div class="surface-legend"><span>0</span><i></i><span>{{ maximum.toFixed(1) }}</span><small>地租相对值</small></div>
    <p class="surface-note">拖动旋转 · 滚轮缩放 · 点选距离联动<br />高度按地租统一缩放；空白无正报价，竖边表示突变。</p>
  </section>
</template>

<style scoped>
.student-rent-surface{display:flex;flex-direction:column;flex:1;width:100%;height:100%;min-height:0;min-width:0;color:#e8eadb;overflow:hidden;background:#172b30;border-radius:7px}
.surface-summary{display:flex;align-items:center;justify-content:space-between;gap:10px;flex:none;padding:10px 12px 8px;font-size:11px;color:#c2d0c5;font-variant-numeric:tabular-nums}.surface-summary b{font-weight:500;color:#efd6a5}.surface-summary i{font-style:normal;padding:0 6px;color:#7d9a90}.surface-summary button{border:1px solid #d3be9055;background:#d4c2930b;color:#e5d1a9;font:inherit;padding:5px 8px;border-radius:4px;white-space:nowrap;cursor:pointer}.surface-summary button:hover{background:#d4c29320}
.surface-stage{position:relative;flex:1;min-height:0;min-width:0}.surface-host{position:absolute;inset:0;overflow:hidden}.surface-empty{position:absolute;inset:0;display:grid;place-items:center;font-size:12px;color:#c4d2c3;pointer-events:none}.surface-radius{position:absolute;left:12px;bottom:5px;font-size:10px;color:#b2c4b9;pointer-events:none}
.surface-legend{display:flex;align-items:center;gap:8px;flex:none;padding:8px 12px 4px;font-size:10px;color:#d1d9c9;font-variant-numeric:tabular-nums}.surface-legend i{flex:1;height:6px;border-radius:4px;background:linear-gradient(90deg,#457f91,#92b894,#f0bf75)}.surface-legend small{font-size:9px;color:#a8beb0;white-space:nowrap}.surface-note{flex:none;margin:0;padding:3px 12px 10px;color:#9eb6a8;font-size:10px;line-height:1.7}
</style>
