import * as THREE from 'three'
import {smooth,mix} from './math'

/** Match the actual coarse triangles at the boundary, not just the height formula. */
export function joinTerrainEdge(position:THREE.BufferAttribute|THREE.InterleavedBufferAttribute,half:number,band:number,outer:(x:number,z:number)=>number){
 for(let i=0;i<position.count;i++){
  const x=position.getX(i),z=position.getZ(i),d=Math.max(Math.abs(x),Math.abs(z)),w=smooth(half-band,half,d)
  if(w>0)position.setY(i,mix(position.getY(i),outer(x,z),w))
 }
}

/** Close the actual piecewise-linear boundaries, including every coarse triangle crossing. */
export function createTerrainJoin(half:number,innerSegments:number,outerWidth:number,outerSegments:number,source:THREE.Material){
 const material=source.clone();material.side=THREE.DoubleSide;material.clippingPlanes=source.clippingPlanes;material.onBeforeCompile=source.onBeforeCompile;material.customProgramCacheKey=()=>source.customProgramCacheKey()+'-seam';
 const geometry=new THREE.BufferGeometry(),mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;mesh.receiveShadow=true;
 const edges:{x:number;z:number}[][]=[];
 for(let edge=0;edge<4;edge++){
  const fixed=(edge<2?-1:1)*half,step=outerWidth/outerSegments,cell=(fixed/outerWidth+.5)*outerSegments,fraction=cell-Math.floor(cell),stops=new Set<number>([-half,half]);
  for(let i=1;i<innerSegments;i++)stops.add(-half+i*2*half/innerSegments);
  for(let i=0;i<=outerSegments;i++)for(const offset of [0,1-fraction]){const t=-outerWidth/2+(i+offset)*step;if(t>-half&&t<half)stops.add(t)}
  edges.push([...stops].sort((a,b)=>a-b).map(t=>edge%2===0?{x:fixed,z:t}:{x:t,z:fixed}));
 }
 function update(inner:(x:number,z:number)=>number,outer:(x:number,z:number)=>number){
  const points:number[]=[];for(const edge of edges)for(let i=0;i<edge.length-1;i++){
   const a=edge[i]!,b=edge[i+1]!,ai=inner(a.x,a.z),ao=outer(a.x,a.z),bi=inner(b.x,b.z),bo=outer(b.x,b.z);
   points.push(a.x,ai,a.z,b.x,bi,b.z,a.x,ao,a.z,b.x,bi,b.z,b.x,bo,b.z,a.x,ao,a.z);
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
 }
 return {mesh,update,dispose(){geometry.dispose();material.dispose()}};
}
