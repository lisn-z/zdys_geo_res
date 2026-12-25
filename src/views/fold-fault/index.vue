<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import Icon from '@/components/common/landform-lab/Icon.vue'
import { chapters, faultSteps, faultStops, foldEvidence, foldStops, layers, modes, offsets, questions, track, views,
  type Mode, type State, type View } from './lesson'
import { createScene, type Guide, type Marker } from './scene'
import './fold.css'
import '@/components/common/landform-lab/lesson-logo.css'

const host=ref<HTMLDivElement>(), help=ref<HTMLDialogElement>()
let scene:ReturnType<typeof createScene>|undefined
const error=ref(false), panel=ref(true), folded=ref(false), legend=ref(false), legendFolded=ref(false)
const guideCard=ref<InstanceType<typeof FloatingFeatureCard>>()
const legendCard=ref<InstanceType<typeof FloatingFeatureCard>>()
const stacked=ref(false)
const storyCard=ref<HTMLElement>()
const legendPosition=computed(()=>{
  const story=legend.value&&storyCard.value?.getBoundingClientRect()
  if(!story)return {left:26,top:155}
  return stacked.value?{left:12,top:story.bottom+8}:{left:story.right+12,top:story.top}
})
let narrow:MediaQueryList|undefined
let layoutPending=false
// 并排空间不足时上下放置。只在布局切换时定位，保留用户手动收放和拖动。
function arrangeCards(){
  stacked.value=!!narrow?.matches
  // 隐藏的浮卡无法测量实际高度，等再次展开后再计算位置。
  layoutPending=!panel.value
  if(layoutPending)return
  nextTick(()=>{
    guideCard.value?.moveTo(stacked.value?{right:12,top:window.innerHeight}:{right:22,top:94})
    legendCard.value?.moveTo(legendPosition.value)
  })
}
watch(panel,shown=>{if(shown&&layoutPending)arrangeCards()})
const guides=shallowRef<Guide>({pins:[],arrows:[]})
const view=ref<View>('cut'), focus=ref<Marker>()
const speed=ref(1), initial=ref(true)
const exercise=ref(0), attempt=ref(-1)
const q=computed(()=>questions[exercise.value]!)
const defaults=():State=>({
  mode:'fold',...track(.56),dip:62,labels:true,force:true,spin:false,playing:false,highlight:-1,quiz:false,trace:true,
})
const s=reactive(defaults())
const fold=computed(()=>s.mode==='fold')
const evidence=computed(()=>foldEvidence(s))
const customFold=computed(()=>fold.value&&s.e>0&&s.c!==1)
const stops=computed(()=>fold.value?foldStops:faultStops)
const names=computed(()=>fold.value?chapters.map(item=>item[0]):faultSteps)
const stage=computed(()=>fold.value
  ?s.c<.03?0:s.e===0?s.c<.94?1:2:evidence.value.inverted?4:3
  :s.p<.06?0:s.p<=.22?1:s.p<.96?2:3)
