<script setup lang="ts">
import { computed } from 'vue'
import { captureBeat } from './basin'
import { fade } from './basin-relief'

const props=defineProps<{q:number;playing:boolean}>()
const emit=defineEmits<{ replay:[], visit:[number] }>()
const beat=computed(()=>captureBeat(props.q))
const t=computed(()=>beat.value.phase)
const hollow=computed(()=>fade(.07,.41,t.value))
const fall=computed(()=>fade(.45,.72,t.value))
const lip=computed(()=>154-54*fade(.49,.62,t.value))
const steps=[
  {name:'冲脚',t:.21,text:'水顺坡跌下，冲走坎脚的泥沙。'},
  {name:'悬空',t:.42,text:'底下被掏空，上面的土块失去支撑。'},
  {name:'崩落',t:.61,text:'土块靠重力坠下，碎屑被水带走。'},
  {name:'后退',t:.94,text:'旧坎边塌掉，新坎边留在上游。'},
]
const active=computed(()=>t.value<.31?0:t.value<.47?1:t.value<.75?2:3)
</script>
<template>
  <div class="rv-headcut rv-section l-glass">
    <header><strong>沟头侧视 · 放大示意</strong><button @click="emit('replay')">慢放一次 ↻</button></header>
    <svg viewBox="0 0 308 153" class="rv-headcut-view" role="img" aria-label="从左向右流的水掏空坎脚，土块坍落，陡坎向左侧上游后退">
      <defs>
        <linearGradient id="river-earth" x2="0" y2="1"><stop stop-color="#d8af73"/><stop offset="1" stop-color="#86643e"/></linearGradient>
        <linearGradient id="river-fall" x2="0" y2="1"><stop stop-color="#4299d7"/><stop offset="1" stop-color="#12689f"/></linearGradient>
      </defs>
      <path d="M0 44L100 53V124L308 133V153H0Z" fill="url(#river-earth)"/>
      <path d="M0 68L98 75M0 90L99 97M0 112L100 119M0 133L308 146" stroke="#573920" stroke-width="2" opacity=".45"/>
      <path :d="'M99 84L'+(153-54*fall)+' 89 Q'+(157-57*hollow)+' 106 '+(159-59*hollow)+' 127L99 125Z'" fill="#b08751"/>
      <g :transform="'translate('+(fall*48)+' '+(fall*32)+') rotate('+(fall*28)+' 126 71)'" :opacity="1-fade(.63,.8,t)">
        <path d="M99 53L154 57L153 89L100 84Z" fill="#e5b47c"/>
        <path d="M100 74L153 78" stroke="#9a683a" stroke-width="2"/>
        <path d="M99 54L103 66L98 74L101 85" fill="none" stroke="#543725" :stroke-width=".4+3*hollow"/>
      </g>
      <path :d="'M0 39L'+lip+' 51 Q'+(lip+15)+' 51 '+(lip+13)+' 74 L'+(lip+18)+' 115 Q'+(lip+30)+' 121 308 125 V135 L'+(lip-4)+' 126 L'+lip+' 106 L'+lip+' 59 L0 47Z'" fill="url(#river-fall)"/>
      <path :class="{running:playing}" :d="'M0 41L'+lip+' 53 Q'+(lip+10)+' 53 '+(lip+10)+' 75 L'+(lip+12)+' 108 Q'+(lip+16)+' 125 305 128'" fill="none" stroke="#efffff" stroke-width="2.2" stroke-dasharray="5 7"/>
      <g v-if="t>.57">
        <path v-for="i in 11" :key="i" :transform="'translate('+(115+(t-.57)*(30*i+24))+' '+(120+6*Math.sin(i+t*17))+') rotate('+(i*16+t*100)+')'" d="M-4 -5L6 -2L3 4L-5 1Z" fill="#bf8a57" stroke="#775136"/>
      </g>
      <path d="M0 25H75l-7 -5m7 5l-7 5M226 110H302l-7 -5m7 5l-7 5" fill="none" stroke="#226999" stroke-width="2"/>
      <text x="5" y="15">上游</text><text x="258" y="101">下游</text>
      <path d="M154 18V123" stroke="#1c4362" stroke-dasharray="3 3" opacity=".85"/>
      <text x="164" y="34">原坎边</text>
      <g v-if="t>.48">
        <path d="M100 25V56M152 22H100L108 17M100 22L108 27" stroke="#c94d2c" stroke-width="2" fill="none"/>
        <text x="110" y="13" style="fill:#a83519">后退</text>
        <text x="55" y="38">新坎边</text>
      </g>
      <g v-else>
        <path d="M208 88L135 104" stroke="#993c1e" stroke-width="1.5"/>
        <circle cx="135" cy="104" r="3" fill="#993c1e"/>
        <text x="195" y="81">{{ active===0?'冲刷坎脚':'底部掏空' }}</text>
      </g>
    </svg>
    <div class="rv-beats">
      <button v-for="(item,i) in steps" :key="item.name" :aria-pressed="active===i" @click="emit('visit',item.t)">{{ i+1 }} {{ item.name }}</button>
    </div>
    <div class="rv-reason">{{ steps[active]?.text }}</div>
  </div>
</template>
<style scoped>
.river-lab .rv-headcut header button {font-size:12px;color:#21527c;background:#e1effa;padding:4px 6px;border-radius:6px}
.river-lab .rv-headcut header button:hover {background:#c7e2f8}
.river-lab .rv-headcut-view {height:auto;max-height:155px;margin:5px 0 8px}
.rv-headcut-view text {font-size:12px;paint-order:stroke;stroke:#f3faff;stroke-width:2}
.rv-beats {display:flex;gap:3px}
.rv-beats button {flex:1;font-size:12px;border-radius:5px;padding:5px 1px;background:#e8f1f9;color:#304f6b}
.rv-beats button:hover {background:#dbeaf7;color:#224e74}
.rv-beats button[aria-pressed=true] {background:#c7e2f8;color:#173d60;font-weight:600}
.rv-reason {font-size:13px;color:#274b6a;line-height:1.55;margin-top:6px}
.running {animation:flow .68s infinite linear}
@keyframes flow {to{stroke-dashoffset:-24}}
@media(max-height:835px),(max-width:720px){
  .river-lab .rv-headcut-view{max-height:109px}
  .river-lab .rv-headcut{padding:8px 10px}
}
</style>
