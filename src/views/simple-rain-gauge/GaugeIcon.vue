<script setup lang="ts">
withDefaults(defineProps<{ name: string; size?: number }>(), { size: 20 })

const paths: Record<string, string[]> = {
  info: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M12 11v6m0-10v.1'],
  reset: ['M3 10a9 9 0 1 1 2 8', 'M3 4v6h6'],
  close: ['m6 6 12 12M6 18 18 6'],
  play: ['m8 4 12 8-12 8Z'],
  pause: ['M8 4v16M16 4v16'],
  check: ['m5 12 4 4L20 5'],
  arrow: ['M5 12h14m-6-6 6 6-6 6'],
  chevron: ['m9 5 7 7-7 7'],
  panel: ['M3 4h18v16H3Z', 'M15 4v16'],
  box: ['m12 2 9 5v10l-9 5-9-5V7Z', 'm3 7 9 5 9-5M12 12v10'],
  top: ['M4 4h16v16H4Z', 'M4 12h16M12 4v16'],
  focus: ['M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6', 'M9 12h6M12 9v6'],
  base: ['m3 15 9-5 9 5-9 5Z', 'M3 15v3l9 5 9-5v-3M12 20v3', 'M7 12V9m10 3V9'],
  cylinder: ['M6 5a6 2 0 0 0 12 0 6 2 0 0 0-12 0', 'M6 5v14a6 2 0 0 0 12 0V5', 'M9 10h3m-3 4h3'],
  scale: ['M7 2h10v20H7Z', 'M7 6h5M7 10h3M7 14h5M7 18h3'],
  bottle: ['M9 2h6v4l3 5v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9l3-5Z', 'M9 6h6M6 14h12'],
  funnel: ['M3 3h18l-7 9v8l-4 2V12Z', 'M6 7h12'],
  shield: ['m12 2 8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5Z', 'm8 12 3 3 5-6'],
  rain: ['M6 12a4 4 0 1 1 1-8 6 6 0 0 1 11 2 3 3 0 0 1 0 6Z', 'm7 16-1 3m6-3-1 3m6-3-1 3'],
  cloud: ['M6 18a5 5 0 1 1 1-10 6 6 0 0 1 11 1 4.5 4.5 0 0 1 0 9Z'],
  drop: ['M12 2S4 10 4 15a8 8 0 0 0 16 0c0-5-8-13-8-13Z'],
  eye: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
  move: ['M12 2v20M2 12h20', 'm8 6 4-4 4 4m-8 12 4 4 4-4M6 8l-4 4 4 4m12-8 4 4-4 4'],
  compare: ['M8 3v18m8-18v18', 'M3 7h10m-3-3 3 3-3 3m1 7h10m-3-3 3 3-3 3'],
  calendar: ['M3 5h18v16H3Z', 'M7 2v6m10-6v6M3 10h18M7 14h2m6 0h2m-10 4h2m6 0h2'],
  settings: ['m10 2-.7 3-2.5 1.4-3-.8-2 3.5L4 11v2l-2.2 1.9 2 3.5 3-.8L9.3 19l.7 3h4l.7-3 2.5-1.4 3 .8 2-3.5L20 13v-2l2.2-1.9-2-3.5-3 .8L14.7 5 14 2Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
  chart: ['M4 3v17h17', 'm7 13 4-5 4 2 5-6'],
  save: ['M4 3h13l4 4v14H3V3Z', 'M7 3v6h10V3M7 21v-8h10v8'],
  download: ['M12 3v12m-5-5 5 5 5-5', 'M4 16v5h16v-5'],
  trash: ['M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'],
  book: ['M12 5s-5-3-10-1v16c5-2 10 1 10 1s5-3 10-1V4c-5-2-10 1-10 1Z', 'M12 5v16'],
  hand: ['M8 12V6a2 2 0 0 1 4 0v6-8a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v8c0 5-3 7-7 7-3 0-5-2-7-5l-3-4c-1-2 2-3 3-1l2 2'],
  clock: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M12 6v6l4 2'],
  sun: ['M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0', 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5'],
  wind: ['M3 8h12a3 3 0 1 0-3-3', 'M2 12h17a3 3 0 1 1-3 3', 'M4 17h6a2 2 0 1 1-2 2'],
  pin: ['M19 9c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 14 0Z', 'M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
  warning: ['m12 2 10 19H2Z', 'M12 8v6m0 3v.1'],
}
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path v-for="(d, i) in paths[name] || paths.info" :key="i" :d="d" />
  </svg>
</template>
