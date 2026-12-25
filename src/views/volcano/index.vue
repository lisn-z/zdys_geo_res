<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import Icon from '@/components/common/landform-lab/Icon.vue'
import { useGuideLayout } from '@/components/common/landform-lab/guidePosition'
import '@/components/common/landform-lab/lesson-logo.css'
import ConeProfiles from './ConeProfiles.vue'
import { createScene, type Marker } from './scene'
import { preview, features, parameters, phases, presets, response, loadTrials, storeTrials, views,
  type View, type Feature, type Conditions } from './lesson'
import './volcano.css'

const plateNames={plate:'大洋板块', trench:'海沟', land:'大陆板块', slab:'俯冲板片', water:'释水', melt:'部分熔融', rise:'熔体上升'}
function label(m:Marker){
  if(m.id in plateNames)return plateNames[m.id as keyof typeof plateNames]
  if(m.id==='rain')return '降雨补给'
  if(m.id==='runoff')return '坡面汇流'
  if(m.id==='lake')return lake.value<.11?'火山顶部':lake.value<.42?'塌陷区':lake.value<.66?'破火山口':lake.value<.94?'湖面扩大':'破火山口湖'
  if(m.id==='lava'&&p.value>.955)return '冷凝的熔岩'
  return features[m.id as Feature][0]
}
function visit(m:Marker){
  if(m.id==='rain'||m.id==='runoff'){playLake(.49);return}
  if(m.id==='lake'){playLake();return}
  if(m.id in plateNames)jump(phases[['water','melt'].includes(m.id)?1:m.id==='rise'?2:0]!.sample)
  else selectFeature(m.id as Feature)
}
const host=ref<HTMLDivElement>()
let scene:ReturnType<typeof createScene>|undefined
const error=ref(false)
const page=ref(0)
const panel=ref(true), folded=ref(false), help=ref<HTMLDialogElement>()
const markers=shallowRef<Marker[]>([])
const {guideCard,guideInset}=useGuideLayout(panel,94,148,122)
const view=ref<View>('overview'), focus=ref<Feature>()
const playing=ref(false), speed=ref(1), p=ref(preview), initial=ref(true)
const movingLake=ref(false), lake=ref(1)
const showLabels=ref(true), spin=ref(false), guide=ref(true), ejecta=ref(true)
const controls=ref<Conditions>({...presets[1]!.values})
const effect=computed(()=>response(controls.value))
const trials=ref<Conditions[]>([])
const compare=ref(false), trialIndex=ref(0), saved=ref(true)
const activeTrial=computed(()=>trials.value[trialIndex.value])
const storyCard=ref<HTMLElement>()
const comparePosition=computed(()=>{
  const story=compare.value&&storyCard.value?.getBoundingClientRect()
  if(!story)return {initialLeft:24,initialTop:135}
  return story.width>innerWidth*.6
    ?{initialLeft:12,initialTop:story.bottom+8}
    :{initialLeft:story.right+12,initialTop:story.top}
})
const stage=computed(()=>phases.reduce((idx,phase,i)=>p.value>=phase.start ? i : idx,0))
const phase=computed(()=>phases[stage.value]!)
const selected=computed(()=>focus.value?features[focus.value]:undefined)
const flowText=computed(()=>effect.value.power<.28
  ? effect.value.viscosity>.6
    ? '岩浆黏度较高，但挥发分较少，爆炸倾向较弱。观察黏稠的熔岩堆积在喷口附近。'
    : '熔岩沿低处铺展，火山灰柱较弱。观察熔岩流的前缘，比较不同条件下的流动距离。'
  :effect.value.power>.68?'气体迅速膨胀，使岩浆破碎。细灰随风向下风侧扩散，粗大的火山弹多落在火口附近。':phase.value.text)
