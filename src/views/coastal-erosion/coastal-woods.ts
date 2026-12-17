import * as THREE from 'three'
import {hash,smooth} from './model'
import {archRock} from './outcrops'

// Wind-shaped crowns with a dark underside, a short trunk and a lighter top.
// Nearer the cliff edge the canopy gives way to low, salt-tolerant scrub.
export function createShoreWoods(rows:number[],offsets:number[]){
  const xyz:number[]=[],pigments:number[]=[],color=new THREE.Color()
  const crown=new THREE.IcosahedronGeometry(1,0)
  const stem=new THREE.CylinderGeometry(.045,.082,.69,5,1,true).toNonIndexed()
  function canopy(geometry:THREE.BufferGeometry,x:number,y:number,z:number,w:number,h:number,d:number,trunk=false){
    const attr=geometry.getAttribute('position')
    for(let k=0;k<attr.count;k++){
      const a=attr.getX(k),b=attr.getY(k),c=attr.getZ(k)
      xyz.push(x+a*w-.23*(y+b*h),y+b*h,z+c*d)
      const light=Math.min(1,Math.max(0,b*.66+.34+a*.23+c*.17))
      color.set(trunk?'#715438':'#164f39')
      if(!trunk)color.lerp(new THREE.Color('#aac636'),light)
      pigments.push(color.r,color.g,color.b)
    }
  }
  canopy(stem,0,.12,0,1,1,1,true)
  canopy(crown,-.10,.66,-.065,.704,.39,.56)
  canopy(crown,-.48,.56,.12,.461,.299,.38)
  canopy(crown,.35,.49,.16,.435,.353,.43)
  crown.dispose();stem.dispose()
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(pigments,3))
  const material=new THREE.MeshBasicMaterial({vertexColors:true})
  const grove:Array<{a:number;b:number;c:number;u:number;v:number;size:number;ratio:number}>=[]
  const cols=offsets.length
  for(let i=0;i<10800;i++){
    const z=(hash(i+17)-.5)*3540,d=24+hash(i+709)**1.63*860
    const patch=Math.sin(z*.029+d*.057)*.29+Math.cos(d*.019-z*.037)*.27+Math.cos(z*.016+d*.021)*.44
    if(patch<.15+hash(i+1801)*.53)continue
    const j=rows.findIndex(v=>v>z)-1,k=offsets.findIndex(v=>v>d)-1
    if(j<0||k<4)continue
    const x=(d-offsets[k]!)/(offsets[k+1]!-offsets[k]!)
    const y=(z-rows[j]!)/(rows[j+1]!-rows[j]!)
    const second=x+y>1,a=j*cols+k+(second?cols+1:0)
    const size=4.1+hash(i+1832)*8.4+6*smooth(38,130,d)
    grove.push({a,b:a+(second?-1:1),c:a+(second?-cols:cols),u:second?1-x:x,v:second?1-y:y,size,ratio:.52+.62*hash(i+813)})
  }
  const arch:Array<[number,number,number]>=[]
  for(let i=0;i<85;i++){
    const u=-165+hash(i+93)*133,v=(hash(i+26)-.5)*42
    const x=65+.88*u+.475*v,z=350-.475*u+.88*v
    let y=110
    while(y>55&&archRock(x,y,z)<0)y-=.65
    if(y>55&&Math.abs(v)<14)arch.push([x,y-.35,z])
  }
  const mesh=new THREE.InstancedMesh(geometry,material,grove.length+arch.length)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const matrix=new THREE.Matrix4()
  for(let i=0;i<mesh.count;i++){
    color.set('#549a86').lerp(new THREE.Color('#fffbb5'),hash(i+375))
    mesh.setColorAt(i,color)
    if(i>=grove.length){
      const [x,y,z]=arch[i-grove.length]!,h=2.8+hash(i)*5
      mesh.setMatrixAt(i,matrix.makeScale(h,h*.78,h).setPosition(x,y,z))
    }
  }
  mesh.castShadow=true
  const pt=new THREE.Vector3(),bary=new THREE.Vector3()
  function update(grid:THREE.BufferAttribute|THREE.InterleavedBufferAttribute){
    for(let i=0;i<grove.length;i++){
      const {a,b,c,u,v,size,ratio}=grove[i]!
      pt.fromBufferAttribute(grid,a).multiplyScalar(1-u-v)
      pt.addScaledVector(bary.fromBufferAttribute(grid,b),u)
      pt.addScaledVector(bary.fromBufferAttribute(grid,c),v)
      pt.y-=size*.09
      mesh.setMatrixAt(i,matrix.makeScale(size,size*ratio,size).setPosition(pt))
    }
    mesh.instanceMatrix.needsUpdate=true
    mesh.computeBoundingSphere()
  }
  return {mesh,update,dispose(){mesh.dispose();material.dispose();geometry.dispose()}}
}
