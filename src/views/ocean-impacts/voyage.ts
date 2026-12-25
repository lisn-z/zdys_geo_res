import {island} from './voyageIslands'
import {surfaceCurrent} from './current'
import * as T from 'three'
import type {World, State, XYZ} from './types'
import {trip} from './voyageMath'
import {headlands, port} from './voyagePort'
import {merchant} from './voyageShip'

const cream=0xffdc66
const pt=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
function route(bypass:boolean){
  // 港口分别位于西南、东北。同港两处泊位分别停靠两船，岛链两侧航线按弧长比 810/720 标定。
  const eastings=[-104,-91,-77,-56,-33,-8,22,45,66,82,94,104]
  const northings=bypass?[36,36,23,-12.808,-44.182,-63.869,-75.869,-63.158,-43.735,-43,-43,-43]
    :[43,43,39,22,18,27,23,5,-21,-33,-36,-36]
  const points=eastings.map((x,i)=>pt(x,.15,northings[i]!))
  const curve=new T.CatmullRomCurve3(points)
  // 同一条贴水路径上画实线与虚线，远景保持可辨认的像素宽度，近景按模型尺度。
  const geo=new T.PlaneGeometry(1,1,320,1)
  const position=geo.getAttribute('position'),uv=geo.getAttribute('uv')
  const length=curve.getLength()
  for(let i=0;i<position.count;i++){
    const t=uv.getX(i),p=curve.getPointAt(t),axis=curve.getTangentAt(t)
    const offset=(uv.getY(i)-.5)*8
    position.setXYZ(i,p.x-axis.z*offset,p.y,p.z+axis.x*offset)
    uv.setXY(i,t*length,offset)
  }
  function paint(dashed:boolean){
    const material=new T.ShaderMaterial({
      uniforms:{color:{value:new T.Color(dashed?0xffffeb:cream)},dashed:{value:dashed}},
      transparent:true,depthWrite:false,side:T.DoubleSide,
      vertexShader:`varying vec2 lane;
        void main(){lane=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 lane;uniform bool dashed;uniform vec3 color;
        void main(){
          vec2 pixel=max(fwidth(lane),vec2(.001));
          float halfWidth=min(2.3,max(dashed ? .12 : .23,pixel.y*(dashed ? .63 : .94)));
          float aa=min(1.65,.59*pixel.y);
          float cover=1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(lane.y));
          if(dashed){
            float d=abs(mod(lane.x,4.8)-2.4),blur=min(.92,.5*pixel.x);
            cover*=mix(1.-smoothstep(1.36-blur,1.36+blur,d),.57,smoothstep(1.7,4.8,pixel.x));
          }
          gl_FragColor=vec4(color,cover);
          #include <colorspace_fragment>
        }`
    })
    material.forceSinglePass=true
    const mesh=new T.Mesh(geo,material)
    mesh.name=dashed?'route-dashed':'route-solid'
    mesh.userData.curve=curve
    mesh.renderOrder=5
    return mesh
  }
  const other=paint(true),chosen=paint(false)
  return {curve,other,chosen}
}
function wake(){
  const root=new T.Group()
  for(const d of [-1,1])for(let j=0;j<3;j++){
    const vs:number[]=[]
    for(let i=0;i<=32;i++){
      const t=i/32, x=j===0?5.66:-5.76
      const z=j===0?Math.sqrt(t)*2.6:.18+t*(.78+j*.69)
      const radius=(.045+.115*Math.sin(i*.73)**2)*(j===0?1:1.9)*(1-t)
      for(const s of [-1,1]){
        vs.push(x-t*(j===0?16:11),.05,d*(z+s*radius))
      }
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(vs,3))
    geo.setIndex(Array.from({length:32},(_,i)=>[2*i,2*i+1,2*i+2,2*i+1,2*i+3,2*i+2]).flat())
    const mat=new T.MeshBasicMaterial({color:0xeaffff,transparent:true,opacity:.67,side:T.DoubleSide,depthWrite:false})
    mat.forceSinglePass=true
    const foam=new T.Mesh(geo,mat)
    foam.renderOrder=4
    root.add(foam)
  }
  return root
}
function currents(axis:T.CatmullRomCurve3){
  const flow=new T.Group()
  const band=surfaceCurrent(axis.points.map(v=>pt(v.x,.081,v.z)),34,{value:0},{value:1},0,10,true)
  flow.add(band.mesh)
  return {flow,band}
}
export function voyage():World{
  const root=new T.Group()
  const routes=[route(false),route(true)] as const
  const ship=merchant(), other=ship.clone(), {flow,band}=currents(routes[0].curve), trail=wake()
  ship.name='selected-cargo'
  other.name='comparison-cargo'
  const ghost=other.children[0] as T.Mesh
  ghost.material=new T.MeshLambertMaterial({color:0xf8feff,side:T.DoubleSide})
  const otherTrail=trail.clone()
  ship.add(trail);other.add(otherTrail)
  const west=port(-1),east=port(1)
  west.mesh.position.set(-60,0,33)
  east.mesh.position.set(60,0,-46)
  const isles=[
    [-22,-11,21,14,9],[12,-26,20,15,12],[42,-22,9,6,3.7],[-46,-3,7,4,3],
    [-19,91,42,25,18],[64,47,25,13,10],[-64,-66,18,22,16],
  ] as const
  isles.forEach(([x,z,rx,rz,h],i)=>{
    const group=island(rx,rz,h,47+i*61,i===0)
    group.position.set(x,0,z)
    root.add(group)
  })
  const horizon=headlands()
  horizon.scale.set(1.3,1.1,1.33)
  root.add(west.mesh,east.mesh,ship,other,flow,horizon)
  const shadow=new T.Mesh(new T.CircleGeometry(1,32).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({transparent:true,opacity:.25,color:0x042e45,depthWrite:false}))
  shadow.renderOrder=1
  shadow.scale.set(6.65,1,1.55)
  shadow.position.set(-.24,.033,-.12)
  ship.add(shadow);other.add(shadow.clone())
  for(const r of routes)root.add(r.chosen,r.other)
  function place(obj:T.Group,waves:T.Group,s:State){
    const progress=trip(s).progress
    const curve=routes[s.route].curve
    const p=s.east?progress:1-progress
    const pos=curve.getPointAt(p),direction=curve.getTangentAt(p)
    obj.position.set(pos.x,0,pos.z)
    obj.rotation.y=-Math.atan2(direction.z,direction.x)+(s.east?0:Math.PI)
    waves.visible=progress>0 && progress<1
    waves.scale.x=Math.min(1,progress*curve.getLength()/12)
    waves.position.x=-5.76*(1-waves.scale.x)
    waves.scale.z=.994+.047*Math.sin(4*s.time)
  }
  return {
    root, polar:1.22,
    update(s){
      west.clock.value=east.clock.value=s.time
      place(ship,trail,s)
      place(other,otherTrail,{...s,route:s.route===0?1:0})
      for(const r of routes){
        r.chosen.visible=routes[s.route]===r
        r.other.visible=!r.chosen.visible
      }
      flow.visible=s.drift>0
      band.arrows.value=Number(s.arrows)
      band.clock.value=s.time
      band.speed.value=s.drift*.114
    },
    pose(view,s){
      if(view===1)return {eye:[0,290,3],target:[0,0,-5]}
      if(view===2){
        const point=routes[s.route].curve.getPointAt(s.east?trip(s).progress:1-trip(s).progress)
        return {eye:[point.x*(.965-.075*T.MathUtils.smoothstep(Math.abs(point.x),76,103)),9.8+5*T.MathUtils.smoothstep(Math.abs(point.x),61,86),point.z+23],target:[point.x,1.1,point.z]}
      }
      return {eye:[-12,181,205],target:[-7,1,-5]}
    },
    pins(s){
      const pin=(name:string,at:XYZ)=>({name,at})
      return [
        pin('西港',[-97,8,22]),pin('东港',[97,8,-52.3]),
        pin('绕行 · 避流',[-8,.5,-63.869]),
        pin(s.drift?'东向流 · '+s.drift+' 节':'直航 · 无流',[-8,.5,27])
      ]
    },
  }
}
