import * as T from 'three'
import type {WaterPin} from '@/components/common/landform-lab/water-types'
import {axisX,center,channelX,ground,surface,width} from './terrain'
import {temperature,type IceState} from './model'

// 两岸气温站与河道共用坐标。北在世界坐标 -Z，河道局部 +Z 始终为上游。
export function observations(root:T.Group){
  const frame=new T.MeshLambertMaterial({color:0x274861})
  const enamel=new T.MeshLambertMaterial({color:0xf6fbfc})
  const box=new T.BoxGeometry()
  function station(z:number,side:number){
    const x=center(z)+side*(width(z)+3.1)
    const station=new T.Group()
    station.position.set(x,ground(x,z)-.2,z)
    root.add(station)
    function part(m:T.Material,w:number,h:number,d:number,y:number){
      const o=new T.Mesh(box,m)
      o.scale.set(w,h,d);o.position.y=y;station.add(o)
      return o
    }
    part(frame,.3,4,.3,1.8)
    part(enamel,1.15,1.64,.88,3.6)
    part(frame,1.37,.12,1.1,4.46)
    const bulb=new T.MeshBasicMaterial()
    const bar=part(bulb,.44,1,.95,3.6)
    const marker=new T.Mesh(new T.SphereGeometry(.43,10,8),bulb)
    marker.position.y=4.94;station.add(marker)
    return {
      update(v:IceState){
        const temp=z>0?v.upTemp:v.downTemp
        station.position.x=channelX(x,z,v.channel)
        bar.scale.y=.32+1.14*T.MathUtils.clamp((temp+7)/15,0,1)
        bar.position.y=2.86+bar.scale.y*.5
        bulb.color.setHex(temp<0?0x1774b7:0xe16828)
      },
      pin(v:IceState):WaterPin{
        const up=z>0
        const lat=up?v.upLat:v.downLat,t=up?v.upTemp:v.downTemp
        const name=(up?'上游 ':'下游 ')+lat+'°N · '+temperature(t)
        return {name,stage:up?0:4,at:[station.position.x,station.position.y+5,z],dx:side*57,dy:up?32:-35}
      }
    }
  }
  const up=station(19,1),down=station(-25,-1)
  // 沿水面弯曲的方向标，冰盖上方也能看出冰下的流向。
  const shape=new T.Shape()
  shape.moveTo(0,2.5);shape.lineTo(-1.48,.22);shape.lineTo(-.45,.48)
  shape.lineTo(-.45,-2.1);shape.lineTo(.45,-2.1);shape.lineTo(.45,.48)
  shape.lineTo(1.48,.22);shape.closePath()
  const arrow=new T.ShapeGeometry(shape).rotateX(-Math.PI/2)
  const flow=new T.InstancedMesh(arrow,new T.MeshBasicMaterial({color:0xffdc6f,side:T.DoubleSide}),4)
  const edge=new T.InstancedMesh(arrow,new T.MeshBasicMaterial({color:0x113f5b,side:T.DoubleSide}),4)
  flow.name='河水流向';edge.name='水流方向标边缘'
  flow.frustumCulled=edge.frustumCulled=false
  root.add(flow,edge)
  const o=new T.Object3D()
  return {
    pins:(v:IceState)=>[up.pin(v),down.pin(v)],
    frame(v:IceState){
      up.update(v);down.update(v)
      for(let i=0;i<4;i++){
        const z=[40,15,-14,-38][i]!
        o.position.set(axisX(z,v.channel),surface(z,v)+.46,z)
        o.rotation.y=Math.atan2(axisX(z+1,v.channel)-axisX(z-1,v.channel),2)
        const size=.74+v.speed*.26
        o.scale.setScalar(size);o.updateMatrix();edge.setMatrixAt(i,o.matrix)
        o.position.y+=.042;o.scale.set(.72*size,1,.84*size);o.updateMatrix();flow.setMatrixAt(i,o.matrix)
      }
      flow.instanceMatrix.needsUpdate=edge.instanceMatrix.needsUpdate=true
    }
  }
}
