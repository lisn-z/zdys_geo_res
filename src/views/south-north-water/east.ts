import * as T from 'three'
import type { Transfer } from './model'
import type { XYZ,WaterPin } from '@/components/common/landform-lab/water-types'
import { center,high,stations,terrain,Batch } from './east-land'
import { facilities } from './east-works'
import {eastLayout} from './reach-layout'
import {landscape} from './landscape'

const stops=[69,39,-4,-50,-83]
const {abs,min,max}=Math
export function eastPosition(progress:number){
  const step=min(3,Math.floor(progress*4))
  return T.MathUtils.lerp(stops[step]!,stops[step+1]!,progress*4-step)
}
const poses:{eye:XYZ,target:XYZ}[]=[
  {eye:[0,556,41],target:[0,9,30]},
  {eye:[266,137,227],target:[0,34,-4]},
  {eye:[24,19,91],target:[4,4,69]},
  {eye:[15,19,49],target:[-5,8.25,39]},
  {eye:[60,78,45],target:[-.5,11,-5]},
  {eye:[55,38,-44],target:[0,17,-50]},
  {eye:[39,42,-75],target:[-4,14,-81]}
]
export function eastPose(i:number,cut=false):{eye:XYZ,target:XYZ}{
  if(i===3&&cut)return eastLayout.close({eye:[55,34,-48],target:[0,12,-50]})
  const pose=poses[i+2]??poses[0]!
  return i<0?pose:eastLayout.close(pose)
}
export function eastPins(v:Transfer):WaterPin[]{
  const marks:WaterPin[]=[
    {name:'长江',stage:0,at:[-7,.8,78],dx:-36,dy:25},
    {name:'江都抽水站',stage:0,at:[4,v.cut?5.8:9.1,66],dx:68,dy:-31},
    {name:v.cut?'提水机组':'梯级泵站',stage:1,at:[-5,v.cut?10.13:12.72,39],dx:v.cut?-113:-61,dy:-43},
    {name:'京杭大运河',stage:1,at:[2,8,26],dx:53,dy:-21},
    {name:'南四湖',stage:2,at:[-4,11.6,-5],dx:-57,dy:-28},
    {name:'东平湖',stage:2,at:[5,15.2,-30],dx:45,dy:-38},
    {name:'黄河',stage:3,at:[-11,16.8,-52],dx:-57,dy:-25},
    {name:v.cut?'河床下的隧洞':'穿黄入口',stage:3,at:v.cut?[1.24,8.4,-50]:[0,16.42,-37],dx:41,dy:39},
    {name:'自流北送',stage:3,at:[-.6,14.35,-68],dx:-53,dy:-28},
    {name:'北方受水区',stage:4,at:[8,15.3,-84],dx:54,dy:-39},
  ]
  if(v.cut&&v.stage===1)marks.push({name:'低处来水',stage:1,at:[-5,4.4,44],dx:-36,dy:42},{name:'高处出水',stage:1,at:[-5,8,34],dx:52,dy:-31})
  return marks
}

