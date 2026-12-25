<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import { useMobilePanels } from '@/components/common/landform-lab/mobile-panels'
import '@/components/common/landform-lab/lab.css'
import './river.css'
import '@/components/common/landform-lab/mobile-panels.css'
import HeadcutSection from './HeadcutSection.vue'
import { lessons, lessonFor, narrative, phase, type Topic, type View } from './lesson'
import { uses, type UseId } from './riverside'
import { createRiverScene, type Frame, type Layers, type Overlay } from './river-scene'
import type { Section } from './survey'
import type { ProcessId } from './contract'
import { captureRate } from './contract'

const mobilePanels=useMobilePanels()
const logoUrl='https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png'
const host=ref<HTMLElement>(), info=ref<HTMLDialogElement>()
const ready=ref(false), error=ref(''), collapsed=ref(false), panel=ref(true)
const speed=ref(1), playing=ref(false), tour=ref(false), view=ref<View|'custom'>('wide')
const id=ref<ProcessId>('overview'), progress=ref(0), level=ref(1), place=ref<UseId>()
const section=shallowRef<Section|null>(null)
const overlay=shallowRef<Overlay>({labels:[],line:'',arrows:[]})
const defaults:Layers={labels:true,flow:true,sediment:true,change:true,section:false,human:true}
const layers=reactive({...defaults})
const tools:{key:keyof Layers;title:string}[]=[
  {key:'labels',title:'地貌标注'},{key:'flow',title:'水流方向'},
  {key:'sediment',title:'泥沙搬运'},{key:'human',title:'人类活动'},
  {key:'change',title:'冲淤变化'},{key:'section',title:'动态剖面'},
]
const source=ref(false), generating=ref(true), group=ref<'land'|'use'>('land')
const slope=ref(1),resistance=ref(1)
const rockNames=['弱','中','强'], gradientNames=['缓','中','陡']
const all=computed(()=>id.value==='overview'&&!source.value)
const overviewNames=['峡谷','瀑布','袭夺','辫流','冲积扇','阶地','河漫滩','曲流','平原','三角洲']
const meltStages=['积雪消融','坡面汇流','注入干流']
const sectionOpen=computed(()=>id.value==='capture'&&!layers.section)
const current=computed(()=>lessonFor(id.value))
const number=computed(()=>lessons.indexOf(current.value))
const focus=computed(()=>uses.find(u=>u.key===place.value))
const choices=computed(()=>!source.value&&current.value.adjust.includes('泥沙')?['少','适中','多']:id.value==='flood'?['低','中','高']:['弱','中','强'])
const state=():Frame=>({id:id.value,p:source.value?0:progress.value,level:level.value,layers,place:place.value,
  slope:slope.value,resistance:resistance.value,
  snow:source.value,run:generating.value,thaw:source.value?(.07+.93*Math.min(1,progress.value*1.65))*([.32,.7,1][level.value]??.7):.62,
  modern:layers.human&&(all.value||id.value==='flood')})
const headTime=computed(()=>phase(state()))
let single=false
function replayHead(instant?:number) {
  tour.value=false;postpone=0;single=instant===undefined
  playing.value=single;progress.value=(.05+(instant??0)*.1)/captureRate(state())
  if(view.value!=='head')fly('head')
}
const step=computed(()=>narrative(state()))
const playLabel=computed(()=>playing.value?'暂停':all.value?'沿河演示':progress.value>=1?'重新演示':progress.value>0?'继续':'开始')
const storyTitle=computed(()=>source.value?(progress.value<.2?'阳光下的冰雪开始消融':progress.value<.58?'融水沿坡汇成小溪':'山间溪流汇入河源'):focus.value?.name??(all.value?'从雪山出发，沿河入海':step.value[2]))
const storyText=computed(()=>source.value?'观察冰舌边缘，融水沿低处汇入山谷。这里的河流由冰雪融水、降雨和地下水共同补给。':focus.value?.text??(all.value?'沿着河水走一趟，看看它在哪里切开山谷，在哪里留下沙洲，人们又如何选择村落和农田的位置。':step.value[3]))
const factor=computed(()=>id.value==='capture'?captureRate(state()):phase({...state(),p:1}))
const stops=computed(()=>source.value?meltStages:all.value?overviewNames:
  current.value.stages.filter(([t])=>t<=factor.value).map(([,name])=>name))
