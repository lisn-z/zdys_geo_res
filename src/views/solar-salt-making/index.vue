<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import Icon from './SaltIcon.vue'
import { createSaltScene } from './scene'
import { dryingDayNight } from './day-night'
import { INITIAL_SALT, MAX_TIME, MODEL_NOTE, simulate, sampleSeries, validRecords } from './physics'
import { STAGES, TOOLS, TEXTBOOK_NOTE, SOURCE_TEXT, REFLECTIONS, SOURCES } from './lesson'
import type { Conditions, ExperimentRecord, SaltScene, SaltStage, ScreenPoint, ToolId, ViewMode } from './types'
import './salt-making.css'

const host = ref<HTMLElement>(), infoDialog = ref<HTMLDialogElement>(), successDialog = ref<HTMLDialogElement>(), reflectionDialog = ref<HTMLDialogElement>()
const workPanel = ref<HTMLElement>(), recordPanel = ref<HTMLElement>()
const stage = ref<SaltStage>(0), furthest = ref(0), completed = reactive([false,false,false,false,false])
const gate = ref(0), ebb = ref(0), raked = ref(0), drying = ref(0), filter = ref(0), filled = ref(false), gathered = ref(0), collected = ref(0), pouring = ref(false)
const compacted = ref(0), compacting = ref(false), settled = ref(0)
const activeTool = ref<ToolId|null>('gate'), selectedTool = ref<ToolId|null>(null)
const cargo = ref<ToolId|null>(null), toolAction = ref<'scoop'|'pour'|null>(null)
const conditions = reactive<Conditions>({ sunshine: 1, wind: 3 })
const elapsed = ref(0), running = ref(false), speed = ref(1), ready = ref(false), error = ref('')
const panelOpen = ref(true), recordsOpen = ref(false), records = ref<ExperimentRecord[]>([])
const view = ref<ViewMode>('overview'), target = shallowRef<ScreenPoint>({x:0,y:0,visible:false})
const drag = shallowRef<{id:ToolId;x:number;y:number;valid:boolean}|null>(null)
const notice = ref(''), noticeKind = ref('info'), storageNotice = ref('记录保存在本机浏览器'), exporting = ref(false)
const explanationOpen = ref(false), experimentSerial = ref(1)
let scene:SaltScene|undefined, raf=0, lastUi=0, noticeTimer:ReturnType<typeof setTimeout>|undefined, pourTimer:ReturnType<typeof setTimeout>|undefined
let gesture:{kind:'drag'|'work';pointer:number;el:HTMLElement;x:number;y:number;tool:ToolId;distance:number}|null=null
let suppressedClickUntil=0, successShown=false
let actionSerial=0, actionStartedAt=0
const STORAGE_KEY='geo-solar-salt-making-v1'
const stageData = computed(()=>STAGES[stage.value]!)
const reading = computed(()=>simulate(conditions, elapsed.value))
const retreating = computed(()=>stage.value===1&&ebb.value<1)
const mudDrying = computed(()=>stage.value===1&&raked.value>=1&&drying.value<1)
const dryingSky = computed(()=>dryingDayNight(drying.value))
const brineProgress = computed(()=>Math.min(1,filter.value*2)*.25+compacted.value*.2+Math.max(0,filter.value*2-1)*.35+settled.value*.2)
const processProgress = computed(()=>retreating.value?ebb.value:[gate.value,raked.value*.7+drying.value*.3,brineProgress.value,filled.value?elapsed.value/MAX_TIME:0,gathered.value*.65+collected.value*.35][stage.value]!)
const expectedTools = computed<ToolId[]>(()=>stage.value===0?['gate']:stage.value===1?['rake']:stage.value===2?filter.value<.5?['mud']:compacted.value<1||filter.value>=1?[]:['seawater']:stage.value===3?['brine']:gathered.value<1?['scraper']:['salt'])
const stageTools = computed<ToolId[]>(()=>stage.value===2?['mud','seawater']:expectedTools.value)
const builtInTool = computed<ToolId|null>(()=>stage.value===0?'gate':stage.value===1?'rake':stage.value===4&&gathered.value<1?'scraper':null)
const targetFlipped = computed(()=>{
 const width=host.value?.clientWidth||0,point=target.value,installed=!!builtInTool.value
 let rightEdge=width-12
 const panel=recordsOpen.value?recordPanel.value:panelOpen.value?workPanel.value:undefined
 if(panel&&host.value){
  const bounds=panel.getBoundingClientRect(),area=host.value.getBoundingClientRect()
  const top=point.y-(installed?28:60),bottom=point.y+(installed?4:-24)
  // A bottom sheet is not a right-side obstacle; use the real visible panel bounds.
  if(bounds.left>area.left+width*.2&&bottom>bounds.top-area.top&&top<bounds.bottom-area.top)rightEdge=bounds.left-area.left-8
 }
 const reach=installed?180:64,leftSpace=point.x-12,rightSpace=rightEdge-point.x
 return rightSpace<reach&&leftSpace>rightSpace||point.x>width*.55&&leftSpace>=reach
})
const equipped = computed(()=>!retreating.value&&activeTool.value!==null && ['gate','rake','scraper'].includes(activeTool.value))
const workHint = computed(()=>stage.value===0?'向上拖动，提起闸板':stage.value===1?'按住来回耙松盐泥':'按住来回刮拢盐晶')
const stageDone = computed(()=>completed[stage.value])
const canUseTools = computed(()=>!stageDone.value&&!retreating.value&&expectedTools.value.length>0&&(stage.value!==3||!filled.value)&&!(stage.value===1&&raked.value>=1))
const brineStep = computed(()=>filter.value<.5?'装入盐泥':compacted.value<1?'压实盐泥':filter.value<1?'浇淋过滤':settled.value<1?'静置澄清':'卤水已澄清')
const brineInstruction = computed(()=>filter.value<.5?'过滤池已预铺干茅草。先从盐泥田舀取晒好的盐泥，倒在草层上。':compacted.value<1?compacting.value?'正在把盐泥压实，留意泥面缓缓下降。压实后再浇淋海水。':'盐泥已装好。先把盐泥均匀压实，再从蓄海水池取水浇淋。':filter.value<1?'从蓄海水池取水，再均匀浇淋压实的盐泥，观察卤水流入下方池中。':settled.value<1?'浇淋已结束，静置卤水，让细泥沉底、上层逐渐澄清。此处加速示意等待到次晨。':'卤水已经静置澄清，可以舀取上层卤水，进入晒盐。')
const transferText = (id:ToolId) => cargo.value===id
 ? ({mud:'已装盐泥 · 倒入过滤池',seawater:'已取海水 · 浇淋盐泥',brine:'已取卤水 · 倒入浅石槽',salt:'已装盐晶 · 倒入盐筐'}[id as 'mud'|'seawater'|'brine'|'salt']||'')
 : ({mud:'空筐 · 先到盐泥田舀泥',seawater:'空桶 · 先到蓄海水池取水',brine:'空瓢 · 先到卤水池舀取',salt:'空铲 · 先到石槽内铲盐'}[id as 'mud'|'seawater'|'brine'|'salt']||'')
