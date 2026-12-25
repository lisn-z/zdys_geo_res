import * as T from 'three'
import type {WaterScene,WaterPin,WaterState,XYZ} from '@/components/common/landform-lab/water-types'
import {gauges,halfWidth,surface,waveMarks,type Bore} from './model'
import {axis,coast,east,ground,shore,station} from './coast'
import {axisAtGauge,settlement} from './settlement'
import {tide} from './tide'

// 调整平面收束程度时，水面、堤线、农地和村庄必须在同一帧切换。
function clearShore(group:T.Group){
  const materials=new Set<T.Material>()
  group.traverse(obj=>{
    if(!(obj instanceof T.Mesh))return
    if(obj instanceof T.InstancedMesh)obj.dispose()
    obj.geometry.dispose()
    for(const mat of [obj.material].flat())materials.add(mat)
  })
  materials.forEach(mat=>{
    if(mat instanceof T.MeshLambertMaterial)mat.map?.dispose()
    mat.dispose()
  })
  group.clear()
}

export function reach(read:()=>Bore):WaterScene {
  const root=new T.Group(),land=new T.Group()
  root.add(land)
  const water=tide(root)
  let mouth=-1
  let updateBed:ReturnType<typeof coast>|undefined
  let floats:ReturnType<typeof settlement>=[]
  function track(s:WaterState):XYZ{
    const v=read(),p=v.progress,x=east(p),y=surface(v,p)
    if(s.view===3){
      // 侧看时在丙站旁短暂停留。前缘经过水尺后，平滑恢复随潮移动。
      const dx=x-east(gauges[2])
      const hold=Math.exp(-((dx/13)**2))
      const focus=x-dx*hold
      return [focus,3.38+y,shore(v,focus,-1)+6.5]
    }
    // 经过沙坎时降低跟拍速度，让前后两条线都能在岸边参照物旁向上游移动。
    const dx=x-east(.49)
    const focus=x-.75*dx*Math.exp(-((dx/26)**2))
    return [focus,1.1+y,axis(focus)]
  }
  function pose(s:WaterState){
    if(s.view===1)return {eye:[0,373,-8] as XYZ,target:[0,1,0] as XYZ}
    if(s.view===2||s.view===3){
      const target=track(s),[x,y,z]=target
      const eye:XYZ=s.view===3?[x-27,y+6,z+22]:
        read().progress<.55?[x-9,y+136,z-125]:[x-37,y+8.5,z-8]
      return {eye,target}
    }
    return {eye:[-102,171,-234] as XYZ,target:[2,12,0] as XYZ}
  }
  function pins(s:WaterState){
    const v=read(),x=east(v.progress)
    const front:WaterPin={
      name:v.formed?'涌潮前缘':'涨潮波前缘',at:[x,surface(v,v.progress)+(v.formed?1.6:.35),s.view===3?shore(v,x,-1)+14:axis(x)],stage:v.stage,dx:26,dy:-52
    }
    const guide=v.progress>=.125&&v.progress<.58&&s.view!==3
    const pins:WaterPin[]=guide?[]:[front]
    if(guide){
      const {rear,lead}=waveMarks(v)
      for(const [x,behind] of [[rear,true],[lead,false]] as const){
        pins.push({name:behind?'后部 · 高水面':'前部 · 低水面',
          at:[east(x),surface(v,x)+.14,axis(east(x))+(behind?-1:1)*halfWidth(v,x)*.23],
          stage:v.stage,dx:behind?-32:32,dy:behind?-56:48})
      }
    }
    const near=s.view===2||s.view===3
    for(let i=0;i<gauges.length;i++){
      const p=gauges[i]!,gx=east(p)
      if(near&&Math.abs(v.progress-p)>.18)continue
      pins.push({name:['甲站','乙站','丙站'][i]!,at:[gx,7.2,axisAtGauge(v,gx)],stage:i+1,dx:12,dy:32})
    }
    if(near){
      if(s.detail&&!guide){
        const direction=s.view===3?1:-1
        const pp=v.progress+direction*.083
        const edge=east(pp)
        pins.push({name:direction===1?'潮前江流向海':'涨潮流向陆',
          at:[edge,surface(v,pp),axis(edge)+direction*(halfWidth(v,pp)+4.2)*.17],stage:v.stage,dx:13,dy:37})
      }
      if(s.view===3){
        const impact=v.strength>48
        const bx=impact?x+6:x
        pins.push({name:impact?'浪拍海塘':'海塘',at:[bx,7.64,shore(v,bx,-1,3.6)],stage:3,dx:-28,dy:-50})
      }
    }else{
      pins.push({name:'东海',at:[153,1,axis(153)],stage:0,dx:-15},
        {name:v.mouth?'杭州湾':'等宽对照',at:[48,3,axis(48)+halfWidth(v,.32)*.59],stage:1,dx:-18},
        {name:'钱塘江上游方向',at:[-151,3,axis(-151)],stage:4,dx:10})
    }
    return pins
  }
  return {
    root,sky:'#bae0ef',fog:[372,835],polar:1.47,daylight:'plain',pose,pins,
    staticShadows:{target:[0,5,0],radius:229,key:()=>String(read().mouth)},
    follow:s=>s.view>=2?track(s):undefined,
    cameraBounds(s){
      const o=read()
      const floor=(x:number,z:number)=>Math.max(ground(o,x,z),s.view>=2?surface(o,station(x))+.6:5.9)
      if(s.view===3)return {floor,minDistance:26,maxDistance:138,minElevation:.15,maxAzimuth:.74}
      if(s.view===2)return {floor,minDistance:21,maxDistance:194,minElevation:.13}
      return {floor,minDistance:66,maxDistance:462,minElevation:s.view===1?.53:.22}
    },
    frame(s,time){
      const v=read()
      if(mouth!==v.mouth){
        clearShore(land)
        updateBed=coast(land,v)
        floats=settlement(land,v)
        mouth=v.mouth
      }
      updateBed?.(v)
      water(v,time,s.detail)
      for(const [i,p] of gauges.entries())floats[i]!.position.y=surface(v,p)+.12
    }
  }
}