let scene:ReturnType<typeof createRiverScene>|undefined
let postpone=0, firstFrame=0
const two=(n:number)=>String(n).padStart(2,'0')
function fly(to:View) {
  view.value=to
  scene?.fly(to)
}
function select(topic:Topic, guided=false, p=0, play=true) {
  source.value=false;group.value='land'
  single=false;id.value=topic;place.value=undefined;progress.value=p
  slope.value=resistance.value=1
  tour.value=guided;playing.value=play;level.value=1;postpone=0
  layers.section=['valley','terrace','flood','plain','falls'].includes(topic)
  fly('focus')
}
function snow(guided=false) {
  source.value=true;id.value='overview';place.value=undefined
  group.value='land';level.value=1;progress.value=0;playing.value=true;tour.value=guided
  layers.section=false;postpone=0
  fly('focus')
}
function overview() {
  source.value=false;group.value='land'
  tour.value=playing.value=false
  id.value='overview';place.value=undefined;level.value=1;progress.value=0
  layers.section=false;postpone=0
  fly('wide')
}
function visit(key:UseId) {
  source.value=false;group.value='use'
  playing.value=tour.value=false
  id.value='overview';level.value=1;progress.value=0
  place.value=key;layers.human=true;layers.section=false
  fly('focus')
}
function clickMark(link?:Topic|UseId) {
  if(!link)return
  const use=uses.find(u=>u.key===link)
  if(use)visit(use.key)
  else select(link as Topic)
}
function reset(){
  slope.value=resistance.value=1
  generating.value=true;speed.value=1;Object.assign(layers,defaults)
  collapsed.value=false;panel.value=true
  overview()
}
function start(){
  if(all.value){snow(true);return}
  if(progress.value===1&&!postpone){progress.value=0;postpone=0}
  playing.value=!playing.value
}
function next() {
  if(source.value){select('valley',tour.value);return}
  const item=lessons[number.value+1]
  if(item)select(item.id,tour.value)
  else overview()
}
function tick(dt:number){
  if(!playing.value)return
  if(postpone>0) {
    postpone-=dt
    if(postpone<=0)next()
    return
  }
  const was=headTime.value
  const duration=id.value==='capture'?(was<.05?47:was<.15?74:21):id.value==='bend'?15:12
  progress.value=Math.min(1,progress.value+dt*speed.value/duration)
  if(id.value==='capture'){
    if(!single && was<.05 && headTime.value>=.05 && view.value==='focus')fly('head')
    if(view.value==='head' && was<.15 && headTime.value>=.15)fly('focus')
    if(single&&headTime.value>=.149){
      single=playing.value=false;progress.value=.149/captureRate(state())
    }
  }
  if(progress.value===1) {
    if(tour.value && number.value<lessons.length-1)postpone=1.7
    else playing.value=tour.value=false
  }
}
function seek(p:number){
  single=false
  playing.value=tour.value=false;postpone=0
  progress.value=p
  if(id.value==='capture'&&view.value==='head'&&headTime.value>=.6)fly('focus')
}
function jump(index:number){
  if(source.value)seek([0,.2,.58][index]??0)
  else if(all.value)select(lessons[index]!.id)
  else seek(current.value.stages[index]![0]/factor.value)
}
function toggle(key:keyof Layers) {
  if(key==='human'&&!all.value&&id.value!=='flood') {
    overview();layers.human=true
  } else {
    layers[key]=!layers[key]
    if(key==='human'&&!layers.human&&place.value)overview()
  }
}
function activeStop(i:number) {
  if(source.value)return i===(progress.value<.2?0:progress.value<.58?1:2)
  return !all.value && Math.abs(current.value.stages[i]![0]-step.value[0])<.00001
}
function changeLevel(i:number,kind:'level'|'slope'|'resistance'='level') {
  single=false
  const choice={level,slope,resistance}[kind]
  if(choice.value===i)return
  choice.value=i;postpone=0;tour.value=false
  if(id.value==='capture'&&view.value==='head'&&headTime.value>=.62)fly('focus')
  // Keep the instant fixed for a like-for-like comparison.
  if(progress.value===0)playing.value=true
}
function showInfo(){
  scene?.pause(true);info.value?.showModal()
}
function onLayout(){scene?.redraw()}
watch([collapsed,panel,id,place,source,group,()=>step.value[2],()=>layers.section],()=>nextTick(onLayout))
onMounted(()=>{
  firstFrame=requestAnimationFrame(()=>{
    try {
      scene=createRiverScene(host.value!,state,tick,data=>overlay.value=data,data=>section.value=data,()=>view.value='custom')
      ready.value=scene.loaded
    }catch(err){
      console.error(err)
      error.value='场景加载失败，请检查浏览器是否启用 WebGL 2。'
    }
  })
})
onBeforeUnmount(()=>{cancelAnimationFrame(firstFrame);scene?.dispose()})
</script>

