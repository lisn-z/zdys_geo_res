<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, reactive, ref, watch} from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import {useMobilePanels} from '@/components/common/landform-lab/mobile-panels'
import {vMobileStory} from '@/components/common/landform-lab/mobileStory'
import '@/components/common/landform-lab/lesson-logo.css'
import {mount,type Label} from './stage'
import {lessons,initial,caption,metrics,describe} from './lesson'
import {trip} from './voyageMath'
import {drift} from './drift'
import type {Mode,State} from './types'
import './style.css'

const modes=Object.keys(lessons) as Mode[]
const icons=['M7 16a4 4 0 1 1 1-8 6 6 0 0 1 11 2 3 3 0 0 1 0 6H7M9 19l-1 2m5-2-1 2m5-2-1 2','M3 12l9-3 9 3-3 7H6ZM6 11V6h12v5M10 6V3h4v3M3 21l4-1 5 1 5-1 4 1','M3 6l5 4q7-9 14 2-7 11-14 2l-5 4ZM16 10v1','M12 3C9 8 5 11 5 15a7 7 0 0 0 14 0C19 11 15 8 12 3ZM9 15q0 3 3 3']
const s=reactive(initial('climate')),small=useMobilePanels()
// 仅在布局形态改变时重新停靠，保留用户的开合状态和各实验参数。
function layoutMode(){
  const {innerWidth:w,innerHeight:h}=window
  if(w<=940&&h<=540)return h<370?'short':'landscape'
  return w<=850?'compact':'wide'
}
const layout=ref(typeof window==='undefined'?'wide':layoutMode())
function reflow(){layout.value=layoutMode()}
const inset=computed(()=>layout.value==='short'?106:small.value||layout.value==='compact'?146:116)
const lesson=computed(()=>lessons[s.mode]),labels=ref(true),opened=ref(true),folded=ref(false)
const view=ref(0),playing=ref(false),speed=ref(1),motion=ref(true),question=ref(false),choice=ref(-1)
const saved=ref<State>(), help=ref<HTMLDialogElement>(),dialog=ref(false),error=ref('')
const canvas=ref<HTMLCanvasElement>(),pins=ref<Label[]>([])
const percent=computed(()=>Math.round(s.t*100))
const stats=computed(()=>metrics(s)),reference=computed(()=>saved.value?metrics({...saved.value,t:s.t}):[])
const routes=computed(()=>[trip({...s,route:0}),trip({...s,route:1})])
const shore=computed(()=>drift(s))
const clock=computed(()=>s.mode==='voyage'?(s.t*90).toFixed(1)+' 小时':s.mode==='spill'?(s.t*48).toFixed(1)+' 小时':percent.value+'%')
const stops=computed(()=>s.mode==='voyage'?['启航','22.5 h','45 h','67.5 h','90 h']:lesson.value.steps)
const stageIndex=computed(()=>Math.min(4,Math.floor(s.t*4+.00001)))
const foot=computed(()=>({
  climate:'指数取 0–100，表示相对强弱。气候与植被变化压缩演示。',
  fish:'三个指数均为示意，鱼群和渔船数量不代表实际产量。',
  spill:'源区为泄漏点周围 6 千米。按等质量示踪物统计，不计降解。',
  voyage:'彩色船走所选航线，白船作对照。两船对水速度相同，耗油按全程估算。'
})[s.mode])
let stage:ReturnType<typeof mount>|undefined,ambient=0
function jump(t:number){playing.value=false;s.t=t}
function camera(i:number){view.value=i;stage?.select(i)}
function start(){
  if(s.t>=1&&!playing.value)s.t=0
  playing.value=!playing.value
}
function chooseMode(m:Mode){
  playing.value=false;question.value=false;choice.value=-1
  saved.value=undefined;view.value=0;folded.value=false;opened.value=true
  labels.value=true;speed.value=1;motion.value=true
  Object.assign(s,initial(m));ambient=0
  canvas.value?.parentElement?.querySelectorAll('.oi-story,.oi-guide .feature-card-content').forEach(el=>{el.scrollTop=0})
  stage?.select(0,true)
}
function explain(){dialog.value=true;help.value?.showModal()}
function spin(dt:number){
  if(dialog.value)return
  if(motion.value)ambient+=dt
  if(playing.value){
    s.t=Math.min(1,s.t+dt*speed.value/(s.mode==='voyage'?24:18))
    if(s.t>=1)playing.value=false
  }
}
function save(){saved.value={...s}}
function swap(){
  if(!saved.value)return
  const old={...s}
  Object.assign(s,saved.value,{t:old.t,arrows:old.arrows})
  saved.value=old
}
watch([s,playing,motion,dialog],()=>{if(!playing.value||dialog.value)stage?.refresh()})
watch(()=>s.peru,()=>{if(s.mode==='fish')camera(Math.max(view.value,0))})
onMounted(()=>{
  window.addEventListener('resize',reflow)
  try{
    stage=mount(canvas.value!,()=>({...s,time:ambient}),spin,v=>{pins.value=v},()=>{view.value=-1},()=>!dialog.value&&(playing.value||motion.value))
  }catch(e){
    error.value='三维场景加载失败，请检查浏览器的硬件加速设置。'
    console.error(e)
  }
})
onBeforeUnmount(()=>{
  window.removeEventListener('resize',reflow)
  stage?.dispose()
})
</script>

