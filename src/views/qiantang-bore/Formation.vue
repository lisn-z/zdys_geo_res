<script setup lang="ts">
import {computed} from 'vue'
import {bed,halfWidth,surface,waveMarks,type Bore} from './model'

const props=defineProps<{state:Bore}>()
const v=computed(()=>props.state)
const marks=computed(()=>waveMarks(v.value))
// 理想月潮：以地月连线为参照，橙点在一个太阴日内依次经过两侧潮隆。
// 该小图展示完整周期，主场景仅追踪其中一次传入杭州湾的涨潮波。
const orbit=computed(()=>Math.min(1,v.value.progress/.12))
const height=(phase:number)=>Math.sin(2*Math.PI*phase)**2
const trace=Array.from({length:101},(_,i)=>[201+1.12*i,77-41*height(i/100)]).join(' ')
const phaseText=computed(()=>{
  const t=orbit.value
  if(t<.035||t>=.965||Math.abs(t-.5)<.035)return '低潮'
  if(Math.abs(t-.25)<.06)return '向月侧高潮'
  if(Math.abs(t-.75)<.06)return '背月侧高潮'
  return t%0.5<.25?'涨潮':'落潮'
})
const width=computed(()=>Math.round(100*halfWidth(v.value,v.value.progress)/halfWidth(v.value,0)))
const separation=computed(()=>Math.round((marks.value.lead-marks.value.rear)/.16*100))
const paths=Array.from({length:121},(_,i)=>i/120)
const z=(x:number)=>29*halfWidth(v.value,x)/99
const bay=computed(()=>paths.map(t=>[10+t*300,53-z(t*.63)]).concat(
  paths.map(t=>[310-t*300,53+z((1-t)*.63)])
).join(' '))
const x=(p:number)=>160+(p-v.value.progress)*1370
const y=(p:number)=>51-surface(v.value,p)*6.8
const strip=(height:(p:number)=>number)=>paths.map(t=>{
  const p=v.value.progress+(t-.5)*300/1370
  return [x(p),height(p)]
}).join(' ')
const wave=computed(()=>strip(y))
const sand=computed(()=>strip(p=>51-bed(v.value,p)*6.8))
</script>

