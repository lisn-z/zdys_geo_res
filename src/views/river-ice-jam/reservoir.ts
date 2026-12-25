import * as T from 'three'
import type {WaterPin} from '@/components/common/landform-lab/water-types'
import {instance} from './land-trees'
import {center,damZ,poolLevel,tail} from './terrain'
import type {IceState} from './model'

const damX=center(damZ)

export function reservoirPins(v:IceState):WaterPin[]{
  if(v.defense!=='store')return []
  return [
    {name:v.inflow>v.release?'水库拦蓄':'上游水库',at:[center(damZ+8),poolLevel(v)+.25,damZ+8],stage:0,dx:-23,dy:-31},
    {name:v.inflow>v.release?'减小下泄':'闸门出流',at:[damX,tail(damZ-3,v)+.5,damZ-3],stage:1,dx:37,dy:29}
  ]
}

// 坝轴沿 x，库区在 +z 侧。两岸坝肩埋入岸坡，闸墩、闸板和射流共用三个孔口。
function barrage(parent:T.Group){
  const concrete=0xd1d2c7,trim=0xebe6ce,steel=0x435970,iron=0x778da2,ochre=0xe49839
  const body=instance(parent,new T.BoxGeometry(),140)
  body.mesh.name='拦河坝、检修桥与闸门启闭机'
  const box=body.at
  const wedge=new T.BoxGeometry()
  const p=wedge.getAttribute('position')
  for(let i=0;i<p.count;i++)if(p.getY(i)<0&&p.getZ(i)<0)p.setZ(i,-1.94)
  wedge.computeVertexNormals()
  const wings=instance(parent,wedge,2)
  wings.mesh.name='重力坝挡水段'
  for(const side of [-1,1]){
    wings.at(side*13.3,3.25,-.09,14.6,7.8,2.23,concrete)
    box(side*13.3,7.09,-.05,14.6,.2,2.51,iron)
    // 库侧红白水尺，蓄水时由下至上被水淹没。
    for(let j=0;j<12;j++)box(side*7.2,4.34+j*.23,1.13,.48,.23,.25,j%2?0xfff9e6:0xc14327)
  }
  for(const x of [-6,-2,2,6]){
    box(x,3.4,-.62,.74,7.6,3.96,concrete)
    box(x,3.12,-2.76,.54,7.03,.36,0x9bacae)
    box(x,7.21,-.55,.88,.23,4.2,trim)
    box(x,7.83,-.12,.64,1.33,1.24,concrete)
  }
  box(0,7.3,0,40.4,.33,2.46,trim)
  for(const side of [-1,1]){
    box(0,7.82,side*1.14,37.4,.1,.1,steel)
    for(let i=-12;i<=12;i++)box(i*1.55,7.61,side*1.14,.09,.45,.09,iron)
  }
  const leaves=new T.Group()
  parent.add(leaves)
  const gate=instance(leaves,new T.BoxGeometry(),40,false)
  gate.mesh.name='钢闸门与横梁'
  for(const x of [-4,0,4]){
    box(x,8.51,-.14,3.64,.28,1.62,ochre)
    box(x,8.97,-.16,2.23,.69,1.33,trim)
    box(x,9.38,-.16,2.6,.17,1.63,steel)
    for(const side of [-1,1]){
      box(x,8.98,-.16+side*.675,1.68,.35,.06,steel)
      box(x+side*.96,7.96,-.33,.115,1.02,.115,steel)
    }
    gate.at(x,.5,-.21,3.32,1,.74,steel)
    for(const side of [-1,1]){
      for(let j=0;j<4;j++)gate.at(x,.06+j*.29,-.21+side*.43,3.28,.066,.16,iron)
      gate.at(x,.04,-.21+side*.5,3.3,.08,.13,ochre)
    }
  }
  return leaves
}

