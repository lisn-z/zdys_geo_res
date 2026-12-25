<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import Icon from '@/components/common/landform-lab/Icon.vue'
import { useGuideLayout } from '@/components/common/landform-lab/guidePosition'
import '@/components/common/landform-lab/lesson-logo.css'
import Specimen from './Specimen.vue'
import MicroView from './MicroView.vue'
import { actions, explain, missions, places, processes, sample, samples, tours, transform,
  type Action, type Kind, type Material, type Place, type Step } from './cycle'
import { createScene, type View, type Projection } from './scene'
import './rock.css'

const host=ref<HTMLDivElement>(), help=ref<HTMLDialogElement>(), failed=ref(false)
let scene:ReturnType<typeof createScene>|undefined
const overlay=shallowRef<Projection>()
const tabs=['路径演示','自由实验','探究任务']
const mode=ref(0), tour=ref(0), mission=ref(0), stepIndex=ref(0)
const flow=ref(true), magnify=ref(false)
const label=ref(true), map=ref(false), panel=ref(true), collapsed=ref(false)
const {guideCard,guideInset}=useGuideLayout(panel,88,158,112)
// 首屏停在可以同时观察熔体和已结晶边缘的时刻，首次播放从完整过程开始。
const p=ref(.72), playing=ref(false), speed=ref(1), initial=ref(true)
const view=ref<View|'custom'>('range'), focus=ref<Place>(), feedback=ref('')
const seed=ref<Material>(sample('magma'))
const log=ref<Step[]>([])
const currentTask=computed(()=>missions[mission.value]!)
const history=computed(()=>mode.value===0?tours[tour.value]!.steps:log.value)
const step=computed(()=>mode.value===0?history.value[stepIndex.value]:log.value[log.value.length-1])
const duration=(s?:Step)=>s?.action==='weather'?7:5.5
// 岩浆、水纹与颗粒都取当前路径的时间，回拖不累加此前的播放时长。
const elapsed=computed(()=>(mode.value===0?history.value.slice(0,stepIndex.value).reduce((t,s)=>t+duration(s),0):0)+duration(step.value)*p.value)
const frame=computed(()=>({from:step.value?.from.place??seed.value.place,kind:step.value?.from.kind??seed.value.kind,action:step.value?.action??'idle' as const,p:p.value,elapsed:elapsed.value,playing:playing.value}))
const inProgress=computed(()=>!!step.value&&p.value<1)
const here=computed(()=>step.value?(inProgress.value?step.value.from:step.value.to):seed.value)
const won=computed(()=>mode.value===2&&!inProgress.value&&here.value.kind===currentTask.value.goal)
const done=computed(()=>p.value>=1&&(mode.value!==0||stepIndex.value===history.value.length-1))
const ratio=computed(()=>mode.value===0?(stepIndex.value+p.value)/history.value.length:p.value)
// 各段进度换算回总刻度时消除浮点尾差，尚未完成的过程不显示为 100%。
const progressStep=computed(()=>done.value?10000:Math.min(9999,Math.floor(ratio.value*10000+1e-8)))
// 进度表示地质过程，示踪点只在物质发生位移的阶段沿路径前进。
const activePath=computed(()=>step.value&&overlay.value?.active(step.value))
const tracer=computed(()=>activePath.value?.locate(p.value))
const materialAt:Record<Place,Material>={
  magma:sample('magma'),granite:sample('granite'),basalt:sample('basalt'),sand:sample('sand'),sandstone:sample('sandstone'),
  deep:sample('gneiss'),surface:{kind:'granite',place:'surface'},
}
const selected=computed(()=>{
  const place=focus.value
  if(!place)return
  if(step.value?.from.place===place)return step.value.from
  if(step.value?.to.place===place)return step.value.to
  return here.value.place===place?here.value:materialAt[place]
})
const previewing=computed(()=>inProgress.value&&focus.value===step.value?.to.place)
const showMicro=computed(()=>step.value&&!selected.value&&!['weather','expose'].includes(step.value.action))
const stage=computed(()=>{
  if(selected.value){
    const k=selected.value.kind
    return [(previewing.value?'预计产物 · ':'')+samples[k][0],samples[k][2]+(selected.value.place==='surface'?'抬升和剥蚀使它出露于地表。':'')]
  }
  if(initial.value)return ['岩浆冷却后会变成什么？','跟着亮点看岩浆侵入地下，观察矿物结晶。再试试另一条路线，看看岩浆喷出地表后形成什么岩石。']
  if(won.value)return ['完成挑战',currentTask.value.why]
  if(step.value)return explain(step.value,p.value)
  return mode.value===2?[currentTask.value.ask,'从'+samples[seed.value.kind][0]+'出发，选择合适的地质作用，观察样品的变化。']:
    [samples[seed.value.kind][0]+'会去哪里？',samples[seed.value.kind][2]+'在实验台选择一个条件，观察它会如何变化。']
})
const pair=computed(()=>selected.value?[selected.value]:step.value?[step.value.from,step.value.to]:[here.value])
const stops=computed(()=>mode.value===0?history.value.map(s=>processes[s.action][0]):step.value?['起点',processes[step.value.action][0],'结果']:[])
const trail=computed(()=>{
  const records=inProgress.value?log.value.slice(0,-1):log.value
  return [samples[seed.value.kind][0]+(seed.value.place==='surface'?'（出露）':''),...records.map(s=>{
    const result=samples[s.to.kind][0]+(s.to.place==='surface'?'（出露）':'')
    if(s.action==='weather')return '混合沉积物中的'+result
    if(s.action==='intrude'||s.action==='erupt')return (s.action==='intrude'?'选富硅岩浆':'选玄武质岩浆')+' → '+result
    return result
  })].join(' → ')
})
// 同一深度可以有多种岩石。从标注开始实验时也保留岩性和出露状态。
const originList=computed(()=>{
  const surface=seed.value.place==='surface'?seed.value:materialAt.surface
  return [...Object.values({...materialAt,surface}),sample('amphibolite'),sample('quartzite')]
})
function originId(m:Material){return m.place==='deep'&&m.kind!=='gneiss'?m.kind:m.place}
function changeOrigin(e:Event){
  const next=originList.value.find(m=>originId(m)===(e.target as HTMLSelectElement).value)
  if(next)experiment(next)
}
function sampleName(m:Material){
  if(!selected.value&&m.kind==='magma'){
    if(step.value?.action==='intrude')return '富硅岩浆'
    if(step.value?.action==='erupt')return '玄武质岩浆'
  }
  return samples[m.kind][0]
}
function pinName(id:Place){
  if(id==='granite'&&step.value?.action==='intrude'&&p.value<.94){
    return p.value<.36?'侵入部位':p.value<.58?'侵入岩浆':'冷却结晶'
  }
  if(id==='deep'&&step.value?.action==='metamorph'&&inProgress.value)return '变质带'
  return places[id][0]
}
const cameras=[['range','地质全景','section'],['front','正视剖面','top'],['river','俯瞰河流','eye']] as const
const keyColors:Action[]=['intrude','expose','weather','metamorph','melt']
const choices=['岩浆活动','出露地表','外力作用','变质作用','重熔再生']
let playbackPosition=0
function pause(){playing.value=false}
function clear(){initial.value=false;focus.value=undefined;feedback.value='';pause()}
function go(id:View){view.value=id;scene?.go(id)}
function play(){
  if(playing.value){pause();return}
  if(!step.value)return
  if(initial.value||done.value){
    if(mode.value===0)stepIndex.value=0
    p.value=0
  }
  clear();playbackPosition=ratio.value;playing.value=true
}
function positionAt(value:number){
  const position=Math.max(0,Math.min(1,value))
  if(mode.value!==0){p.value=position;return}
  const t=position*history.value.length
  stepIndex.value=Math.min(history.value.length-1,Math.floor(t+1e-8))
  p.value=Math.max(0,t-stepIndex.value)
}
function seek(value:number){
  clear()
  positionAt(value)
}
function jump(i:number){
  if(mode.value===0){seek(Math.ceil(i*10000/history.value.length)/10000);play()}
  else seek(i/2)
}
function tick(dt:number){
  const count=mode.value===0?history.value.length:1
  playbackPosition=Math.min(1,playbackPosition+dt*speed.value/(duration(step.value)*count))
  positionAt(Math.floor(playbackPosition*10000+1e-8)/10000)
  if(done.value)pause()
}
function route(i:number,run=false){
  clear();mode.value=0;tour.value=i;stepIndex.value=0;p.value=0
  if(run)play()
}
function experiment(start:Material,task=false){
  clear();mode.value=task?2:1;seed.value=start;log.value=[];p.value=0
  panel.value=true;collapsed.value=false
}
function challenge(i:number){mission.value=i;experiment(sample(currentTask.value.start),true)}
// 切换页签时暂停，保留各自的路径、样品和进度。主动重开实验才清空记录。
const sessions=new Map<number,{seed:Material,log:Step[],p:number,initial:boolean}>()
function tab(i:number,start?:Material){
  if(mode.value===i&&!start)return
  sessions.set(mode.value,{seed:seed.value,log:log.value,p:p.value,initial:initial.value})
  // 从路径带着指定标本进入实验时，也要先保留路径的进度。
  if(start){experiment(start);return}
  const resume=sessions.get(i)
  if(resume){
    clear();mode.value=i;seed.value=resume.seed;log.value=resume.log;p.value=resume.p;initial.value=resume.initial
  }else if(i===0)route(tour.value)
  else if(i===1)experiment(selected.value&&!previewing.value?selected.value:here.value)
  else challenge(mission.value)
}
function apply(action:Action){
  if(inProgress.value||won.value||selected.value)return
  clear()
  const result=transform(here.value,action)
  if(typeof result==='string'){feedback.value=result;return}
  log.value.push(result);p.value=0;playbackPosition=0;playing.value=true
}
function undo(){clear();log.value.pop();p.value=log.value.length?1:0}
function identify(id:Place){pause();feedback.value='';focus.value=focus.value===id?undefined:id}
function reset(){
  sessions.clear();magnify.value=false;flow.value=!window.matchMedia('(prefers-reduced-motion: reduce)').matches
  route(0);p.value=.72;initial.value=true;map.value=false;label.value=panel.value=true
  collapsed.value=false;speed.value=1;mission.value=0;go('range')
}
function scrub(event:Event){seek((event.target as HTMLInputElement).valueAsNumber/10000)}
watch(frame,()=>scene?.invalidate())
onMounted(()=>{
  flow.value=!window.matchMedia('(prefers-reduced-motion: reduce)').matches
  try{
    scene=createScene(host.value!,()=>frame.value,tick,data=>{overlay.value=data},()=>{view.value='custom'})
  }catch(e){failed.value=true;console.error(e)}
})
onUnmounted(()=>scene?.dispose())
</script>

