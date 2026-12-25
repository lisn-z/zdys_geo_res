import * as T from 'three'
import type { WaterScene,WaterPin, XYZ } from '@/components/common/landform-lab/water-types'
import {landscape,engineeredGrade} from './landscape'
import {works} from './works'
import {locks,type lockState} from './locks'
import {dam} from './dam'
import {bankOffset,bankDatum,tailLevel,naturalSlope,floodplain,floodPose,floodLabels} from './floodplain'
import {sediment,sedimentPose,sedimentLabels} from './sediment'
import {town,townPose,townLabels} from './town'
import type {Mode} from './model'

export interface Snapshot{
  mode:Mode
  up:number
  down:number
  ship:ReturnType<typeof lockState>
  descending:boolean
  spill:number
  power:number
  level:number
  load:number
}
export function createScene(read:()=>Snapshot):WaterScene{
  const root=new T.Group(),wall=new T.Group(),channel=new T.Group()
  // 只构建首次进入的观察区。切换时保留对象与材质，避免拖动时间轴重建几何。
  const gorge=new T.Group(),settlement=new T.Group(),bed=new T.Group()
  root.add(gorge,settlement,bed)
  gorge.add(wall,channel)
  let townFrame:ReturnType<typeof town>|undefined
  let bedFrame:ReturnType<typeof sediment>|undefined
  const valley=landscape(gorge),updateWall=dam(wall),updateShip=locks(channel)
  // 坝、船闸和下游村镇共用一条江。无坝对照只撤去工程，村镇和相机保持原位。
  const cut=new T.Group()
  works(cut,engineeredGrade)
  cut.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=o.receiveShadow=true})
  channel.add(cut)
  const updateBank=floodplain(gorge)
  let inspect=false
  const shipPoint=():XYZ=>{
    const {ship}=read()
    return [ship.x,ship.y+1,ship.z]
  }
  return {
    root,daylight:'gorge',sky:'#bde5ee',fog:[239,718],polar:1.43,
    staticShadows:{target:[6,4,60],radius:119,key:()=>!gorge.visible?'detail':!wall.visible?'natural':inspect?'cut':'built'},
    cameraBounds(s){
      const {mode}=read()
      // 泥沙是沿河纵剖面，只在正面及侧前方观察，避免绕到剖面背面。
      if(mode==='sediment')return {minDistance:24,maxDistance:68,minElevation:.04,maxElevation:.46,maxAzimuth:.18}
      if(mode==='town'){
        townFrame??=town(settlement)
        return {minDistance:22,maxDistance:145,minElevation:.22,floor:townFrame.floor}
      }
      const floor=s.built?valley.damFloor:valley.naturalFloor
      const downstream=mode==='flood'||mode==='season'
      if(s.view===1&&downstream)return {minDistance:80,maxDistance:294,minElevation:.65,floor}
      if(s.view===3&&downstream)return {minDistance:24,maxDistance:136,minElevation:.24,floor}
      if(s.view===3&&mode==='ship')return {minDistance:10,maxDistance:66,minElevation:.28,floor}
      if(s.view===3&&mode==='power')return {minDistance:12,maxDistance:60,minElevation:.24,floor}
      return {minDistance:24,maxDistance:198,minElevation:s.view===0?.207:.26,focusWidth:s.view===0?26:0,floor}
    },
    pose(s,compact,current){
      const {mode,descending}=read()
      // 迁建和冲淤有各自的场景坐标，切换机位时仍要看到时间轴正在演示的过程。
      if(mode==='town'){
        if(s.view===0)return {eye:[-57,52,53],target:[14,6,0]}
        if(s.view===1)return {eye:[18,100,3],target:[18,6,0]}
        return townPose
      }
      if(mode==='sediment'){
        // 河床剖面只朝 +Z 敞开，从远处库湾切入时不能先展示背板。
        const cut=!!current&&(current.eye[2]<8||current.eye[2]>72||Math.abs(current.eye[0])>32||current.eye[1]>32)
        if(s.view===0)return {eye:[0,6,65],target:[0,3,-2],cut}
        if(s.view===1)return {eye:[13,23,47],target:[0,4,-2],cut}
        return {...sedimentPose,cut}
      }
      if(s.view===0)return {eye:[34,51,142],target:[14,19,1]}
      if(s.view===1&&(mode==='flood'||mode==='season'))return {eye:[26,203,256],target:[4,2,87]}
      if(s.view===1)return {eye:[12,149,7],target:[12,4,0]}
      if(mode==='power')return {eye:[46,17,14],target:[22,6.7,3.6]}
      if(s.view===4)return {eye:[7,31,58],target:[0,6,-1]}
      if(mode==='flood'||mode==='season')return floodPose
      const target=shipPoint(),sign=descending?-1:1
      return {target,eye:[target[0]-(compact?11:8.3),target[1]+(compact?25:18.5),target[2]+sign*17]}
    },
    follow:s=>s.view===3&&read().mode==='ship'?shipPoint():undefined,
    pins(s){
      const {mode,up,ship,descending,spill}=read()
      const pin=(name:string,at:XYZ,dx=0,dy=-37,stage=0):WaterPin=>({name,stage,at,dx,dy})
      if(mode==='town'||mode==='sediment'||(s.view===3&&(mode==='flood'||mode==='season'))){
        const {level,load}=read()
        const tags=mode==='town'?townLabels(s.progress,s.built):mode==='sediment'?
          sedimentLabels(s.progress,s.built,load):floodLabels(level,s.built,mode==='season')
        return tags.map(p=>({...p,stage:0}))
      }
      const downstream=mode==='flood'||mode==='season'
      const townPin=pin('下游村镇',[-26,bankDatum+4.6,bankOffset+44],-28,-36)
      if(downstream&&s.view===1){
        const control=s.built?pin('三峡大坝',[0,14,0],-12):pin('天然河道',[0,read().down+bankDatum+naturalSlope(0),0])
        return [control,townPin,...(s.built?[pin('双线五级船闸',[48,9,0],17)]:[])]
      }
      if(!s.built)return [pin('上游来水',[0,read().down+bankDatum+naturalSlope(-28),-28]),pin('天然河道',[0,read().down+bankDatum+naturalSlope(14),14]),...(downstream?[townPin]:[])]
      if(s.view<3)return [pin('三峡大坝',[0,14,0],-18),pin('双线五级船闸',[48,9,0],17),
        pin('库区',[-14,up,-41],-19),pin('电站厂房',[-19,6,7],-21,36),
        ...(spill>.03?[pin('泄洪消能',[2,2,16],10,49)]:[]),...(downstream?[townPin]:[])]
      if(mode==='ship'){
        const dz=descending?1:-1
        const gate=dz*(ship.stage*12.4-18.6)
        const out:WaterPin[]=[pin(descending?'下行船':'上行船',shipPoint(),-42,47)]
        if(s.progress<.99)out.push(pin('人字门',[ship.x,Math.max(ship.y+1,up-(descending?ship.stage:4-ship.stage)*(up-1.7)/5)+.7,gate],27,-51))
        return out
      }
      if(mode==='power')return [pin('进水口',[23,8.4,0],60,-22),pin('压力管道',[23,6.3,2.4],68,10,1),
        pin('水轮机',[23,2.6,6.4],12,54,2),pin('发电机',[23,5.8,6.4],-58,-37,3),
        pin('升压输电',[22.2,9.3,9.5],-22,-43,4),pin('尾水',[23,1.5,10.2],-46,31,5)]
      return [pin('坝前库水',[-5,up,-22],0,-42),pin('电站厂房',[18,6,7],9,38),
        pin(spill>.03?'泄洪水流':'泄洪坝段',[0,spill>.03?3:11,spill>.03?15:1],0,48)]
    },
    frame(s,clock,dt){
      const {mode,up,down,spill,power,descending,load}=read()
      settlement.visible=mode==='town'
      bed.visible=mode==='sediment'
      gorge.visible=!(settlement.visible||bed.visible)
      if(settlement.visible){
        townFrame??=town(settlement)
        townFrame(s.progress,s.built,clock)
        return
      }
      if(bed.visible){
        bedFrame??=sediment(bed)
        bedFrame(s.progress,s.built,load,clock,s.motion?dt:0)
        return
      }
      wall.visible=channel.visible=s.built
      const tail=mode==='flood'||mode==='season'?tailLevel(down):down
      valley(up,tail,s.built,clock,down,s.motion?dt:0)
      updateBank(down)
      if(!s.built)return
      updateShip(mode==='ship'?s.progress:0,up,tail,descending,clock)
      inspect=mode==='power'&&s.view===3
      updateWall(up,tail,spill,power,clock,inspect)
    },
  }
}
