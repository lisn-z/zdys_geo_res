<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import Icon from '@/components/common/landform-lab/Icon.vue'
import { useGuideLayout } from '@/components/common/landform-lab/guidePosition'
import '@/components/common/landform-lab/lesson-logo.css'
import { createScene,views,type Overlay } from './scene'
import { model,options,schemes,waveNames,energies,supplies,sizes,stageAt,stages,trials,fillEnd,sideStations,centreName,signed,describe,report,type Options } from './model'
import './coast.css'

const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>(),failed=ref(false)
const panel=ref(true),folded=ref(false)
const {guideCard,guideInset}=useGuideLayout(panel,92,150,116)
const overlay=shallowRef<Overlay>()
let scene:ReturnType<typeof createScene>|undefined
const config=ref(options()),saved=ref<Options>(),playhead=ref(.88),playing=ref(false),speed=ref(1),intro=ref(true)
const view=ref(0),tab=ref(0),quiz=ref(0),choice=ref(-1)
const animate=ref(true),grains=ref(true),lines=ref(true),arrows=ref(true),labels=ref(true)
const answers=ref<HTMLElement>(),feedback=ref<HTMLElement>()
const task=computed(()=>trials[quiz.value]!)
const predicting=computed(()=>tab.value===2&&choice.value<0)
// 播放时钟保留不足一格的余量。模型、读数和曲线都取滑块已到达的刻度。
const progressStep=computed(()=>Math.floor(playhead.value*1000))
const p=computed(()=>progressStep.value/1000)
const stage=computed(()=>stageAt(p.value,config.value.scheme))
const questions=['波浪怎样搬动砂粒？','这项工程怎样改变海滩？','沙子去了哪里？','岸线为什么改变？']
const centre=computed(()=>centreName(config.value.scheme))
const cue=computed(()=>[
  lines.value?'白色虚线是原岸线。':'',
  grains.value?'金色颗粒示意沿岸输沙。':'',
  labels.value?'比较 A、B 两处，再反转波向验证你的判断。':'比较丁坝两侧，再反转波向验证你的判断。'
].join(''))
const story=computed(()=>predicting.value?['先预测，再验证',task.value.ask]:
  intro.value?['同一道坝，两边为何不同？',cue.value]:report(config.value,p.value,lines.value))
