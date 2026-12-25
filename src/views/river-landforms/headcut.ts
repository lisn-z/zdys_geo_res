import * as THREE from 'three'
import { captureBeat } from './basin'
import { fade } from './basin-relief'
import type { Basin } from './contract'

/** Falling material and spray share the terrain's six headcut failures. */
export function createHeadcut(b:Basin,gully:THREE.Vector4,runoff:THREE.Vector4) {
  const group=new THREE.Group()
  const number=134
  function lines(n:number,color:number) {
    const geo=new THREE.BufferGeometry()
    const p=new THREE.BufferAttribute(new Float32Array(n*6),3).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('position',p)
    const mat=new THREE.LineBasicMaterial({color,transparent:true,depthWrite:false})
    const mesh=new THREE.LineSegments(geo,mat)
    mesh.frustumCulled=false
    group.add(mesh)
    return {p,mat,dispose:()=>{geo.dispose();mat.dispose()}}
  }
  const rain=lines(number,0xc9efff)
  const spray=lines(74,0xe3fcff)
  const debris=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),
    new THREE.MeshLambertMaterial({color:0x9f673b,flatShading:true}),32)
  debris.frustumCulled=false
  group.add(debris)
  const dummy=new THREE.Object3D()
  let time=0,run=0
  function update(q:number,dt:number,level:number,resistance:number,slope:number) {
    group.visible=q>=0 && q<.65
    if(!group.visible){gully.w=0;return}
    const beat=captureBeat(q)
    const [x,y,z]=b.anchors.capture!, [cx,cy,cz]=b.anchors.scarp!
    const vx=cx-x,vz=cz-z
    const amp=fade(0,.05,q)*fade(.65,.59,q)
    const flow=.66+level*.34
    rain.mat.opacity=amp*.46
    rain.mat.opacity*=flow
    debris.material.color.setHex([0xaa7139,0x916345,0x745952][resistance]??0x916345)
    debris.count=32-6*resistance
    time+=dt
    run+=dt*(.88+level*.17+slope*.23)
    for(let i=0;i<number;i++){
      const r=Math.sqrt(i/number)*4.6
      const X=cx+r*Math.sin(i*2.4),Z=cz+r*Math.cos(i*2.4)
      const Y=b.height(X,Z)+5.5*(1-(time*1.52+i*.618)%1)
      rain.p.setXYZ(2*i,X,Y,Z);rain.p.setXYZ(2*i+1,X-.116,Y+.62,Z)
    }
    rain.p.needsUpdate=true
    const d=Math.hypot(vx,vz)||1
    gully.set(x,y,z,amp)
    runoff.set(vx/d,vz/d,run*1.7,flow*(1+.22*beat.scour))
    spray.mat.opacity=amp*(.39+.6*beat.scour)
    for(let i=0;i<74;i++){
      const f=(i*.618+run*1.4)%1,theta=i*1.772
      const x0=x+.59*f*Math.cos(theta)*flow,z0=z+.59*f*Math.sin(theta)*flow
      const y0=y+.16+.58*flow*(.56+.44*beat.scour)*4*f*(1-f)
      spray.p.setXYZ(2*i,x0,y0,z0);spray.p.setXYZ(2*i+1,x0+.044*Math.cos(theta),y0+.08*(1-2*f),z0+.044*Math.sin(theta))
    }
    spray.p.needsUpdate=true
    debris.visible=beat.collapse>0
    if(!debris.visible)return
    for(let i=0;i<debris.count;i++){
      const t=fade(.33+(i%6)*.042,.65+.13*Math.sin(i*17),beat.phase)
      const cross=Math.sin(i*2.187)*(.33+t*.29)
      const shift=t*(1.16+.28*Math.cos(i*2))+.14*Math.sin(i*4.94)
      const X=cx-vx*shift+vz*cross,Z=cz-vz*shift-vx*cross
      dummy.position.set(X,Math.max(y-.12,b.height(X,Z),cy-(cy-y)*t*t)+.16,Z)
      dummy.rotation.set(i+t*3,1.75*i,t*2)
      dummy.scale.setScalar((.056+.054*(i%3))*beat.collapse)
      dummy.updateMatrix();debris.setMatrixAt(i,dummy.matrix)
    }
    debris.instanceMatrix.needsUpdate=true
  }
  function dispose(){
    rain.dispose();spray.dispose()
    debris.dispose();debris.geometry.dispose();debris.material.dispose()
  }
  return {group,update,dispose}
}
