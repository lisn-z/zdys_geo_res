import * as T from 'three'
import {center,width,ground} from './terrain'

export function randomizer(seed:number){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
}
export function instance(root:T.Group,g:T.BufferGeometry,count:number,shade=true){
  const mesh=new T.InstancedMesh(g,new T.MeshLambertMaterial(),count)
  mesh.castShadow=shade;mesh.receiveShadow=true;mesh.count=0;root.add(mesh)
  const m=new T.Matrix4(),p=new T.Vector3(),c=new T.Color(),q=new T.Quaternion(),s=new T.Vector3()
  const e=new T.Euler()
  function at(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,turn=0,roll=0){
    if(mesh.count>=count)return
    q.setFromEuler(e.set(0,turn,roll,'YXZ'))
    mesh.setMatrixAt(mesh.count,m.compose(p.set(x,y,z),q,s.set(w,h,d)))
    mesh.setColorAt(mesh.count++,c.setHex(tint))
  }
  return {at,mesh}
}

// Pollarded willows along the water. The slender shoots curve back down
// from the older, spreading limbs; they stay bare through the ice season.
export function willows(root:T.Group){
  const rand=randomizer(306)
  const pts:number[]=[],tones:number[]=[],ix:number[]=[],twigs:number[]=[],fibre:number[]=[]
  const c=new T.Color(),v=new T.Vector3(),u=new T.Vector3(),p=new T.Vector3()
  function wood(a:T.Vector3,b:T.Vector3,ra:number,rb:number,light:number){
    const start=pts.length/3
    c.setHex(0x584131).multiplyScalar(light)
    const axis=b.clone().sub(a).normalize()
    v.crossVectors(axis,p.set(0,0,1)).normalize();u.crossVectors(v,axis)
    for(let j=0;j<5;j++){
      const angle=j*Math.PI*.4
      p.copy(v).multiplyScalar(Math.cos(angle)).addScaledVector(u,Math.sin(angle))
      pts.push(a.x+ra*p.x,a.y+ra*p.y,a.z+ra*p.z,b.x+rb*p.x,b.y+rb*p.y,b.z+rb*p.z)
      tones.push(c.r,c.g,c.b,c.r,c.g,c.b)
      const k=start+j*2,l=start+(j+1)%5*2
      ix.push(k,k+1,l,l,k+1,l+1)
    }
  }
  function tree(x:number,z:number,h:number){
    const base=new T.Vector3(x,ground(x,z)-.21,z),crown=base.clone().add(new T.Vector3((rand()-.5)*.12*h,.41*h,(rand()-.5)*.12*h))
    wood(base,crown,h*.054,h*.041,.87)
    for(let j=0;j<7;j++){
      const a=j*2.399+rand()*.37,d=(.14+.18*rand())*h
      const elbow=crown.clone().add(new T.Vector3(d*Math.cos(a)*.59,h*(.13+.1*rand()),d*Math.sin(a)*.59))
      const tip=crown.clone().add(new T.Vector3(d*Math.cos(a),h*(.38+.2*rand()),d*Math.sin(a)))
      wood(crown,elbow,h*.026,h*.016,.93);wood(elbow,tip,h*.016,h*.006,1.4)
      for(let i=0;i<10;i++){
        const f=a+2.6*(rand()-.5),reach=h*(.08+.14*rand()),fall=h*(.2+.36*rand())
        const start=tip.clone().lerp(elbow,rand()*.61)
        let prev=start
        c.setHex(i%3?0x836133:0xb78a44).multiplyScalar(.56+.81*rand())
        for(let t=.25;t<1.01;t+=.25){
          const length=reach*(1-(1-t)**3)
          const next=new T.Vector3(start.x+length*Math.cos(f),start.y+h*.12*Math.sin(t*3.14)-fall*t*t,start.z+length*Math.sin(f))
          twigs.push(prev.x,prev.y,prev.z,next.x,next.y,next.z)
          fibre.push(c.r,c.g,c.b,c.r,c.g,c.b)
          prev=next
        }
      }
    }
  }
  for(let dir=-1;dir<=1;dir+=2)for(let z=-86;z<82;z+=3.2+rand()*6.46){
    if(dir===1&&z>16&&z<61||dir===-1&&z>23&&z<61||Math.abs(z)<8)continue
    const x=center(z)+dir*(width(z)+2.2+rand()*4.9)
    tree(x,z,1.92+rand()*2.14)
    if(rand()>.57)tree(x+dir*(2.1+rand()),z+rand()*1.79,2+rand()*1.67)
  }
  // 滩地两旁的柳丛，避开进水渠和闸口。
  for(const [x,z] of [[-32,21],[-34,23],[-30,15],[-14,39],[-12,41],[-24,45],[-9,22],[-11,20]] as const){
    tree(x,z,1.9+rand()*1.43)
  }
  function geometry(data:number[],rgb:number[]){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(data,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    return g
  }
  const g=geometry(pts,tones);g.setIndex(ix);g.computeVertexNormals()
  const mesh=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  mesh.castShadow=true;mesh.receiveShadow=true;mesh.name='河滩老柳'
  root.add(mesh,new T.LineSegments(geometry(twigs,fibre),new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.69})))
}
