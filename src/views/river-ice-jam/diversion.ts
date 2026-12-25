import * as T from 'three'
import type {WaterPin} from '@/components/common/landform-lab/water-types'
import {instance} from './land-trees'
import type {IceState} from './model'
import {gateZ,pondX,pondZ,flatBase,ground,cutBank,inletZ,inletFloor,tail,channelX} from './terrain'

// 开闸后先让水头走完引渠，再按累计分流量展开滩地水面。
const pondLevel=(v:IceState)=>flatBase+1.34*Math.sqrt(v.retained)*T.MathUtils.smoothstep(v.progress,.43,.49)
export function diversionPins(v:IceState):WaterPin[]{
  if(v.defense!=='divert')return []
  const active=v.gateOpen>0
  return [
    {name:active?'开闸分流':v.retained?'已关闸':'分凌闸关闭',at:[0,7.2,gateZ],stage:1,dx:14,dy:-29},
    {name:pondLevel(v)>flatBase?'滩地蓄水':'预定分凌区',at:[pondX,pondLevel(v)+.3,pondZ],stage:3,dx:-25,dy:30}
  ]
}

function sluice(parent:T.Group){
  const gate=new T.Group()
  gate.position.z=gateZ
  parent.add(gate)
  const shutter=new T.Group()
  gate.add(shutter)
  const concrete=0xd8c7a2,stone=0x9c927c,steel=0x235272,rail=0xe99d31
  const box=new T.BoxGeometry()
  const block=instance(gate,box,16).at
  const leaf=instance(shutter,box,4,false).at
  shutter.name='分凌闸门叶'
  // 两侧翼墙嵌进岸坡，门叶下缘落在渠底。闸门上提后，水从门下通过。
  for(const side of [-1,1]){
    block(0,3.52,side*4.16,2.44,5.38,3.23,stone)
    block(0,6.27,side*4.16,2.72,.29,3.35,concrete)
    block(0,4.98,side*2.57,2.5,8.43,.71,concrete)
    block(0,9.5,side*2.57,.91,.52,.8,steel)
    block(0,7.2,side*1.5,.18,4.47,.18,steel)
  }
  block(0,9.12,0,2.04,.52,6.49,stone)
  block(0,9.66,0,1.62,.7,4.11,rail)
  block(0,10.14,0,2.13,.26,5.3,steel)
  leaf(0,3.81,0,.52,5.54,4.56,steel)
  for(const y of [1.38,3.65,5.97])leaf(-.25,y,0,.28,.26,4.53,rail)
  return shutter
}

// 用稀疏的界桩示意低滩范围，仅在选择分凌工程时出现。
function markers(root:T.Group){
  const batch=instance(root,new T.BoxGeometry(),30)
  batch.mesh.name='分凌区界桩'
  const points:{x:number,y:number,z:number}[]=[]
  for(let i=0;i<11;i++){
    const a=i*Math.PI*2/11
    let x=pondX,z=pondZ
    for(let r=.5;r<28;r+=.25){
      x=pondX+r*Math.cos(a);z=pondZ+1.3*r*Math.sin(a)
      if(ground(x,z)>2.34)break
    }
    if(x>pondX&&Math.abs(z-inletZ(x))<5)continue
    points.push({x,y:ground(x,z),z})
  }
  let shape:IceState['channel']|undefined
  return (v:IceState)=>{
    if(shape===v.channel)return
    shape=v.channel
    batch.mesh.count=0
    for(const p of points){
      const x=channelX(p.x,p.z,shape)
      batch.at(x,p.y+.45,p.z,.17,1.23,.17,0x705438)
      batch.at(x,p.y+1.11,p.z,.26,.48,.26,0xffb92e)
      batch.at(x,p.y+1.43,p.z,.26,.16,.26,0xfff5db)
    }
    batch.mesh.instanceMatrix.needsUpdate=true
    batch.mesh.computeBoundingSphere()
  }
}

