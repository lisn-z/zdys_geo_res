<script setup lang="ts">
import { computed } from 'vue'
import { describe, evaluate, initialSalinity, referenceMass, sourceSalinity, type Conditions, type Result } from './model'

const props = defineProps<{ params: Conditions; result: Result; saved?: Conditions }>()
defineEmits<{ clear: [] }>()
const reference = computed(() => props.saved && evaluate(props.saved))
const delta = computed(() => props.result.salinity - initialSalinity)
const scale = computed(() => Math.max(50, Math.ceil(Math.max(props.result.salinity, reference.value?.salinity || 0) / 5) * 5))
const bars = computed(() => {
  const data = [
    { key: 'base', name: '参考海水', value: initialSalinity },
    { key: 'current', name: '当前情境', value: props.result.salinity },
  ]
  if (reference.value) data.push({ key: 'saved', name: '已保存对照', value: reference.value.salinity })
  return data
})
const budget = computed(() => props.result.budget)
const budgetRows = computed(() => {
  const b = budget.value
  const ice = props.params.ice === 'freeze' ? '结冰失水' : props.params.ice === 'melt' ? '融冰补给' : '结融冰'
  return [
    ['蒸发失水', -b.evaporation], ['降水补给', b.rainfall], ['径流汇入', b.runoff],
    [ice, b.melt - b.freeze], ['海水净增减', b.netFreshwater], ['交换净盐量', b.netSalt],
  ] as const
})
function signed(v: number, digits: number) {
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(digits)
}
function difference(v: number, label: string) {
  if (Math.abs(v) < .005) return '与' + label + '基本相同'
  return '比' + label + (v > 0 ? '高 ' : '低 ') + Math.abs(v).toFixed(2) + '‰'
}
const explanation = computed(() => {
  const b = budget.value
  let text = b.netFreshwater < 0 ? '水分净减少，盐分相对富集。' : b.netFreshwater > 0 ? '淡水净增加，海水受到稀释。' : '淡水收支平衡。'
  if (b.freeze) text += '结冰时，盐分主要留在海水中。'
  if (b.melt) text += '低盐冰融化补充淡水。'
  return text + '综合各项作用，盐度' + difference(delta.value, '参考海水') + '。'
})
</script>

<template>
  <div class="dashboard">
    <div class="instant">参数变化，结果同步更新</div>
    <section>
      <h3>情境盐度</h3>
      <div class="salinity" aria-live="polite"><strong id="salinity">{{ result.salinity.toFixed(2) }}</strong>‰</div>
      <div class="row baseline">参考海水 {{ initialSalinity.toFixed(2) }}‰<output>{{ signed(delta, 2) }}‰</output></div>
    </section>
    <section>
      <div class="row"><h3>盐度对比</h3><button v-if="saved" @click="$emit('clear')">清除对照</button></div>
      <div v-for="bar in bars" :key="bar.key" class="comparison" :class="bar.key">
        <div class="row">{{ bar.name }}<strong>{{ bar.value.toFixed(2) }}‰</strong></div>
        <div class="track"><b :style="{ width: bar.value / scale * 100 + '%' }" /></div>
      </div>
      <div class="row note"><span>0‰</span><span>{{ scale }}‰</span></div>
      <template v-if="saved && reference">
        <p class="change">{{ difference(result.salinity - reference.salinity, '已保存对照') }}</p>
        <p class="note">{{ describe(saved) }}</p>
      </template>
      <p v-else class="note">点击顶部“保存对照”，比较两组条件。</p>
    </section>
    <section>
      <div class="row"><h3>作用量对比</h3><small>占参考海水质量</small></div>
      <div class="row metric warm">蒸发<div class="track"><b :style="{ width: params.evap * 5 + '%' }" /></div><strong>{{ params.evap }}%</strong></div>
      <div class="row metric">降水<div class="track"><b :style="{ width: params.rain * 5 + '%' }" /></div><strong>{{ params.rain }}%</strong></div>
      <div class="row note">淡水净增减<strong>{{ signed(budget.netFreshwater, 0) }}%</strong></div>
    </section>
    <section>
      <div class="row"><h3>水盐收支</h3><small>参考海水 {{ referenceMass }} kg</small></div>
      <dl>
        <div v-for="([name, amount], index) in budgetRows" :key="name" class="row">
          <dt>{{ name }}</dt><dd>{{ signed(amount, index === 5 ? 3 : 1) }} kg</dd>
        </div>
      </dl>
      <div class="row"><h4>水与盐的相对量</h4><small>参考值 = 100%</small></div>
      <div class="row metric mass">海水总量<div class="track"><b :style="{ width: result.waterRatio * 50 + '%' }" /></div><strong>{{ (result.waterRatio * 100).toFixed(1) }}%</strong></div>
      <div class="row metric mass warm">盐量<div class="track"><b :style="{ width: result.saltRatio * 50 + '%' }" /></div><strong>{{ (result.saltRatio * 100).toFixed(1) }}%</strong></div>
      <p class="note">海水质量 <b>{{ result.waterMass.toFixed(1) }} kg</b>　盐质量 <b>{{ result.saltMass.toFixed(3) }} kg</b></p>
      <p class="note">盐度的千分数 = 盐质量 ÷ 海水质量 × 1000</p>
    </section>
    <section>
      <h3>过程解读</h3>
      <p class="explain">{{ explanation }}</p>
      <p class="note">{{ params.opening === 0 ? '海区封闭，外海海水不影响湾内盐度。' : '海水交换使本海区盐度趋近这一情境下的外海盐度 ' + sourceSalinity[params.current] + '‰。' }}</p>
    </section>
  </div>
