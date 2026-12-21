import * as THREE from 'three'
import { type Model,ramp } from './contract'
import { branches } from './drainage'
import { elevation,sampleColumn,scaling, type Scale,terraceX } from './relief'
import { soilPaint } from './paint'

const {max, min, floor, sqrt}=Math
// 和三维地表取同一网格以及同一组三角形上的插值。比较剖面不需要再建一个场景。
const step=.5,edge=120
function sectionCell(x:number,z:number) {
  const ax=floor(x/step)*step,az=floor(z/step)*step
  const u=(x-ax)/step,v=(z-az)/step
  const a=sampleColumn(ax),b=sampleColumn(ax+step)
  // 保持采样精度与场景中的 Float32Array 一致，特别是很陡的田坎。
  const points={p:a(az),q:b(az),r:a(az+step),s:b(az+step)}
  for(const pt of Object.values(points)){
    for(const key of Object.keys(pt) as (keyof typeof pt)[])pt[key]=Math.fround(pt[key])
  }
  return {u,v,...points}
}
const along=Array.from({length:81},(_,i)=>{
  const x=-62+54*i/80
  return sectionCell(x,branches[1]!.line(x))
})
const slope=Array.from({length:81},(_,i)=>sectionCell(terraceX,15+35*i/80))
function interp(a:number,b:number,c:number,d:number,u:number,v:number){
  return u+v<=1?a+(b-a)*u+(c-a)*v:d+(b-d)*(1-v)+(c-d)*(1-u)
}
export function compareProfile(m:Model,terrace=false,beforeSilt=false){
  const k=scaling(m)
  if(beforeSilt)k.silt=0
  return (terrace?slope:along).map(({u,v,p,q,r,s})=>
    interp(elevation(p,k),elevation(q,k),elevation(r,k),elevation(s,k),u,v))
}

