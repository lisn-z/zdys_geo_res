<script setup lang="ts">
import {computed, onMounted, onUnmounted, reactive, ref, nextTick, watch} from 'vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import '@/components/common/landform-lab/lesson-logo.css'
import Glyph from './Glyph.vue'
import {available, basins, compact, defaults, initial, questions, winterMonsoonQuestion, stepAt, steps, type View} from './lesson'
import type {Basin, Season} from './currents'
import {mountOcean} from './stage'
import './style.css'

const s = reactive(initial())
const shot=ref(0)
const root=ref<HTMLElement>(), surface=ref<HTMLCanvasElement>(), layer=ref<HTMLCanvasElement>()
const help=ref<HTMLDialogElement>(), contextLost=ref(false)
const panel=ref(true), collapsed=ref(false), tab=ref(0), status=ref('正在载入地球影像…')
const question=ref(0), answer=ref(-1), version=ref(0)
const views:Record<View,string>={globe:'地球仪',map:'展开地图',peru:'秘鲁渔场'}
const layers={names:'名称',parallels:'经纬网',winds:'风带',upwelling:'上升流',fishing:'渔场',moving:'动效'}
const windNames=['减弱','常态','增强']
const selections=computed(()=>available(s.season))
const list=computed(()=>selections.value.filter(c=>c.basin===s.basin))
const current=computed(()=>selections.value.find(c=>c.id===s.id)!)
const peru=computed(()=>s.view==='peru')
const step=computed(()=>stepAt(s.progress))
const active=computed(()=>steps[step.value]!)
const quiz=computed(()=>question.value===2 && s.season==='winter' ? winterMonsoonQuestion : questions[question.value]!)
const progress=computed(()=>Math.floor(s.progress*1000+1e-7)/10)
const compactScreen=ref(false)
const landscape=ref(false)
const panelBottom=ref(90)
const atlasCard=ref<InstanceType<typeof FloatingFeatureCard>>()
const visibleSheet=ref<number>()
watch([atlasCard,collapsed],()=>{visibleSheet.value=undefined})
// 竖屏收成标题条后与缩放按钮同排，给地球腾出中央区域。
watch(collapsed, async folded=>{
  if(!folded || !compactScreen.value)return
  await nextTick() // 等正文 v-show 隐藏后再测量标题条
  atlasCard.value?.moveTo({right:10,top:window.innerHeight})
})
let stage:ReturnType<typeof mountOcean>|undefined, resume=false
let atlasState:{progress:number;playing:boolean}|undefined
let peruState:{progress:number;playing:boolean}|undefined
function resize(){
  visibleSheet.value=undefined
  landscape.value=window.innerHeight<=540 && window.innerWidth>=520
  compactScreen.value=window.innerWidth<=800 && !landscape.value
  panelBottom.value=window.innerHeight<710?76:90
}
onMounted(()=>{
  resize()
  window.addEventListener('resize',resize)
  stage=mountOcean(root.value!,surface.value!,layer.value!,s,select,lost=>{contextLost.value=lost})
  stage.ready.then(ok=>status.value=ok?'':'地球影像加载失败，请检查资源连接并刷新页面。')
})
onUnmounted(()=>{stage?.dispose();window.removeEventListener('resize',resize)})
function angle(i:number){
  if(i===1 && (step.value===0 || step.value>1)) seek(.386)
  if(i===2 && step.value<2) seek(1)
  shot.value=i; stage?.sceneAngle(i)
}
watch(step,i=>{
  if((shot.value===1 && i>1)||(shot.value===2 && i<2))angle(0)
})
function home(){shot.value=0;stage?.focus()}
function reset(){
  Object.assign(s,initial())
  shot.value=question.value=tab.value=0;answer.value=-1;panel.value=true;collapsed.value=false
  atlasState=peruState=undefined;version.value++
  stage?.reset()
}
function view(v:View){
  shot.value=0
  if(v===s.view){home();return}
  if(v==='peru'){
    atlasState={progress:s.progress,playing:s.playing}
    Object.assign(s,peruState??{progress:0,playing:true})
    panel.value=true;collapsed.value=false
  } else if(peru.value){
    peruState={progress:s.progress,playing:s.playing}
    Object.assign(s,atlasState)
  }
  s.view=v
  stage?.changeView()
  nextTick(toTop)
}
function toTop(){root.value?.querySelector('.feature-card-content')?.scrollTo(0,0)}
function select(id:string,whole=false){
  const c=selections.value.find(c=>c.id===id)!
  s.basin=c.basin;s.id=id;s.progress=0;s.playing=false
  stage?.focus(whole)
}
function basin(id:Basin){
  select(defaults[id],true)
}
function season(v:Season){
  if(s.season===v)return
  s.season=v
  if(tab.value===2 && question.value===2){
    answer.value=-1
    if(s.id!==quiz.value.id)select(quiz.value.id)
  }
  if(!selections.value.some(c=>c.id===s.id)) select(defaults[s.basin],true)
  else if(current.value.season){s.progress=0;s.playing=false}
}
function seek(value:number){
  s.playing=false;s.progress=value
}
function play(){
  if(s.progress>=1)s.progress=0
  s.playing=!s.playing
  if(s.playing && !peru.value)stage?.frameTrace()
}
function openTab(i:number){
  tab.value=i
  if(i===1)s.winds=true
  if(i===2)ask(question.value)
  nextTick(toTop)
}
function ask(i:number){
  question.value=i;answer.value=-1
  if(i===2){season('summer');s.winds=true}
  if(i===0){s.upwelling=true;s.fishing=true}
  select(quiz.value.id,i===1)
}
function info(){
  resume=s.playing;s.playing=false;help.value?.showModal()
}
</script>
<template>
  <main ref="root" class="ocean-lab" :style="{'--visible-sheet':visibleSheet ? visibleSheet+'px' : undefined}"
    :class="{'is-peru':peru,'is-flat':s.view==='map',
    'is-stacked':compactScreen && !peru,'has-sheet':panel && !collapsed}">
    <div class="oc-window" aria-hidden="true"></div>
    <canvas class="oc-scene" ref="surface" aria-hidden="true"></canvas>
    <canvas class="oc-flow" ref="layer" :aria-label="peru?'秘鲁海岸上升流立体剖面':'全球表层洋流分布，拖动或缩放，点击流线观察'"></canvas>
    <header class="oc-brand">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>海洋地理　/　表层环流</small><h1>洋流的形成与全球分布</h1></div>
    </header>
    <nav class="oc-views oc-glass" aria-label="场景切换">
      <button v-for="(name,v) in views" :key="v" :aria-pressed="s.view===v" @click="view(v)"><Glyph :name="v"/>{{name}}</button>
    </nav>
    <div class="oc-tools">
      <button title="复位" aria-label="复位" @click="reset"><Icon name="reset"/></button>
      <button title="教材与说明" aria-label="教材与说明" @click="info"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </div>
    <div class="oc-legend" v-if="!peru">
      <div class="oc-keys">
        <span><i class="warm"></i>暖流</span><span><i class="cold"></i>寒流</span>
        <span v-if="s.upwelling"><i class="up"></i>上升流区</span>
        <span v-if="s.fishing"><i class="fish"></i>渔场</span>
        <template v-if="s.winds">
          <span><i class="wind trade"></i>信风</span>
          <span><i class="wind westerly"></i>西风</span>
          <span><i class="wind polar"></i>极地东风</span>
        </template>
      </div>
      <div v-if="s.winds" class="oc-keys">
        <span><i class="monsoon" :class="s.season"></i>南亚{{s.season==='winter'?'东北':'西南'}}季风</span>
        <span><i class="east-asia" :class="s.season"></i>东亚{{s.season==='winter'?'西北':'东南'}}季风</span>
        <span v-if="s.season==='winter'"><i class="australia"></i>澳北西北季风</span>
      </div>
    </div>
    <div class="oc-legend" v-else><strong>南半球　·　面朝北</strong><span>西侧海洋　｜　东侧陆地</span></div>
    <nav v-if="peru" class="oc-shots oc-glass" aria-label="秘鲁观察视角">
      <button v-for="(name,i) in ['海岸全景','俯看离岸','水下近看']" :key="name" :aria-pressed="shot===i" @click="angle(i)">{{name}}</button>
    </nav>
    <div v-if="contextLost || (!peru && status)" class="oc-loading" role="status">
      {{contextLost?'正在恢复画面，进度已保留…':status}}
    </div>
    <FloatingFeatureCard mobile-slide v-if="panel" ref="atlasCard" :key="version+'-'+compactScreen+'-'+landscape" variant="control" class="oc-card"
      @slide-end="visibleSheet=$event"
      :title="peru?'秘鲁沿岸剖面':'洋流图谱'" v-model:collapsed="collapsed" :initial-right="compactScreen||landscape?10:22"
      :initial-top="landscape?62:92" :initial-bottom="compactScreen?panelBottom:undefined" :bottom-inset="compactScreen?panelBottom:12"
      :min-width="landscape?224:278" :min-height="175">
      <template #title-prefix><Glyph :name="peru?'peru':'compass'" :size="23"/></template>
      <div v-if="!peru" class="oc-body">
        <div class="oc-segments oc-tabs">
          <button v-for="(t,i) in ['分布','成因','探究']" :key="t" :aria-pressed="tab===i" @click="openTab(i)">{{t}}</button>
        </div>
        <div class="oc-row oc-season"><b>北半球</b><div class="oc-segments">
          <button :aria-pressed="s.season==='winter'" @click="season('winter')">1 月 · 冬季</button>
          <button :aria-pressed="s.season==='summer'" @click="season('summer')">7 月 · 夏季</button>
        </div></div>
        <template v-if="tab===0">
          <div class="oc-detail">
            <h3><i :class="current.kind"></i>{{current.name}}<small>{{current.kind==='cold'?'寒流':'暖流'}}</small></h3>
            <p>{{current.note}}</p>
            <button v-if="s.id==='peru'" class="oc-case" @click="view('peru')"><Glyph name="peru" :size="22"/>秘鲁渔场为什么鱼多？<Glyph name="right"/></button>
          </div>
          <div class="oc-basins">
            <button v-for="(name,id) in basins" :key="id" :aria-pressed="s.basin===id" @click="basin(id)">{{name}}</button>
          </div>
          <div class="oc-list">
            <button v-for="c in list" :key="c.id" :aria-pressed="s.id===c.id" @click="select(c.id)"><i :class="c.kind"></i>{{compact(c)}}</button>
          </div>
        </template>
        <template v-else-if="tab===1">
          <div class="oc-detail"><h3>风怎样驱动海水？</h3>
            <p>风通过摩擦带动表层海水。信风推动低纬海水向西，盛行西风推动中纬海水向东。地转偏向力和陆地边界也会影响洋流方向。</p>
          </div>
          <div class="oc-causes">
            <button @click="s.winds=true;select('pacific-nec',true)">信风与北赤道暖流 ↗</button>
            <button @click="s.winds=true;select('north-pacific',true)">西风与北太平洋暖流 ↗</button>
            <button @click="s.winds=true;select('monsoon')">观察北印度洋季风换向 ↗</button>
          </div>
          <p class="oc-copy">{{current.note}}</p>
          <button class="oc-case" @click="view('peru')">看离岸输运与上升流<Glyph name="right"/></button>
        </template>
        <template v-else>
          <div class="oc-segments oc-problems"><button v-for="(t,i) in ['秘鲁渔场','环流方向','季风洋流']" :key="t" :aria-pressed="question===i" @click="ask(i)">{{t}}</button></div>
          <h3>{{quiz.title}}</h3>
          <div class="oc-causes">
            <button v-for="(c,i) in quiz.choices" :key="c" :aria-pressed="answer===i" @click="answer=i">{{'ABC'[i]}}　{{c}}</button>
          </div>
          <p v-if="answer!==-1" class="oc-copy" aria-live="polite">{{answer===quiz.answer?'答对了。':'再想一想。'}}{{quiz.why}}</p>
          <button v-if="question===0" class="oc-case" @click="view('peru')">进入剖面验证<Glyph name="right"/></button>
        </template>
        <div class="oc-layers">
          <button v-for="(name,id) in layers" :key="id" role="switch" :aria-checked="s[id]" @click="s[id]=!s[id]"><span></span>{{name}}</button>
        </div>
      </div>
      <div v-else class="oc-body">
        <h2>为什么秘鲁沿岸鱼多？</h2>
        <div class="oc-row oc-wind"><b>沿岸风</b><div class="oc-segments">
          <button v-for="(w,i) in windNames" :key="w" :aria-pressed="s.wind===i" @click="s.wind=i">{{w}}</button>
        </div></div>
        <div class="oc-detail">
          <h3>{{active.title}}</h3>
          <p>{{s.wind===0?active.weak:active.body}}</p>
          <p v-if="s.wind===2" class="oc-add">本例在适度增强的范围内，表水离岸与上升补偿更强。</p>
        </div>
        <div class="oc-stages">
          <button v-for="(st,i) in steps" :key="st.name" :aria-pressed="step===i" @click="seek(i===4?1:i*.2+.186)">
            <small>0{{i+1}}</small>{{st.name}}<span>{{(s.wind===0?['沿岸风弱','离岸减少','补给减弱','饵料减少','鱼群分散']:['沿岸分量向北','向西','补充营养盐','饵料增加','形成渔场'])[i]}}</span>
          </button>
        </div>
        <p class="oc-note">试着把进度拉到最后，再减弱沿岸风。这里压缩了生态响应时间，鱼群和渔船数量不代表实际产量。</p>
        <div class="oc-layers">
          <button role="switch" :aria-checked="s.names" @click="s.names=!s.names"><span></span>名称</button>
          <button role="switch" :aria-checked="s.moving" @click="s.moving=!s.moving"><span></span>动效</button>
        </div>
        <button class="oc-case" @click="view('globe');tab=0;select('peru')">定位秘鲁寒流<Glyph name="right"/></button>
      </div>
    </FloatingFeatureCard>
    <div class="oc-zoom oc-glass">
      <button title="放大" aria-label="放大" @click="stage?.zoom(1.2)"><Glyph name="plus"/></button>
      <button title="缩小" aria-label="缩小" @click="stage?.zoom(1/1.2)"><Glyph name="minus"/></button>
      <button title="回到观察点" aria-label="回到观察点" @click="home"><Glyph name="compass"/></button>
    </div>
    <footer class="oc-dock oc-glass">
      <button class="oc-start" @click="play"><Icon :name="s.playing?'pause':'play'" :size="17"/>{{s.playing?'暂停':s.progress===1?'重播':s.progress>0?'继续':peru?'演示':'追踪'}}</button>
      <div class="oc-track">
        <div class="oc-row"><b>{{peru?active.name:current.name}}　{{progress}}%</b><small>{{peru?'过程演示 · 时间压缩':'沿流向追踪 · 非实际流速'}}</small></div>
        <input type="range" :aria-label="peru?'渔场形成进度':'洋流追踪进度'" min="0" max="100" step=".1" :value="progress"
          :style="{'--oc-p':progress+'%'}" @input="seek(($event.target as HTMLInputElement).valueAsNumber/100)">
      </div>
      <button class="oc-speed" aria-label="切换演示速度" @click="s.speed=s.speed===1?2:s.speed===2?.5:1">{{s.speed}}×</button>
    </footer>
    <dialog ref="help" class="oc-help" @close="s.playing=resume" @click.self="help?.close()">
      <article>
        <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
        <h2>怎样读洋流图？</h2>
        <p>拖动地球或地图，滚轮和双指可缩放。粗箭头表示主要洋流，细箭头表示分支、回流和局地流向。点击主流或它的分支可选中对应洋流，白圈沿主流追踪。暖流和寒流依据流经海区的相对水温区分。</p>
        <p>展开图采用等经纬投影，高纬面积会放大。红色实线是赤道，黄色虚线是南北回归线（南北纬 23°26′），灰线表示其余经纬线。地图左右边缘相接，拖动可移动切口。为便于阅读，密集海区会省略部分名称。</p>
        <p>金黄色带表示上升流主要分布海域，玫红色斜线表示渔场范围。打开两个图层，观察秘鲁近岸的重叠区域。北半球夏季，索马里沿岸也有明显的上升流。</p>
        <p>风按来向命名，箭头指向风吹去的方向。越过赤道的青色信风逐渐变为目的地的季风色。关闭动效可看完整风路。1 月东亚吹西北季风，南亚吹东北季风，部分东北信风越过赤道后转为澳北西北季风。7 月东亚吹东南季风，南半球部分东南信风越过赤道后转为南亚西南季风。</p>
        <p>纽芬兰等渔场表示教材中的经典分布，渔业资源状况会随时间变化。洋流、风带及上升流区是概括示意，未表示实时流速、宽度或渔场边界。</p>
        <h3>秘鲁渔场</h3>
        <p>注意区别沿岸北上的秘鲁寒流和垂直上升的冷水。剖面展示南半球风生水层的净输运，最表面一层水的流向不一定与风垂直。比较风力时假设其他条件不变，强风并不总能带来更多渔获。</p>
        <small>参照上海《选择性必修 1 · 自然地理基础》图 4-13、4-16 至 4-18。底图与流线按教学需求简化。</small>
      </article>
    </dialog>
  </main>
</template>
