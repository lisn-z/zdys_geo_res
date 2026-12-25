<script setup lang="ts">
import {computed,onMounted,onBeforeUnmount,reactive,ref,watch} from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import WindDial from './WindDial.vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import {vMobileStory} from '@/components/common/landform-lab/mobileStory'
import '@/components/common/landform-lab/lesson-logo.css'
import {duration,maxFrameTicks,initial,weatherAt,stations,vortex,hasHemisphere,names,modes,windBearing,windName,windSpeed,type Mode,type View} from './model'
import {briefing,features,milestones,passageTicks,series,taskFor} from './lesson'
import {makeWorld,type Pin} from './world'
import {thunderPlayer} from './thunder'
import './front.css'

const s=reactive(initial())
const thunder=thunderPlayer(),audible=ref(true)
function toggleThunder(){
  audible.value=!audible.value
  if(audible.value)thunder.unlock()
  else thunder.stop()
}
function visibility(){
  if(document.hidden||modal.value||!playing.value)thunder.pause()
  else if(audible.value)thunder.unlock()
}
const canvas=ref<HTMLCanvasElement>(),pins=ref<Pin[]>([]),help=ref<HTMLDialogElement>()
const playing=ref(false),speed=ref(1),tab=ref(0),answer=ref(-1)
const opened=ref(true),folded=ref(false),modal=ref(false),error=ref(false)
const site=['西站','河谷站','东站']
const views:View[]=['world','section','top']
const layers=['air','flow','clouds','rain','labels'] as const
const keys=['strength','humidity'] as const
const hints:Record<Mode,string>={
  cold:'播放时调低水汽，比较云墙、降水和雷电的变化。',
  warm:'先看云雨，再看锋线。它们同时到达本站吗？',
  stationary:'把水汽调低，看看锋面还在时会不会一直下雨。',
  cyclone:'切换半球，观察旋转方向。对比风眼和眼墙处的风速。',
  high:'调高水汽，观察中心的下沉气流和云量变化。',
  frontal:'在俯视图切换半球，比较旋向和暖区位置。两组都向东移动，三站的过锋顺序相同。'
}
const symbols=['▲','◖','◒','↺','↻','L']
const params=computed(()=>[vortex(s.mode)?'气压差':s.mode==='stationary'?'摆动幅度':s.mode==='frontal'?'低压强度':'锋面强度','水汽条件'])
const times=computed(()=>passageTicks(s.mode,s.station,s.strength))
const step=computed(()=>times.value.findIndex(tick=>Math.abs(Math.round(s.t*1000)-tick)<=5))
const copy=computed(()=>briefing(s))
const quest=computed(()=>taskFor(s.mode,s.south))
const expanded=ref(false)
const profile=computed(()=>features(s.mode,s.south))
const reports=computed(()=>stations.map(x=>{
  const data=weatherAt(s,x)
  return {...data,bearing:windBearing(data.windX,data.windZ),wind:windName(data.windX,data.windZ)}
}))
const reading=computed(()=>reports.value[s.station]!)
const chart=computed(()=>series(s.mode,s.station,s.humidity,s.strength,s.south))
const meters=computed(()=>windSpeed(reading.value.windX,reading.value.windZ).toFixed(1))
const slots=computed(()=>milestones[s.mode])
const direction=computed(()=>s.south?'南半球':hasHemisphere(s.mode)?'北半球':s.mode==='stationary'?'小幅摆动':'西 → 东')
const annotated=computed(()=>s.flow||s.air||s.labels)
let overlay={flow:true,air:true,labels:true}
function toggleDiagram(){
  if(annotated.value){
    overlay={flow:s.flow,air:s.air,labels:s.labels}
    Object.assign(s,{flow:false,air:false,labels:false})
  }else Object.assign(s,overlay)
}
const media=()=>{
  if(typeof window==='undefined')return 'desktop'
  if(innerWidth<=940&&innerHeight<=540)return 'landscape'
  return innerWidth<855?'phone':'desktop'
}
const layout=ref(media()),inset=computed(()=>layout.value==='phone'?143:layout.value==='landscape'?104:129)
function resize(){layout.value=media()}
let scene:ReturnType<typeof makeWorld>|undefined,remaining=0
function run(dt:number){
  if(!playing.value||modal.value)return false
  // 限制低帧率快放时的单帧位移，最快的示踪箭头也不超过间距的四成。
  remaining+=Math.min(maxFrameTicks,dt*speed.value*1000/duration)
  const ticks=Math.floor(remaining)
  remaining-=ticks
  s.t=Math.min(1000,Math.round(s.t*1000)+ticks)/1000
  if(audible.value)thunder.update(s)
  if(s.t===1)playing.value=false
  return true
}
function play(){
  if(!playing.value&&audible.value)thunder.unlock()
  if(!playing.value&&s.t===1){s.t=0;thunder.reset()}
  remaining=0;playing.value=!playing.value
}
function seek(t:number){thunder.reset();playing.value=false;remaining=0;s.t=t}
function choose(m:Mode,reset=false){
  thunder.reset()
  const south=!reset&&hasHemisphere(m)&&s.south
  playing.value=false;remaining=0;speed.value=1
  if(reset)expanded.value=false
  tab.value=0;answer.value=-1;opened.value=true;folded.value=false
  Object.assign(s,initial(m),{south});scene?.pose(true)
  canvas.value?.parentElement?.querySelectorAll('.fr-story,.fr-guide .feature-card-content').forEach(el=>{el.scrollTop=0})
}
function hemisphere(south:boolean){
  if(s.south===south)return
  s.south=south
  scene?.reframeHalf()
  answer.value=-1
}
function visit(index:number){
  s.station=index
  camera('station')
}
function camera(view:View){
  if(view==='section'){
    if(!annotated.value)toggleDiagram()
    if(!vortex(s.mode))s.air=true
  }
  s.view=view;scene?.pose()
}
watch(annotated,()=>{if(s.view==='world')scene?.pose()})
function info(){modal.value=true;help.value?.showModal()}
watch(s,()=>scene?.refresh(),{flush:'sync'})
watch([playing,modal],()=>{
  visibility()
  if(playing.value&&!modal.value)scene?.refresh()
})
watch(()=>[s.rain,s.clouds,s.strength,s.humidity],thunder.stop)
onMounted(()=>{
  document.addEventListener('visibilitychange',visibility)
  window.addEventListener('resize',resize)
  try{scene=makeWorld(canvas.value!,s,run,v=>{pins.value=v},visit)}
  catch(e){error.value=true;console.error(e)}
})
onBeforeUnmount(()=>{
  document.removeEventListener('visibilitychange',visibility)
  window.removeEventListener('resize',resize)
  thunder.dispose()
  scene?.dispose()
})
</script>

