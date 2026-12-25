<script setup lang="ts">
import {computed} from 'vue'
import {shaftDepth,liftFraction,progressBetweenWells,waterFront,pairLeft,pairRight} from './dig-plan'

const props=defineProps<{step:number;progress:number}>()
// 两口井的局部放大图，向左掘进、向右通水。与主剖面共用进度，不另开动画时钟。
const leftDepth=computed(()=>44*shaftDepth(4,props.progress))
const rightDepth=computed(()=>33*shaftDepth(5,props.progress))
const lift=computed(()=>70-48*liftFraction(props.progress))
const digging=computed(()=>progressBetweenWells(props.progress))
const filling=computed(()=>Math.min(1,Math.max(0,(waterFront(props.progress)-pairLeft)/(pairRight-pairLeft))))
const captions=['先确定要挖的路线','两口井之间还有土','土筐沿竖井升到地面','从右井向左井掏挖','渠底向出口缓缓降低']
</script>

<template>
  <div class="kr-evidence kr-profile">
    <div class="ws-key"><b>两井之间</b><span>局部放大示意</span></div>
    <svg viewBox="0 0 244 119" role="img" :aria-label="captions[step]">
      <text x="7" y="15" fill="#315269">山前</text>
      <text x="208" y="15" fill="#315269">下游</text>
      <path d="M4 28 240 58V112H4Z" fill="#e5bf8e"/>
      <path d="M4 93Q96 84 240 102V112H4Z" fill="#d4a26a"/>
      <path d="M4 28 240 58" fill="none" stroke="#9b6138" stroke-width="2"/>
      <path d="M35 32V76L209 87V54" fill="none" stroke="#9c5421" stroke-width="1.6" stroke-dasharray="4 3"/>
      <g fill="#50392b">
        <rect x="27" y="32" width="16" :height="leftDepth+(leftDepth>0?5:0)"/>
        <rect x="201" y="54" width="16" :height="rightDepth+(rightDepth>0?5:0)"/>
      </g>
      <g v-if="step===2" :transform="'translate(35,'+lift+')'">
        <path :d="'M0 '+(17-lift)+'V0'" stroke="#4f3825" stroke-width="1.8"/>
        <path d="M-6 -2H6L4 6H-4Z" fill="#f4c678"/>
      </g>
      <g transform="translate(35 76) rotate(3.62)">
        <rect :x="166-158*digging" y="-8" :width="158*digging" height="13" fill="#50392b"/>
        <path v-if="step===3&&digging<1" :transform="'translate('+(166-158*digging)+',0)'" d="M0 -8V5" stroke="#ffad28" stroke-width="3"/>
        <rect x="0" y="0" :width="174*filling" height="5" fill="#37c8ee"/>
      </g>
      <g v-if="step===3&&digging<1" fill="#76350d">
        <path d="M172 65H78M86 60 78 65 86 70" fill="none" stroke="#76350d" stroke-width="2.6"/>
        <text x="120" y="59" text-anchor="middle">掘进</text>
      </g>
      <g v-if="step===4" fill="#084d73">
        <path d="M78 65H172M164 60 172 65 164 70" fill="none" stroke="#084d73" stroke-width="2.6"/>
        <text x="122" y="59" text-anchor="middle">水流</text>
      </g>
    </svg>
    <strong>{{step===3&&digging===1?'两井之间已经挖通':captions[step]}}</strong>
  </div>
</template>