<template>
  <figure v-if="state.progress<.625" class="qb-demo">
    <template v-if="state.progress<.125">
      <figcaption>理想月潮 · 一个太阴日<span>{{phaseText}}</span></figcaption>
      <svg viewBox="0 0 320 110" role="img" aria-label="橙点随地球自转，依次进入向月和背月两个潮隆，一个太阴日出现两次高潮与两次低潮">
        <ellipse cx="72" cy="49" rx="65" ry="34" fill="#45b6dc"/>
        <circle cx="72" cy="49" r="29" fill="#176394"/>
        <g :transform="'rotate('+(-360*orbit)+' 72 49)'">
          <path d="M52 33q10 3 18-7l10 2 4 11-17 5 1 10-10 3-10-14M77 60l15-11 5 8-11 13-12 4Z" fill="#92ca87"/>
          <circle cx="72" cy="78" r="5" fill="#ff862d" stroke="white" stroke-width="1.8"/>
        </g>
        <text x="72" y="54" text-anchor="middle" fill="white">地球</text>
        <path d="M137 49h16" stroke="#50829a" stroke-dasharray="3 3"/>
        <circle cx="168" cy="49" r="13" fill="#839aaa"/>
        <circle cx="164" cy="45" r="4" fill="#697f95"/>
        <text x="168" y="81" text-anchor="middle">月球</text>
        <g v-for="s in [-1,1]" :key="s" :transform="'translate('+(72+s*52)+' 0)'">
          <path d="M0 20V37" stroke="#235c79"/>
          <text y="14" text-anchor="middle">{{s===1?'向月':'背月'}}</text>
        </g>
        <text x="72" y="103" text-anchor="middle">橙点随地球自转</text>
        <text x="256" y="19" text-anchor="middle">橙点的潮位</text>
        <path d="M201 36H313M201 77H313" stroke="#7096ac" stroke-dasharray="3 3"/>
        <path :d="'M'+trace+' L313 82H201Z'" fill="#a5ddf4"/>
        <polyline :points="trace" stroke="#1379a8" stroke-width="2.3" fill="none"/>
        <path :d="'M'+(201+112*orbit)+' 29V82'" stroke="#b45110" stroke-dasharray="3 2"/>
        <circle class="qb-reading" :cx="201+112*orbit" :cy="77-41*height(orbit)" r="4.6" fill="#ff862d" stroke="#813612"/>
        <text x="256" y="103" text-anchor="middle">两涨两落</text>
      </svg>
    </template>
    <template v-else-if="state.progress<.375">
      <figcaption>俯视 · 潮波进入河口<span>此处宽约为湾口的 {{width}}%</span></figcaption>
      <svg viewBox="0 0 320 98" role="img" aria-label="俯看两岸间距和潮波的位置">
        <polygon :points="bay" fill="#87d1e9" stroke="#267da6" stroke-width="1.3"/>
        <g v-for="i in [0,1,2]" :key="i" :transform="'translate('+(20+i*124)+' 53)'">
          <path d="M0 0H28m-7-5 7 5-7 5" stroke="white" stroke-width="3" fill="none"/>
        </g>
        <g :transform="'translate('+(10+state.progress*300/.63)+' 53)'">
          <path :d="'M0 '+(-z(state.progress))+'V'+z(state.progress)" stroke="#a73e0d" stroke-width="3"/>
          <path v-for="s in [-1,1]" :key="s" :d="'M-5 '+s*(z(state.progress)-7)+'L0 '+s*z(state.progress)+'L5 '+s*(z(state.progress)-7)" stroke="#a73e0d" fill="none" stroke-width="2"/>
        </g>
        <text x="10" y="17">外海</text>
        <text x="308" y="17" text-anchor="end">上游</text>
        <text x="160" y="96" text-anchor="middle">看红线量出的江面宽度</text>
      </svg>
    </template>
    <template v-else>
      <figcaption>侧看 · 同一道潮波<span>前后间距约为入湾时的 {{separation}}%</span></figcaption>
      <svg viewBox="0 0 320 98" role="img" aria-label="后部和前部的两个标记随同一潮波向上游传播，水平间距缩短时波面变陡">
        <path :d="'M'+wave+' L310 98 H10Z'" fill="#81d2eb"/>
        <path :d="'M'+sand+' L310 98 H10Z'" fill="#d9b382"/>
        <polyline :points="wave" stroke="#165b89" fill="none" stroke-width="2"/>
        <path :d="'M'+x(marks.rear)+' 21H'+x(marks.lead)" stroke="#365769" stroke-width="1.7"/>
        <g v-for="key in (['rear','lead'] as const)" :key="key" :transform="'translate('+x(marks[key])+' 0)'">
          <path :d="'M0 18V'+y(marks[key])" stroke="#24465c" stroke-width="1.3" stroke-dasharray="3 2"/>
          <circle :cy="y(marks[key])" r="4.5" :fill="key==='rear'?'#ff7929':'#03dbef'" stroke="#173c57" stroke-width="1.4"/>
        </g>
        <text x="15" y="15" fill="#a4410a">橙 · 后部快</text>
        <text x="305" y="15" fill="#075a85" text-anchor="end">蓝 · 前部慢</text>
        <text x="160" y="90" text-anchor="middle">水下沙坎</text>
      </svg>
    </template>
  </figure>
</template>

<style scoped>
.qb-demo{margin:3px 0 8px;padding:9px 10px 6px;background:#e3f2fa;border-radius:10px;color:#15496e}
.qb-demo figcaption{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:12px;line-height:1.45;font-weight:700;flex-wrap:wrap}
.qb-demo figcaption span{font-size:11px;color:#355975;font-weight:500}
.qb-demo svg{display:block;width:100%;max-height:112px;fill:#174567;font:600 14px system-ui}
</style>
