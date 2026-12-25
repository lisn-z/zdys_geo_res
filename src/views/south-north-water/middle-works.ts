import * as T from 'three'
import {axis,height,level} from './middle-land'

export function batch(root:T.Group,geo:T.BufferGeometry,n:number,shadow=true,material=new T.MeshLambertMaterial()){
  const mesh=new T.InstancedMesh(geo,material,n)
  mesh.count=0;mesh.castShadow=shadow;mesh.receiveShadow=true;root.add(mesh)
  const m=new T.Matrix4(),c=new T.Color(),p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3(),yAxis=new T.Vector3(0,1,0)
  return (x:number,y:number,z:number,w:number,h:number,d:number,tone:number,angle=0)=>{
    if(mesh.count>=n)return
    m.compose(p.set(x,y,z),q.setFromAxisAngle(yAxis,angle),s.set(w,h,d))
    mesh.setMatrixAt(mesh.count,m)
    mesh.setColorAt(mesh.count++,c.setHex(tone))
  }
}
const concrete=0xb3b4ad,wall=0xd9d6c5,blue=0x356289,trim=0xf1e9d8,steel=0x5d7580,red=0xad4531

export function works(root:T.Group,hidden:T.Group,cut:T.Group){
  const box=batch(root,new T.BoxGeometry(),1700)
  const barrier=batch(hidden,new T.BoxGeometry(),100)
  const cutBox=batch(cut,new T.BoxGeometry(),120)
  function reach(z0:number,z1:number,trough=false){
    // Lining, water, towpaths and kerbs share the same quarter-unit stations.
    const pts:number[]=[],colors:number[]=[],idx:number[]=[]
    const c=new T.Color()
    function band(a:number,b:number,h:number,k:number,tone:number){
      c.setHex(tone)
      for(let z=z0;z<=z1;z+=.25){
        const x=axis(z),y=level(z),i=pts.length/3
        pts.push(x+a,y+h,z,x+b,y+k,z)
        colors.push(c.r,c.g,c.b,c.r,c.g,c.b)
        if(z>z0)idx.push(i-2,i,i-1,i-1,i,i+1)
      }
    }
    for(const sign of [-1,1]){
      const a=sign*2.8,b=sign*(trough?3.0:3.67),d=sign*(trough?3.81:5.38)
      band(a*.83,a,-1.7,-.035,0x7e9794)
      band(a,b,-.035,.61,concrete)
      band(b,d,.61,.61,trough?wall:0x968f79)
      band(d,d,.61,trough?-2.01:-.45,0x909b9e)
      band(b,b+sign*.16,.63,.63,trim)
      if(!trough)band(d,d-sign*.11,.63,.63,trim)
    }
    if(trough)band(-3.81,3.81,-2.01,-2.01,concrete)
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(idx);g.computeVertexNormals()
    const mesh=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
    mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh)
  }
  reach(7,76);reach(-17,7,true);reach(-28,-17);reach(-87,-62)
  for(let z=-17;z<=7;z+=6){
    const y=level(z)-1.98
    box(0,y-.33,z,8.2,.66,1.41,wall)
    for(const x of [-2.4,2.4]){
      box(x,(y-1.9)/2,z,1.27,y+1.14,1.21,concrete)
      box(x,y-1,z,1.95,.76,1.34,concrete)
      box(x,.78,z,1.91,1.96,1.88,0x888e84)
    }
    box(0,y-3.27,z,4.8,.53,.76,concrete)
  }
  for(const dir of [-1,1]){
    const x=dir*3.63
    for(let i=0;i<24;i++){
      const z=-17+i
      box(x,level(z)+1.08,z,.083,.98,.081,steel)
      for(const off of [.97,1.48])box(x,level(z+.5)+off,z+.5,.095,.095,1.03,trim)
      box(dir*3.82,level(z+.5)-1.72,z+.5,.11,.15,1.01,0x727773)
    }
  }
  function gate(x:number,z:number,w:number,colour:number){
    const y=level(z)
    for(const side of [-1,0,1]){
      const xx=x+side*w*.48
      box(xx,y+.68,z,.56,5.02,3.13,concrete)
      box(xx,y+2.99,z,.77,.32,3.2,trim)
      box(xx,y+1.83,z+1.585,.21,1.41,.07,red)
    }
    box(x,y+3.38,z,w+1.37,.45,3.44,concrete)
    box(x,y+4.48,z,w+.61,1.97,2.94,trim)
    for(const side of [-1,1]){
      box(x,y+4.43,z+side*1.48,w+.34,.94,.1,blue)
      for(let i=0;i<10;i++)box(x+(i-4.5)*w/10,y+4.43,z+side*1.55,.066,1.03,.044,wall)
    }
    box(x,y+5.53,z,w+1.58,.34,3.53,colour)
    box(x,y+5.82,z,w+1.04,.28,3.17,colour)
    box(x,y+6,z,w+.63,.12,2.75,colour)
  }
  gate(axis(75),75,6.41,blue)
  gate(0,-85,6.12,blue)
  box(0,10,-86.68,7.97,3.22,.74,concrete)
  const shutter=new T.Mesh(new T.BoxGeometry(5.86,3.42,.38),new T.MeshLambertMaterial({color:0x297485}))
  shutter.position.set(axis(75),15.31,75);root.add(shutter)
  for(const sign of [-1,1]){
    const x=axis(75)+sign*6.3
    box(x,14.18,75,5.9,3.66,2.43,concrete)
    box(x,16.11,75,5.9,.34,2.66,wall)
    for(let k=0;k<6;k++)box(x+sign*(k-2.5)*.87,15.51,73.58,.32,1.18,.78,trim)
    const z=-45+sign*17,y=level(z)
    // Vertical shafts stand on the two banks. The stream passes through
    // the closed elbows; the central gap is never spanned by an open canal.
    for(const dir of [-1,1]){
      box(dir*3.54,y-.31,z,.74,4.34,3.6,wall)
      box(dir*3.54,y+1.41,z,1.03,.24,3.87,steel)
      box(dir*4.52,y+.83,z,1.34,3.03,2.76,trim)
      box(dir*4.52,y+2.37,z,1.47,.25,2.85,blue)
      box(dir*4.52,y+.88,z+1.4,1.02,1.35,.08,blue)
    }
    const zz=z-1.16*sign
    barrier(0,y-1.03,zz,6.46,4.04,2.35,concrete)
    cutBox(0,y+.61,zz,6.89,.34,2.43,concrete)
    box(0,y+1.51,z-.87*sign,7.66,.31,.39,red)
    for(let j=-3;j<=3;j++)box(j,y+.95,z-.87*sign,.078,.94,.081,steel)
    box(0,y+1.78,z,7.66,.3,.33,steel)
    box(0,y+.85,z, .28,1.76,2.11,wall)
  }
  return (amount:number)=>{shutter.position.y=13.05+amount*2.21}
}

