import * as THREE from 'three'
import {HEAD,SECTION_Z,bedHeight,center,front,hash,iceHeight,iceSurface,mix,smooth,type State} from './model'

export interface DebrisPoint {x:number;y:number;z:number;size:number;scale:number}
export interface ReleaseSite {x:number;z:number;y:number;endX:number;endZ:number;endY:number}

/** The fixed downstream route does not reverse when the terminus retreats. */
export function transportedDebris(i:number,time:number,s:State):DebrisPoint|null{
 const q=(hash(i,93)+time*.006)%1,z=mix(-2790,1640,q),offset=(hash(i,34)-.5)*390,x=center(z)+offset
 const ground=bedHeight(x,z,s),top=Math.max(ground,iceSurface(x,z,s,ground)),ahead=iceHeight(center(z+18)+offset,z+18,s)
 if(top-ground<8||ahead>top+.15||s.erosion<.04)return null
 const size=3.4+hash(i,47)**2*4.2,scale=smooth(.02,.06,q)*(1-smooth(.94,.99,q))
 return {x,y:top+size*.55,z,size,scale}
}

/** Sample the actual ice edge, including its thinning surface. Only a margin
 * with lower, exposed ground beyond it can release a displayed fragment. */
export function releaseSites(s:State):ReleaseSite[]{
 if(s.ice<.12||s.deposit<.05)return []
 const sites:ReleaseSite[]=[]
 for(let i=0;i<8;i++){
  const offset=(i/7-.5)*300
  for(let z=front(s.ice);z>Math.max(HEAD,front(s.ice)-900);z-=12){
   const x=center(z)+offset,ground=bedHeight(x,z,s),top=Math.max(ground,iceSurface(x,z,s,ground))
   if(top-ground<7)continue
   const endZ=z+60,endX=center(endZ)+offset,endY=bedHeight(endX,endZ,s)
   if(iceHeight(endX,endZ,s)>endY+1.5||endY>top-2)break
   let clear=true
   for(let j=1;j<=8;j++){const q=j/8,xx=mix(x,endX,q),zz=mix(z,endZ,q);if(iceHeight(xx,zz,s)>mix(top,endY,q)+1)clear=false}
   if(clear)sites.push({x,z,y:top,endX,endZ,endY})
   break
  }
 }
 return sites
}

export function releasedDebris(site:ReleaseSite,q:number,s:State):DebrisPoint{
 const travel=smooth(0,.72,q),x=mix(site.x,site.endX,travel),z=mix(site.z,site.endZ,travel),size=3.6
 // Rock contact uses the same bed and ice surface as rendering. It settles,
 // briefly remains at the bed, then fades as a teaching tracer, not a river.
 const support=iceHeight(x,z,s),y=Math.max(support,mix(site.y,site.endY,travel))+size*.55
 return {x,y,z,size,scale:smooth(0,.06,q)*(1-smooth(.86,1,q))}
}

export function createMovingDebris(){
 const geometry=new THREE.IcosahedronGeometry(1,0),material=new THREE.MeshStandardMaterial({color:'#73716b',roughness:1}),root=new THREE.InstancedMesh(geometry,material,108),dummy=new THREE.Object3D(),color=new THREE.Color()
 root.name='ice-carried-and-released-rock-fragments';root.frustumCulled=false
 root.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
 for(let i=0;i<108;i++)root.setColorAt(i,color.setHSL(.11,.04,.61+hash(i,37)*.29))
 let key='',sites:ReleaseSite[]=[],sampledAt=-1
 function update(s:State,clock:number,on:boolean,section:boolean){
  root.visible=on&&s.ice>.10&&s.erosion>.04;if(!root.visible)return
  const next=`${s.ice}:${s.erosion}:${s.deposit}`
  // The evolving margin is sampled at 10 Hz, not for every fragment/frame.
  if(key!==next&&(clock-sampledAt>.1||!key)){sites=releaseSites(s);key=next;sampledAt=clock}
  for(let i=0;i<108;i++){
   const site=sites[(i-84)%Math.max(1,sites.length)],q=(hash(i,127)+clock*.13)%1
   const point=i<84?transportedDebris(i,clock,s):site?releasedDebris(site,q,s):null
   const visible=point&&(!section||point.z<SECTION_Z)
   dummy.position.set(point?.x||0,point?.y||-500,point?.z||0)
   dummy.rotation.set(hash(i,78)*2+(i>=84?q*.6:0),hash(i,57)*6,hash(i,32))
   dummy.scale.set(1,.55,.82).multiplyScalar(visible?point.size*point.scale:0);dummy.updateMatrix();root.setMatrixAt(i,dummy.matrix)
  }root.instanceMatrix.needsUpdate=true
 }
 return {root,update,dispose(){geometry.dispose();material.dispose()}}
}
