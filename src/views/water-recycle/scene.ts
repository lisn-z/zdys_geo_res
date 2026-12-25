import * as T from 'three'
import type {WaterPin, WaterScene, WaterState, XYZ} from '@/components/common/landform-lab/water-types'
import {landscape} from './landscape'
import {weather} from './weather'
import {section,faceZ,headY,floorY} from './section'
import {groundY,riverZ,waterY} from './terrain'
import {paths, forestX, routes, type CycleFrame, type Layer} from './model'

export function watershed(read:()=>CycleFrame):WaterScene {
  const root=new T.Group()
  const land=landscape(root), air=weather(root), cut=section(root)
  const plane=new T.Plane(new T.Vector3(0,0,-1),1600)
  function pins(s:WaterState){
    const v=read(),p=v.phase
    const sea=v.mode==='seaLand',ocean=v.mode==='ocean',town=v.mode==='urbanCompare'
    const items:WaterPin[]=[]
    function add(name:string,at:XYZ,layer?:Layer,dx=18,dy=-31){
      if(layer&&p[layer]<.2)return
      const active=layer&&routes[v.mode][s.stage]?.active.includes(layer)
      items.push({name,at,stage:active?s.stage:-1,dx,dy})
    }
    if(s.view===3){
      const x=town?-12:paths.land.cloud[0]+1
      if(sea){
        add('河流入海',[22,.17,riverZ(22)],'runoff',38,-34)
        add('地下水入海',[36,-1.2,faceZ],'groundwater',19,37)
      }
      add('下渗',[x,groundY(x,faceZ)-.6,faceZ],'infiltration',-20,-37)
      add('地下径流',[town?-6:-14,-4.8,faceZ],'groundwater',3,39)
      const channel=town?-4:-15
      add('地表径流',[channel,waterY(channel)+.28,riverZ(channel)],'runoff',-18,-37)
      add('地下水位',[3,headY(3),faceZ],undefined,15,-34)
      add('隔水层',[-26,floorY(-26)-1,faceZ],undefined,10,31)
      return items
    }
    const {cloud:[cx,cy,cz],sourceX,wind}=paths[v.mode]
    add('凝结成云',[cx,cy,cz],'condensation',-22,-31)
    add('降水',[cx,cy-13,cz],'precipitation',-40,16)
    if(ocean||sea)add('海面蒸发',[sourceX,13,5],'evaporation',38,-25)
    else {
      add('水面蒸发',[sourceX,11,riverZ(sourceX)],'evaporation',45,-28)
      add('植物蒸腾',[town?-17:forestX,12,12],'transpiration',-37,-35)
      if(town)add('地表蒸发',[-5.36,10,17.48],'evaporation',37,-28)
    }
    add('水汽输送',wind,'transport',14,-34)
    if(!ocean){
      add('地表径流',town?[-9,groundY(-9,8)+.46,8]:[-16,waterY(-16)+.47,riverZ(-16)],'runoff',-17,35)
      if(sea)add('河流入海',[19,.12,riverZ(19)],'runoff',31,35)
      if(town){
        if(!v.urban)add('村庄',[-15.5,3.6,11],undefined,-42,-30)
        add(v.urban?'硬化路面':'农田',v.urban?[-5,groundY(-5,15)+.4,15]:[-4,2.53,15.5],undefined,45,34)
        add('下渗',[-12.64,groundY(-12.64,17.98)+.35,17.98],'infiltration',-28,34)
      }else add('下渗',[cx+3,groundY(cx+3,.3)+.3,.3],'infiltration',-15,36)
    }
    return items
  }
  function pose(s:WaterState){
    const mode=read().mode, town=mode==='urbanCompare',ocean=mode==='ocean'
    const sea=mode==='seaLand'
    const {cloud,wind,sourceX}=paths[mode]
    // 给右侧实验面板留出空间，避免窄屏遮住外海最远一排蒸发箭头。
    const x=ocean?wind[0]+8:town?-10:sea?wind[0]+19:-21
    if(s.view===3){
      // 城乡对照聚焦地块与土层，海陆间剖面同时保留上游、河口和海底出口。
      if(town)return {eye:[-9,23,77] as XYZ,target:[-9,0,16] as XYZ,cut:true}
      const middle=sea?12:-15
      return {eye:[middle,51,135] as XYZ,target:[middle,0,10] as XYZ,cut:true}
    }
    if(s.view===1)return {eye:[x,sea?235:162,41] as XYZ,target:[x,3,0] as XYZ}
    if(s.view===2){
      const step=routes[mode][s.stage]
      if(town&&step?.name==='汇流')return {eye:[-7,30,40] as XYZ,target:[-9,1.5,13.7] as XYZ}
      // 成云也涉及输送，镜头按当前要讲的过程取景。
      const near=(at:XYZ,d:number)=>({eye:[at[0]+d*.13,at[1]+d*.42,at[2]+d] as XYZ,target:at})
      switch(step?.name){
        case '蒸发':return near([sourceX,14,5],64)
        case '蒸散':return near([town?-9:-2,12,7],65)
        case '输送':return near(wind,sea?130:ocean?92:73)
        case '成云':return near([cloud[0]+3,cloud[1]-2,cloud[2]],60)
        case '降水':return near([cloud[0],cloud[1]*.55,cloud[2]],72)
        case '回海':return near([17,3,0],58)
        case '入地':return near(town?[-9,6,12]:[cloud[0],14,-8],55)
      }
      return near(town?[-9,9,12]:ocean?[wind[0],16,0]:[x,17,0],town?57:sea?179:ocean?122:102)
    }
    if(ocean)return {eye:[x+3,64,172] as XYZ,target:[x,19,0] as XYZ}
    if(town)return {eye:[-3,44,99] as XYZ,target:[-10,12,10] as XYZ}
    return {eye:[x+8,sea?88:63,sea?248:136] as XYZ,target:[x,sea?28:19,0] as XYZ}
  }
  return {
    root,pins,pose,clippingPlanes:[plane],daylight:'plain',sky:'#b4e3fa',fog:[273,571],
    staticShadows:{target:[-18,4,0],radius:70,key:()=>read().mode==='urbanCompare'?(read().urban?'town':'rural'):'wild'},
    cameraBounds:s=>s.view===3?{minDistance:39,maxDistance:182,minElevation:.068,maxElevation:.6,maxAzimuth:.48}:
      {floor:(x,z)=>Math.max(0,groundY(x,z)),minDistance:19,maxDistance:310,minElevation:.17,focusWidth:13},
    dispose:land.dispose,
    frame(s,time){
      const v=read(),exposed=s.view===3
      plane.constant=exposed?faceZ+.075:1600
      const current={...v,time}
      land(v.urban,time,v.mode==='urbanCompare'&&!v.urban)
      air(current,exposed)
      cut(current,exposed)
    },
  }
}
