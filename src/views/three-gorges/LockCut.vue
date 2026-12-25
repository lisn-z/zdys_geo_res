<script setup lang="ts">
import {computed} from 'vue'
import type {lockState} from './locks'
const props=defineProps<{ship:ReturnType<typeof lockState>;descending:boolean}>()
const y=(h:number)=>101-(h-1.7)*5.75
const x=(z:number)=>150+z*3.13
const row=computed(()=>[13,...props.ship.levels,1.7])
const here=computed(()=>props.descending?props.ship.stage+1:5-props.ship.stage)
const edge=(i:number)=>x(12.4*i-31)
// 输水廊道位于闸室底下，水始终从水位较高的一侧流向较低的一侧。
const exchanging=computed(()=>props.ship.opening.every(o=>o===0)&&props.ship.text.includes('随水面'))
const pipe=computed(()=>edge(here.value-(props.descending?0:1)))
</script>
<template>
  <svg viewBox="0 0 300 126" role="img" aria-label="五级船闸动态纵剖面，从左到右依次为上游、第一至第五闸室、下游">
    <rect width="300" height="126" rx="10" fill="#e8f4fa"/>
    <g font-size="12" font-weight="600" text-anchor="middle" fill="#2d536e">
      <text x="24" y="14">上游</text><text x="276" y="65">下游</text>
      <g v-for="(h,i) in row" :key="i">
        <rect :x="edge(i-1)" :y="y(h)" :width="edge(1)-edge(0)+.3" :height="114-y(h)" :fill="here===i?'#1381b8':'#72cbdc'"/>
        <path :d="'M'+edge(i-1)+' '+y(h)+'h39'" stroke="#1176a5" stroke-width="1.5"/>
        <rect :x="edge(i-1)" :y="i===0?51:Math.min(112,52+i*13)" width="39.2" height="9" fill="#868e90"/>
        <path :d="'M'+edge(i-1)+' '+(i===0?58:Math.min(118,59+i*13))+'h39v58h-39Z'" fill="#586775"/>
        <text v-if="i>0&&i<6" :x="edge(i)-19.4" :y="Math.min(118,48+i*13)" fill="#fff">{{i}}</text>
      </g>
      <path v-for="(open,i) in ship.opening" :key="'g'+i" :d="'M'+edge(5-i)+' '+(113-i*13)+'v'+(-36*(1-open))" stroke-width="4" stroke="#374b58"/>
    </g>
    <g v-if="exchanging" :transform="'translate('+pipe+' 0)'">
      <path :d="'M-14 '+(y(row[descending?here:here-1]!)+6)+'V117H14V'+(y(row[descending?here+1:here]!)+6)" fill="none" stroke="#0480ac" stroke-width="4"/>
      <path d="M-14 116H14M5 111L14 116 5 121" stroke="#ffdf87" stroke-width="3" fill="none"/>
    </g>
    <g :transform="'translate('+x(ship.z)+' '+y(ship.y)+') scale('+(descending?1:-1)+' 1)'">
      <path d="M-13 -5H15L10 1H-11Z" fill="#cf4e23" stroke="#8d3a24"/>
      <path d="M-10 -5V-13H-3V-5Z" fill="#fff" stroke="#245067"/>
      <path d="M-8 -10H-5" stroke="#204057" stroke-width="2"/>
      <rect x="-1" y="-10" width="11" height="5" fill="#ffb433"/>
    </g>
    <g fill="#155c7b" font-size="12" text-anchor="middle">
      <text x="207" y="17">{{descending?'下行 →':'← 上行'}}</text>
    </g>
  </svg>
</template>