const lakeMode=computed(()=>view.value==='lake')
// 地形变化与长期水量收支分段演示，点击章节停在能看到该过程的位置。
const lakeStages=[
  {start:0,sample:0,name:'失稳',title:'大量岩浆排出后',text:'观察另一座火山。大量岩浆排出后，地下岩浆储集区上方的岩体失去部分支撑。'},
  {start:.11,sample:.28,name:'塌陷',title:'上覆岩体向下塌陷',text:'失去支撑的岩体沿裂隙下沉。对比中心和四周的高度，看看山顶怎样变成洼地。'},
  {start:.42,sample:.46,name:'洼地',title:'破火山口形成了',text:'四周高、中心低的洼地可以汇水。现在洼地里还没有湖，水会从哪里来？'},
  {start:.49,sample:.6,name:'降雨汇流',title:'雨水沿内坡汇向低处',text:'一部分雨水直接落到洼地底部，另一部分沿内坡汇成细流。观察这些水流在哪里汇合。'},
  {start:.64,sample:.8,name:'积水',title:'水位升高，湖面扩大',text:'经过多次降雨，当直接降水和坡面来水的总量超过蒸发、渗漏等损失时，洼地里的水逐渐增多。'},
  {start:.99,sample:1,name:'成湖',title:'破火山口湖形成了',text:'雨停后，低处仍有积水。这里演示的是长期降雨补给。其他火山口湖还可能得到冰雪融水或地下水补给。'},
]
const lakeStage=computed(()=>lakeStages.reduce((current,s)=>lake.value>=s.start?s:current,lakeStages[0]!))
const pendingProgress=ref<number>()
const timeline=computed(()=>lakeMode.value?lake.value:(pendingProgress.value??p.value))
// 以已经到达的刻度为准，避免 24.9% 和 25% 的不同剖面显示同一读数。
const reachedStep=(value:number)=>Math.floor(value*1000+1e-8)
const timelineStep=computed(()=>reachedStep(timeline.value))
const metrics=[
  {id:'viscosity',name:'黏度'}, {id:'power',name:'爆炸倾向'}, {id:'reach',name:'流动距离'},
] as const
const running=computed(()=>playing.value||movingLake.value)
const progress=computed(()=>timelineStep.value/10)
function pause(){
  // 连续播放保留喷发细节，暂停时将模型对齐到可手动复现的千分刻度。
  if(playing.value)p.value=reachedStep(p.value)/1000
  if(movingLake.value)lake.value=reachedStep(lake.value)/1000
  playing.value=false;movingLake.value=false
}
function go(to:View,manual=true){
  spin.value=false
  if(manual){
    if(p.value<.25 && to!=='section' && to!=='lake'){pause();initial.value=false;p.value=preview}
    focus.value=undefined
    if(playing.value) guide.value=false
  }
  if(to==='lake'||view.value==='lake'){pause();lake.value=1;cancelPreview()}
  if(to==='lake')compare.value=false
  view.value=to
  scene?.go(to)
}
function selectFeature(id:Feature){
  pause()
  initial.value=false
  const [,to,progress]=features[id]
  if(id!=='lake')p.value=progress
  if(id==='ash')ejecta.value=true
  go(to,false)
  focus.value=id
  if(id==='lake')playLake()
}
function playLake(start=0){
  pause()
  lake.value=start
  movingLake.value=true
}
function jump(value:number){
  pause()
  initial.value=false
  focus.value=undefined
  p.value=value
  if(value<.25||guide.value||lakeMode.value)go(phase.value.view,false)
}
let scrubbing=false
function startSeek(){scrubbing=true;pause()}
let previewTimer:number|undefined
function cancelPreview(){
  window.clearTimeout(previewTimer)
  pendingProgress.value=undefined
}
function syncView(){
  if(lakeMode.value)return
  const target=p.value<.25?'section':guide.value?phase.value.view:view.value
  if(view.value!==target)go(target,false)
}
function finishSeek(){
  if(!scrubbing)return
  scrubbing=false
  if(lakeMode.value)return
  if(pendingProgress.value!==undefined)p.value=pendingProgress.value
  cancelPreview()
  syncView()
}
function seek(value:number){
  pause()
  if(lakeMode.value){lake.value=value;return}
  initial.value=false
  focus.value=undefined
  cancelPreview()
  // 俯冲带与单座火山属于不同尺度。快速掠过边界时保留已绘制的场景，
  // 指针停留或松开时再换景，避免在两套模型和镜头之间反复切换。
  if(scrubbing&&((value<.25)!==(p.value<.25)||(value<.4&&guide.value&&view.value!=='section'))){
    pendingProgress.value=value
    previewTimer=window.setTimeout(()=>{
      pendingProgress.value=undefined
      p.value=value
      syncView()
    },125)
    return
  }
  p.value=value
  if(!scrubbing)syncView()
}
function play(){
  if(running.value){pause();return}
  if(lakeMode.value){if(lake.value>=1)lake.value=0;movingLake.value=true;return}
  if(initial.value||p.value>=1)p.value=0
  focus.value=undefined
  initial.value=false
  if(guide.value||p.value<.25)go(phase.value.view,false)
  playing.value=true
}
function tick(dt:number){
  if(movingLake.value){
    lake.value=Math.min(1,lake.value+dt*speed.value/16)
    if(lake.value>=1)pause()
  }else if(playing.value){
    const before=phase.value.view
    p.value=Math.min(1,p.value+dt*speed.value/65)
    if(guide.value&&phase.value.view!==before)go(phase.value.view,false)
    if(p.value>=1)pause()
  }
}
function experiment(){
  pause()
  initial.value=false
  focus.value=undefined
  ejecta.value=true
  if(view.value!=='overview')go('overview',false)
  if(p.value<.78||p.value>.901)p.value=preview
}
function changeTab(index:number){
  page.value=index
  if(index===2)experiment()
  else compare.value=false
}
function reset(){
  pause()
  guide.value=ejecta.value=showLabels.value=panel.value=initial.value=true
  folded.value=compare.value=false
  controls.value={...presets[1]!.values}
  p.value=preview
  speed.value=1
  page.value=0
  go('overview')
}
function saveTrial(){
  trials.value=[{...controls.value},...trials.value].slice(0,4)
  saved.value=storeTrials(trials.value)
  trialIndex.value=0
  compare.value=true
}
function removeTrial(){
  trials.value.splice(trialIndex.value,1)
  trialIndex.value=0
  saved.value=storeTrials(trials.value)
  if(!trials.value.length)compare.value=false
}
function state(){
  return {p:p.value,...effect.value,lake:lake.value,spin:spin.value,playing:running.value,
    labels:showLabels.value,ejecta:ejecta.value}
}
watch(state,()=>scene?.invalidate(),{flush:'post'})
onMounted(()=>{
  trials.value=loadTrials()
  try {
    scene=createScene(host.value!,state,tick,m=>{markers.value=m},()=>{spin.value=false;focus.value=undefined})
  }catch(e){console.error(e); error.value=true}
})
onUnmounted(()=>{cancelPreview();scene?.dispose()})
</script>

