import * as THREE from 'three'
import { shore, ramp } from './coast'

// 砾滩近景。固定每枚砾石的位置和埋深，随滩面抬高逐渐露出，倒放也不重新随机布点。
export function makeShingle(scene:THREE.Scene,surface:(x:number,z:number)=>number){
  let seed=785
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const positions: {x:number;z:number;r:number;spin:number;bury:number;width:number;rise:number;tint:number}[]=[]
  const colors=[0x655753,0x937668,0x766b61,0xab8e79,0xc9b191,0x89796c,0xd9c7ac,0x585455]
  for(let row=0;row<36;row++)for(let j=0;j<85;j++){
    const x=-77.65+(j+rand())*.139
    const v=-2.05+(row+rand())*.151
    const offset=v+.27*Math.sin(2*x)+.12*Math.cos(5.3*x)
    const density=ramp(-77.7,-74.8,x)*ramp(-65.8,-69,x)*
      (1-ramp(.64,2.65,Math.abs(offset-.19)))
    if(rand()>density)continue
    const z=shore(x)+v
    const r=(.038+.097*rand()**2)*(.72+.35*density+.2*Math.cos(2.2*offset))
    positions.push({x,z,r,spin:rand()*Math.PI,bury:rand()*.92-.18,
      width:.61+.36*rand(),rise:.32+.34*rand(),tint:colors[Math.floor(rand()*colors.length)]!})
  }
  // 砾石只沿高程变化，在固定的平面坐标烘焙接触阴影，不必逐帧画阴影贴图。
  const size=768,shade=new Uint8Array(size*size)
  for(const {x,z,r,spin,width} of positions){
    const cx=(x+80)*size/18+.27*r*size/18,cz=(z+8)*size/20-.14*r*size/20
    const limit=Math.ceil(r*size*.1)
    const sn=Math.sin(spin),cs=Math.cos(spin)
    for(let j=Math.floor(cz)-limit;j<=cz+limit;j++)for(let i=Math.floor(cx)-limit;i<=cx+limit;i++){
      const u=(i+.5-cx)*18/(size*r),v=(j+.5-cz)*20/(size*r)
      const dist=(u*cs-v*sn)**2+((u*sn+v*cs)/width)**2
      const index=j*size+i
      shade[index]=Math.max(shade[index]!,255*(1-ramp(.25,2.55,dist)))
    }
  }
  const contact=new THREE.DataTexture(shade,size,size,THREE.RedFormat)
  contact.generateMipmaps=true
  contact.magFilter=THREE.LinearFilter
  contact.minFilter=THREE.LinearMipmapLinearFilter
  contact.needsUpdate=true
  const shape=new THREE.SphereGeometry(1,8,5)
  const point=shape.getAttribute('position'),shades=[]
  for(let i=0;i<point.count;i++){
    const u=point.getX(i),v=point.getY(i),w=point.getZ(i)
    point.setXYZ(i,u*(1+.12*w),v*(1-.1*u)+.05*w,w*(1-.15*u*v))
    const light=.45+.55*ramp(-.7,.5,v)
    shades.push(light,light,light)
  }
  shape.setAttribute('color',new THREE.Float32BufferAttribute(shades,3))
  shape.computeVertexNormals()
  const mesh=new THREE.InstancedMesh(shape,new THREE.MeshLambertMaterial({vertexColors:true}),positions.length)
  mesh.name='砾滩 · 磨圆的砾石'
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(-72,1,0),14)
  const color=new THREE.Color()
  positions.forEach(({tint},i)=>mesh.setColorAt(i,color.setHex(tint)))
  scene.add(mesh)
  const rock=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),normal=new THREE.Vector3()
  let previous=-1,prevBeach=-1
  function update(gravel:number,beach:number){
    if(gravel===previous&&beach===prevBeach)return
    previous=gravel;prevBeach=beach
    for(let i=0;i<positions.length;i++){
      const {x,z,r,width,rise,spin,bury}=positions[i]!
      const visible=ramp(bury-.14,bury+.21,gravel)
      const radius=r*(.15+.85*visible)
      normal.set(surface(x-.09,z)-surface(x+.09,z),.18,surface(x,z-.09)-surface(x,z+.09)).normalize()
      rock.position.set(x,surface(x,z)+r*(.06*visible-.25*(1-visible)),z)
      rock.quaternion.setFromUnitVectors(up,normal)
      rock.rotateY(spin)
      rock.scale.set(radius,radius*rise,radius*width)
      rock.updateMatrix()
      mesh.setMatrixAt(i,rock.matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
  }
  return {contact,update}
}
