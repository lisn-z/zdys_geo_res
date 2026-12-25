<script setup lang="ts">
import { vMobileStory } from '@/components/common/landform-lab/mobileStory'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import FloatingFeatureCard from '@/components/common/FloatingFeatureCard.vue'
import Icon from '@/components/common/landform-lab/Icon.vue'
import '@/components/common/landform-lab/lab.css'
import './loess.css'
import { clamp, defaults, type Model, type Topic, type View } from './contract'
import { features, landforms, uses, isUse, views, stages, story, intro, sources, describe, rainLevels, coverLevels, damStart, damStory } from './lesson'
import { differences, effective, useRecords } from './records'
import { compareProfile } from './terrain'
import { createLoess } from './scene'
import { useMobilePanels } from '@/components/common/landform-lab/mobile-panels'
import '@/components/common/landform-lab/mobile-panels.css'

const mobilePanels = useMobilePanels()

const logo='https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png'
const host=ref<HTMLElement>(), help=ref<HTMLDialogElement>()
const ready=ref(false), failed=ref(false)
const initial:Model={ ...defaults,p:1,labels:true,effects:true,human:true }
const model=reactive({ ...initial })
const playing=ref(false),speed=ref(1),tour=ref(false)
const introduction=ref(true)
const topic=ref<Topic>(),view=ref<View|'manual'>('wide')
const index=computed(()=>stages.reduce((at,s,i)=>model.p>=s.at?i:at,0))
const stage=computed(()=>stages[index.value]!)
const damStep=computed(()=>topic.value==='dam'?damStory(model.p,model.dam):undefined)
const sectionFits=()=>window.innerWidth>=980&&window.innerHeight>=760
const sectionVisible=ref(sectionFits())
const damSection=computed(()=>{
  if(!damStep.value||!sectionVisible.value)return
  // 全剖面 x=-62…-8，共 81 个点。截取坝前后 x≈-49…-9，固定纵轴以看到沟底抬高。
  const snapshot={...model}
  const bed=compareProfile({...snapshot,dam:false}).slice(19,80)
  const embankment=compareProfile(snapshot,false,true).slice(19,80)
  const surface=compareProfile(snapshot).slice(19,80)
  const low=Math.min(...bed)-.9
  const high=Math.max(13.5,...bed)+.4
  const points=(row:number[])=>row.map((h,i)=>
    (i*300/(row.length-1)).toFixed(1)+','+(61-58*(h-low)/(high-low)).toFixed(1))
  const a=points(bed),b=points(embankment),c=points(surface)
  return {
    bed:a.join(' '),top:c.join(' '),
    dam:b.concat(a.reverse()).join(' '),silt:c.concat(b.reverse()).join(' '),
  }
})
const message=computed(()=>damStep.value??(topic.value?features[topic.value]:introduction.value?intro:story(stage.value,model)))
const playLabel=computed(()=>playing.value?'暂停':model.p>=1?'重新演示':model.p===0?'开始演示':'继续')
const percent=computed(()=>Math.floor(model.p*100+.00001))
const two=(v:number)=>String(v+1).padStart(2,'0')
const narrow=ref(window.innerWidth<900),panel=ref(true),folded=ref(false),tab=ref(0)
const layers=[
  {key:'labels',name:'地貌标注'},{key:'effects',name:'过程动态'},{key:'human',name:'人类活动'},
] as const
const fields=[
  {key:'rain',title:'降雨强度',items:rainLevels},
  {key:'cover',title:'植被覆盖',items:coverLevels},
  {key:'resistance',title:'黄土抗蚀性',items:['弱','中','强']},
] as const
const measures=[
  {key:'terrace',title:'坡面治理',items:['保留原坡','修筑梯田']},
  {key:'dam',title:'沟道治理',items:['不设坝','修淤地坝']},
] as const
const notice=ref('')
let noticeTimer=0
function tell(msg:string){
  notice.value=msg
  clearTimeout(noticeTimer)
  noticeTimer=window.setTimeout(()=>notice.value='',3000)
}

