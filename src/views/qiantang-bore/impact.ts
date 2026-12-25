import * as T from 'three'
import {crest,east,ground,randomSource,shore,station} from './coast'
import {smooth,surface,type Bore} from './model'

// 海塘前一段随潮头移动的网格。每一行由江中水面连续爬到实际迎水坡，
// 只有冲高部分的薄边会破碎，飞沫从该处抛出，回落时向江心散开。
const samples=31
const start=-3
const vertex=`
  uniform vec4 bank[${samples}];
  uniform float water[${samples}];
  uniform float clock,force,front;
  uniform sampler2D grain;
  varying vec3 place;
  varying vec4 wave;
  #include <fog_pars_vertex>
  #ifdef SPRAY
    attribute vec4 seed;
  #endif
  void main(){
    #ifdef SPRAY
      float u=seed.x, t=.79, side=seed.y;
    #else
      float u=position.x, t=position.y, side=position.z;
    #endif
    float k=u*${(samples-1).toFixed(1)};
    int lo=min(int(k),${samples-2});
    vec4 rim=mix(bank[lo],bank[lo+1],k-float(lo));
    float level=mix(water[lo],water[lo+1],k-float(lo));
    float z=side<0.?rim.x:rim.y, foot=side<0.?rim.z:rim.w;
    float d=k+(${start.toFixed(1)});
    float x=front+d;
    // 冲高区紧跟一线潮，后面逐渐退为沿塘翻滚的余浪。
    float c=clock+side*1.7;
    float burst=.5+.5*sin(d*.49-4.1*c+.65*sin(d*.96-c*2.2));
    float energy=force*smoothstep(-1.6,2.1,d)*(1.-smoothstep(1.9,16.,d));
    float wake=force*smoothstep(1.,5.,d)*(1.-smoothstep(5.,26.,d));
    float ripple=sin(2.5*d-5.8*c)+.52*sin(4.77*d+4.1*c)+.24*cos(11.5*d-8.4*c);
    float fan=energy*(2.17+2.23*burst+.21*ripple);
    float edge=smoothstep(.35,.79,t);
    float run=pow(smoothstep(.0,.8,t),1.51);
    float boil=sin(21.*t-5.2*c+1.54*d+.61*ripple)+.48*cos(42.*t+3.3*d-8.*c);
    float wash=(energy+wake*.58)*(.54+.26*boil+.15*ripple);
    float roll=smoothstep(.79,1.,t);
    float y=level+run*fan+wash+.2*edge*energy*ripple;
    y-=1.33*(1.-smoothstep(.0,.26,t))+.68*(1.-max(energy,wake));
    // 水片从坡脚爬升，顶端逐渐变薄，反卷的一侧重新没入水体。
    float slope=4.*clamp((y-foot)/(${crest.toFixed(2)}-foot),0.,1.);
    float reach=9.8+3.7*wake+1.21*ripple+.66*boil;
    float gap=.12+reach*pow(1.-smoothstep(-.17,.92,t),1.23);
    float throwBack=energy*edge*(.44+.31*ripple+.26*boil);
    float outwards=slope-gap-throwBack;
    #ifdef SPRAY
      // 每个水滴沿短抛物线离开浪尖。高度、初始速度与当前冲高水片有关。
      float life=fract(seed.z+clock*(.95+seed.w*.66));
      float speed=seed.w;
      float strength=energy*(.39+.61*burst);
      float lift=(1.68+3.86*speed)*strength;
      x+=life*(position.z*4.8-3.2);
      y+=lift*3.7*life*(1.-life)-life*life*(fan+.45);
      outwards+=(2.8*position.z-2.2)*strength*life*2.7;
      float alpha=smoothstep(.01,.1,life)*(1.-smoothstep(.44,.98,life))*strength;
      wave=vec4(position.xy,alpha*(seed.z<.21?.28:1.),position.z);
    #else
      y-=roll*(fan+2.3);
      outwards+=roll*.74;
      wave=vec4(d,t,energy,wake);
    #endif
    place=vec3(x,y,z+side*outwards);
    vec4 mvPosition=modelViewMatrix*vec4(place,1.);
    #ifdef SPRAY
      float r=(.023+.105*position.z)*(.6+strength);
      if(seed.z<.21)r*=2.7;
      mvPosition.xy+=position.xy*vec2(r,r*(1.+abs(.5-life)*2.8));
    #endif
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`

