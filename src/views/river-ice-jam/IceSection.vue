<script setup lang="ts">
import {computed} from 'vue'
import {obstructionName,type IceState} from './model'
const props=defineProps<{v:IceState}>()
const caption=computed(()=>{
  const v=props.v
  const kind=obstructionName(v)
  if(kind==='冰坝')return '冰排叠起 · 冰坝'
  if(kind==='冰塞')return '碎冰下插 · 冰塞'
  if(kind)return kind
  return v.downIce+v.upIce>0?'冰盖与水流':'畅流'
})
const cut=computed(()=>{
  const {level,downIce,upIce,thickness,jam,season}=props.v
  const top=29-level*3.6,h=4+thickness*2.6
  const crest=29+(top-29)*.6
  return {top,h,crest,water:'M0 '+top+'H120 C148 '+top+' 151 29 186 29 H300 V59 H0Z',
    up:upIce*145,down:downIce*155,
    pack:jam*(season==='freeze'?1:.74)}
})
</script>

<template>
  <svg class="ij-cut" viewBox="0 0 300 60" role="img" :aria-label="'河道纵剖面，左为上游，右为下游。'+caption">
    <rect width="300" height="60" rx="7" fill="#eaf4fb"/>
    <path :d="cut.water" fill="#499fc4"/>
    <path d="M0 51 Q35 50 86 53T136 52Q144 50 163 52L300 54V60H0Z" fill="#9e8163"/>
    <g fill="#fbffff" stroke="#68accc" stroke-width=".9">
      <rect x="0" :y="cut.top-cut.h*.3" :width="cut.up" :height="cut.h" rx="1.5"/>
      <rect :x="300-cut.down" :y="29-cut.h*.3" :width="cut.down" :height="cut.h" rx="1.5"/>
    </g>
    <g v-if="v.jam>.005" :transform="'translate(143 '+cut.crest+') scale('+cut.pack+')'" fill="#f8fdff" stroke="#78b9d3">
      <template v-if="v.season==='open'">
        <path v-for="i in 11" :key="i" d="M-11 -4 L9 -5 L12 2 L-10 4Z"
          :transform="'translate('+((i%4)*15-20)+' '+(10-Math.floor(i/4)*10)+') rotate('+(i%2?24:-22)+')'"/>
      </template>
      <template v-else>
        <path d="M-39 0H4L10 4H55L47 10L22 16L4 20L-17 13Z" fill="#cbe6f3"/>
        <circle v-for="i in 35" :key="i" :cx="(i%9)*8-28+Math.sin(i)*3" :cy="2+4*Math.floor(i/9)+2*Math.cos(i)" r="3"/>
      </template>
    </g>
    <path d="M27 42h40l-6-4m6 4-6 4M224 44h40l-6-4m6 4-6 4" stroke="#fff0a4" stroke-width="2" fill="none"/>
    <g fill="#24516f" font-size="11"><text x="7" y="12">上游</text><text x="150" y="12" text-anchor="middle">{{caption}}</text><text x="292" y="12" text-anchor="end">下游</text></g>
  </svg>
</template>
