import {computed,reactive,ref,shallowRef} from 'vue'
import {defaults,features,metrics,rainEnd,rainNow,sample,simulate,type Conditions,type Plan,type Hydro} from './hydrology'
import {costs,projects,upgrades,visits,type Upgrade} from './lesson'

export const budget=100
export const buildable=[...features,...upgrades]
type Project=typeof buildable[number]
type Design=Plan&Record<Upgrade,boolean>&{site:Conditions['site']}
type Weather=Omit<Conditions,Upgrade|'site'>
export const choices=[
  {key:'soil',title:'前期土壤',items:['干燥','适中','湿润']},
  {key:'hard',title:'原硬化率',items:['65%','88%','96%']},
  {key:'drain',title:'管网能力',items:['30','55','85']},
  {key:'tide',title:'江水潮位',items:['低潮','中潮','高潮']},
] as const
export const projectName=(k:Project)=>k in projects?projects[k as Upgrade]:visits.find(s=>s.key===k)!.name
function design(on=false):Design{
  const options=Object.fromEntries(buildable.map(k=>[k,on&&!(k in projects)])) as Record<Project,boolean>
  return {...options,site:defaults.site}
}
function climate():Weather{
  const {pattern,hard,drain,tide,soil,clog,worn}=defaults
  return {pattern,hard,drain,tide,soil,clog,worn}
}
function conditions(w:Weather,d:Design):Conditions{
  const c={...defaults,...w,site:d.site}
  for(const k of upgrades)c[k]=d[k]
  return c
}
export function spend(d:Design){return buildable.reduce((sum,k)=>sum+(d[k]?costs[k]:0),0)}

// 雨中和雨后各占半轴。跨日时压缩两段 23 小时的无雨期，曲线与镜头用同一时间映射。
export function clockAxis(w:Conditions){
  const end=rainEnd(w)
  const days=w.pattern===3
  const ticks=days?[0,300,400,700,800,1100,1200]:[0,600,1200]
  const minutes=days?[0,60,1440,1500,2880,2940,3000]:[0,end,end+60]
  function map(x:number,xs:number[],ys:number[]){
    let i=1
    while(i<xs.length-1&&x>xs[i]!)i++
    return ys[i-1]!+(x-xs[i-1]!)*(ys[i]!-ys[i-1]!)/(xs[i]!-xs[i-1]!)
  }
  const at=(t:number)=>Math.round(100*map(t,ticks,minutes))/100
  const x=(m:number)=>map(m,minutes,ticks)/5
  return {days,end,at,x,bands:days?[0,80,160]:[0],width:days?60:120}
}

export function experiment(){
  const standard=reactive(design(true)),proposal=reactive(design()),saved=shallowRef<Design>()
  const weather=reactive(climate())
  const tab=ref(0),tick=ref(450),enabled=ref(true),intensity=ref(60)
  const challenge=computed(()=>tab.value===3)
  const chosen=computed(()=>challenge.value?proposal:standard)
  const plan=computed(()=>Object.fromEntries(features.map(k=>[k,chosen.value[k]])) as Plan)
  const c=computed(()=>conditions(weather,chosen.value))
  const clock=computed(()=>clockAxis(c.value))
  const minute=computed(()=>clock.value.at(tick.value))
  const rain=computed(()=>enabled.value?intensity.value:0)
  const currentRain=computed(()=>rainNow(c.value,rain.value,minute.value))
  const active=computed(()=>buildable.filter(k=>chosen.value[k]).length)
  const preset=computed(()=>active.value===7&&features.every(k=>chosen.value[k]))
  const scheme=computed(()=>challenge.value?'规划方案':preset.value?'海绵城市':active.value?'组合改造':'改造前')
  const phase=computed(()=>!rain.value?'无降雨':!tick.value?'雨前':currentRain.value?'降雨中':
    minute.value>=clock.value.end?'雨后':'雨间')
  const stamp=computed(()=>clock.value.days?'第'+(1+Math.floor(minute.value/1440))+'天 '+Number((minute.value%1440).toFixed(1))+'分':minute.value+' 分钟')
  const series=computed(()=>simulate(plan.value,rain.value,c.value))
  const base=computed(()=>simulate(design(),rain.value,{...defaults,...weather}))
  const water=computed(()=>sample(series.value,minute.value))
  const before=computed(()=>sample(base.value,minute.value).streetCm)
  const result=computed(()=>metrics(series.value))
  const compare=computed(()=>metrics(saved.value?
    simulate(saved.value,rain.value,conditions(weather,saved.value)):base.value))
  const top=computed(()=>Math.max(2,Math.ceil(metrics(base.value).peakCm),Math.ceil(result.value.peakCm)))
  function chart(seq:Hydro[]){
    const axis=clock.value,scale=48/top.value
    const line:string[]=[]
    // 保留转折点和雨峰，长段无积水的间歇只绘制两端。
    for(let i=0;i<seq.length;i++){
      const cm=seq[i]!.streetCm
      if(i>0&&i+1<seq.length&&cm===seq[i-1]!.streetCm&&cm===seq[i+1]!.streetCm)continue
      line.push(axis.x(i).toFixed(2)+','+(54-cm*scale).toFixed(3))
    }
    return line.join(' ')
  }
  const oldLine=computed(()=>chart(base.value)),line=computed(()=>chart(series.value))
  const used=computed(()=>spend(proposal))
  function allowed(k:Project){return proposal[k]||used.value+costs[k]<=budget}
  function flip(k:Project){
    if(!challenge.value||allowed(k))chosen.value[k]=!chosen.value[k]
  }
  function save(){saved.value={...proposal}}
  function clear(){Object.assign(proposal,design())}
  function setPlan(on:boolean){Object.assign(standard,design(on))}
  function restore(){
    Object.assign(weather,climate());saved.value=undefined
    clear();setPlan(true);intensity.value=60;enabled.value=true;tab.value=0
  }
  return {weather,tab,challenge,chosen,plan,c,enabled,intensity,rain,currentRain,tick,clock,minute,active,
    preset,scheme,phase,stamp,water,before,result,compare,top,oldLine,line,used,saved,allowed,flip,save,clear,setPlan,restore}
}