// 与岸坡共用半格采样和三角形方向。低地按蓄水量逐步漫滩，闸口来水沿坡降汇入。
function inlet(root:T.Group){
  const pos:number[]=[],index:number[]=[],section:number[]=[]
  const cols=81
  for(let j=0;j<=80;j++)for(let i=0;i<cols;i++){
    const x=(i-80)*.5,z=6+j*.5,k=j*cols+i
    pos.push(x,cutBank(x,z,ground(x,z)),z)
    section.push(z-inletZ(x),inletFloor(x),-x)
    // 河道在远端转弯，裁掉与干流重叠的两个角，避免积水穿过堤岸着色。
    if(i&&j&&(x<=-7||Math.abs(z-gateZ)<9))index.push(k-cols-1,k-1,k,k-cols-1,k,k-cols)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('canal',new T.Float32BufferAttribute(section,3))
  g.setIndex(index)
  const u={pond:{value:0},head:{value:0},opening:{value:0},travel:{value:0},front:{value:0}}
  const m=new T.ShaderMaterial({
    uniforms:u,
    vertexShader:`
      attribute vec3 canal;
      uniform float pond,head,opening,front;
      varying vec4 stream;
      void main(){
        vec3 p=position;
        float dist=canal.z;
        float flow=(1.-smoothstep(2.4,4.8,abs(canal.x)))*(1.-smoothstep(front,front+1.8,dist));
        float depth=mix(1.07,head-1.04,1.-smoothstep(0.,4.,dist));
        float jet=canal.y+opening*depth;
        float h=mix(pond,max(pond,jet),flow);
        stream=vec4(dist,canal.x,h-p.y,flow*opening);
        p.y=h;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float travel;
      varying vec4 stream;
      float hash(vec2 p){
        vec3 h=fract(p.xyx*vec3(.1031,.1030,.0973));
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float noise(vec2 p){
        vec2 a=floor(p),b=fract(p);
        b=b*b*(3.-2.*b);
        return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),
                   mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
      }
      void main(){
        if(stream.z<=.005)discard;
        float side=stream.y;
        float phase=stream.x-travel;
        float wave=noise(vec2(phase*1.36,side*4.));
        float glint=noise(vec2(phase*.65,side*1.85+wave));
        float wind=noise(vec2(2.2*stream.x,side*4.8+.6*wave));
        float jet=stream.w*(1.-smoothstep(1.7,3.1,abs(side)));
        float foam=smoothstep(.46,.94,.61*wave+.39*glint)*jet*(.27+.73*(1.-smoothstep(1.,6.,stream.x)));
        float trail=abs(mod(phase+.86*abs(side)+2.75,5.5)-2.75);
        float tip=(1.-smoothstep(.1,.3,trail))*(1.-smoothstep(.88,1.58,abs(side)));
        vec3 water=mix(vec3(.166,.484,.435),vec3(.017,.19,.254),smoothstep(0.,1.8,stream.z));
        water*=.79+.17*wind+.29*glint;
        water+=vec3(.31,.45,.5)*smoothstep(.74,.938,.68*wind+.32*glint);
        water+=vec3(.13,.25,.24)*(1.-smoothstep(.0,.085,stream.z));
        water=mix(water,vec3(.83,.99,1.),clamp(.86*foam+tip*jet,0.,1.));
        gl_FragColor=vec4(water,1.);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(g,m)
  mesh.name='分凌渠与滞蓄水面';mesh.frustumCulled=false
  root.add(mesh)
  const plane=g.getAttribute('position')
  let shape:IceState['channel']='narrow'
  return (v:IceState,dt:number,opening:number)=>{
    if(shape!==v.channel){
      shape=v.channel
      for(let k=0;k<plane.count;k++)plane.setX(k,channelX(pos[k*3]!,pos[k*3+2]!,shape))
      plane.needsUpdate=true
    }
    mesh.visible=v.retained>0
    u.pond.value=pondLevel(v)
    u.head.value=Math.min(tail(gateZ,v),3.17)
    u.opening.value=opening
    u.front.value=21*T.MathUtils.smoothstep(v.progress,.36,.43)
    u.travel.value+=dt*opening*v.inflow*6
  }
}

export function diversion(root:T.Group){
  const works=new T.Group()
  works.name='应急分凌';works.visible=false
  root.add(works)
  const shutter=sluice(works),flow=inlet(works),mark=markers(works)
  return (v:IceState,dt:number)=>{
    works.visible=v.defense==='divert'
    if(!works.visible)return
    mark(v)
    const opening=v.gateOpen
    shutter.position.y=2.26*opening
    flow(v,v.motion?dt:0,opening)
  }
}
