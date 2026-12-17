import {COLLAPSE,STACK_FAILURE,STACK_SETTLED,cliffFace,cliffTop,coastX,headCenter,headTop,headWidth,roofWear,smooth,landHeight,rockField,stackWear,stumpTop,type Focus} from './model'
import {platformHeight} from './tide'
import {CAVE_Z} from './model'
import {outcropField,stackAnchor} from './outcrops'

export type LandmarkId='cliff'|'headland'|'cave'|'arch'|'stack'|'stump'|'remnant'|'notch'|'platform'|'wave'|'debris'|'cliffCave'|'archRock'|'twinStacks'
export interface Landmark {id:LandmarkId;text:string;point:[number,number,number];priority:number}
export interface LabelRect {x:number;y:number;width:number;height:number}
export function overlaps(a:LabelRect,b:LabelRect,gap=7){return a.x<b.x+b.width+gap&&a.x+a.width+gap>b.x&&a.y<b.y+b.height+gap&&a.y+a.height+gap>b.y}

/** Names follow the actual geometry, including the still-submerged platform. */
export function landmarksAt(e:number,side=1,seaLevel=0,waves=2):Landmark[]{
  const z=-270,wallY=cliffTop(z)*.56,items:Landmark[]=[]
  items.push({id:'cliffCave',text:'海蚀洞',point:[coastX(CAVE_Z,e)+1,14,CAVE_Z],priority:104})
  items.push({id:'archRock',text:'海蚀拱桥',point:[65,80,350],priority:102})
  items.push({id:'twinStacks',text:'海蚀柱',point:stackAnchor(0),priority:103})
  items.push({id:'cliff',text:e<.12?'初始岩岸':'海蚀崖',point:[cliffFace(wallY,z,e)+3,wallY,z],priority:70})
  if(e<COLLAPSE)items.push({id:'headland',text:'岬角',point:[-40,headTop(-40,headCenter(-40))+3,headCenter(-40)],priority:45})
  if(e>=.12&&e<.69)items.push({id:'cave',text:'岬角海蚀洞',point:[128,10,headCenter(128)+side*(headWidth(128)+3)],priority:100})
  if(e>=.69&&e<COLLAPSE)items.push({id:'arch',text:'岬角海蚀拱桥',point:[128,headTop(128,headCenter(128))-roofWear(128)*smooth(.45,COLLAPSE,e)+3,headCenter(128)],priority:100})
  if(e>=COLLAPSE&&e<STACK_FAILURE)items.push({id:'stack',text:'新生海蚀柱',point:[208,headTop(208,headCenter(208))-roofWear(208)-stackWear(208,55,e)+3,headCenter(208)],priority:100})
  if(e>=STACK_SETTLED)items.push({id:'stump',text:'低矮残柱 · 残礁',point:[208,stumpTop(208,headCenter(208))+1,headCenter(208)],priority:120})
  if(e>=COLLAPSE)items.push({id:'remnant',text:'残余岩岸',point:[36,headTop(36,headCenter(36))-roofWear(36)+3,headCenter(36)],priority:60})
  if(e>=.12)items.push({id:'notch',text:'崖脚掏蚀',point:[cliffFace(4,-267,e)+4,4,-267],priority:55})
  if(e>=.3||seaLevel< -2.4){
    const x=coastX(-318,e)+36,y=platformHeight(x,-318,e),exposed=y>seaLevel+.2
    items.push({id:'platform',text:e<.3?(exposed?'出露的既有岩面':'既有水下岩面'):exposed?'海蚀平台':'海蚀平台（水下）',point:[x,Math.max(y+.8,seaLevel+.9),-318],priority:exposed?110:65})
  }
  items.push({id:'wave',text:waves===0?'静水 · 无波浪侵蚀':'海浪冲向岩岸',point:[330,seaLevel+5,155],priority:25})
  return items.sort((a,b)=>b.priority-a.priority)
}

/** Frame the feature's body, rather than zooming into its top label anchor. */
export function landmarkView(landmark:Landmark,side=1){
  const target:[number,number,number]=[...landmark.point]
  let offset:[number,number,number],focus:Focus|undefined
  switch(landmark.id){
    case 'cliffCave':target[0]-=12;offset=[143,27,43];break
    case 'archRock':target[1]=33;offset=[121,35,231];break
    case 'twinStacks':target.splice(0,3,263,28,192);offset=[150,57,133];break
    case 'cliff':offset=[205,45,140];focus='cliff';break
    case 'notch':offset=[105,29,76];focus='cliff';break
    case 'platform':offset=[145,83,130];focus='cliff';break
    case 'cave':offset=[55,26,145*side];focus='headland';break
    case 'arch':target[1]=Math.max(24,target[1]*.45);target[2]=0;offset=[58,40,182*side];focus='headland';break
    case 'stack':target[1]=Math.max(23,target[1]*.48);offset=[100,43,145*side];focus='headland';break
    case 'stump':target[1]=4;offset=[87,48,75*side];focus='headland';break
    case 'remnant':target[1]*=.48;offset=[100,48,190*side];focus='headland';break
    case 'headland':target[0]=35;target[1]=32;target[2]=0;offset=[220,125,300*side];focus='headland';break
    case 'debris':target[1]=Math.max(-3,target[1]-6);offset=[72,35,105*side];focus='headland';break
    case 'wave':target[1]-=4;offset=[105,30,145];break
  }
  const position:[number,number,number]=[target[0]+offset[0],target[1]+offset[1],target[2]+offset[2]]
  return {position,target,focus}
}

/** Raise the smooth arc before taking off, instead of correcting the camera
 * abruptly upwards when a route happens to cross a cliff or headland. */
export function landmarkFlightArc(from:[number,number,number],to:[number,number,number],e:number){
  let arc=38
  for(let pass=0;pass<2;pass++)for(let i=1;i<120;i++){
    const t=i/120,sine=Math.sin(Math.PI*t),x=from[0]+(to[0]-from[0])*t,z=from[2]+(to[2]-from[2])*t,base=from[1]+(to[1]-from[1])*t,y=base+sine*arc
    let minimum=2.8
    if(x<coastX(z,e)-4)minimum=landHeight(x,z,e)+6
    else if(outcropField(x,y,z)>-.9)minimum=116
    else if(rockField(x,y,z,e)>-.9)minimum=headTop(x,z)+6
    arc=Math.max(arc,(minimum-base)/sine)
  }
  return arc
}

export function placeLabel(anchor:{x:number;y:number},width:number,height:number,viewport:{width:number;height:number},occupied:LabelRect[],preferred?:[number,number]):(LabelRect&{offset:[number,number]})|null{
  const options=[[0,-48],[width*.5+28,-16],[-width*.5-28,-16],[0,25],[0,-86],[width*.5+35,-62],[-width*.5-35,-62],[width*.5+35,22],[-width*.5-35,22],[0,65]]
  if(preferred)options.unshift(preferred)
  for(const [dx,dy] of options){
    const box={x:Math.round(anchor.x-width*.5+dx!),y:Math.round(anchor.y+dy!),width,height}
    if(box.x<12||box.y<12||box.x+width>viewport.width-12||box.y+height>viewport.height-12)continue
    if(!occupied.some(rect=>overlaps(box,rect)))return {...box,offset:[dx!,dy!]}
  }
  return null
}