const {list,reference,selected,save,remove}=useRecords(tell)
const comparing=ref(false),minimized=ref(false),slope=ref(false)
const showGuide=computed(()=>panel.value&&!folded.value)
const showCompare=computed(()=>comparing.value&&reference.value&&!(narrow.value&&showGuide.value))
const showStory=computed(()=>!showCompare.value||minimized.value)
const current=computed(()=>effective(model))
const profile=computed(()=>{
  if(!reference.value)return
  const saved=reference.value.conditions
  // 坡面取梯田中段，避免长坡的整体高差掩盖田坎。两条剖面始终共用同一纵轴。
  const section=(m:Model)=>{
    const row=compareProfile(m,slope.value)
    return slope.value?row.slice(21,56):row
  }
  const a=section({...model})
  const b=section({...model,...saved,human:true})
  const bottom=Math.min(...a,...b)-.6
  const span=Math.max(4,Math.max(...a,...b)-bottom+.6)
  const y=(h:number)=>123-110*(h-bottom)/span
  const x=(i:number)=>12+276*i/(a.length-1)
  function curve(row:number[]){
    return row.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)).join('')
  }
  const delta=(i:number)=>Math.abs(a[i]!-b[i]!)
  const at=a.reduce((best,_,i)=>delta(i)>delta(best)?i:best,0)
  const changed=differences(current.value,saved)
  const equal=delta(at)<.01
  const note=!changed.length?'条件相同。改变一项条件，观察两条线怎样分开。'
    : model.p<.22?'黄土还在堆积。推动进度条，观察降雨侵蚀后的差别。'
    : model.p<=.84&&changed.every(k=>k==='terrace'||k==='dam')?'治理在进度 84% 后展开。向后拖动进度条，比较工程前后的地形。'
    : equal&&changed.includes(slope.value?'dam':'terrace')?'此处剖面接近重合。试着切换到另一条剖面。'
    : equal?'在这个进度下，两组条件的剖面接近重合。'
    : '竖线标出两条剖面高差最大的位置。'
  return {line:curve(a),saved:curve(b),note,equal,x:x(at),ya:y(a[at]!),yb:y(b[at]!),
    currentHeight:a[at]!.toFixed(1),savedHeight:b[at]!.toFixed(1)}
})
function compare(keep=false){
  if(keep)save(current.value)
  comparing.value=true;minimized.value=false
  if(narrow.value)panel.value=false
}
function removeRecord(){remove();if(!list.value.length)comparing.value=false}