</template>

<style scoped>
.dashboard { padding: 17px 18px 0; font-size: 15px; line-height: 1.5; font-variant-numeric: tabular-nums; }
.instant { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; color: #287885; font-size: 13px; }
.instant::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #329c9d; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
h3 { font-size: 18px; font-weight: 700; color: var(--sal-ink); }
h4 { font-size: 15px; font-weight: 650; }
section + section { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--sal-line); }
.salinity { display: flex; align-items: baseline; gap: 4px; margin: 6px 0 8px; font: 600 30px/1.06 Arial, sans-serif; color: #176d88; }
.salinity strong { font-size: 57px; letter-spacing: -1.4px; }
.baseline { font-size: 14px; color: var(--sal-muted); }
output { padding: 3px 8px; background: #dff2f3; border: 1px solid #bddee2; border-radius: 6px; color: #0f7386; font-size: 16px; font-weight: 650; }
button { color: var(--sal-teal); background: transparent; font-size: 13px; cursor: pointer; }
.track { height: 9px; border-radius: 8px; overflow: hidden; background: #dfeaf0; }
.track b { display: block; height: 100%; background: var(--sal-teal); border-radius: inherit; }
.comparison { font-size: 14px; color: var(--sal-muted); margin-top: 13px; }
.comparison .track { margin-top: 6px; }
.comparison strong { font-size: 16px; }
.base .track b { background: #96afbd; }
.current strong { color: var(--sal-teal); }
.saved strong { color: #9d6531; }
.warm .track b, .saved .track b { background: #e9a46d; }
small, .note { color: var(--sal-muted); font-size: 12.5px; line-height: 1.65; }
.note, .change, .explain { margin-top: 9px; }
.change { color: #136d83; font-weight: 600; }
.metric { margin-top: 12px; display: grid; grid-template-columns: 36px 1fr 43px; }
.metric strong { text-align: right; }
.mass { grid-template-columns: 60px 1fr 58px; font-size: 14px; }
dl { margin: 14px 0 18px; color: var(--sal-muted); }
dl .row { margin-top: 9px; }
dl .row:nth-child(5) { border-top: 1px dashed #ccdce4; padding-top: 10px; }
dd { color: var(--sal-ink); font-weight: 600; }
.explain { font-size: 16px; line-height: 1.7; }
@media(max-height: 820px) { section + section { margin-top: 14px; padding-top: 12px; } .dashboard { padding-top: 12px; } .salinity strong { font-size: 50px; } }
</style>
