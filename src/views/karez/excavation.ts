import * as T from 'three'
import type { XYZ,WaterPin,WaterState } from '@/components/common/landform-lab/water-types'
import { Drawing, ease, lerp, generator, tau } from './drawing'
import { bed, waterTable, inlet, outlet } from './hydraulics'
import { type Sides, bottom,left,right,wells,radius,ground,profileTop,grade,wildGround } from './terrain'
import { strata } from './section'
import { timber } from './landmarks'

import {digger} from './digger'
import {pairLeft as active,heading,shaftDepth as depth,liftFraction as pickup,digStart,digEnd} from './dig-plan'
const invert = (x:number) => bed(Math.max(inlet,x),1)
function floor(i:number,p:number) {
  const x=wells[i]!, base=invert(x)
  const stop=Math.max(base,waterTable(x,1)+.62)
  const cut=ease(x+radius,x-radius,heading(p))
  return lerp(grade(x)+.32,lerp(stop,base,cut),depth(i,p))
}
const bucketBase = (p:number) => lerp(floor(wells.indexOf(active),.4)+.22,grade(active)+1.29,pickup(p))
export function worksPose(stage:number):{eye:XYZ;target:XYZ} {
  return [
    {eye:[-8,31,117],target:[-8,9,-1]},
    {eye:[-7,25,86],target:[-9,8,0]},
    {eye:[0,10,18],target:[active,6.4,0]},
    {eye:[.2,4.1,12],target:[.2,3,0]},
    {eye:[0,28,139],target:[1,7,-2]},
  ][stage]! as {eye:XYZ;target:XYZ}
}
export function worksPins(p:number):WaterPin[] {
  const labels:WaterPin[]=[]
  const mark=(name:string,x:number,y:number,dx:number,dy:number,z=.05) =>
    labels.push({name,stage:Math.min(4,Math.floor(p*5)),at:[x,y,z],dx,dy})
  if(p<.2){
    mark('山前地下水',-34,waterTable(-34,1),-10,39)
    mark('预定龙口',24,wildGround(24,0),-6,-46)
    mark('规划渠底',-5,invert(-5),6,40)
    if(p>.065)mark('定向桩',4,grade(4)+1.75,4,-37)
  } else if(p<.4){
    mark('由地面下挖',4,floor(5,p),40,36)
    mark('竖井井位',-12,grade(-12),12,-38)
    if(p>.28)mark('井底未连通',8,invert(8)+.8,40,43)
  } else if(p<.6){
    mark('木辘轳',active,grade(active)+3.12,-52,-33)
    mark('提土筐',active,bucketBase(p)+.4,65,22)
    mark('井口堆土',active-1.42,grade(active-1.42)+.64,-48,32)
  } else if(p<.8){
    const x=heading(p)
    if(p<digStart)mark('从下游挖来',x,invert(x)+1,0,51)
    else if(p<digEnd){
      mark('向左掘进',x,invert(x)+.74,-29,66)
      mark('已挖段',4,invert(4)+.28,5,53)
      if(x>-.9)mark('待接通的竖井',-4,invert(-4)+1.08,0,-59)
    }else mark('两井贯通',0,invert(0)+.5,0,56)
  }else{
    mark('渗入暗渠',Math.max(-32,heading(p)+1),invert(heading(p))-.7,18,42)
    mark('龙口',24,1,-7,-45)
    if(p>.88)mark('顺坡自流',-5,invert(-5)+.4,7,37)
    if(p>.939)mark('明渠',32,.5,18,41)
  }
  return labels
}

