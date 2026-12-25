<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ChevronDown, Copy, Maximize, Minimize, PanelRight, RotateCcw, Info, X } from 'lucide'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import LessonIcon from './LessonIcon.vue'
import ConditionsPanel from './ConditionsPanel.vue'
import DataPanel from './DataPanel.vue'
import BayScene from './BayScene.vue'
import { defaults, evaluate, paramsFor, scenarios, type Conditions } from './model'

const logoUrl = 'https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png'
const params = ref<Conditions>({ ...defaults })
const result = computed(() => evaluate(params.value))
const saved = ref<Conditions>()
const scenario = ref('custom')
const scene = ref<InstanceType<typeof BayScene>>()
const panels = ref(true)
const compact = ref(false)
const panelBottom = ref(19)
const controlsCard = ref<InstanceType<typeof FloatingFeatureCard>>()
const dataCard = ref<InstanceType<typeof FloatingFeatureCard>>()
const controlsFolded = ref(false)
const dataFolded = ref(false)
const fullscreen = ref(false)
const info = ref<HTMLDialogElement>()
const infoTab = ref<'factors' | 'method'>('factors')
const modal = ref(false)
const notice = ref('')
let noticeTimer: ReturnType<typeof setTimeout>
const panelTop = computed(() => compact.value ? 125 : 108)
const rowOffset = ref(0)
// 首次挂载与切换面板共用同一位置，避免数据看板挡住参数卡的收起按钮。
function cardTop(folded: boolean) {
  return panelTop.value + (folded ? 0 : rowOffset.value)
}

function notify(message: string) {
  clearTimeout(noticeTimer)
  notice.value = message
  noticeTimer = setTimeout(() => notice.value = '', 2200)
}
function chooseScenario() {
  const next = paramsFor(scenario.value)
  if (next) params.value = next
}
function change(values: Partial<Conditions>) {
  scenario.value = 'custom'
  params.value = { ...params.value, ...values }
}
function restore() {
  change(defaults)
  notify('已恢复默认参数')
}
function reset() {
  restore()
  scene.value?.reset()
}
function save() {
  saved.value = { ...params.value }
  notify('已保存当前条件和盐度，可继续调整参数')
}
function openInfo(tab: typeof infoTab.value) {
  infoTab.value = tab
  info.value?.showModal()
  modal.value = true
}
function syncFullScreen() {
  fullscreen.value = !!document.fullscreenElement
}
async function toggleFullScreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notify('当前窗口不支持全屏，可在浏览器中按 F11')
  }
}
async function stackCards() {
  await nextTick()
  if (!compact.value || !panels.value) return
  // 窄屏展开的卡片在另一张标题条下方，保留另一侧的展开按钮。
  controlsCard.value?.moveTo({left: 12, top: cardTop(controlsFolded.value)})
  dataCard.value?.moveTo({right: 12, top: cardTop(dataFolded.value)})
}
function viewportChanged() {
  const folded = window.innerWidth < 930
  if (folded && !compact.value && !controlsFolded.value && !dataFolded.value) dataFolded.value = true
  compact.value = folded
  rowOffset.value = window.innerWidth < 500 ? 52 : 0
  panelBottom.value = !folded ? 19 : window.innerWidth <= 575 ? 94 : 64
  void stackCards()
}
watch([controlsFolded, dataFolded, panels], stackCards)
watch(controlsFolded, folded => { if (compact.value && !folded) dataFolded.value = true })
watch(dataFolded, folded => { if (compact.value && !folded) controlsFolded.value = true })
onMounted(() => {
  viewportChanged()
  syncFullScreen()
  window.addEventListener('resize', viewportChanged)
  document.addEventListener('fullscreenchange', syncFullScreen)
})
onBeforeUnmount(() => {
  clearTimeout(noticeTimer)
  window.removeEventListener('resize', viewportChanged)
  document.removeEventListener('fullscreenchange', syncFullScreen)
})

