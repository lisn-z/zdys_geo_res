import * as T from 'three'
import {center,width,ground,bedWater,surface,damZ,channelX} from './terrain'
import type {IceState} from './model'

const {floor,abs,min,max,sin}=Math
const ease=T.MathUtils.smoothstep
type Point=[number,number]
type Cell={nodes:Point[],u:number,z:number,offset:number,delay:number,crack:number}
// 用局部河道坐标划分裂缝，横向 -8 到 8 对应河槽左右岸，纵向与场景的 z 一致。
function polygons(random:()=>number){
  const points:Point[]=[],cells:Cell[]=[]
  for(let j=0;j<72;j++){
    const cols=5+floor(random()*3)
    for(let i=0;i<cols;i++)points.push([-8+(i+.12+.76*random())*16/cols,-108+3*(j+.12+.76*random())])
  }
  for(const [u,z] of points){
    let nodes:Point[]=[[-8,-108],[-8,108],[8,108],[8,-108]]
    for(const [x,y] of points){
      const a=x-u,b=y-z
      if(abs(a)>10||abs(b)>10||a===0&&b===0)continue
      const c=.5*(a*(u+x)+b*(z+y)),out:Point[]=[]
      for(let i=0;i<nodes.length;i++){
        const p=nodes[i]!,q=nodes[(i+1)%nodes.length]!
        const d=a*p[0]+b*p[1]-c,e=a*q[0]+b*q[1]-c
        if(d<=0)out.push(p)
        if((d<=0)!==(e<=0)){
          const f=d/(d-e)
          out.push([p[0]+f*(q[0]-p[0]),p[1]+f*(q[1]-p[1])])
        }
      }
      nodes=out
    }
    cells.push({u,z,nodes,offset:0,delay:random(),crack:random()})
  }
  return cells
}
// 冰盖沿河槽边缘终止。漫滩后新淹的地面不直接生成厚冰盖。
export function riverIce(){
  const centers:number[]=[],left:number[]=[],right:number[]=[],heights:number[]=[]
  const n=864
  for(let i=0;i<=n;i++){
    const z=i/4-108,c=center(z),y=bedWater(z),w=width(z)
    centers.push(c)
    for(const sign of [-1,1]){
      let l=0,r=w*1.14
      for(let k=0;k<9;k++){
        const d=(l+r)/2
        if(ground(c+d*sign,z)<y-.018)l=d
        else r=d
      }
      ;(sign<0?left:right).push(min(w*1.02,l))
    }
  }
  const at=(a:number[],z:number)=>{
    const p=max(0,min(n,(z+108)*4)),i=min(n-1,floor(p))
    return a[i]!+(a[i+1]!-a[i]!)*(p-i)
  }
  let channel:IceState['channel']='narrow'
  const refresh=(v:IceState)=>{
    channel=v.channel
    for(let i=0;i<=n;i++)heights[i]=surface(i/4-108,v)
  }
  return {refresh,atX:(u:number,z:number)=>channelX(at(centers,z)+u*at(u<0?left:right,z)/8,z,channel),
    atY:(z:number)=>at(heights,z),radius:(z:number)=>min(at(right,z),at(left,z))}
}
export type RiverIce=ReturnType<typeof riverIce>

