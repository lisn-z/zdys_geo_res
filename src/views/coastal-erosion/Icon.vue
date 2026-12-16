<script setup lang="ts">
withDefaults(defineProps<{ name: string; size?: number }>(), { size: 20 })
const paths: Record<string, string[]> = {
  info: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M12 11v6m0-10v.1'],
  reset: ['M3 10a9 9 0 1 1 2 8', 'M3 4v6h6'],
  close: ['m6 6 12 12M6 18 18 6'], play: ['m8 4 12 8-12 8Z'], pause: ['M8 4v16M16 4v16'],
  panel: ['M3 4h18v16H3Z', 'M15 4v16'],
  eye: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
  top: ['M4 4h16v16H4Z', 'M4 12h16M12 4v16'],
  walk: ['M14 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4', 'm9 21 3-7-3-4 4-2 3 5 4 1', 'm5 13 2-4 6-1m-1 6 4 3 1 4'],
  save: ['M4 3h13l4 4v14H3V3Z', 'M7 3v6h10V3M7 21v-8h10v8'],
  section: ['M3 18h18M4 12l4-5 4 7 4-9 4 7', 'M12 3v18'],
  wind: ['M3 8h12a3 3 0 1 0-3-3', 'M2 12h17a3 3 0 1 1-3 3', 'M4 17h6a2 2 0 1 1-2 2'],
  arrow: ['M12 20V4m-6 6 6-6 6 6'],
  trash: ['M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'],
}
</script>
<template><svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path v-for="(d, i) in paths[name] || paths.info" :key="i" :d="d" /></svg></template>