const sizeName=computed(()=>config.value.scheme==='feed'?'补沙量':config.value.scheme==='groin'?'丁坝长度':'离岸堤长度')
const groups=computed(()=>[
  {key:'direction',label:'波浪方向',list:waveNames},
  {key:'supply',label:'背景来沙',list:supplies},
  {key:'energy',label:'波浪强度',list:energies},
  ...(config.value.scheme==='natural'?[]:[{key:'size',label:sizeName.value,list:sizes} as const])
] as const)
const controls=[
  {flag:labels,name:'地貌标注'},{flag:lines,name:'原始岸线'},
  {flag:arrows,name:'波向与输沙'},{flag:grains,name:'示踪砂粒'},{flag:animate,name:'波浪动画'}
]
const current=computed(()=>model(config.value,p.value)),previous=computed(()=>saved.value&&model(saved.value,p.value))
const profile=(o:ReturnType<typeof model>)=>Array.from({length:161},(_,i)=>i*2+','+(42+o.displacement((i-80)*.55)*2.3)).join(' ')
const storageKey='zdys:coastal-engineering:comparison:1'
const storageOk=ref(true)
function store(item?:Options){
  saved.value=item
  try{
    if(item)localStorage.setItem(storageKey,JSON.stringify(item))
    else localStorage.removeItem(storageKey)
    storageOk.value=true
  }catch{storageOk.value=false}
}
function go(i:number){view.value=i;scene?.go(i)}
function pause(){playing.value=false}
function seek(x:number){pause();intro.value=false;playhead.value=x}
function play(){
  if(playing.value){pause();return}
  if(predicting.value)return
  if(intro.value||p.value>=1)playhead.value=0
  intro.value=false;playing.value=true
}
function tick(dt:number){
  playhead.value=Math.min(1,playhead.value+speed.value*dt/18)
  if(p.value===1)pause()
}
function apply(patch:Partial<Options>){
  config.value={...config.value,...patch}
  intro.value=false
  if(tab.value===1){pause();return}
  seek(.06);play()
}
// 题目自带实验条件。离开探究时还原学生原来的方案和观察进度。
let experiment:{s:Options;p:number;view:number}|undefined
function selectTask(i:number){
  quiz.value=i;choice.value=-1
  config.value={...options(),scheme:task.value.scheme,direction:task.value.direction}
  seek(task.value.scheme==='feed'?fillEnd:.28);go(1)
  nextTick(()=>answers.value?.scrollIntoView({block:'nearest'}))
}
function predict(i:number){
  choice.value=i
  play()
  nextTick(()=>feedback.value?.scrollIntoView({block:'nearest'}))
}
function changeTab(i:number){
  if(tab.value===i)return
  pause();intro.value=false
  tab.value=i
  if(i===2){
    experiment={s:config.value,p:p.value,view:view.value}
    selectTask(quiz.value)
  }else if(experiment){
    config.value=experiment.s
    seek(experiment.p)
    go(experiment.view<0?0:experiment.view)
    experiment=undefined
  }
}
function save(){pause();store({...config.value});changeTab(1)}
function swap(){
  if(!saved.value)return
  const prior=saved.value
  store({...config.value});config.value={...prior};pause()
}
function reset(){
  experiment=undefined
  config.value=options();pause();playhead.value=.88;intro.value=true;tab.value=quiz.value=0;choice.value=-1
  speed.value=1;labels.value=lines.value=arrows.value=grains.value=panel.value=true
  animate.value=!matchMedia('(prefers-reduced-motion: reduce)').matches;folded.value=false;go(0)
}
function read(){
  return {s:config.value,p:p.value,play:playing.value,animate:animate.value,original:lines.value,grains:grains.value,
    saved:tab.value===1?saved.value:undefined}
}
watch(read,()=>scene?.invalidate(),{flush:'sync'})
onMounted(()=>{
  animate.value=!matchMedia('(prefers-reduced-motion: reduce)').matches
  try{
    const s=JSON.parse(localStorage.getItem(storageKey)||'null')
    if(s&&Object.prototype.hasOwnProperty.call(schemes,s.scheme)&&[-1,0,1].includes(s.direction)&&[s.energy,s.supply,s.size].every(v=>[0,1,2].includes(v)))saved.value=s
  }catch{storageOk.value=false}
  try{
    scene=createScene(host.value!,read,tick,o=>{overlay.value=o},()=>{view.value=-1})
  }catch(e){failed.value=true;console.error(e)}
})
onUnmounted(()=>scene?.dispose())
</script>

