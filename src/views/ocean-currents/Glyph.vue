<script setup lang="ts">
withDefaults(defineProps<{name:string;size?:number}>(),{size:19})
const paths:Record<string,string>={
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20ZM4 6.5q8 3 16 0M4 17.5q8-3 16 0',
  map:'m2 5 7-3 7 3 6-3v17l-6 3-7-3-7 3ZM9 2v17M16 5v17',
  peru:'M6 12Q14 2 22 12q-8 10-16 0L2 16V8l4 4M17 11h.2M15 6l-4-2-1 3M15 18l-4 2-1-3',
  compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 7l-3 7-7 3 3-7zM12 12h.01',
  wave:'M2 7q2 2 5 0t5 0 5 0 5 0M2 12q2 2 5 0t5 0 5 0 5 0M2 17q2 2 5 0t5 0 5 0 5 0',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',right:'M4 12h16m-6-6 6 6-6 6',
}
</script>
<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name]"/></svg>
</template>