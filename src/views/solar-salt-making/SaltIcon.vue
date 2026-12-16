<script setup lang="ts">
withDefaults(defineProps<{ name: string; size?: number }>(), { size: 20 })
const paths: Record<string, string[]> = {
 info:['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0','M12 11v6m0-10v.1'],
 reset:['M3 10a9 9 0 1 1 2 8','M3 4v6h6'], close:['m6 6 12 12M6 18 18 6'],
 play:['m8 4 12 8-12 8Z'], pause:['M8 4v16M16 4v16'], check:['m5 12 4 4L20 5'],
 arrow:['M5 12h14m-6-6 6 6-6 6'], chevron:['m9 5 7 7-7 7'],
 box:['m12 2 9 5v10l-9 5-9-5V7Z','m3 7 9 5 9-5M12 12v10'],
 top:['M4 4h16v16H4Z','M4 12h16M12 4v16'], focus:['M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6','M9 12h6M12 9v6'],
 sun:['M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0','M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5'],
 wind:['M3 8h12a3 3 0 1 0-3-3','M2 12h17a3 3 0 1 1-3 3','M4 17h6a2 2 0 1 1-2 2'],
 drop:['M12 2S4 10 4 15a8 8 0 0 0 16 0c0-5-8-13-8-13Z'],
 crystal:['m12 2 9 5v10l-9 5-9-5V7Z','M3 7l9 5 9-5M12 12v10'],
 chart:['M4 3v17h17','m7 13 4-5 4 2 5-6'], save:['M4 3h13l4 4v14H3V3Z','M7 3v6h10V3M7 21v-8h10v8'],
 download:['M12 3v12m-5-5 5 5 5-5','M4 16v5h16v-5'], trash:['M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'],
 book:['M12 5s-5-3-10-1v16c5-2 10 1 10 1s5-3 10-1V4c-5-2-10 1-10 1Z','M12 5v16'],
 hand:['M8 12V6a2 2 0 0 1 4 0v6-8a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v8c0 5-3 7-7 7-3 0-5-2-7-5l-3-4c-1-2 2-3 3-1l2 2'],
 gate:['M5 3v18M19 3v18M3 4h18M7 10h10v8H7Z','M12 10V3'],
 rake:['m5 20 10-12M11 4l9 8M10 6l-2 3m5-1-2 3m5-1-2 3m5-1-2 3'],
 mud:['M3 10h18l-3 11H6Z','m6 10 3-6h6l3 6M8 13l1 6m7-6-1 6M12 13v6'],
 seawater:['M5 7h14l-2 14H7Z','M8 7V5a4 4 0 0 1 8 0v2M7 12c3-3 7 3 10 0'],
 brine:['M5 7h14l-2 14H7Z','M8 7V5a4 4 0 0 1 8 0v2M7 12c3-3 7 3 10 0','M12 15v3m-1.5-1.5h3'],
 scraper:['m5 20 9-11M10 4l10 8-4 4-10-8Z'], panel:['M3 4h18v16H3Z','M15 4v16'],
 salt:['M10 3h4v3h-4Z','M12 6v7','M7 13h10v4c0 3-3 5-5 5s-5-2-5-5Z','m9 16 1-1m4 0 1 1M12 18v.1'],
 clock:['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0','M12 6v6l4 2'],
}
</script>
<template><svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path v-for="(d,i) in paths[name] || paths.info" :key="i" :d="d" /></svg></template>
