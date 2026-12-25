import * as T from 'three'
import {canopy,leaves} from './groves'
import type {XYZ} from '@/components/common/landform-lab/water-types'
const {sin,cos,abs,max,min,floor}=Math
const {smoothstep:s,lerp}=T.MathUtils
export const stations=[66,39,14,-19]
export const center=(z:number)=>4-9*s(61-z,0,17)+13*s(34-z,0,15)-10*s(9-z,0,23)+2*s(-24-z,0,9)-5*s(-66-z,0,14)
export const high=(z:number)=>{
  let h=.8
  for(const p of stations)h+=3.6*s(p-z,-3,3)
  return h-6.8*s(-z,37,45)+6.3*s(-z,56,64)-1.7*T.MathUtils.clamp((-z-64)/19,0,1)
}
export const widths=(z:number)=>{
  const q=s(z,-18,-7)*(1-s(z,1,10)),r=s(z,-36,-31)*(1-s(z,-30,-23))
  const extra=s(z,69,74)*3.1+(1-s(z,-87,-80))*4
  return [2.8+q*(18+2.6*sin(z*.53))+r*9+extra,2.8+q*(8+2.8*cos(z*.69))+r*13+extra] as const
}
export const bank=(z:number,side:number)=>center(z)+side*widths(z)[side===1?1:0]
export const yang=(x:number)=>81+3.6*sin(.084*(x-4))+.8*sin(.24*(x-4))
export const yellow=(x:number)=>-50+2.8*sin(.091*x)+.7*sin(.21*x)
// 受水区的城市和水厂共用整平台地。岸坡和干渠仍按水位向北缓降。
export const cityGrade=13.86
const bed=(x:number,z:number)=>{
  const hz=high(z),a=abs(z-yellow(x)),b=abs(z-yang(x)),u=abs(x-center(z))-widths(z)[x>center(z)?1:0]
  let land=hz+.86
  if(z<=-37&&z>=-64){
    land=lerp(15.56,16.06,s(z,-64,-37))+2.32*(1-s(a,7.1,12))
    land=lerp(14.6,land,s(a,5.4,7.7))
  }else if(z>69){
    land=lerp(-1.52,land,s(b,6.4+.5*sin(.44*x),9.6))
  }
  if(z>=-37&&z<=74||z<=-64)land=min(land,lerp(hz-1.26,hz+.86,s(u,-.73,.77)))
  if(z< -67){
    if(z< -97)land=hz+.86
    const town=s(-z,67,69)*s(-x,9,12)*(1-s(-x,38,42))
    const plant=s(-z,73,76)*s(x,0,1)*(1-s(x,21,24))
    land=lerp(land,cityGrade,max(town,plant))
  }
  const wild=s(abs(x),38,93)
  return land+wild*s(b,10,16)*s(a,8,14)*(2.85+1.25*sin(x*.15)*cos(z*.21)+4.65*sin(.069*x+.084*z)**2)
}
export const grade=bed
export const inWindow=(x:number,z:number)=>x>=0&&x<=36&&z>=-64&&z<=-37
export class Batch{
  data=new Map<string,{m:T.Matrix4[],c:number[]}>()
  private at=new T.Vector3()
  private size=new T.Vector3()
  private quat=new T.Quaternion()
  private put(kind:string,x:number,y:number,z:number,w:number,h:number,d:number,c:number,q:T.Quaternion){
    if(!this.data.has(kind))this.data.set(kind,{m:[],c:[]})
    const pack=this.data.get(kind)!
    pack.m.push(new T.Matrix4().compose(this.at.set(x,y,z),q,this.size.set(w,h,d)))
    pack.c.push(c)
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,c:number,a=0){
    this.put('box',x,y,z,w,h,d,c,this.quat.setFromAxisAngle(T.Object3D.DEFAULT_UP,a))
  }
  cyl(x:number,y:number,z:number,r:number,h:number,c:number){
    this.put('cyl',x,y,z,r,h,r,c,this.quat.identity())
  }
  crown(x:number,y:number,z:number,r:number,c:number){
    this.put('crown',x,y,z,r,r*1.34,r,c,this.quat.setFromAxisAngle(T.Object3D.DEFAULT_UP,x+z))
  }
  bar(a:XYZ,b:XYZ,r:number,c:number){
    const d=new T.Vector3(...b).sub(new T.Vector3(...a))
    this.put('cyl',(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,d.length(),r,c,this.quat.setFromUnitVectors(T.Object3D.DEFAULT_UP,d.normalize()))
  }
  finish(root:T.Group,name:string,cast=true){
    const color=new T.Color()
    for(const [kind,{m,c}] of this.data){
      const geo=kind==='cyl'?new T.CylinderGeometry(1,1,1,12):kind==='box'?new T.BoxGeometry():canopy()
      const mesh=new T.InstancedMesh(geo,kind==='crown'?leaves():new T.MeshLambertMaterial(),m.length)
      m.forEach((a,i)=>{mesh.setMatrixAt(i,a);mesh.setColorAt(i,color.setHex(c[i]!))})
      mesh.name=name;mesh.castShadow=cast;mesh.receiveShadow=true
      root.add(mesh)
    }
  }
}
export class Faces{
  xyz:number[]=[];rgb:number[]=[];idx:number[]=[]
  quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,tint:number){
    const v=this.xyz.length/3,col=new T.Color(tint)
    this.xyz.push(...a,...b,...c,...d)
    for(let i=0;i<4;i++)this.rgb.push(col.r,col.g,col.b)
    this.idx.push(v,v+1,v+2,v+2,v+1,v+3)
  }
  build(root:T.Group,name:string,material?:T.Material){
    if(!this.xyz.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    g.setIndex(this.idx);g.computeVertexNormals()
    const m=new T.Mesh(g,material??new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}))
    m.name=name;m.receiveShadow=true;root.add(m)
  }
}
export function terrain(root:T.Group,front:T.Group,section:T.Group,flow:{value:number},riverTime:{value:number}){
  const fields=new Faces(),fieldsCut=new Faces(),earth=new Faces(),edges=new Faces()
  const crops=[0xb9c469,0xa9b453,0x91b75e,0x8bad5d,0xd3c97d,0x94b172,0xc4b779]
  const pits=stations.map(q=>({x:center(q),z:q}))
  for(let x=-99;x<99;x++)for(let z=-99;z<99;z++){
    const hidden=pits.some(p=>x>=p.x&&x<p.x+6&&z>=p.z-3&&z<p.z+3)
    const g=inWindow(x+.5,z+.5)||hidden?fieldsCut:fields
    const a=floor(x/7),b=floor((z+((a*73)&7))/6)
    const p=abs(47*a+163*b+13*a*b)
    const farmland=abs(x)>43?0x63925a:crops[p%7]!
    const cc=abs(z-yellow(x))<8?0xba9a64:abs(z-yang(x))<9?0xc7b78a:x<bank(z,-1)-1||x>bank(z,1)+1?farmland:0x8ea879
    g.quad([x,bed(x,z),z],[x,bed(x,z+1),z+1],[x+1,bed(x+1,z),z],[x+1,bed(x+1,z+1),z+1],cc)
  }
  function edge(x:number,z:number,X:number,Z:number,bottom:number,f:Faces){
    const h=bed(x,z),k=bed(X,Z)
    f.quad([x,bottom,z],[x,h-.33,z],[X,bottom,Z],[X,k-.33,Z],0xa18358)
    f.quad([x,h-.33,z],[x,h,z],[X,k-.33,Z],[X,k,Z],0x736846)
  }
  for(let i=-99;i<99;i++)for(const sign of [-99,99]){
    edge(i,sign,i+1,sign,-5,edges)
    edge(sign,i,sign,i+1,-5,edges)
  }
  for(const {x,z} of pits){
    const h=high(z+3)-1.55
    for(let i=0;i<6;i++){
      edge(x+6,z-3+i,x+6,z-2+i,h,earth)
      for(const end of [z-3,z+3])edge(x+i,end,x+i+1,end,h,earth)
    }
    earth.quad([x,h,z-3],[x,h,z+3],[x+6,h,z-3],[x+6,h,z+3],0xb9b9ae)
  }
  edges.build(root,'模型边界')
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  mat.onBeforeCompile=p=>{
    p.vertexShader='varying vec3 parcel;\n'+p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n parcel=position;')
    p.fragmentShader='varying vec3 parcel;\n'+p.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float x=floor(parcel.x/7.);
      vec2 a=vec2(parcel.x/7.,(parcel.z+mod(x*73.,8.))/6.);
      float ridge=min(abs(fract(a.x+.5)-.5),abs(fract(a.y+.5)-.5));
      float stripe=mod(x,2.)>.5?parcel.z:parcel.x;
      float rows=1.-smoothstep(.14,.62,fwidth(stripe));
      diffuseColor.rgb*=.96+.08*sin(15.*stripe)*rows+.037*sin(parcel.x*8.1+parcel.z*7.);
      diffuseColor.rgb*=mix(.68,1.,smoothstep(.0,.025,ridge));
    `)
  }
  fields.build(root,'平原农田和河道',mat);fieldsCut.build(front,'黄河东侧地表',mat)
  function cap(x:number,z:number,X:number,Z:number){
    const strata=[0x987352,0xd0ac79,0xb59168,0x92674a,0xb18b61,0xe0c392,0xb59365]
    const left=bed(x,z),right=bed(X,Z)
    for(let i=0;i<strata.length;i++){
      const f=(j:number,y:number,u:number)=>j===7?y:j===0?2:2+.126*j*(y-2)+.13*sin(u*.44+j)
      earth.quad([x,f(i,left,x+z),z],[x,f(i+1,left,x+z),z],[X,f(i,right,X+Z),Z],[X,f(i+1,right,X+Z),Z],strata[i]!)
    }
  }
  for(let z=-64;z< -37;z++){cap(0,z,0,z+1);cap(36,z+1,36,z)}
  for(let x=0;x<36;x++){cap(x,-37,x+1,-37);cap(x+1,-64,x,-64)}
  earth.quad([0,2,-64],[0,2,-37],[36,2,-64],[36,2,-37],0x9e704e)
  earth.build(section,'穿黄河床下的岩土剖面')
  const river=new Faces(),slice=new Faces(),wet=new Faces(),frontWater=new Faces(),banks=new Faces(),face=new Faces()
  for(let x=-99;x<99;x++){
    const wide=(y:number,d:number,b:(q:number)=>number,c:number,out:Faces)=>{
      out.quad([x,y,b(x)-d],[x,y,b(x)+d],[x+1,y,b(x+1)-d],[x+1,y,b(x+1)+d],c)
    }
    wide(.8,9.4,yang,0x258eaa,river)
    wide(16.8,7.33,yellow,0xc69953,x>=0&&x<36?slice:river)
  }
  for(let z=-57;z< -43;z++){
    face.quad([.02,min(16.8,bed(0,z)),z],[.02,16.8,z],[.02,min(16.8,bed(0,z+1)),z+1],[.02,16.8,z+1],0xbc863f)
  }
  face.build(section,'浑黄河水的水下断面',new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  for(let z=-97;z<75;z++){
    if(z>=-64&&z< -37||stations.some(q=>z>=q-3&&z<q+3))continue
    const h=high(z),j=high(z+1)
    const c=z<=9&&z>=-17||z<=-24&&z>=-35?0x159bb6:0x1189af
    const level=z>=70?.817:h
    const A=bank(z,-1),B=bank(z,1),a=bank(z+1,-1),b=bank(z+1,1)
    const row=(z===-37||z===-65)?frontWater:wet,next=z>=69?.817:j
    row.quad([A-1,level,z],[a-1,next,z+1],[B+1,level,z],[b+1,next,z+1],c)
    if(z>=70)continue
    for(const side of [-1,1]){
      const l=bank(z,side),r=bank(z+1,side)
      const rim=(d:number,g:number,D:number,G:number,cc:number)=>banks.quad([l+side*d,h+g,z],[r+side*d,j+g,z+1],[l+side*D,h+G,z],[r+side*D,j+G,z+1],cc)
      const lake=z>=-16&&z<=8||z>=-34&&z<=-25
      rim(-.33,-.16,.75,.945,lake?0xaeaf73:0xc9c4a6)
      if(lake)continue
      rim(.75,.945,1,.945,0xe9e8d7)
      rim(1,.942,2.14,.942,0x737979)
      rim(2.14,.945,2.24,.945,0xdcd7bf)
    }
  }
  banks.build(root,'防渗护坡与检修道路')
  function waterMaterial(natural:boolean){
    const waterMat=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true})
    waterMat.onBeforeCompile=p=>{
      p.uniforms['phase']=natural?riverTime:flow
      p.uniforms['natural']={value:Number(natural)}
      p.vertexShader='varying vec3 wp;\n'+p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n wp=position;')
      p.fragmentShader='uniform float phase,natural;varying vec3 wp;\n'+p.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 q=natural>.5?vec2(wp.z,-wp.x):wp.xz;
      float a=sin(q.x*1.9+sin(q.y*.8))*.67;
      float b=sin(q.y*9.1+phase*2.+a*4.+sin(q.x*.82+q.y*2.8)*1.24)*.69+sin(q.x*4.9+phase+q.y*12.3)*.34;
      float d=sin(q.y*1.14+q.x*.4)*.5+.5;
      float glitter=(1.-smoothstep(.1,.8,fwidth(q.y)))*smoothstep(.77,.99,b);
      diffuseColor.rgb*=.97+.10*a+.07*d;
      diffuseColor.rgb+=vec3(.17,.15,.13)*glitter*.39+vec3(.016,.022,.023)*d;
      `)
    }
    return waterMat
  }
  const riverMat=waterMaterial(true),waterMat=waterMaterial(false)
  river.build(root,'长江与黄河独立河面',riverMat);slice.build(front,'黄河剖切上盖',riverMat)
  wet.build(root,'东线输水河道与调蓄湖泊',waterMat);frontWater.build(root,'隧洞出入口前池',waterMat)
  return riverMat
}