const title=computed(()=>fold.value?chapters[stage.value]![1]:stage.value===0?(s.mode==='strike'?'先找横穿地表的道路':'先找同一条标志层'):stage.value===1?'破裂与错动有何区别？':modes[s.mode][0]+'的形成')
const message=computed(()=>{
  if(fold.value){
    if(stage.value===3&&Math.abs(evidence.value.relief)<.5)return '两处地表已接近等高。切到正视岩层，比较浅色标志层的弯曲方向，再增加挤压强度或差异侵蚀。'
    return chapters[stage.value]![2]
  }
  if(stage.value===0)return s.mode==='strike'?'先观察横穿地表的道路。两边路段相连，尚未发生水平错动。':'先看浅色标志层。两侧岩层还连在一起，处在相同的高度。'
  if(stage.value===1)return '岩体受力出现破裂。只有破裂面两侧的岩块发生明显相对位移时，才能判定是断层。'
  if(s.mode==='strike'&&cut.value)return '平移方向与这个剖面垂直，两侧的水平标志层仍等高。切换到俯视地表，寻找横穿断层的道路。'
  return modes[s.mode][2]
})
const selected=computed(()=>layers[s.highlight])
const movement=computed(()=>offsets(s)[s.mode==='normal'||s.mode==='reverse'||s.mode==='strike'?1:0]!)
const cut=computed(()=>view.value==='cut'||view.value==='straight')
const faultList:Mode[]=['normal','reverse','strike','horst','graben']
// 以同一个千分刻度显示滑块和读数，避免错动开始、结束前提前进位。
const reachedStep=(v:number)=>Math.floor(v*1000+1e-8)
const percent=(v:number)=>reachedStep(v)/10+'%'
let playbackPosition=0
function pause(){s.playing=false}
function clear(){focus.value=undefined;s.highlight=-1}
function go(id:View){
  s.spin=false;view.value=id;focus.value=undefined
  scene?.go(id)
}
function seek(value:number){
  clear();pause();initial.value=false
  Object.assign(s,track(value))
}
function mode(id:Mode){
  s.quiz=false
  if(s.mode==='graben'&&id!=='graben')s.dip=62
  s.mode=id
  if(id==='graben')s.dip=Math.max(69,s.dip)
  legend.value=false
  seek(id==='fold'?.56:1)
  initial.value=true
  go(id==='strike'?'top':'cut')
}
function adjust(which:'c'|'e'|'slip',value:number){
  initial.value=false;pause();clear()
  if(which==='slip'){seek(value>0?.22+.78*value:0);return}
  if(which==='c'){
    s.c=value
    if(value===0)s.e=0
  }else{
    if(s.c===0)return
    s.e=value
  }
  s.p=s.e>0?.56+.44*s.e:.56*s.c
}
function play(){
  if(s.playing){pause();return}
  clear()
  if(initial.value||s.p>=1||customFold.value)seek(0)
  initial.value=false
  playbackPosition=s.p
  s.playing=true
}
function tick(dt:number){
  // 播放时保留不足一格的时间，剖面和读数只取进度条已到达的刻度。
  playbackPosition=Math.min(1,playbackPosition+dt*speed.value/(fold.value?21:13))
  const p=reachedStep(playbackPosition)/1000
  Object.assign(s,track(p))
  if(p>=1)pause()
}
function reset(){
  Object.assign(s,defaults())
  initial.value=panel.value=true
  folded.value=false
  speed.value=1;legend.value=false;clear();go('cut')
}
function choose(i:number){
  if(s.quiz)return
  pause();focus.value=undefined
  s.highlight=i===s.highlight?-1:i
  if(!cut.value)go('straight')
}
function question(i:number){
  exercise.value=i;attempt.value=-1
  const item=q.value
  mode(item.mode);seek(item.p);go(item.view);s.quiz=true
}
function explainQuestion(){
  // 保留题图的侵蚀程度与错动量，退出判读后直接对照构造和地表。
  s.quiz=false
  s.labels=true
  go(q.value.view)
}
function range(event:Event){return Number((event.target as HTMLInputElement).value)/1000}
function pin(item:Marker){if(!s.quiz){pause();clear();focus.value=item}}
watch(s,()=>scene?.invalidate(),{flush:'post'})
onMounted(()=>{
  narrow=window.matchMedia('(max-width: 570px) and (min-height: 540px)')
  narrow.addEventListener('change',arrangeCards)
  if(narrow.matches)arrangeCards()
  try {
    scene=createScene(host.value!,()=>s,tick,items=>{guides.value=items},choose,()=>{s.spin=false})
  }catch(e){console.error(e);error.value=true}
})
onUnmounted(()=>{
  narrow?.removeEventListener('change',arrangeCards)
  scene?.dispose()
})
</script>

