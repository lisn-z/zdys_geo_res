<script setup lang="ts">
import {computed} from 'vue'
import {sample,type Conditions,type IceState} from './model'
import {threshold} from './terrain'
const props=defineProps<{v:IceState,options:Conditions}>()
const y=(h:number)=>88-h*19
function line(c:Conditions){
  return Array.from({length:101},(_,i)=>(i?'L':'M')+(12+2.76*i)+' '+y(sample(c,i/100).level)).join('')
}
// 改变时间轴只更新圆点，实验条件变化才重算曲线。
const path=computed(()=>line(props.options))
const control=computed(()=>line({...props.options,defense:'none'}))
</script>
<template>
  <svg class="ij-chart" viewBox="0 0 300 109" role="img" aria-label="上游水位涨幅，橙色虚线为低滩标杆地面高度">
    <rect width="300" height="109" fill="#eaf4fb" rx="10"/>
    <path :d="path+'V88H12Z'" fill="#a4dcf5" opacity=".65"/>
    <path d="M12 10V88H289" stroke="#94b8cc" fill="none"/>
    <path :d="'M12 '+y(threshold)+'h277'" stroke-dasharray="4 3" stroke="#bd6135" stroke-width="1.6"/>
    <path v-if="options.defense!=='none'" :d="control" stroke="#65768e" fill="none" stroke-width="1.7" stroke-dasharray="3 3"/>
    <path :d="path" stroke="#08639d" stroke-width="2.6" fill="none"/>
    <path :d="'M'+(12+276*v.progress)+' 8V88'" stroke="#1a5477" stroke-dasharray="2 2"/>
    <circle :cx="12+276*v.progress" :cy="y(v.level)" r="5" :fill="v.flooded?'#cd4e20':'#065b94'" stroke="white" stroke-width="2"/>
    <g font-size="11" fill="#265674"><text x="17" y="17">水位涨幅</text><text x="17" :y="y(threshold)-5" fill="#95441f">低滩地面</text>
      <text x="12" y="102">起点</text><text x="289" y="102" text-anchor="end">终点</text>
    </g>
  </svg>
</template>
