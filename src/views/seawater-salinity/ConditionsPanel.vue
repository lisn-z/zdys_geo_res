<script setup lang="ts">
import { computed } from 'vue'
import { ArrowRightLeft, ChevronDown, CloudRain, MoveRight, RotateCcw, Snowflake, Waves, Wind } from 'lucide'
import LessonIcon from './LessonIcon.vue'
import { seaStatus, type Conditions } from './model'

const props = defineProps<{ params: Conditions }>()
const emit = defineEmits<{ change: [values: Partial<Conditions>]; restore: [] }>()
const flows = [
  { id: 'evap', title: '蒸发量', icon: Wind, from: '小', to: '大' },
  { id: 'rain', title: '降水量', icon: CloudRain, from: '少', to: '多' },
  { id: 'river', title: '径流汇入量', icon: Waves, from: '少', to: '多' },
] as const
const currents = { none: '无指定', warm: '暖流示例', cold: '寒流示例' } as const
const iceModes = { none: '无', freeze: '结冰', melt: '融冰' } as const
const currentNote = computed(() => {
  const { opening, current } = props.params
  if (opening === 0) return current === 'none' ? '海区封闭，湾内与外海没有水量交换。' : '海区封闭，洋流只在外海流动，不改变湾内盐度。'
  return current === 'none' ? '海水交换使本海区的盐度趋近外海。'
    : current === 'warm' ? '本例暖流带来高盐海水。' : '本例寒流带来低盐海水。'
})
function adjust(key: 'evap' | 'rain' | 'river' | 'iceRate' | 'opening', event: Event) {
  emit('change', { [key]: (event.target as HTMLInputElement).valueAsNumber })
}
</script>

<template>
  <div class="conditions">
    <p class="note">水量以参考海水质量的百分比表示</p>
    <div v-for="field in flows" :key="field.id" class="water-field">
      <label :for="field.id"><LessonIcon :icon="field.icon" :size="21" />{{ field.title }}<output>{{ params[field.id] }}%</output></label>
      <div class="range">
        <input :id="field.id" type="range" min="0" max="20" step="1" :value="params[field.id]"
          :style="{ '--filled': params[field.id] * 5 + '%' }" @input="adjust(field.id, $event)" />
        <div class="ends"><span>{{ field.from }}</span><span>{{ field.to }}</span></div>
      </div>
    </div>
    <details open>
      <summary><LessonIcon :icon="ArrowRightLeft" />海水交换<LessonIcon :icon="ChevronDown" :size="16" /></summary>
      <div class="options">
        <label for="opening">海区封闭状况<output>{{ seaStatus(params.opening) }}</output></label>
        <input id="opening" type="range" min="0" max="100" step="5" :value="params.opening"
          :aria-valuetext="seaStatus(params.opening) + '，连通程度 ' + params.opening + '%'"
          :style="{ '--filled': params.opening + '%' }" @input="adjust('opening', $event)" />
        <div class="ends"><span>封闭</span><span>开阔</span></div>
        <p class="note">越开阔，与外海的交换越充分</p>
      </div>
    </details>
    <details open>
      <summary><LessonIcon :icon="MoveRight" />洋流情境<LessonIcon :icon="ChevronDown" :size="16" /></summary>
      <div class="options">
        <div class="segments" role="group" aria-label="洋流情境">
          <button v-for="(name, mode) in currents" :key="mode" :aria-pressed="mode === params.current"
            @click="emit('change', { current: mode })">{{ name }}</button>
        </div>
        <p class="note">{{ currentNote }}</p>
      </div>
    </details>
    <details open>
      <summary><LessonIcon :icon="Snowflake" />结冰与融冰<LessonIcon :icon="ChevronDown" :size="16" /></summary>
      <div class="options">
        <div class="segments" role="group" aria-label="结冰与融冰">
          <button v-for="(name, mode) in iceModes" :key="mode" :aria-pressed="mode === params.ice"
            @click="emit('change', { ice: mode })">{{ name }}</button>
        </div>
        <label for="iceRate">{{ params.ice === 'none' ? '结融冰量' : iceModes[params.ice] + '量' }}<output>{{ params.iceRate }}%</output></label>
        <input id="iceRate" type="range" min="0" max="20" step="1" :value="params.iceRate" :disabled="params.ice === 'none'"
          :style="{ '--filled': params.iceRate * 5 + '%' }" @input="adjust('iceRate', $event)" />
        <div class="ends"><span>少</span><span>多</span></div>
        <p class="note">按结成冰或融化后对应的水量计算。</p>
        <p class="note">结冰时，盐分主要留在海水中。<br />融冰时，淡水增加，海水被稀释。</p>
      </div>
    </details>
    <button class="restore" @click="emit('restore')"><LessonIcon :icon="RotateCcw" :size="16" />恢复默认参数</button>
  </div>
</template>

<style scoped>
.conditions { padding: 16px 18px 0; font-size: 15px; line-height: 1.5; font-variant-numeric: tabular-nums; }
.note, .ends { color: var(--sal-muted); font-size: 13px; line-height: 1.65; }
.water-field { margin: 16px 0; }
label, summary { display: flex; align-items: center; gap: 9px; }
.water-field label { font-size: 17px; color: var(--sal-ink); font-weight: 550; }
.water-field svg { color: #6396a8; }
output { margin-left: auto; color: var(--sal-teal); font-size: 17px; font-weight: 700; }
.water-field output { font-size: 23px; line-height: 1.35; }
.range { margin-left: 30px; }
input[type=range] {
  display: block; appearance: none; width: 100%; height: 24px; margin: 3px 0 1px;
  background: linear-gradient(to right, var(--sal-teal) var(--filled), #d8e5eb var(--filled)) center / 100% 5px no-repeat;
  cursor: pointer; touch-action: pan-y;
}
input::-webkit-slider-thumb { appearance: none; width: 17px; height: 17px; border-radius: 50%; background: white; border: 3px solid var(--sal-teal); box-shadow: 0 1px 4px #153d5333; }
input::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%; background: white; border: 3px solid var(--sal-teal); }
input:disabled { opacity: .47; cursor: default; }
.ends { display: flex; justify-content: space-between; font-size: 14px; }
details { border-radius: 10px; border: 1px solid var(--sal-line); margin: 11px -3px; background: #f4f8fa8a; }
summary { list-style: none; padding: 11px 13px; font-size: 17px; font-weight: 650; background: #e8f2f6ba; border-radius: 9px; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary svg:last-child { margin-left: auto; }
details:not([open]) summary svg:last-child { transform: rotate(-90deg); }
.options { padding: 11px 13px 12px; }
.options .note { margin-top: 10px; }
.segments { display: flex; gap: 5px; }
.segments + label { margin-top: 14px; }
.segments button { flex: 1; min-height: 35px; border: 1px solid #ccdee6; border-radius: 6px; background: #f9fcfd; color: var(--sal-muted); font-size: 13px; white-space: nowrap; cursor: pointer; }
.segments button[aria-pressed=true], .segments button:hover { color: #086e81; border-color: #3a9fae; background: #e1f5f6; }
.restore { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 9px; width: 100%; background: transparent; color: var(--sal-muted); font-size: 14px; cursor: pointer; }
.restore:hover { color: var(--sal-teal); }
@media(max-height: 820px) { .water-field { margin: 10px 0 12px; } .conditions { padding-top: 12px; } }
</style>
