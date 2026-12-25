<script setup lang="ts">
import { ref } from 'vue'

const profiles = [
  { id: 'composite', name: '成层火山', note: '熔岩与火山碎屑反复堆叠，山坡常上陡下缓，剖面可见多层堆积物。' },
  { id: 'shield', name: '盾状火山', note: '流动性强的熔岩能流到远处。多层熔岩铺展，形成宽广平缓的山坡。' },
  { id: 'cinder', name: '火山渣锥', note: '喷出的火山渣落在火口周围，堆成陡坡，顶部常留有碗状火山口。' },
  { id: 'dome', name: '熔岩穹丘', note: '黏稠的熔岩很难流远，在喷口附近不断挤出，堆成陡峭的丘体。' },
] as const

const selected = ref<(typeof profiles)[number]>(profiles[0])
</script>

<template>
  <section class="cone-profiles" aria-label="火山形态对比">
    <div class="profile-heading">
      <strong>火山形态对比</strong>
      <span>剖面示意 · 比例尺不同</span>
    </div>
    <div class="profile-choices" role="group" aria-label="选择火山形态，查看形成原因">
      <button v-for="item in profiles" :key="item.id" type="button" class="profile-choice"
        :aria-pressed="selected.id === item.id" @click="selected = item">
        <svg viewBox="0 0 160 60" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
          <path d="M2 51H158L150 56L117 55L99 57H39L21 55H9Z" fill="#ceb292" />
          <path d="M5 51H155M24 54H47M115 54H135" stroke="#71544a" stroke-width="1.3" />
          <g v-if="item.id === 'composite'">
            <path d="M7 51Q26 48 42 39L51 32L58 28L72 6L77 7L80 13L85 6L89 7L99 23L105 28L108 33Q126 46 153 51Z"
              fill="#865142" stroke="#543b34" stroke-width="2" />
            <path d="M15 50Q49 44 64 23L73 8L79 14L86 8L95 22Q112 43 143 50L125 48L103 38L84 20L75 18L59 36L38 46Z"
              fill="#e8ac70" />
            <path d="M38 50Q61 42 74 25L85 25L98 38L121 50L106 48L85 34L73 34L61 44Z" fill="#da7851" />
            <path d="M57 50L74 40L86 40L103 50L87 46H72Z" fill="#f3c591" />
            <path d="M78 57L78 22L76 11L81 16L85 10L82 26L83 57M81 45L94 31L83 51"
              fill="#ff8636" stroke="#a33820" stroke-width="1.5" />
          </g>
          <g v-else-if="item.id === 'shield'">
            <path d="M4 51Q26 49 48 42Q62 37 73 36L77 38H84L87 36Q104 38 120 44L156 51Z"
              fill="#77473a" stroke="#563c35" stroke-width="2" />
            <path d="M20 50Q44 46 71 38L76 40H88Q118 44 142 50L108 46L84 42H71L55 45Z" fill="#d98053" />
            <path d="M44 50L68 45L89 44L119 50L85 47H70Z" fill="#f2c68f" />
            <path d="M78 57L79 39H82L83 57M82 40Q110 40 134 48" fill="#ff8839" stroke="#b44d28" stroke-width="1.4" />
          </g>
          <g v-else-if="item.id === 'cinder'">
            <path d="M16 51L25 47L41 36L45 35L64 21L68 23Q80 46 93 23L96 21L110 31L117 34L126 41L144 51Z"
              fill="#b86242" stroke="#613d33" stroke-width="2" />
            <path d="M31 50L67 27L74 34L51 50ZM85 35L94 27L131 50H112Z" fill="#e29763" />
            <path d="M32 46L61 27M40 49L68 31M59 48L73 38M91 31L120 49M101 28L129 46M88 38L102 48"
              fill="none" stroke="#633b32" stroke-width="3" stroke-dasharray="0.8 5.3 1 4.3" />
            <path d="M63 49L74 39H88L97 49M51 35L58 31M104 38L112 43"
              fill="none" stroke="#ffd29b" stroke-width="2.2" stroke-dasharray="0.6 5" />
            <path d="M77 57L78 34H83L82 57" fill="#fa883c" stroke="#a33820" stroke-width="1.5" />
          </g>
          <g v-else>
            <path d="M23 51L34 46L42 39L45 28L54 19L60 21L66 13L76 11L82 13L88 10L100 14L103 20L111 22L118 35L119 41L136 51Z"
              fill="#9b5744" stroke="#593b34" stroke-width="2" />
            <path d="M41 50L51 38L55 23L60 24L58 34L63 29L68 16L77 14Q63 28 61 43L53 50ZM112 49L107 32L99 26L94 15L88 13L94 29L101 35L105 48Z"
              fill="#e8ab78" />
            <path d="M68 50Q66 38 77 25L82 16L87 26L94 34L98 49L86 45L83 57H77L75 45Z"
              fill="#e47642" stroke="#763d31" stroke-width="1.5" />
            <path d="M79 56L80 35L83 29L83 39L81 56Z" fill="#ffcd74" />
          </g>
        </svg>
        {{ item.name }}
      </button>
    </div>
    <p aria-live="polite" aria-atomic="true">{{ selected.note }}</p>
  </section>
</template>

<style scoped>
.cone-profiles {
  container-type: inline-size;
  color: #382d28;
  font-size: 12px;
}

.cone-profiles .profile-heading {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  line-height: 18px;
  margin-bottom: 6px;
}

.cone-profiles .profile-heading strong {
  color: #382d28;
  font-size: 13px;
}

.cone-profiles .profile-heading span {
  color: #74635a;
  font-size: 11px;
}

.profile-choices {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
}

@container (min-width: 404px) {
  .profile-choices {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.cone-profiles .profile-choices button.profile-choice {
  display: grid;
  justify-items: center;
  align-content: center;
  box-sizing: border-box;
  min-width: 0;
  height: 66px;
  padding: 2px 4px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: #f7f0e5;
  color: #453831;
  font: inherit;
  line-height: 18px;
  cursor: pointer;
}

.cone-profiles .profile-choices button.profile-choice:hover {
  border-color: #cd947b;
}

.cone-profiles .profile-choices button.profile-choice[aria-pressed="true"] {
  color: #993f27;
  background: #ffe5cf;
  border-color: #b95b3b;
  font-weight: 700;
}

.cone-profiles .profile-choice:focus-visible {
  outline: 2px solid #993f27;
  outline-offset: 1px;
}

.cone-profiles .profile-choice svg {
  display: block;
  width: 100%;
  max-width: 112px;
  height: 42px;
}

.cone-profiles p {
  margin: 6px 0 0;
  color: #4d3e35;
  font-size: 12px;
  line-height: 18px;
  text-align: left;
  text-wrap: balance;
}
</style>
