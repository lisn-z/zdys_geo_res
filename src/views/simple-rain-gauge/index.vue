<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import Icon from './GaugeIcon.vue'
import { createGaugeScene } from './scene'
import { simulate, validTrials, weekTotal, WEEK_DEMO, waterVolumeMl } from './physics'
import { PARTS, STEPS, QUESTIONS, TEXTBOOK_NOTE, MODEL_NOTE, SOURCES } from './lesson'
import type { CameraView, Conditions, GaugeScene, PartId, Phase, ScreenPoint, Trial, WeekRow } from './types'
import './rain-gauge.css'

const host=ref<HTMLElement>(), panel=ref<HTMLElement>(), infoDialog=ref<HTMLDialogElement>(), successDialog=ref<HTMLDialogElement>(), recordsDialog=ref<HTMLDialogElement>(), weekDialog=ref<HTMLDialogElement>()
const phase=ref<Phase>('build'), unlocked=ref(0), installed=ref<PartId[]>([]), selected=ref<PartId|null>(null), calibrated=ref(false)
const ready=ref(false), error=ref(''), panelOpen=ref(true), view=ref<CameraView>('overview')
const target=shallowRef<ScreenPoint>({x:0,y:0,visible:false}), drag=shallowRef<{part:PartId;x:number;y:number;valid:boolean}|null>(null)
const conditions=reactive<Conditions>({rainfall:25,delayHours:8,sunshine:'sunny',wind:2})
const activeConditions=ref<Conditions>({...conditions}), runState=ref<'idle'|'raining'|'waiting'|'finished'>('idle')
const runPhase=ref<'measure'|'improve'|null>(null)
const rainProgress=ref(0), waitProgress=ref(0), readingInput=ref<string|number>(''), readingChecked=ref(false), feedback=ref(''), feedbackKind=ref('')
const calibrationAnswer=ref<number|null>(null), calibrationFeedback=ref(''), notice=ref(''), noticeKind=ref('info'), successKind=ref<'basic'|'improved'>('basic')
const trials=ref<Trial[]>([]), storageNotice=ref('记录保存在本机浏览器'), selectedTrial=ref<string|null>(null), exporting=ref(false)
const weekMode=ref<'manual'|'demo'>('manual'), location=ref(''), startDate=ref(''), stationSource=ref(''), weekSaved=ref(false)
const blankWeek=():WeekRow[]=>Array.from({length:7},(_,i)=>({day:i+1,open:null,improved:null,reference:null,note:''}))
const manualWeek=ref<WeekRow[]>(blankWeek()), demoWeek=ref<WeekRow[]>(WEEK_DEMO.map(r=>({...r})))
const weekRows=computed(()=>weekMode.value==='demo'?demoWeek.value:manualWeek.value)
const weekTotals=computed(()=>({open:weekTotal(weekRows.value,'open'),improved:weekTotal(weekRows.value,'improved'),reference:weekTotal(weekRows.value,'reference')}))
const weekComplete=computed(()=>Object.values(weekTotals.value).every(s=>s.count===7))
const phaseIndex=computed(()=>['build','measure','improve','week'].indexOf(phase.value))
const basicParts:PartId[]=['base','cylinder','scale'], improvedParts:PartId[]=['bottle','funnel','shield']
const basicBuilt=computed(()=>basicParts.every(p=>installed.value.includes(p)))
const improvedBuilt=computed(()=>improvedParts.every(p=>installed.value.includes(p)))
const availableParts=computed(()=>phase.value==='build'?basicParts:phase.value==='improve'&&!improvedBuilt.value?improvedParts:[])
const nextPart=computed(()=>availableParts.value.find(p=>!installed.value.includes(p))||null)
const partCards=computed(()=>PARTS.filter(p=>(phase.value==='build'?basicParts:improvedParts).includes(p.id)))
const busy=computed(()=>runState.value==='raining'||runState.value==='waiting')
const comparing=computed(()=>phase.value==='improve'||phase.value==='week')
const canRun=computed(()=>ready.value&&!busy.value&&(phase.value==='measure'&&basicBuilt.value||phase.value==='improve'&&improvedBuilt.value&&calibrated.value))
const result=computed(()=>simulate({...activeConditions.value,delayHours:runPhase.value==='improve'?activeConditions.value.delayHours*waitProgress.value:0,rainfall:activeConditions.value.rainfall*rainProgress.value}))
const currentDirty=computed(()=>Object.keys(conditions).some(k=>conditions[k as keyof Conditions]!==activeConditions.value[k as keyof Conditions]))
const currentSaved=computed(()=>trials.value.some(t=>sameConditions(t.conditions,activeConditions.value)))
const rainStatus=computed(()=>runState.value==='raining'?'接雨中':runState.value==='waiting'?'雨停后等待':runState.value==='finished'?'本轮完成':'等待接雨')
const barMax=computed(()=>Math.max(10,...trials.value.map(t=>t.conditions.rainfall)))
const targetFlipped=computed(()=>{
 const width=host.value?.clientWidth||0,x=target.value.x,y=target.value.y
 let right=width-12
 if(panelOpen.value&&panel.value&&host.value){const p=panel.value.getBoundingClientRect(),h=host.value.getBoundingClientRect();if(p.left>h.left+width*.2&&y>p.top-h.top&&y<p.bottom-h.top)right=p.left-h.left-8}
 return right-x<75&&x-12>right-x||x>width*.6
})
let scene:GaugeScene|undefined,raf=0,lastFrame=0,lastTarget=0,noticeTimer:ReturnType<typeof setTimeout>|undefined
let gesture:{part:PartId;pointer:number;el:HTMLElement;x:number;y:number;distance:number}|null=null
let suppressClickUntil=0
const STORAGE_KEY='geo-simple-rain-gauge-v1'
const fmt=(n:number)=>n.toFixed(1)
const sunshineLabel=(s:string)=>s==='sunny'?'晴天':'阴天'
const sameConditions=(a:Conditions,b:Conditions)=>a.rainfall===b.rainfall&&a.delayHours===b.delayHours&&a.sunshine===b.sunshine&&a.wind===b.wind
function tell(text:string,kind='info'){clearTimeout(noticeTimer);notice.value=text;noticeKind.value=kind;noticeTimer=setTimeout(()=>notice.value='',5200)}
function observable(){return !document.hidden&&![infoDialog.value,successDialog.value,recordsDialog.value,weekDialog.value].some(d=>d?.open)}
function syncScene(){
 scene?.update({phase:phase.value,installed:[...installed.value],selected:selected.value,rainActive:runState.value==='raining'&&observable(),rainProgress:rainProgress.value,rainfall:activeConditions.value.rainfall,sunshine:activeConditions.value.sunshine,openReading:result.value.open,improvedReading:result.value.improved,delayHours:activeConditions.value.delayHours*waitProgress.value,evaporationActive:runState.value==='waiting'&&observable(),compare:comparing.value,calibrated:calibrated.value})
 const part=selected.value||nextPart.value
 if(part&&scene)target.value=scene.getTarget(part)
}
function focusCurrent(){syncScene();if(nextPart.value){scene?.focusPart(nextPart.value);view.value=phase.value==='build'?'open':'improved'}else changeView(phase.value==='build'||phase.value==='measure'?'open':'overview')}
function resetPanelScroll(){if(panel.value)panel.value.scrollTop=0}
function changeView(v:CameraView){cancelDrag();view.value=v;scene?.setView(v)}
function pickPart(part:PartId){
 if(!ready.value||installed.value.includes(part)||busy.value)return
 if(part!==nextPart.value){tell('先完成上一件材料的安装，再继续。');return}
 selected.value=part;syncScene();scene?.focusPart(part)
}
function installPart(part:PartId){
 if(part!==nextPart.value||!ready.value||busy.value)return
 cancelDrag();installed.value.push(part);selected.value=null;feedback.value='';syncScene()
 if(phase.value==='build'&&basicBuilt.value){unlocked.value=Math.max(1,unlocked.value);successKind.value='basic';nextTick(()=>{resetPanelScroll();successDialog.value?.showModal()});changeView('open')}
 else if(phase.value==='improve'&&improvedBuilt.value){successKind.value='improved';nextTick(()=>{resetPanelScroll();successDialog.value?.showModal()});changeView('improved')}
 else nextTick(focusCurrent)
}
function validDrop(x:number,y:number){if(!host.value||!target.value.visible)return false;const r=host.value.getBoundingClientRect();return Math.hypot(x-r.left-target.value.x,y-r.top-target.value.y)<78}
function startDrag(e:PointerEvent,part:PartId){
 if(e.button!==0||part!==nextPart.value||!ready.value)return
 e.preventDefault();cancelDrag();selected.value=part;scene?.stopFlight();syncScene()
 const el=e.currentTarget as HTMLElement;el.setPointerCapture(e.pointerId)
 gesture={part,pointer:e.pointerId,el,x:e.clientX,y:e.clientY,distance:0};drag.value={part,x:e.clientX,y:e.clientY,valid:false}
}
function moveDrag(e:PointerEvent){
 if(!gesture||e.pointerId!==gesture.pointer)return
 e.preventDefault();gesture.distance+=Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y);gesture.x=e.clientX;gesture.y=e.clientY
 const valid=validDrop(e.clientX,e.clientY),r=host.value!.getBoundingClientRect()
 drag.value={part:gesture.part,x:e.clientX,y:e.clientY,valid};scene?.setDrag(gesture.part,e.clientX-r.left,e.clientY-r.top,valid)
}
function endDrag(e:PointerEvent){
 if(!gesture||e.pointerId!==gesture.pointer)return
 const g=gesture,valid=validDrop(e.clientX,e.clientY),tap=g.distance<8
 suppressClickUntil=Date.now()+350;cancelDrag()
 if(valid)installPart(g.part)
 else if(tap)pickPart(g.part)
 else tell('还没对准安装位置。移到绿色轮廓后松手，或点选材料再点场景安装点。','error')
}
function cancelDrag(){if(gesture){const g=gesture;gesture=null;if(g.el.hasPointerCapture(g.pointer))g.el.releasePointerCapture(g.pointer)}drag.value=null;scene?.setDrag(null,0,0,false)}
function partClick(part:PartId){if(Date.now()>=suppressClickUntil)pickPart(part)}
function goPhase(next:Phase){
 const index=['build','measure','improve','week'].indexOf(next)
 if(index>unlocked.value)return
 if(busy.value){tell('本轮正在观测。先暂停并重置本轮，再切换环节。');return}
 const previous=phase.value
 cancelDrag();phase.value=next;selected.value=null;feedback.value=''
 if(next!==previous&&(next==='build'||next==='measure'||(next==='improve'||next==='week')&&runPhase.value!=='improve')){
  runState.value='idle';runPhase.value=null;rainProgress.value=0;waitProgress.value=0;readingInput.value='';readingChecked.value=false;selectedTrial.value=null
 }
 nextTick(()=>{resetPanelScroll();focusCurrent()})
}
function closeSuccess(){successDialog.value?.close();if(successKind.value==='basic')goPhase('measure')}
function startRain(){
 if(!canRun.value)return
 cancelDrag();runPhase.value=phase.value==='measure'?'measure':'improve';activeConditions.value={...conditions,delayHours:phase.value==='measure'?0:conditions.delayHours};rainProgress.value=0;waitProgress.value=0;selectedTrial.value=null;readingInput.value='';readingChecked.value=false;feedback.value='';runState.value='raining';lastFrame=performance.now();view.value=phase.value==='measure'?'open':'overview';syncScene();scene?.setView(view.value)
}
function resetRun(){cancelDrag();runState.value='idle';runPhase.value=null;rainProgress.value=0;waitProgress.value=0;readingChecked.value=false;readingInput.value='';feedback.value='';selectedTrial.value=null;syncScene();tell('已倒空容器，可以重新接雨。')}
function checkReading(){
 if(runState.value!=='finished'||phase.value!=='measure')return
 if(!String(readingInput.value).trim()){feedback.value='先观察刻度，再填写读数。';feedbackKind.value='error';return}
 const n=Number(readingInput.value)
 if(!Number.isFinite(n)||n<0||n>80){feedback.value='请输入 0～80 毫米之间的读数。';feedbackKind.value='error';return}
 if(Math.abs(n-result.value.open)<=.5){readingChecked.value=true;feedbackKind.value='success';feedback.value=`读数正确：${fmt(result.value.open)} mm。等截面圆筒内，水深就是这一场的降水量。`;unlocked.value=Math.max(2,unlocked.value)}
 else{readingChecked.value=false;feedbackKind.value='error';feedback.value='再看一次水面对应的毫米刻度。以水平视线读取凹液面的最低处，允许 0.5 mm 的读数差。';scene?.setView('open')}
}
function calibrate(answer:number){
 calibrationAnswer.value=answer
 if(answer===20){calibrated.value=true;calibrationFeedback.value='校准正确。瓶子较细，80 mm 水深表示 20 mm 降水；刻度按承雨面积换算。';syncScene();nextTick(resetPanelScroll);tell('两套装置已准备好，可以进行同场对照。','success')}
 else{calibrated.value=false;calibrationFeedback.value='承雨口面积是瓶内截面积的 4 倍，同一份水在瓶内升得更高。请再比较一次。';syncScene()}
}
function saveTrial(){
 if(runState.value!=='finished'||runPhase.value!=='improve'||phase.value!=='improve'||!improvedBuilt.value||!calibrated.value||currentSaved.value)return
 const reading=simulate(activeConditions.value)
 trials.value.push({id:`rain-${Date.now()}-${trials.value.length}`,conditions:{...activeConditions.value},open:reading.open,improved:reading.improved,createdAt:new Date().toISOString()})
 if(trials.value.length>6)trials.value.shift()
 persist();tell('本轮已保存，可改变一个条件后再比较。','success')
}
function inspectTrial(trial:Trial){
 if(busy.value)return
 if(!improvedBuilt.value||!calibrated.value){tell('图表已保留。完成本次组装和刻度校准后，可在场景回看这一组。');return}
 unlocked.value=Math.max(3,unlocked.value)
 phase.value='improve';runPhase.value='improve';activeConditions.value={...trial.conditions};Object.assign(conditions,trial.conditions);rainProgress.value=1;waitProgress.value=1;runState.value='finished';selectedTrial.value=trial.id;recordsDialog.value?.close();changeView('overview');syncScene()
 nextTick(resetPanelScroll)
}
function openDialog(dialog?:HTMLDialogElement){cancelDrag();dialog?.showModal();syncScene()}
function persist(){
 try{localStorage.setItem(STORAGE_KEY,JSON.stringify({trials:trials.value,week:manualWeek.value,location:location.value,startDate:startDate.value,source:stationSource.value}));storageNotice.value='记录保存在本机浏览器'}catch{storageNotice.value='浏览器暂时不能保存，可导出记录图片。'}
}
function loadSaved(){
 try{
  const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');if(!saved||typeof saved!=='object')return
  trials.value=validTrials(saved.trials).slice(-6)
  if(Array.isArray(saved.week)&&saved.week.length===7)manualWeek.value=blankWeek().map((r,i)=>{const old=saved.week[i];if(!old||typeof old!=='object')return r;for(const key of ['open','improved','reference'] as const){const v=old[key];if(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1000)r[key]=v}r.note=typeof old.note==='string'?old.note.slice(0,120):'';return r})
  location.value=typeof saved.location==='string'?saved.location.slice(0,80):'';startDate.value=/^\d{4}-\d{2}-\d{2}$/.test(saved.startDate)?saved.startDate:'';stationSource.value=typeof saved.source==='string'?saved.source.slice(0,250):''
 }catch{storageNotice.value='旧记录无法读取，本次仍可正常实验。'}
}
function setWeekValue(row:WeekRow,key:'open'|'improved'|'reference',e:Event){
 const raw=(e.target as HTMLInputElement).value.trim();const n=Number(raw)
 row[key]=raw!==''&&Number.isFinite(n)&&n>=0&&n<=1000?n:null;weekSaved.value=false
}
function saveWeek(){persist();weekSaved.value=true;tell(weekMode.value==='manual'?'实测记录已保存。':'教学示例可导出；你的实测记录仍保留。','success')}
function startOver(){
 cancelDrag();resetRun();installed.value=[];phase.value='build';unlocked.value=0;selected.value=null;calibrated.value=false;calibrationAnswer.value=null;calibrationFeedback.value='';view.value='overview';syncScene();scene?.setView('overview');tell('装置已重新开始，实验与一周记录保留。')
 nextTick(resetPanelScroll)
}
function downloadBlob(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function exportImage(kind:'trials'|'week'){
 if(exporting.value)return;exporting.value=true
 try{
  const c=document.createElement('canvas');c.width=1440;c.height=kind==='week'?1210:1120;const g=c.getContext('2d')!
  g.fillStyle='#f1f5f8';g.fillRect(0,0,c.width,c.height);g.fillStyle='#152d43';g.fillRect(0,0,1440,158)
  const text=(value:string,x:number,y:number,size=25,color='#223d53')=>{g.fillStyle=color;g.font=`${size>=32?'600 ':''}${size}px Arial,"Microsoft YaHei",sans-serif`;g.fillText(value,x,y)}
  text('制作与改进雨量计',58,70,40,'#ffffff');text(kind==='week'?'一周降水观测记录':'同场降雨 · 装置改进对照',60,117,25,'#a8cbdc')
  if(kind==='week'){
   text(weekMode.value==='demo'?'教学示例数据（非气象站实测）':`${location.value||'观测地点待填写'}   ${startDate.value||'起始日期待填写'}`,58,210,25)
   const cols=[60,230,480,740,1020],headers=['观测日','敞口筒 / mm','改进装置 / mm','气象站 / mm','记录']
   headers.forEach((s,i)=>text(s,cols[i]!,275,24))
   weekRows.value.forEach((r,i)=>{const y=342+i*72;g.fillStyle=i%2?'#e4edf3':'#ffffff';g.fillRect(48,y-38,1344,65);[String(r.day),r.open===null?'—':fmt(r.open),r.improved===null?'—':fmt(r.improved),r.reference===null?'—':fmt(r.reference),r.note.slice(0,16)].forEach((s,j)=>text(s,cols[j]!,y,23))})
   text('累计',60,880,27);(['open','improved','reference'] as const).forEach((k,i)=>{const total=weekTotals.value[k];text(`${fmt(total.total)} (${total.count}/7天)`,cols[i+1]!,880,23)})
   text(weekComplete.value?'七天完整，可比较同期累计降水量。':'记录未齐，以上是已填写天数的小计，不能直接当作完整周累计。',60,950,24)
   text(weekMode.value==='demo'?'同地同场教学参考。真实气象站可能与自制装置不在同一位置。':`站点资料：${stationSource.value.slice(0,78)||'待补充来源与日期'}`,60,1005,20)
   text('差异可能来自蒸发、摆放、读数以及地点不同；仅凭差值不能确定原因。',60,1060,22)
  }else{
   const rows=trials.value.length?trials.value:[{id:'current',conditions:{...activeConditions.value},...simulate(activeConditions.value),createdAt:new Date().toISOString()}]
   text('每组两套装置承雨口径相同；水面读数已换算为降水量。',58,210,24)
   rows.forEach((r,i)=>{const y=285+i*116;const max=Math.max(...rows.map(t=>t.conditions.rainfall),10);text(`${i+1}. ${r.conditions.rainfall} mm · ${sunshineLabel(r.conditions.sunshine)} · 风速 ${r.conditions.wind} m/s · 雨后 ${r.conditions.delayHours} h`,58,y,23);g.fillStyle='#d4a25e';g.fillRect(58,y+16,r.open/max*1040,18);g.fillStyle='#397da5';g.fillRect(58,y+42,r.improved/max*1040,18);text(`敞口 ${fmt(r.open)}`,1145,y+32,21);text(`改进 ${fmt(r.improved)}`,1145,y+60,21)})
   text('蒸发速率与时间为教学模型；比较方向，不作为仪器实测精度。',58,1045,23)
  }
  const blob=await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('export failed')),'image/png'));downloadBlob(blob,kind==='week'?'雨量计-一周观测.png':'雨量计-装置对照.png');tell('记录图片已导出。','success')
 }catch{tell('图片导出失败，请稍后重试。','error')}finally{exporting.value=false}
}
onMounted(()=>{
 loadSaved()
 try{scene=createGaugeScene(host.value!);ready.value=true;syncScene()}catch(e){console.error(e);error.value='三维场景未能启动，请检查浏览器的硬件加速设置。'}
 const tick=(now:number)=>{
  const dt=Math.min(.1,(now-lastFrame)/1000);lastFrame=now
  if(observable()){
   if(runState.value==='raining'){
    rainProgress.value=Math.min(1,rainProgress.value+dt/6)
    if(rainProgress.value>=1){if(comparing.value&&activeConditions.value.delayHours>0)runState.value='waiting';else{runState.value='finished';waitProgress.value=1;if(phase.value==='measure')scene?.setView('open');else unlocked.value=Math.max(3,unlocked.value)}}
   }else if(runState.value==='waiting'){
    waitProgress.value=Math.min(1,waitProgress.value+dt/5)
    if(waitProgress.value>=1){runState.value='finished';unlocked.value=Math.max(3,unlocked.value);tell('本轮对照完成。可保存结果，再只改一个条件。','success')}
   }
  }
  if(now-lastTarget>65){lastTarget=now;syncScene()}
  raf=requestAnimationFrame(tick)
 }
 lastFrame=performance.now();raf=requestAnimationFrame(tick)
 window.addEventListener('pointermove',moveDrag,{passive:false});window.addEventListener('pointerup',endDrag);window.addEventListener('pointercancel',cancelDrag);window.addEventListener('blur',cancelDrag);window.addEventListener('resize',cancelDrag);document.addEventListener('visibilitychange',cancelDrag)
})
onBeforeUnmount(()=>{cancelAnimationFrame(raf);clearTimeout(noticeTimer);cancelDrag();scene?.dispose();window.removeEventListener('pointermove',moveDrag);window.removeEventListener('pointerup',endDrag);window.removeEventListener('pointercancel',cancelDrag);window.removeEventListener('blur',cancelDrag);window.removeEventListener('resize',cancelDrag);document.removeEventListener('visibilitychange',cancelDrag)})
</script>

