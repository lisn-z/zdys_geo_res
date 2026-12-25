<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import '@/components/common/landform-lab/lab.css'
import './coast.css'
import { clamp, crest, defaults, describe, fields, section, state, type Conditions } from './coast'
import { cutAt, forms, interpretation, steps, topics, type Topic, type View } from './lesson'
import { useRecords } from './records'
import { createCoast } from './scene'
import { useMobilePanels } from '@/components/common/landform-lab/mobile-panels'
import '@/components/common/landform-lab/mobile-panels.css'

const mobilePanels = useMobilePanels()

const logo='https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png'
const views=[
  {id:'overview',name:'海岸全景',icon:'eye'},
  {id:'top',name:'俯视岸线',icon:'top'},
  {id:'waves',name:'近看搬运',icon:'wind'},
] as const
const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>(),ready=ref(false),error=ref(false)
const conditions=reactive({...defaults})
const progress=ref(1),playing=ref(false),speed=ref(1),tab=ref(0),focus=ref<View>('overview')
const camera=ref<View|'manual'>('overview')
const narrow=ref(innerWidth<850),panel=ref(true),folded=ref(false)
const compare=ref(false),minimized=ref(false),tags=ref(true),particles=ref(true),tour=ref(false)
const model=computed(()=>state(progress.value,conditions)),flags=computed(()=>forms(model.value))
const percent=computed(()=>Math.round(progress.value*100))
const index=computed(()=>steps.reduce((n,s,i)=>progress.value>=s.at?i:n,0))
const step=computed(()=>steps[index.value]!)
const topic=computed(()=>topics.find(t=>t.id===focus.value))
const cut=computed(()=>topic.value&&cutAt(topic.value.id,state(0,conditions)))
const slice=computed(()=>cut.value?.(model.value))
const message=computed(()=>{
  const view=topic.value?.id??(focus.value==='waves'?'waves':step.value.view)
  if(!topic.value&&focus.value!=='waves'&&camera.value!=='flat'&&progress.value>=.975)return [step.value.title,step.value.text]
  const tip=interpretation(model.value,view,flags.value)
  if(tip)return tip
  if(topic.value)return [topic.value.caption,topic.value.body]
  if(view==='flat')return [topics[5].caption,topics[5].body]
  if(focus.value==='waves')return [steps[1].title,steps[1].text]
  return [step.value.title,step.value.text]
})
const notice=ref('')
let timeout=0
function tell(msg:string){
  clearTimeout(timeout); notice.value=msg
  timeout=window.setTimeout(()=>notice.value='',3300)
}
const { list,reference,selected,save,remove }=useRecords(tell)
const comparing=computed(()=>!!reference.value&&compare.value&&!minimized.value)
const showCompare=computed(()=>!!reference.value&&compare.value&&!(narrow.value&&panel.value))
const other=computed(()=>state(progress.value,reference.value?.conditions??defaults))
const changes=computed(()=>fields.filter(f=>conditions[f.key]!==reference.value?.conditions[f.key]).length)
const showStory=computed(()=>!showCompare.value||minimized.value)
function compareNow(keep=false){
  pause()
  if(keep)save(conditions)
  compare.value=true;minimized.value=false
  if(narrow.value)panel.value=false
}
function removeRow(){remove();if(!list.value.length)compare.value=false}
function curve(values:number[]){
  return values.map((y,i)=>(i?'L':'M')+(8+i*284/(values.length-1)).toFixed(1)+' '+(45-11*y).toFixed(1)).join('')
}
const profile=computed(()=>curve(section(model.value)))
const savedProfile=computed(()=>curve(section(other.value)))
const baseProfile=curve(section(state(0,defaults)))
const playName=computed(()=>playing.value?'暂停':progress.value>=1?'重新演示':progress.value>0?'继续':'开始演示')

