import * as THREE from 'three'
import {clamp} from './math'

// The x/z grid stays fixed when the terrain erodes. Each unit contains at
// most one grid edge, so two small tables replace per-vertex binary searches.
export function intervalLookup(axis:number[]){
 const first=Math.floor(axis[0]!),last=axis.length-2
 const cells=new Uint16Array(Math.ceil(axis[last+1]!-first)+1)
 for(let i=0,j=0;i<cells.length;i++){
  while(j<last&&axis[j+1]!<=i+first)j++
  cells[i]=j
 }
 return (v:number)=>{
  const i=cells[clamp(Math.floor(v)-first,0,cells.length-1)]!
  return i<last&&axis[i+1]!<=v?i+1:i
 }
}
// Reuse the indexed buffers on every seek. Match Three's area-weighted
// vertex normals and bound the new surface in the same normalization pass.
export function createTerrainBuffers(vertices:Float32Array,indices:Uint32Array){
 const geometry=new THREE.BufferGeometry()
 const position=new THREE.BufferAttribute(vertices,3).setUsage(THREE.DynamicDrawUsage)
 const normals=new Float32Array(vertices.length)
 const normal=new THREE.BufferAttribute(normals,3).setUsage(THREE.DynamicDrawUsage)
 const bounds=new THREE.Sphere()
 geometry.setAttribute('position',position)
 geometry.setAttribute('normal',normal)
 geometry.setIndex(new THREE.BufferAttribute(indices,1))
 function finish(){
  normals.fill(0)
  for(let i=0;i<indices.length;i+=3){
   const a=3*indices[i]!,b=3*indices[i+1]!,c=3*indices[i+2]!
   const ux=vertices[c]!-vertices[b]!,uy=vertices[c+1]!-vertices[b+1]!,uz=vertices[c+2]!-vertices[b+2]!
   const vx=vertices[a]!-vertices[b]!,vy=vertices[a+1]!-vertices[b+1]!,vz=vertices[a+2]!-vertices[b+2]!
   const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx
   normals[a]!+=x;normals[b]!+=x;normals[c]!+=x
   normals[a+1]!+=y;normals[b+1]!+=y;normals[c+1]!+=y
   normals[a+2]!+=z;normals[b+2]!+=z;normals[c+2]!+=z
  }
  let radiusSq=0
  for(let i=0;i<normals.length;i+=3){
   const x=normals[i]!,y=normals[i+1]!,z=normals[i+2]!,inv=1/(Math.sqrt(x*x+y*y+z*z)||1)
   normals[i]=x*inv;normals[i+1]=y*inv;normals[i+2]=z*inv
   const px=vertices[i]!,py=vertices[i+1]!,pz=vertices[i+2]!
   radiusSq=Math.max(radiusSq,px*px+py*py+pz*pz)
  }
  bounds.center.set(0,0,0)
  bounds.radius=Math.sqrt(radiusSq)+1e-6
  geometry.boundingSphere=bounds
  position.needsUpdate=true;normal.needsUpdate=true
 }
 return {geometry,position,finish}
}
