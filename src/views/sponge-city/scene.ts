import * as T from 'three'
import type {WaterPin,WaterScene,WaterState} from '@/components/common/landform-lab/water-types'
import type {P} from './draw'
import {buildMetropolis} from './metropolis'
import {buildBlocks} from './blocks'
import {buildStreets,riverfront} from './quays'
import {parks} from './parks'
import {cutZ,subsurface} from './section'
import {buildDistrict} from './district'
import {visits,stops,presentAt,underGround,type Frame} from './lesson'
import {weather} from './weather'
import {passLimit,streetLimits} from './hydrology'

export function city(read:()=>Frame):WaterScene{
  const root=new T.Group()
  const skyline=buildMetropolis(root)
  buildStreets(root)
  const river=riverfront(root),district=buildBlocks(root),openSpace=parks(root)
  const quarters=buildDistrict(root)
  const cutView=(s:WaterState)=>s.view===3||s.view===2&&s.condition!==1&&underGround(s.stage)
  const under=subsurface(root),animate=weather(root)
  const slice=new T.Plane(new T.Vector3(0,0,-1),1600)
  function pins(s:WaterState){
    const {plan,conditions:c,water:h,currentRain}=read()
    const result:WaterPin[]=[]
    function mark(name:string,at:P,stage=-1,dx=0,dy=-29){result.push({name,at,stage,dx,dy})}
    if(s.view===2&&s.condition===1){
      if(h.streetCm>=streetLimits[1])mark('东侧封路',[14,.58,23.18],-1,-30,29)
      mark(c.clog?'雨水口堵塞':'雨水口',[16.19,.15,22],-1,29,26)
      mark(h.overflow>.001&&!c.clog?'井口冒溢':'检查井',[14,.15,20.6],-1,-30,-25)
      return result
    }
    if(cutView(s)){
      if(s.view===2&&visits[s.stage]!.key==='network'){
        mark('雨水口',[14,.02,13.4],-1,-38,-25)
        mark(h.pipeLevel>=1?'管网满负荷':'雨水管',[14,-1.7,13.4],-1,48,34)
        if(c.vault)mark('调蓄支管',[12,-3,13.4],-1,-20,30)
        return result
      }
      if(c.vault)mark('错峰调蓄池',[1,-5,13.4],-1,0,38)
      mark(plan.paving?'碎石蓄渗层':'密实路基',[-6.4,-.92,13.4],-1,-21,-43)
      mark('雨水管',[14,-1.7,13.4],-1,3,44)
      if(plan.storage)mark('蓄水池',[27.6,-3.1,13.4],-1,3,42)
      if(plan.plaza)mark('广场调蓄',[5,-.62,13.4],-1,4,-45)
      return result
    }
    visits.forEach((o,i)=>{
      if(s.view<2 && ((i>=stops.length)!==!!s.source||underGround(i)))return
      if(s.view===2&&s.stage!==i)return
      const on=presentAt(o.key,plan,c)
      if(o.key==='pump'&&s.view===2){
        mark(!c.pump?'泵站停用':h.pumped>0?'泵站强排':'泵站待机',[10.7,1.75,32.3],-1,-26,-34)
        mark(c.tide===2?'水闸关闭':'水闸开启',[14,.35,30.53],-1,42,19)
        if(h.pumped>0)mark('强排口',[10.8,.35,33.15],-1,-36,31)
        return
      }
      mark(on?o.name:o.old,o.point,i,s.view===2?-25:0,o.key==='paving'||o.key==='storage'?32:-31)
      if(s.view!==2)return
      if(c.strip&&['pass','board','estate'][c.site]===o.key)mark('生物滞留带',([[-61.4,.1,-7.3],[-61.4,.1,18.8],[47,.1,-11.7]] as P[])[c.site]!, -1,20,-31)
      if(!on)return
      switch(o.key){
        case 'roof':mark('落水管',[-23.6,4.5,-11.5],-1,52,8);break
        case 'garden':
          mark('路缘开口',[4,.06,-2.6],-1,28,35)
          if(c.worn)mark(currentRain?'淤积绕流':'入口淤积',[-4,.18,-2.64],-1,-22,33)
          break
        case 'bridge':mark('桥下绿带',[32.9,.45,-11],-1,38,33);break
        case 'wetland':mark('生态缓坡',[-21.8,.03,13.8],-1,46,-16);break
        case 'storage':mark('回用绿地',[28,.1,18],-1,40,-30);break
        case 'filter':mark('净化浮岛',[20,h.sea+.45,34.85],-1,34,35);break
        case 'board':mark('挡水板',[-56.7,-.15,16.5],-1,36,30);break
        case 'outlet':mark('城市河道',[16,h.sea,34],-1,27,30);break
      }
    })
    return result
  }
  const floor=(x:number,z:number)=>{
    if(Math.abs(x)>45||z< -33||z>=51)return skyline(x,z)
    const library=Math.max(0,Math.hypot(x-28,z-9)-5.8)
    const flats=Math.max(0,Math.abs(x+29)-6.5,Math.abs(z+16)-4.5)
    return Math.max(0,7.6-library*2,8.5-flats*2,
      8.25-Math.max(0,Math.abs(x)-10,Math.abs(z+21)-5)*1.8,
      9.92-Math.max(0,Math.abs(x)-2,Math.abs(z+17)-2)*1.8,
      2.5-Math.max(0,Math.abs(x-28)-3,Math.abs(z+15)-9))
  }
  function pose(s:WaterState){
    if(s.view===3)return {eye:[13,10,88] as P,target:[13,-1.6,13] as P,cut:true}
    if(s.view===2){
      if(s.condition===1)return {eye:[18,5,27] as P,target:[14,.25,20.6] as P}
      const o=visits[s.stage]!
      // 岸线净化要同时看见自流闸、强排口和浮岛。标注仍指向岸线。
      if(o.key==='filter')return {eye:[15,8,51] as P,target:[18,-1,32.9] as P}
      return {eye:o.eye,target:o.point,cut:cutView(s)}
    }
    if(s.view===1)return {eye:[2,137,14] as P,target:[2,0,1] as P}
    return {eye:[12,42,138] as P,target:[0,6,0] as P}
  }
  let time=0,last=0
  return {
    root,pose,pins,sky:'#b2e3f8',fog:[180,420],daylight:'plain',clippingPlanes:[slice],
    staticShadows:{target:[0,0,0],radius:79,key:()=>{
      const {plan,conditions:c,water,currentRain}=read()
      return [...Object.values(plan),c.estate,c.park,c.board,c.pump,c.filter,c.hard,c.worn,c.strip,c.site,c.clog,c.tide,water.passCm>=passLimit,water.roads,
        !water.roads&&!water.parkLevel&&!currentRain].join('/')
    }},
    cameraBounds(s){
      if(cutView(s))return {minElevation:.043,maxElevation:.34,minDistance:s.view===3?25:6,maxDistance:92,maxAzimuth:.28}
      return {floor,minDistance:s.view===2?8:32,maxDistance:169,minElevation:s.view===2?.24:.246,focusWidth:2.5}
    },
    frame(s,clock){
      const v=read(),{plan,water}=v,cut=cutView(s)
      time+=Math.max(0,clock-last)*v.speed;last=clock
      slice.constant=cut?cutZ:1600
      const intensity=Math.min(1,v.currentRain/120)
      river(time,intensity,cut,v)
      quarters(v,time,cut,intensity)
      district({...plan,wet:water.level.garden,roofWet:water.level.roof,bridgeWet:water.level.bridge})
      openSpace(plan,water,time,intensity)
      under(cut,v,time)
      animate(v,time,cut,intensity)
    },
  }
}