<template>
<main class="oi-lab">
  <canvas ref="canvas" class="oi-surface" :aria-label="lesson.name+'三维实验，拖动旋转，滚轮或双指缩放'"></canvas>
  <div class="oi-shade"></div>
  <div class="oi-pins" v-if="labels" aria-hidden="true"><span v-for="p in pins" :key="p.name" :style="{left:p.x+'px',top:p.y+'px','--point':p.color}">{{p.name}}</span></div>
  <header class="oi-brand">
    <img class="lesson-brand-logo" draggable="false" alt="智地有申" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
    <div><small>海洋地理　/　洋流的影响</small><h1>洋流对地理环境和人类活动的影响</h1></div>
  </header>
  <nav class="oi-scenes oi-glass" aria-label="选择实验">
    <button v-for="(m,i) in modes" :key="m" :aria-pressed="s.mode===m" @click="chooseMode(m)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons[i]"/></svg>{{lessons[m].name}}
    </button>
  </nav>
  <div class="oi-tools">
    <button aria-label="复位" title="复位当前实验" @click="chooseMode(s.mode)"><Icon name="reset"/></button>
    <button aria-label="实验说明" title="实验说明" @click="explain"><Icon name="info"/></button>
    <button :aria-label="opened?'收起操作':'展开操作'" @click="opened=!opened"><Icon name="panel"/><span>{{opened?'收起操作':'展开操作'}}</span></button>
  </div>

  <section v-mobile-story class="oi-story oi-glass">
    <div data-story-grip class="oi-over"><b>0{{modes.indexOf(s.mode)+1}}</b><i></i>{{describe(s)}}</div>
    <h2>{{lesson.title}}</h2>
    <p>{{caption(s)}}</p>
    <div class="oi-data">
      <div v-if="saved" class="oi-key"><span>当前</span><span>对照</span></div>
      <div class="oi-stat" v-for="(item,i) in stats" :key="item.name">
        <span>{{item.name}}</span>
        <div><i :style="{width:100*item.ratio+'%'}"></i><i v-if="saved" :style="{width:100*reference[i]!.ratio+'%'}"></i></div>
        <strong>{{item.value}}</strong><b v-if="saved">{{reference[i]!.value}}</b>
      </div>
    </div>
    <small>{{foot}}</small>
  </section>

  <FloatingFeatureCard :key="layout" mobile-slide v-show="opened" v-model:collapsed="folded" variant="control" class="oi-guide" title="洋流实验室"
    :initial-top="110" :initial-bottom="layout==='wide'?undefined:inset" :initial-right="layout==='wide'?25:10" :bottom-inset="inset" :min-width="270" :min-height="222">
    <template #title-prefix><Icon name="wind" :size="22"/></template>
    <div class="oi-tabs"><button v-for="(name,i) in ['改变条件','探究任务']" :key="name" :aria-pressed="question===!!i" @click="question=!!i">{{name}}</button></div>
    <div v-if="question" class="oi-task">
      <h3>先预测，再验证</h3><p>{{lesson.ask}}</p>
      <button v-for="(o,i) in lesson.options" :key="o" :aria-pressed="choice===i" @click="choice=i">{{'ABC'[i]}}　{{o}}</button>
      <p v-if="choice!==-1" class="oi-answer" aria-live="polite"><b>{{choice===lesson.answer?'判断正确':'再想一想'}}</b>{{lesson.why}}</p>
    </div>
    <template v-else>
      <template v-if="s.mode==='climate'">
        <h3>沿岸洋流 <small>同纬度对照</small></h3>
        <div class="oi-set"><button v-for="v in ([-1,0,1] as const)" :key="v" :aria-pressed="s.current===v" @click="s.current=v">{{['寒流','无流','暖流'][v+1]}}</button></div>
        <h3>近地面风向</h3>
        <div class="oi-set"><button v-for="v in [true,false]" :key="String(v)" :aria-pressed="s.onshore===v" @click="s.onshore=v">{{v?'向岸风':'离岸风'}}</button></div>
        <p class="oi-note">保持洋流不变，只切换风向。山坡上的雨量和植被有什么变化？</p>
      </template>
      <template v-else-if="s.mode==='voyage'">
        <h3>航行方向 <small>{{s.drift?'蓝色流带向东':'无洋流'}}</small></h3>
        <div class="oi-set"><button v-for="v in [false,true]" :key="String(v)" :aria-pressed="s.east===v" @click="s.east=v">{{v?'西港 → 东港':'东港 → 西港'}}</button></div>
        <label v-for="k in (['knots','drift'] as const)" :key="k">{{k==='knots'?'对水船速':'洋流流速'}}<b>{{s[k]}} 节</b>
          <input type="range" v-model.number="s[k]" :min="k==='knots'?12:0" :max="k==='knots'?20:4" :aria-label="k==='knots'?'对水船速':'洋流流速'">
        </label>
        <h3>选择航线 <small>同一时刻比较</small></h3>
        <button class="oi-path" v-for="(r,i) in routes" :key="i" :aria-pressed="s.route===i" @click="s.route=i===0?0:1">
          <strong>{{i?'绕行':'直航'}} · {{r.distance}} 海里</strong><span>{{r.hours.toFixed(1)}} h　{{r.fuel.toFixed(1)}} 吨</span>
          <i><b :style="{width:r.progress*100+'%'}"></b></i>{{r.progress>=1?'已抵港':'已航行 '+Math.floor(r.progress*100)+'%'}}
        </button>
      </template>
      <template v-else-if="s.mode==='fish'">
        <h3>渔场位置 <small>剖面示意</small></h3>
        <div class="oi-set"><button v-for="v in [false,true]" :key="String(v)" :aria-pressed="s.peru===v" @click="s.peru=v">{{v?'秘鲁渔场':'北海道渔场'}}</button></div>
        <h3>{{s.peru?'沿岸风强度':'寒暖流交汇强度'}}</h3>
        <div class="oi-set"><button v-for="v in ([0,1,2] as const)" :key="v" :aria-pressed="s.power===v" @click="s.power=v">{{['弱','中','强'][v]}}</button></div>
        <div class="oi-key oi-plankton"><span>营养盐</span><span>浮游植物</span><span>浮游动物</span></div>
        <p class="oi-note">{{s.peru?'初始全景朝北，右侧为南美洲西岸。紫色表示沿岸风，蓝色表示海水运动。':'初始全景朝西，左南右北。先看寒暖流相遇的位置，再进入水下寻找食物网。'}}</p>
      </template>
      <template v-else>
        <h3>沿岸流 <small>蓝色流带 · 初始上北下南</small></h3>
        <div class="oi-set"><button v-for="v in ([-1,0,1] as const)" :key="v" :aria-pressed="s.currentSpeed===v" @click="s.currentSpeed=v">{{['向西','无流','向东'][v+1]}}</button></div>
        <h3>向岸风 <small>紫色风带</small></h3>
        <div class="oi-set"><button v-for="v in ([0,1,2] as const)" :key="v" :aria-pressed="s.wind===v" @click="s.wind=v">{{['无风','弱','强'][v]}}</button></div>
        <h3>水平扩散</h3>
        <div class="oi-set"><button v-for="v in [false,true]" :key="String(v)" :aria-pressed="s.spread===v" @click="s.spread=v">{{v?'强扩散':'弱扩散'}}</button></div>
        <h3>各岸段触岸量 <small>示踪物份数</small></h3>
        <div class="oi-shore">西岸 {{shore.west}}　中段 {{shore.central}}　东岸 {{shore.east}}</div>
      </template>
      <button v-if="!saved" class="oi-save" @click="save"><Icon name="save" :size="16"/>保留条件作对照</button>
      <div v-else class="oi-compare"><p>同进度对照 · {{describe(saved)}}</p><div class="oi-set"><button @click="swap">交换条件</button><button @click="saved=undefined">清除对照</button></div></div>
    </template>
    <div class="oi-flags">
      <button v-for="(name,k) in ['标注','箭头','动效']" :key="name" role="switch" :aria-checked="[labels,s.arrows,motion][k]" @click="k===0?labels=!labels:k===1?s.arrows=!s.arrows:motion=!motion"><i></i>{{name}}</button>
    </div>
  </FloatingFeatureCard>
  <div class="oi-cam oi-glass"><button v-for="(v,i) in ['全景','俯视',lesson.focus]" :key="i" :aria-pressed="view===i" @click="camera(i)"><Icon :name="['eye','top','walk'][i]!" :size="15"/>{{v}}</button></div>
  <footer class="oi-glass">
    <button class="oi-play" @click="start"><Icon :name="playing?'pause':s.t>=1?'reset':'play'" :size="17"/>{{playing?'暂停':s.t>=1?'重播':'播放'}}</button>
    <div class="oi-track">
      <div><b>{{lesson.name}}　{{clock}}</b><small>{{s.mode==='voyage'?'两船同时出发':s.mode==='spill'?'示意海湾 · 非实况预报':'过程示意 · 时间压缩'}}</small></div>
      <input type="range" :min="0" :max="1000" :value="Math.round(s.t*1000)" aria-label="实验进度" :aria-valuetext="clock" :style="{'--played':s.t*100+'%'}" @input="jump(Number(($event.target as HTMLInputElement).value)/1000)">
      <div class="oi-stops"><button v-for="(v,i) in stops" :key="i" :aria-current="stageIndex===i?'step':undefined" @click="jump(i/4)">{{v}}</button></div>
    </div>
    <button class="oi-speed" aria-label="播放速度" @click="speed=speed===4?1:speed*2">{{speed}}×</button>
  </footer>
  <dialog ref="help" aria-label="实验说明" @close="dialog=false" @click.self="help?.close()">
    <article><button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <h2>怎样读懂洋流的影响？</h2><p>切换场景后先选择条件，再播放或拖动进度。在「保留条件作对照」后只改变一项，左侧会按同一进度更新两组数据。拖动场景旋转，滚轮或双指缩放。</p>
      <h3>气候 · 保持纬度和地形相同</h3><p>冷暖按附近海温的相对差异划分。无流情景保留背景海温。大气环流、地形和水汽来源也会影响沿岸降水。降水指数用于比较，不能换算为实际雨量。</p>
      <h3>航运 · 区分对水和对地速度</h3><p>1 节等于每小时 1 海里。航运与污染场景的蓝色流带只表示海水运动，不区分寒暖。短航线沿流轴，顺流加、逆流减。绕行避开流带，忽略出入港与风浪。耗油按每小时 1.2 吨乘以对水船速与 16 节之比的三次方估算，仅用于课堂比较。</p>
      <h3>渔场 · 追踪营养盐</h3><p>北海道观察寒暖流交汇，秘鲁观察沿岸风驱动的离岸输运与上升流。固定光照等条件，简化展示营养盐、浮游生物和鱼群的关系。真实渔获还受捕捞、季节等影响。</p>
      <h3>扩散 · 区分稀释与消失</h3><p>油膜由 720 份等质量示踪物表示。洋流沿岸输送，向岸风引起表层漂移，随机游走示意扩散。第一次触岸后停留，忽略挥发、降解及清理。场景比例、时间与物体尺寸经过概括。</p>
      <small>参考上海《选择性必修 1·自然地理基础》洋流分布图、NASA 北海道海域观测和 NOAA 上升流、溢油轨迹资料。四项实验为教学拓展。</small>
    </article>
  </dialog>
  <p class="oi-error" v-if="error">{{error}}</p>
</main>
</template>
