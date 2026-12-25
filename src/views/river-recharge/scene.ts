import * as T from 'three'
import type {WaterScene,WaterPin,XYZ} from '@/components/common/landform-lab/water-types'
import {flowTravel,reachSupply,type Source,type VisualState} from './visual'
import {landscape} from './landscape'
import {effects,aquiferLabels} from './effects'
import {groundY,riverX,waterY,lakeY,visibleInValley} from './terrain'

export function basin(read:()=>VisualState & {active:Record<Source,boolean>}):WaterScene{
  const root=new T.Group(),valley=new T.Group()
  root.add(valley)
  const draw=landscape(valley),animate=effects(root)
  const advance=flowTravel()
  return {
    root,sky:'#bfe3f1',fog:[198,394],polar:1.42,
    cameraBounds(s){
      const f=read().focus
      // 剖面的切面在 z=0，教学标记和透水层都朝向 +z。避免绕到剖面后方或从上面穿过切线。
      if(f==='ground')return {minDistance:21,maxDistance:84,minElevation:.06,maxElevation:.62,maxAzimuth:.96}
      if(f==='ice'||f==='snow'||f==='rain')return {minDistance:18,maxDistance:112,minElevation:.26,maxAzimuth:1.36,floor:groundY}
      if(f==='lake'||s.view===3)return {minDistance:15,maxDistance:122,minElevation:.18,floor:groundY}
      if(s.view===1)return {minDistance:36,maxDistance:219,minElevation:.54,floor:groundY}
      return {minDistance:24,maxDistance:218,minElevation:.23,floor:groundY}
    },
    pose(state,_compact,current){
      const f=read().focus
      if(f==='ground'){
        // 剖面和河谷是两套几何。由背面或贴着切面飞入会先看到岩层背面，再穿过切面。
        // 安全的正面视角仍然保留平滑过渡，斜后方才直接定位到剖面正面。
        const cut=current!==undefined&&(current.eye[2]<5||current.eye[2]<=current.target[2]||
          Math.abs(current.eye[0])>current.eye[2]*2)
        return {eye:[1,8,50],target:[0,-.8,-1],cut}
      }
      if(f==='ice')return {eye:[7,42,-6],target:[-9,23,-61]}
      if(f==='rain')return {eye:[5,39,27],target:[-19,12,-15]}
      if(f==='snow')return {eye:[8,40,16],target:[21,20,-38]}
      if(f==='lake')return {eye:[-19,48,53],target:[-21,6,11]}
      if(state.view===1)return {eye:[2,187,16],target:[0,5,-2]}
      if(state.view===3)return {eye:[15,17,63],target:[0,6,15]}
      return {eye:[18,88,145],target:[0,15,-8]}
    },
    pinVisible:(at,eye)=>read().focus==='ground'||visibleInValley(at,eye),
    pins(s){
      const v=read(),f=v.focus
      if(f==='ground')return aquiferLabels(v).map(mark=>({...mark,stage:0}))
      const pin=(name:string,at:XYZ,dx=0,dy=-32):WaterPin=>({name,at,dx,dy,stage:0})
      const bank=(name:string,x:number,z:number,dx=0)=>pin(name,[x,groundY(x,z)+1,z],dx)
      const river=(z:number)=>{
        const wet=v.discharge>0&&reachSupply(v,z)>0
        return pin(wet?'河流向下游流动':'干涸河床',[riverX(z),waterY(z,wet?v.discharge:0),z],28)
      }
      // 排除一条入河路径不代表冰川停止消融或河湖水位相等。
      const exchange=pin(!v.active.lake?'未计河湖交换':v.lake>0?'湖水补给河流':v.lake<0?'河水流入湖泊':'暂无明显交换',[-19,lakeY(v.storage,v.discharge,v.lake),12],-8,34)
      if(f==='ice')return [bank('高山冰川',-9,-63),bank(!v.active.ice?'未计冰川融水':v.ice>0?'冰川融水':'消融微弱',-8,-52,41),river(-33)]
      if(f==='snow')return [bank(v.snow>.01?'山坡积雪':v.melt>0||v.snow>0?'少量积雪':'积雪消尽',22,-36),bank(v.melt>0?'融雪汇流':'坡面沟谷',13,-26,25),river(-15)]
      if(f==='rain')return [bank(v.precipitation>0?'液态降水':'降雨微弱',-26,-23),bank(v.rain>0?'坡面径流':'汇水沟',-14,-11,42),river(-4)]
      if(f==='lake')return [exchange,pin('湖泊',[-33,lakeY(v.storage,v.discharge,v.lake),12],-20),river(19)]
      if(s.view===3)return [river(32),exchange]
      return [bank('高山冰川',-8,-55,-25),bank(v.snow>.02?'季节性积雪':'融雪区',22,-36,16),
        pin('湖泊',[-34,lakeY(v.storage,v.discharge,v.lake),13],-23),river(31)]
    },
    frame(_,time,dt){
      const v=read(),travel=advance(v,dt)
      valley.visible=v.focus!=='ground'
      if(valley.visible)draw(v,travel)
      animate(v,time,travel)
    }
  }
}