<template>
  <main class="lab-page river-lab" data-landform-panels @contextmenu.prevent @pointerup="onLayout">
    <div ref="host" class="lab-scene"></div>
    <div class="lab-shade"></div>
    <header class="lab-header">
      <div class="l-brand">
        <img :src="logoUrl" alt="智地有申" draggable="false"/>
        <div><p>山海之间</p><h1>河流地貌的形成与演变</h1><span>流水地貌 · 侵蚀、搬运与堆积</span></div>
      </div>
      <div class="l-actions">
        <button class="l-icon l-glass" aria-label="复位" @click="reset"><Icon name="reset"/></button>
        <button class="l-icon l-glass" aria-label="教材说明" @click="showInfo"><Icon name="info"/></button>
        <button class="l-panel-button l-glass" :aria-expanded="panel" :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel">
          <Icon name="panel"/><span>{{ panel?'收起操作':'展开操作' }}</span>
        </button>
      </div>
    </header>
    <div v-if="!ready" class="lab-loading" role="status">{{ error||'正在生成流域与河网…' }}</div>
    <div class="rv-overlay">
      <svg width="100%" height="100%" aria-hidden="true">
        <path v-if="overlay.line" :d="overlay.line" class="rv-transect"/>
        <g v-for="(arrow,i) in overlay.arrows" :key="i" class="rv-arrow">
          <path :d="arrow.path" stroke="#322b21ab" stroke-width="6"/>
          <path :d="arrow.path" :stroke="arrow.fill?'#ffd658':'#ff8664'" stroke-width="3.4"/>
        </g>
        <g v-for="m in overlay.labels" :key="m.mark[0]" :class="m.mark[2]">
          <line :x1="m.x" :y1="m.y" :x2="m.x+m.dx" :y2="m.y+m.dy" stroke="#26383888" stroke-width="3"/>
          <line :x1="m.x" :y1="m.y" :x2="m.x+m.dx" :y2="m.y+m.dy" stroke="var(--pin)" stroke-width="1.6"/>
          <circle :cx="m.x" :cy="m.y" r="3.6" stroke="#25392f" stroke-width="1.3" fill="var(--pin)"/>
        </g>
      </svg>
      <template v-for="m in overlay.labels" :key="m.mark[0]">
        <component :is="m.mark[3]?'button':'span'" class="rv-tag" :class="m.mark[2]"
          :style="{left:(m.x+m.dx)+'px', top:(m.y+m.dy)+'px'}" @click="clickMark(m.mark[3])">{{ m.mark[1] }}</component>
      </template>
    </div>
    <section v-mobile-story class="lab-story">
      <div class="rv-reading">
        <div class="l-eyebrow">
          <b>{{ source?'源头':all?(place?'人文':'全景'):two(number+1) }}</b><i/>{{ source?'河流补给 · 冰雪消融':focus?'河流与人类活动':all?'从源头到河口':current.zone+' · '+current.action }}
        </div>
        <h2>{{ storyTitle }}</h2>
        <p>{{ storyText }}</p>
      </div>
      <HeadcutSection v-if="sectionOpen" :q="headTime" :playing="playing" @replay="replayHead()" @visit="replayHead"/>
      <button v-if="all&&!place" class="l-detail-button" @click="snow()">去看高山融水 ↗</button>
      <button v-if="all&&!place" class="l-detail-button" @click="select('capture')">观察河流袭夺 ↗</button>

      <button v-if="place==='dam'" class="l-detail-button" :aria-pressed="generating" @click="generating=!generating">{{ generating?'机组发电中 · 停机':'已停机 · 启动发电' }}</button>
      <button v-else-if="place==='village'||place==='bridge'" class="l-detail-button" @click="select('flood')">涨水时哪里先被淹 ↗</button>
      <button v-if="focus" class="l-detail-button" @click="overview">返回全景</button>
      <button v-if="!all" class="l-detail-button" @click="next">{{ source?'下一站 · V 形谷':number+1<lessons.length?'下一站 · '+lessons[number+1]?.name:'返回流域全景' }} ↗</button>
      <button v-if="!all&&!source&&id!=='capture'" class="l-detail-button" @click="layers.section=!layers.section">
        <Icon name="section" :size="16"/>{{ layers.section?'收起剖面':'观察剖面' }}
      </button>
      <button v-if="id==='capture'" class="l-detail-button" @click="view==='head'?fly('focus'):headTime>=.62?replayHead():fly('head')">{{ view==='head'?'看两条河':headTime>=.62?'重看沟头':'近看沟头 ↗' }}</button>
      <div v-if="section&&!all&&!source" class="rv-section l-glass">
        <header><strong>{{ id==='falls'?'瀑布纵剖面':'沿线地形剖面' }}</strong><small>高度放大示意</small></header>
        <svg viewBox="-4 -3 308 118" role="img" aria-label="同一测线的初始地形与当前河床">
          <path d="M0 28H300 M0 56H300 M0 84H300" stroke="#afc9e0" stroke-dasharray="3 5"/>
          <path :d="section.terrain" fill="#c5a884"/>
          <path :d="section.cut" fill="var(--river-cut)" opacity=".8"/>
          <path :d="section.fill" fill="var(--river-fill)"/>
          <path :d="section.water" fill="var(--river-water)"/>
          <path :d="section.old" fill="none" stroke="#1d4266" stroke-width="1.6" stroke-dasharray="4 3"/>
          <text x="2" y="11">{{ section.left }}</text><text x="298" y="11" text-anchor="end">{{ section.right }}</text>
        </svg>
        <div class="rv-legend"><span>┄ 初始地表</span><span class="cut">侵蚀</span><span class="fill">堆积</span><span class="water">河水</span></div>
      </div>
    </section>
    <FloatingFeatureCard mobile-slide v-if="panel" v-model:collapsed="collapsed" class="lab-control" title="流域导览" light
      variant="control" :initial-top="92" :initial-bottom="mobilePanels?148:undefined" :initial-right="mobilePanels?10:24" :bottom-inset="mobilePanels?148:132" :min-width="278" :min-height="240">
      <template #title-prefix>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="m1 14 6-10 3.5 5L14 2l8 12M5 10l2-1 2 1M12 6l2 1 2-1M2 15q3 2 6 0t6 0 7 0M3 20q3 2 6 0t6 0 6 0" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>
        </svg>
      </template>
      <div class="l-control-body">
        <div class="rv-tabs">
          <button :aria-pressed="group==='land'" @click="group='land'">地貌演变</button>
          <button :aria-pressed="group==='use'" @click="group='use'">人类利用</button>
        </div>
        <div v-if="group==='land'" class="rv-route">
          <div v-if="!all" class="rv-control">
            <div class="l-field-title">{{ source?'冰雪消融强度':current.adjust }}</div>
            <div class="l-options">
              <button v-for="(c,i) in choices" :key="c" :aria-pressed="level===i" @click="changeLevel(i)">{{ c }}</button>
            </div>
          </div>
          <template v-if="id==='capture'">
            <div class="rv-control">
              <div class="l-field-title">低位河坡降</div>
              <div class="l-options">
                <button v-for="(c,i) in gradientNames" :key="c" :aria-pressed="slope===i" @click="changeLevel(i,'slope')">{{ c }}</button>
              </div>
            </div>
            <div class="rv-control">
              <div class="l-field-title">岩土抗蚀性</div>
              <div class="l-options">
                <button v-for="(c,i) in rockNames" :key="c" :aria-pressed="resistance===i" @click="changeLevel(i,'resistance')">{{ c }}</button>
              </div>
            </div>
            <div class="rv-tip">同一时刻对比 · {{ headTime>=.62?'已切穿分水岭':'尚未切穿分水岭' }}</div>
          </template>
          <button class="rv-snow" :aria-pressed="source" @click="snow()">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
              <path d="M2 20L11 3l5 10 2-3 5 10ZM7 11l3-1 2 2 2-2"/>
            </svg>高山融水<span>河源</span>
          </button>
          <div class="rv-list">
            <button v-for="(item,i) in lessons" :key="item.id" :aria-pressed="id===item.id" @click="select(item.id)">
              <small>{{ two(i+1) }}</small>{{ item.name }}<span>{{ item.zone }}</span>
            </button>
          </div>
        </div>
        <div v-else class="rv-route rv-uses">
          <button v-for="(u,i) in uses" :key="u.key" :aria-pressed="place===u.key" @click="visit(u.key)">
            <small>{{ two(i+1) }}</small>
            <div>{{ u.name }}<span>{{ ['利用水位落差','避开常见洪水','连接河流两岸','提水灌田','水陆转运'][i] }}</span></div>
            <span>↗</span>
          </button>
          <button class="rv-flood" @click="select('flood')">模拟洪水，观察村落和低滩 ↗</button>
        </div>
        <div class="l-tools">
          <button v-for="tool in tools" v-show="(!all&&!source||!['section','change'].includes(tool.key))&&(tool.key!=='human'||all||id==='flood')"
            :key="tool.key" class="l-switch" role="switch" :aria-checked="layers[tool.key]" @click="toggle(tool.key)">
            <i/>{{ tool.title }}
          </button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="lab-views l-glass" aria-label="场景观察方式">
      <button :class="{selected:view==='wide'}" @click="overview"><Icon name="eye" :size="16"/>流域全景</button>
      <button :class="{selected:view==='overhead'}" @click="fly('overhead')"><Icon name="top" :size="16"/>俯视水系</button>
      <button :class="{selected:view==='bank'}" @click="fly('bank')"><Icon name="walk" :size="16"/>沿河近看</button>
      <button v-if="!all||place" :class="{selected:view==='focus'}" @click="fly('focus')"><Icon name="eye" :size="16"/>回到现场</button>
    </nav>
    <div v-if="!all&&!source&&layers.change" class="rv-key rv-legend l-glass">
      <span class="cut">{{ id==='capture'?'沟头后退':'侵蚀' }}</span><span v-if="id!=='capture'" class="fill">堆积</span><span v-if="layers.flow" class="water">水流方向</span>
    </div>
    <footer class="lab-footer" :class="{directory:all}">
      <button class="l-play" :aria-label="playLabel" :disabled="!ready" @click="start">
        <Icon :name="playing?'pause':'play'"/><span>{{ playLabel }}</span>
      </button>
      <div class="l-track">
        <div class="l-track-copy">
          <span>{{ source?'高山融水':all?'从源头到河口':current.name }}</span>
          <strong v-if="!all">{{ Math.round(progress*100) }}<small>%</small></strong>
          <span>{{ all?'选择河段，飞近观察':(tour?'沿河演示 · ':'')+'相对时间' }}</span>
        </div>
        <div v-if="!all" class="rv-progress" :style="{'--pct':progress*100+'%'}">
          <input type="range" aria-label="演变进度" min="0" max="100" step=".1" :value="progress*100" @input="seek(Number(($event.target as HTMLInputElement).value)/100)"/>
        </div>
        <div class="l-stops">
          <button v-for="(name,i) in stops" :key="name" :class="{active:activeStop(i)}" @click="jump(i)">
            <small v-if="all">{{ two(i+1) }}</small>{{ name }}
          </button>
        </div>
      </div>
      <button class="l-speed" aria-label="切换播放速度" @click="speed=speed===4 ? .5 : speed*2">{{ speed }}×</button>
    </footer>
    <dialog ref="info" class="lab-dialog" aria-labelledby="rv-title" @close="scene?.pause(false)" @click="($event.target===info)&&info?.close()">
      <div class="l-dialog-inner">
        <header><div><small>上海高中地理 · 流水地貌</small><h2 id="rv-title">河流如何改变大地？</h2></div>
          <button aria-label="关闭说明" @click="info?.close()"><Icon name="close"/></button></header>
        <div class="l-dialog-copy">
          <h3>先看水往哪里流，再看地形怎么变</h3>
          <p>拖动旋转，滚轮缩放，右键平移。点击地貌标注飞近，拖动进度条来回比较。白色流向标记指向下游，暖色颗粒表示放大的泥沙。</p>
          <h3>怎样读冲淤图和剖面？</h3>
          <p>相对本段开始时的地表，珊瑚红表示降低，金黄表示升高。彩色箭头示意作用方向。沿虚线读剖面，比较河床、滩面和水位。峡谷看下切，河弯看侧蚀，河源看溯源侵蚀。</p>
          <h3>课堂探究</h3>
          <p>暂停在袭夺演示的 65%，保持径流不变，分别调缓河道和增强岩土抗蚀性。观察沟头的位置和两条河的连通情况。坡降表示单位水平距离上的水位落差。相同来水下，坡降越大，水流可用于侵蚀的能量通常越多。岩土抗蚀性越强，越难被冲开。</p>
          <p>在“人类利用”中切换水电站的机组，观察水轮机和尾水。水库水位在演示中保持稳定，停机时仍有溢流。再暂停在洪峰，比较河漫滩、桥面和聚落的高度。</p>
          <p class="l-callout">本课取材于上海高中地理必修第一册「流水地貌」，以河流作用为主，拓展河流袭夺等现象。各河段独立回放，地形高度、时间、水位和泥沙均为教学示意。人类活动见现代全景和洪水演示。</p>
        </div>
      </div>
    </dialog>
  </main>
</template>
