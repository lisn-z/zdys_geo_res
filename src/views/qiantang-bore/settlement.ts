import * as T from 'three'
import {branchGeometry,broadleafMaterial} from '@/components/common/landform-lab/broadleaf'
import {grid,plain,crest,shore,east,ground,randomSource} from './coast'
import {gauges,type Options} from './model'

const {sin,cos,PI,abs}=Math
interface Asset {matrix:T.Matrix4,color:T.Color}
function batch(parent:T.Group,g:T.BufferGeometry,name:string,shadows=true,material?:T.Material){
  const items:Asset[]=[]
  const transform=new T.Object3D()
  function put(x:number,y:number,z:number,w:number,h:number,d:number,color:number,a=0,roll=0){
    transform.position.set(x,y,z)
    transform.scale.set(w,h,d)
    transform.rotation.set(0,a,roll,'YXZ')
    transform.updateMatrix()
    items.push({matrix:transform.matrix.clone(),color:new T.Color(color)})
  }
  function finish(){
    const mesh=new T.InstancedMesh(g,material??new T.MeshLambertMaterial(),items.length)
    mesh.name=name
    for(let i=0;i<items.length;i++){
      const item=items[i]!
      mesh.setMatrixAt(i,item.matrix);mesh.setColorAt(i,item.color)
    }
    mesh.receiveShadow=true;mesh.castShadow=shadows
    parent.add(mesh);items.length=0
  }
  return {put,finish}
}

// 沿堤方向铺设田畦和道路。每一条带都跟随同一岸线，避免弯道处穿岸。
function lowlands(parent:T.Group,o:Options){
  const xyz:number[]=[],colors:number[]=[],ix:number[]=[]
  const random=randomSource(2107)
  function ribbon(side:number,start:number,end:number,a:number,b:number,y:number,col:number){
    const c=new T.Color(col)
    const n=Math.ceil(end-start)
    for(let i=0;i<=n;i++){
      const x=start+(end-start)*i/n
      const k=xyz.length/3
      for(const d of [a,b]){
        xyz.push(x,y,shore(o,x,side,d))
        colors.push(c.r,c.g,c.b)
      }
      if(i){
        if(side>0)ix.push(k-2,k-1,k,k,k-1,k+1)
        else ix.push(k-2,k,k-1,k,k+1,k-1)
      }
    }
  }
  for(const side of [-1,1]){
    ribbon(side,-270,270,4.18,4.89,crest+.045,0xd6ccb1)
    ribbon(side,-270,270,5.08,8.75,crest+.04,0x777970)
    ribbon(side,-270,270,5.2,5.28,crest+.055,0xf1e6c7)
    ribbon(side,-270,270,8.52,8.6,crest+.055,0xf1e6c7)
    ribbon(side,-242,242,38.4,41.6,plain+.05,0xb7ab89)
    const paddies=[0xe1ba56,0x92b544,0xacc44f,0xd5cc69,0x85aca0,0x709e44]
    for(let j=0;j<5;j++){
      const d=[15.6,26,43,53,64][j]!
      const depth=[9.76,10.5,9.6,10.6,9.6][j]!
      for(let x=-234;x<228;){
        const w=6+random()*12
        const town=Math.abs(x+w*.5-64*Math.round((x+w*.5)/64))<17+w*.5
        if(j>=2||!town){
          const color=paddies[Math.floor(random()*paddies.length)]!
          ribbon(side,x,x+w,d,d+depth,plain+.06,color)
          if(color!==0x85aca0&&Math.abs(x)<140)for(let k=1;k<9;k++){
            const t=d+depth*k/9
            ribbon(side,x+.1,x+w-.1,t,t+.16,plain+.078,0x809944)
          }
        }
        x+=w+.46
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(ix);g.computeVertexNormals()
  const mesh=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true}))
  mesh.receiveShadow=true
  mesh.name='塘顶道路、灌渠与水田'
  parent.add(mesh)
}

