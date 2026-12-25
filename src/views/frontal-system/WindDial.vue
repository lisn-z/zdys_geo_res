<script setup lang="ts">
defineProps<{bearing:number|null}>()
</script>

<template>
  <svg class="fr-dial" aria-hidden="true" viewBox="-12 -12 24 24" :data-bearing="bearing??'calm'">
    <circle r="10.6" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".54"/>
    <path d="M0 -11V-8 M10 0H9 M0 10V9 M-10 0H-9" stroke="currentColor" stroke-width="1.65"/>
    <circle v-if="bearing===null" r="2.6" fill="currentColor"/>
    <path v-else :transform="'rotate('+bearing+')'" fill="currentColor" d="M0 -8.8L4.9 3.5 1.2 1.4V6H-1.2V1.4L-4.9 3.5Z"/>
  </svg>
</template>