<template>
  <main class="rock-lab">
    <div class="rc-world" ref="host" aria-label="三维地质剖面，拖动旋转，滚轮缩放"></div>
    <div v-if="failed" class="rc-error">三维场景加载失败，请检查 WebGL 2 支持。右侧仍可进行岩石实验。</div>
    <div v-if="overlay" class="rc-overlay" :class="{'rc-still':!flow}">
      <svg width="100%" height="100%" fill="none" aria-hidden="true">
        <g v-if="map" opacity=".83">
          <g v-for="line in overlay.routes" :key="line.id" v-show="line.id!==activePath?.id">
            <path :d="line.d" stroke="#24182099" stroke-width="3.7"/>
            <path :d="line.d" :stroke="line.color" stroke-width="2"/>
            <path class="rc-flow rc-faint" :d="line.d" stroke="#ffffe3" stroke-width="2.7" stroke-dasharray="6 78"/>
            <path :transform="line.arrow" d="M-6 -5 L6 0 -6 5Z" :fill="line.color"/>
          </g>
        </g>
        <g v-if="activePath&&tracer" :style="{color:activePath.color}">
          <path :d="activePath.d" stroke="#3b201d88" stroke-width="6.5"/>
          <path :d="activePath.d" stroke="currentColor" opacity=".95" stroke-width="2" stroke-dasharray="5 5"/>
          <path :d="activePath.d" pathLength="1" stroke="currentColor" stroke-width="4" :stroke-dasharray="tracer.distance+' 1'"/>
          <path class="rc-flow" :d="activePath.d" stroke="currentColor" stroke-width="8" opacity=".38" stroke-dasharray="22 62"/>
          <path class="rc-flow rc-beam" :d="activePath.d" stroke="currentColor" stroke-width="5" stroke-dasharray="12 72"/>
          <path class="rc-flow rc-tip" :d="activePath.d" stroke="#fffdec" stroke-width="3.5" stroke-dasharray="5 79"/>
          <path :transform="activePath.arrow" d="M-8 -7 L8 0 -8 7 -5 0Z" fill="currentColor" stroke="#362118" stroke-width="1.2"/>
          <circle :cx="tracer.x" :cy="tracer.y" r="12" fill="currentColor" opacity=".46"/>
          <circle :cx="tracer.x" :cy="tracer.y" r="5.5" fill="white" stroke="#523427" stroke-width="1.8"/>
        </g>
      </svg>
      <template v-if="label">
        <button v-for="pin in overlay.pins" :key="pin.id" class="rc-pin"
          :class="{current:focus===pin.id||(!focus&&here.place===pin.id)}"
          :style="{left:pin.x+pin.dx+'px',top:pin.y+pin.dy+'px'}" @click="identify(pin.id)">
          <i :style="{width:Math.hypot(pin.dx,pin.dy)+'px',transform:'rotate('+Math.atan2(-pin.dy,-pin.dx)+'rad)'}"/>
          <span>{{pinName(pin.id)}}</span>
        </button>
      </template>
    </div>

    <header class="rc-mast">
      <img class="lesson-brand-logo" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" alt="智地有申">
      <div><small>岩石圈与地表形态</small><h1>岩石圈的物质循环</h1></div>
    </header>
    <div class="rc-tools">
      <button title="复位" aria-label="复位" @click="reset"><Icon name="reset"/></button>
      <button title="学习提示" aria-label="学习提示" @click="pause();help?.showModal()"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </div>

    <aside v-mobile-story class="rc-story">
      <div data-story-grip class="rc-kicker"><b>{{selected?'观察':initial?'预览':mode===0?'0'+(stepIndex+1):mode===1?'实验':'挑战 '+(mission+1)}}</b><i/>
        {{selected?samples[selected.kind][1]:initial?'岩浆活动':step?processes[step.action][0]:mode===2?'寻找路径':'选择条件'}}
      </div>
      <h2>{{stage[0]}}</h2><p>{{stage[1]}}</p>
      <div class="rc-actions">
        <template v-if="selected">
          <button v-if="mode!==2&&!previewing" @click="tab(1,selected)">从这里实验 ↗</button>
          <button @click="focus=undefined">返回</button>
        </template>
        <button v-else-if="won" @click="challenge((mission+1)%missions.length)">下一题 ↗</button>
        <button v-else-if="mode===0" @click="tab(1,here)">用当前样品实验 ↗</button>
        <button v-else-if="mode===2" @click="feedback=currentTask.hint;panel=true;collapsed=false">给我提示</button>
        <button v-else @click="experiment(seed)">重新实验</button>
      </div>
    </aside>

    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="collapsed" class="rc-guide" title="岩石实验台"
      light variant="control" :initial-top="88" :initial-right="22" :bottom-inset="guideInset" :min-width="276" :min-height="245">
      <template #title-prefix>
        <svg viewBox="0 0 24 24" width="23" height="23" stroke="currentColor" stroke-linejoin="round" stroke-width="1.65" fill="none">
          <path d="m12 2 10 5-10 5L2 7ZM2 12l10 5 10-5M2 17l10 5 10-5"/>
        </svg>
      </template>
      <div class="rc-body">
        <div class="rc-tabs"><button v-for="(name,i) in tabs" :key="i" :aria-pressed="mode===i" @click="tab(i)">{{name}}</button></div>
        <div v-if="mode===2" class="rc-task">
          <div><button v-for="(_,i) in missions" :key="i" :aria-pressed="mission===i" @click="challenge(i)">{{i+1}}</button></div>
          <strong>{{won?'挑战完成':currentTask.ask}}</strong>
        </div>
        <div v-if="mode===1" class="rc-caption">起始样品
          <select aria-label="更换起始样品" :value="originId(seed)" @change="changeOrigin">
            <option v-for="m in originList" :key="originId(m)" :value="originId(m)">{{samples[m.kind][0]}}{{m.place==='surface'?'（出露）':''}}</option>
          </select>
        </div>
        <div v-if="selected||mode===0" class="rc-caption">{{previewing?'预计产物':selected?'观察样品':'样品变化'}}<small>{{selected?'点击标注可切换':inProgress?'起始样品 → 预计产物':'标本示意'}}</small></div>
        <div class="rc-samples">
          <template v-for="(m,i) in pair" :key="i">
            <svg v-if="i===1" class="rc-arrow" width="26" height="24" viewBox="0 0 26 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12h22m-8-7 8 7-8 7"/></svg>
            <div><div class="rc-stone"><Specimen :kind="m.kind"/></div>
              <b>{{sampleName(m)}}</b><small>{{m.place==='surface'?'出露地表':samples[m.kind][1]}}</small>
            </div>
          </template>
        </div>
        <div v-if="step&&showMicro" class="rc-lens">
          <button :aria-expanded="magnify" @click="magnify=!magnify"><Icon name="eye" :size="16"/>放大观察 <span>{{magnify?'收起 −':'展开 ＋'}}</span></button>
          <MicroView v-if="magnify" :step="step" :p="p"/>
        </div>
        <div v-if="mode&&selected" class="rc-inspect">
          <button @click="focus=undefined">返回{{mode===1?'实验':'任务'}} · {{samples[here.kind][0]}}</button>
          <button v-if="mode===1&&!previewing" @click="experiment(selected)">用此样品重新实验</button>
        </div>
        <template v-else-if="!mode">
          <div class="rc-caption">选择路径<small>点击演示</small></div>
          <div class="rc-routes">
            <button v-for="(item,i) in tours" :key="i" :aria-pressed="tour===i" @click="route(i,true)">
              <span>0{{i+1}}</span><div><strong>{{item.title}}</strong><small>{{item.note}}</small></div>
              <Icon :name="tour===i&&playing?'eye':'play'" :size="16"/>
            </button>
          </div>
        </template>
        <template v-else>
          <div class="rc-caption">施加条件<button :disabled="!log.length" @click="undo"><Icon name="reset" :size="14"/>撤回一步</button></div>
          <div class="rc-choices">
            <button v-for="a in actions" :key="a" :disabled="inProgress||won" :aria-pressed="step?.action===a" @click="apply(a)">{{processes[a][1]}}</button>
            <button v-if="inProgress" class="rc-result" @click="seek(1)">查看结果</button>
            <button v-else-if="won" @click="challenge((mission+1)%missions.length)">下一题</button>
            <button v-else @click="experiment(seed,mode===2)">重新开始</button>
          </div>
          <p v-if="feedback&&!won" class="rc-feedback" role="status">{{feedback}}</p>
          <p v-else class="rc-trail">{{trail}}</p>
          <small v-if="!inProgress&&here.kind==='magma'">熔体成分受原岩和熔融程度影响。接下来另选岩浆样品，比较冷却环境与晶粒大小。</small>
        </template>
        <div class="rc-bottom">
          <button :aria-pressed="label" @click="label=!label;focus=undefined"><i/>岩性标注</button>
          <button :aria-pressed="map" @click="map=!map"><i/>全部路径</button>
          <button :aria-pressed="flow" @click="flow=!flow"><i/>流光</button>
        </div>
        <div v-if="map" class="rc-key"><span v-for="(a,i) in keyColors" :key="a"><i :style="{background:processes[a][2]}"/>{{choices[i]}}</span></div>
      </div>
    </FloatingFeatureCard>

    <nav class="rc-views" aria-label="视角">
      <button v-for="v in cameras" :key="v[0]" :aria-pressed="view===v[0]" @click="go(v[0])"><Icon :name="v[2]" :size="17"/>{{v[1]}}</button>
    </nav>
    <section class="rc-deck">
      <button class="rc-play" :disabled="!step" @click="play"><Icon :name="playing?'pause':done?'reset':'play'" :size="19"/>{{playing?'暂停':done?'重播':initial?'从头播放':ratio===0?'播放':'继续'}}</button>
      <div v-if="step" class="rc-progress">
        <div><strong>{{mode?'当前过程':tours[tour]!.title}}</strong><b>{{progressStep/100}}%</b><small>地质时间压缩示意</small></div>
        <input type="range" min="0" max="10000" :value="progressStep" :style="{'--pct':progressStep/100+'%'}" aria-label="演变进度" @input="scrub">
        <div class="rc-stops" :class="{tour:!mode}">
          <button v-for="(name,i) in stops" :key="i" :aria-pressed="mode===0?stepIndex===i:Math.round(p*2)===i" @click="jump(i)"><span v-if="!mode">0{{i+1}}</span>{{name}}</button>
        </div>
      </div>
      <div v-else class="rc-progress">在实验台选择条件，观察物质如何转化。</div>
      <button class="rc-speed" title="播放速度" @click="speed=speed===4?.5:speed*2">{{speed}}×</button>
    </section>
    <dialog ref="help" class="rc-help">
      <button aria-label="关闭提示" @click="help?.close()"><Icon name="close"/></button>
      <h2>岩石一定要走完一圈吗？</h2>
      <p>点击剖面标注，观察标本或从这里实验。拖动背景旋转，滚轮缩放。开启“全部路径”，比较同一块岩石的不同去向。</p>
      <p>流光指示路径方向，白色圆点标出样品位置。展开“放大观察”，拖动进度条比较晶粒和孔隙的变化。</p>
      <p>从花岗岩出发，分别选择“升温加压”和“升温至初熔”。哪种情况下岩石仍保持固态？除了升温，减压或有水参与也可能促使岩石部分熔融。</p>
      <p>河口沉积物来自多种岩石，成岩实验选取其中富石英的砂层。重熔形成的岩浆成分与原岩和熔融程度有关。选择侵入或喷出时另取相应成分的岩浆。冷却快慢主要影响晶粒大小，不能单凭冷却地点判断岩石种类。</p>
      <small>上海高中地理 · 选择性必修 1　第二单元 主题 3</small>
    </dialog>
  </main>
</template>
