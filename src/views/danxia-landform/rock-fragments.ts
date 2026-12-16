import * as THREE from 'three'

type Face = { vertices: THREE.Vector3[], fresh: boolean }

// Sites in the same coordinates as the source slab. The top right corner
// breaks more finely, leaving a larger central core and oblique joints.
const sites = [
 [-17,-9,6],[-9,-20,4],[14,-12,9],[-17,7,-3],[-2,1,1],
 [19,0,-5],[-8,20,0],[7,11,2],[18,17,-7]
].map(([x,y,z])=>new THREE.Vector3(x,y,z))

function center(vertices:THREE.Vector3[]){
 return vertices.reduce((c,v)=>c.add(v),new THREE.Vector3()).divideScalar(vertices.length)
}

// Retain the half nearest 'site'. The intersection loop caps this cell
// and also forms the opposite face of its neighbouring fragment.
function clip(faces:Face[],site:THREE.Vector3,other:THREE.Vector3){
 const normal=other.clone().sub(site).normalize()
 const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,site.clone().lerp(other,.5))
 const result:Face[]=[],rim:THREE.Vector3[]=[]
 for(const face of faces){
  const vertices:THREE.Vector3[]=[]
  let a=face.vertices[face.vertices.length-1]!,da=plane.distanceToPoint(a)
  for(const b of face.vertices){
   const db=plane.distanceToPoint(b)
   if((da<0)!==(db<0)){
    const p=a.clone().lerp(b,da/(da-db))
    const shared=rim.find(v=>v.distanceToSquared(p)<1e-16)
    vertices.push(shared??p)
    if(!shared)rim.push(p)
   }
   if(db<0)vertices.push(b)
   a=b;da=db
  }
  if(vertices.length>=3)result.push({vertices,fresh:face.fresh})
 }
 if(rim.length>=3){
  const c=center(rim),u=rim[0]!.clone().sub(c).normalize(),v=normal.clone().cross(u)
  const angle=(p:THREE.Vector3)=>Math.atan2(v.dot(p)-v.dot(c),u.dot(p)-u.dot(c))
  rim.sort((a,b)=>angle(a)-angle(b))
  result.push({vertices:rim,fresh:true})
 }
 return result
}

function fragmentGeometry(faces:Face[]){
 const xyz:number[]=[],rgb:number[]=[]
 for(const {vertices,fresh} of faces){
  // A centre fan preserves every shared edge, including collinear vertices
  // where the cut crosses adjacent triangles of one sedimentary layer.
  const c=center(vertices)
  function vertex(p:THREE.Vector3){
   xyz.push(p.x,p.y,p.z)
   if(!fresh){rgb.push(1,1,1);return}
   const bed=p.y+.09*p.x+.04*p.z
   const light=(p===c?1.13:.96)+.08*Math.sin(.79*bed)+.046*Math.sin(1.62*bed+.38*p.x)
   rgb.push(1.16*light,1.03*light,.83*light)
  }
  for(let i=0;i<vertices.length;i++){
   vertex(c);vertex(vertices[i]!);vertex(vertices[(i+1)%vertices.length]!)
  }
 }
 const geometry=new THREE.BufferGeometry()
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
 geometry.computeVertexNormals()
 return geometry
}

/** Split once, without re-centring. Every fragment inherits the original
 * bedding coordinates and fits the intact slab up to the instant of impact. */
export function createRockFragments(source:THREE.BufferGeometry):THREE.BufferGeometry[]{
 const positions=source.getAttribute('position'),index=source.getIndex(),shell:Face[]=[]
 const point=(i:number)=>new THREE.Vector3().fromBufferAttribute(positions,index?index.getX(i):i)
 for(let i=0;i<(index?.count??positions.count);i+=3){
  shell.push({vertices:[point(i),point(i+1),point(i+2)],fresh:false})
 }
 return sites.map(site=>{
  let faces=shell
  for(const other of sites)if(other!==site)faces=clip(faces,site,other)
  return fragmentGeometry(faces)
 })
}