<template>
  <main class="front-lab" :data-view="s.view">
    <canvas ref="canvas" class="fr-canvas" aria-label="山谷天气实验，拖动旋转，滚轮或双指缩放"></canvas>
    <div class="fr-shade"></div>
    <div v-if="s.labels" class="fr-pins">
      <template v-for="p in pins" :key="p.text">
        <button v-if="p.site!==undefined" class="station" :style="{left:p.x+'px',top:p.y+'px'}"
          :class="{current:s.station===p.site}" :aria-label="'飞到'+p.text" :data-site="p.site"
          :title="p.text+' · '+reports[p.site]!.wind+' · 盘面上北，箭尖指向来风'"
          @click="visit(p.site)">{{p.text}}<WindDial :bearing="reports[p.site]!.bearing"/></button>
        <span v-else :class="p.kind" :style="{left:p.x+'px',top:p.y+'px'}">{{p.text}}</span>
      </template>
    </div>
    <header class="fr-brand">
      <img class="lesson-brand-logo" draggable="false" alt="智地有申" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>大气运动　/　天气系统</small><h1>锋面系统与气旋</h1></div>
    </header>
    <div class="fr-tools">
      <button aria-label="复位" title="复位当前系统" @click="choose(s.mode,true)"><Icon name="reset"/></button>
      <button aria-label="实验说明" title="实验说明" @click="info"><Icon name="info"/></button>
      <button :aria-label="opened?'收起操作':'展开操作'" @click="opened=!opened"><Icon name="panel"/><span>{{opened?'收起操作':'展开操作'}}</span></button>
    </div>

    <section v-mobile-story class="fr-story fr-card">
      <div data-story-grip class="fr-kicker"><b>{{names[s.mode]}}</b><i></i>{{direction}} · {{site[s.station]}}</div>
      <div class="fr-features">
        <button :aria-expanded="expanded" @click="expanded=!expanded">
          <span><b>特点</b>{{profile.summary}}</span>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6L8 11 13 6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
        </button>
        <dl v-if="expanded">
          <div v-for="[label,note] in profile.notes" :key="label">
            <dt>{{label}}</dt>
            <dd>{{note}}</dd>
          </div>
        </dl>
      </div>
      <h2>{{copy[0]}}</h2>
      <p>{{copy[1]}}</p>
      <div class="fr-readings">
        <div><small>气温 °C</small><strong>{{reading.temp.toFixed(1)}}</strong></div>
        <div><small>气压 hPa</small><strong>{{Math.round(reading.pressure)}}</strong></div>
        <div><small>降水指数</small><strong>{{Math.round(100*reading.rain)}}%</strong></div>
      </div>
      <svg class="fr-chart" role="img" aria-label="本站全程温压和降水趋势，竖线为当前时刻" viewBox="0 0 280 62" preserveAspectRatio="none">
        <path d="M0 6H280 M0 30H280 M0 55H280" stroke="#c5dbe8" stroke-dasharray="3 4" fill="none"/>
        <polygon :points="'0,55 '+chart.rain+' 280,55'" fill="#5ac3db" fill-opacity=".39"/>
        <g fill="none" stroke-width="2.1" stroke-linejoin="round">
          <polyline :points="chart.temp" stroke="#d36736"/>
          <polyline :points="chart.pressure" stroke="#3769af" stroke-dasharray="5 2"/>
          <polyline :points="chart.rain" stroke="#078b9d" stroke-width="1.4"/>
          <path :d="'M'+s.t*280+' 2v57'" stroke="#143a56" stroke-width="1.4"/>
        </g>
      </svg>
      <div class="fr-wind"><span><WindDial :bearing="reading.bearing"/>{{reading.wind}} · {{meters}} m/s</span><small>盘面上北 · 指来风</small></div>
    </section>

    <FloatingFeatureCard :key="layout" v-show="opened" v-model:collapsed="folded" class="fr-guide" title="天气实验室" variant="control" mobile-slide light
      :initial-top="100" :initial-right="layout==='desktop'?24:10" :bottom-inset="inset"
      :initial-bottom="layout==='desktop'?undefined:inset" :min-width="258" :min-height="210">
      <template #title-prefix><Icon name="wind" :size="22"/></template>
      <div class="fr-models">
        <button v-for="(m,i) in modes" :key="m" :class="m" :aria-pressed="s.mode===m" @click="choose(m)">
          <b aria-hidden="true">{{s.south&&vortex(m)?m==='high'?'↺':'↻':symbols[i]}}</b>{{names[m]}}
        </button>
      </div>
      <div class="fr-tabs">
        <button v-for="(t,i) in ['改变条件','探究任务']" :key="t" :aria-pressed="tab===i" @click="tab=i">{{t}}</button>
      </div>
      <div v-if="tab" class="fr-task">
        <h3>{{quest[0]}}</h3>
        <button v-for="(a,i) in quest[1]" :key="i" :aria-pressed="i===answer" @click="answer=i">{{'ABC'[i]}}　{{a}}</button>
        <p v-if="answer>=0" class="fr-answer"><b>{{answer===quest[2]?'判断正确':'再想一想'}}</b>{{quest[3]}}</p>
      </div>
      <template v-else>
        <div v-if="hasHemisphere(s.mode)" class="fr-hemisphere">
          <button v-for="(h,i) in ['北半球','南半球']" :key="h" :aria-pressed="s.south===!!i" @click="hemisphere(!!i)">{{h}}</button>
        </div>
        <h3>观测位置 <small>点击飞抵观测站</small></h3>
        <div class="fr-stations">
          <button v-for="(a,i) in site" :key="a" :aria-pressed="s.station===i" @click="visit(i)">{{a}}</button>
        </div>
        <div class="fr-params">
          <label v-for="(k,i) in keys" :key="k">
            <span>{{params[i]}}<b>{{s[k]<.35?'低':s[k]<.7?'中':'高'}} · {{Math.round(s[k]*100)}}</b></span>
            <input type="range" :aria-label="params[i]" min="0" max="100" step="1" :value="Math.round(s[k]*100)"
              :style="{'--pc':s[k]*100+'%'}" @input="s[k]=Number(($event.target as HTMLInputElement).value)/100">
          </label>
        </div>
        <p class="fr-tip">{{hints[s.mode]}}</p>
      </template>
      <div class="fr-layers">
        <button v-for="(k,i) in layers" :key="k" role="switch" :aria-checked="s[k]" @click="s[k]=!s[k]">
          <i></i>{{[vortex(s.mode)?'等压圈':'锋面','气流','云层','降水','标注'][i]}}
        </button>
        <button class="fr-thunder" :aria-pressed="audible" :title="audible?'关闭雷声':'开启雷声'" @click="toggleThunder">
          <i></i>雷声
        </button>
      </div>
    </FloatingFeatureCard>
    <div class="fr-camera fr-card">
      <button v-for="(v,i) in views" :key="v" :aria-pressed="s.view===v" @click="camera(v)">
        <Icon :name="['eye','section','top'][i]!" :size="16"/>{{!i&&s.view==='station'?'返回全景':['山谷全景','三维剖面','高空俯视'][i]}}
      </button>
      <button class="fr-clear" :aria-pressed="!annotated" @click="toggleDiagram">{{annotated?'只看云雨':'恢复示意'}}</button>
    </div>
    <footer class="fr-card fr-bottom">
      <button class="fr-play" @click="play"><Icon :name="playing?'pause':s.t===1?'reset':'play'" :size="16"/>{{playing?'暂停':s.t===1?'重播':'播放'}}</button>
      <div class="fr-timeline">
        <div><b>{{names[s.mode]}} · {{site[s.station]}}　{{Math.floor(s.t*1000+.0001)/10}}%</b><small>点击下方节点定位</small></div>
        <input type="range" min="0" max="1000" step="1" :value="Math.round(s.t*1000)" aria-label="演示进度" :style="{'--pc':s.t*100+'%'}" @input="seek(Number(($event.target as HTMLInputElement).value)/1000)">
        <div class="fr-stops"><button v-for="(w,i) in slots" :key="i" :aria-current="i===step?'step':undefined"
          :style="{'--at':times[i]!/10+'%'}" :title="w+' · '+times[i]!/10+'%'" @click="seek(times[i]!/1000)">{{w}}</button></div>
      </div>
      <button class="fr-speed" aria-label="播放速度" @click="speed=speed===4?1:speed*2">{{speed}}×</button>
    </footer>
    <dialog ref="help" class="fr-help" @close="modal=false">
      <button aria-label="关闭" @click="help?.close()"><Icon name="close"/></button>
      <h2>在山谷里追踪天气系统</h2>
      <h3>天空里能看见锋面吗？</h3>
      <p>冷暖空气之间有过渡带，肉眼通常看不见它。实景中的箭头和锋线是示意符号，可以关闭。剖面中蓝色表示冷空气，橙色表示暖空气。彩色气流带示意气团运动和抬升路径。</p>
      <h3>风向标的箭尖指向哪里？</h3>
      <p>站名旁的风向盘始终上北下南，左西右东。盘上箭头和站杆上的红色箭尖都指向近地风的来向。例如西风从西向东吹，箭尖朝西。静风时盘上只显示圆点。</p>
      <h3>先判断，再验证</h3>
      <p>切站时保持进度不变。点击时间轴下的过站节点，会跳到所选站点的对应时刻。准静止锋的节点标记锋线摆动位置。降水位置随水汽、稳定度和锋面结构变化。对照时只改变一个条件，图层开关只控制显示。</p>
      <h3>为什么先看见闪电？</h3>
      <p>光比声音传播得快。播放强对流冷锋时，离放电处越远，听到雷声越迟。这里压缩了距离和延时。关掉雷声仍能观察闪电。</p>
      <h3>怎样读曲线？</h3>
      <p>橙实线为气温，蓝虚线为气压，青色填充为相对降水强度。三项各用自己的纵轴，比较时间变化，不能直接比较高度。风向表示风的来向。</p>
      <p>气旋用成熟热带气旋演示风眼和眼墙，锋面气旋用温带低压演示双锋。切换半球时，低压路径和暖区沿观测线南北对调。三站在相同进度的温压和降水保持一致，风的南北分量反向。山谷仅供对照，不代表热带气旋在山区生成。气温、气压、风速和降水指数均为课堂示意值。山谷、云高与时间分别缩放，模型不用于预报。</p>
    </dialog>
    <p v-if="error" class="fr-error">三维场景加载失败，请检查 WebGL 支持。</p>
  </main>
</template>