let scene:ReturnType<typeof createCoast>|undefined,raf=0,last=0
function sync(){
  scene?.update(model.value,tags.value,particles.value,panel.value&&!folded.value,showStory.value)
}
function frameCamera(v:View){
  camera.value=v
  scene?.frameView(v)
}
function move(v:View){
  focus.value=v
  frameCamera(v)
}
function pause(){playing.value=false;cancelAnimationFrame(raf)}
function seek(p:number){
  pause();progress.value=clamp(p)
}
function finishSeek(){
  if(tour.value&&!topic.value&&camera.value!==step.value.view)frameCamera(step.value.view)
}
const replaying=ref(false)
function frame(now:number){
  if(!playing.value)return
  if(now-last>=48) {
    const prev=index.value
    progress.value=clamp(progress.value+Math.min(125,now-last)*speed.value/(replaying.value?19000:46000))
    last=now
    if(!replaying.value&&tour.value&&prev!==index.value)frameCamera(step.value.view)
  }
  if(progress.value>=1)pause()
  else raf=requestAnimationFrame(frame)
}
function play(){
  if(playing.value){pause();return}
  if(progress.value>=1){progress.value=0;move('overview');replaying.value=false}
  else if(tour.value&&!replaying.value)frameCamera(step.value.view)
  if(!replaying.value)focus.value='overview'
  playing.value=true;last=performance.now();raf=requestAnimationFrame(frame)
}
function replay(){
  pause()
  progress.value=0
  replaying.value=true
  play()
}
watch(focus,()=>{replaying.value=false})
function jump(i:number){
  const at=steps[i]!.at
  pause();progress.value=i===steps.length-1?1:at
  frameCamera(steps[i]!.view)
  focus.value='overview'
}
function inspect(v:Topic){
  pause();compare.value=false;move(v)
}
function change(k:keyof Conditions,v:number){
  if(conditions[k]===v)return
  pause();conditions[k]=v
}
function reset(){
  pause();progress.value=1;tags.value=particles.value=true;tour.value=false;speed.value=1
  compare.value=false;folded.value=false;tab.value=0;panel.value=true
  Object.assign(conditions,defaults);move('overview')
}
function resize(){narrow.value=innerWidth<850}
function visibility(){if(document.hidden)pause()}
function info(){pause();help.value?.showModal()}
watch([model,tags,particles,panel,folded,showStory],sync)
onMounted(()=>{
  try{
    scene=createCoast(host.value!,inspect,()=>{tour.value=false;camera.value='manual'})
    sync();ready.value=true
  }catch(e){console.error(e);error.value=true}
  window.addEventListener('resize',resize)
  document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(()=>{
  pause();clearTimeout(timeout);scene?.dispose()
  window.removeEventListener('resize',resize)
  document.removeEventListener('visibilitychange',visibility)
})
</script>

<template>
 <main data-landform-panels class="lab-page coastal-deposition">
  <div ref="host" class="lab-scene" />
  <div class="lab-shade"/>
  <header class="lab-header">
   <div class="l-brand">
    <img :src="logo" alt="智地有申" draggable="false"/>
    <div><p>潮汐与海岸</p><h1>海积地貌的形成与演变</h1><span>波浪 · 沿岸输沙 · 沉积</span></div>
   </div>
   <div class="l-actions">
    <button class="l-icon l-glass" aria-label="复位" @click="reset"><Icon name="reset"/></button>
    <button class="l-icon l-glass" aria-label="教材说明" @click="info"><Icon name="info"/></button>
    <button class="l-panel-button l-glass" :aria-expanded="panel" :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel;folded=false"><Icon name="panel"/><span>{{ panel?'收起操作':'展开操作' }}</span></button>
   </div>
  </header>
  <section v-if="showStory" v-mobile-story class="lab-story">
   <div class="l-eyebrow"><b>{{ topic?'观察':'0'+(index+1) }}</b><i/>{{topic?.title||'海岸沉积过程'}}</div>
   <h2>{{ message[0] }}</h2>
   <p>{{ message[1] }}</p>
   <div v-if="slice" class="c-section">
    <div class="c-legend"><span>初始地形</span><span>新增沉积</span><span>海水</span></div>
    <svg viewBox="0 0 280 63" preserveAspectRatio="none" role="img" :aria-label="topic?.title+'堆积剖面，纵向放大'">
     <rect x="0" :y="slice.water" width="280" height="63" fill="#71c8dc"/>
     <path :d="slice.sediment" fill="#f1bb62" stroke="#b3782a" stroke-width="1"/>
     <path :d="slice.base" fill="#897669"/>
    </svg>
    <div class="c-axis"><span>{{slice.left}}</span><span>堆积剖面 · 纵向放大</span><span>{{slice.right}}</span></div>
   </div>
   <button v-if="topic" class="l-detail-button c-replay" @click="replay"><Icon name="reset" :size="14"/>重演堆积</button>
   <button v-if="camera==='flat'||topic?.id==='link'||topic?.id==='offshore'||topic?.id==='flat'" class="l-detail-button" @click="change('tide',conditions.tide===0?2:0)">{{ conditions.tide===0?'涨至高潮':'退至低潮' }} ↗</button>
   <button v-else-if="focus==='overview'&&progress>=1" class="l-detail-button" @click="inspect('spit')">近看沙嘴 ↗</button>
   <button v-else-if="camera!=='overview'" class="l-detail-button" @click="move('overview')">返回全景 ↗</button>
   <button v-if="!topic&&progress>=.32&&camera!=='flat'" class="l-detail-button" @click="inspect('flat')">观察潮滩 ↗</button>
  </section>
  <div v-if="!ready" class="lab-loading" role="status">{{error?'场景加载失败，请检查浏览器的 WebGL 支持。':'正在铺设海床…'}}</div>
  <FloatingFeatureCard mobile-slide v-if="panel" v-model:collapsed="folded" class="lab-control l-guide-card"
    title="海岸导览" light variant="control" :initial-top="92" :initial-bottom="mobilePanels?148:undefined" :initial-right="mobilePanels?10:24" :bottom-inset="mobilePanels?148:132" :min-width="278" :min-height="240">
   <template #title-prefix>
    <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
      <path d="M2 14Q7 13 9 8C12 1 22 5 20 11C19 8 14 9 15 12Q16 15 22 14M2 18Q4 20 7 18T12 18T17 18T22 18"/>
    </svg>
   </template>
   <div class="l-control-body">
    <nav class="l-guide-tabs" aria-label="导览内容">
     <button v-for="(name,i) in ['形态观察','形成过程','条件对照']" :key="name" :aria-pressed="tab===i" @click="tab=i">{{name}}</button>
    </nav>
    <template v-if="tab===0">
     <div class="l-field-title">同一片海岸 <span>点击飞近</span></div>
     <div class="l-feature-grid">
      <button v-for="t in topics" :key="t.id" :class="{selected:focus===t.id}" @click="inspect(t.id)">{{ t.title }}<span>↗</span></button>
     </div>
     <div class="l-conditions">
      <fieldset><legend>观察潮位</legend>
       <div class="l-options"><button v-for="(n,i) in fields[2].options" :key="n" :aria-pressed="conditions.tide===i" @click="change('tide',i)">{{ n }}</button></div>
      </fieldset>
      <p class="l-note">切换潮位只改变海面。试着找出水下的沙脊和退潮时出露的泥滩。</p>
     </div>
    </template>
    <div v-else-if="tab===1" class="l-process-grid">
     <button v-for="(s,i) in steps" :key="s.name" :class="{selected:i===index}" @click="jump(i)"><small>0{{ i+1 }}</small>{{s.title}}<span>↗</span></button>
    </div>
    <div v-else class="l-conditions">
     <fieldset v-for="f in fields" :key="f.key">
      <legend>{{f.title}}</legend>
      <div class="l-options"><button v-for="(n,i) in f.options" :key="n" :aria-pressed="conditions[f.key]===i" @click="change(f.key,i)">{{n}}</button></div>
      <p class="l-note">{{f.note}}</p>
     </fieldset>
     <button class="l-save" @click="compareNow(true)"><Icon name="save" :size="16"/>保留条件并对照</button>
     <button v-if="list.length&&(!showCompare||minimized)" class="l-link" @click="compareNow()">查看 {{list.length}} 组条件</button>
    </div>
    <div class="l-tools">
     <button class="l-switch" role="switch" :aria-checked="tags" @click="tags=!tags"><i/>形态标注</button>
     <button class="l-switch" role="switch" :aria-checked="particles" @click="particles=!particles"><i/>波向与砂粒</button>
     <button class="l-switch l-wide" role="switch" :aria-checked="tour" @click="tour=!tour"><i/>随过程切换视角</button>
    </div>
    <p class="l-note l-boundary">时间轴按观察顺序串联各岸段，多个地点可以同时发生沉积。</p>
   </div>
  </FloatingFeatureCard>
  <FloatingFeatureCard mobile-slide v-if="showCompare&&reference" v-model:collapsed="minimized" light class="lab-compare" title="湾口剖面对照" variant="data" :initial-top="120" :initial-left="26" :bottom-inset="mobilePanels?148:183" :min-width="280" :min-height="250">
   <template #header-meta>
    <button class="l-close" aria-label="关闭对照" @pointerdown.stop @click="compare=false"><Icon name="close" :size="16"/></button>
   </template>
   <div class="l-compare-body">
    <label for="deposition-record">对照条件 <small>本机最多保留 4 组</small></label>
    <select id="deposition-record" v-model="selected">
     <option v-for="r in list" :value="r.id" :key="r.id">对照 {{r.id}} · {{describe(r.conditions)}}</option>
    </select>
    <div class="l-chart-key"><span>当前</span><span>对照</span><span>初始海床</span></div>
    <svg class="l-profile" viewBox="0 0 300 136" role="img" aria-label="从湾内到外海的地形剖面">
     <path class="l-gridline" d="M8 10H292M8 50H292M8 90H292M8 130H292"/>
     <path :d="baseProfile" class="l-original"/>
     <path :d="profile" class="l-current"/>
     <path :d="savedProfile" class="l-saved"/>
     <path :d="'M8 '+(45-11*model.tide)+'H292'" class="c-waterline"/>
     <path :d="'M8 '+(45-11*other.tide)+'H292'" class="c-waterline saved"/>
    </svg>
    <p class="l-note">{{changes===0?'条件相同，两条线重合。试着改变一项条件。':'从湾内到外海。蓝色横线标示潮位，虚线为对照。'}}</p>
    <div class="l-measure">沙脊高出水面 <small>相对值 · 进度 {{percent}}%</small></div>
    <div class="l-compare-numbers"><span>当前 <b>{{crest(model).toFixed(2)}}</b></span><span>对照 <b>{{crest(other).toFixed(2)}}</b></span></div>
    <button class="l-delete" @click="removeRow"><Icon name="trash" :size="15"/>删除所选记录</button>
    <button v-if="narrow&&comparing" class="l-link" @click="tab=2;panel=true;folded=false">修改条件</button>
   </div>
  </FloatingFeatureCard>
  <nav class="lab-views l-glass" aria-label="场景观察方式">
   <button v-for="v in views" :key="v.id" :class="{selected:camera===v.id}" @click="move(v.id)"><Icon :name="v.icon" :size="16"/>{{ v.name }}</button>
  </nav>
  <footer class="lab-footer l-glass" :style="{'--progress':progress*100+'%'}">
   <button class="l-play" :aria-label="playName" @click="play"><Icon :name="playing?'pause':'play'"/><span>{{ playName }}</span></button>
   <div class="l-track">
    <div class="l-track-copy"><span>{{step.name}}</span><strong>{{percent}}<small>%</small></strong><span>{{describe(conditions)}}</span></div>
    <input aria-label="演变进度" type="range" :value="progress*100" min="0" max="100" step=".1" @input="seek(Number(($event.target as HTMLInputElement).value)/100)" @change="finishSeek"/>
    <div class="l-stops"><button v-for="(s,i) in steps" :key="s.name" :aria-current="i===index?'step':undefined" @click="jump(i)"><small>0{{ i+1 }}</small>{{s.name}}</button></div>
   </div>
   <button class="l-speed" aria-label="切换演示速度" @click="speed=speed===4?1:speed*2">{{speed}}×</button>
  </footer>
  <div v-if="notice" class="lab-notice l-glass" role="status">{{notice}}</div>
  <dialog ref="help" class="lab-dialog" aria-labelledby="coast-info" @click.self="help?.close()">
   <div class="l-dialog-inner">
    <header><h2 id="coast-info">海岸上的沙去了哪里</h2><button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button></header>
    <div class="l-dialog-copy">
     <h3>沿岸输沙</h3><p>打开“波向与砂粒”，到“近看搬运”观察。白箭头表示来浪的传播方向，金色颗粒示意砂粒路径。切换正向和斜向入射，比较沿岸移动的距离。</p>
     <h3>观察堆积</h3><p>选一种形态，点“重演堆积”，镜头会停在原处。剖面中的黄褐色表示相对起点新增的沉积物。颗粒大小和高程变化经过放大，水下砂粒投影在水面上。</p>
     <h3>读懂剖面</h3><p>剖面沿中湾从陆地延伸至外海。负值表示湾口沙脊仍在水下。模型简化了波浪、潮汐与泥沙作用，使用相对时间和相对高程，不能用来预测实际岸线。</p>
     <h3>参考资料</h3>
     <a href="https://www.nps.gov/articles/sandy-coast-landforms.htm" target="_blank" rel="noopener noreferrer">美国国家公园管理局 · 沙质海岸地貌 ↗</a>
     <a href="https://www.nps.gov/articles/coastal-sediments-material-size.htm" target="_blank" rel="noopener noreferrer">美国国家公园管理局 · 海岸沉积物粒径 ↗</a>
     <a href="https://repository.library.noaa.gov/view/noaa/24985/noaa_24985_DS1.pdf#page=13" target="_blank" rel="noopener noreferrer">美国国家海洋和大气管理局 · 海滩剖面与沿岸沙坝 ↗</a>
    </div>
   </div>
  </dialog>
 </main>
</template>