// 与成品共用井筒、暗渠、井周土圈。未挖到的剖面由真实井底和掌子面封口。
function cutFace(parent:T.Group) {
  const mat=strata(true)
  const west=new Drawing(), dry=new Drawing(), east=new Drawing()
  function panel(d:Drawing,from:number,to:number,h:(x:number,z:number)=>number){
    for(let x=from;x<to;x+=.25) d.quad([x,bottom,0],[x+.25,bottom,0],[x+.25,h(x+.25,0),0],[x,h(x,0),0],'white')
  }
  panel(west,left,17,x=>profileTop(x))
  panel(dry,17,right,x=>profileTop(x,true))
  panel(east,17,outlet,x=>profileTop(x))
  panel(east,outlet,right,ground)
  const front=new T.Group()
  parent.add(front)
  west.mesh(front,mat)
  const a=dry.mesh(front,mat), b=east.mesh(front,mat)
  const floors=mat.uniforms.floors!.value as Float32Array
  const cap=new Drawing()
  for(let i=0;i<24;i++){
    const at=(k:number):XYZ=>[radius*Math.cos(Math.PI*k/24),0,-radius*Math.sin(Math.PI*k/24)]
    cap.tri([0,0,0],at(i),at(i+1),'#ac7548','#d49964','#845738')
  }
  const disks=new T.InstancedMesh(cap.mesh(new T.Group()).geometry,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}),7)
  disks.frustumCulled=false
  front.add(disks)
  const m=new T.Matrix4()
  const wall = new Drawing()
  for(let j=0;j<12;j++){
    const arch=(k:number):XYZ=>[0,1.31+1.18*Math.sin(k*Math.PI/24),-1.35*Math.cos(k*Math.PI/24)]
    wall.tri([0,0,0],arch(j),arch(j+1),'#7a4427','#c38d51','#965b34')
  }
  wall.tri([0,0,0],[0,0,-1.35],[0,1.31,-1.35],'#995d30')
  const end=wall.mesh(front)
  return (p:number,s:WaterState)=>{
    front.visible=p<.89
    if(!front.visible)return
    a.visible=p<.6;b.visible=!a.visible
    const x=heading(p)
    end.visible=x<outlet&&x>inlet-radius&&!wells.some(w=>Math.abs(x-w)<=radius)
    end.position.set(x,invert(x),0)
    mat.uniforms.face!.value=x
    mat.uniforms.highlight!.value=Number(s.detail)
    wells.forEach((w,i)=>{
      const f=floor(i,p), t=depth(i,p)
      floors[i]=f
      // 开口前的地表封片随坡面倾斜。开挖后封片下降成为井底。
      const y=Math.min(grade(w),f)
      m.set(1,0,0,w,-.293*(1-ease(0,.045,t)),1,0,y,0,0,1,0,0,0,0,1)
      if(x<=w+radius)m.makeScale(0,0,0)
      disks.setMatrixAt(i,m)
      disks.setColorAt(i,new T.Color(1,1,1).multiplyScalar(1+1.78*(1-ease(0,.09,t))))
    })
    disks.instanceMatrix.needsUpdate=true
    if(disks.instanceColor)disks.instanceColor.needsUpdate=true
  }
}

function hoist(parent:T.Group) {
  const frame=new Drawing(), axle=new Drawing(), basket=new Drawing()
  const x=active, y=grade(active)+3.12, z=-.55
  const pivot=new T.Group(), load=new T.Group(), rig=new T.Group()
  parent.add(rig)
  rig.add(pivot,load)
  pivot.position.set(x,y,z)
  for(const sign of [-1,1]){
    const u=x+sign*2.44
    timber(frame,[u,grade(u)-.18,z],[u,y+.31,z],.17,'#965525')
    timber(frame,[u,grade(u)-.11,-2.9],[u,y,z],.12,'#73451f')
    timber(frame,[u,y-.26,-.93],[u,y-.26,-.08],.125,'#583116')
    timber(axle,[sign*.73,0,0],[sign*.83,0,0],.46,'#864621')
    timber(basket,[0,1.18,0],[sign*.38,.58,0],.037,'#ffe6a4')
  }
  timber(axle,[-2.83,0,0],[2.89,0,0],.15,'#71451d')
  timber(axle,[-.76,0,0],[.76,0,0],.31,'#d89850')
  for(let i=-6;i<=6;i++)timber(axle,[i*.108,0,0],[i*.108+.053,0,0],.331,'#f2cb82')
  timber(axle,[2.8,0,0],[2.8,.84,0],.094,'#794222')
  timber(axle,[2.8,.84,0],[3.34,.84,0],.105,'#da8f4e')
  for(let i=0;i<8;i++) {
    const a=i*tau/8
    timber(axle,[2.69,0,0],[2.69,.78*Math.cos(a),.78*Math.sin(a)],.056,'#eebc75')
  }
  for(let k=0;k<10;k++)timber(basket,[0,k*.07,0],[0,(k+1)*.07,0],.29+k*.018,k%2?'#df9a45':'#ffd588')
  const contents=new Drawing()
  const random=generator(208)
  for(let k=0;k<20;k++)contents.lump((random()-.5)*.5,.68,(random()-.5)*.5,.15,.13+random()*.16,.15,'#976336',random,5)
  frame.mesh(rig)
  axle.mesh(pivot)
  basket.mesh(load)
  const dirt=contents.mesh(load)
  const falling=new T.InstancedMesh(new T.DodecahedronGeometry(.106),new T.MeshBasicMaterial({color:'#ad6d35'}),30)
  rig.add(falling)
  falling.frustumCulled=false
  const matrix=new T.Matrix4()
  const rope=new T.Mesh(new T.CylinderGeometry(.041,.041,1,8),new T.MeshBasicMaterial({color:'#ffdb88'}))
  rig.add(rope)
  return (p:number)=>{
    rig.visible=p>.373
    if(!rig.visible)return
    const bottom=bucketBase(p)
    pivot.rotation.x=-(bottom-bucketBase(.4))/.331
    const unload=ease(.579,.594,p)
    const displacement=1.19*ease(.566,.584,p)
    load.position.set(x+displacement,bottom,z+.331)
    const theta=-1.49*unload*(1-ease(.6,.619,p))
    load.rotation.z=theta
    dirt.visible=p<.589
    falling.visible=p>.584&&p<.605
    if(falling.visible){
      for(let i=0;i<falling.count;i++){
        const q=(p-.584-.008*i/30)/.013
        const f=q>0&&q<1?Math.sin(Math.PI*q):0
        matrix.makeScale(f,f,f).setPosition(x+1.74+.3*Math.sin(i)+.36*q,bottom+.44-1.46*q*q,-.21-.13*Math.cos(i))
        falling.setMatrixAt(i,matrix)
      }
      falling.instanceMatrix.needsUpdate=true
    }
    const endX=displacement-1.18*Math.sin(theta), top=bottom+1.18*Math.cos(theta)
    const diff=new T.Vector3(endX,top-y,0)
    rope.position.set(x+endX/2,(y+top)/2,z+.331)
    rope.scale.y=diff.length()
    rope.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),diff.normalize())
  }
}