const fragment=`
  uniform float clock;
  uniform sampler2D grain;
  varying vec3 place;
  varying vec4 wave;
  #include <fog_pars_fragment>
  void main(){
    #ifdef SPRAY
      float alpha=(1.-smoothstep(.05,1.,dot(wave.xy,wave.xy)))*wave.z;
      gl_FragColor=vec4(.98,.99,.96,alpha);
    #else
      float d=wave.x, t=wave.y;
      vec2 uv=vec2(d+.29*sin(11.*t-2.1*clock),t*13.-4.35*clock);
      vec2 wash=texture2D(grain,uv*.0028).rg;
      float folds=texture2D(grain,uv*vec2(.009,.004)+.006*wash).b;
      float cells=texture2D(grain,uv*.026+.007*folds).g;
      vec3 n=normalize(cross(dFdx(place),dFdy(place)));
      float light=clamp(.68+.27*dot(n,normalize(vec3(-.38,1.,.47))),.35,1.);
      float foam=.2*wash.x+.36*folds+.29*cells+.27*smoothstep(.27,.78,t);
      vec3 river=mix(vec3(.265,.249,.159),vec3(.36,.37,.31),wash.y);
      vec3 bubbles=mix(vec3(.44,.47,.42),vec3(1.,.99,.92),light*.79+.28*cells);
      vec3 color=mix(river,bubbles,smoothstep(.27,.72,foam+.06*wave.z));
      float wet=smoothstep(.01,.28,max(wave.z,wave.w));
      float broken=smoothstep(.42,.83,t)*smoothstep(.23,.84,.52*cells+.48*folds);
      float alpha=wet*smoothstep(.03,.28,t+.11*folds)*(1.-smoothstep(.60,.88,t+.13*(.5-cells)))*(1.-.72*broken);
      gl_FragColor=vec4(color,alpha);
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

function strip(){
  const points:number[]=[],indices:number[]=[]
  const nx=144,ny=25
  for(const side of [-1,1]){
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const k=points.length/3
      points.push(i/nx,j/ny,side)
      if(i&&j)indices.push(k-nx-2,k-nx-1,k,k-nx-2,k,k-1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setIndex(indices)
  return g
}

function droplets(){
  const random=randomSource(248),points:number[]=[],seeds:number[]=[],indices:number[]=[]
  for(const side of [-1,1])for(let i=0;i<1380;i++){
    const k=points.length/3
    const u=.084+.49*random(),phase=random(),speed=random(),size=random()
    for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]] as const){
      points.push(x,y,size)
      seeds.push(u,side,phase,speed)
    }
    indices.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('seed',new T.Float32BufferAttribute(seeds,4))
  g.setIndex(indices)
  return g
}

export function bankImpact(root:T.Group,grain:T.Texture){
  const bank=Array.from({length:samples},()=>new T.Vector4())
  const water=new Float32Array(samples)
  const clock={value:0},force={value:0},front={value:0}
  function layer(spray:boolean){
    const material=new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,fog:true,
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),bank:{value:bank},water:{value:water},grain:{value:grain},clock,force,front},
      vertexShader:vertex,fragmentShader:fragment,defines:spray?{SPRAY:1}:{}
    })
    material.forceSinglePass=true
    const mesh=new T.Mesh(spray?droplets():strip(),material)
    mesh.name=spray?'冲高浪尖的飞沫':'贴塘冲高与回落的水片'
    mesh.renderOrder=spray?4:1
    mesh.frustumCulled=false
    root.add(mesh)
    return mesh
  }
  const runUp=layer(false),drops=layer(true)
  let last:Bore|undefined
  return (v:Bore,time:number)=>{
    force.value=smooth(26,88,v.strength)
    runUp.visible=drops.visible=force.value>0
    if(!runUp.visible)return
    clock.value=time
    if(last===v)return
    last=v
    front.value=east(v.progress)
    for(let i=0;i<samples;i++){
      const x=front.value+start+i
      const a=shore(v,x,-1),b=shore(v,x,1)
      bank[i]!.set(a,b,ground(v,x,a),ground(v,x,b))
      // 近岸波前较中槽滞后，与主水面上的弯曲方向一致。
      water[i]=surface(v,station(x-1.52))
    }
  }
}
