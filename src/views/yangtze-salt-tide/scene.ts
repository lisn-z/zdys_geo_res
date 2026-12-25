import * as T from 'three'
import type {WaterScene,WaterPin,XYZ} from '@/components/common/landform-lab/water-types'
import {indexAt,indexLabel,stations,type Estuary} from './model'
import {addLand} from './land'
import {addReservoir} from './reservoir'

// 以场景坐标着色，取水闸与监测点均由同一条盐度曲线驱动。
function water(root:T.Group){
  const u={front:{value:0},offset:{value:0},clock:{value:0}}
  const mat=new T.MeshBasicMaterial({color:0xffffff})
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,u)
    shader.vertexShader='varying vec2 bank;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n bank=position.xz;')
    shader.fragmentShader=`
      varying vec2 bank;
      uniform float front,offset,clock;
      float hash(vec2 q) {return fract(sin(dot(mod(q,256.),vec2(34.52,77.31)))*1989.78);}
      float grain(vec2 q){
        vec2 f=fract(q),i=floor(q);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      float x=bank.x;
      vec2 q=bank-vec2(offset,0.);
      float sw=grain(q*.17)+.42*grain(q*.36);
      float j=grain(q*vec2(.39,2.7)+sw+vec2(0.,clock*.22));
      float salt=1./(1.+exp(clamp((front-x)/8.,-16.,16.)));
      vec3 fresh=mix(vec3(.029,.282,.307),vec3(.092,.565,.484),sw*.64);
      vec3 ocean=mix(vec3(.013,.091,.269),vec3(.034,.318,.594),sw*.7);
      diffuseColor.rgb=mix(fresh,ocean,salt);
      diffuseColor.rgb+=vec3(.015,.033,.048)*smoothstep(.40,.95,j);
      diffuseColor.rgb+=vec3(.54,.67,.66)*smoothstep(.78,.97,j)*smoothstep(.36,.93,sw);
      diffuseColor.rgb+=vec3(.09,.12,.13)*smoothstep(.86,1.,sw)*smoothstep(.85,1.,sin(q.y*7.+sw*15.));
      float edge=abs(x-front);
      diffuseColor.rgb+=vec3(.90,.64,.21)*(1.-smoothstep(.08,.12+fwidth(x)*1.35,edge))*.94;
    `)
  }
  const sea=new T.Mesh(new T.PlaneGeometry(1200,1200).rotateX(-Math.PI/2),mat)
  root.add(sea)
  const arrows=new T.Group()
  const shape=new T.Shape()
  shape.moveTo(1.65,0);shape.lineTo(-.05,.74);shape.lineTo(.2,.22);shape.lineTo(-1.6,.22)
  shape.lineTo(-1.6,-.22);shape.lineTo(.2,-.22);shape.lineTo(-.05,-.74);shape.closePath()
  const g=new T.ShapeGeometry(shape).rotateX(-Math.PI/2),paint=new T.MeshBasicMaterial({color:0xfff6d6})
  for(let i=0;i<7;i++){
    const a=new T.Mesh(g,paint)
    a.position.set((i-3)*14,0,i%2?-8:-3)
    arrows.add(a)
  }
  root.add(arrows)
  return (v:Estuary,t:number,dt:number,motion:boolean,arrowsOn:boolean)=>{
    sea.position.y=v.y
    u.clock.value=t
    if(motion)u.offset.value+=v.current*dt*4
    u.front.value=v.front
    arrows.position.y=v.y+.09
    arrows.visible=arrowsOn&&Math.abs(v.current)>.055
    arrows.children.forEach(a=>{
      a.rotation.y=v.current<0?Math.PI:0
      a.scale.setScalar(.58+.42*Math.abs(v.current))
    })
  }
}

export function reach(read:()=>Estuary,playing:()=>boolean):WaterScene{
  const root=new T.Group(),sea=water(root),supply=addReservoir(root)
  let lastProgress=1
  addLand(root)
  // 三个浮标的位置与左侧纵剖面一致，中央测点在取水闸外。
  const poles=stations.map((x,i)=>{
    const buoy=new T.Group()
    for(const [bottom,top,r,color] of [[0,.37,.58,0xe95324],[.37,1.12,.16,0xffffff],[1.12,1.45,.21,0xe95324]] as const){
      const a=new T.Mesh(new T.CylinderGeometry(r*.85,r,top-bottom,12),new T.MeshLambertMaterial({color}))
      a.position.y=(top+bottom)/2;buoy.add(a)
    }
    const ring=new T.Mesh(new T.RingGeometry(.74,.87,32).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0xffe580}))
    ring.position.y=.08;buoy.add(ring)
    buoy.position.set(x,0,i===1?3:0)
    root.add(buoy);return buoy
  })
  const views:{eye:XYZ;target:XYZ}[]=[
    {eye:[15,52,88],target:[0,1,0]},
    {eye:[0,117,3],target:[0,0,0]},
    {eye:[-23,13,-16],target:[-14,1,6]},
    {eye:[37,28,-35],target:[1,0,12]}
  ]
  return {root,daylight:'plain',sky:'#bbdfea',fog:[163,339],polar:1.49,
    cameraBounds:s=>({minDistance:14,maxDistance:164,minElevation:s.view===1?.55:.24,floor:()=>6}),
    pose:s=>views[s.view]!,
    pins(s){
      const v=read()
      const pole=(i:number):WaterPin=>({
        name:['上游','闸外','近海'][i]+' '+indexLabel(indexAt(v,stations[i]!)),
        stage:i===1?2:-1,at:[stations[i]!,v.y+1.45,i===1?3:0],dy:-38})
      const gate:WaterPin={name:v.open?'泵闸取水':'泵闸关闭',stage:s.stage,at:[-14,2,6],dx:-32,dy:29}
      const store:WaterPin={name:'青草沙水库',stage:-1,at:[0,1,11.5],dx:24,dy:34}
      const pump:WaterPin={name:'输水泵站',stage:-1,at:[12,2,16],dx:24,dy:40}
      const front:WaterPin={name:'表层分界',at:[v.front,v.y,-12],stage:s.stage,dy:-35}
      if(s.view===2)return [gate,pole(1),store]
      if(s.view===3)return [pump,gate,store,pole(1)]
      return [front,pole(1),store,pole(0),pole(2),pump]
    },
    frame(s,time,dt){
      const v=read()
      sea(v,time,dt,s.motion,s.detail)
      poles.forEach(a=>a.position.y=v.y)
      // 水纹时钟在暂停时仍可运行。只有连续播放才能用它插值闸门升降。
      supply(v.stock/100,v.open,time,s.motion&&playing()&&v.p>=lastProgress)
      lastProgress=v.p
    }
  }
}
