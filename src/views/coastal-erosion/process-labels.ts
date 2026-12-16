import {CLIFF_FAILURE,CLIFF_SETTLED,COLLAPSE,ARCH_SETTLED,STACK_FAILURE,STACK_SETTLED,cliffFace,cliffTop,headCenter,headTop,headWidth,roofWear,smooth,scarDepth,stackWear} from './model'

export interface ProcessLabel {id:string;text:string;point:[number,number,number];priority:number}
/** Keep only the mechanism happening at this dose; the remaining labels name landforms. */
type Point=[number,number,number]
export function coastalProcessLabels(e:number,side:number,seaLevel:number,waves:number,debris:Point,slab?:Point,column?:Point):ProcessLabel[]{
  if(waves===0)return []
  const items:ProcessLabel[]=[]
  if(e<CLIFF_FAILURE&&seaLevel> -3)items.push({id:'process-impact',text:'海浪冲击 · 携砾磨蚀',point:[cliffFace(3,-292,e)+5,Math.max(3,seaLevel+2),-292],priority:112})
  if(e>=.33&&e<CLIFF_FAILURE){
    const z=-270,h=cliffTop(z)
    items.push({id:'process-crack',text:'崖顶裂隙张开',point:[cliffFace(h,z,e)-scarDepth(z),h+2,z],priority:121})
  }
  if(slab&&e>=CLIFF_FAILURE&&e<CLIFF_SETTLED)items.push({id:'process-slab',text:'崖壁失稳 · 倾倒崩落',point:slab,priority:130})
  if(e>=CLIFF_SETTLED&&e<.95)items.push({id:'process-scar',text:'崖线向陆地退缩',point:[cliffFace(86,-270,e)+2,86,-270],priority:110})
  if(e<.12)items.push({id:'process-joint',text:'薄弱裂隙 · 易受侵蚀',point:[128,25,headCenter(128)+side*(headWidth(128)+2)],priority:120})
  if(e>=.12&&e<.69)items.push({id:'process-cavity',text:'沿裂隙向内扩大',point:[128,17,headCenter(128)+side*(headWidth(128)+2)],priority:120})
  if(e>=.69&&e<COLLAPSE)items.push({id:'process-roof',text:'拱顶变薄 · 支撑减弱',point:[128,headTop(128,headCenter(128))-roofWear(128)*smooth(.45,COLLAPSE,e)+2,headCenter(128)],priority:125})
  if(e>=COLLAPSE&&e<ARCH_SETTLED)items.push({id:'process-fall',text:'拱顶崩塌 · 岩块散落 ↓',point:debris,priority:130})
  if(e>=ARCH_SETTLED&&e<STACK_FAILURE&&seaLevel> -3)items.push({id:'process-base',text:'海浪掏蚀柱基',point:[208,5,headCenter(208)+side*(headWidth(208)-stackWear(208,5,e)-1)],priority:128})
  if(column&&e>=STACK_FAILURE&&e<STACK_SETTLED)items.push({id:'process-stack',text:'柱身破裂 · 向海倾倒',point:column,priority:130})
  return items
}