const factors = [
  ['蒸发量', '蒸发越强，盐度越高', '水分蒸发，盐分主要留在海水中。'],
  ['降水量', '降水越多，盐度越低', '降水补充淡水，稀释海水。'],
  ['径流汇入量', '汇入越多，盐度越低', '本实验按流入海区的淡水总量计算。'],
  ['海区封闭状况', '封闭使本地水量收支的影响更明显', '蒸发占优时，封闭海区更咸。淡水补给占优时，封闭海区反而更淡。'],
  ['洋流', '盐度取决于两处海水的盐度差', '本例暖流携带较咸海水，寒流携带较淡海水。实际海域还要看水源和交换条件。'],
  ['结冰与融冰', '结冰增盐，融冰淡化', '结冰时盐分主要留在海水中，低盐海冰融化后补充淡水。'],
]
</script>

<template>
  <main class="salinity-page" :style="{ '--sal-top': panelTop + 'px' }">
    <BayScene ref="scene" :params="params" :result="result" :paused="modal"
      :panels="panels && !compact" :controls-folded="controlsFolded" :data-folded="dataFolded" />

    <header class="sal-header">
      <div class="sal-heading">
        <img :src="logoUrl" alt="智地有申" draggable="false" />
        <div>
          <p>海水的性质</p>
          <h1>海水盐度的影响因素</h1>
          <span>水盐收支 · 海水交换 · 情境对照</span>
        </div>
      </div>
      <div class="sal-presets">
        <label class="sal-picker sal-glass">
          <span>课程情境</span>
          <select id="scenario" v-model="scenario" aria-label="课程情境" @change="chooseScenario">
            <option value="custom">自由实验</option>
            <option v-for="item in scenarios" :key="item.id" :value="item.id">{{ item.label }}</option>
          </select>
          <LessonIcon :icon="ChevronDown" :size="16" />
        </label>
        <button class="sal-glass" @click="save"><LessonIcon :icon="Copy" :size="16" />保存对照</button>
      </div>
      <div class="sal-actions">
        <button class="sal-glass sal-factors" @click="openInfo('factors')">影响因素</button>
        <button class="sal-glass sal-icon" title="复位" aria-label="复位" @click="reset"><LessonIcon :icon="RotateCcw" /></button>
        <button class="sal-glass sal-icon" title="实验说明" aria-label="实验说明" @click="openInfo('method')"><LessonIcon :icon="Info" :size="20" /></button>
        <button class="sal-glass sal-icon" :title="fullscreen ? '退出全屏' : '全屏'" :aria-label="fullscreen ? '退出全屏' : '全屏'" @click="toggleFullScreen">
          <LessonIcon :icon="fullscreen ? Minimize : Maximize" />
        </button>
        <button class="sal-glass sal-panel-switch" :aria-expanded="panels" :aria-label="panels ? '收起面板' : '显示面板'" @click="panels = !panels">
          <LessonIcon :icon="PanelRight" /><span>{{ panels ? '收起面板' : '显示面板' }}</span>
        </button>
      </div>
    </header>

    <FloatingFeatureCard mobile-slide ref="controlsCard" v-show="panels" :key="'controls-' + compact" v-model:collapsed="controlsFolded"
      class="sal-card sal-controls" title="环境参数" variant="control" light
      :initial-top="cardTop(controlsFolded)" :initial-left="compact ? 12 : 24" :bottom-inset="panelBottom"
      :min-width="260" :min-height="200">
      <ConditionsPanel :params="params" @change="change" @restore="restore" />
    </FloatingFeatureCard>
    <FloatingFeatureCard mobile-slide ref="dataCard" v-show="panels" :key="'data-' + compact" v-model:collapsed="dataFolded"
      class="sal-card sal-data" title="数据看板" variant="data" light
      :initial-top="cardTop(dataFolded)" :initial-right="compact ? 12 : 24" :bottom-inset="panelBottom"
      :min-width="260" :min-height="200">
      <DataPanel :params="params" :result="result" :saved="saved" @clear="saved = undefined" />
    </FloatingFeatureCard>
    <Transition name="sal-fade"><div v-if="notice" class="sal-toast sal-glass" role="status">{{ notice }}</div></Transition>

    <dialog ref="info" class="sal-dialog" aria-labelledby="sal-title" @close="modal = false" @click.self="info?.close()">
      <div class="sal-dialog-inner">
        <header>
          <h2 id="sal-title">海水盐度的影响因素</h2>
          <button aria-label="关闭说明" @click="info?.close()"><LessonIcon :icon="X" :size="21" /></button>
        </header>
        <nav>
          <button :aria-pressed="infoTab === 'factors'" @click="infoTab = 'factors'">六类影响因素</button>
          <button :aria-pressed="infoTab === 'method'" @click="infoTab = 'method'">实验说明与计算方法</button>
        </nav>
        <div v-if="infoTab === 'factors'">
          <p>每次只改变一个条件，比较两种情境的盐度。这里的高低是两组结果的相对差异。</p>
          <table><thead><tr><th>因素</th><th>盐度变化</th><th>原因与条件</th></tr></thead>
            <tbody><tr v-for="row in factors" :key="row[0]"><td v-for="cell in row" :key="cell">{{ cell }}</td></tr></tbody>
          </table>
          <p>选择“封闭海湾 · 蒸发旺盛”，保存对照，再切换到“开阔海湾 · 蒸发旺盛”。换成淡水充足的两组，比较结论有什么变化。</p>
        </div>
        <div v-else>
          <p>改变任一参数即可查看盐度和水盐收支。选择“保存对照”后可以继续调整，数据看板会保留上一次保存的条件及其结果。复位保留对照。</p>
          <h3>参考海水和单位</h3>
          <p>取 100 kg、盐度为 35‰ 的海水作为共同起点，其中含盐 3.5 kg。各项水量按参考海水质量的百分比表示。例如蒸发量为 6% 表示移走 6 kg 水。径流按淡水总汇入量计算。</p>
          <h3>水盐收支</h3>
          <p>海水质量 W = 100 + 降水 + 径流 + 融冰 − 蒸发 − 结冰（kg）。降水、河水和冰近似不含盐。融冰情境有 20 kg 外源低盐冰，融化越多，剩余冰面越小。</p>
          <p>海区从封闭到开阔，对应连通程度 0 到 100。设交换比例 f = 0.8 × (连通程度 ÷ 100)²，流入和流出的海水质量都为 W × f。普通外海、暖流和寒流示例的盐度 S₀ 分别设为 35‰、36‰ 和 32‰。</p>
          <p>盐质量 M = 3.5 × (1 − f) + W × f × S₀ ÷ 1000（kg）。盐度的千分数为 1000 × M ÷ W。</p>
          <p>本实验假设湾内海水充分混合，忽略海冰残盐、水体分层及热力学反馈。交换比例、冰面和水位仅供课堂比较，不能用于预测真实海域。</p>
          <h3>参考资料</h3>
          <div class="sal-sources">
            <a href="https://www.noaa.gov/jetstream/ocean/sea-water" target="_blank" rel="noopener noreferrer">NOAA · 海水盐度 ↗</a>
            <a href="https://www.teos-10.org/" target="_blank" rel="noopener noreferrer">TEOS-10 · 盐度 ↗</a>
            <a href="https://nsidc.org/learn/parts-cryosphere/sea-ice/science-sea-ice" target="_blank" rel="noopener noreferrer">NSIDC · 海冰 ↗</a>
            <a href="https://stateofthebalticsea.helcom.fi/overview/about-the-baltic-sea/" target="_blank" rel="noopener noreferrer">HELCOM · 波罗的海 ↗</a>
          </div>
        </div>
      </div>
    </dialog>
  </main>
</template>

<style scoped src="./page.css"></style>
