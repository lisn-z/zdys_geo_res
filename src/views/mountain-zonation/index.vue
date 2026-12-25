<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import Icon from '@/components/common/landform-lab/Icon.vue'
import { useGuideLayout } from '@/components/common/landform-lab/guidePosition'
import '@/components/common/landform-lab/lesson-logo.css'
import { createExpedition, type Pin } from './scene'
import { initial, profile, locate, middle, spanText, fraction, otherSide, note, peaks, latitudes, kinds, mountains, investigations, type Setting, type Kind, type Side, type Profile } from './belts'
import './alpine.css'

const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>(),failed=ref(false)
const panel=ref(true),folded=ref(false)
const {guideCard,guideInset}=useGuideLayout(panel,92,150,116)
const pin=shallowRef<Pin>()
const options=ref(initial()),current=computed(()=>profile(options.value))
const altitude=ref(2400),view=ref(0),auto=ref(false),speed=ref(1),direction=ref(1)
const showLine=ref(true),showLabel=ref(true)
const tab=ref(0),quiz=ref(0),answer=ref(-1)
const task=computed(()=>investigations[quiz.value]!)
const displayAlt=computed(()=>Math.round(altitude.value))
const active=computed(()=>locate(current.value,displayAlt.value))
const locked=computed(()=>tab.value===2&&answer.value<0)
// 课堂预设与交换只改变临时对照，保留学生手动记录的条件。
const saved=ref<Setting>(),preview=ref<Setting>()
const reference=computed(()=>preview.value??saved.value??otherSide(options.value))
const pair=computed(()=>[current.value,profile(reference.value)])
const rulerMax=computed(()=>Math.ceil(Math.max(...pair.value.map(p=>p.top))/1000)*1000)
const measure=(p:Profile)=>displayAlt.value<p.foot?'低于剖面起点':displayAlt.value>p.top?'高于山顶':locate(p,displayAlt.value).name
const targetName=(p:Profile)=>p.name+(p.name.includes('°')?' · '+p.top+' m':'')
const changeTemp=computed(()=>((displayAlt.value-current.value.foot)*.006).toFixed(1))
const example=computed(()=>options.value.kind==='bai'?'带谱据图 5-20':'高度为示意值')
const distance=computed(()=>fraction(current.value,altitude.value))
const locatePoint=(a:number)=>Math.min(current.value.top,Math.max(current.value.foot,a))
const sKey='zdys:mountain-zonation:reference:1'
const storageOk=ref(true)
let scene:ReturnType<typeof createExpedition>|undefined
let beforeTask:{s:Setting,alt:number,view:number}|undefined
const read=()=>({s:options.value,alt:displayAlt.value,view:view.value,line:showLine.value,auto:auto.value})
function stop(){auto.value=false}
function seek(a:number){
  stop()
  scene?.clearSample()
  altitude.value=locatePoint(Math.round(a))
}
function go(i:number){
  view.value=i
  scene?.refocus()
}
function play(){
  if(auto.value){stop();return}
  if(direction.value>0&&distance.value>=1)seek(current.value.foot)
  if(direction.value<0&&distance.value<=0)seek(current.value.top)
  auto.value=true
}
function tick(seconds:number){
  const step=seconds*(current.value.top-current.value.foot)/35
  altitude.value=locatePoint(altitude.value+direction.value*step*speed.value)
  if(distance.value>=1||distance.value<=0)stop()
}
function update(patch:Partial<Setting>,a=altitude.value){
  stop()
  options.value={...options.value,...patch}
  if(options.value.kind==='bai')options.value.side=1
  seek(a)
  scene?.refocus(true)
}
function select(patch:Partial<Setting>,a=altitude.value){
  // 切到预设组合中的另一侧时，同时交换两列，避免两列被切成同一个坡。
  const next=profile({...options.value,...patch})
  const other=pair.value[1]!
  if(tab.value===1&&preview.value&&other.name===next.name&&other.top===next.top){
    preview.value={...options.value}
  }
  update(patch,a)
}
function choose(kind:Kind){
  if(kind===options.value.kind)return
  select({kind,side:1})
}
function pick(a:number,side:Side){
  if(locked.value)return false
  if(side!==current.value.side)select({side},a)
  else seek(a)
  return true
}
function save(s?:Setting){
  preview.value=undefined
  saved.value=s
  try{
    if(s)localStorage.setItem(sKey,JSON.stringify(s))
    else localStorage.removeItem(sKey)
    storageOk.value=true
  }catch{storageOk.value=false}
}
function keep(){
  stop();save({...options.value});tab.value=1;panel.value=true;folded.value=false
}
function swap(){
  const other=reference.value
  preview.value={...options.value}
  update(other)
}
function compareMountains(){
  preview.value={...initial(),kind:'bai'}
  update(initial(),900)
}
function compareSides(){
  preview.value={...initial(),side:-1}
  update(initial(),2400)
}
function predict(i:number){
  quiz.value=i;answer.value=-1
  const t=task.value
  update(t.setting,t.alt);go(0)
}
const result=computed<Setting>(()=>({...task.value.setting,...([
  {side:-1},{kind:'bai'},{peak:3600},{latitude:55}
] as Partial<Setting>[])[quiz.value]}))
const evidence=computed(()=>[task.value.setting,result.value].map(s=>{
  const p=profile(s)
  if(quiz.value===2)return [p.top+' m 山顶',p.snow?'雪线约 '+p.snow+' m':'未达雪线']
  if(quiz.value===3)return ['北纬 '+s.latitude+'°','针叶林上界 '+p.bands.find(b=>b.cover==='conifer')!.high+' m']
  return [p.name+' '+task.value.alt+' m',locate(p,task.value.alt).name]
}))
function reveal(i:number){
  answer.value=i
  update(result.value,task.value.alt)
}
function switchMode(i:number){
  if(i===tab.value)return
  stop();tab.value=i
  if(i===2){
    beforeTask={s:options.value,alt:altitude.value,view:view.value}
    predict(quiz.value)
  }else if(beforeTask){
    update(beforeTask.s,beforeTask.alt)
    go(beforeTask.view);beforeTask=undefined
  }
}
function reset(){
  beforeTask=undefined;preview.value=undefined;tab.value=0;quiz.value=0;answer.value=-1
  direction.value=speed.value=1;folded.value=false
  showLine.value=showLabel.value=panel.value=true
  update(initial(),2400);go(0)
}
function onChart(ev:PointerEvent){
  const chart=ev.currentTarget as HTMLElement
  if(!ev.isPrimary||(ev.type==='pointerdown'?ev.button!==0:!chart.hasPointerCapture(ev.pointerId)))return
  const box=chart.getBoundingClientRect()
  if(ev.type==='pointerdown')chart.setPointerCapture(ev.pointerId)
  seek(Math.round((1-(ev.clientY-box.top)/box.height)*rulerMax.value/10)*10)
}
watch(read,()=>scene?.invalidate(),{flush:'sync'})
onMounted(()=>{
  try{
    const x=JSON.parse(localStorage.getItem(sKey)||'null')
    if(x&&kinds.includes(x.kind)&&[1,-1].includes(x.side)&&latitudes.includes(x.latitude)&&peaks.includes(x.peak))saved.value=x
  }catch{storageOk.value=false}
  try{scene=createExpedition(host.value!,read,tick,p=>{pin.value=p},pick)}
  catch(error){failed.value=true;console.error(error)}
})
onUnmounted(()=>scene?.dispose())
</script>

