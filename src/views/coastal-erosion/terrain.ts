import * as THREE from 'three'
import {createHeadlandField} from './headland'
import {createCoastalPaint} from './coastal-paint'
import {createShoreWoods} from './coastal-woods'
import {makeOutcrops} from './outcrops'
import collapseMotion from './collapse-motion'
import {platformStart,platformEnd,platformHeight,seaBedHeight} from './tide'
import { CAVE_Z, CLIFF_FAILURE, COLLAPSE, STACK_FAILURE, cliffFace, cliffTop, coastX, landHeight, clamp, hash, scarDepth, smooth } from './model'
import {cliffElevation,cliffLevels,createFailures,scarRows} from './failures'

export function createCoastalTerrain(renderer:THREE.WebGLRenderer){
  const root=new THREE.Group(),paint=createCoastalPaint(renderer),material=paint.material
  let lastDose=-1
  const meshes:THREE.Mesh[]=[]
  function add(g:THREE.BufferGeometry){const m=new THREE.Mesh(g,material);m.castShadow=true;m.receiveShadow=true;meshes.push(m);root.add(m);return m}
  const zs:number[]=[...scarRows]
  for(let z=CAVE_Z-36;z<=CAVE_Z+36;z+=.9)zs.push(z)
  for(let z=-6500;z<=6500;){if((z< -310||z> -230)&&Math.abs(z-CAVE_Z)>36)zs.push(z);z+=Math.abs(z)<750?7:Math.abs(z)<1800?30:130}
  zs.sort((a,b)=>a-b)
  // Extra rings around the blind cave keep its lip round at the close shot.
  const ys=Array.from(new Set([...cliffLevels,...Array.from({length:35},(_,i)=>i+1)])).sort((a,b)=>a-b)
  function grid(rows:number,cols:number){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(rows*cols*3),3).setUsage(THREE.DynamicDrawUsage));const ix:number[]=[];for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){const a=j*cols+i;ix.push(a,a+cols,a+1,a+1,a+cols,a+cols+1)}g.setIndex(ix);return g}
  const offsets=[0,2,3,4,...Array.from({length:24},(_,i)=>24+i*12)]
  for(let d=320;d<6000;d+=d<800?43:d<1760?85:230)offsets.push(d)
  const woods=createShoreWoods(zs,offsets)
  root.add(woods.mesh)
  const face=add(grid(zs.length,ys.length)),top=add(grid(zs.length,offsets.length)),shelf=add(grid(zs.length,24))
  for(const mesh of[face,top]){const index=mesh.geometry.getIndex()!;for(let i=0;i<index.count;i+=3){const n=index.getX(i+1);index.setX(i+1,index.getX(i+2));index.setX(i+2,n)}}
  function updateCoast(e:number){
    const fp=face.geometry.getAttribute('position'),tp=top.geometry.getAttribute('position'),sp=shelf.geometry.getAttribute('position')
    const initial=lastDose<0
    for(let j=0;j<zs.length;j++){
      const z=zs[j]!
      const nearScar=Math.abs(z+270)<831
      if(!initial&&!nearScar&&Math.min(e,1)===Math.min(lastDose,1))continue
      const h=cliffTop(z)
      for(let k=0;k<ys.length;k++){const y=cliffElevation(ys[k]!,z);fp.setXYZ(j*ys.length+k,cliffFace(y,z,e),y,z)}
      if(!initial&&!nearScar)continue
      const split=scarDepth(z),crack=e<CLIFF_FAILURE?smooth(.30,CLIFF_FAILURE,e)*smooth(0,6,split):0
      const edge=cliffFace(h,z,e)
      for(let k=0;k<offsets.length;k++){
        const d=k===0?0:k<4?Math.max(3,split)+(k-2)*(.5+crack*1.2):offsets[k]!
        const x=edge-d,y=k===0?h:landHeight(x,z,e)-(k===2?crack*8:0)
        tp.setXYZ(j*offsets.length+k,x,y,z)
      }
      const start=platformStart(z,e),end=platformEnd(z)
      for(let k=0;k<24;k++){
        const t=k/23,x=start+(end-start)*t
        sp.setXYZ(j*24+k,x,-1.9-t*18+.5*Math.sin(z*.13+x*.071),z)
      }
    }
    woods.update(tp)
    for(const m of[face,top,shelf]){m.geometry.getAttribute('position').needsUpdate=true;m.geometry.computeVertexNormals();if(initial){m.geometry.computeBoundingSphere();m.geometry.boundingSphere!.radius+=150}}
    // The central apron stays below the lowest tide. Its surface supports
    // the precomputed falls and does not need fresh lighting each frame.
    if(!initial){placeRubble(e);return}
    const bedPositions=bedGeometry.getAttribute('position')
    for(let i=0;i<bedPositions.count;i++){
      const x=bedPositions.getX(i),z=bedPositions.getZ(i),height=seaBedHeight(x,z,e)
      // Slightly underlap the existing shelf where both meshes meet.
      const underShelf=x<=platformEnd(z)&&height<=platformHeight(x,z,e)+.05
      bedPositions.setY(i,underShelf?Math.min(-10,height-.08):height)
    }
    bedPositions.needsUpdate=true;bedGeometry.computeVertexNormals();bedGeometry.computeBoundingSphere()
    placeRubble(e)
  }
  makeOutcrops(material).forEach(add)
  const field=createHeadlandField(material),hero=field.mesh;root.add(hero)
  const pieces=field.fragments();pieces.support.dispose()
  const failures=createFailures(material,field.stackFragments());root.add(failures.root)
  const fragments=pieces.fragments.map(f=>{const mesh=add(f.geometry);mesh.position.copy(f.origin);mesh.visible=false;return mesh})
  const rotation=new THREE.Quaternion(),debrisPoint=new THREE.Vector3(),markerVertex=new THREE.Vector3(),markerSize=new THREE.Vector3()
  const fragmentVolume=(mesh:THREE.Mesh)=>{mesh.geometry.boundingBox!.getSize(markerSize);return markerSize.x*markerSize.y*markerSize.z}
  const markerFragment=fragments.reduce((largest,mesh)=>fragmentVolume(mesh)>fragmentVolume(largest)?mesh:largest)
  function update(e:number){
    if(Math.abs(e-lastDose)>.003||[CLIFF_FAILURE,COLLAPSE,STACK_FAILURE].some(start=>(e>=start)!==(lastDose>=start))||e===0&&lastDose!==0){
      if((e<STACK_FAILURE||lastDose<STACK_FAILURE)&&!(e>=COLLAPSE&&e<=1.18&&lastDose>=COLLAPSE&&lastDose<=1.18))field.update(e)
      updateCoast(e);lastDose=e
    }
    failures.update(e)
    const frame=clamp((e-COLLAPSE)*50/collapseMotion.step,0,collapseMotion.frames.length-1),index=Math.floor(frame),t=frame-index,a=collapseMotion.frames[index]!,b=collapseMotion.frames[Math.min(index+1,collapseMotion.frames.length-1)]!
    for(let i=0;i<fragments.length;i++){
      const f=fragments[i]!,k=i*7;f.visible=e>=COLLAPSE
      if(!f.visible)continue
      f.position.set(THREE.MathUtils.lerp(a[k]!,b[k]!,t),THREE.MathUtils.lerp(a[k+1]!,b[k+1]!,t),THREE.MathUtils.lerp(a[k+2]!,b[k+2]!,t))
      f.quaternion.set(a[k+3]!,a[k+4]!,a[k+5]!,a[k+6]!).normalize();rotation.set(b[k+3]!,b[k+4]!,b[k+5]!,b[k+6]!).normalize();f.quaternion.slerp(rotation,t)
    }
    if(e>=COLLAPSE){
      const positions=markerFragment.geometry.getAttribute('position');let highest=-Infinity
      for(let i=0;i<positions.count;i++){
        markerVertex.fromBufferAttribute(positions,i).applyQuaternion(markerFragment.quaternion).add(markerFragment.position)
        if(markerVertex.y>highest){highest=markerVertex.y;debrisPoint.copy(markerVertex)}
      }
      debrisPoint.y+=.4
    }
  }
  // The collapse support blends into the seabed instead of ending in a rectangular slab.
  const bedGeometry=new THREE.PlaneGeometry(900,700,65,55);bedGeometry.rotateX(-Math.PI/2);bedGeometry.translate(110,-14,0);add(bedGeometry)
  const pebbleMat=material.clone();pebbleMat.onBeforeCompile=material.onBeforeCompile;const rubble=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),pebbleMat,170),matrix=new THREE.Matrix4(),q=new THREE.Quaternion(),p=new THREE.Vector3(),s=new THREE.Vector3()
  const rubbleVertex=new THREE.Vector3()
  // Icosahedron triangles repeat their corner vertices. Each extreme point
  // only needs to be tested once against the exposed shelf.
  const corners=[...new Map(Array.from({length:rubble.geometry.getAttribute('position').count},(_,i)=>{
    const v=new THREE.Vector3().fromBufferAttribute(rubble.geometry.getAttribute('position'),i)
    return [v.toArray().join(','),v] as const
  })).values()]
  function placeRubble(e:number){
    for(let i=0;i<170;i++){
      const z=-1800+hash(i*2)*3600,x=coastX(z)+7+hash(i*2+1)*30,size=1.1+hash(i+69)*3.5
      q.setFromEuler(new THREE.Euler(hash(i+3)*3,hash(i+4)*6,hash(i+5)*3));s.set(size,size*.6,size*.8)
      // Support the rotated stone on the actual rock surface; it becomes
      // fully visible at low tide instead of floating above the platform.
      let support=-Infinity
      if(lastDose>=0&&Math.abs(z+270)>835)continue
      for(const corner of corners){
        rubbleVertex.copy(corner).multiply(s).applyQuaternion(q)
        support=Math.max(support,platformHeight(x+rubbleVertex.x,z+rubbleVertex.z,e)-rubbleVertex.y)
      }
      p.set(x,support-.06,z);matrix.compose(p,q,s);rubble.setMatrixAt(i,matrix)
    }
    rubble.instanceMatrix.needsUpdate=true;rubble.computeBoundingSphere()
  }
  rubble.castShadow=true;rubble.receiveShadow=true;root.add(rubble)
  update(0)
  return{root,hero,debrisPoint,cliffPoint:failures.cliffPoint,stackPoint:failures.stackPoint,update,dispose(){woods.dispose();failures.dispose();hero.geometry.dispose();for(const m of meshes)m.geometry.dispose();rubble.dispose();rubble.geometry.dispose();pebbleMat.dispose();paint.dispose()}}
}