<template>
  <main class="volcano-lab">
    <div ref="host" class="vl-world" aria-label="可拖动旋转、滚轮缩放的火山三维场景"></div>
    <div v-if="error" class="vl-error">三维场景加载失败，请检查浏览器是否启用 WebGL 2。</div>
    <div v-else class="vl-pins">
      <button v-for="m in markers" :key="m.id" class="vl-pin"
        :style="{left:m.x+m.dx+'px',top:m.y+m.dy+'px'}" @click="visit(m)">
        <i :style="{width:Math.hypot(m.dx,m.dy)+'px', transform:'rotate('+ Math.atan2(-m.dy,-m.dx)+'rad)'}"></i>
        <span>{{label(m)}}</span>
      </button>
    </div>
    <header class="vl-mast">
      <img class="lesson-brand-logo" draggable="false" alt="智地有申" src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" />
      <div><small>岩石圈与地表形态</small><h1>火山地貌的形成与演变</h1></div>
    </header>
    <div class="vl-tools">
      <button title="复位" aria-label="复位" @click="reset"><Icon name="reset"/></button>
      <button title="学习提示" aria-label="学习提示" @click="pause();help?.showModal()"><Icon name="info"/></button>
      <button :aria-label="panel?'收起操作':'展开操作'" @click="panel=!panel"><Icon name="panel" :size="18"/><span>{{ panel?'收起':'展开' }}操作</span></button>
    </div>

    <aside ref="storyCard" v-mobile-story class="vl-story">
      <div data-story-grip class="vl-eyebrow">
        <strong>{{ lakeMode?'拓展':selected?'观察':'0'+(stage+1) }}</strong><i></i>
        {{ lakeMode?'另一座火山':selected?selected[0]:phase.name }}
      </div>
      <h2>{{ lakeMode?lakeStage.title:selected?selected[0]+'的形成':phase.title }}</h2>
      <p>{{ lakeMode?lakeStage.text:selected?selected[3]:stage===6?flowText:phase.text }}</p>
      <div class="vl-actions" v-if="lakeMode">
        <button @click="playLake(.49)"><Icon name="reset" :size="14"/>看降雨积水</button>
        <button @click="playLake()">完整演示</button>
        <button @click="go('overview')">回到主火山</button>
      </div>
      <div v-else class="vl-actions">
        <button v-if="focus" @click="focus=undefined;go(phase.view)">回到演变</button>
        <button v-else-if="stage===7" @click="selectFeature('lake')">看破火山口湖 ↗</button>
        <button v-else @click="jump(phases[stage+1]!.sample)">下一步 · {{ phases[stage+1]!.name }} ↗</button>
        <button @click="go(view==='section'?'overview':'section')"><Icon name="section" :size="15"/>{{ view==='section'?'外部形态':'观察剖面' }}</button>
      </div>
    </aside>

    <FloatingFeatureCard mobile-slide ref="guideCard" v-show="panel" v-model:collapsed="folded" title="火山导览" light variant="control"
      class="vl-guide" :initial-top="94" :initial-right="22" :bottom-inset="guideInset" :min-width="280" :min-height="235">
      <template #title-prefix>
        <svg width="25" height="25" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M2 22 Q8 17 10 10 H16 Q18 17 24 22 Z M13 6 V2 M8 7 5 4 M18 7 21 4 M8 15 11 16 13 13 16 16 18 15"/>
        </svg>
      </template>
      <div class="vl-tabs">
        <button v-for="(name,i) in ['形成过程','形态观察','条件实验']" :key="name" :aria-pressed="i===page" @click="changeTab(i)">{{name}}</button>
      </div>
      <div v-if="page===0" class="vl-steps">
        <button v-for="(step,i) in phases" :key="step.name" :aria-pressed="!lakeMode&&stage===i" @click="jump(step.sample)">
          <span>0{{i+1}}</span>{{step.name}}<small>{{step.hint}}</small>
        </button>
        <button class="vl-extra" :aria-pressed="lakeMode" @click="selectFeature('lake')">拓展 · 破火山口湖 <small>塌陷与积水 ↗</small></button>
      </div>
      <div v-else-if="page===1" class="vl-forms">
        <div class="vl-caption">辨认火山结构 <small>点击定位</small></div>
        <div class="vl-grid">
          <button v-for="(item,key) in features" :key="key" :aria-pressed="focus===key" @click="selectFeature(key)">{{ item[0] }}</button>
        </div>
        <ConeProfiles/>
      </div>
      <div v-else class="vl-experiment">
        <div class="vl-caption">岩浆条件 <small>拓展实验</small></div>
        <div class="vl-grid">
          <button v-for="item in presets" :key="item.name" :aria-pressed="parameters.every(k=>item.values[k.id]===controls[k.id])"
            @click="controls={...item.values};experiment()">{{item.name}}</button>
        </div>
        <label v-for="param in parameters" :key="param.id" class="vl-param">
          {{param.name}} <strong>{{controls[param.id]}}{{param.unit}}</strong>
          <input type="range" :min="param.min" :max="param.max" :step="param.step" v-model.number="controls[param.id]" @input="experiment" />
        </label>
        <div class="vl-result">
          <b>{{effect.style}}</b>
          <p>其他条件相同时，二氧化硅越多、温度越低，岩浆通常越黏稠。气体越难逸出，越可能发生爆炸性喷发。</p>
        </div>
        <div class="vl-actions">
          <button @click="saveTrial"><Icon name="save" :size="16"/>保留条件作对照</button>
          <button v-if="trials.length" @click="compare=true">查看 {{trials.length}} 组</button>
        </div>
      </div>
      <div class="vl-switches">
        <label><input type="checkbox" v-model="showLabels"/>形态标注</label>
        <label><input type="checkbox" v-model="ejecta"/>灰柱与火山弹</label>
        <label><input type="checkbox" v-model="guide"/>随阶段切换</label>
        <label><input type="checkbox" v-model="spin" :disabled="view==='section'"/>环绕观察</label>
      </div>
      <small class="vl-note">俯冲带成层火山示例。时间、比例与喷发轮次经简化。</small>
    </FloatingFeatureCard>

    <FloatingFeatureCard mobile-slide v-if="compare&&activeTrial" v-show="panel" title="喷发条件对照" class="vl-compare" light closable
      variant="data" v-bind="comparePosition" :bottom-inset="guideInset" :min-width="285" @close="compare=false">
      <select v-model.number="trialIndex" aria-label="选择对照记录">
        <option v-for="(c,i) in trials" :key="i" :value="i">对照 {{i+1}} · {{c.silica}}% · {{c.gas}}% · {{c.temp}}℃</option>
      </select>
      <div class="vl-key"><b>当前 · {{effect.style}}</b><b>对照 · {{response(activeTrial).style}}</b></div>
      <div class="vl-meter" v-for="metric in metrics" :key="metric.id">
        {{metric.name}}
        <div><i :style="{width:effect[metric.id]*100+'%'}"></i><i :style="{width:response(activeTrial)[metric.id]*100+'%'}"></i></div>
      </div>
      <p>依次为二氧化硅含量、初始挥发分、温度。条形长短只表示相对趋势。{{saved?'本机保留最近 4 组。':'本次记录暂存于当前页面。'}}</p>
      <div class="vl-actions">
        <button @click="controls={...activeTrial};experiment()">应用对照条件</button>
        <button @click="removeTrial"><Icon name="trash" :size="15"/>删除记录</button>
      </div>
    </FloatingFeatureCard>

    <nav class="vl-views" aria-label="观察视角">
      <button v-for="[id,name,icon] in views" :key="id" :aria-pressed="view===id" @click="go(id)">
        <Icon :name="icon" :size="16"/>{{name}}
      </button>
    </nav>
    <div class="vl-deck">
      <button class="vl-play" @click="play">
        <Icon :name="running?'pause':'play'" :size="18"/>{{running?'暂停':timeline>=1?'重新演示':initial&&!lakeMode?'从头演示':'继续'}}
      </button>
      <div class="vl-time">
        <div><b>{{ lakeMode?'塌陷与积水':phase.name }}　{{progress}}%</b><span>{{ lakeMode?'地质时间压缩 · '+lakeStage.name:p<.25?'俯冲带 · 区域剖面':effect.style+' · '+controls.temp+'℃' }}</span></div>
        <input aria-label="演变进度" type="range" min="0" max="1000" :value="timelineStep"
          :style="{'--vl-progress':timeline*100+'%'}" @pointerdown="startSeek" @input="seek(Number(($event.target as HTMLInputElement).value)/1000)"
          @change="finishSeek" @lostpointercapture="finishSeek" @pointerup="finishSeek" @pointercancel="finishSeek" @blur="finishSeek" />
        <div class="vl-chapters">
          <button v-for="(s,i) in lakeMode?lakeStages:phases" :key="s.name"
            :aria-pressed="lakeMode?(lake>=s.start&&lake<(lakeStages[i+1]?.start??2)):stage===i"
            @click="lakeMode?seek(lakeStages[i]!.sample):jump(s.start)">0{{i+1}} {{s.name}}</button>
        </div>
      </div>
      <button class="vl-speed" title="切换倍速" @click="speed=speed===1?2:speed===2?.5:1">{{speed}}×</button>
    </div>
    <dialog ref="help" class="vl-help">
      <button aria-label="关闭提示" @click="help?.close()"><Icon name="close"/></button>
      <h2>从板块俯冲到火山锥</h2>
      <p>这里以俯冲带为例。板片释放的水促使上方的地幔岩石部分熔融。洋中脊和热点等处也能形成火山，成因有所不同。</p>
      <h3>同一股岩浆，冷凝在哪里？</h3>
      <p>从头演示，观察岩浆上升时的气泡。沿旁侧裂隙侵入、留在地下的岩浆会形成侵入岩。到达地表的熔岩冷凝后形成喷出岩。</p>
      <h3>怎样从两个角度辨认火山？</h3>
      <p>侧看锥体，观察山坡向峰顶收拢。俯视火口，找到山顶环形凹坑。拖动场景可旋转，滚轮可缩放。再看剖面，辨认多次堆积留下的层次。</p>
      <h3>拓展实验</h3>
      <p>保留一组条件，只改变一项，比较灰柱和熔岩流。这里固定山形，简化了气体逸出和岩浆补给过程，结果仅表示趋势。</p>
      <small>上海《选择性必修 1 · 自然地理基础》图 2-1、图 3-29<br/>参考资料　<a href="https://pubs.usgs.gov/gip/volc/text.html" target="_blank" rel="noopener">USGS 火山形态</a>　<a href="https://www.nps.gov/articles/000/crater-lakes.htm" target="_blank" rel="noopener">NPS 火山口湖</a></small>
    </dialog>
  </main>
</template>
