import * as THREE from 'three'
import {MarchingCubes} from 'three/examples/jsm/objects/MarchingCubes.js'
import {COLLAPSE,STACK_FAILURE,headWidth,headCenter,headTop,roofWear,roofCut,caveShape,rockField,smooth,hash,stackWear,stackCut} from './model'

// Leave several completely empty cells on every side: MarchingCubes omits
// its boundary cells. Keeping the isosurface inside closes the tip and roof.
export const FIELD_RESOLUTION=104
export const FIELD_CENTER=new THREE.Vector3(-85,65,0)
export const FIELD_SCALE=new THREE.Vector3(365,110,115)

export function createHeadlandField(material:THREE.Material){
  const n=FIELD_RESOLUTION,count=n**3,center=FIELD_CENTER,scale=FIELD_SCALE
  const mesh=new MarchingCubes(n,material,false,false,140000);mesh.isolation=0;mesh.position.copy(center);mesh.scale.copy(scale);mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=true
  const base=new Float32Array(count),top=new Float32Array(count),side=new Float32Array(count),dx2=new Float32Array(count),shape=new Float32Array(count),cut=new Float32Array(count)
  const xs=Array.from({length:n},(_,i)=>center.x+scale.x*(i/n*2-1)),ys=Array.from({length:n},(_,i)=>center.y+scale.y*(i/n*2-1)),zs=Array.from({length:n},(_,i)=>scale.z*(i/n*2-1))
  const notch=ys.map(y=>Math.exp(-(((y-2.3)/4.8)**2))),dy2=ys.map(y=>(y-3)**2),wear=xs.map(roofWear),headC=xs.map(headCenter)
  const elevations=zs.map(z=>xs.map(x=>headTop(x,z))),widths=xs.map(headWidth)
  for(let k=0;k<n;k++)for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const id=i+j*n+k*n*n,x=xs[i]!,y=ys[j]!,z=zs[k]!
    base[id]=Math.min(x+420,224-x,y+23,(224-x)*.8+5-Math.abs(z-headC[i]!)*.45)
    top[id]=elevations[k]![i]!-y;side[id]=widths[i]!-Math.abs(z-headC[i]!)+1.25*Math.sin(x*.21+y*.29)*Math.sin(z*.19)+.65*Math.sin(z*.63+y*.52)
    dx2[id]=(x-128-3*Math.sin(z*.05))**2;shape[id]=caveShape(x,y,z);cut[id]=roofCut(x,y,z)
  }
  const basalLoss=ys.flatMap(y=>xs.map(x=>stackWear(x,y,STACK_FAILURE)))
  function values(e:number,removeRoof=true,removeStack=true){
    const out=mesh.field,growth=Math.min(e,COLLAPSE),rx=12+growth*47,ry=3+growth*43,inner=headWidth(128)*(1-growth/.69),w=smooth(.45,COLLAPSE,e)
    const erosion=smooth(1.18,STACK_FAILURE,e)
    for(let k=0;k<n;k++)for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const id=i+j*n+k*n*n
      let v=Math.min(base[id]!,top[id]!-wear[i]!*w,side[id]!-(1+Math.min(e,1)*4)*notch[j]!)
      if(e>.035)v=Math.min(v,-Math.min((shape[id]!-dx2[id]!/(rx*rx)-dy2[j]!/(ry*ry))*Math.min(rx,ry)*.5,Math.abs(zs[k]!-headC[i]!)-inner))
      if(removeRoof&&e>=COLLAPSE){
        v=Math.min(v,-cut[id]!)
        if(xs[i]!>170){
          v-=erosion*basalLoss[i+j*n]!
          if(removeStack&&e>=STACK_FAILURE)v=Math.min(v,-stackCut(xs[i]!,ys[j]!,zs[k]!))
        }
      }
      out[id]=v
    }
  }
  function update(e:number){values(e);mesh.normal_cache.fill(0);mesh.update()}
  function worldGeometry(){
    const p=mesh.geometry.getAttribute('position'),norm=mesh.geometry.getAttribute('normal'),amount=mesh.geometry.drawRange.count,points=new Float32Array(amount*3),normals=new Float32Array(amount*3),v=new THREE.Vector3()
    for(let j=0;j<amount;j++){points[j*3]=center.x+p.getX(j)*scale.x;points[j*3+1]=center.y+p.getY(j)*scale.y;points[j*3+2]=p.getZ(j)*scale.z;v.set(norm.getX(j)/scale.x,norm.getY(j)/scale.y,norm.getZ(j)/scale.z).normalize();normals.set(v.toArray(),j*3)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(points,3));g.setAttribute('normal',new THREE.BufferAttribute(normals,3));return g
  }
  function fragments(){
    values(COLLAPSE,false)
    const roof=Float32Array.from(mesh.field,(v,i)=>Math.min(v,cut[i]!)),sites:THREE.Vector3[]=[]
    for(let attempt=0;attempt<2000&&sites.length<21;attempt++){
      const p=new THREE.Vector3(65+hash(attempt*3+140)*128,9+hash(attempt*3+141)*67,-52+hash(attempt*3+142)*104)
      if(roofCut(p.x,p.y,p.z)<1||rockField(p.x,p.y,p.z,COLLAPSE,false)<.4||sites.some(s=>s.distanceTo(p)<14))continue
      sites.push(p)
    }
    // Roof cuts are bounded in world space. Include several extra cells on all
    // sides for marching-cube interpolation and the finite-difference normals.
    const nearest=new Float32Array(count),second=new Float32Array(count),owner=new Uint8Array(count)
    const lo=xs.findIndex(x=>x>28),hi=xs.findIndex(x=>x>226),fy=ys.findIndex(y=>y> -9),ty=ys.findIndex(y=>y>99)
    const fz=zs.findIndex(z=>z> -76),tz=zs.findIndex(z=>z>76)
    for(let k=fz;k<tz;k++)for(let j=fy;j<ty;j++)for(let i=lo;i<hi;i++){
      const id=i+j*n+k*n*n;let first=Infinity,next=Infinity,who=0
      for(let s=0;s<sites.length;s++){const p=sites[s]!,d=(xs[i]!-p.x)**2+(ys[j]!-p.y)**2+(zs[k]!-p.z)**2;if(d<first){next=first;first=d;who=s}else if(d<next)next=d}
      nearest[id]=first;second[id]=next;owner[id]=who
    }
    const fragments:{geometry:THREE.BufferGeometry;origin:THREE.Vector3;seed:THREE.Vector3}[]=[]
    mesh.field.fill(-100)
    for(let s=0;s<sites.length;s++){
      const p=sites[s]!
      for(let k=fz;k<tz;k++)for(let j=fy;j<ty;j++)for(let i=lo;i<hi;i++){
        const id=i+j*n+k*n*n,d=(xs[i]!-p.x)**2+(ys[j]!-p.y)**2+(zs[k]!-p.z)**2
        mesh.field[id]=Math.min(roof[id]!,(owner[id]===s?second[id]!-d:nearest[id]!-d)/40)
      }
      mesh.normal_cache.fill(0);mesh.update();if(!mesh.geometry.drawRange.count)continue
      const geometry=worldGeometry();geometry.computeBoundingBox();const origin=geometry.boundingBox!.getCenter(new THREE.Vector3());geometry.translate(-origin.x,-origin.y,-origin.z);fragments.push({geometry,origin,seed:p.clone()})
    }
    update(COLLAPSE);const support=worldGeometry()
    return{fragments,support}
  }
  function stackFragments(){
    // Extract both halves from the same worn stack, split by an uneven joint.
    // The complement of the basal fracture remains attached to the seabed.
    values(STACK_FAILURE,true,false)
    const original=mesh.field.slice(),pieces:THREE.BufferGeometry[]=[]
    for(const side of [-1,1]){
      mesh.field.fill(-100)
      for(let k=0;k<n;k++)for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const x=xs[i]!,y=ys[j]!,z=zs[k]!
        if(x<145||y<0||Math.abs(z)>45)continue
        const id=i+j*n+k*n*n,joint=headCenter(x)+1.4*Math.sin(y*.19+x*.09)
        mesh.field[id]=Math.min(original[id]!,stackCut(x,y,z),side*(z-joint))
      }
      mesh.normal_cache.fill(0);mesh.update();pieces.push(worldGeometry())
    }
    return pieces
  }
  return{mesh,update,fragments,stackFragments,worldGeometry}
}
