import * as T from 'three'
import type {WaterScene} from '@/components/common/landform-lab/water-types'
import type {Transfer} from './model'
import {middle,middlePose,middlePins} from './middle'
import {east,eastPose,eastPins} from './east'
import {axis,height,isCut,level} from './middle-land'
import {bank,grade,high,inWindow,yang,yellow} from './east-land'
import {middleLayout,eastLayout} from './reach-layout'
import {outerHeight} from './landscape'

// 地表、河面和跨河渡槽分开取高，剖开后的河床按实际开挖底面处理。
function middleFloor(x:number,z:number,cut:boolean){
  if(cut&&isCut(x,z)&&x<=100)return -11.99
  let h=height(x,z)
  if(z>=74)h=Math.max(h,14)
  if(z>=-64&&z<=-26)h=Math.max(h,8)
  if(z>=-16.5&&z<=6.5)h=Math.max(h,2)
  if(z>=-87&&z<=76&&(z>=-28||z<=-62)&&Math.abs(x-axis(z))<4)h=Math.max(h,level(z)+.61)
  return h
}
function eastFloor(x:number,z:number,cut:boolean){
  if(cut&&inWindow(x,z))return 2
  let h=grade(x,z)
  if(Math.abs(z-yang(x))<9.4)h=Math.max(h,.8)
  if(Math.abs(z-yellow(x))<7.33)h=Math.max(h,16.8)
  if((z>=-37||z<=-64)&&x>=bank(z,-1)&&x<=bank(z,1))h=Math.max(h,high(z))
  return h
}

export function works(read:()=>Transfer):WaterScene {
  const root=new T.Group(),m=new T.Group(),e=new T.Group()
  root.add(m,e)
  // 两线按需创建，切换时保留镜头过渡，隐藏的一线不更新水流动画。
  let drawM:ReturnType<typeof middle>|undefined,drawE:ReturnType<typeof east>|undefined
  return {
    root,sky:'#bce3f3',fog:[426,1035],daylight:'plain',
    staticShadows:{target:[0,4,0],radius:204,key:()=>read().route+'/'+read().cut},
    pose(s){
      const v=read(),show=v.route==='middle'?middlePose:eastPose
      return show(s.view===0?-1:s.view===1?-2:s.stage,v.cut)
    },
    cameraBounds(s){
      const v=read(),mid=v.route==='middle'
      const layout=mid?middleLayout:eastLayout
      const floor=(x:number,worldZ:number)=>{
        const z=layout.station(worldZ)
        return Math.max(Math.abs(x),Math.abs(z))>(mid?100:99)?
          outerHeight(x,z,mid):mid?middleFloor(x,z,v.cut):eastFloor(x,z,v.cut)
      }
      if(s.view!==2)return {floor,minDistance:54,maxDistance:644,minElevation:s.view===1?.52:.22}
      // 穿黄剖面向东敞开，侧看时让视线留在两侧竖井之间，避免绕到土层背后。
      if(v.cut&&s.stage===3)return {floor,minDistance:mid?37:30,maxDistance:105,minElevation:mid?.19:.29,maxElevation:1.13,maxAzimuth:mid?.35:.26}
      if(!mid&&s.stage<=1)return {floor,minDistance:18,maxDistance:90,minElevation:.36,maxAzimuth:v.cut?.69:1.48}
      return {floor,minDistance:s.stage===4?30:21,maxDistance:125,minElevation:s.stage===4?.47:.33}
    },
    pins(s){
      const v=read(),mid=v.route==='middle',pins=mid?middlePins(v):eastPins(v)
      const layout=mid?middleLayout:eastLayout
      for(const pin of pins)pin.at[2]=layout.world(pin.at[2])
      return s.view===2?pins.filter(p=>Math.abs(p.stage-s.stage)<=1):pins
    },
    frame(_,t){
      const v=read()
      m.visible=v.route==='middle'
      e.visible=!m.visible
      if(m.visible){drawM??=middle(m);drawM(v,t)}
      else {drawE??=east(e);drawE(v,t)}
    }
  }
}
