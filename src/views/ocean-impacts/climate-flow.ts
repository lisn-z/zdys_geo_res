import * as T from 'three'
import { smooth } from '@/components/common/landform-lab/math'
import type { State } from './types'

type Ribbon={curve:T.Vector3[];width:number;offset:number}
const pt=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)

// 与水循环中的流带使用相同图例。路径以距离而非控制点序号计时，白色箭头顺着切线前进。
export function band(name:string,paths:Ribbon[],wind:boolean) {
  const p:number[]=[],directions:number[]=[],uv:number[]=[],traits:number[]=[],indices:number[]=[]
  const tangent=new T.Vector3()
  for(const {curve,width,offset} of paths) {
    const arc=new T.CatmullRomCurve3(curve)
    const samples=56,length=arc.getLength()
    const nodes=arc.getSpacedPoints(samples)
    for(let i=0;i<=samples;i++) {
      const start=p.length/3
      tangent.subVectors(nodes[Math.min(samples,i+1)]!,nodes[Math.max(0,i-1)]!).normalize()
      for(const edge of [-1,1]){
        p.push(...nodes[i]!.toArray())
        directions.push(...tangent.toArray())
        uv.push(i*length/samples,edge)
        traits.push(length,width,offset)
      }
      if(i)indices.push(start-2,start-1,start,start,start-1,start+1)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geometry.setAttribute('flowDir',new T.Float32BufferAttribute(directions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setAttribute('traits',new T.Float32BufferAttribute(traits,3))
  geometry.setIndex(indices)
  const uniforms={
    travel:{value:0},opacity:{value:0},widthScale:{value:1},
    spacing:{value:wind?13:6.8},tint:{value:new T.Color(wind?0x8034e8:0xffc461)}
  }
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,uniforms,
    defines:wind?{TRANSPORT:1}:{},
    vertexShader:`
      attribute vec3 flowDir,traits;
      uniform float widthScale;
      varying vec4 flow;
      void main(){
        vec4 point=modelViewMatrix*vec4(position,1.);
        vec3 tangent=mat3(modelViewMatrix)*flowDir;
        // Use the projected tangent to keep the ribbon edge perpendicular in close views.
        vec2 dir=tangent.xy+tangent.z*point.xy/max(1.,-point.z);
        vec2 normal=vec2(-dir.y,dir.x)/max(.07,length(dir));
        point.xy+=normal*uv.y*traits.y*widthScale;
        gl_Position=projectionMatrix*point;
        flow=vec4(uv,traits.x,traits.z);
      }`,
    fragmentShader:`
      varying vec4 flow;
      uniform float travel,opacity,spacing;
      uniform vec3 tint;
      void main(){
        float side=abs(flow.y);
        float ends=smoothstep(0.,min(2.2,.13*flow.z),min(flow.x,flow.z-flow.x));
        float t=fract((flow.x-travel)/spacing+flow.w);
        float haze=(1.-smoothstep(0.,1.,side))*.26;
        float fade=smoothstep(.04,.77,t);
        float trail=fade*(1.-smoothstep(.77,.87,t))*(1.-smoothstep(0.,.16+.41*fade,side));
        float delta=abs(t-.87+side*.115);
        float head=(1.-smoothstep(.01,.045,delta))*(1.-smoothstep(.57,.88,side));
        #ifdef TRANSPORT
          float a=min(1.,2.1*haze+head+1.4*trail)*ends*opacity;
          gl_FragColor=vec4(mix(tint,vec3(1.),head),a);
        #else
          float a=min(1.,haze+head+trail)*ends*opacity;
          gl_FragColor=vec4(mix(tint,vec3(1.,1.,.94),min(1.,head+trail*.37)),a);
        #endif
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name=name
  mesh.renderOrder=wind?5:4
  return mesh
}

export function circulation(root:T.Group){
  const group=new T.Group()
  group.name='climate-airflow'
  root.add(group)
  function season(onshore:boolean){
    const lift:Ribbon[]=[], transport:Ribbon[]=[]
    const drift=onshore?-1:1
    for(let i=0;i<6;i++){
      const u=i-2.5,x=7+u*3.38,z=29+Math.sin(i*4)*1.7
      const sway=Math.sin(3*i+.6),top=12.7+1.23*Math.sin(i*1.5)
      lift.push({curve:[
        pt(x,.20,z),pt(x+.56*sway,3,z+.25),pt(x-.39*sway,6,z+drift*.46),
        pt(x+.30*sway+.34*drift,top-3,z+1.22*drift),pt(x+drift*1.55-u*.57,top,z+drift*3.3)
      ],width:.95,offset:i*.23})
    }
    for(let i=-1;i<=1;i++){
      const side=i*4.26
      const curve=onshore?[
        pt(6+side,10.2,27),pt(5+side,14.1,23),pt(3+side,16.7+i*.85,16),
        pt(-1+side,18.6+i*1.2,6),pt(-4+side,22+i*.7,-7),pt(-1+side*.54,25.3,-19)
      ]:[
        pt(-1+side*.54,25.3,-19),pt(-4+side,22+i*.7,-7),pt(-1+side,18.6+i*1.2,6),
        pt(3+side,16.7+i*.85,16),pt(7+side,13.4,27),pt(10+side,13.8,40)
      ]
      transport.push({curve,width:i===0?1.65:1.28,offset:i*.25})
    }
    const vapor=band('evaporation',lift,false),wind=band('transport',transport,true)
    const paths=new T.Group()
    paths.name=onshore?'onshore':'offshore'
    paths.add(vapor,wind);group.add(paths)
    return {paths,wind,vapor}
  }
  const landward=season(true),seaward=season(false)
  return (s:State)=>{
    group.visible=s.arrows
    landward.paths.visible=s.onshore
    seaward.paths.visible=!s.onshore
    const {wind,vapor}=s.onshore?landward:seaward
    const intensity=.8+.20*s.current
    const evaporation=smooth(.24,.42,s.t),advection=smooth(.38,.58,s.t)
    vapor.visible=evaporation>0
    wind.visible=advection>0
    const hot=vapor.material.uniforms,air=wind.material.uniforms
    hot.travel!.value=s.time*(1.65+1.34*intensity)
    hot.opacity!.value=evaporation*intensity
    hot.widthScale!.value=.45+.65*intensity
    air.travel!.value=s.time*5.75
    air.opacity!.value=advection*(s.onshore?.60+.4*intensity:.93)
    air.widthScale!.value=s.onshore?.51+.49*intensity:.91
  }
}