export function settlement(parent:T.Group,o:Options){
  lowlands(parent,o)
  const random=randomSource(3378)
  const solid=batch(parent,new T.BoxGeometry(),'海塘石栏与粉墙黛瓦')
  const box=solid.put
  const wood=batch(parent,new T.CylinderGeometry(.6,1,1,5,1,true),'行道树与林木')
  const green=broadleafMaterial(undefined,'')
  const crowns=[0,1,2].map(i=>batch(parent,branchGeometry(i),'江南常绿林',false,green))
  function tree(x:number,z:number,y:number,h:number){
    wood.put(x,y+h*.25-.12,z,.038*h,h*.56,.038*h,0x775333)
    const r=h*(.32+.12*random())
    crowns[Math.floor(3*random())]!.put(x,y+h*.29,z,r,h*.84,r,random()<.5?0x9fc75c:0x73973d,random()*PI)
  }
  function house(x:number,z:number,theta:number,side:number){
    const w=3.2+1.7*random(),d=2.6+1.2*random(),h=random()<.46?2:3.74
    const roof=random()<.77?0x394653:0x6b6257
    function part(u:number,y:number,v:number,a:number,b:number,c:number,color:number,roll=0){
      box(x+cos(theta)*u+sin(theta)*v,plain+y,z+cos(theta)*v-sin(theta)*u,a,b,c,color,theta,roll)
    }
    part(0,h*.5,0,w,h,d,random()<.4?0xe4dfc5:0xf9f2de)
    part(0,.16,0,w+.13,.32,d+.13,0x8b8b7b)
    for(const sign of [-1,1]){
      part(sign*w*.28,h+.39,0,w*.63,.22,d+.57,roof,-.31*sign)
      part(sign*w*.54,h+.115,0,.11,.11,d+.75,0x343941)
      for(let floor=0;floor<h-1;floor+=1.74){
        part(.501*w*sign,floor+1.11,0,.06,.76,d*.68,0x455263)
        for(const k of [-1,1])part(k*w*.31,floor+1.12,d*.501*sign,.67,.78,.06,0x3c5363)
      }
    }
    part(0,h+.83,0,.21,.22,d+.83,roof)
    part(0,.67,-side*(d*.5+.02),.69,1.39,.09,0x724f38)
  }
  for(const side of [-1,1]){
    // 护栏与巡堤路随海塘转弯，栏杆间横梁用端点间的真实距离。
    for(let i=0;i<grid.length-1;i++){
      const x=grid[i]!,x1=grid[i+1]!
      if(abs(x)>186)continue
      const z=shore(o,x,side,4.51),z1=shore(o,x1,side,4.51)
      const a=-Math.atan2(z1-z,x1-x),len=Math.hypot(x1-x,z1-z)
      box((x+x1)/2,crest+.37,(z+z1)/2,len+.04,.12,.14,0xdfdbc6,a)
      if(i%2===0)box(x,crest+.25,z,.22,.57,.22,0xf1e7cf)
      if(i%4===0)box(x,crest+.065,shore(o,x,side,6.89),1.72,.02,.08,0xe9ddae,a)
      if(i%4===0&&random()<.78)tree(x,shore(o,x,side,14.4),plain,2.3+random()*2.1)
    }
    for(let i=-3;i<=3;i++)for(let row=0;row<3;row++){
      for(let j=-2;j<=2;j++){
        const x=i*64+6.8*j+1.4*random(),d=20+row*6.9
        const z=shore(o,x,side,d)
        const a=-Math.atan2(shore(o,x+1,side,d)-z,1)
        if(random()<.62)house(x,z,a,side)
        else tree(x,z,plain,3.5+2*random())
      }
    }
    for(let i=0;i<1290;i++){
      const x=random()*480-240,d=76+random()**1.42*139,z=shore(o,x,side,d)
      const y=ground(o,x,z),h=3.6+random()*5.4
      if(abs(ground(o,x+1,z)-y)<1.4&&abs(ground(o,x,z+1)-y)<1.4)tree(x,z,y-.53,h)
    }
    // 对岸海塘后方的塔，屋檐逐层收分，给沿堤观察提供固定参照。
    if(side>0){
      const x=east(.746),z=shore(o,x,side,11.1)
      box(x,7.48,z,3,1.4,3,0xc1b194)
      for(let i=0;i<5;i++){
        const y=9.03+1.56*i,w=2.27-i*.26
        box(x,y,z,w,1.68,w,0xd2b170)
        for(let j=0;j<4;j++){
          const a=j*PI/2
          box(x+sin(a)*w*.5,y,z+cos(a)*w*.5,w*.37,.78,.08,0x743527,a)
        }
        for(let j=0;j<3;j++)box(x,y+.74+.11*j,z,w+1-j*.36,.12,w+1-j*.36,0x344b53)
      }
      box(x,16.77,z,.13,1.9,.13,0xb28050)
    }
  }
  // 三支标杆只比较相对水面，色段不对应实地水尺刻度。
  const floats=gauges.map((p,i)=>{
    const x=east(p),z=axisAtGauge(o,x)
    box(x,-3.4,z,.38,6.8,.38,0x554839)
    for(let j=0;j<14;j++)box(x,.25+.5*j,z,.4,.5,.4,j%2?0xffffdf:0xc04426)
    box(x,7.2,z,.72,.38,.72,0x283e49)
    const ring=new T.Mesh(new T.TorusGeometry(.71,.18,7,20).rotateX(PI/2),new T.MeshBasicMaterial({color:0xffbf38}))
    ring.position.set(x,0,z);ring.name='观测点 '+(i+1)+' 水位浮标'
    parent.add(ring)
    return ring
  })
  solid.finish();wood.finish();crowns.forEach(c=>c.finish())
  return floats
}
export const axisAtGauge=(o:Options,x:number)=>shore(o,x,-1,-8)