const transferInstruction = computed(()=>{
 if(toolAction.value==='scoop')return selectedTool.value==='salt'?'正在铲取槽内盐晶，装好后再送到盐筐。':'正在取料，装好后再送到下一处。'
 if(toolAction.value==='pour')return selectedTool.value==='seawater'?'正在浇淋过滤，观察卤水流入下方池中。':selectedTool.value==='salt'?'正在把盐晶倒入盐筐，倒完才完成收盐。':'正在倒入，留意器具中的材料逐渐减少。'
 const id=selectedTool.value||expectedTools.value[0]
 return id?transferText(id):brineInstruction.value
})
const sunshineLabel=(n:number)=>n<.9?'较弱':n>1.1?'较强':'中等'
const conditionLabel=(c:Conditions)=>`日照${sunshineLabel(c.sunshine)} · 风速 ${c.wind} m/s`
const colors=['#eeab70','#76c9e0','#bdadeb','#f0d57f','#92c5ae','#e89ca3']
const chartPath=(c:Conditions)=>sampleSeries(c).map((p,i)=>`${i?'L':'M'}${44+p.time/MAX_TIME*340},${174-p.crystals/INITIAL_SALT*142}`).join(' ')
const recordExists = computed(()=>records.value.some(r=>r.conditions.sunshine===conditions.sunshine&&r.conditions.wind===conditions.wind))
const comparison = computed(()=>{
 if(records.value.length<2)return '保留两组记录，每次只改变一个条件，再比较曲线。'
 const a=records.value[records.value.length-2]!,b=records.value[records.value.length-1]!
 const sunChanged=a.conditions.sunshine!==b.conditions.sunshine,windChanged=a.conditions.wind!==b.conditions.wind
 if(sunChanged&&windChanged)return '最近两组同时改变了日照和风速，可以比较综合效果，不能归因于单一条件。'
 if(!sunChanged&&!windChanged)return '最近两组条件相同，可以再改变一个条件。'
 const t1=simulate(a.conditions,MAX_TIME).firstCrystalTime,t2=simulate(b.conditions,MAX_TIME).firstCrystalTime
 return `最近两组只改变${sunChanged?'日照':'风速'}，首次析晶${t2<t1?'提前':'推迟'} ${Math.abs(t2-t1).toFixed(1)} 小时。初始含盐量相同，水分蒸干后都得到 ${INITIAL_SALT.toFixed(1)} kg 盐。`
})
function tell(message:string,kind='info') { clearTimeout(noticeTimer);notice.value=message;noticeKind.value=kind;noticeTimer=setTimeout(()=>notice.value='',6500) }
function syncScene(){scene?.update({stage:stage.value,gate:gate.value,ebb:ebb.value,raked:raked.value,drying:drying.value,filter:filter.value,compacted:compacted.value,settled:settled.value,filled:filled.value,water:reading.value.water,crystals:reading.value.crystals,gathered:gathered.value,collected:collected.value,sunshine:conditions.sunshine,wind:conditions.wind,working:pouring.value||!!gesture&&gesture.kind==='work',evaporating:running.value&&stage.value===3,activeTool:activeTool.value,transportTool:selectedTool.value,cargo:cargo.value,action:toolAction.value});if(scene)target.value=scene.getTarget()}
// Reframe only on a deliberate step/action transition, never on every update.
function focusOperation(){
 if(gesture)return
 syncScene()
 if(stage.value===1&&raked.value>=1&&drying.value<1){view.value='overview';scene?.setView('overview')}
 else{view.value='close';scene?.focusStage(stage.value)}
}
function mayObserve(){return !document.hidden&&!infoDialog.value?.open&&!reflectionDialog.value?.open&&!successDialog.value?.open}
function startCompacting(){
 if(!ready.value||stage.value!==2||filter.value<.5||compacted.value>=1||compacting.value||toolAction.value||!mayObserve())return
 cancelGesture();selectedTool.value=null;activeTool.value=null;compacting.value=true;lastUi=performance.now();focusOperation()
}
function stopPour(clearCargo=false){
 actionSerial++;clearTimeout(pourTimer)
 if(toolAction.value==='pour'&&selectedTool.value==='seawater'&&filter.value<1)filter.value=.5
 toolAction.value=null;pouring.value=false;if(clearCargo)cargo.value=null
}
function animateTransfer(id:ToolId,action:'scoop'|'pour'){
 stopPour();const serial=actionSerial,atStage=stage.value
 selectedTool.value=id;activeTool.value=id;toolAction.value=action;pouring.value=true;actionStartedAt=performance.now();focusOperation()
 const duration=action==='scoop'?900:id==='seawater'?7000:id==='salt'?2000:1200
 pourTimer=setTimeout(()=>{
  if(serial!==actionSerial||stage.value!==atStage)return
  toolAction.value=null;pouring.value=false
  if(action==='scoop'){cargo.value=id;focusOperation();return}
  cargo.value=null;selectedTool.value=null;activeTool.value=null
  if(id==='mud')filter.value=.5
  else if(id==='seawater'){filter.value=1;tell('浇淋结束。静置卤水，让细泥沉底；加速观察到次晨。')}
  else if(id==='brine')filled.value=true
  else if(id==='salt'){collected.value=1;finishStage()}
  focusOperation()
 },duration)
}
function finishStage(){
 if(completed[stage.value]||stage.value===2&&(filter.value<1||compacted.value<1||settled.value<1)||stage.value===4&&collected.value<1)return
 completed[stage.value]=true;furthest.value=Math.max(furthest.value,Math.min(4,stage.value+1));activeTool.value=null;selectedTool.value=null
 if(stage.value===4&&!successShown){successShown=true;nextTick(()=>successDialog.value?.showModal())}
 else if(stage.value<3)tell(`${STAGES[stage.value]!.title}完成，可以进入${STAGES[stage.value+1]!.title}。`,'success')
 syncScene()
}
function goToStep(i:number){
 if(i>furthest.value||i>0&&!completed[i-1])return
 if(i===stage.value){cancelGesture();focusOperation();return}
 cancelGesture();stopPour(true);running.value=false;stage.value=i as SaltStage;selectedTool.value=null;activeTool.value=completed[i]?null:builtInTool.value;explanationOpen.value=false;focusOperation()
}
function changeView(v:ViewMode){cancelGesture();view.value=v;scene?.setView(v)}
function pickTool(id:ToolId){
 if(retreating.value||toolAction.value||!expectedTools.value.includes(id))return false
 if(selectedTool.value!==id)cargo.value=null
 selectedTool.value=id;activeTool.value=id;syncScene();return true
}
function setSelected(id:ToolId){if(Date.now()<suppressedClickUntil||!pickTool(id))return;focusOperation()}
function useTool(id:ToolId){
 if(retreating.value||toolAction.value)return
 if(stageDone.value){tell('这道工序已完成，进入下一步继续。');return}
 if(stage.value===1&&raked.value>=1){tell('盐泥已耙松，正在加速观察日照下的失水过程。');return}
 if(!expectedTools.value.includes(id)){tell(stage.value===2?'先装泥、压实，再浇淋海水；静置澄清后才能取卤。':'这个器具暂时用不到，请按当前工序操作。','warn');return}
 if(id==='gate'||id==='rake'||id==='scraper'){activeTool.value=id;syncScene();return}
 animateTransfer(id,cargo.value===id?'pour':'scoop')
}
function validDrop(x:number,y:number){if(!host.value||!target.value.visible)return false;const r=host.value.getBoundingClientRect();return Math.hypot(x-r.left-target.value.x,y-r.top-target.value.y)<94}
function startToolDrag(e:PointerEvent,id:ToolId){
 if(e.button!==0||!ready.value||retreating.value||stageDone.value||toolAction.value||!expectedTools.value.includes(id))return
 cancelGesture();e.preventDefault();pickTool(id);scene?.stopFlight()
 const el=e.currentTarget as HTMLElement;el.setPointerCapture(e.pointerId)
 gesture={kind:'drag',pointer:e.pointerId,el,x:e.clientX,y:e.clientY,tool:id,distance:0};drag.value={id,x:e.clientX,y:e.clientY,valid:false};syncScene()
}
function startWork(e:PointerEvent){
 if(e.button!==0||retreating.value||!equipped.value||!activeTool.value||stageDone.value)return
 e.preventDefault();cancelGesture();const el=e.currentTarget as HTMLElement;el.setPointerCapture(e.pointerId)
 gesture={kind:'work',pointer:e.pointerId,el,x:e.clientX,y:e.clientY,tool:activeTool.value,distance:0};updateToolPointer(e.clientX,e.clientY,true);syncScene()
}
function updateToolPointer(x:number,y:number,active:boolean){const r=host.value?.getBoundingClientRect();return r?scene?.setToolPointer(x-r.left,y-r.top,active)||0:0}
function addWork(amount:number){
 if(retreating.value)return
 if(stage.value===0)gate.value=Math.min(1,gate.value+amount)
 else if(stage.value===1){
  const wasRaked=raked.value>=1;raked.value=Math.min(1,raked.value+amount)
  if(!wasRaked&&raked.value>=1){activeTool.value=null;selectedTool.value=null;notice.value='';cancelGesture();focusOperation()}
 }
 else if(stage.value===4&&gathered.value<1){
  gathered.value=Math.min(1,gathered.value+amount)
  if(gathered.value>=1){activeTool.value=null;selectedTool.value=null;cancelGesture();focusOperation();tell('盐晶已在槽内聚拢。接着用盐铲铲起，再倒入盐筐。')}
 }
 if(processProgress.value>=.999)finishStage();syncScene()
}
function movePointer(e:PointerEvent){
 if(!gesture||e.pointerId!==gesture.pointer)return;e.preventDefault()
 const g=gesture,dx=e.clientX-g.x,dy=e.clientY-g.y;g.distance+=Math.hypot(dx,dy)
 if(g.kind==='drag'){drag.value={id:g.tool,x:e.clientX,y:e.clientY,valid:validDrop(e.clientX,e.clientY)&&expectedTools.value.includes(g.tool)};updateToolPointer(e.clientX,e.clientY,true)}
 else {
  const worldTravel=updateToolPointer(e.clientX,e.clientY,true)
  addWork(g.tool==='gate'?Math.max(0,-dy)/130:worldTravel/(g.tool==='rake'?14:7))
  if(stageDone.value||g.tool==='rake'&&raked.value>=1||g.tool==='scraper'&&gathered.value>=1){suppressedClickUntil=Date.now()+350;cancelGesture();return}
 }
 g.x=e.clientX;g.y=e.clientY
}
function endPointer(e:PointerEvent){
 if(!gesture||e.pointerId!==gesture.pointer)return
 const g=gesture,shouldUse=g.kind==='drag'&&validDrop(e.clientX,e.clientY),isTap=g.distance<8
 // Pointer-up can carry a final position with no intervening move event.
 if(g.kind==='work')movePointer(e)
 suppressedClickUntil=Date.now()+350;cancelGesture()
 if(shouldUse)useTool(g.tool)
 else if(g.kind==='drag'){selectedTool.value=g.tool;if(isTap)focusOperation();else tell('还没有对准。拖到细线圈内，或点选器具后点击操作位置。','warn')}
}
function cancelGesture(){
 if(gesture){const g=gesture;gesture=null;if(g.el.hasPointerCapture(g.pointer))g.el.releasePointerCapture(g.pointer)}
 drag.value=null;scene?.setToolPointer(0,0,false);syncScene()
}
function keyboardWork(){if(retreating.value||!equipped.value||stageDone.value)return;if(stage.value===1)scene?.queueRakeStroke();addWork(.2)}
function targetClick(e:MouseEvent){if(toolAction.value)return;if(equipped.value){if(e.detail===0)keyboardWork()}else useTool(selectedTool.value||expectedTools.value[0]!)}
function changeConditions(patch:Partial<Conditions>){
 const changed=Object.entries(patch).some(([k,v])=>conditions[k as keyof Conditions]!==v);if(!changed)return
 Object.assign(conditions,patch);running.value=false;elapsed.value=0;completed[3]=false;completed[4]=false;furthest.value=3;gathered.value=0;collected.value=0;successShown=false
 if(stage.value===4)stage.value=3
 tell('条件已更新，当前晒盐计时归零，已保存的记录保留。');syncScene()
}
function toggleRun(){if(!filled.value){tell('先把卤水倒入石槽。');return}if(elapsed.value>=MAX_TIME){elapsed.value=0;completed[3]=false;completed[4]=false;furthest.value=3;gathered.value=0;collected.value=0;successShown=false}running.value=!running.value;lastUi=performance.now();syncScene()}
function seek(e:Event){running.value=false;elapsed.value=Math.max(0,Math.min(MAX_TIME,Number((e.target as HTMLInputElement).value)));completed[3]=false;completed[4]=false;furthest.value=3;gathered.value=0;collected.value=0;successShown=false;if(elapsed.value>=MAX_TIME)finishStage();syncScene()}
function newExperiment(){if(!completed[2]){tell('先完成纳潮、晒泥和制卤，再开展晒盐实验。');return}cancelGesture();stopPour(true);stage.value=3;furthest.value=3;filled.value=true;running.value=false;elapsed.value=0;gathered.value=0;collected.value=0;completed[3]=false;completed[4]=false;activeTool.value=null;selectedTool.value=null;successShown=false;recordsOpen.value=false;panelOpen.value=true;view.value='close';syncScene();scene?.focusStage(3)}
function resetProcess(){cancelGesture();stopPour(true);running.value=false;stage.value=0;furthest.value=0;completed.fill(false);gate.value=0;ebb.value=0;raked.value=0;drying.value=0;filter.value=0;compacted.value=0;compacting.value=false;settled.value=0;filled.value=false;gathered.value=0;collected.value=0;elapsed.value=0;activeTool.value='gate';selectedTool.value=null;successShown=false;recordsOpen.value=false;syncScene();view.value='overview';scene?.setView('overview');tell('工序已重新开始，实验记录仍保留。')}
function persist(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(records.value));storageNotice.value='记录保存在本机浏览器'}catch{storageNotice.value='浏览器无法保存，本次记录暂留在页面中；可导出图片。'}}
function saveRecord(){
 if(elapsed.value<MAX_TIME){tell('完成本轮观察后再保存完整曲线。');return}
 if(recordExists.value){tell('已有相同条件的记录，调整一个条件再比较。');return}
 if(records.value.length>=6){successDialog.value?.close();tell('最多保留 6 组，请先删除不需要的记录。','warn');recordsOpen.value=true;return}
 records.value.push({id:`salt-${Date.now()}-${experimentSerial.value}`,name:`实验 ${experimentSerial.value++}`,conditions:{...conditions},createdAt:new Date().toISOString()});persist();tell('已保存完整曲线，可打开实验记录进行比较。','success')
}
function removeRecord(id:string){records.value=records.value.filter(r=>r.id!==id);persist()}
function replay(record:ExperimentRecord){if(!completed[2]){Object.assign(conditions,record.conditions);recordsOpen.value=false;panelOpen.value=true;syncScene();tell(`已载入${record.name}的条件。先完成纳潮、晒泥和制卤，再开始晒盐。`);return}newExperiment();Object.assign(conditions,record.conditions);running.value=true;lastUi=performance.now();syncScene();tell(`正在复现${record.name}的条件。`)}
function openDialog(dialog?:HTMLDialogElement){cancelGesture();stopPour();running.value=false;syncScene();dialog?.showModal()}
function backdrop(e:MouseEvent){const d=e.currentTarget as HTMLDialogElement;if(e.target!==d)return;const b=d.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)d.close()}
function visibility(){lastUi=performance.now();if(document.hidden){running.value=false;cancelGesture();stopPour();syncScene()}}
async function exportRecords(){
 if(!records.value.length||exporting.value)return;exporting.value=true
 try{
 const canvas=document.createElement('canvas');canvas.width=1400;canvas.height=1080;const c=canvas.getContext('2d')!;c.fillStyle='#102937';c.fillRect(0,0,1400,1080)
 const text=(s:string,x:number,y:number,size=24,color='#e9f2f8')=>{c.font=`${size>=30?'600 ':''}${size}px "Microsoft YaHei",sans-serif`;c.fillStyle=color;c.fillText(s,x,y)}
 text('模拟古法晒盐 · 实验记录',64,72,38);text(`相同初始卤水 10 kg · 含盐 ${INITIAL_SALT} kg · 加速教学模型`,64,116,22,'#a7bdcc')
 const gx=100,gy=480,gw=1180,gh=280;c.strokeStyle='#3c5363';c.lineWidth=1
 for(let i=0;i<=4;i++){const y=gy-i/4*gh;c.beginPath();c.moveTo(gx,y);c.lineTo(gx+gw,y);c.stroke();text((i*.5).toFixed(1),48,y+8,20,'#a7bdcc')}
 for(let i=0;i<=6;i++){const x=gx+i/6*gw;text(String(i*6),x-8,gy+30,20,'#a7bdcc')}
 text('析出盐晶 / kg',64,166,22);text('累计曝晒时间 / h',1150,540,20,'#a7bdcc')
 records.value.forEach((r,i)=>{c.strokeStyle=colors[i]!;c.lineWidth=4;c.beginPath();sampleSeries(r.conditions).forEach((p,j)=>{const x=gx+p.time/MAX_TIME*gw,y=gy-p.crystals/INITIAL_SALT*gh;j?c.lineTo(x,y):c.moveTo(x,y)});c.stroke();const result=simulate(r.conditions,MAX_TIME);text(`${r.name}   ${conditionLabel(r.conditions)}   首次析晶 ${result.firstCrystalTime.toFixed(1)} h   蒸干 ${result.dryTime.toFixed(1)} h`,64,600+i*53,23,colors[i])})
 text('保持初始含盐量不变：蒸发改变结晶速度，不会凭空增加盐。',64,970,24);text('教材：上海版五四学制地理七上 p89。速率与时长为教学示意，不是盐场实测值。',64,1020,20,'#a7bdcc')
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('图片生成失败')),'image/png'));const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='模拟古法晒盐-实验记录.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);tell('实验记录图片已导出。','success')
 }catch{tell('导出失败，请稍后重试。','warn')}finally{exporting.value=false}
}
onMounted(()=>{
 try{records.value=validRecords(JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]'));experimentSerial.value=Math.max(0,...records.value.map(r=>Number(r.name.replace(/\D/g,''))||0))+1}catch{storageNotice.value='未能读取本机记录，本次可继续实验并导出图片。'}
 try{scene=createSaltScene(host.value!);syncScene();ready.value=true}catch(e){console.error(e);error.value='三维场景未能启动，请确认浏览器启用了硬件加速后刷新。'}
 const tick=(now:number)=>{
  if(now-lastUi>70){
   const dt=Math.min(.25,(now-lastUi)/1000)
   const observing=mayObserve()
   if(observing&&stage.value===1){
    if(ebb.value<1){ebb.value=Math.min(1,ebb.value+dt/6);if(ebb.value>=1)focusOperation()}
    else if(raked.value>=1&&drying.value<1){
     drying.value=Math.min(1,drying.value+dt/14)
     if(drying.value>=1)finishStage()
    }
   }
   if(observing&&stage.value===2){
    if(compacting.value&&compacted.value<1){
     compacted.value=Math.min(1,compacted.value+dt/1.6)
     if(compacted.value>=1){compacting.value=false;focusOperation();tell('盐泥已压实。现在到蓄海水池取水，再浇淋盐泥。','success')}
    }
    if(filter.value>=1&&compacted.value>=1&&settled.value<1){
     settled.value=Math.min(1,settled.value+dt/4)
     if(settled.value>=1)finishStage()
    }
   }
   if(toolAction.value==='pour'&&selectedTool.value==='seawater'){
    const flow=Math.max(0,Math.min(1,(now-actionStartedAt-1200)/5800));filter.value=.5+flow*.499
   }
   if(observing&&running.value&&stage.value===3&&filled.value){
    elapsed.value=Math.min(MAX_TIME,elapsed.value+dt*.8*speed.value)
    if(elapsed.value>=MAX_TIME){running.value=false;finishStage();tell('本轮观察完成，可保存曲线，再刮拢盐晶、铲入盐筐。','success')}
   }
   lastUi=now;syncScene()
  }
  raf=requestAnimationFrame(tick)
 }
 lastUi=performance.now();raf=requestAnimationFrame(tick)
 window.addEventListener('pointermove',movePointer,{passive:false});window.addEventListener('pointerup',endPointer);window.addEventListener('pointercancel',cancelGesture);window.addEventListener('blur',cancelGesture);window.addEventListener('resize',cancelGesture);document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(()=>{cancelAnimationFrame(raf);cancelGesture();stopPour();clearTimeout(noticeTimer);scene?.dispose();window.removeEventListener('pointermove',movePointer);window.removeEventListener('pointerup',endPointer);window.removeEventListener('pointercancel',cancelGesture);window.removeEventListener('blur',cancelGesture);window.removeEventListener('resize',cancelGesture);document.removeEventListener('visibilitychange',visibility)})
</script>

<template>
 <main class="ss-page" :class="{'ss-panel-hidden':!panelOpen,'ss-records-open':recordsOpen}">
  <div ref="host" class="ss-scene" aria-label="可旋转的儋州古法晒盐三维盐田"></div>
  <div class="ss-vignette" aria-hidden="true"></div>
  <header class="ss-header">
   <div class="ss-brand"><img src="https://jingan-deploy-test.oss-cn-shanghai.aliyuncs.com/geo/image/logo01.png" alt="智地有申" draggable="false" /></div>
   <div class="ss-title"><p>海南 · 儋州 <span>传统海盐工艺</span></p><h1>模拟古法晒盐</h1></div>
   <div class="ss-header-actions">
    <button class="ss-icon-button" title="重新开始工序，保留记录" aria-label="重新开始工序，保留记录" @click="resetProcess"><Icon name="reset" /></button>
    <button class="ss-icon-button" title="教材说明" aria-label="教材说明" @click="openDialog(infoDialog)"><Icon name="info" /></button>
    <button class="ss-panel-toggle" :aria-expanded="panelOpen" aria-controls="salt-work-panel" @click="panelOpen=!panelOpen;recordsOpen=false"><Icon name="panel" /><span>{{panelOpen?'收起操作':'展开操作'}}</span></button>
   </div>
  </header>

  <nav class="ss-process-rail" aria-label="晒盐工序">
   <div class="ss-rail-caption">从海水到盐晶</div>
   <button v-for="(s,i) in STAGES" :key="s.title" class="ss-process-step" :class="{active:stage===i,done:completed[i]}" :disabled="i>furthest" :aria-current="stage===i?'step':undefined" :title="i>furthest?'先完成上一道工序':`观察${s.title}`" @click="goToStep(i)">
    <span class="ss-step-number"><Icon v-if="completed[i]" name="check" :size="17"/><template v-else>{{String(i+1).padStart(2,'0')}}</template></span>
    <span class="ss-step-text"><strong>{{s.title}}</strong><small>{{['引海水入田','翻晒盐泥','浸淋取卤','蒸发结晶','刮拢装筐'][i]}}</small></span><Icon class="ss-step-arrow" name="chevron" :size="15" />
   </button>
   <div class="ss-rail-foot"><span>{{completed.filter(Boolean).length}} / 5</span><small>工序完成</small></div>
  </nav>

  <div v-if="!ready&&!error" class="ss-loading" role="status"><span></span>正在准备海岸盐田</div>
  <div v-if="error" class="ss-error" role="alert">{{error}}</div>

  <div class="ss-scene-interaction" @contextmenu.prevent @selectstart.prevent @dragstart.prevent>
   <button v-if="ready&&target.visible&&canUseTools" :key="stage + (builtInTool || expectedTools[0] || '')" class="ss-target" :class="{equipped,valid:drag?.valid,invalid:drag&&!drag.valid,selected:selectedTool,'ss-target-installed':builtInTool,'ss-target-flip':targetFlipped}" :style="{left:`${target.x}px`,top:`${target.y}px`}" :disabled="!!toolAction" :aria-busy="!!toolAction" :aria-label="equipped?`${workHint}，按回车可逐次操作`:transferInstruction" @pointerdown.stop="startWork" @click="targetClick" @keydown.space.prevent="equipped?keyboardWork():useTool(selectedTool||expectedTools[0]!)">
    <span class="ss-target-outline" aria-hidden="true"></span>
    <span v-if="builtInTool" class="ss-target-cue" aria-hidden="true">{{stage===0?'↑ 向上提闸':stage===1?'↔ 来回耙松':'↔ 来回刮拢'}}</span>
    <span v-if="!builtInTool" class="ss-target-ring" aria-hidden="true"><Icon :name="drag?.valid?'check':selectedTool||expectedTools[0]||'hand'" :size="17" /></span>
   </button>
  </div>
  <div v-if="drag" class="ss-drag-ghost" :class="{valid:drag.valid}" :style="{left:`${drag.x}px`,top:`${drag.y}px`}"><Icon :name="drag.id" :size="32"/><span>{{TOOLS[drag.id].name}}</span></div>

  <aside v-if="panelOpen&&!recordsOpen" ref="workPanel" id="salt-work-panel" class="ss-work-panel ss-glass" aria-label="当前工序操作">
   <div class="ss-panel-heading"><span class="ss-eyebrow">工序 {{String(stage+1).padStart(2,'0')}}</span><span class="ss-state-tag">{{stageDone?'已完成':retreating?'退潮中':mudDrying?'加速观察':stage===2?compacting?'压实中':brineStep:stage===3&&filled?running?'观察中':'准备观察':'动手操作'}}</span></div>
   <h2>{{retreating?'等待退潮，露出湿泥':stage===1&&raked>=1?dryingSky.label:['开启海水的旅程','晒去水分，留下盐分','从盐泥中取得浓卤','等一朵盐晶出现','收获自己的海盐'][stage]}}</h2>
   <p class="ss-instruction">{{retreating?'海面正在下降，田中表层海水沿水道回流入海。湿泥中仍留有含盐水。':mudDrying?'加速观察两三天：日落、月升，再迎来白天，盐泥逐渐变干。':stage===1&&stageDone?'晒泥已完成。盐分留在泥中，可以取盐泥制卤。':stage===2?brineInstruction:stage===3&&filled?'保持卤水起点相同，改变一个条件，看看盐晶什么时候出现。':stage===4&&gathered>=1&&!stageDone?'盐晶已在石槽内聚拢。用盐铲从槽内铲起，再送到盐筐上方倒入。':stageData.description}}</p>
   <p v-if="retreating" class="ss-small ss-touch-note" role="status">退潮过程已加速示意；退水结束后，再用木耙翻晒盐泥。</p>
   <p v-if="mudDrying" class="ss-small ss-touch-note">日月更替为时间推移示意，水分逐渐散失。</p>

   <template v-if="canUseTools">
    <div v-if="!builtInTool" class="ss-section-label"><span>{{stage===4?'装盐器具':'取料器具'}}</span><small>{{toolAction?'操作中':cargo?'已取料':stage===4?'先铲起，再装筐':'先取料，再倒入'}}</small></div>
    <div v-if="!builtInTool" class="ss-tools">
     <button v-for="id in stageTools" :key="id" class="ss-tool" :class="{selected:selectedTool===id||activeTool===id,used:id==='mud'&&filter>=.5}" :disabled="!ready||!!toolAction||!expectedTools.includes(id)" :aria-pressed="selectedTool===id||activeTool===id" @pointerdown="startToolDrag($event,id)" @click="setSelected(id)" @keydown.enter.prevent="setSelected(id)" @keydown.space.prevent="setSelected(id)">
      <span class="ss-tool-art"><Icon :name="id" :size="36"/></span><span><strong>{{TOOLS[id].name}}</strong><small>{{id==='mud'&&filter>=.5?'盐泥已装入过滤池':transferText(id)}}</small></span><Icon name="hand" :size="16" />
     </button>
    </div>
    <button v-if="equipped" class="ss-secondary ss-wide" @click="keyboardWork"><Icon name="hand" :size="17"/>{{stage===0?'提闸一段':stage===1?'耙松一片盐泥':'刮拢一部分盐晶'}}</button>
    <p class="ss-small ss-touch-note">{{builtInTool?`${workHint}。直接按住场景中的${TOOLS[builtInTool].name}操作，也可使用上面的按钮。`:transferInstruction}}</p>
    <p v-if="!builtInTool&&!toolAction" class="ss-small ss-touch-note">拖动器具到对应位置，或点击场景中的小图标完成当前动作。</p>
   </template>

   <template v-if="stage===2&&!stageDone&&filter>=.5&&compacted<1">
    <button class="ss-primary ss-wide" :disabled="!ready||compacting" :aria-busy="compacting" @click="startCompacting"><Icon name="hand" :size="18"/>{{compacting?'正在压实盐泥…':'压实盐泥'}}</button>
    <p class="ss-small ss-touch-note">将传统的夯填、踩实简化为一次操作。泥面压实后，才能开始浇淋。</p>
   </template>
   <p v-if="stage===2&&filter>=1&&settled<1" class="ss-small ss-touch-note" role="status">静置澄清中 · 加速到次晨；细泥沉降后再取上层卤水。</p>

   <template v-if="stage===3&&filled">
    <div class="ss-condition-label"><Icon name="sun" :size="18"/><span>日照强度</span><b>{{sunshineLabel(conditions.sunshine)}}</b></div>
    <div class="ss-segments"><button v-for="s in [{v:.65,t:'较弱'},{v:1,t:'中等'},{v:1.35,t:'较强'}]" :key="s.v" :class="{active:conditions.sunshine===s.v}" :aria-pressed="conditions.sunshine===s.v" @click="changeConditions({sunshine:s.v})">{{s.t}}</button></div>
    <label class="ss-condition-label" for="salt-wind"><Icon name="wind" :size="18"/><span>风速</span><b>{{conditions.wind}} <small>m/s</small></b></label>
    <input id="salt-wind" class="ss-range" type="range" min="0" max="6" step="1" :value="conditions.wind" @input="changeConditions({wind:Number(($event.target as HTMLInputElement).value)})" />
    <div class="ss-range-labels"><span>静风</span><span>较大风速</span></div>
    <div class="ss-fixed-conditions"><Icon name="drop" :size="17"/><span>初始卤水 <b>10 kg</b> · 含盐 <b>{{INITIAL_SALT}} kg</b><small>近似恒温，初始条件始终相同</small></span></div>
    <div class="ss-readings"><div><small>剩余水</small><strong>{{reading.water.toFixed(2)}}<em>kg</em></strong></div><div><small>已析出盐晶</small><strong>{{reading.crystals.toFixed(2)}}<em>kg</em></strong></div><div class="ss-reading-wide"><small>卤水含盐质量分数</small><strong>{{reading.water<.001?'—':reading.concentration.toFixed(1)+'%'}}<em v-if="reading.water<.001">水已蒸干</em></strong></div></div>
    <button class="ss-secondary ss-wide" :disabled="elapsed<MAX_TIME||recordExists" @click="saveRecord"><Icon name="save" :size="17"/>{{recordExists?'该条件已记录':'保存本次实验'}}</button>
   </template>

   <div v-if="stageDone" class="ss-completed"><Icon name="check" :size="21"/><span>{{stage===3?'观察完成，盐晶已析出':stage===4?'海盐已经收进盐筐':'这道工序完成了'}}</span></div>
   <div v-if="stage!==3||!filled" class="ss-task-progress"><div><span>{{stageDone?'已完成':retreating?'退潮进度':stage===2?brineStep:stage===4?gathered<1?'刮拢盐晶':'铲盐装筐':'操作进度'}}</span><b>{{Math.round(processProgress*100)}}%</b></div><span><i :style="{width:`${processProgress*100}%`}"></i></span></div>
   <button v-if="stageDone&&stage<4" class="ss-primary ss-wide" @click="goToStep(stage+1)">进入{{STAGES[stage+1]!.title}}<Icon name="arrow" :size="18"/></button>
   <button v-if="stage===4&&stageDone" class="ss-primary ss-wide" @click="newExperiment">改变条件，再晒一次<Icon name="arrow" :size="18"/></button>
   <details class="ss-why" :open="explanationOpen" @toggle="explanationOpen=($event.target as HTMLDetailsElement).open"><summary>为什么要这样做？<Icon name="info" :size="15"/></summary><p>{{stageData.why}}</p></details>
  </aside>

  <aside v-if="recordsOpen" ref="recordPanel" class="ss-record-panel ss-glass" aria-label="实验记录与对比">
   <div class="ss-record-heading"><div><span class="ss-eyebrow">实验手记</span><h2>同一起点，不同速度</h2></div><button class="ss-icon-button" aria-label="关闭实验记录" @click="recordsOpen=false"><Icon name="close"/></button></div>
   <p class="ss-small">相同的初始卤水与含盐量，比较盐晶析出的过程。</p>
   <div v-if="!records.length" class="ss-empty"><Icon name="chart" :size="42"/><strong>还没有实验记录</strong><p>完成一轮晒盐，点击“保存本次实验”，曲线会出现在这里。</p><button class="ss-secondary" @click="recordsOpen=false;panelOpen=true">返回操作</button></div>
   <template v-else>
    <div class="ss-chart-heading"><span>析出盐晶 / kg</span><small>0–{{MAX_TIME}} 小时</small></div>
    <svg class="ss-chart" viewBox="0 0 408 208" role="img" aria-label="各次实验的盐晶析出量随时间变化的对比折线图">
     <g v-for="n in 5" :key="n"><line x1="44" x2="384" :y1="174-(n-1)*35.5" :y2="174-(n-1)*35.5"/><text x="32" :y="178-(n-1)*35.5" text-anchor="end">{{((n-1)*.5).toFixed(1)}}</text></g>
     <text v-for="n in 7" :key="n" :x="44+(n-1)*340/6" y="197" text-anchor="middle">{{(n-1)*6}}</text>
     <path v-for="(r,i) in records" :key="r.id" :d="chartPath(r.conditions)" :stroke="colors[i]" fill="none" stroke-width="2.8"/>
    </svg>
    <div class="ss-record-list"><article v-for="(r,i) in records" :key="r.id" class="ss-record"><span class="ss-record-dot" :style="{background:colors[i]}"></span><div><strong>{{r.name}}</strong><p>{{conditionLabel(r.conditions)}}</p><small>首次析晶 {{simulate(r.conditions,MAX_TIME).firstCrystalTime.toFixed(1)}} h</small></div><button class="ss-icon-button" :aria-label="`复现${r.name}`" :title="`复现${r.name}`" @click="replay(r)"><Icon name="play" :size="16"/></button><button class="ss-icon-button" :aria-label="`删除${r.name}`" :title="`删除${r.name}`" @click="removeRecord(r.id)"><Icon name="trash" :size="16"/></button></article></div>
    <p class="ss-comparison">{{comparison}}</p>
    <div class="ss-record-actions"><button class="ss-primary" :disabled="exporting" @click="exportRecords"><Icon name="download" :size="17"/>{{exporting?'正在导出':'导出记录图片'}}</button><button v-if="furthest>=3" class="ss-secondary" @click="newExperiment">再做一组</button></div>
   </template><small class="ss-storage">{{storageNotice}}</small>
  </aside>

  <div class="ss-view-dock ss-glass" aria-label="场景视角"><button v-for="v in [{id:'overview' as ViewMode,name:'全景',icon:'box'},{id:'top' as ViewMode,name:'俯视',icon:'top'},{id:'close' as ViewMode,name:'工序特写',icon:'focus'}]" :key="v.id" :aria-label="v.name" :title="v.name" :class="{active:view===v.id}" :aria-pressed="view===v.id" @click="changeView(v.id)"><Icon :name="v.icon" :size="18"/><span>{{v.name}}</span></button></div>
  <div v-if="stage===3&&filled" class="ss-playback ss-glass">
   <div class="ss-playback-main"><button class="ss-play-button" :aria-label="running?'暂停观察':elapsed>=MAX_TIME?'重新观察':'开始观察'" @click="toggleRun"><Icon :name="running?'pause':'play'" :size="23"/></button><div><strong>{{elapsed>=MAX_TIME?'观察完成':running?'正在晒盐':'观察结晶过程'}}</strong><span>累计曝晒时间 <b>{{elapsed.toFixed(1)}}</b> / {{MAX_TIME}} h</span></div><button class="ss-speed" :aria-label="`播放速度${speed}倍，点击切换`" @click="speed=speed===1?2:1">{{speed}}×</button></div>
   <input class="ss-range" type="range" aria-label="累计曝晒时间" min="0" :max="MAX_TIME" step=".1" :value="elapsed" @input="seek"/><small>加速演示 · 时间与速率均为教学示意</small>
  </div>

  <div class="ss-bottom-actions"><button class="ss-record-toggle ss-glass" :aria-expanded="recordsOpen" @click="recordsOpen=!recordsOpen"><Icon name="chart"/><span>实验记录</span><b>{{records.length}}</b></button><button class="ss-reflection-button ss-glass" title="探究与参考回答" aria-label="探究与参考回答" @click="openDialog(reflectionDialog)"><Icon name="book"/></button></div>
  <div v-if="notice" class="ss-notice" :class="noticeKind" role="status"><Icon :name="noticeKind==='success'?'check':'info'" :size="18"/><span>{{notice}}</span><button aria-label="关闭提示" @click="notice=''">×</button></div>

  <dialog ref="infoDialog" class="ss-dialog" aria-labelledby="salt-info-title" @click="backdrop"><button class="ss-dialog-close ss-icon-button" aria-label="关闭教材说明" @click="infoDialog?.close()"><Icon name="close"/></button><span class="ss-eyebrow">教材说明</span><h2 id="salt-info-title">把古法工艺，变成一次实验</h2><p>{{TEXTBOOK_NOTE}}</p><h3>教材中的任务</h3><p>参照海南儋州古法晒盐，设计仪器、材料、步骤、观察记录与安全注意事项，开展模拟实验，讨论晒盐与哪些地理条件有关。</p><ol><li v-for="s in STAGES" :key="s.title"><b>{{s.title}}</b>：{{s.why}}</li></ol><h3>本课件的实验约定</h3><p>{{MODEL_NOTE}}</p><p v-for="s in SOURCE_TEXT" :key="s">{{s}}</p><p>实物实验请在教师指导下进行，避免接触不明来源的海水和泥土；模拟所得盐不可直接食用。</p><h3>资料来源</h3><ul class="ss-sources"><li v-for="source in SOURCES" :key="source.url"><a :href="source.url" target="_blank" rel="noopener noreferrer">{{source.name}}<span class="ss-source-new-tab">（新窗口）</span></a></li></ul><button class="ss-primary" @click="infoDialog?.close()">开始动手</button></dialog>
  <dialog ref="successDialog" class="ss-dialog ss-success-dialog" aria-labelledby="salt-success-title" @click="backdrop"><button class="ss-dialog-close ss-icon-button" aria-label="关闭完成提示" @click="successDialog?.close()"><Icon name="close"/></button><div class="ss-success-mark"><Icon name="crystal" :size="48"/></div><span class="ss-eyebrow">五道工序，亲手完成</span><h2 id="salt-success-title">你的第一筐海盐</h2><p>你完成了纳潮、晒泥、制卤、晒盐和收盐。<br/>水逐渐离开，盐留在了盐筐里。</p><div class="ss-success-result"><strong>{{INITIAL_SALT.toFixed(1)}}<small>kg</small></strong><span>本轮模型的收盐量</span></div><p class="ss-small">换一种日照或风速，再比较出现盐晶的时间。</p><div class="ss-dialog-actions"><button class="ss-secondary" :disabled="recordExists" @click="saveRecord">{{recordExists?'该条件已记录':'保存本次记录'}}</button><button class="ss-primary" @click="successDialog?.close();newExperiment()">再做一组实验</button></div></dialog>
  <dialog ref="reflectionDialog" class="ss-dialog" aria-labelledby="salt-reflect-title" @click="backdrop"><button class="ss-dialog-close ss-icon-button" aria-label="关闭探究问题" @click="reflectionDialog?.close()"><Icon name="close"/></button><span class="ss-eyebrow">探究与交流</span><h2 id="salt-reflect-title">这一筐盐，告诉了我们什么？</h2><details v-for="r in REFLECTIONS" :key="r.question" class="ss-reflection"><summary>{{r.question}}</summary><p>{{r.answer}}</p></details><p class="ss-small">先根据自己的操作和曲线说出理由，再展开参考回答。</p></dialog>
 </main>
</template>
