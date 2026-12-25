import * as T from 'three'
import {axis,height,level,creek,yellow,isCut} from './middle-land'
import {batch} from './middle-works'
import {canopy,leaves,treeGround} from './groves'

export function surroundings(root:T.Group,hidden:T.Group){
  let seed=3941
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const box=batch(root,new T.BoxGeometry(),3900)
  const tank=batch(root,new T.CylinderGeometry(1,1,1,24),36)
  // Northern treatment works. Separate basins, a distribution main and
  // rows of buildings make the end of the canal legible from above.
  for(const dir of [-1,1]){
    box(22*dir,9.83,-88.9,42, .3,1.8,0x797872)
    box(8*dir,9.81,-84,1.3,.34,12,0x797872)
    box(10*dir,10.36,-85,17,.68,.72,0x758d92)
    for(const z of [-84.75,-79.85])for(const xx of [13,18]){
      const x=xx*dir
      tank(x,10.02,z,2.22,1.01,2.22,0xccc6aa)
      tank(x,10.56,z,2,.11,2,0x196f95)
      box(x,10.74,z,.22,.19,4.23,0xd8d4bc)
      tank(x,10.91,z,.34,.62,.34,0xb7bdab)
    }
    for(let i=0;i<6;i++)for(const z of [-95,-84,-78]){
      if(i<3&&z>-92)continue
      const x=(8+i*6.05)*dir
      const w=2.8+rnd(),d=2.6+rnd(),n=2+Math.floor(rnd()*8)
      const y=9.66,h=n*1.13+1.55
      box(x,y+h*.5-.16,z,w,h,d,[0xc3cec6,0x95b3c3,0xe4d7bd][i%3]!)
      box(x,y+h-.05,z,w+.24,.28,d+.24,0x82929b)
      box(x-.36,y+h+.33,z,.92,.87,1.57,0xb2bec1)
      for(let j=0;j<n;j++)for(const sign of [-1,1]){
        const yy=y+1+j*1.13
        box(x,yy,z+sign*d*.5,w-.41,.58,.09,0x365b78)
        box(x+sign*w*.5,yy,z,.08,.58,d-.57,0x486876)
      }
    }
  }
  function homestead(x:number,z:number){
    const y=height(x,z)
    box(x,y+.81,z,2.05,2.41,1.72,0xf2e8d8)
    for(const k of [-1,1]){
      box(x+.47*k,y+1,z+.87,.45,.57,.08,0x4a6174)
      if(k===1)box(x,y+.44,z+.87,.46,.8,.08,0x7d533c)
    }
    const roof=rnd()>.52?0x9a422a:0x415468
    box(x,y+2.1,z,2.36,.21,2,roof)
    box(x,y+2.31,z,2.18,.24,1.45,roof)
    box(x,y+2.5,z,2.04,.18,.74,roof)
  }
  for(let i=0;i<7;i++)for(const z of [19,23.2])homestead(-19-3.29*i,z+rnd()*.48)
  for(const z of [48,52])for(let i=0;i<4;i++)homestead(14+3.23*i,z+.21*rnd())
  const p:number[]=[],ix:number[]=[],rgb:number[]=[]
  function field(x:number,z:number,w:number,d:number,tint:number){
    const c=new T.Color(tint)
    for(let i=0;i<=2*d;i++)for(let j=0;j<=2*w;j++){
      const a=x+j*.5,b=z+i*.5,y=height(a,b)+.045
      const k=p.length/3,s=(j%2?.82:1)*(.88+.22*rnd())
      p.push(a,y,b);rgb.push(c.r*s,c.g*s,c.b*s)
      const n=w*2+1
      if(i&&j)ix.push(k-n-1,k-1,k,k-n-1,k,k-n)
    }
  }
  const shades=[0xeabf4f,0x8dae46,0xcbd271,0xa3bf40,0x63963f,0xe1aa4d,0x9ea857]
  for(const sign of [-1,1]){
    for(let i=0;i<5;i++)for(let j=0;j<4;j++){
      const x=sign*17+(sign<0?-6:0)+i*6.5*sign,z=12+j*8.5
      if(z<26&&sign<0)continue
      field(x,z,6,8,shades[Math.floor(rnd()*7)]!)
    }
    for(let i=0;i<3;i++)field(sign*(19+i*9)-(sign<0?8:0),-70,8,6,shades[i+2]!)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(ix);g.computeVertexNormals()
  const crops=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true}));crops.receiveShadow=true;root.add(crops)
  const crowns=canopy(),leaf=leaves(),trunk=new T.CylinderGeometry(1,1,1,6)
  const tree=batch(root,crowns,3100,true,leaf),side=batch(hidden,crowns,550,true,leaf)
  const stem=batch(root,trunk,2550),sideStem=batch(hidden,trunk,450)
  const ground=treeGround(height,.5,true)
  const dark=new T.Color(0x155640),lime=new T.Color(0xabb941),color=new T.Color()
  function plant(x:number,z:number,r:number,tone:number){
    const y=ground(x,z),h=r*(1.01+.48*rnd()),crownY=y+.81*r+.75*h
    const cut=isCut(x,z),top=cut?side:tree
    const wood=cut?sideStem:stem
    wood(x,y+.64*r,z,.102*r,1.68*r,.102*r,0x66554a)
    top(x,crownY,z,r,h,r*.91,tone,rnd()*6.28)
    if(r>1.14)top(x+.42*r,crownY+.26*h,z,.68*r,.81*h,.73*r,color.setHex(tone).multiplyScalar(1.13).getHex(),rnd()*6.28)
  }
  for(let x=-44;x<45;x+=2.85){
    if(rnd()<.59)plant(x,-98.6,.67+rnd()*.43,0x478455)
    const z=94+rnd()*4
    if(height(x,z)>14.72&&rnd()<.52)plant(x,z,.74+rnd()*.52,0x4c823d)
  }
  for(const dir of [-1,1])for(let j=0;j<44;j++){
    const x=dir*(3+j*.94)
    for(const z of [-91,-75]){
      if(j%3!==0||(z===-75&&Math.abs(x)<10)||Math.abs(x)>41||rnd()<.2)continue
      plant(x,z,.54+rnd()*.28,0x4c8951)
    }
    if(j%9===0)box(x,10.18,-88.9,1.55,.53,.6,j%4===0?0xa15237:0xdde1e2)
  }
  // 林丛沿山脚成片，林间留出可读的丘陵、农田和引水工程。
  for(let k=0;k<436;k++){
    const cx=rnd()*192-96,cz=rnd()*191-96,n=3+Math.floor(rnd()*9)
    const shade=rnd()*.55
    for(let j=0;j<n;j++){
      const x=cx+(rnd()-.5)*9,z=cz+(rnd()-.5)*6.4
      if(Math.abs(x)>98||Math.abs(z)>97)continue
      if(Math.abs(x-axis(z))<7.9||z< -72&&Math.abs(x)<45)continue
      if(z>10&&z<46&&Math.abs(x)>15&&Math.abs(x)<51||z>46&&z<55&&x>12&&x<29||z< -63&&Math.abs(x)<46)continue
      if(Math.abs(z-creek(x))<5.8||Math.abs(z-yellow(x))<9.9)continue
      const y=height(x,z)
      if(z>71&&y<14.65||z>70&&z<88&&Math.abs(x-axis(z))<12||y<level(z)-1.3)continue
      if(Math.abs(x)<15&&Math.abs(z+5)<13)continue
      if((z> -64&&z< -26&&x> -8)&&!isCut(x,z))continue
      if(Math.hypot(height(x+.5,z)-height(x-.5,z),height(x,z+.5)-height(x,z-.5))>1.55)continue
      color.copy(dark).lerp(lime,shade+.19*rnd()).multiplyScalar(.79+.38*rnd())
      plant(x,z,.69+.73*rnd(),color.getHex())
    }
  }
}