<template>
  <main class="mount-lab">
    <div ref="host" class="mz-world" aria-label="拖动旋转山体，滚轮缩放，点山坡测海拔"></div>
    <div v-if="failed" class="mz-box mz-error">三维山地加载失败，请检查浏览器 WebGL 2 支持。仍可用带谱对照。</div>
    <div v-if="pin?.visible&&showLabel" class="mz-pin" :style="{left:pin.x+'px',top:pin.y+'px'}">
      <span>{{displayAlt}} m · {{active.name}}</span><i/>
    </div>
    <header class="mz-brand"><img class="lesson-brand-logo" alt="智地有申" draggable="false" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png">
      <div><small>自然环境 · 地域分异</small><h1>山地垂直自然带</h1></div>
    </header>
    <nav class="mz-tools">
      <button aria-label="复位" title="复位" @click="reset"><Icon name="reset"/></button>
      <button aria-label="教材与说明" title="教材与说明" @click="stop();help?.showModal()"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel"/><span>{{panel?'收起':'展开'}}操作</span></button>
    </nav>
    <aside v-mobile-story class="mz-story mz-box">
      <div data-story-grip class="mz-over"><b>{{current.name}}</b><i/>{{example}}</div>
      <h2>{{active.name}}</h2>
      <div class="mz-data"><strong>{{displayAlt}} <small>m</small></strong><span>{{changeTemp==='0.0'?'山麓温度基准':'比山麓约低 '+changeTemp+' ℃'}}</span></div>
      <p>{{locked?task.question:note(options,active)}}</p>
      <div v-if="tab!==2" class="mz-actions">
        <button @click="keep"><Icon :size="15" name="save"/> {{saved?'更新参照':'保留作对照'}}</button>
        <button @click="go(view===1?0:1)">{{view===1?'返回全景':active.cover==='snow'?'近看冰雪':active.cover==='rock'?'近看岩坡':'近看植被'}} ↗</button>
      </div>
      <div v-else-if="!panel||folded" class="mz-actions"><button @click="panel=true;folded=false">返回探究</button></div>
    </aside>

    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" class="mz-guide" light variant="control"
      title="山地考察" :initial-top="92" :initial-right="22" :min-width="260" :min-height="228" :bottom-inset="guideInset">
      <template #title-prefix><Icon name="section" :size="22"/></template>
      <div class="mz-body">
        <div class="mz-row mz-tabs"><button v-for="(title,i) in ['带谱观察','同高对照','探究任务']" :key="title" :aria-pressed="tab===i" @click="switchMode(i)">{{title}}</button></div>
        <template v-if="tab!==2">
          <div class="mz-caption">考察地点 <small>{{options.kind==='bai'?'请点北坡取样':'点击山坡取样'}}</small></div>
          <div class="mz-row"><button v-for="(kind,i) in kinds" :key="kind" :aria-pressed="kind===options.kind" @click="choose(kind)">{{mountains[i]}}</button></div>
          <div v-if="options.kind!=='bai'" class="mz-row mz-aspect">
            <button :aria-pressed="options.side===1" @click="select({side:1})">{{options.kind==='lab'?'北坡 · 阴坡':'北坡 · 较湿'}}</button>
            <button :aria-pressed="options.side===-1" @click="select({side:-1})">{{options.kind==='lab'?'南坡 · 阳坡':'南坡 · 较干'}}</button>
          </div>
          <template v-if="options.kind==='lab'">
            <div class="mz-caption">北纬 <small>两坡水分均充足</small></div>
            <div class="mz-row"><button v-for="l in latitudes" :key="l" :aria-pressed="options.latitude===l" @click="select({latitude:l})">{{l}}° N</button></div>
            <div class="mz-caption">山顶海拔 <small>山麓 500 m</small></div>
            <div class="mz-row"><button v-for="h in peaks" :key="h" :aria-pressed="options.peak===h" @click="select({peak:h})">{{h}} m</button></div>
          </template>
          <template v-if="tab===0">
            <div class="mz-caption">垂直带谱<small>点选自然带定位</small></div>
            <div class="mz-ladder">
              <button v-for="band in [...current.bands].reverse()" :key="band.low" :aria-pressed="active===band" @click="seek(middle(band))">
                <i :style="{background:band.color}"/><span>{{band.name}}</span><small>{{options.kind==='bai'&&band.cover==='tundra'?'2100 m 以上':spanText(band)}}</small>
              </button>
            </div>
            <div class="mz-facts">
              <div>基带 <b>{{current.bands[0]?.name}}</b></div>
              <div>雪线 <b>{{current.snow?'约 '+current.snow+' m':'未达常年积雪带'}}</b></div>
            </div>
            <small>{{options.kind==='bai'?'模型展示北坡 300～2700 m 的带谱，带界有过渡。':'每升高 100 m，气温按降低约 0.6 ℃ 估算。实际带界有过渡。'}}</small>
          </template>
          <template v-else>
            <div class="mz-caption">同一海拔（m）<small>上下拖动横线</small></div>
            <div class="mz-row"><button @click="compareSides">天山两坡</button><button @click="compareMountains">天山与长白山</button></div>
            <div class="mz-chart" @pointerdown="onChart" @pointermove="onChart">
              <div v-for="i in rulerMax/1000" :key="i" class="mz-tick" :style="{bottom:i*100000/rulerMax+'%'}"><span>{{i*1000}}</span></div>
              <div v-for="(p,i) in pair" :key="i" class="mz-column">
                <div v-for="b in p.bands" :key="b.low" :title="b.name+' '+spanText(b)" :style="{bottom:b.low/rulerMax*100+'%',height:(b.high-b.low)/rulerMax*100+'%',background:b.color}"/>
              </div>
              <div class="mz-level" :style="{bottom:displayAlt/rulerMax*100+'%'}"><span>{{displayAlt}}</span></div>
            </div>
            <div class="mz-results">
              <div v-for="(p,i) in pair" :key="i"><small>{{i?'参照':'当前'}} · {{targetName(p)}}</small><b>{{measure(p)}}</b></div>
            </div>
            <p v-if="!saved&&!preview">右侧自动匹配另一坡或另一座山。也可保留当前条件后，改变一项再比较。</p>
            <p v-else-if="pair[0]?.name===pair[1]?.name&&pair[0]?.top===pair[1]?.top">两组条件相同。改变地点、坡向或理想山地的参数，观察带界怎样移动。</p>
            <div class="mz-row mz-aspect"><button @click="swap">交换观察</button><button v-if="preview" @click="preview=undefined">{{saved?'恢复参照':'自动匹配'}}</button><button v-else-if="saved" @click="save()"><Icon name="trash" :size="14"/>清除参照</button></div>
            <small v-if="!storageOk">浏览器未保存，参照仅在当前页有效。</small>
          </template>
        </template>
        <template v-else>
          <div class="mz-caption">先预测，再验证 <small>{{quiz+1}} / {{investigations.length}}</small></div>
          <div class="mz-row"><button v-for="(q,i) in investigations" :key="i" :aria-label="q.title" :aria-pressed="quiz===i" @click="predict(i)">0{{i+1}}</button></div>
          <h3>{{task.title}}</h3><p class="mz-ask">{{task.question}}</p>
          <div class="mz-answers"><button v-for="(a,i) in task.answers" :key="a" :aria-pressed="answer===i" :disabled="!locked" @click="reveal(i)">{{a}}</button></div>
          <div v-if="!locked" class="mz-feedback" role="status">
            <b>{{answer===task.correct?'预测正确':'观察结果为「'+task.answers[task.correct]+'」'}}</b>
            <div class="mz-results"><div v-for="([label,value],i) in evidence" :key="i"><small>{{label}}</small><b>{{value}}</b></div></div>
            <p>{{task.why}}</p>
            <div class="mz-row"><button @click="predict(quiz)">重试本题</button><button @click="predict((quiz+1)%investigations.length)">{{quiz===3?'再来一轮':'下一题'}}</button></div>
          </div>
        </template>
        <div class="mz-flags">
          <button :aria-pressed="showLine" @click="showLine=!showLine"><i/>等高线</button>
          <button :aria-pressed="showLabel" @click="showLabel=!showLabel"><i/>测点标注</button>
        </div>
      </div>
    </FloatingFeatureCard>
    <nav class="mz-views mz-box"><button v-for="(title,i) in ['群峰全景','沿坡近看','俯瞰山地']" :key="i" :aria-pressed="view===i" @click="go(i)"><Icon :name="['eye','walk','top'][i]!" :size="16"/>{{title}}</button></nav>
    <div class="mz-deck mz-box">
      <button class="mz-play" :disabled="locked" @click="play"><Icon :name="auto?'pause':'play'" :size="16"/>{{locked?'请先预测':auto?'暂停':direction===1?'自动攀登':'自动下山'}}</button>
      <div class="mz-time">
        <div><strong>海拔 {{displayAlt}} m</strong><small>山顶与山麓高差 {{current.top-current.foot}} m</small></div>
        <div class="mz-track">
          <i v-for="b in current.bands" :key="b.low" :style="{background:b.color,width:(b.high-b.low)/(current.top-current.foot)*100+'%'}"/>
          <input type="range" aria-label="考察海拔" :min="current.foot" :max="current.top" :value="displayAlt" :disabled="locked" step="1" @input="seek(($event.target as HTMLInputElement).valueAsNumber)">
        </div>
        <div><button :disabled="locked" @click="seek(current.foot)">山麓 {{current.foot}} m</button><button :disabled="locked" @click="seek(current.top)">山顶 {{current.top}} m</button></div>
      </div>
      <button class="mz-dir" aria-label="切换升降方向" :title="direction===1?'切换为下山':'切换为攀登'" @click="direction*=-1"><Icon name="arrow" :style="{transform:direction===1?'':'rotate(180deg)'}" :size="16"/></button>
      <button aria-label="切换演示速度" @click="speed=speed===2?.5:speed*2">{{speed}}×</button>
    </div>
    <dialog ref="help" class="mz-help mz-box">
      <button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button>
      <small>上海地理 · 选择性必修 1 · 第五单元主题 10</small>
      <h2>同样的高度，为什么有不同的景观？</h2>
      <p>海拔升高，气温一般降低，水分条件也会变化。山地自然景观随海拔有规律地更替，形成垂直自然带。</p>
      <p>点山坡取样，或拖动海拔条沿坡移动。金线标出同一海拔。温差按每升高 100 m 约降 0.6 ℃ 估算，实际降温幅度随时间和地点变化。</p>
      <h3>读带谱时看什么？</h3>
      <p>山麓的自然带称为基带，通常反映当地的水热条件。山体相对高度是山顶与山麓的高度差。雪线是常年积雪的下界，受积雪补给和消融共同影响。雪线以上可有裸岩，流动的冰川也能延伸到雪线以下。</p>
      <p>长白山北坡的带序与带界据教材第 119 页图 5-20，展示 300～2700 m 的剖面，天池水面约为 2189 m。天山选用北坡较湿、南坡较干的示意剖面，南坡局部也有云杉林。取样显示这个海拔在剖面上的典型自然带，分界点归入较高的一带。实际带界有过渡，局地植被还会受坡度等影响。</p>
      <p>理想山地的山麓固定在 500 m，假设水分充足，北半球南坡比北坡获得更多太阳辐射。带界高度为课堂实验设定。不同山体的显示比例经过调整，请用海拔数值进行比较。</p>
    </dialog>
  </main>
</template>
