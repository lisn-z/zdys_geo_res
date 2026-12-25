import * as T from 'three'
import {branchGeometry,broadleafMaterial} from '@/components/common/landform-lab/broadleaf'
import type {XYZ} from '@/components/common/landform-lab/water-types'
export type P = XYZ

export function random(seed: number){
  return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}

// 多个街区共用一次生成的枝叶图集，切换方案只改变根组可见性。
function makeGroves(){
  const green=broadleafMaterial()
  // 秋叶使用同一张透明图集，保留实例的暖色，避开绿叶的专用调色。
  const gold=new T.MeshLambertMaterial({
    map:green.map,side:T.DoubleSide,alphaTest:green.alphaTest,alphaToCoverage:true,vertexColors:true,
  })
  gold.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal*=faceDirection;')
  }
  return {geo:branchGeometry(3),green,gold}
}
const groves=new WeakMap<T.Object3D,ReturnType<typeof makeGroves>>()
function foliage(group:T.Group){
  let owner:T.Object3D=group
  while(owner.parent)owner=owner.parent
  const cached=groves.get(owner)
  if(cached)return cached
  const grove=makeGroves()
  groves.set(owner,grove)
  return grove
}

// 同一类建筑构件一次绘制。使用世界坐标，剖切和导流共用原位置。
export function kit(root:T.Group,name:string){
  const parts = new Map<string,{geometry:T.BufferGeometry,transforms:T.Matrix4[],colors:T.Color[]}>()
  const obj=new T.Object3D(),up=new T.Vector3(0,1,0)
  function add(kind:string,make:()=>T.BufferGeometry,hex:string){
    if(!parts.has(kind))parts.set(kind,{geometry:make(),transforms:[],colors:[]})
    const p=parts.get(kind)!
    obj.updateMatrix()
    p.transforms.push(obj.matrix.clone())
    p.colors.push(new T.Color(hex))
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,c:string,yaw=0){
    obj.position.set(x,y,z);obj.rotation.set(0,yaw,0);obj.scale.set(w,h,d)
    add('方构件',()=>new T.BoxGeometry(),c)
  }
  function post(x:number,y:number,z:number,r:number,h:number,c:string){
    obj.position.set(x,y,z);obj.rotation.set(0,0,0);obj.scale.set(r,h,r)
    const sides=r>.8?40:8
    add('圆构件'+sides,()=>new T.CylinderGeometry(1,1,1,sides),c)
  }
  function link(a:P,b:P,r:number,c:string,w=r,sides=8){
    const u=new T.Vector3(...a),v=new T.Vector3(...b)
    obj.position.lerpVectors(u,v,.5)
    obj.scale.set(r,v.distanceTo(u),w)
    obj.quaternion.setFromUnitVectors(up,v.sub(u).normalize())
    add(sides===8?'连杆':'圆管'+sides,()=>new T.CylinderGeometry(1,1,1,sides),c)
  }
  function tuft(x:number,y:number,z:number,w:number,h:number,d:number,c:string,angle=0){
    obj.position.set(x,y,z);obj.rotation.set(.07,angle,.1);obj.scale.set(w,h,d)
    add('枝叶',()=>new T.IcosahedronGeometry(1,0),c)
  }
  const rng=random(125)
  function tree(x:number,z:number,h:number,y=.1,autumn=false){
    const grove=foliage(root)
    const colors=autumn?['#d57027','#ef8c26','#ffab29','#ffd142','#ffeb68']:
      rng()>.5?['#246347','#3e8548','#6caa3b','#8fc73f','#bad549']:['#196253','#297d58','#41985a','#64ad4f','#91c149']
    post(x,y+h*.26,z,h*.037,h*.52,'#78543b')
    const angle=rng()*6
    for(let i=0;i<6;i++){
      const a=angle+i*2.4,r=h*(i===5?0:.16+.04*rng())
      const u=x+Math.sin(a)*r,v=z+Math.cos(a)*r,b=y+h*(.49+i*.062)
      if(i<5)link([x,y+h*.25,z],[u,b,v],h*.014,'#614e37')
      const width=h*(i===5?.316:.272),height=h*(.395+.074*rng())
      obj.position.set(u,b-.48*height,v)
      obj.rotation.set(.04*Math.sin(a),a,.068*Math.cos(a))
      obj.scale.set(width,height,width*.94)
      add(autumn?'金色树冠':'阔叶树冠',()=>grove.geo,colors[Math.min(4,i)]!)
    }
  }
  function finish(){
    for(const [key,p] of parts){
      const material=key==='阔叶树冠'?foliage(root).green:key==='金色树冠'?foliage(root).gold:
        new T.MeshStandardMaterial({roughness:.83})
      const m=new T.InstancedMesh(p.geometry,material,p.transforms.length)
      for(let i=0;i<m.count;i++){m.setMatrixAt(i,p.transforms[i]!);m.setColorAt(i,p.colors[i]!)}
      m.name=name+' · '+key;m.castShadow=m.receiveShadow=true
      root.add(m)
    }
    parts.clear()
  }
  return {box,post,link,tuft,tree,finish}
}
export function group(root:T.Group,name:string){
  const g=new T.Group()
  g.name=name;root.add(g)
  return g
}
export function slab(root:T.Group,name:string,at:P,size:P,color:string){
  const m=new T.Mesh(new T.BoxGeometry(...size),new T.MeshLambertMaterial({color}))
  m.position.fromArray(at);m.name=name;m.receiveShadow=true;root.add(m)
  return m
}
