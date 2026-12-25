<script setup lang="ts">
import {computed} from 'vue'
import {middleProfile} from './middle-flow'
import {eastPosition} from './east'
import {high} from './east-land'
const props=defineProps<{p:number;middle:boolean;flowing:boolean}>()
// 横坐标与场景巡查位置一致。蓝线为水路位置，隧洞内不表示自由水面。
const track=computed<[number,number][]>(()=>props.middle?middleProfile():
  Array.from({length:281},(_,i):[number,number]=>[i/280,high(eastPosition(i/280))]))
const x=(p:number)=>10+280*p
const y=(h:number)=>props.middle?65-h*3.05:92-h*4
const line=computed(()=>track.value.map(([p,h])=>x(p)+','+y(h)).join(' '))
const marker=computed(()=>{
  const i=track.value.findIndex(pt=>pt[0]>=props.p)
  if(i<=0)return y(track.value[0]![1])
  const [a,h]=track.value[i-1]!,[b,j]=track.value[i]!
  return y(h+(j-h)*(props.p-a)/(b-a))
})
</script>
<template>
  <svg class="sn-profile" viewBox="0 0 300 106" role="img" aria-label="南北输水纵剖面，蓝色为渠道和隧洞位置">
    <rect width="300" height="106" rx="8" fill="#e6f3fa"/>
    <path :d="middle?'M0 25L100 30 114 60 160 61 175 33 199 33 209 51 231 51 240 35 300 38V106H0Z':'M0 90L24 78 75 77 90 65 115 64 129 49 170 48 188 32 203 31 211 35 232 35 240 31 300 42V106H0Z'" fill="#d2b38d"/>
    <path v-if="middle" d="M118 31V60M138 32V60M157 32V60" stroke="#877a69" stroke-width="5"/>
    <path v-if="middle" d="M112 56H164L160 62H114Z" fill="#51afcc"/>
    <path :d="middle?'M202 40H236L231 51H207Z':'M206 25H236L232 35H211Z'" fill="#b68443"/>
    <polyline :points="line" fill="none" stroke="white" stroke-width="8" stroke-linejoin="round"/>
    <polyline :points="line" fill="none" :stroke="flowing?'#1471ad':'#758c97'" stroke-width="4" stroke-linejoin="round"/>
    <g font-size="12" fill="#153b56" text-anchor="middle">
      <text x="68" :y="middle?16:51">{{middle?'自流':'分级提升'}}</text>
      <text x="144" :y="middle?20:33">{{middle?'渡槽':'湖泊'}}</text>
      <text x="220" :y="middle?27:17">黄河</text>
      <text x="220" :y="middle?100:76">穿黄隧洞</text>
    </g>
    <circle :cx="x(p)" :cy="marker" r="5.2" fill="#ffb843" stroke="#603a10" stroke-width="1.7"/>
  </svg>
</template>
