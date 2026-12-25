<script setup lang="ts">
import {computed} from 'vue'
import type {Sample} from './model'
const props=defineProps<{series:Sample[],other?:Sample[],s:Sample}>()
const emit=defineEmits<{seek:[number]}>()
const max=computed(()=>Math.max(20,Math.ceil(Math.max(...props.series.concat(props.other??[]).map(v=>v.flow))/20)*20))
const x=(m:number)=>28+(m-1)*23.5
const y=(q:number)=>102-91*q/max.value
const path=(samples:Sample[])=>samples.map((s,i)=>(i?'L':'M')+x(s.month)+' '+y(s.flow)).join('')
function pick(e:PointerEvent){
  const chart=e.currentTarget as SVGSVGElement
  const m=chart.getScreenCTM()
  if(!m)return
  if(e.type==='pointerdown')chart.setPointerCapture(e.pointerId)
  if(!chart.hasPointerCapture(e.pointerId))return
  const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse())
  emit('seek',Math.round(Math.max(0,Math.min(11,(pt.x-28)/23.5))*100)/100+1)
}
</script>
<template>
  <svg class="rr-hydro" viewBox="0 0 300 126" aria-label="月均流量过程线，可拖动选择月份" @pointerdown.prevent="pick" @pointermove="pick">
    <g v-for="q in [0,max/2,max]" :key="q">
      <path :d="'M28 '+y(q)+'h259'" stroke="#c9deec" stroke-dasharray="3 3"/>
      <text x="22" :y="y(q)+4" text-anchor="end">{{q}}</text>
    </g>
    <path :d="path(series)+'V102H28Z'" fill="#88d3f5" opacity=".36"/>
    <path :d="path(series)" stroke="#0f70a5" fill="none" stroke-width="2.6" stroke-linejoin="round"/>
    <path v-if="other" :d="path(other)" stroke="#b45920" stroke-width="2" stroke-dasharray="5 4" fill="none"/>
    <g v-for="v in series" :key="v.month">
      <circle :cx="x(v.month)" :cy="y(v.flow)" r="2" fill="#136d9e"/>
      <text :x="x(v.month)" y="118" text-anchor="middle">{{v.month}}</text>
    </g>
    <path :d="'M'+x(s.month)+' 5V104'" stroke="#184764" stroke-dasharray="3 3"/>
    <circle :cx="x(s.month)" :cy="y(s.flow)" r="5" stroke="white" stroke-width="2" fill="#076393"/>
  </svg>
</template>