<template>
 <main class="rg-page" :class="{'rg-panel-hidden':!panelOpen}">
  <div ref="host" class="rg-scene" aria-label="可旋转的雨量计三维实验场景"></div>
  <header class="rg-header">
   <div class="rg-brand"><img src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" alt="智地有申" draggable="false"></div>
   <div class="rg-title"><p class="rg-eyebrow">降水观测 · 动手实验</p><h1>制作与改进雨量计</h1></div>
   <div class="rg-header-actions"><button class="rg-icon-button" title="重新组装，保留记录" aria-label="重新组装，保留记录" @click="startOver"><Icon name="reset"/></button><button class="rg-icon-button" title="教材说明" aria-label="教材说明" @click="openDialog(infoDialog)"><Icon name="info"/></button><button class="rg-panel-toggle" :aria-label="panelOpen ? '收起操作' : '展开操作'" :aria-expanded="panelOpen" aria-controls="rain-work-panel" @click="panelOpen=!panelOpen"><Icon name="panel"/><span>{{panelOpen?'收起操作':'展开操作'}}</span></button></div>
  </header>
  <nav class="rg-steps" aria-label="实验环节"><button v-for="(s,i) in STEPS" :key="s.id" :class="{active:phase===s.id,done:unlocked>i}" :aria-current="phase===s.id?'step':undefined" :disabled="i>unlocked" @click="goPhase(s.id)"><b><Icon v-if="unlocked>i" name="check" :size="16"/><template v-else>{{i+1}}</template></b><span>{{s.title}}<small>{{s.subtitle}}</small></span><Icon name="chevron" :size="14"/></button></nav>
  <div v-if="!ready&&!error" class="rg-loading" role="status">正在准备观测场…</div><div v-if="error" class="rg-loading error" role="alert">{{error}}</div>
  <button v-if="ready&&nextPart&&target.visible" class="rg-target" :class="{valid:drag?.valid,invalid:drag&&!drag.valid,selected,'is-flipped':targetFlipped}" :style="{left:`${target.x}px`,top:`${target.y}px`}" :aria-label="`安装${PARTS.find(p=>p.id===nextPart)?.name}`" @pointerdown.stop="scene?.stopFlight()" @click="installPart(nextPart!)"><span class="rg-target-ring"><Icon :name="drag?.valid?'check':nextPart" :size="22"/></span><small>{{drag?(drag.valid?'松手安装':'请移到轮廓内'):selected?'点击安装':'安装位置'}}</small></button>
  <div v-if="drag" class="rg-drag-ghost" :class="{valid:drag.valid,invalid:!drag.valid}" :style="{left:`${drag.x}px`,top:`${drag.y}px`}"><Icon :name="drag.part"/><span>{{drag.valid?'已对准':'移动到安装位置'}}</span></div>
  <aside v-if="panelOpen" ref="panel" id="rain-work-panel" class="rg-panel" aria-label="当前实验操作">
   <div class="rg-panel-heading"><span class="rg-eyebrow">实验 {{String(phaseIndex+1).padStart(2,'0')}}</span><span class="rg-step-tag">{{phase==='build'?'组装':phase==='measure'?'读数':phase==='improve'?'改进对照':'观测记录'}}</span></div>
   <template v-if="phase==='build'">
    <h2>先做一只敞口雨量计</h2><p class="rg-intro">把底座、直筒容器和刻度依次装好。圆筒上下等粗，开口保持水平。</p>
    <div class="rg-tools"><button v-for="p in partCards" :key="p.id" class="rg-tool" :class="{selected:selected===p.id,installed:installed.includes(p.id)}" :disabled="installed.includes(p.id)||p.id!==nextPart" @pointerdown="startDrag($event,p.id)" @click="partClick(p.id)"><span class="rg-tool-icon"><Icon :name="installed.includes(p.id)?'check':p.id" :size="27"/></span><span class="rg-tool-copy"><strong>{{p.name}}</strong><small>{{installed.includes(p.id)?'已安装':p.description}}</small></span><Icon name="hand" :size="16"/></button></div>
    <p class="rg-hint">{{basicBuilt?'敞口装置已完成，可以开始接雨。':'拖动材料到安装位置。绿色表示对准，红色表示还没对准；也可点选材料后点场景安装点。'}}</p>
    <div class="rg-progress"><span :style="{width:`${basicParts.filter(p=>installed.includes(p)).length/3*100}%`}"></span></div><small class="rg-help">{{basicParts.filter(p=>installed.includes(p)).length}} / 3 件材料</small>
    <button v-if="basicBuilt" class="rg-button primary rg-step-next" @click="goPhase('measure')">开始接雨与读数<Icon name="arrow"/></button>
   </template>
   <template v-else-if="phase==='measure'">
    <h2>这一场，下了多少雨？</h2><p class="rg-intro">接雨结束后，把视线放到水面高度，读取刻度并填写结果。</p>
    <div class="rg-field"><label for="single-rain">本次模拟降水 <strong>{{conditions.rainfall}} mm</strong></label><input id="single-rain" v-model.number="conditions.rainfall" type="range" min="5" max="60" step="5" :disabled="busy"><div class="rg-segmented"><button v-for="n in [10,25,40]" :key="n" :disabled="busy" :aria-pressed="conditions.rainfall===n" @click="conditions.rainfall=n">{{n}} mm</button></div></div>
    <p class="rg-hint">雨滴与观测时长已加速示意。容器中的累计水量按设定降水量计算。</p>
    <div class="rg-reading-box"><label for="rain-reading">我读到的降水量</label><div class="rg-inline-input"><input id="rain-reading" v-model="readingInput" class="rg-number" inputmode="decimal" type="number" min="0" max="80" step="0.5" placeholder="观察后填写" :disabled="runState!=='finished'" @keydown.enter="checkReading"><span>mm</span></div><button class="rg-button secondary" :disabled="runState!=='finished'" @click="checkReading">核对读数</button></div>
    <p v-if="feedback" class="rg-feedback" :class="feedbackKind" role="status">{{feedback}}</p>
    <button v-if="readingChecked" class="rg-button primary rg-step-next" @click="goPhase('improve')">试着减少蒸发误差<Icon name="arrow"/></button>
    <details class="rg-help"><summary>为什么敞口筒的水深就是降水量？</summary><p>圆筒承雨口与内部横截面积相同。雨水没有蒸发、溅失或漏出时，积水深度与降到同样水平面积上的雨深相同。</p></details>
   </template>
   <template v-else-if="phase==='improve'">
    <h2>{{!improvedBuilt?'让雨水留下来':!calibrated?'先校准，再比较':'同一场雨，两种装置'}}</h2>
    <p class="rg-intro">{{!improvedBuilt?'装上小口储水瓶、漏斗和遮光外罩，试着减少雨停后水分的散失。':!calibrated?'漏斗承雨面积与左筒相同，储水瓶却更细。不能把瓶内水深直接当作降水量。':'保持两套装置的承雨口径、降水和等待条件相同，只比较装置结构。'}}</p>
    <template v-if="!improvedBuilt"><p class="rg-hint">改进方案 · 教材设计任务的数字化示例</p><div class="rg-tools"><button v-for="p in partCards" :key="p.id" class="rg-tool" :class="{selected:selected===p.id,installed:installed.includes(p.id)}" :disabled="installed.includes(p.id)||p.id!==nextPart" @pointerdown="startDrag($event,p.id)" @click="partClick(p.id)"><span class="rg-tool-icon"><Icon :name="installed.includes(p.id)?'check':p.id" :size="27"/></span><span class="rg-tool-copy"><strong>{{p.name}}</strong><small>{{installed.includes(p.id)?'已安装':p.description}}</small></span><Icon name="hand" :size="16"/></button></div><p class="rg-hint">外罩保留观察剖面，方便看清内部；真实装置应完整遮光。</p></template>
    <template v-else-if="!calibrated"><div class="rg-reading-box"><p>承雨口面积是瓶内截面积的 <strong>4 倍</strong>。瓶内水深为 <strong>80 mm</strong> 时，应标注多少毫米降水？</p><div class="rg-segmented"><button v-for="n in [20,40,80]" :key="n" :aria-pressed="calibrationAnswer===n" @click="calibrate(n)">{{n}} mm</button></div></div><p v-if="calibrationFeedback" class="rg-feedback error" role="status">{{calibrationFeedback}}</p></template>
    <template v-else>
     <p class="rg-hint">已按承雨面积校准；右侧刻度同样表示降水量。</p>
     <div class="rg-fields">
      <div class="rg-field"><label for="compare-rain">降水量 <strong>{{conditions.rainfall}} mm</strong></label><input id="compare-rain" v-model.number="conditions.rainfall" type="range" min="5" max="60" step="5" :disabled="busy"></div>
      <div class="rg-field"><label for="wait-hours">雨后多久读数 <strong>{{conditions.delayHours}} h</strong></label><input id="wait-hours" v-model.number="conditions.delayHours" type="range" min="0" max="24" step="2" :disabled="busy"><div class="rg-segmented"><button v-for="n in [0,8,24]" :key="n" :disabled="busy" :aria-pressed="conditions.delayHours===n" @click="conditions.delayHours=n">{{n===0?'立即':`${n}小时后`}}</button></div></div>
      <div class="rg-field"><label>雨后日照</label><div class="rg-segmented"><button :disabled="busy" :aria-pressed="conditions.sunshine==='cloudy'" @click="conditions.sunshine='cloudy'"><Icon name="cloud" :size="17"/>阴天</button><button :disabled="busy" :aria-pressed="conditions.sunshine==='sunny'" @click="conditions.sunshine='sunny'"><Icon name="sun" :size="17"/>晴天</button></div></div>
      <div class="rg-field"><label for="rain-wind">雨后风速 <strong>{{conditions.wind}} m/s</strong></label><input id="rain-wind" v-model.number="conditions.wind" type="range" min="0" max="6" step="1" :disabled="busy"></div>
     </div>
     <p v-if="currentDirty&&runState==='finished'" class="rg-hint">条件已调整，当前画面仍是上一轮。点击“倒空并开始新一轮”应用新条件。</p>
     <div v-if="runState==='finished'" class="rg-metric-grid"><div class="rg-metric"><small>敞口筒读数</small><strong>{{fmt(result.open)}}<em>mm</em></strong><small>少测 {{fmt(result.openLoss)}} mm</small></div><div class="rg-metric improved"><small>改进装置读数</small><strong>{{fmt(result.improved)}}<em>mm</em></strong><small>少测 {{fmt(result.improvedLoss)}} mm</small></div></div>
     <div v-if="runState==='finished'" class="rg-actions"><button class="rg-button secondary" :disabled="currentSaved" @click="saveTrial"><Icon name="save"/>{{currentSaved?'本轮已保存':'保存本轮'}}</button><button class="rg-button secondary" @click="goPhase('week')">记录一周<Icon name="arrow"/></button></div>
     <details class="rg-help"><summary>这次比较能说明什么？</summary><p>同场降雨下，改进结构可减少蒸发损失。再做不同条件的实验时，每次只改变日照、风速或等待时长中的一项。这里的损失量是教学模型，不代表真实仪器精度。</p></details>
    </template>
   </template>
   <template v-else>
    <h2>把一次测量，变成一周观察</h2><p class="rg-intro">每天在约定时刻读数，记下这一时段的降水，再倒空容器。把同一周的每日降水量相加，与气象站同期数据比较。</p>
    <div class="rg-summary"><Icon name="calendar" :size="30"/><p>连续 7 天<strong>累计，不是求平均</strong></p></div>
    <button class="rg-button primary" @click="openDialog(weekDialog)">打开一周观测表<Icon name="arrow"/></button>
    <p class="rg-hint">可先查看教学示例，再填写自己的实测。切换示例不会覆盖实测记录。</p>
    <details v-for="q in QUESTIONS" :key="q.id" class="rg-help"><summary>{{q.question}}</summary><p>{{q.answer}}</p></details>
   </template>
  </aside>
  <div class="rg-view-tools" role="group" aria-label="场景视角"><button :aria-pressed="view==='overview'" @click="changeView('overview')"><Icon name="box"/>三维观察</button><button :aria-pressed="view==='top'" @click="changeView('top')"><Icon name="top"/>俯视观察</button><button @click="focusCurrent"><Icon name="focus"/>当前操作</button></div>
  <div v-if="phase==='measure'||phase==='improve'&&calibrated" class="rg-playback">
   <button class="rg-button primary" :disabled="!canRun" @click="startRain"><Icon :name="busy?'rain':'play'"/>{{busy?'正在观测…':runState==='finished'?'倒空并开始新一轮':'开始接雨'}}</button>
   <div class="rg-run-progress"><div><strong>{{rainStatus}}</strong><span>{{runState==='raining'?`${Math.round(rainProgress*100)}%`:runState==='waiting'?`${fmt(activeConditions.delayHours*waitProgress)} / ${activeConditions.delayHours} h`:runState==='finished'?'可以读取结果':'每轮开始会倒空容器'}}</span></div><div class="rg-progress"><span :style="{width:`${runState==='waiting'?waitProgress*100:rainProgress*100}%`}"></span></div><small>{{runState==='waiting'?'时间已加速，观察水面下降':'同场降雨 · 同样承雨口径'}}</small></div>
   <button class="rg-icon-button" aria-label="倒空并重置本轮" title="倒空并重置本轮" @click="resetRun"><Icon name="reset"/></button>
  </div>
  <div class="rg-lower-actions"><button :disabled="!trials.length" @click="openDialog(recordsDialog)"><Icon name="chart"/>实验记录<span>{{trials.length}}</span></button><button aria-label="探究提示与教材说明" title="探究提示与教材说明" @click="openDialog(infoDialog)"><Icon name="book"/></button></div>
  <div v-if="notice" class="rg-toast" :class="noticeKind" role="status"><Icon :name="noticeKind==='success'?'check':'info'" :size="18"/><span>{{notice}}</span><button aria-label="关闭提示" @click="notice='' "><Icon name="close" :size="16"/></button></div>

  <dialog ref="successDialog" class="rg-dialog rg-completion" aria-labelledby="rain-success-title" @cancel="closeSuccess"><div class="rg-dialog-head"><span class="rg-eyebrow">动手完成</span><button class="rg-icon-button" aria-label="关闭组装提示" @click="closeSuccess"><Icon name="close"/></button></div><div class="rg-dialog-body"><div class="rg-success-mark"><Icon name="check" :size="34"/></div><h2 id="rain-success-title">{{successKind==='basic'?'你的第一只雨量计，装好了':'改进装置，组装完成'}}</h2><p>{{successKind==='basic'?'接下来接一场雨，亲自读出降水量。':'还差一次刻度校准，再与敞口筒进行同场对照。'}}</p><button class="rg-button primary" @click="closeSuccess">{{successKind==='basic'?'开始接雨':'校准雨量刻度'}}<Icon name="arrow"/></button></div></dialog>
  <dialog ref="infoDialog" class="rg-dialog" aria-labelledby="rain-info-title"><div class="rg-dialog-head"><div><span class="rg-eyebrow">教材与实验</span><h2 id="rain-info-title">为什么要改进雨量计？</h2></div><button class="rg-icon-button" aria-label="关闭教材说明" @click="infoDialog?.close()"><Icon name="close"/></button></div><div class="rg-dialog-body"><p>{{TEXTBOOK_NOTE}}</p><p>本课先按教材图示制作敞口刻度圆筒，再提供“漏斗＋小口储水瓶＋遮光外罩”作为改进示例。原教材没有指定这一套改进装置。</p><h3>先控制相同条件</h3><p>两套承雨口直径均为 20 cm，口沿同高、保持水平；同场降雨、同样等待时长。右瓶内径 10 cm，水深是等效雨深的 4 倍，所以要换算刻度。</p><p>例如 {{activeConditions.rainfall}} mm 的模拟降水，对应收集约 {{waterVolumeMl(activeConditions.rainfall).toFixed(0)}} mL 水。漏斗汇水不会凭空增加降雨量。</p><h3>模型说明</h3><p>{{MODEL_NOTE}}</p><p>真实观测应选无遮挡处，避开屋檐、树冠与溅水；每天按约定时刻读数、倒空。雨量计不能承诺消除全部测量误差。</p><div class="rg-source"><strong>教材与参考资料</strong><a v-for="s in SOURCES" :key="s.url" :href="s.url" target="_blank" rel="noopener noreferrer">{{s.title}} ↗</a></div></div></dialog>
  <dialog ref="recordsDialog" class="rg-dialog wide" aria-labelledby="rain-records-title"><div class="rg-dialog-head"><div><span class="rg-eyebrow">同场对照</span><h2 id="rain-records-title">实验记录</h2></div><button class="rg-icon-button" aria-label="关闭实验记录" @click="recordsDialog?.close()"><Icon name="close"/></button></div><div class="rg-dialog-body"><p class="rg-hint">每组内只改变装置结构；组与组之间尽量只改变一个条件。最多保留最近 6 组。</p><div class="rg-legend"><span class="open">敞口筒</span><span class="improved">改进装置</span><small>读数 / mm</small></div><div class="rg-record-list"><button v-for="(t,i) in trials" :key="t.id" :aria-label="`查看第${i+1}组实验`" @click="inspectTrial(t)"><strong>第 {{i+1}} 组 <small>{{t.conditions.rainfall}} mm · {{sunshineLabel(t.conditions.sunshine)}} · {{t.conditions.wind}} m/s · 雨后 {{t.conditions.delayHours}} h</small></strong><span class="rg-record-bar open"><i :style="{width:`${t.open/barMax*100}%`}"></i><b>{{fmt(t.open)}}</b></span><span class="rg-record-bar improved"><i :style="{width:`${t.improved/barMax*100}%`}"></i><b>{{fmt(t.improved)}}</b></span></button></div><div v-if="!trials.length" class="rg-empty">完成同场对照后，点击“保存本轮”。</div><p class="rg-help">{{storageNotice}}</p><button class="rg-button primary" :disabled="!trials.length||exporting" @click="exportImage('trials')"><Icon name="download"/>导出对照图片</button></div></dialog>
  <dialog ref="weekDialog" class="rg-dialog wide" aria-labelledby="rain-week-title"><div class="rg-dialog-head"><div><span class="rg-eyebrow">累计降水观测</span><h2 id="rain-week-title">连续一周，留下自己的记录</h2></div><button class="rg-icon-button" aria-label="关闭一周观测表" @click="weekDialog?.close()"><Icon name="close"/></button></div><div class="rg-dialog-body"><div class="rg-tabs" role="group" aria-label="观测数据来源"><button :aria-pressed="weekMode==='manual'" @click="weekMode='manual'">填写实测</button><button :aria-pressed="weekMode==='demo'" @click="weekMode='demo'">教学示例</button></div><p class="rg-hint">{{weekMode==='demo'?'下表是同地同场的教学模拟数据，不是真实气象站资料。':'每天读数后倒空；“没有下雨”填写 0，“没有观测”保留空白。气象站数据必须与观测日期一致。'}}</p><div v-if="weekMode==='manual'" class="rg-week-meta"><label>观测地点<input v-model="location" @input="weekSaved=false" maxlength="80" placeholder="例如：学校开阔操场"></label><label>起始日期<input v-model="startDate" @input="weekSaved=false" type="date"></label><label class="wide">气象站资料来源与日期<input v-model="stationSource" @input="weekSaved=false" maxlength="250" placeholder="填写气象站名称、网址或资料出处"></label></div><div class="rg-table-wrap"><table class="rg-table"><thead><tr><th>观测日</th><th>敞口筒<small>mm</small></th><th>改进装置<small>mm</small></th><th>气象站<small>mm</small></th><th>备注</th></tr></thead><tbody><tr v-for="row in weekRows" :key="row.day"><th>第 {{row.day}} 天</th><td v-for="key in (['open','improved','reference'] as const)" :key="key"><input :aria-label="`第${row.day}天${key==='open'?'敞口筒':key==='improved'?'改进装置':'气象站'}降水量`" :value="row[key]??''" type="number" inputmode="decimal" min="0" max="1000" step="0.1" placeholder="未观测" @input="setWeekValue(row,key,$event)"></td><td><input v-model="row.note" @input="weekSaved=false" :aria-label="`第${row.day}天备注`" maxlength="120" placeholder="读数时间等"></td></tr></tbody><tfoot><tr><th>累计</th><td v-for="key in (['open','improved','reference'] as const)" :key="key"><strong>{{fmt(weekTotals[key].total)}}</strong><small>{{weekTotals[key].count}} / 7 天</small></td><td>{{weekComplete?'七天完整':'尚有缺测'}}</td></tr></tfoot></table></div><p class="rg-feedback" :class="weekComplete?'success':''">{{weekComplete?`与同期参考比较：敞口筒相差 ${fmt(weekTotals.open.total-weekTotals.reference.total)} mm，改进装置相差 ${fmt(weekTotals.improved.total-weekTotals.reference.total)} mm。`:'缺测不是 0。记录未齐时，只显示已填天数的小计，暂不计算整周差值。'}}</p><p class="rg-help">真实两地降雨可能不同，差值还可能来自摆放、蒸发和读数。不能仅凭差值认定某一种原因。</p><div class="rg-actions"><button v-if="weekMode === 'manual'" class="rg-button primary" @click="saveWeek"><Icon name="save"/>{{weekSaved?'记录已保存':'保存实测记录'}}</button><button class="rg-button secondary" :disabled="exporting" @click="exportImage('week')"><Icon name="download"/>导出观测图片</button></div></div></dialog>
 </main>
</template>