function transfer(root:T.Group,cut:T.Group,phase:{value:number}){
  const cursor={value:0},rate={value:0}
  const flat=new T.BufferGeometry(),points:number[]=[],coords:number[]=[],ids:number[]=[]
  for(const [first,last] of [[74,69],[63,42],[36,17],[11,-16],[-22,-37],[-64,-93]] as const){
    for(let i=0;i<=(first-last)*8;i++){
      const z=first-i/8,x=center(z),h=high(z)+.108
      const k=points.length/3
      for(const side of [-1,1]){points.push(x+side*1.77,h,z);coords.push(side,z)}
      if(i)ids.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  flat.setAttribute('position',new T.Float32BufferAttribute(points,3))
  flat.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  flat.setIndex(ids)
  const water=(pipes:boolean)=>new T.ShaderMaterial({
    transparent:!pipes,side:T.DoubleSide,depthWrite:pipes,
    uniforms:{cursor,rate,phase,isPipe:{value:Number(pipes)}},
    vertexShader:`
      varying vec2 data;
      uniform float isPipe;
      void main(){
        // 弯管和竖向提水段按中心线弧长推进，不能用管壁顶点的 z 当作里程。
        data=vec2(uv.x,mix(position.z,uv.y,isPipe));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float cursor,rate,phase,isPipe;
      varying vec2 data;
      void main(){
        float side=abs(data.x);
        float route=data.y;
        float open=step(.001,rate);
        float arrow=abs(mod(route+phase-1.21*side+4.,7.1)-3.55);
        float band=(1.-smoothstep(.115,.29,arrow))*(1.-smoothstep(.67,.80,side));
        float shine=(1.-smoothstep(.05,4.6,abs(route-cursor)))*open;
        vec3 base=mix(vec3(.018,.236,.48),vec3(.015,.72,.96),rate*.53);
        float opacity=(band+.16+.4*shine)*(1.-smoothstep(.81,1.,side))*open;
        if(isPipe>.5){
          opacity=1.;
          base=base*(.96-.34*side+.12*sin(route*2.+phase*2.));
          band=1.-smoothstep(.095,.33,abs(mod(route+phase,2.4)-1.2));
        }
        base=mix(base,vec3(.12,1.,1.),shine);
        if(isPipe>.5)base*=.82+.21*data.x-.25*side*side;
        base=mix(base,vec3(.94,1.,1.),band*open);
        gl_FragColor=vec4(base,opacity);
        #include <colorspace_fragment>
      }`
  })
  const stream=new T.Mesh(flat,water(false))
  stream.renderOrder=4;stream.name='运河北送方向与巡查位置'
  root.add(stream)
  const tubeMaterial=water(true)
  const cuffs=new Batch()
  function inlet(pts:XYZ[],radius:number,n:number){
    const line=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p)),false,'catmullrom',.23)
    const geo=new T.TubeGeometry(line,n,radius,14,false)
    const uv=geo.getAttribute('uv')
    const start=eastLayout.world(pts[0]![2]),end=eastLayout.world(pts[pts.length-1]![2])
    for(let i=0;i<=n;i++){
      const p=line.getPointAt(i/n)
      for(let j=0;j<=14;j++)uv.setXY(i*15+j,Math.cos(Math.PI*2*j/14),T.MathUtils.lerp(start,end,i/n))
      if(i%14===0){
        const d=line.getTangentAt(i/n).multiplyScalar(.088)
        cuffs.bar(p.clone().sub(d).toArray(),p.clone().add(d).toArray(),radius*1.126,0x8295a0)
      }
    }
    const mesh=new T.Mesh(geo,tubeMaterial)
    mesh.name=radius>.89?'穿黄有压隧洞':'泵站输水管'
    cut.add(mesh)
  }
  for(const z of stations)for(const d of [-2.04,0,2.04]){
    const x=center(z)+d,h=high(z+3)
    inlet([[x,h-.23,z+3.55],[x,h-.23,z+1.65],[x,h+.22,z+1.28],[x,h+.94,z+1.2],
      [x,h+3.06,z-1.31],[x,h+3.15,z-2.25],[x,h+3.15,z-3.33]],.58,39)
  }
  for(const x of [-1.21,1.21]){
    const line:XYZ[]=[]
    for(let i=0;i<=60;i++){
      const z=-35.5-i*.5
      const depth=.96*(1-T.MathUtils.smoothstep(-z,37,43)+T.MathUtils.smoothstep(-z,58,64))
      line.push([x,high(z)-depth,z])
    }
    inlet(line,.994,154)
  }
  cuffs.finish(cut,'钢管接缝',false)
  const signal=new T.Mesh(new T.TorusGeometry(1.11,.17,8,36).rotateX(Math.PI/2),new T.MeshBasicMaterial({color:0xffde54}))
  signal.name='当前巡查点'
  // 锥尖默认指向 +Y，与下方 setFromUnitVectors 的起始方向保持一致。
  const tip=new T.Mesh(new T.ConeGeometry(.45,1.09,12),new T.MeshBasicMaterial({color:0xffdd47}))
  tip.name='巡查点北送方向'
  // 巡查环和箭头使用局部坐标，只映射它们每帧的中心位置。
  eastLayout.place(root)
  root.add(signal,tip)
  return (v:Transfer,r:number)=>{
    const z=eastPosition(v.progress)
    cursor.value=eastLayout.world(z);rate.value=r
    stream.visible=r>0
    const underground=z< -37&&z> -64
    const pump=stations.find(p=>abs(p-z)<7)
    signal.visible=tip.visible=r>0&&(!underground||v.cut)
    const inPipe=T.MathUtils.smoothstep(-z,37,40)*(1-T.MathUtils.smoothstep(-z,61,64))
    let h=high(z)+.42+.83*inPipe
    if(pump!==undefined){
      const clearance=v.cut?high(z)+1.31:high(pump-3)+5.49
      h=T.MathUtils.lerp(clearance,h,T.MathUtils.smoothstep(abs(z-pump),3,7))
    }
    signal.position.set(T.MathUtils.lerp(center(z),1.21,inPipe),h,eastLayout.world(z+max(0,z-68)*1.75))
    tip.position.copy(signal.position)
    tip.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,
      new T.Vector3(center(z-.3)-center(z+.3),0,eastLayout.world(z-.3)-eastLayout.world(z+.3)).normalize())
  }
}
export function east(root:T.Group):(v:Transfer,t:number)=>void{
  const front=new T.Group(),section=new T.Group(),outer=new T.Group()
  root.add(front,section,outer)
  const phase={value:0},riverTime={value:0}
  const river=terrain(root,front,section,phase,riverTime)
  landscape(root,false,()=>river)
  const spin=facilities(root,front,outer,section)
  const flow=transfer(root,section,phase)
  let previous=-1
  return (v,t)=>{
    const rate=v.pump&&v.built?v.amount:0
    if(v.motion&&previous>=0){
      const dt=max(0,min(.17,t-previous))
      phase.value+=dt*rate*4.15
      riverTime.value+=dt*3
    }
    previous=t
    front.visible=outer.visible=!v.cut;section.visible=v.cut
    spin(phase.value*1.58,v.cut)
    flow(v,rate)
  }
}
