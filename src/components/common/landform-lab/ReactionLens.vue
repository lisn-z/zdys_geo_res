<script setup lang="ts">
import {computed,ref,watch,onMounted} from 'vue'
const props=defineProps<{progress:number;water:number;co2:number;rock:number;deposits:boolean;running:boolean}>()
const diagram=ref<SVGSVGElement>();function motion(){if(props.running)diagram.value?.unpauseAnimations();else diagram.value?.pauseAnimations()}watch(()=>props.running,motion);onMounted(motion)
const opening=computed(()=>props.rock?5:5+17*(1-Math.exp(-props.progress*3*(.6+props.water*.4)*(1+props.co2*.35))));
</script>
<template>
 <section class="reaction-lens" aria-label="水与岩石反应的放大动态示意">
  <header><b>{{ deposits?'从溶液重新成为固体':'看水怎样溶解岩石' }}</b><small>微观放大示意</small></header>
  <svg ref="diagram" viewBox="0 0 290 172" role="img" :aria-label="deposits?'二氧化碳逸出，碳酸钙沉淀':'二氧化碳进入水，水沿裂隙溶解碳酸钙并带走离子'">
   <defs><linearGradient id="reaction-rock" x2="1" y2="1"><stop stop-color="#c6c6b7"/><stop offset="1" stop-color="#8b9b8b"/></linearGradient></defs>
   <template v-if="!deposits">
    <path :d="`M20 58H${137-opening}L${141-opening} 92L${133-opening} 137H20Z`" fill="url(#reaction-rock)"/>
    <path :d="`M${151+opening} 58H272V137H${147+opening}L${155+opening} 92Z`" fill="url(#reaction-rock)"/>
    <path d="M20 57H272" stroke="#a68055" stroke-width="9"/>
    <text x="23" y="43">空气、土壤中的 CO₂</text><text x="26" y="91">{{ rock?'不易溶岩体':'石灰岩' }}</text><text x="26" y="109" v-if="!rock">CaCO₃</text>
    <path d="M146 8L146 53L148 88L141 136L240 151" fill="none" stroke="#67b6cf" :stroke-width="opening*1.15" opacity=".45"/>
    <g fill="#d7a149"><circle r="4"><animateMotion path="M55 45 Q100 44 146 57" dur="2.4s" repeatCount="indefinite"/></circle><circle v-if="co2" r="4"><animateMotion path="M100 47 Q124 43 146 57" dur="1.8s" repeatCount="indefinite"/></circle></g>
    <g v-for="i in 6" :key="i"><circle r="3.5" fill="#338eb6"><animateMotion path="M146 8L146 53L148 88L141 136L240 151" :dur="`${6-water}s`" :begin="`${-i*.7}s`" repeatCount="indefinite"/></circle></g>
    <template v-if="!rock"><g v-for="i in 4" :key="i"><circle r="2.5" fill="#f6f4d9" stroke="#65827d"><animateMotion path="M148 95L141 136L240 151" :dur="`${4-water*.6}s`" :begin="`${-i*.7}s`" repeatCount="indefinite"/></circle></g><text x="184" y="122">Ca²⁺、HCO₃⁻</text><text x="179" y="166">随水离开 →</text></template>
   </template>
   <template v-else>
    <path d="M20 20H270V49L180 49L170 88L157 49H20Z" fill="url(#reaction-rock)"/>
    <path d="M20 155H270V142H188L173 116L158 142H20Z" fill="url(#reaction-rock)"/>
    <path d="M170 83Q158 99 170 104Q182 99 170 83" fill="#66bdd6"/>
    <circle r="3" fill="#9b79c0"><animateMotion path="M174 91 Q215 72 229 51" dur="3s" repeatCount="indefinite"/></circle>
    <circle r="3" fill="#9b79c0"><animateMotion path="M174 91 Q215 72 229 51" dur="3s" begin="-1.5s" repeatCount="indefinite"/></circle>
    <circle r="3" fill="#51a7cf"><animateMotion path="M170 95L172 118" dur="1.7s" repeatCount="indefinite"/></circle>
    <text x="210" y="35">CO₂ 逸出</text><text x="24" y="83">洞顶沉淀 ↓</text><text x="24" y="125">洞底沉淀 ↑</text><text x="196" y="103">CaCO₃</text>
   </template>
  </svg>
  <div v-if="!rock" class="reaction-equation" :class="{precipitation:deposits}" aria-label="碳酸钙溶蚀与沉积的可逆反应">
   <span class="reaction-direction">{{ deposits?'← CO₂ 逸出，碳酸钙沉积':'含 CO₂ 的水溶蚀石灰岩 →' }}</span>
   <div class="equation-terms"><span>CaCO₃ + CO₂ + H₂O</span><strong aria-label="可逆反应">⇌</strong><span>Ca²⁺ + 2HCO₃⁻</span></div>
   <small>{{ deposits?'向左：溶解离子重新形成固体碳酸钙。':'向右：岩石中的物质进入水中，随水带走。' }}</small>
  </div>
  <p>{{ rock?'水仍可流动；本模型关闭碳酸盐岩溶蚀。':deposits?'CO₂ 逸出 → 碳酸钙析出，附着在滴水位置。':'含 CO₂ 的水接触岩壁 → 裂隙扩大 → 溶解物被带走。' }}</p>
  <small>彩色圆点表示分子、离子，实际肉眼不可见。</small>
 </section>
</template>
<style scoped>
.reaction-lens{padding:12px;margin-bottom:18px;border:1px solid #a6c9bd;border-radius:12px;background:#eef6ef;color:#244a48}.reaction-lens header{display:flex;align-items:center;justify-content:space-between;gap:8px}.reaction-lens b{font-size:14px}.reaction-lens small{font-size:11px;color:#557571}.reaction-lens svg{display:block;width:100%;margin:7px 0}.reaction-lens text{font-size:10px;fill:#234f52}.reaction-lens p{font-size:13px;line-height:1.6;margin:4px 0 6px}
.reaction-equation{margin:10px 0;padding:10px 9px;border:1px solid #b5d1c7;border-radius:7px;background:#fffdf0}.reaction-direction{display:block;font-size:12px;font-weight:600;color:#306b78;margin-bottom:5px}.equation-terms{display:flex;flex-wrap:wrap;align-items:center;gap:3px 6px;font-size:14px;line-height:1.6;font-weight:600;color:#244a48}.equation-terms>span{white-space:nowrap}.equation-terms strong{font-size:21px;line-height:1;color:#53777b}.reaction-equation>small{display:block;margin-top:4px;line-height:1.5}.reaction-equation.precipitation .reaction-direction{color:#8a642b}
</style>