<template>
  <main class="coast-lab">
    <div ref="host" class="ce-world" aria-label="三维海岸，拖动旋转，滚轮缩放"></div>
    <div v-if="failed" class="ce-error">三维场景加载失败，请检查 WebGL 2。仍可在条件对照中查看岸线。</div>
    <div v-if="overlay" class="ce-overlay">
      <svg width="100%" height="100%" fill="none" aria-hidden="true">
        <defs>
          <marker id="ce-wave" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path fill="#fffcf0" d="M0 0 6 3 0 6 1.5 3Z"/></marker>
          <marker id="ce-drift" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path fill="#ffd674" d="M0 0 6 3 0 6 1.5 3Z"/></marker>
        </defs>
        <path v-if="overlay.original" :d="overlay.original" stroke="white" stroke-width="2.4" stroke-dasharray="7 5"/>
        <path v-if="overlay.other" :d="overlay.other" stroke="#da91ff" stroke-width="3" stroke-dasharray="10 4"/>
        <g v-if="arrows">
          <path v-for="wave in overlay.waves" :key="wave" :d="wave" stroke="#fffcf0d9" stroke-width="3" marker-end="url(#ce-wave)"/>
          <path v-if="overlay.drift" :d="overlay.drift" stroke="#ffd674" stroke-width="3.5" marker-end="url(#ce-drift)"/>
        </g>
      </svg>
      <template v-if="labels">
        <div class="ce-pin" v-for="pin in overlay.pins" :key="pin.label" :style="{left:pin.x+pin.dx+'px',top:pin.y+pin.dy+'px'}">
          <i :style="{width:Math.hypot(pin.dx,pin.dy)+'px',transform:'rotate('+Math.atan2(-pin.dy,-pin.dx)+'rad)'}"/><span>{{pin.label}}</span>
        </div>
      </template>
    </div>
    <header class="ce-brand"><img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>海岸地貌 · 人类活动</small><h1>海岸工程与岸线变化</h1></div>
    </header>
    <nav class="ce-tools">
      <button title="复位" aria-label="复位" @click="reset"><Icon name="reset"/></button>
      <button title="教材与上海案例" aria-label="教材与上海案例" @click="pause();help?.showModal()"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>

    <aside v-mobile-story class="ce-box ce-story">
      <div data-story-grip class="ce-over"><b>{{intro?'观察':predicting?'预测':'0'+(stage+1)}}</b><i/>{{intro?schemes[config.scheme]:predicting?'· '+task.title:config.scheme==='natural'&&stage===1?'波浪如何影响海滩？':questions[stage]}}</div>
      <h2>{{story[0]}}</h2>
      <p>{{story[1]}}</p>
      <div class="ce-key" v-if="arrows||lines">
        <span v-if="arrows">{{['↖','↑','↗'][config.direction+1]}} 入射波</span><span v-if="arrows&&config.direction">{{config.direction>0?'⟶':'⟵'}} 沿岸输沙</span><span v-if="lines">┄ 原岸线</span>
      </div>
      <div class="ce-actions" v-if="tab!==2">
        <button @click="apply({direction:-config.direction||1})">{{config.direction?'反转波向':'改为斜入射'}}</button>
        <button @click="pause();help?.showModal()">上海案例 ↗</button>
      </div>
      <div v-if="tab===2&&predicting" class="ce-actions" v-show="!panel||folded"><button @click="panel=true;folded=false">选择预测</button></div>
    </aside>

    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="ce-guide" light variant="control"
      title="海岸实验台" :initial-top="92" :initial-right="22" :min-width="260" :min-height="228" :bottom-inset="guideInset">
      <template #title-prefix><Icon name="wind" :size="23"/></template>
      <div class="ce-body">
        <div class="ce-row ce-tabs"><button v-for="(name,i) in ['工程实验','条件对照','探究任务']" :key="name" :aria-pressed="tab===i" @click="changeTab(i)">{{name}}</button></div>
        <template v-if="tab===2">
          <div class="ce-caption ce-task-count">预测与验证 <small>{{quiz+1}} / {{trials.length}}</small></div>
          <div class="ce-row"><button v-for="(q,i) in trials" :key="i" :aria-label="q.title" :aria-pressed="quiz===i" @click="selectTask(i)">0{{i+1}}</button></div>
          <div :class="{'ce-prompt-copy':predicting}"><h3>{{task.title}}</h3><p>{{task.ask}}</p></div>
          <div ref="answers" class="ce-answers"><button v-for="(a,i) in task.answers" :key="a" :aria-pressed="choice===i" :disabled="choice!==-1" @click="predict(i)">{{a}}</button></div>
          <div v-if="choice!==-1" ref="feedback" role="status" class="ce-feedback">
            <b>{{choice===task.answer?'预测正确':'再看一看 · '+task.answers[task.answer]}}</b><p>{{task.why}}</p>
            <div v-if="task.scheme==='feed'" class="ce-row ce-observe">
              <button @click="seek(fillEnd)">回看补沙完成</button>
              <strong>C {{signed(current.displacement(0))}}</strong>
            </div>
            <div class="ce-row"><button @click="seek(1)">查看结果</button><button @click="selectTask((quiz+1)%trials.length)">{{quiz===trials.length-1?'再来一轮':'下一题'}}</button></div>
          </div>
        </template>
        <template v-else>
          <div class="ce-config" :class="{'ce-comparing':tab===1}">
            <div>
              <div class="ce-caption">工程方案<small>{{tab===1?'同一进度比较':'切换后重新演示'}}</small></div>
              <div class="ce-row ce-grid"><button v-for="(name,key) in schemes" :key="key" :aria-pressed="config.scheme===key" @click="apply({scheme:key})">{{name}}</button></div>
              <div v-for="g in groups" :key="g.key">
                <div class="ce-caption">{{g.label}}</div>
                <div class="ce-row"><button v-for="(opt,i) in g.list" :key="opt" :aria-pressed="config[g.key]===(g.key==='direction'?i-1:i)" @click="apply({[g.key]:g.key==='direction'?i-1:i})">{{opt}}</button></div>
              </div>
            </div>
            <div class="ce-readings">
              <div class="ce-caption">岸线位移 <small>相对值 · 正值向海</small></div>
              <div class="ce-pair">
                <div v-for="x in sideStations" :key="x">{{x<0?'A 左岸段':'B 右岸段'}} <b :class="{loss:current.displacement(x)<-.05}">{{signed(current.displacement(x))}}</b></div>
              </div>
              <div v-if="centre" class="ce-pair ce-centre">
                <div>C {{centre}} <b :class="{loss:current.displacement(0)<-.05}">{{signed(current.displacement(0))}}</b></div>
              </div>
              <template v-if="tab===1">
                <svg viewBox="0 0 320 88" class="ce-plot" aria-label="岸线位移对比，向下为向海推进">
                  <path d="M0 42H320 M131 0V88 M189 0V88" stroke="#a4c1ca" stroke-dasharray="4 3"/>
                  <path v-if="centre" d="M160 0V88" stroke="#728e96" stroke-dasharray="3 4"/>
                  <polyline :points="profile(current)" stroke="#006966" stroke-width="3" fill="none"/>
                  <polyline v-if="previous" :points="profile(previous)" stroke="#994fb6" stroke-width="2.3" stroke-dasharray="5 4" fill="none"/>
                </svg>
                <small>实线为当前方案，向下表示向海推进。</small>
                <p v-if="saved" class="ce-saved">虚线对照 · {{describe(saved)}}</p>
                <small v-if="previous&&p<=.14">此时两条岸线重合。向后拖动进度条，观察工程介入后的变化。</small>
                <p v-if="!saved">保留当前条件，再改变一项，观察两条岸线的差别。</p>
                <div class="ce-row" v-if="saved"><button @click="swap">交换方案</button><button @click="store()"><Icon name="trash" :size="14"/>删除对照</button></div>
              </template>
            </div>
          </div>
          <button class="ce-save" @click="save"><Icon name="save" :size="16"/>{{saved?'替换对照条件':'保留条件作对照'}}</button>
          <small v-if="!storageOk">本次对照仅在当前页面保留。</small>
        </template>
        <div class="ce-flags"><button v-for="ctrl in controls" :key="ctrl.name" :aria-pressed="ctrl.flag.value" @click="ctrl.flag.value=!ctrl.flag.value"><i/>{{ctrl.name}}</button></div>
        <small>固定水位的沙质海岸示意，地形与时间均有简化。</small>
      </div>
    </FloatingFeatureCard>
    <nav class="ce-views ce-box"><button v-for="(name,i) in views" :key="i" :aria-pressed="view===i" @click="go(i)"><Icon :name="['eye','top','section'][i]!" :size="16"/>{{name}}</button></nav>
    <div class="ce-deck ce-box">
      <button class="ce-play" :disabled="predicting" @click="play"><Icon :name="playing?'pause':intro||p===1?'reset':'play'" :size="17"/>{{playing?'暂停':intro?'从头演示':p===1?'重新演示':predicting?'请先预测':!p?'开始演示':'继续'}}</button>
      <div class="ce-time">
        <div><strong>{{schemes[config.scheme]}} · {{progressStep/10}}%</strong><small>{{waveNames[config.direction+1]}} · 来沙{{supplies[config.supply]}}</small></div>
        <input type="range" min="0" max="1000" :disabled="predicting" aria-label="岸线演变进度" :value="progressStep" :style="{'--progress':progressStep/10+'%'}" @input="seek(($event.target as HTMLInputElement).valueAsNumber/1000)">
        <div><button v-for="(name,i) in stages" :key="i" :disabled="predicting" :aria-pressed="stage===i" @click="seek([0,.25,.54,1][i]!)"><span>0{{i+1}} </span>{{config.scheme==='natural'&&i===1?'波浪作用':name}}</button></div>
      </div>
      <button aria-label="切换演示速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="ce-help ce-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>上海地理 · 教材与拓展</small><h2>海岸线也会被人类改变</h2>
      <p>上海浦东国际机场选址时，建设者通过修筑促淤坝、人工吹沙等方式利用河口滩涂。读图 2-34，找出 1996 年海岸线，再和图中的机场位置比较。</p>
      <p>本实验选用沙质海岸，演示斜向来波、沿岸输沙和工程干预。长江口滩涂还受潮汐、河流来沙等影响，不能直接用实验数值推算上海的岸线变化。</p>
      <h3>怎样做一次公平的比较？</h3>
      <p>背景来沙表示外部补给与流失的相对大小。波向控制沿岸净输沙方向。即使波浪正入射，局部仍会有砂粒重新分布。离岸堤演示的是堤后淤积但尚未连岛的情形。</p>
      <p>先保留自然岸条件，再选择丁坝，保持波向、浪强和来沙量不变。拖动进度条，看原始岸线、当前岸线和紫色对照线在哪里分开。A、B 的正负表示相对初始位置的进退。</p>
      <small>必修第一册第 82、101 页 · 选择性必修 1 第 47–48 页<br>拓展阅读　<a href="https://www.nps.gov/articles/groins-and-jetties.htm" target="_blank" rel="noopener">丁坝与沿岸输沙</a></small>
    </dialog>
  </main>
</template>
