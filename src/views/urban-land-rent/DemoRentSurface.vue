<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { rentAt, type Site, type TransportLevel } from './model'
import { createDemoRentSurfaceScene, type DemoSurfaceLabel } from './demoSurfaceScene'

const props = withDefaults(defineProps<{ transport: TransportLevel; distance: number; labels?: boolean }>(), { labels: true })
const host = ref<HTMLElement>()
const failed = ref(false)
const anchors = shallowRef<DemoSurfaceLabel[]>([])
const shownLabels = computed(() => props.labels ? anchors.value.filter(label => label.visible) : [])
let scene: ReturnType<typeof createDemoRentSurfaceScene> | undefined

function view(value: 'overview' | 'top') { scene?.view(value) }
function focus(site: Site) { scene?.focus(site) }
defineExpose({ view, focus })

onMounted(() => {
  if (!host.value) return
  try {
    scene = createDemoRentSurfaceScene(host.value, labels => { anchors.value = labels })
    scene.setTransport(props.transport)
    scene.setDistance(props.distance)
  } catch {
    scene?.dispose()
    failed.value = true
  }
})
watch(() => props.transport, value => scene?.setTransport(value))
watch(() => props.distance, value => scene?.setDistance(value))
onBeforeUnmount(() => scene?.dispose())
</script>

<template>
  <section class="demo-rent-surface" aria-label="模型演示地租曲面">
    <div class="demo-surface-toolbar">
      <span>甲、乙均距中心 8 km</span>
      <button type="button" aria-label="复位地租曲面视角" @click="view('overview')">复位</button>
      <button type="button" aria-label="俯视地租曲面" @click="view('top')">俯视</button>
    </div>
    <div class="demo-surface-stage">
      <div ref="host" class="demo-surface-host" @wheel.stop></div>
      <p v-if="failed" class="demo-surface-empty">暂时无法显示三维曲面</p>
      <div v-else class="demo-surface-labels">
        <template v-for="label in shownLabels" :key="label.id">
          <span v-if="label.id === 'center'" class="demo-surface-label" :style="{ left: `${label.x}px`, top: `${label.y}px` }">{{ label.text }}</span>
          <button v-else type="button" class="demo-surface-label" :class="`site-${label.id}`" :style="{ left: `${label.x}px`, top: `${label.y}px` }" :aria-label="`近看${label.id === 'a' ? '甲' : '乙'}地曲面`" @pointerdown.stop @click="focus(label.id)">{{ label.text }}</button>
        </template>
      </div>
    </div>
    <div class="demo-surface-legend"><span>0</span><i></i><span>{{ rentAt(0) }}</span><small>地租相对值</small></div>
    <p class="demo-surface-note">金色环：{{ distance.toFixed(1) }} km · 拖动旋转 · 等值距 5</p>
  </section>
</template>

<style scoped>
.demo-rent-surface{display:flex;flex-direction:column;width:100%;height:100%;min-height:0;min-width:0;color:#e8eadb;overflow:hidden;background:#172b30;border-radius:7px}
.demo-surface-toolbar{display:flex;align-items:center;gap:5px;flex:none;padding:9px 10px 5px;font-size:10px;color:#b9cdc3}.demo-surface-toolbar span{flex:1}.demo-surface-toolbar button{border:1px solid #d3be9055;background:#d4c2930b;color:#e5d1a9;font:inherit;padding:4px 6px;border-radius:4px;cursor:pointer}.demo-surface-toolbar button:hover{background:#d4c29320}
.demo-surface-stage{position:relative;flex:1;min-height:0;min-width:0}.demo-surface-host{position:absolute;inset:0;overflow:hidden}.demo-surface-empty{position:absolute;inset:0;display:grid;place-items:center;font-size:12px;color:#c4d2c3;pointer-events:none}.demo-surface-labels{position:absolute;inset:0;pointer-events:none;overflow:hidden}.demo-surface-label{position:absolute;transform:translate(-50%,-100%);white-space:nowrap;padding:3px 6px;border:1px solid #c5d8c461;border-radius:4px;background:#20343ce8;color:#ecead5;font:inherit;font-size:11px;line-height:1.2;font-variant-numeric:tabular-nums;box-shadow:0 2px 5px #0003}.demo-surface-label::after{content:'';position:absolute;left:50%;bottom:-7px;width:1px;height:6px;background:#c5d8c4}.demo-surface-label.site-a{color:#f7d091;border-color:#d9b77288}.demo-surface-label.site-b{color:#9cdef0;border-color:#82bfcd88}button.demo-surface-label{pointer-events:auto;cursor:pointer}button.demo-surface-label:hover{background:#314a50}
.demo-surface-legend{display:flex;align-items:center;gap:7px;flex:none;padding:6px 10px 3px;font-size:10px;color:#d1d9c9;font-variant-numeric:tabular-nums}.demo-surface-legend i{flex:1;height:6px;border-radius:4px;background:linear-gradient(90deg,#17608f,#289fae,#59c2a2,#c8d76e,#f4d66c,#ef9c51,#c9553c)}.demo-surface-legend small{font-size:9px;color:#a8beb0;white-space:nowrap}.demo-surface-note{flex:none;margin:0;padding:3px 10px 8px;color:#9eb6a8;font-size:10px;line-height:1.5}
</style>
