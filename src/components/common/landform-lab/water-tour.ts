import {computed,nextTick,onMounted,onUnmounted,reactive,ref,shallowRef,watch} from 'vue'
import {useGuidePosition} from './guidePosition'
import {mountWater,stackedWaterLayout,type Label} from './water-stage'
import type {WaterScene,SurveyQuestion,WaterState} from './water-types'

type Setting={source:number;condition:number}
export function useWaterTour(id:string,create:()=>WaterScene,tasks:SurveyQuestion[],initialSource:number){
  const host=ref<HTMLElement>(),help=ref<HTMLDialogElement>(),failed=ref(false)
  const panel=ref(true),folded=ref(false),guideCard=useGuidePosition(panel,92,150,stackedWaterLayout)
  const inset=ref(115)
  let narrow:MediaQueryList|undefined
  function sizePanel(){inset.value=narrow?.matches?150:115}
  function rewindCards(){
    nextTick(()=>host.value?.parentElement?.querySelectorAll('.ws-story,.feature-card-content')
      .forEach(el=>{el.scrollTop=0}))
  }
  const labels=shallowRef<Label[]>([])
  const playing=ref(false),speed=ref(1),tab=ref(0),question=ref(0),answer=ref(-1)
  const task=computed(()=>tasks[question.value]!)
  const locked=computed(()=>tab.value===2&&answer.value<0)
  const defaults=():WaterState=>({built:true,journey:undefined,excavation:undefined,stage:0,progress:0,view:0,source:initialSource,condition:1,detail:true,motion:true,labels:true})
  const s=reactive(defaults())
  const reference=ref<Setting>(),persisted=ref(true)
  const key='zdys:'+id+':pair-v1'
  let scene:ReturnType<typeof mountWater>|undefined,prior:WaterState|undefined
  // 播放时累计不足一格的时间。讲解、模型和手动拖动都按千分刻度取样。
  let elapsed=0
  function seek(progress:number){
    elapsed=Math.max(0,Math.min(1,progress))
    const tick=Math.floor(elapsed*1000+1e-9)
    s.progress=tick/1000
    s.stage=Math.min(4,Math.floor(tick/200))
    if(s.journey!==undefined)s.journey=s.progress
    if(s.excavation!==undefined)s.excavation=s.progress
  }
  function move(progress:number){playing.value=false;seek(progress)}
  // 原理演示用同一条进度轴。退出还原原来的观察位置，保留学生刚修改的水源和坡度。
  // 施工采用有水的标准剖面，结束后恢复进入前的实验条件。
  let experiment:Setting|undefined
  let panelBeforeTrace:boolean|undefined
  let previous:Pick<WaterState,'progress'|'stage'|'view'|'motion'|'labels'|'detail'>|undefined
  function exitJourney(){
    if(!previous)return
    playing.value=false
    Object.assign(s,previous,experiment,{journey:undefined,excavation:undefined})
    experiment=undefined
    previous=undefined
    if(panelBeforeTrace!==undefined)panel.value=panelBeforeTrace
    panelBeforeTrace=undefined
    scene?.refocus()
  }
  function traceWater(){demonstrate('journey')}
  function excavate(){demonstrate('excavation')}
  // 直接看横掘、从头看施工共用一条时间轴，重播时不覆盖原实验条件。
  function showConstruction(start:number){
    if(s.excavation===undefined)excavate()
    seek(start);playing.value=true;scene?.refocus();rewindCards()
  }
  function demonstrate(mode:'journey'|'excavation'){
    if(s[mode]!==undefined){exitJourney();rewindCards();return}
    if(!previous){
      const {progress,stage,view,motion,labels,detail}=s
      previous={progress,stage,view,motion,labels,detail}
      // 仅小屏进入演示时让出剖面，缩放窗口不改用户的开关。
      if(narrow?.matches){panelBeforeTrace=panel.value;panel.value=false}
    }
    if(mode==='excavation'){
      experiment={source:s.source,condition:s.condition}
      s.source=1
      s.condition=1
    }else if(experiment){
      // 施工直接切换水滴时也要结束标准工况，之后的手动调整才不会在退出时丢失。
      Object.assign(s,experiment)
      experiment=undefined
    }
    Object.assign(s,{journey:undefined,excavation:undefined,view:0,labels:true,detail:true,motion:true})
    s[mode]=0
    seek(0);scene?.refocus();playing.value=true
    rewindCards()
  }
  function view(index:number){exitJourney();s.view=index;scene?.refocus()}
  function focus(i:number){
    if(s.excavation!==undefined){move([.125,.345,.51,.713,1][i]!);scene?.refocus();return}
    if(s.journey!==undefined){move([.125,.36,.52,.78,1][i]!);scene?.refocus();return}
    move(i/5);view(2)
  }
  function play(){
    if(!playing.value){
      if(s.progress>=1)seek(0)
      else elapsed=s.progress
      s.motion=true
      if(!previous)view(2)
      else scene?.refocus()
    }
    playing.value=!playing.value
  }
  function scenario(built:boolean){
    if(!built&&previous){
      // 切换有无工程时以眼前的剖面水位为准，不能悄悄换回进入演示前的低水位。
      const {source,condition,detail}=s
      exitJourney()
      Object.assign(s,{source,condition,detail,view:0})
    }
    playing.value=false
    s.built=built
  }
  function save(clear=false){
    if(!s.built)return
    reference.value=clear?undefined:{source:s.source,condition:s.condition}
    try{
      if(clear)localStorage.removeItem(key)
      else localStorage.setItem(key,JSON.stringify(reference.value))
      persisted.value=true
    }catch{persisted.value=false}
    playing.value=false
    tab.value=1;folded.value=false;panel.value=true
    rewindCards()
    if(!clear)showResult('.ws-compare')
  }
  // 让小屏上的保存结果和作答反馈进入卡片可视区，页面与场景保持原位。
  function showResult(selector:string){
    nextTick(()=>{
      const box=host.value?.parentElement?.querySelector('.feature-card-content')
      const rows=box?.querySelectorAll(selector)
      if(!box||!rows?.length)return
      const outer=box.getBoundingClientRect(),first=rows[0]!.getBoundingClientRect()
      const bottom=rows[rows.length-1]!.getBoundingClientRect().bottom
      if(bottom>outer.bottom)box.scrollTop+=Math.min(first.top-outer.top,bottom-outer.bottom+6)
    })
  }
  function apply([source,condition,stage]:[number,number,number]){
    s.built=true;s.source=source;s.condition=condition;s.detail=s.motion=true
    focus(stage)
  }
  function ask(i:number){
    question.value=i;answer.value=-1;apply(task.value.before)
    rewindCards()
  }
  function reveal(i:number){
    answer.value=i;apply(task.value.after)
    showResult('.ws-feedback')
  }
  function switchTab(i:number){
    if(i===tab.value)return
    exitJourney()
    playing.value=false
    if(i===2){prior={...s};ask(question.value)}
    else if(prior){Object.assign(s,prior);scene?.refocus();prior=undefined}
    tab.value=i
    rewindCards()
  }
  function reset(){
    prior=undefined;previous=undefined;experiment=undefined;panelBeforeTrace=undefined;playing.value=false;question.value=tab.value=0;answer.value=-1
    speed.value=1;folded.value=false;panel.value=true
    Object.assign(s,defaults());scene?.refocus();rewindCards()
  }
  function pause(){playing.value=false}
  function openHelp(){pause();help.value?.showModal()}
  watch(()=>s.stage,()=>{
    const card=host.value?.parentElement?.querySelector('.ws-story')
    if(card)card.scrollTop=0
  })
  watch([s,playing],()=>scene?.refresh(),{flush:'sync'})
  onMounted(()=>{
    narrow=window.matchMedia(stackedWaterLayout)
    narrow.addEventListener('change',sizePanel)
    sizePanel()
    try{
      const entry=JSON.parse(localStorage.getItem(key)||'null')
      if(entry&&[0,1,2].includes(entry.source)&&[0,1,2].includes(entry.condition))reference.value={source:entry.source,condition:entry.condition}
    }catch{persisted.value=false}
    try{
      scene=mountWater(host.value!,create(),()=>s,()=>playing.value,dt=>{
        // 横掘段用慢镜看清挥镐、落土与贯通，拖动时间轴时仍按剖面进度定位。
        const duration=s.excavation!==undefined?(s.stage===3?58:32):s.journey!==undefined?26:35
        seek(elapsed+dt*speed.value/duration)
        if(s.progress>=1)pause()
      },items=>{labels.value=items})
    }catch(error){failed.value=true;console.error(error)}
  })
  onUnmounted(()=>{narrow?.removeEventListener('change',sizePanel);scene?.dispose()})
  return {host,help,guideCard,inset,failed,labels,panel,folded,s,playing,speed,tab,question,answer,task,locked,
    persisted,reference,scenario,traceWater,excavate,showConstruction,play,move,view,focus,save,ask,reveal,switchTab,reset,openHelp}
}