<template>
  <main class="tectonic-lab">
    <div ref="host" class="ff-world" aria-label="褶皱与断层三维场景，可拖动旋转、滚轮缩放"></div>
    <div v-if="error" class="ff-error">三维场景加载失败，请检查浏览器是否启用 WebGL 2。</div>
    <div v-else class="ff-pins">
      <div v-for="(a,i) in guides.arrows" :key="i" class="ff-force" :class="{shift:a.motion}"
        :style="{left:a.x+'px',top:a.y+'px',width:a.length+'px',transform:'rotate('+a.angle+'rad)'}"><i/></div>
      <button v-for="(m,i) in guides.pins" :key="m.text+i" class="ff-pin"
        :style="{left:m.x+m.dx+'px',top:m.y+m.dy+'px'}" @click="pin(m)">
        <i :style="{width:Math.hypot(m.dx,m.dy)+'px',transform:'rotate('+Math.atan2(-m.dy,-m.dx)+'rad)'}"/>
        <span>{{m.text}}</span>
      </button>
    </div>
    <header class="ff-mast">
      <img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" />
      <div><small>岩石圈与地表形态</small><h1>构造地貌<span> · </span>褶皱与断层</h1></div>
    </header>
    <div class="ff-tools">
      <button title="复位" aria-label="复位" @click="reset"><Icon name="reset"/></button>
      <button title="学习提示" aria-label="学习提示" @click="pause();help?.showModal()"><Icon name="info"/></button>
      <button :aria-expanded="panel" :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel" :size="18"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </div>

    <aside v-if="s.quiz" ref="storyCard" v-mobile-story class="ff-story">
      <div data-story-grip class="ff-eyebrow"><strong>0{{exercise+1}}</strong><i/>课堂判读</div>
      <h2>{{q.ask}}</h2>
      <p>{{attempt<0?'先找同一岩层或地表标志，再选择答案。':(attempt===q.correct?'判断正确。':'再看证据。')+q.why}}</p>
      <div class="ff-actions"><button @click="question((exercise+1)%questions.length)">下一题 ↗</button>
        <button @click="explainQuestion">演示对应构造</button></div>
    </aside>
    <aside v-else ref="storyCard" v-mobile-story class="ff-story">
      <div data-story-grip class="ff-eyebrow"><strong>{{selected||focus?'观察':'0'+(stage+1)}}</strong><i/>
        {{selected?'岩层判读':focus?'构造标注':modes[s.mode][0]+' · '+names[stage]}}
      </div>
      <h2>{{selected?.name||focus?.text||title}}</h2>
      <p>{{selected?.text||focus?.note||message}}</p>
      <div class="ff-actions">
        <button v-if="selected||focus" @click="clear">回到演变</button>
        <button v-else-if="stage<stops.length-1" @click="seek(stops[stage+1]!)">下一步 · {{names[stage+1]}} ↗</button>
        <button v-else @click="seek(0);play()">重演过程</button>
        <button @click="legend=true;legendFolded=false;panel=true"><Icon name="section" :size="16"/>岩层图例</button>
      </div>
    </aside>

    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ff-guide" title="构造探究"
      light variant="control" :initial-top="94" :initial-right="22" :bottom-inset="stacked?144:120" :min-width="275" :min-height="stacked?120:232">
      <template #title-prefix><Icon name="section" :size="24"/></template>
      <div class="ff-tabs">
        <button :aria-pressed="fold&&!s.quiz" @click="mode('fold')">褶皱</button>
        <button :aria-pressed="!fold&&!s.quiz" @click="mode('normal')">断层</button>
        <button :aria-pressed="s.quiz" @click="question(0)">课堂判读</button>
      </div>
      <template v-if="s.quiz">
        <div class="ff-caption">看图判断 <small>{{exercise+1}} / {{questions.length}}</small></div>
        <div class="ff-grid ff-question-list"><button v-for="(_,i) in questions" :key="i" :aria-pressed="exercise===i" @click="question(i)">{{i+1}}</button></div>
        <h3 class="ff-ask">{{q.ask}}</h3>
        <div class="ff-answers">
          <button v-for="(answer,i) in q.answers" :key="i" :class="{right:attempt===i&&i===q.correct,wrong:attempt===i&&i!==q.correct}" @click="attempt=i">
            <span>{{'ABC'[i]}}</span>{{answer}}
          </button>
        </div>
        <p aria-live="polite" class="ff-result">{{attempt<0?'点击答案，查看判断证据。':(attempt===q.correct?'判断正确。':'再看证据。')+q.why}}</p>
        <div class="ff-actions"><button @click="question((exercise+1)%questions.length)">下一题</button>
          <button @click="explainQuestion">退出判读</button></div>
      </template>
      <template v-else>
        <template v-if="fold">
          <div class="ff-caption">过程预设 <small>点击跳转</small></div>
          <div class="ff-grid">
            <button v-for="(c,i) in chapters" :key="i" :aria-pressed="stage===i" @click="seek(foldStops[i]!)">{{c[0]}}</button>
          </div>
          <label class="ff-param">挤压强度 <strong>{{percent(s.c)}}</strong>
            <input aria-label="挤压强度" type="range" min="0" max="1000" :value="reachedStep(s.c)" @input="adjust('c',range($event))" />
          </label>
          <label class="ff-param">差异侵蚀 <strong>{{percent(s.e)}}</strong>
            <input aria-label="侵蚀强度" type="range" min="0" max="1000" :disabled="s.c===0" :value="reachedStep(s.e)" @input="adjust('e',range($event))" />
          </label>
          <div class="ff-result"><b>岩层连续性 · {{s.c<.03?'近水平':'连续弯曲'}}</b>
            <p v-if="s.c===0">先增加挤压强度，形成褶皱后再比较两处的差异侵蚀。</p>
            <p v-else>拖动侵蚀滑块，比较两处地表削低的程度。{{!cut?'切换到正视岩层可对照地下构造。':evidence.trace?'虚线表示侵蚀前的地表。':'点击剖面的岩层可单独突出显示。'}}</p>
          </div>
        </template>
        <template v-else>
          <div class="ff-caption">断层类型与组合 <small>切换观察</small></div>
          <div class="ff-grid">
            <button v-for="id in faultList" :key="id" :aria-pressed="s.mode===id" @click="mode(id)">{{modes[id][0]}}</button>
          </div>
          <label class="ff-param">断层错动量 <strong>{{percent(s.slip)}}</strong>
            <input aria-label="断层错动量" type="range" min="0" max="1000" :value="reachedStep(s.slip)" @input="adjust('slip',range($event))" />
          </label>
          <label v-if="s.mode!=='strike'" class="ff-param">断层面倾角 <strong>{{s.dip}}°</strong>
            <input aria-label="断层面倾角" type="range" :min="s.mode==='graben'?69:45" max="80" v-model.number="s.dip" @input="pause();clear()" />
          </label>
          <div class="ff-result"><b>{{modes[s.mode][1]}} · 相对位移</b>
            <p>水平 {{Math.hypot(movement.dx,movement.dz).toFixed(1)}}　垂直 {{Math.abs(movement.dy).toFixed(1)}}（模型单位）</p>
            <p v-if="s.mode==='strike'">俯视地表，拖动错动量观察道路两端。</p>
            <p v-if="s.mode==='graben'">以中间岩块为参照，错动时两侧相对升高。为保留完整标志层，本例采用较陡的断层面。</p>
            <p v-if="s.mode==='horst'">以中间岩块为参照，错动时两侧相对下降。数值表示一侧相对中间的位移。</p>
          </div>
        </template>
        <div class="ff-switches">
          <label><input type="checkbox" v-model="s.labels">构造标注</label>
          <label><input type="checkbox" v-model="s.force">受力与位移</label>
          <label v-if="fold"><input type="checkbox" v-model="s.trace">原地表线</label>
          <label><input type="checkbox" :checked="s.spin" @change="s.spin?s.spin=false:(go('land'),s.spin=true)">环绕观察</label>
        </div>
        <small class="ff-note">橙色箭头表示受力，浅色箭头表示相对运动或剥蚀。时间与尺度为示意。</small>
      </template>
    </FloatingFeatureCard>
    <FloatingFeatureCard mobile-slide ref="legendCard" v-if="legend" v-model:collapsed="legendFolded" v-show="panel" class="ff-legend" title="岩层图例" light variant="data"
      closable :initial-left="legendPosition.left" :initial-top="legendPosition.top" :min-width="250" :bottom-inset="stacked?144:120" @close="legend=false">
      <div class="ff-caption">由新到老 <small>点击追踪</small></div>
      <div class="ff-units"><button v-for="(l,i) in layers" :key="i" :aria-pressed="s.highlight===i" @click="choose(i)">
        <i :style="{background:l.color}"/>{{l.name}}<small>{{ i===4?'标志层':i===0?'较新':i===6?'较老':'' }}</small>
      </button></div>
      <div class="ff-result">{{selected?.text||'颜色用于区分本例中的岩层。单凭岩性或颜色不能判断岩层新老。'}}</div>
    </FloatingFeatureCard>

    <nav class="ff-views" aria-label="观察视角">
      <button v-for="[id,label,icon] in views" :key="id" :aria-pressed="view===id" @click="go(id)">
        <Icon :name="icon" :size="16"/>{{label}}
      </button>
      <button v-if="!s.quiz" class="ff-units-short" aria-label="岩层图例"
        @click="legend=true;legendFolded=false;panel=true">图例</button>
    </nav>
    <div v-if="!s.quiz" class="ff-deck">
      <button class="ff-play" @click="play">
        <Icon :name="s.playing?'pause':'play'" :size="18"/>{{s.playing?'暂停':initial||customFold?'从头演示':s.p>=1?'重新演示':'继续'}}
      </button>
      <div class="ff-time">
        <div><b>{{names[stage]}}　{{percent(s.p)}}</b><span>{{modes[s.mode][0]}} · {{fold&&s.e>0?'风化与侵蚀':modes[s.mode][1]}}</span></div>
        <input aria-label="演变进度" type="range" min="0" max="1000" :value="reachedStep(s.p)"
          :style="{'--ff-progress':percent(s.p)}" @input="seek(range($event))" />
        <div class="ff-chapters"><button v-for="(name,i) in names" :key="i"
          :aria-pressed="stage===i" @click="seek(stops[i]!)">0{{i+1}} {{name}}</button></div>
      </div>
      <button class="ff-speed" title="切换倍速" @click="speed=speed===1?2:speed===2?.5:1">{{speed}}×</button>
    </div>
    <div v-else class="ff-deck ff-quizbar">
      <button class="ff-play" @click="explainQuestion">退出判读</button>
      <b>第 {{exercise+1}} 题　{{attempt<0?'观察地层与地表':attempt===q.correct?'判断正确':'再看证据'}}</b>
      <button @click="question((exercise+1)%questions.length)">下一题 ↗</button>
    </div>
    <dialog ref="help" class="ff-help">
      <button aria-label="关闭提示" @click="help?.close()"><Icon name="close"/></button>
      <h2>从地表追踪到岩层</h2>
      <h3>地势高就是背斜吗？</h3>
      <p>正视标志层，比较两翼的倾向。背斜核部岩层较老，向斜核部较新。这里的岩层没有倒转，岩层形态和地表高低可以不同。</p>
      <h3>断层两侧如何运动？</h3>
      <p>点击“断层”，先看沿倾斜断层面的错动，再俯视平移断层上的道路。倾角、层厚和滑动距离采用教学示意值。地垒和地堑比较中间岩块与一侧岩块的相对位移。</p>
      <h3>怎样观察和推演？</h3>
      <p>拖动场景旋转，滚轮缩放。点击剖面追踪岩层，切换山地全景可环绕观察。进度条串联典型过程。独立调节条件后，重新演示将恢复标准过程。</p>
      <small>上海《选择性必修 1 · 自然地理基础》第 37–39 页，参照第 49 页读图探究自编判读题。断层细分与组合为拓展。<br/>
        <a href="https://www.nps.gov/articles/tectonic-folding.htm" target="_blank" rel="noopener">NPS 褶皱</a>　
        <a href="https://www.usgs.gov/faqs/what-a-fault-and-what-are-different-types" target="_blank" rel="noopener">USGS 断层</a>
      </small>
    </dialog>
  </main>
</template>