export function coverAt(u:number,z:number,v:IceState,noise=.5){
  // +z 始终是上游。先后次序由两站冰情给出，反转流向时不能再把下游当成较冷的一端。
  const clear=v.defense==='store'?ease(damZ-z,3,9)+ease(z-damZ,1,5):1
  const cover=v.upIce+(v.downIce-v.upIce)*ease(-z,-2,2)
  // 岸边先封后融；偏差只作用于过渡期，整段封冻或完全开河时没有残缺。
  const bias=(noise-.5)*.24+(abs(u)/8-.5)*.72
  return clear*max(0,min(1,cover+4*cover*(1-cover)*bias))
}
export function iceSheet(parent:T.Group,river:RiverIce,random:()=>number){
  const cells=polygons(random)
  const tint=new T.Color(),rgb:number[]=[],idx:number[]=[]
  let n=0
  const paint=(hex:number,value:number)=>{
    tint.setHex(hex).multiplyScalar(value)
    rgb.push(tint.r,tint.g,tint.b)
  }
  for(const cell of cells){
    cell.offset=n
    const strength=.85+.14*cell.crack
    paint(0xe0f7ff,strength)
    n++
    for(let i=0;i<cell.nodes.length;i++){
      const a=n,b=cell.offset+1+((i+1)%cell.nodes.length)*3
      paint(0xa7dbe8,strength)
      paint(0x76bcce,strength)
      paint(0x2b7897,strength)
      idx.push(cell.offset,a,b,a,a+1,b,b,a+1,b+1,a+1,a+2,b+1,b+1,a+2,b+2)
      n+=3
    }
  }
  const position=new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',position);geometry.setIndex(idx)
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,opacity:.943})
  material.forceSinglePass=true
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 site;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n site=position.xz;')
    shader.fragmentShader=`
      varying vec2 site;
      float seed(vec2 p){ vec3 a=fract(p.xyx*vec3(.12237,.13817,.09753));a+=dot(a,a.yzx+27.14);return fract((a.x+a.y)*a.z);}
      float frost(vec2 p){
        vec2 q=floor(p),r=fract(p);r=r*r*(3.-2.*r);
        return mix(mix(seed(q),seed(q+vec2(1,0)),r.x),mix(seed(q+vec2(0,1)),seed(q+vec2(1)),r.x),r.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 q=site*vec2(.85,.68);
      float a=frost(q*.4);
      float b=frost(q*3.+a*1.4);
      float c=frost(q*10.+b);
      float ridge=smoothstep(.58,.72,.33*a+.36*b+.31*c);
      float veil=smoothstep(.31,.74,frost(q*vec2(.27,.14)+.6*a));
      diffuseColor.rgb*=mix(vec3(.58,.87,.965),vec3(1.07,1.,.985),veil)*(.87+.15*a+.107*b+.028*c);
      diffuseColor.rgb+=vec3(.136,.135,.112)*ridge;
    `)
  }
  const mesh=new T.Mesh(geometry,material)
  mesh.name='沿岸封冻、开裂与退冰';mesh.frustumCulled=false
  mesh.renderOrder=2
  parent.add(mesh)
  return (v:IceState)=>{
    mesh.visible=v.upIce>0||v.downIce>0
    if(!mesh.visible)return
    // 冰厚与覆盖率分开。薄冰透出水色，厚冰断面更深，露出水面的部分作纵向夸张。
    const thickness=.48+.52*v.thickness
    material.opacity=.69+.145*v.thickness
    material.color.setHex(v.thickness===0?0x99d7e8:v.thickness===1?0xe3f4fc:0xffffff)
    for(const {u,z,nodes,offset,delay,crack} of cells){
      const cover=coverAt(u,z,v,delay)
      // 多边形按面积比例缩放，边长取覆盖率的平方根。
      const amount=Math.sqrt(max(0,cover))*(.982+.015*crack)
      let k=offset
      const height=thickness*amount
      const y=(.141+.06*crack+.022*sin(13*z))*height
      position.setXYZ(k++,river.atX(u,z),river.atY(z)+y+.023*height,z)
      for(const [a,b] of nodes){
        const x=u+(a-u)*amount,w=z+(b-z)*amount
        const h=river.atY(w)
        const U=u+(a-u)*amount*.935,Z=z+(b-z)*amount*.935
        position.setXYZ(k++,river.atX(U,Z),river.atY(Z)+y,Z)
        const X=river.atX(x,w)
        position.setXYZ(k++,X,h+y*.71,w)
        position.setXYZ(k++,X,h-.47*height,w)
      }
    }
    position.needsUpdate=true
  }
}