function survey(parent:T.Group){
  const d=new Drawing(), peg=new Drawing()
  for(let x=inlet;x<outlet;x+=2.36){
    const end=Math.min(outlet,x+1.46)
    for(const [w,z,tint] of [[.235,.08,'#75421c'],[.126,.12,'#ffe666']] as const){
      d.quad([x,invert(x)-w,z],[end,invert(end)-w,z],[end,invert(end)+w,z],[x,invert(x)+w,z],tint)
    }
  }
  const line=d.mesh(parent)
  peg.box(0,-.3,0,.18,2.55,.18,'#734121')
  peg.box(0,1.96,0,.2,.29,.2,'#fff9df')
  peg.tri([0,1.95,0],[1.56,1.5,0],[0,1.06,0],'#db5721')
  const posts=new T.InstancedMesh(peg.mesh(new T.Group()).geometry,
    new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),8)
  parent.add(posts)
  posts.frustumCulled=false
  const m=new T.Matrix4()
  return (p:number)=>{
    line.visible=p<.6
    posts.visible=p<.43
    if(!posts.visible)return
    for(let i=0;i<8;i++){
      const x=i===0?24:wells[7-i]!, h=ease(i*.021,i*.021+.035,p+.014)*(1-ease(.201+(i-1)*.018,.24+(i-1)*.018,p))
      const z=i===0?-.3:-1.65
      posts.setMatrixAt(i,m.makeScale(1,h,1).setPosition(x,wildGround(x,z),z))
    }
    posts.instanceMatrix.needsUpdate=true
  }
}

export function excavation(root:T.Group,built:T.Group,downstream:Sides) {
  const site=new T.Group()
  root.add(site)
  const dig=cutFace(site), lift=hoist(site), posts=survey(site), cut=digger(site)
  const original=built.getObjectByName('old-winch')!
  const belt=built.getObjectByName('well-belt') as T.Mesh
  const village=built.getObjectByName('settlement') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>
  const shadows=built.getObjectByName('court-shadows')!
  const pos=belt.geometry.getAttribute('position')
  const colors=belt.geometry.getAttribute('color')
  const tint=new T.Color('#deb580')
  const originalColors=Float32Array.from(colors.array)
  const y0=Array.from({length:pos.count},(_,i)=>pos.getY(i))
  const mound=y0.map((y,i)=>{
    const x=pos.getX(i), idx=Math.round((x-inlet)/8), w=wells[idx]
    return w===undefined||Math.abs(x-w)>3||Math.abs(pos.getZ(i))>=3 ? undefined : {idx,base:grade(x),y}
  })
  let last=-1
  return (s:WaterState)=>{
    const p=s.excavation??1
    site.visible=s.excavation!==undefined
    original.visible=!site.visible
    downstream[0].visible=s.built&&p>=.6
    downstream[1].visible=!downstream[0].visible
    // 93% 出龙口，约 94.84% 至池心、96.46% 至葡萄地支渠。
    const soil=belt.material as T.ShaderMaterial
    soil.uniforms.irrigation!.value=ease(.949,.995,p)
    const growth=ease(.965,.999,p)
    village.visible=growth>0
    village.material.uniforms.reveal!.value=growth
    shadows.visible=growth>.9
    if(site.visible){dig(p,s);lift(p);posts(p);cut(p)}
    if(last===p)return
    last=p
    const fill=wells.map((_,i)=>.36*depth(i,p)+.64*ease(.402,.598,p))
    mound.forEach((v,i)=>{
      if(!v)return
      const size=fill[v.idx]!, color=ease(0,.31,size)
      pos.setY(i,lerp(v.base,v.y,size))
      colors.setXYZ(i,lerp(tint.r,originalColors[i*3]!,color),
        lerp(tint.g,originalColors[i*3+1]!,color),lerp(tint.b,originalColors[i*3+2]!,color))
    })
    colors.needsUpdate=true
    pos.needsUpdate=true
  }
}