let scene:ReturnType<typeof createLoess>|undefined
let raf=0,last=0,until=1
function fly(to:View){view.value=to;scene?.fly(to)}
function leaveDetail(){topic.value=undefined;comparing.value=false}
function observe(to:View){
  if(damStep.value)pause()
  topic.value=undefined;tour.value=false
  introduction.value=model.p===1
  fly(to)
}
function pause(){playing.value=false;cancelAnimationFrame(raf)}
function frame(now:number){
  if(!playing.value)return
  if(now-last>=43){
    const before=index.value
    // 淤地坝单独演示时，治理段按 1× 约 18 秒播放。总览仍按原时间轴推进。
    const rate=damStep.value?(1-damStart)/18000:1/54000
    model.p=Math.min(until,model.p+Math.min(now-last,125)*speed.value*rate)
    last=now
    if(tour.value&&until===1&&before!==index.value)fly(stage.value.view)
  }
  if(model.p>=until){pause();until=1}
  else raf=requestAnimationFrame(frame)
}
function start(delay=0){playing.value=true;last=performance.now()+delay;raf=requestAnimationFrame(frame)}
function play(){
  if(playing.value){pause();return}
  if(damStep.value){
    if(model.p>=1)showDam(model.dam)
    else start()
    return
  }
  topic.value=undefined;introduction.value=false
  if(model.p>=1){model.p=0;until=1;fly(tour.value?'dust':'wide')}
  else if(tour.value&&until===1)fly(stage.value.view)
  start()
}
function seek(e:Event){
  pause();until=1;introduction.value=false
  model.p=clamp(Number((e.target as HTMLInputElement).value)/100)
  if(model.p<damStart||topic.value!=='dam')topic.value=undefined
}
function finishSeek(){
  if(!damStep.value&&tour.value&&view.value!==stage.value.view)fly(stage.value.view)
}
// 单段演示先飞到观察位置，镜头到位后再从该段开头播放，到下一段前暂停。
function replay(i:number){
  pause();leaveDetail();introduction.value=false
  const s=stages[i]!
  model.p=s.at
  until=stages[i+1]?stages[i+1]!.at-.001:1
  if(s.view==='wide')model.human=true
  model.effects=true
  fly(s.view)
  start(920)
}
function showDam(hasDam:boolean,focus=false){
  pause();until=1;introduction.value=false
  if(focus)leaveDetail()
  topic.value='dam';slope.value=false
  Object.assign(model,{p:damStart,human:true,dam:hasDam,effects:true})
  // 第一次观察才飞近。对照重播时保留学生旋转、缩放后的视角。
  if(focus)fly('dam')
  start(focus?920:0)
}
function inspect(id:Topic){
  if(id==='dam'){showDam(true,true);return}
  pause();leaveDetail();until=1;introduction.value=false
  if(isUse(id)){
    model.p=1;model.human=true
    if(id==='terrace')model.terrace=true
  }else if(model.p<.77)model.p=.81
  topic.value=id
  fly(id)
}
function edit(key:'rain'|'cover'|'resistance',v:number){
  if(model[key]===v)return
  pause();model[key]=v;introduction.value=false
}
function setMeasure(key:'terrace'|'dam',active:boolean){
  if(damStep.value&&key==='dam'){showDam(active);return}
  pause();until=1;model.p=1;model.human=true;introduction.value=false
  model[key]=active;slope.value=key==='terrace'
  if(topic.value===key&&!active)topic.value=undefined
}
function toggleLayer(k:typeof layers[number]['key']){
  if(k==='human'&&damStep.value)pause()
  model[k]=!model[k]
  if(k==='human'&&!model.human&&topic.value&&isUse(topic.value))topic.value=undefined
}
function reset(){
  pause();until=1;speed.value=1;tour.value=false
  panel.value=true;folded.value=false;tab.value=0
  topic.value=undefined;comparing.value=false;slope.value=false;introduction.value=true
  Object.assign(model,initial)
  fly('wide')
}
function resize(){narrow.value=window.innerWidth<900;sectionVisible.value=sectionFits()}
function visibility(){if(document.hidden)pause()}
function info(){pause();help.value?.showModal()}
// 飞近时会读取当前地形的高程，先把进度和条件的最新快照交给场景。
watch(()=>({...model}),m=>scene?.update(m),{flush:'sync'})
onMounted(()=>{
  try{
    scene=createLoess(host.value!,inspect,()=>{view.value='manual';tour.value=false})
    scene.update({...model});ready.value=true
  }catch(error){console.error(error);failed.value=true}
  window.addEventListener('resize',resize)
  document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(()=>{
  pause();clearTimeout(noticeTimer)
  window.removeEventListener('resize',resize)
  document.removeEventListener('visibilitychange',visibility)
  scene?.dispose()
})
</script>

<template>
  <main data-landform-panels class="lab-page loess-landform">
    <div ref="host" class="lab-scene"/>
    <div class="lab-shade"/>
    <header class="lab-header">
      <div class="l-brand">
        <img :src="logo" alt="智地有申" draggable="false"/>
        <div><p>黄土高原</p><h1>黄土地貌的形成与演变</h1><span>风力堆积 · 流水切割 · 水土保持</span></div>
      </div>
      <div class="l-actions">
        <button class="l-icon l-glass" aria-label="复位" @click="reset"><Icon name="reset"/></button>
        <button class="l-icon l-glass" aria-label="教材说明" @click="info"><Icon name="info"/></button>
        <button class="l-panel-button l-glass" :aria-expanded="panel" :aria-label="panel?'收起操作':'展开操作'"
          @click="panel=!panel;folded=false"><Icon name="panel"/><span>{{panel?'收起操作':'展开操作'}}</span></button>
      </div>
    </header>

    <section v-if="showStory" v-mobile-story class="lab-story">
      <div v-if="damStep" class="l-eyebrow"><b>{{model.dam?'有坝':'无坝'}}</b><i/>淤地坝 · {{damStep.phase}}</div>
      <div v-else class="l-eyebrow"><b>{{topic?'观察':introduction?'总览':two(index)}}</b><i/>{{topic?features[topic].name:introduction?'塬 · 梁 · 峁':'高原演变 · '+stage.name}}</div>
      <h2>{{message.title}}</h2>
      <p>{{message.text}}</p>
      <div v-if="damSection" class="loess-dam-section">
        <div><strong>沟道纵剖面</strong><span>上游 <i>→</i> 下游</span></div>
        <svg viewBox="0 0 300 64" preserveAspectRatio="none" role="img" aria-label="沿沟纵剖面，虚线表示未建坝时的原沟底">
          <polygon :points="'0,64 '+damSection.bed+' 300,64'" fill="#decbb1"/>
          <polygon :points="damSection.dam" fill="#9a563c"/>
          <polygon :points="damSection.silt" fill="#eeb04c"/>
          <polyline v-if="model.dam&&model.p>.868" :points="damSection.top" fill="none" stroke="#884e26" stroke-width="1.2"/>
          <polyline :points="damSection.bed" fill="none" stroke="#eff7fd" stroke-opacity=".75" stroke-width="2.6"/>
          <polyline :points="damSection.bed" fill="none" stroke="#305673" stroke-width="1.6" stroke-dasharray="5 3"/>
        </svg>
        <div class="loess-section-key"><span>原沟底</span><span>淤积层</span><span>坝体</span></div>
      </div>
      <template v-if="topic">
        <button v-if="damStep" class="l-detail-button loess-dam-toggle" @click="showDam(!model.dam)">{{model.dam?'看无坝':'看有坝'}} ↗</button>
        <button v-else-if="topic==='terrace'||topic==='woods'" class="l-detail-button"
          @click="tab=2;panel=true;folded=false;slope=true"><Icon name="section" :size="15"/>对照条件</button>
        <button v-else-if="topic==='pillar'||topic==='cliff'" class="l-detail-button" @click="replay(4)">看土崖崩塌 ↗</button>
        <button v-else-if="topic!=='caves'" class="l-detail-button" @click="replay(3)">看沟头后退 ↗</button>
        <button class="l-detail-button" @click="observe('wide')">返回全景 ↗</button>
      </template>
      <template v-else-if="model.p>=1">
        <button class="l-detail-button" @click="replay(3)">看沟头后退 ↗</button>
        <button class="l-detail-button" @click="replay(4)">看土崖崩塌 ↗</button>
      </template>
      <button v-else class="l-detail-button" @click="replay(index)"><Icon name="reset" :size="14"/>重演这一步</button>
    </section>

    <div v-if="!ready" class="lab-loading" role="status">{{failed?'场景加载失败，请检查浏览器的 WebGL 支持。':'正在铺设黄土层…'}}</div>

    <FloatingFeatureCard mobile-slide v-if="panel" v-model:collapsed="folded" class="lab-control l-guide-card" title="黄土高原导览"
      variant="control" light :initial-top="narrow?78:92" :initial-bottom="mobilePanels?148:undefined" :initial-right="mobilePanels?10:narrow?16:24" :bottom-inset="mobilePanels?148:narrow?180:132" :min-width="278" :min-height="240">
      <template #title-prefix>
        <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">
          <path d="M2 14l4-9h8l4 9M9 14l3-5M15 9h4l3 5M2 17h8l3 3h9M2 20h6M16 17h6"/>
        </svg>
      </template>
      <div class="l-control-body">
        <nav class="l-guide-tabs" aria-label="导览内容">
          <button v-for="(name,i) in ['形态观察','形成过程','条件对照']" :key="name" :aria-pressed="tab===i" @click="tab=i">{{name}}</button>
        </nav>
        <template v-if="tab===0">
          <div class="l-field-title">辨认地貌<span>点击飞近</span></div>
          <div class="l-feature-grid">
            <button v-for="id in landforms" :key="id" :aria-pressed="topic===id" @click="inspect(id)">{{features[id].name}}<span>↗</span></button>
          </div>
          <div class="l-field-title">生活与治理<span>点击淤地坝看拦沙过程</span></div>
          <div class="l-feature-grid">
            <button v-for="id in uses" :key="id" :aria-pressed="topic===id" @click="inspect(id)">{{features[id].name}}<span>↗</span></button>
          </div>
        </template>
        <div v-else-if="tab===1" class="l-process-grid">
          <button v-for="(s,i) in stages" :key="s.name" :aria-current="i===index?'step':undefined"
            :class="{selected:i===index}" @click="replay(i)"><small>{{two(i)}}</small>{{s.title}}<span>↗</span></button>
        </div>
        <div v-else class="l-conditions">
          <fieldset v-for="f in fields" :key="f.key">
            <legend>{{f.title}}</legend>
            <div class="l-options">
              <button v-for="(n,i) in f.items" :key="n" :aria-pressed="model[f.key]===i" @click="edit(f.key,i)">{{n}}</button>
            </div>
          </fieldset>
          <fieldset v-for="f in measures" :key="f.key">
            <legend>{{f.title}}</legend>
            <div class="l-options">
              <button v-for="(n,i) in f.items" :key="n" :aria-pressed="current[f.key]===!!i"
                @click="setMeasure(f.key,!!i)">{{n}}</button>
            </div>
          </fieldset>
          <p class="l-note">{{damStep?'切换有坝与无坝，在同一视角重演水沙变化。':'同一坡面、相同降雨条件下，抗蚀性越弱，土粒越容易被水冲走。试着只改一项再比较。'}}</p>
          <button class="l-save" @click="compare(true)"><Icon name="save" :size="16"/>保留条件并对照</button>
          <button v-if="list.length&&(!showCompare||minimized)" class="l-link" @click="compare()">查看 {{list.length}} 组条件</button>
        </div>
        <div class="l-tools">
          <button v-for="layer in layers" :key="layer.key" class="l-switch" role="switch" :aria-checked="model[layer.key]"
            @click="toggleLayer(layer.key)"><i/>{{layer.name}}</button>
          <button class="l-switch" role="switch" :aria-checked="tour" @click="tour=!tour"><i/>自动视角</button>
        </div>
        <p v-if="tab!==2" class="l-note l-boundary">{{tab===0?'比较塬、梁、峁的顶面形状。三者可以在同一地区同时发育。':'点击任一步单独重演。自动视角开启后，连续播放会跟随各阶段切换镜头。'}}</p>
      </div>
    </FloatingFeatureCard>

    <FloatingFeatureCard mobile-slide v-if="showCompare&&reference" v-model:collapsed="minimized" light closable
      class="lab-compare" title="地形剖面对照" variant="data" :initial-top="114" :initial-left="26"
      :bottom-inset="mobilePanels?148:182" :min-width="272" :min-height="246" @close="comparing=false">
      <div v-if="profile" class="l-compare-body">
        <label for="loess-record">对照条件<small>本机保留最近 4 组</small></label>
        <select id="loess-record" v-model="selected">
          <option v-for="row in list" :key="row.id" :value="row.id">{{row.id}} · {{describe(row.conditions)}}</option>
        </select>
        <nav class="l-guide-tabs" aria-label="剖面位置">
          <button :aria-pressed="!slope" @click="slope=false">沟道纵剖面</button>
          <button :aria-pressed="slope" @click="slope=true">坡面剖面</button>
        </nav>
        <div class="l-chart-key"><span>当前</span><span>对照</span><small>{{percent}}% 进度</small></div>
        <svg class="l-profile" viewBox="0 0 300 136" preserveAspectRatio="none" role="img" :aria-label="slope?'坡面局部剖面对比':'从上游到沟口的剖面对比'">
          <path class="l-gridline" d="M12 11H288M12 67H288M12 123H288"/>
          <path :d="profile.line+' L288 123H12Z'" class="loess-profile-fill"/>
          <path :d="profile.line" class="l-current"/>
          <path :d="profile.saved" class="l-saved"/>
          <g v-if="!profile.equal">
            <line :x1="profile.x" :x2="profile.x" y1="8" y2="124" stroke="currentColor" stroke-dasharray="2 3"/>
            <circle :cx="profile.x" :cy="profile.ya" r="3" fill="var(--guide-accent)"/>
            <circle :cx="profile.x" :cy="profile.yb" r="3" fill="var(--contrast-line)"/>
          </g>
        </svg>
        <div class="loess-axis"><span>{{slope?'坡上':'上游'}}</span><span>{{slope?'坡面局部 · ':''}}纵向放大</span><span>{{slope?'坡下':'沟口'}}</span></div>
        <p class="l-note">{{profile.note}}</p>
        <div v-if="!profile.equal" class="l-compare-numbers">
          <span>当前 <b>{{profile.currentHeight}}</b></span><small>相对高程</small><span>对照 <b>{{profile.savedHeight}}</b></span>
        </div>
        <div class="loess-record-actions">
          <button class="l-delete" @click="removeRecord"><Icon name="trash" :size="15"/>删除所选记录</button>
          <button v-if="narrow" class="l-link" @click="tab=2;panel=true;folded=false">修改条件</button>
        </div>
      </div>
    </FloatingFeatureCard>

    <nav class="lab-views l-glass" aria-label="观察方式">
      <button v-for="v in views" :key="v.id" :class="{selected:view===v.id}" @click="observe(v.id)">
        <Icon :name="v.icon" :size="16"/>{{v.title}}
      </button>
    </nav>
    <footer class="lab-footer l-glass" :style="{'--progress':model.p*100+'%'}">
      <button class="l-play" :aria-label="playLabel" @click="play">
        <Icon :name="playing?'pause':'play'"/><span>{{playLabel}}</span>
      </button>
      <div class="l-track">
        <div class="l-track-copy"><span>{{damStep?.phase??stage.name}}</span><strong>{{percent}}<small>%</small></strong><span>{{describe(current)}}</span></div>
        <input aria-label="演变进度" type="range" :value="model.p*100" min="0" max="100" step=".1"
          @input="seek" @change="finishSeek"/>
        <div class="l-stops">
          <button v-for="(s,i) in stages" :key="s.name" :aria-current="i===index?'step':undefined"
            @click="replay(i)"><small>{{two(i)}}</small>{{s.name}}</button>
        </div>
      </div>
      <button class="l-speed" aria-label="切换演示速度" @click="speed=speed===4?1:speed*2">{{speed}}×</button>
    </footer>
    <div v-if="notice" class="lab-notice l-glass" role="status">{{notice}}</div>
    <dialog ref="help" class="lab-dialog" aria-labelledby="loess-info" @click.self="help?.close()">
      <div class="l-dialog-inner">
        <header><h2 id="loess-info">黄土高原为什么沟壑纵横？</h2><button aria-label="关闭说明" @click="help?.close()"><Icon name="close"/></button></header>
        <div class="l-dialog-copy">
          <h3>黄土怎样堆起来，又怎样被切开？</h3>
          <p>风尘长期沉降，黄土逐渐加厚。原有地形起伏和河谷下切造成的高差，为水流提供了坡降。夏季暴雨集中，裸露的长陡坡容易产流、汇流，坡面上的细沟逐渐发育。雨水也会顺着孔隙和节理下渗，削弱土体的稳定性。</p>
          <h3>深、长、宽可以同时变化</h3>
          <p>水流下切使沟谷加深，溯源侵蚀使沟谷延长。沟岸受到侧蚀，坡面还可能发生崩塌、滑坡，沟谷随之拓宽。演示依次聚焦其中几种过程，实际常有重叠。</p>
          <h3>两个方向</h3>
          <p>选择“溯源”，找一处固定的坡顶作参照。沟头往上游退，水和泥沙仍向下游流。再俯视沟网，观察支沟在哪里汇合。</p>
          <h3>三种形态</h3>
          <p>黄土覆盖前的地形、堆积厚度和后期侵蚀共同影响地貌。塬、梁、峁可以共存，同一地点未必依次经历三者。</p>
          <h3>人的活动怎样影响水土流失？</h3>
          <p>陡坡开垦、破坏植被会使表土更易受冲刷。硬化道路还可能把径流集中引向沟头。因地制宜恢复林草、修梯田可以减缓坡面径流，沟中筑坝能拦下部分泥沙。暴雨时仍需排水，治理措施的效果也受维护状况影响。</p>
          <h3>一次只改变一个条件</h3>
          <p>固定原地形和降雨历时，保留一组条件，再改变雨强、植被或黄土抗蚀性。比较同一进度的剖面。梯田看坡面剖面，淤地坝看沟道纵剖面。</p>
          <p class="l-callout">风尘堆积、侵蚀和现代治理的时间尺度不同。进度和高程是教学相对量。坝前涨落压缩了多次洪水及其间的排水过程，颗粒经过放大。模型未计算实际输沙量、坝体安全或滑坡风险。</p>
          <h3>参考资料</h3>
          <a v-for="[name,url] in sources" :key="url" :href="url" target="_blank" rel="noopener noreferrer">{{name}} ↗</a>
        </div>
      </div>
    </dialog>
  </main>
</template>
