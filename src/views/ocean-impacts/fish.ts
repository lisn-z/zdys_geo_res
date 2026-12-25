import {surfaceCurrent} from './current'
import {band} from './climate-flow'
import * as THREE from 'three'
import { createCoast } from './fishPeru'
import { pacific } from './fishPacific'
import { trawler } from './fishFleet'
import { Paint } from './fishPaint'

import { hokkaido } from './fishNorth'
import type { Pin, State, World, XYZ } from './types'
const { sin, cos, PI } = Math
const smooth = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b)
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

function ribbon(parent:THREE.Group,points:THREE.Vector3[],axis:THREE.Vector3,width:number,
  head:number,color:number,clock:{value:number},speed:{value:number}){
  const curve = new THREE.CatmullRomCurve3(points)
  const vertices:number[]=[], offsets:number[]=[], uvs:number[]=[], indices:number[]=[]
  const n=72
  for(let i=0;i<=n+1;i++){
    const t=i===n+1?1:(1-head)*Math.min(n-1,i)/(n-1)
    const p=curve.getPointAt(t),tangent=curve.getTangentAt(t)
    const side=tangent.cross(axis).normalize().multiplyScalar(width*(i===n+1?.001:i===n?1.12:.47))
    for(const sign of [-1,1]){
      vertices.push(p.x,p.y,p.z)
      offsets.push(side.x*sign,side.y*sign,side.z*sign)
      uvs.push(t,sign)
    }
    if(i>0){
      const a=i*2
      indices.push(a-2,a-1,a,a,a-1,a+1)
    }
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  g.setAttribute('offset',new THREE.Float32BufferAttribute(offsets,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  g.setIndex(indices)
  const fade={value:0},strength={value:1}
  const mat=new THREE.ShaderMaterial({
    uniforms:{clock,speed,fade,strength,tint:{value:new THREE.Color(color)}},transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:`varying vec2 st;attribute vec3 offset;uniform float strength;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position+offset*strength,1.);}`,
    fragmentShader:`varying vec2 st;uniform float clock,speed,fade,strength;uniform vec3 tint;
      void main(){
        float u=st.x,edge=abs(st.y);
        float phase=fract(3.*u+.074*edge-clock*speed*.68);
        float flash=smoothstep(.52,.88,phase)*(1.-smoothstep(.89,1.,phase));
        float rim=smoothstep(.68,.94,edge);
        vec3 c=mix(tint,vec3(.94,1.,1.),.43*flash+.34*rim+.04*smoothstep(.86,1.,u));
        float opacity=(.84+.13*flash+.03*rim)*smoothstep(.0,.094,u)*min(1.,strength+.28);
        c=mix(c,vec3(.025,.117,.189),.48*smoothstep(.89,.999,edge));
        float visibility=smoothstep(.0,.25,fade)*smoothstep(u-.075,u+.075,fade*1.08);
        gl_FragColor=vec4(c,opacity*visibility);
        #include <colorspace_fragment>
      }`,
  })
  const mesh=new THREE.Mesh(g,mat)
  mesh.renderOrder=7
  parent.add(mesh)
  return {curve,fade,strength}
}

function anchoveta() {
  const art=new Paint()
  const sections=[[-.34,.027],[-.13,.114],[.13,.131],[.29,.089],[.36,.018]]
  const p=(s:number[],i:number)=>vec(s[0]!,cos(i*PI/4)*s[1]!,sin(i*PI/4)*s[1]!*.75)
  for(let k=0;k<sections.length-1;k++){
    const a=sections[k]!,b=sections[k+1]!
    for(let i=0;i<8;i++){
      const j=Math.min(i,7-i)
      art.quad(p(a,i),p(a,i+1),p(b,i+1),p(b,i),[0x143452,0x2f91ad,0xc1f2e6,0xffffff][j]!)
    }
  }
  for(const s of [-1,1]){
    art.face(vec(-.26,0,0),vec(-.5,.143*s,0),vec(-.429,0,0),0x89acb5)
    art.face(vec(.12,-.005,.088*s),vec(.016,-.07,.09*s),vec(-.064,-.077,.14*s),0x436678)
    art.rock(.235,.026,s*.078,.027,.028,.015,0x09192e)
  }
  art.face(vec(-.163,.074,0),vec(-.131,.188,0),vec(.037,.1,0),0x326a80)
  return art.geometry()
}

// 放大示意的桡足类和有色藻细胞，分开表现初级生产者及浮游动物。
function copepod(){
  const a=new Paint()
  a.rock(0,.013,0,.032,.047,.025,0xffbd81)
  for(let k=0;k<4;k++){
    const y=-.017-.012*k
    a.rock(.003*k,y,0,.023-.004*k,.015,.017-.003*k,0xffdfaa)
  }
  for(const side of [-1,1]){
    a.face(vec(0,.029,.003),vec(.083*side,.087,.003),vec(.01*side,.022,.003),0xffdfb2)
    a.face(vec(.013,-.053,0),vec(.008+.027*side,-.083,0),vec(.013+side*.009,-.048,0),0xffdfaa)
  }
  return a.geometry()
}

function swarm(n:number,g:THREE.BufferGeometry,m:THREE.MeshBasicMaterial|THREE.ShaderMaterial) {
  m.transparent=true
  m.opacity=.93
  m.forceSinglePass=true
  const mesh=new THREE.InstancedMesh(g,m,n)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled=false
  mesh.renderOrder=6
  return mesh
}


const scale=10
const coord=(x:number,y:number,z:number):XYZ=>[scale*x,scale*y,scale*z]
export function fish():World {
  const root=new THREE.Group(),north=new THREE.Group(),south=new THREE.Group()
  root.scale.setScalar(scale)
  root.add(north,south)
  let seed=991
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
  const clock={value:0},speed={value:1},bloom={value:0},front={value:0}
  const fleet=[
    {mesh:trawler(0xe94827,0xe85c2d,0xfff0c5,0xffc652),x:-3.68,z:.075,yaw:-.24,size:1},
    {mesh:trawler(0xffbf39,0x009e9d,0xf4fffa,0x82f4d3),x:-5.78,z:-5.5,yaw:.32,size:.77},
    {mesh:trawler(0x36d6da,0x245bab,0xffcd58,0xfaf1cd),x:-2.24,z:-3.91,yaw:.24,size:.58},
  ]
  const wakes={value:fleet.map(()=>new THREE.Vector4())}

  root.add(...fleet.map(b=>b.mesh))
  // 秘鲁自南向北观察，右岸左海。北海道自东向西观察，左南右北。
  south.add(createCoast(),pacific(clock,bloom,wakes,false,front))
  north.add(hokkaido(),pacific(clock,bloom,wakes,true,front))
  // -z 向北。风沿海岸吹，表层净输运向左离岸。band 的弧长和宽度按场景单位计。
  const winds=band('peru-coastal-wind',[-.62,0,.62].map((d,i)=>({
    curve:[
      vec(-.69+d,.62+.09*d,2.02),vec(-.76+d,.88+.09*d,.19),
      vec(-.84+d,1.04+.09*d,-1.87),vec(-.94+d,1.26+.09*d,i===1?-5.92:-5.26),
    ].map(p=>p.multiplyScalar(scale)),
    width:i===1?1.47:1.18,offset:i*.24
  })),true)
  winds.scale.setScalar(1/scale)
  south.add(winds)
  const surface=[-2.56,-.76,1.42].map((z,i)=>surfaceCurrent([
    vec(1.36,.096,z),vec(.13,.096,z),vec(i===1?-.52:-1.51,.096,z-(i===1?.045:.12)),vec(i===1?-.97:i===0?-2.87:-4.75,.096,z),
  ],i===1?1.15:1.54,clock,speed,0,i===1?2:3))
  for(const flow of surface)south.add(flow.mesh)
  const upwell=[0,.42].map((d,i)=>ribbon(south,[
    vec(-4.62+d,-2.54+d,2.52),vec(-3.1,-2.11+d,2.52),vec(-1.54,-1.66+d,2.52),
    vec(-.31-d,-1.031+d*.55,2.52),vec(.66-d*1.1,-.48,2.52),
    vec(.81-d*1.24,-.122,2.52),
  ],vec(0,0,1),i===0?.205:.115,.052,0x12bdef,clock,speed))
  const nutrients=swarm(180,new THREE.IcosahedronGeometry(1,0),new THREE.MeshBasicMaterial({color:0xffda44}))
  const algae=swarm(360,new THREE.IcosahedronGeometry(1,0),new THREE.MeshBasicMaterial({color:0xc0f64f}))
  const grazers=swarm(44,copepod(),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}))
  const fish=swarm(155,anchoveta(),new THREE.ShaderMaterial({
    vertexColors:true,side:THREE.DoubleSide,uniforms:{clock},
    vertexShader:`varying vec3 pigment;uniform float clock;
      void main(){
        float id=float(gl_InstanceID);
        float silver=.73+.32*sin(clock*2.9+id*5.8+position.x);
        pigment=color*silver+vec3(.03,.12,.15)*max(0.,position.y);
        float shine=smoothstep(.38,.91,sin(id*3.4+position.x*6.2+clock*3.12));
        pigment+=vec3(.68,.89,1.)*shine*exp(-abs(position.y)*31.);
        pigment=mix(pigment,vec3(.003,.21,.29),.6*smoothstep(23.,139.,id));
        vec3 p=position;
        float beat=clock*9.7+float(gl_InstanceID)*1.21;
        p.z+=.158*smoothstep(.0,.56,-p.x)*sin(beat+p.x*4.);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 pigment;
      void main(){
        gl_FragColor=vec4(pigment,1.);
        #include <colorspace_fragment>
      }`,
  }))
  root.add(nutrients,algae,grazers,fish)
  const particles=Array.from({length:algae.count},()=>({a:random(),b:random(),c:random(),d:random()}))
  particles.forEach((r,i)=>algae.setColorAt(i,new THREE.Color(r.d<.34?0x4ecc8e:r.d<.68?0xbee95e:0xe9f995)))
  nutrients.renderOrder=8
  const dummy=new THREE.Object3D()
  function stamp(mesh:THREE.InstancedMesh,i:number){
    dummy.updateMatrix()
    mesh.setMatrixAt(i,dummy.matrix)
  }
  // 海流交汇后沿锋面转向外海，亲潮带入营养盐。涡旋搅动与离岸上升流分开表现。
  // 波峰上界 .032，流带各自保持恒高，避免锋区两个弯道的面片互相穿插。
  const warm=surfaceCurrent([vec(-7,.088,-3.9),vec(-4,.088,-3.5),vec(-2,.088,-2.25),vec(-.89,.088,-1.82),vec(.25,.088,-.88),vec(.76,.088,1.5)],1.76,clock,speed,1,5)
  const cold=surfaceCurrent([vec(7,.112,-4.45),vec(4.38,.112,-3.58),vec(2.67,.112,-3.43),vec(1.28,.112,-2.41),vec(1.21,.112,-1.25),vec(1.83,.112,.45)],1.76,clock,speed,-1,5)
  north.add(warm.mesh,cold.mesh)
  const mix=[-1,1].map((sign,i)=>ribbon(north,
    Array.from({length:11},(_,k)=>{
      const a=sign*(k*.481+.16)
      return vec(.55+sign*1.08+.86*cos(a),-1.47+.48*sin(a)+.11*i,2.57)
    }),vec(0,0,1),.093,.134,0x76ffe5,clock,speed))
  const seaX=[-2.38,3.32,-.55]
  const seaZ=[.26,-1.36,-5.45]
  function update(s:State){
    const t=clock.value=s.time, power=.42+.29*s.power
    const feed=.23+.385*s.power
    const rise=smooth(s.t,.045,.31)
    const plankton=bloom.value=smooth(s.t,.28,.59)*feed
    const arrival=smooth(s.t,.56,.96)*feed
    speed.value=.16+.39*s.power
    front.value=power*rise
    north.visible=!s.peru
    south.visible=s.peru
    winds.visible=s.arrows
    const air=winds.material.uniforms
    air.travel!.value=t*(2.3+5.4*speed.value)
    air.widthScale!.value=.51+.49*power
    air.opacity!.value=.38+.56*power
    for(const arrows of [surface,upwell,[warm,cold],mix]){
      const flow=arrows[0]===warm
      const phase=flow?1:arrows===surface?smooth(s.t,0,.14):rise
      for(const arrow of arrows){
        arrow.strength.value=power
        arrow.fade.value=s.arrows?phase:0
      }
    }
    dummy.rotation.set(0,0,0)
    for(let i=0;i<nutrients.count;i++){
      const r=particles[i]!
      const u=(r.a+t*.113*speed.value)%1
      if(s.peru||i%2===0){
        const path=s.peru?upwell[i%2]!:mix[i%4===0?1:0]!
        path.curve.getPointAt(u,dummy.position)
      }else{
        // 富营养冷水逐渐卷入锋区。
        dummy.position.set(4.58-u*4.25,-.25-r.b*.57-.12*cos(6.28*u),2.49)
      }
      dummy.position.x+=(r.b-.5)*.254
      dummy.position.y+=(r.c-.5)*.196
      dummy.position.z-=.15*r.d
      const amount=smooth(feed,r.d*.89,.11+r.d*.89)
      const visible=smooth(rise,u-.07,u+.08)*amount*smooth(u,0,.075)*(1-smooth(u,.9,1))
      dummy.scale.setScalar((.014+.021*r.b)*visible*rise)
      stamp(nutrients,i)
    }
    for(let i=0;i<algae.count;i++){
      const r=particles[i]!
      const x=(s.peru?.36-r.a*3.72:.17+5.6*(r.a-.5))+.1*sin(t*.72+i)
      dummy.position.set(x,-.145-(.25+.11*sin(x*4+t*.46))*r.b+.041*sin(t+x),2.12+.43*r.c)
      const size=(.007+r.c*.019)*smooth(plankton,r.d*.89,r.d*.89+.11)
      dummy.scale.set(size,size*1.78,size)
      dummy.rotation.z=sin(i+t)*.78
      stamp(algae,i)
    }
    const zooplankton=smooth(s.t,.41,.68)*feed
    for(let i=0;i<grazers.count;i++){
      const r=particles[i+200]!
      const x=(s.peru?.4-r.a*3.76:5.31*(r.a-.5))+.11*sin(t*.71+i)
      dummy.position.set(x,-.28-r.b*.296+.051*sin(t*1.48+i),2.45+r.c*.14)
      dummy.rotation.z=sin(i*.41+t*.88)*.63
      dummy.scale.setScalar((.38+.34*r.b)*smooth(zooplankton,r.d*.8,r.d*.8+.2))
      stamp(grazers,i)
    }
    // 梭形鱼群不同层次逆向巡游。只表示相对集聚程度，不换算资源量。
    for(let i=0;i<fish.count;i++){
      const r=particles[i]!
      const school=i<20?0:i<89?1:2
      const angle=i*2.39996+.13*sin(t*.48+i),radius=Math.sqrt(r.c)
      const phase=t*.52+.34*sin(angle)+school*2.1
      const cx=s.peru?(school===0?-2.79:school===1?-3.56:-1.78):(school===0?-.68:school===1?1.18:-2.02)
      const cy=s.peru?(school===0?-.88:school===1?-1.38:-.62):(school===0?-.84:school===1?-2.11:-1.59)
      const gather=smooth(arrival,.04,.76)
      const offset=(1.33+.42*(1-gather))*radius*cos(angle)
      const x=cx+offset+.23*sin(phase)+.054*sin(t*1.03+i)-.63*(1-gather)*(1-r.b)
      const y=cy+.236*radius*sin(angle)+.083*sin(phase+x)+.085*offset
      dummy.position.set(x,y,2.39+.096*cos(phase+i)+r.b*.06-.14*school)
      dummy.rotation.set(.08*sin(t+i),(school===1?PI:0)+.25*sin(t*2.4+i),.143*cos(phase+x)+.044)
      const visibility=smooth(arrival,r.b*.865,r.b*.865+.135)
      const size=school===0?.31+.246*r.d:.093+.174*r.d
      dummy.scale.set(size*visibility,size*(s.peru?.88:1.07)*visibility,size*visibility)
      stamp(fish,i)
    }
    for(const mesh of [nutrients,algae,grazers,fish])mesh.instanceMatrix.needsUpdate=true
    fleet.forEach(({mesh,x,z,yaw,size},i)=>{
      const approach=smooth(s.t,.689+i*.078,.858+i*.065)
      const k=s.power<i?0:size*smooth(approach,0,.3)
      const phase=t+i*2.27
      mesh.visible=k>0
      mesh.scale.setScalar(k)
      mesh.position.set((s.peru?x:seaX[i]!)-(1-approach)*(i===1?3.35:2.46)+.07*size*sin(phase*.62),(.024+.024*sin(phase*1.46))*k,s.peru?z:seaZ[i]!)
      const turn=PI+yaw
      mesh.rotation.set(.035*sin(phase*1.77),turn,.021*cos(phase*1.46))
      wakes.value[i]!.set(mesh.position.x,mesh.position.z,turn,k)
    })
  }
  function pins(s:State){
    const list:Pin[]=[]
    if(s.peru){
      if(s.arrows)list.push({name:'沿岸风',at:coord(-.84,1.04,-1.87),color:'#bfadff'})
      if(s.arrows&&s.t>.12)list.push({name:'表水离岸',at:coord(-1.13,.14,1.41)})
      if(s.t>.24)list.push({name:'富营养冷水上涌',at:coord(-.25,-1.03,2.53),color:'#84efff'})
    }else{
      list.push({name:'日本暖流',at:coord(-3.56,.12,-3.31),color:'#ffb18f'},
        {name:'千岛寒流',at:coord(3.04,.13,-3.55),color:'#9edbff'})
      if(s.t>.24)list.push({name:'锋区混合',at:coord(1.53,-1.52,2.59)})
    }
    if(s.t>.48)list.push({name:'浮游生物',at:s.peru?coord(-3.1,-.21,2.4):coord(.35,-.24,2.44),color:'#caf474'})
    if(s.t>.69)list.push({name:'鱼群',at:s.peru?coord(-3.04,-1.5,2.2):coord(-1.57,-1.55,2.2)})
    return list
  }
  return {
    root,update,pins,polar:1.515,azimuth:.56,
    pose(view,s){
      if(view===1)return {eye:coord(s.peru?-1.55:0,12,4.86),target:coord(s.peru?-1.55:0,0,-2.21)}
      if(view===2)return {eye:coord(s.peru?-2.11:0,-.16,7.41),target:coord(s.peru?-1.61:0,-1.06,2.36)}
      return {eye:coord(s.peru?-1.2:0,s.peru?2.34:1.96,10.55),target:coord(s.peru?-1.22:0,s.peru?-.36:-.22,1.89)}
    }
  }
}