// 每孔射流由闸底接到随壅水涨落的尾水面。越过落水点后沿河弯扩散、消能。
function spillway(parent:T.Group){
  const positions:number[]=[],uv:number[]=[],indices:number[]=[]
  const cols=17,rows=45
  for(const gate of [-4,0,4])for(let j=0;j<rows;j++){
    const d=.5+j*.25,bend=T.MathUtils.smoothstep(d,3,10)
    const axis=gate+(center(damZ-d)-damX)*bend
    for(let i=0;i<cols;i++){
      const u=i/8-1,k=positions.length/3
      positions.push(axis+u*(1.6+.39*bend),0,-d)
      uv.push(u,d)
      if(i&&j)indices.push(k-cols-1,k-cols,k,k-cols-1,k,k-1)
    }
  }
  const g=new T.BufferGeometry(),points=new T.Float32BufferAttribute(positions,3)
  g.setAttribute('position',points.setUsage(T.DynamicDrawUsage))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices)
  const uniforms={
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    gap:{value:0},reach:{value:0},travel:{value:0}
  }
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,fog:true,
    vertexShader:`
      #include <fog_pars_vertex>
      uniform float gap,reach;
      varying vec3 path;
      void main(){
        path=vec3(uv,position.x);
        float r=(uv.y-.5)/reach;
        vec3 p=position;
        p.y+=.046+gap*max(0.,1.-r*r)*(1.-pow(abs(uv.x),16.));
        vec4 mvPosition=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform float travel,reach;
      varying vec3 path;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1231,.1137,.1073));
        q+=dot(q,q.yzx+34.1);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),u=fract(p);
        u=u*u*(3.-2.*u);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
      }
      void main(){
        float d=path.y-.5;
        float wake=smoothstep(reach-.7,reach+.5,d);
        float x=path.x+.053*path.z;
        float s=d-travel;
        float streak=noise(vec2(x*13.,s*1.6));
        float froth=noise(vec2(path.x*7.,s*3.2)+streak*.86);
        float splash=1.-smoothstep(0.,1.82,abs(d-reach+.38*(streak-.5)));
        float white=clamp(.5*streak+froth*(.32+.52*wake)+.6*splash,0.,1.);
        float edge=abs(path.x)+wake*(.45*(froth-.5)+.1);
        float fade=1.-smoothstep(.78,1.,edge);
        fade*=1.-smoothstep(reach+.56,10.7,d);
        vec3 color=mix(vec3(.026,.37,.48),vec3(.88,.99,1.),white);
        gl_FragColor=vec4(color,mix(1.,fade,wake));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  })
  const mesh=new T.Mesh(g,mat)
  mesh.name='闸下出流与消能水花';mesh.frustumCulled=false
  parent.add(mesh)
  let lastLevel=NaN
  return (v:IceState,gap:number,release:number,dt:number)=>{
    if(v.level!==lastLevel){
      for(let j=0;j<rows;j++){
        const y=tail(damZ-.5-j*.25,v)
        for(let lane=0;lane<3;lane++){
          const start=(lane*rows+j)*cols
          for(let i=start;i<start+cols;i++)points.setY(i,y)
        }
      }
      points.needsUpdate=true
      lastLevel=v.level
    }
    uniforms.gap.value=gap
    uniforms.reach.value=2.2+3*release
    uniforms.travel.value+=dt*(2.6+release*4.2)
  }
}

export function reservoir(root:T.Group){
  const group=new T.Group()
  group.name='水库调度';group.position.set(damX,0,damZ)
  group.visible=false
  root.add(group)
  const gates=barrage(group),spill=spillway(group)
  let last=0
  return (v:IceState,time:number)=>{
    const dt=v.motion?Math.max(0,time-last):0
    last=time
    group.visible=v.defense==='store'
    if(!group.visible)return
    const release=v.release
    const river=tail(damZ-.5,v)
    const gap=Math.min((poolLevel(v)-river)*.8,release*2.15)
    gates.position.y=river+gap
    gates.scale.y=7.17-gates.position.y
    spill(v,gap,release,dt)
  }
}
