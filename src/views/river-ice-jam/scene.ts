import * as T from 'three'
import type {WaterScene,WaterPin,XYZ} from '@/components/common/landform-lab/water-types'
import {land,terrainHeight} from './land'
import {reservoir,reservoirPins} from './reservoir'
import {diversion,diversionPins} from './diversion'
import {water} from './water'
import {floes} from './floes'
import {bankX,axisX,initialX,ground,surface,bedWater,threshold,floodZ,floodX} from './terrain'
import {channelName,obstructionName,type IceState} from './model'
import {observations} from './observations'

export function reach(read:()=>IceState):WaterScene{
  const root=new T.Group(),banks=land(root),river=water(root),ice=floes(root)
  const regulate=reservoir(root),divert=diversion(root),stations=observations(root)
  const sign=()=>read().direction==='north'?1:-1
  const floor=(x:number,z:number)=>terrainHeight(initialX(x,z*sign(),read().channel),z*sign())
  const x=floodX,base=bedWater(floodZ)
  const red=new T.MeshLambertMaterial({color:'#bf3e21'}),white=new T.MeshLambertMaterial({color:'#fffbe1'})
  function pole(px:number,z:number,bottom:number,top:number){
    const g=new T.CylinderGeometry(.21,.21,.51,10)
    for(let i=0;i<Math.ceil((top-bottom)*2);i++){
      const bar=new T.Mesh(g,i%2?white:red)
      bar.position.set(px,bottom+.25+i*.5,z);root.add(bar)
    }
  }
  pole(x,floodZ,base+threshold-.09,base+threshold+2.25)
  pole(bankX(30)-.5,30,base-1,base+4.5)
  const beacon=new T.Mesh(new T.TorusGeometry(.8,.125,8,32).rotateX(Math.PI/2),new T.MeshBasicMaterial({color:0xffb62e}))
  root.add(beacon)
  const shots:{eye:XYZ,target:XYZ}[]=[
    {eye:[27,51,136],target:[8,19,1]},
    {eye:[1,198,8],target:[0,1,0]},
    {eye:[30,30,32],target:[0,4,0]},
    {eye:[-25,22,54],target:[17,3,31]},
    {eye:[-22,37,-11],target:[-9,3,-32]},
    {eye:[-43,90,-48],target:[0,2,28]}
  ]
  return {
    root,sky:'#c3e1ef',fog:[228,519],polar:1.47,daylight:'snow',
    staticShadows:{radius:104,target:[0,7,0],key:()=>[read().defense,read().channel,read().direction].join("/")},
    cameraBounds(s){
      const close=s.view===3||s.view===2&&s.stage>0
      if(close)return {minDistance:17,maxDistance:118,minElevation:.23,floor}
      if(s.view===1)return {minDistance:37,maxDistance:226,minElevation:.59,floor}
      return {minDistance:29,maxDistance:203,minElevation:.21,floor}
    },
    pose(s){
      const i=s.view===2?[0,2,2,3,4][s.stage]??0:s.view===4?5:s.view
      const shot=shots[i]!
      if(i<3||sign()===1)return shot
      // 全景和俯视始终保持北方在远端，只有特写机位跟随水尺、闸门换岸。
      const mirror=([x,y,z]:XYZ):XYZ=>[x,y,-z]
      return {eye:mirror(shot.eye),target:mirror(shot.target)}
    },
    pins(s){
      const v=read()
      const pin=(name:string,stage:number,z:number,dx=0,dy=-31):WaterPin=>({name,stage,at:[axisX(z,v.channel),surface(z,v)+.5,z],dx,dy})
      const world=(a:WaterPin):WaterPin=>({...a,at:[a.at[0],a.at[1],a.at[2]*sign()]})
      const blockage=obstructionName(v)
      const choke=blockage==='冰坝'?'冰排叠起 · 冰坝':blockage==='冰塞'?'碎冰入盖 · 冰塞':blockage||channelName[v.channel]
      if(s.view===4){
        const upstream=pin(v.level>1?'上游壅水':v.upIce>.8?'上游冰盖':'上游来水',1,20,16,30)
        const works:WaterPin[]=[
          ...reservoirPins(v),...diversionPins(v),
          pin(choke,2,1,22,-26),
          {name:v.flooded?'低滩受淹':'低滩未淹',stage:3,at:[x,base+threshold+2.1,floodZ],dx:26,dy:-29},
          upstream
        ]
        return works.map(world)
      }
      const points:WaterPin[]=[
        ...reservoirPins(v),...diversionPins(v),
        ...stations.pins(v),
        pin(choke,2,1,28,-35),
        pin(v.upIce>.8?'上游冰盖':v.drift>.15?'流冰下移':'上游来水',1,31,-58),
        pin(v.downIce>.5?'下游冰盖':'下游河道',4,-13,44,31),
        {name:v.flooded?'低滩标杆已进水':'低滩标杆',stage:3,at:[x,base+threshold+2.1,floodZ],dx:43,dy:24},
        {name:'上游水尺',stage:3,at:[bankX(30)-.5,base+4.5,30],dx:-32,dy:-39}
      ]
      if(s.view===2&&s.stage===3)return points.filter(a=>a.stage===3||a.stage===1).map(world)
      return points.map(world)
    },
    frame(_,time,dt){
      const v=read()
      root.scale.z=sign()
      stations.frame(v)
      banks(v,time);river(v,time);ice(v,time);regulate(v,time);divert(v,dt)
      beacon.position.set(x,Math.max(ground(x,floodZ),surface(floodZ,v))+.14,floodZ)
      beacon.material.color.setHex(v.flooded?0xff5627:0xffc746)
    }
  }
}
