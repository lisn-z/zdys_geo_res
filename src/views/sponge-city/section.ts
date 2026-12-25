import * as T from 'three'
import {group,kit,slab,type P} from './draw'
import type {Frame} from './lesson'

export const cutZ=13.6
export const overflowPath:[P,P]=[[21.1,-.86,13.46],[14.37,-1.66,13.46]]

// 溢流口在回用池顶部，与右侧雨水干管相接。三个管径下出口都在管内。
function overflowPipe(store:T.Group){
  const [[x,y],[endX,endY]]=overflowPath
  const length=Math.hypot(x-endX,y-endY)
  function layer(name:string,z:number,height:number,color:string){
    const part=slab(store,name,[(x+endX)/2,(y+endY)/2,z],[length,height,.024],color)
    part.rotation.z=Math.atan2(y-endY,x-endX)
    return part
  }
  layer('回用池溢流管',13.33,.4,'#e0e8dd')
  layer('回用池溢流管腔',13.36,.27,'#254a60')
  return layer('回用池溢流水',13.39,.21,'#249acb')
}

type Edge=[number,number,number,number]
// 只在建模时求一次岸坡三角形与切面的交线，保留不规则岸线和真实阶高。
function bankProfile(mesh:T.Mesh){
  const p=mesh.geometry.getAttribute('position'),indices=mesh.geometry.index!
  const edges:Edge[]=[]
  for(let i=0;i<indices.count;i+=3){
    const line:number[]=[]
    for(let j=0;j<3;j++){
      const a=indices.getX(i+j),b=indices.getX(i+(j+1)%3)
      const za=p.getZ(a),zb=p.getZ(b)
      if((za<cutZ)===(zb<cutZ))continue
      const f=(cutZ-za)/(zb-za)
      line.push(T.MathUtils.lerp(p.getX(a),p.getX(b),f),T.MathUtils.lerp(p.getY(a),p.getY(b),f))
    }
    if(line.length===4)edges.push(line as Edge)
  }
  return edges
}
function stepProfile(steps:T.InstancedMesh){
  const edges:Edge[]=[],matrix=new T.Matrix4()
  steps.geometry.computeBoundingBox()
  for(let i=0;i<steps.count;i++){
    steps.getMatrixAt(i,matrix)
    const {min,max}=steps.geometry.boundingBox!.clone().applyMatrix4(matrix)
    if(min.z<=cutZ&&max.z>=cutZ)edges.push([min.x,max.y,max.x,max.y])
  }
  return edges
}
function basinSection(wall:T.Group,name:string,edges:Edge[],surface:T.Mesh<T.BoxGeometry>){
  const profile=group(wall,name+'剖面')
  const bottom=-1.85
  const soil:number[]=[],indices:number[]=[]
  for(const [x,y,u,v] of edges){
    const i=soil.length/3
    soil.push(x,bottom,cutZ-.01,x,y,cutZ-.01,u,bottom,cutZ-.01,u,v,cutZ-.01)
    indices.push(i,i+1,i+2,i+1,i+2,i+3)
  }
  function sheet(label:string,tint:string){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(soil,3))
    geometry.setIndex(indices)
    const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide,color:tint}))
    mesh.name=name+'剖面'+label
    profile.add(mesh)
    return mesh
  }
  sheet('土层','#b27a4d')
  const water=sheet('水体','#259ac1')
  const pos=water.geometry.getAttribute('position')
  const half=surface.geometry.parameters.height/2
  let last=NaN
  return (enabled:boolean)=>{
    profile.visible=enabled
    water.visible=surface.visible
    const level=surface.position.y+half
    if(!enabled||!water.visible||level===last)return
    last=level
    let count=0
    for(let [x,y,u,v] of edges){
      if(level<=Math.min(y,v))continue
      // 台阶间的水体沿竖面截止，岸坡上的水体精确收至水面和坡脚的交点。
      if(y>level){x=T.MathUtils.lerp(x,u,(y-level)/(y-v));y=level}
      if(v>level){u=T.MathUtils.lerp(u,x,(v-level)/(v-y));v=level}
      pos.setXYZ(count++,x,y,cutZ-.01);pos.setXYZ(count++,x,level,cutZ-.01)
      pos.setXYZ(count++,u,v,cutZ-.01);pos.setXYZ(count++,u,level,cutZ-.01)
    }
    pos.needsUpdate=true
    water.geometry.setDrawRange(0,count/4*6)
    water.geometry.computeBoundingSphere()
  }
}
// 过透水步道、下沉广场和建筑蓄水池的横剖面。墙前 0.36 单位留给示踪动画。
export function subsurface(root:T.Group){
  const wall=group(root,'街区土层剖面')
  const lake=basinSection(wall,'湿地',bankProfile(root.getObjectByName('湿地岸坡') as T.Mesh),
    root.getObjectByName('湿地水面') as T.Mesh<T.BoxGeometry>)
  const plaza=basinSection(wall,'广场',stepProfile(root.getObjectByName('多级台阶 · 方构件') as T.InstancedMesh),
    root.getObjectByName('广场蓄水面') as T.Mesh<T.BoxGeometry>)
  const face=cutZ-.85
  const b=kit(wall,'土层与雨水管')
  b.box(0,-6.8,face-.5,420,10,1,'#9a603d')
  b.box(0,-9.25,face-.4,420,4.1,.86,'#78513d')
  b.box(0,-11.19,face-.3,420,1.32,.76,'#54423b')
  for(let x=-92;x<90;x+=.2){
    if((x>-39.4&&x< -16.6)||(x>-.51&&x<10.5))continue
    b.box(x,-.925,face-.5,.204,1.85,1,'#bf8655')
  }
  for(let i=0;i<5;i++)b.box(0,-2.1-i*.97,face+.018,180,.055+.02*i,.065,'#ad7450')
  const gravel=group(wall,'步道蓄渗层'),p=kit(gravel,'级配碎石')
  p.box(-6.4,-.82,face+.19,9.94,1.62,.24,'#846a54')
  for(let i=0;i<6;i++)for(let j=0;j<23;j++){
    const x=-11.14+j*.43+.08*(i%2)
    p.tuft(x,-.14-.257*i,face+.35,.229,.122,.084,['#ded4b1','#bcad96','#ebd6bb'][(i+j*7)%3]!,j*3)
  }
  p.finish()
  const store=group(wall,'地下回用设施'),tank=kit(store,'蓄水池')
  tank.box(27.6,-3.29,face+.18,13.6,5.67,.32,'#243e4c')
  for(const x of [20.8,34.4])tank.box(x,-3.28,face+.33,.39,6,.46,'#ebe1cc')
  for(const y of [-.49,-6.06])tank.box(27.6,y,face+.33,13.64,.32,.46,'#ebe1cc')
  tank.box(22.44,-1.23,face+.43,2.97,.24,.21,'#ede7b8')
  for(let j=0;j<6;j++)tank.box(22.65,-.83-j*.038,face+.34,2.15,.017,.24,'#6c9c89')
  tank.link([21.1,1.04,13],[21.1,-.82,13],.164,'#50c4c3')
  tank.link([21.1,-.82,13],[22.58,-.82,13],.164,'#50c4c3')
  tank.post(33.4,-3.02,13.16,.12,6.6,'#fdc669')
  tank.box(33.4,-5.54,13.14,.78,.59,.46,'#e89244')
  tank.finish()
  const spill=overflowPipe(store)
  const fill=slab(store,'回用池存水',[27.6,-5.86,face+.39],[13.19,5.16,.04],'#238ab8')
  const surface=slab(store,'回用池水位',[27.6,-5.86,face+.45],[13.19,.057,.04],'#7af3fa')
  const porousWater=slab(gravel,'孔隙含水',[ -6.4,-1.6,13.27],[9.92,1.56,.034],'#27b5cf')
  porousWater.material.transparent=true;porousWater.material.opacity=.48
  // 横剖切到街道雨水管，断面是圆形，纵向通往江岸。
  for(const x of [-14,14]){
    b.box(x,-.87,face+.15,.57,1.74,.3,'#556877')
  }
  b.finish()
  const flat=slab(wall,'广场路基',[5,-.84,face-.29],[11.1,1.68,.51],'#b17b4f')
  const oldPark=slab(wall,'公园地基',[-28,-.87,face-.27],[22.8,1.74,.48],'#bb8757')
  // 以圆缺表示管中水，横向连到调蓄池。颜色反映土层前期湿度。
  const mains=[-14,14].map(x=>{
    const collar=group(wall,'雨水管断面'),rim=kit(collar,'管壁')
    collar.position.set(x,-1.71,face)
    rim.link([0,0,0],[0,0,.39],.85,'#dad9cc',.85,40)
    rim.link([0,0,.35],[0,0,.43],.67,'#264359',.67,40)
    rim.finish()
    const geo=new T.BufferGeometry()
    const pos=new T.BufferAttribute(new Float32Array(33*2*3),3)
    const indices=[]
    for(let i=0;i<64;i+=2)indices.push(i,i+1,i+2,i+1,i+3,i+2)
    geo.setAttribute('position',pos);geo.setIndex(indices)
    const pipe=new T.Mesh(geo,new T.MeshBasicMaterial({color:'#1599cf',side:T.DoubleSide}))
    pipe.name='雨水管水位';pipe.frustumCulled=false
    pipe.position.set(x,-1.71,face+.49);wall.add(pipe)
    const shaft=slab(wall,'井内水位',[x,-.84,face+.47],[.36,1.65,.04],'#39bddd')
    return (h:Frame['water'],scale:number)=>{
      const full=h.pipeLevel
      collar.scale.set(scale,scale,1)
      pipe.scale.copy(collar.scale)
      pipe.visible=full>0
      shaft.visible=h.streetCm>.001
      if(!pipe.visible)return
      for(let i=0;i<=32;i++){
        const y=.664*(full*i/16-1),halfWidth=Math.sqrt(Math.max(0,.664**2-y*y))
        pos.setXYZ(i*2,-halfWidth,y,0);pos.setXYZ(i*2+1,halfWidth,y,0)
      }
      pos.needsUpdate=true
    }
  })
  const vault=group(wall,'地下调蓄池'),shell=kit(vault,'混凝土池体')
  shell.box(1,-5.19,face+.18,20,5.76,.27,'#233e50')
  for(const y of [-2.34,-8.04])shell.box(1,y,face+.33,20.34,.32,.5,'#dddecf')
  for(const x of [-9,11])shell.box(x,-5.19,face+.33,.36,5.76,.5,'#dde3db')
  for(const x of [-7.4,-3.2,1,5.2,9.4]){
    shell.box(x,-5.16,face+.53,.24,5.46,.19,'#9ebdc2')
    for(const y of [-2.73,-7.59])shell.box(x,y,face+.55,.58,.41,.16,'#ccdedc')
  }
  const branch=group(vault,'调蓄支管水流')
  for(const [x,edge] of [[-14,-8.54],[14,10.54]] as const){
    slab(branch,'竖管内水',[x,-2.71,face+.526],[.19,1.36,.027],'#249acb')
    slab(branch,'支管内水',[(x+edge)/2,-3.29,face+.526],[Math.abs(x-edge)+.19,.2,.027],'#249acb')
    shell.box(x,-2.69,face+.22,.54,1.67,.32,'#e0e8dd')
    shell.box((x+edge)/2,-3.29,face+.3,Math.abs(x-edge)+.54,.55,.25,'#e0e8dd')
    shell.box(x,-2.82,face+.41,.3,1.19,.05,'#254a60')
    shell.box((x+edge)/2,-3.29,face+.48,Math.abs(x-edge)+.3,.3,.05,'#254a60')
  }
  shell.finish()
  const pool=slab(vault,'调蓄池存水',[1,-7.87,face+.4],[19.62,5.35,.05],'#1c98c3')
  const gauge=slab(vault,'调蓄池水位',[1,-7.87,face+.44],[19.62,.072,.03],'#75ebf2')
  const arrows=[-1,1].map(sign=>{
    const arrow=group(vault,'分流与缓排')
    const a=kit(arrow,'调蓄支管流向')
    for(const d of [-1,1])a.link([.16,0,0],[-.12,d*.12,0],.049,'#b2fbff')
    a.finish()
    return {arrow,sign}
  })
  const wetSoil=slab(wall,'土层湿润程度',[0,-6.6,face+.09],[180,9.4,.01],'#22424c')
  wetSoil.material.transparent=true;wetSoil.material.depthWrite=false
  return (cut:boolean,v:Frame,time:number)=>{
    const {water:h,conditions:c,plan}=v
    wall.visible=cut
    if(!cut)return
    lake(plan.wetland);plaza(plan.plaza)
    wetSoil.material.opacity=[.02,.14,.33][c.soil]!
    const pipeScale=[.76,1,1.19][c.drain]!
    mains.forEach(update=>update(h,pipeScale))
    branch.visible=h.vaultFlow!==0
    vault.visible=c.vault
    pool.visible=gauge.visible=h.vaultLevel>0
    pool.scale.y=h.vaultLevel
    pool.position.y=-7.87+2.675*h.vaultLevel
    gauge.position.y=-7.87+5.35*h.vaultLevel
    for(const {arrow,sign} of arrows){
      arrow.visible=v.paths&&branch.visible
      const phase=(time*.63)%1
      const x=sign*14+(1+sign*9.6-sign*14)*(h.vaultFlow>0?phase:1-phase)
      arrow.position.set(x,-3.29,face+.62);arrow.rotation.z=sign*h.vaultFlow>0?Math.PI:0
    }
    store.visible=plan.storage;gravel.visible=plan.paving
    spill.visible=h.storageOverflow>0
    flat.visible=!plan.plaza;oldPark.visible=!plan.wetland
    const f=h.level.storage
    fill.visible=surface.visible=f>0
    fill.scale.y=f;fill.position.y=-5.89+2.58*f;surface.position.y=-5.89+5.16*f
    porousWater.visible=!!h.level.paving
    porousWater.scale.y=h.level.paving;porousWater.position.y=-1.61+.78*h.level.paving
  }
}
