import {currentMaterial} from './current'
import { circulation } from './climate-flow'
import { cumulus } from './climate-air'
import * as T from 'three'
import { hash, smooth, mix } from '@/components/common/landform-lab/math'
import { coast, ground } from './climate-coast'
import type { World, State, Pin } from './types'

const V=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
const {sin,cos}=Math
// Normalized teaching indices. All runs start with identical soil cover and background
// rainfall. An offshore wind limits marine moisture import without stopping evaporation.
export function rainfall(s:State) {
  return mix(.6,s.onshore?.60+s.current*.37:.20,smooth(.6,.95,s.t))
}

// 先呈现背景降水，再对比海气交换造成的增减。地表保留初始水分，不随演示开场变成荒地。
export function rainIntensity(s:State) {
  return rainfall(s)*smooth(.50,.60,s.t)
}

function drift(root:T.Group) {
  const g=new T.PlaneGeometry(260,22,190,1).rotateX(-Math.PI/2)
  const p=g.attributes.position!
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)
    p.setXYZ(i,x,.125,31+2.8*sin(.091*x-2)+p.getZ(i)*(.86+.13*cos(x*.11)))
  }
  const {mat,uniforms}=currentMaterial({value:0},{value:.32},1,13)
  const stream=new T.Mesh(g,mat)
  stream.renderOrder=3
  root.add(stream)
  return (s:State)=>{
    stream.visible=s.current!==0
    uniforms.arrows.value=Number(s.arrows)
    uniforms.strength.value=.48+.52*smooth(0,.28,s.t)
    uniforms.ink.value=s.current
    uniforms.clock.value=s.time
  }
}

function weather(root:T.Group) {
  const cloud=new T.Group()
  root.add(cloud)
  const vapor=cumulus(cloud)
  const rainGeo=new T.BufferGeometry(),drops:T.Vector3[]=[],amount=860
  const arr=new T.BufferAttribute(new Float32Array(amount*6),3).setUsage(T.DynamicDrawUsage)
  for(let i=0;i<amount;i++){
    const r=Math.sqrt(hash(i+19)),angle=i*2.39996
    drops.push(V(17*r*cos(angle),hash(i+44),7*r*sin(angle)))
  }
  rainGeo.setAttribute('position',arr)
  const rain=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:0xc3faff,transparent:true,opacity:.31,depthWrite:false}))
  rain.frustumCulled=false
  rain.renderOrder=6
  root.add(rain)
  return (s:State,wet:number)=>{
    const x=2+1.24*sin(.33*s.time),z=-20+1.7*cos(.26*s.time)
    cloud.position.set(x,25,z)
    cloud.scale.setScalar((.45+.65*wet)*smooth(.42,.57,s.t))
    cloud.visible=cloud.scale.x>.01
    vapor(wet,s.time)
    const count=Math.round(amount*rainIntensity(s)**1.7)
    rain.visible=count>0
    rainGeo.setDrawRange(0,count*2)
    if(!count)return
    for(let i=0;i<count;i++){
      const d=drops[i]!,f=(d.y+s.time*(.62+.14*(i%11)/11))%1
      const px=x+d.x*cloud.scale.x,py=24-f*23,pz=z+d.z*cloud.scale.z+f*(s.onshore?-3:3)
      arr.setXYZ(i*2,px,py,pz)
      arr.setXYZ(i*2+1,px,py-1.4,pz+(s.onshore?-.15:.15))
    }
    arr.needsUpdate=true
  }
}

export function climate():World {
  const root=new T.Group(), vegetation=coast(root),flow=drift(root),arrows=circulation(root),sky=weather(root)
  const slopeY=ground(7,-24)+.5
  return {
    root,polar:1.37,azimuth:1.13,
    update(s) {
      const wet=rainfall(s)
      vegetation(wet,s.time)
      flow(s);arrows(s);sky(s,wet)
    },
    pose(view) {
      if(view===1)return {eye:[0,135,14],target:[0,0,2]}
      if(view===2)return {eye:[-36,22,55],target:[-4,12,-5]}
      return {eye:[-35,45,106],target:[0,12,3]}
    },
    pins(s) {
      const pins:Pin[]=[{name:s.current>0?'沿岸暖流':s.current<0?'沿岸寒流':'无洋流对照',at:[-13,.4,31]}]
      if(s.arrows&&s.t>.31)pins.push({name:'海面蒸发',at:[14,6,29]})
      if(s.arrows&&s.t>.43)pins.push({name:s.onshore?'向岸风':'离岸风',at:[-2,19,6]})
      if(s.t>.68)pins.push({name:s.onshore?'迎风坡':'沿海山地',at:[7,slopeY,-24]})
      return pins
    }
  }
}
