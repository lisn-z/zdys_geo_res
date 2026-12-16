import * as THREE from 'three'
import {hash,smooth} from './model'
import {CAVITY_STEPS,WALL_X,cavityBlend,stageDepth,uncutPoint} from './cavity-model'
import {createCavityEffects} from './cavity-effects'
export {WALL_X,POCKETS,cavityDepth} from './cavity-model'

// Use more samples on the side with the smaller pores. Only the front is
// weathered. Connect its perimeter to a rounded, broken shoulder and back.
function outcrop(){
 const left=148,nx=364,ny=188,stride=nx+1,faceCount=stride*(ny+1)
 const pos:number[]=[],ix:number[]=[],rim:number[]=[]
 const xAt=(i:number)=>i<=left?5*(i/left-1):5*(i-left)/(nx-left)
 const yAt=(j:number)=>j/ny*4.6-.08
 for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
  pos.push(...uncutPoint(xAt(i),yAt(j)))
  const k=j*stride+i
  if(j<ny&&i<nx)ix.push(k,k+1,k+stride,k+1,k+stride+1,k+stride)
 }
 for(let i=0;i<nx;i++)rim.push(i)
 for(let j=0;j<ny;j++)rim.push(j*stride+nx)
 for(let i=nx;i>0;i--)rim.push(ny*stride+i)
 for(let j=ny;j>0;j--)rim.push(j*stride)
 let previous=rim
 for(const t of [.06,.18,.34,.55,.74,.9,1]){
  const next:number[]=[],bulge=Math.sin(Math.PI*t),round=t*t
  for(const k of rim){
   const x=pos[k*3]!,y=pos[k*3+1]!,z=pos[k*3+2]!
   const u=xAt(k%stride)/5,v=Math.floor(k/stride)/ny*2-1
   const backX=u*3.78*(1-.18*v*v),backY=-.22+(v+1)*(1.77-.25*u*u)
   next.push(pos.length/3)
   pos.push(
    x*(1-round)+backX*round+bulge*(.085*x+.12*Math.sin(5*v+t*8)),
    y*(1-round)+backY*round+bulge*(y+.22)*(.041+.033*Math.sin(4*x+t*8)),
    z*(1-t)+t*(-2.02+.14*Math.sin(6*u+1.8*v))+.045*bulge*Math.sin(v*6-u*15+t*8)
   )
  }
  for(let i=0;i<rim.length;i++){
   const j=(i+1)%rim.length
   ix.push(previous[i]!,next[i]!,previous[j]!,previous[j]!,next[i]!,next[j]!)
  }
  previous=next
 }
 const center=pos.length/3
 pos.push(0,1.48,-2.42)
 for(let i=0;i<rim.length;i++)ix.push(center,previous[(i+1)%rim.length]!,previous[i]!)

 // Reuse the index and undeformed positions. Intermediate geometry is CPU-only;
 // the final mesh owns the morph attributes for both normals and positions.
 const geometry=new THREE.BufferGeometry()
 geometry.setIndex(ix)
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
 geometry.computeVertexNormals()
 const positions:THREE.BufferAttribute[]=[],normals:THREE.BufferAttribute[]=[]
 const pore=new Float32Array(pos.length/3)
 for(const p of CAVITY_STEPS.slice(1)){
  const data=new Float32Array(pos)
  for(let k=0;k<faceCount;k++){
   const x=xAt(k%stride),y=yAt(Math.floor(k/stride)),depth=stageDepth(x,y,p)
   data[3*k+2]=pos[3*k+2]!-depth
   if(p===1&&x>0)pore[k]=smooth(0,.052,depth)
  }
  const frame=new THREE.BufferGeometry(),attribute=new THREE.BufferAttribute(data,3)
  frame.setIndex(geometry.index);frame.setAttribute('position',attribute);frame.computeVertexNormals()
  positions.push(attribute);normals.push(frame.getAttribute('normal') as THREE.BufferAttribute)
 }
 geometry.morphAttributes.position=positions;geometry.morphAttributes.normal=normals
 geometry.setAttribute('pore',new THREE.BufferAttribute(pore,1))
 geometry.computeBoundingSphere()
 return geometry
}

// Broken ledges at the foot blend the outcrop into the desert floor.
function footRubble(material:THREE.Material){
 const shape=new THREE.IcosahedronGeometry(1,0),count=152
 const rubble=new THREE.InstancedMesh(shape,material,count),piece=new THREE.Object3D()
 for(let i=0;i<count;i++){
  const side=i%2===0?-1:1,flank=i<28
  const x=flank?side*(4.75+hash(i+70)*.91):(hash(i+192)-.5)*10.6
  const scale=flank?.19+hash(i+51)*.5:.034+hash(i+51)**3*(.1+.23*Math.abs(x)/5)
  const z=flank?-.95+hash(i+91)*2.5:1.63+hash(i+91)**2*1.3
  piece.position.set(x,scale*.07,z)
  piece.rotation.set((hash(i+31)-.5)*.58,hash(i+73)*Math.PI,(hash(i+314)-.5)*.61)
  piece.scale.set(scale*1.35,scale*(.46+hash(i+61)*.53),scale*.83)
  piece.updateMatrix();rubble.setMatrixAt(i,piece.matrix)
 }
 rubble.castShadow=true;rubble.receiveShadow=true
 return rubble
}

export function createCavityWall(material:THREE.Material){
 const root=new THREE.Group();root.position.x=WALL_X
 const geometry=outcrop(),mat=material.clone() as THREE.MeshStandardMaterial
 const wet={value:0},salt={value:0}
 mat.onBeforeCompile=(shader,r)=>{
  material.onBeforeCompile(shader,r)
  shader.uniforms.cavityWet=wet;shader.uniforms.cavitySalt=salt
  shader.vertexShader='attribute float pore; varying vec3 weather;\n'+shader.vertexShader.replace('#include <project_vertex>',`
    weather=vec3(position.x,max(0.,position.z-transformed.z),pore);
    #include <project_vertex>`)
  shader.fragmentShader='uniform float cavityWet; uniform float cavitySalt; varying vec3 weather;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    float recessed=1.-exp(-weather.y*mix(1.6,5.9,smoothstep(-.3,.1,weather.x)));
    diffuseColor.rgb*=mix(vec3(1.,.99,.95),vec3(.36,.29,.24),recessed);
    diffuseColor.rgb*=1.-cavityWet*weather.z;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.83,.64),weather.z*cavitySalt);
  `)
 }
 const wall=new THREE.Mesh(geometry,mat);wall.castShadow=true
 const effects=createCavityEffects(),rubble=footRubble(material)
 root.add(wall,rubble,effects.root)
 let last=-1
 function update(p:number,t:number,visible:boolean){
  if(last!==p){
   const {k,q}=cavityBlend(p),weights=wall.morphTargetInfluences!
   weights.fill(0);if(k>0)weights[k-1]=1-q;weights[k]=q
   wet.value=.32*smooth(0,.12,p)*(1-smooth(.18,.36,p))
   salt.value=.45*smooth(.12,.29,p)*(1-smooth(.34,.57,p))
   last=p
  }
  effects.update(p,t,visible)
 }
 return {root,wall,update,dispose(){geometry.dispose();rubble.dispose();rubble.geometry.dispose();mat.dispose();effects.dispose()}}
}
