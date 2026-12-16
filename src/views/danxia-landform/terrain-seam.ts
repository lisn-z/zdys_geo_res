import * as THREE from 'three'
import type {createTerrainTile} from './terrain-tile'
type Tile=ReturnType<typeof createTerrainTile>
/** Seal the different sampled heights along a level-of-detail boundary. */
export function createTerrainSeam(inner:Tile,outer:Tile,half:number,segments:number,source:THREE.MeshStandardMaterial){
 const g=new THREE.BufferGeometry(),pos=new Float32Array((segments*4+1)*6),ix:number[]=[],mat=source.clone();mat.onBeforeCompile=source.onBeforeCompile;mat.side=THREE.DoubleSide;mat.clippingPlanes=source.clippingPlanes;mat.clipShadows=true
 for(let i=0;i<segments*4;i++){const a=i*2;ix.push(a,a+1,a+2,a+1,a+3,a+2)}g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setIndex(ix);const mesh=new THREE.Mesh(g,mat);mesh.frustumCulled=false;mesh.receiveShadow=true
 function refresh(){for(let i=0;i<=segments*4;i++){const edge=Math.min(3,Math.floor(i/segments)),t=i/segments-edge;let x=0,z=0;if(edge===0){x=-half+t*2*half;z=-half}else if(edge===1){x=half;z=-half+t*2*half}else if(edge===2){x=half-t*2*half;z=half}else{x=-half;z=half-t*2*half}pos.set([x,inner.sample(x,z),z,x,outer.sample(x,z),z],i*6)}g.getAttribute('position').needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere()}
 return {mesh,refresh,dispose(){g.dispose();mat.dispose()}}
}