export function terrain(scene:THREE.Scene){
  const outer=50,inner=edge/step
  const mid=outer+inner,n=mid*2+1,count=n*n
  const axis=Array.from({length:n},(_,i)=>{
    const d=i-mid
    const f=max(0,Math.abs(d)-inner)
    return d*step+Math.sign(d)*.21*f*f
  })
  // 预采样数据按顶点连续存放。播放和拖进度时复用同一个采样对象。
  const stride=11, samples=new Float32Array(count*stride)
  const cell=sampleColumn(0)(0)
  const elev=new Float32Array(count)
  let workStart=n,workEnd=0
  const xyz=new Float32Array(count*3), normals=new Float32Array(count*3)
  const mask=new Float32Array(count*4),shadow=new Float32Array(count)
  const indices=new Uint32Array(6*(n-1)**2)
  for(let i=0;i<n;i++){
    const x=axis[i]!,sample=sampleColumn(x)
    for(let j=0;j<n;j++){
      const z=axis[j]!,idx=j*n+i,a=sample(z)
      const k=idx*stride
      samples[k]=a.top;samples[k+1]=a.original;samples[k+2]=a.depth
      samples[k+3]=a.headDepth;samples[k+4]=a.reach;samples[k+5]=a.retreat
      samples[k+6]=a.yard;samples[k+7]=a.dam;samples[k+8]=a.damRoof
      samples[k+9]=a.silt;samples[k+10]=a.fillRoof
      elev[idx]=a.top-max(a.depth+a.retreat,a.headDepth)
      if(a.terrace||a.dam||a.silt){
        workStart=min(workStart,j);workEnd=max(workEnd,j)
      }
      xyz[idx*3]=x;xyz[idx*3+2]=z
      mask[idx*4]=a.terrace
      mask[idx*4+1]=a.west
      mask[idx*4+2]=a.dam*ramp(-.3,.55,a.damRoof-a.top+a.depth)
      mask[idx*4+3]=a.silt*ramp(.0,.5,a.fillRoof-a.top+a.depth)
      if(i<n-1&&j<n-1){
        const k=(j*(n-1)+i)*6
        indices[k]=idx;indices[k+1]=idx+n;indices[k+2]=idx+1
        indices[k+3]=idx+1;indices[k+4]=idx+n;indices[k+5]=idx+n+1
      }
    }
  }
  // 成熟沟谷的遮蔽烘焙到顶点，减少逐帧实时阴影的负担。
  for(let j=24;j<n-24;j++)for(let i=24;i<n-24;i++){
    const idx=j*n+i,y=elev[idx]!
    let shade=0
    for(let k=2;k<=24;k+=2){
      const up=elev[idx-k+Math.round(.58*k)*n]!-y
      shade=max(shade,ramp(.25,1.48,up/(axis[i]!-axis[i-k]!)-1.12))
    }
    const ao=(elev[idx-7]!+elev[idx+7]!+elev[idx-n*7]!+elev[idx+n*7]!)*.25-y
    shadow[idx]=shade*.48+ramp(-.2,5,ao)*.52
  }
  const geometry=new THREE.BufferGeometry()
  const position=new THREE.BufferAttribute(xyz,3).setUsage(THREE.DynamicDrawUsage)
  const normal=new THREE.BufferAttribute(normals,3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position',position)
  geometry.setAttribute('normal',normal)
  geometry.setAttribute('region',new THREE.BufferAttribute(mask,4))
  geometry.setAttribute('hollow',new THREE.BufferAttribute(shadow,1))
  geometry.setIndex(new THREE.BufferAttribute(indices,1))
  const material=soilPaint()
  const hills=new THREE.Mesh(geometry,material)
  hills.name='黄土覆盖层与沟壑'
  hills.frustumCulled=false
  scene.add(hills)
  function surface(x:number,z:number){
    const a=mid+max(-edge,min(edge,x))/step,b=mid+max(-edge,min(edge,z))/step
    const i=floor(a),j=floor(b),k=(j*n+i)*3+1
    return interp(xyz[k]!,xyz[k+3]!,xyz[k+n*3]!,xyz[k+n*3+3]!,a-i,b-j)
  }
  const inv=axis.map((_,i)=>1/(axis[min(i+1,n-1)]!-axis[max(0,i-1)]!))
  let last:Scale|undefined
  function update(m:Model){
    const scale=scaling(m)
    material.uniforms.changes!.value.set(scale.growth,scale.cut,scale.works,m.cover)
    material.uniforms.management!.value.set(scale.terrace,scale.dam,scale.silt,ramp(.979,.998,m.p))
    // 人类活动阶段只有治理区改变高程，连同相邻一行的法线局部上传。
    const local=last&&last.growth===scale.growth&&last.cut===scale.cut&&last.mod===scale.mod
      &&last.head===scale.head&&last.fall===scale.fall
    if(local&&last!.dam===scale.dam&&last!.silt===scale.silt&&last!.terrace===scale.terrace)return
    last=scale
    const first=local?workStart:0,end=local?workEnd+1:n
    for(let i=first*n;i<end*n;i++){
      const k=stride*i
      cell.top=samples[k]!;cell.original=samples[k+1]!;cell.depth=samples[k+2]!
      cell.headDepth=samples[k+3]!;cell.reach=samples[k+4]!;cell.retreat=samples[k+5]!
      cell.yard=samples[k+6]!;cell.dam=samples[k+7]!;cell.damRoof=samples[k+8]!
      cell.silt=samples[k+9]!;cell.fillRoof=samples[k+10]!;cell.terrace=mask[i*4]!
      xyz[3*i+1]=elevation(cell,scale)
    }
    const lo=max(1,first-1),hi=min(n-1,end+1)
    for(let j=lo;j<hi;j++)for(let i=1;i<n-1;i++){
      const k=(j*n+i)*3
      const dx=(xyz[k-2]!-xyz[k+4]!)*inv[i]!,dz=(xyz[k-3*n+1]!-xyz[k+3*n+1]!)*inv[j]!
      const f=1/sqrt(1+dx*dx+dz*dz)
      normals[k]=dx*f;normals[k+1]=f;normals[k+2]=dz*f
    }
    position.clearUpdateRanges();normal.clearUpdateRanges()
    if(local){
      position.addUpdateRange(first*n*3,(end-first)*n*3)
      normal.addUpdateRange(lo*n*3,(hi-lo)*n*3)
    }
    position.needsUpdate=normal.needsUpdate=true
  }
  return {surface,update}
}
