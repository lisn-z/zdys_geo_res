import * as T from 'three'
import {Batch,Faces,cityGrade,center,high,grade,bank,stations,inWindow,yellow,yang} from './east-land'
import {treeGround} from './groves'
import {eastLayout} from './reach-layout'
import type {XYZ} from '@/components/common/landform-lab/water-types'
const {abs,sin,cos,PI}=Math
const ivory=0xe7e3ce,stone=0xbcbeb2,grey=0x6d7a80,steel=0x395664,glass=0x386a80,blue=0x1976ad,sand=0xe5a53f
export function facilities(root:T.Group,front:T.Group,outer:T.Group,section:T.Group){
  const b=new Batch(),cut=new Batch(),inside=new Batch(),shell=new Batch()
  const rotor=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial({color:0xffb73d}),4*3*3)
  rotor.frustumCulled=false;rotor.name='机组转轮叶片'
  const motors:XYZ[]=[]
  root.add(rotor)
  function house(batch:Batch,x:number,y:number,z:number,w:number,d:number,h:number,roof:number){
    batch.box(x,y+.09,z,w+.47,.23,d+.48,stone)
    batch.box(x,y+h/2,z,w,h,d,ivory)
    batch.box(x,y+h+.02,z,w+.29,.22,d+.29,roof)
    for(let j=.78;j<h-.12;j+=1.05){
      for(const side of [-1,1]){
        batch.box(x+side*w*.5,y+j,z,.045,.43,d*.83,glass)
        batch.box(x,y+j,z+side*d*.5,w*.84,.43,.04,glass)
      }
    }
    for(let i=1;i<w-.25;i+=1.39)batch.box(x-w/2+i,y+h/2,z,.115,h,d+.068,ivory)
    batch.box(x-w*.28,y+.52,z+d*.5,.67,1.06,.082,grey)
    if(h>3)batch.box(x+.36,y+h+.31,z-.24,1.01,.42,.92,stone)
  }
  function rail(x:number,y:number,z:number,length:number,alongZ:boolean,owner=b){
    for(const dy of [.24,.55])owner.box(x,y+dy,z,alongZ?.066:length,.055,alongZ?length:.066,0xe8edf0)
    const n=Math.ceil(length/1.3)
    for(let j=0;j<=n;j++){
      const k=length*(j/n-.5)
      owner.box(x+(alongZ?0:k),y+.28,z+(alongZ?k:0),.071,.57,.071,0xd1d8d8)
    }
  }
  stations.forEach((z,stage)=>{
    const x=center(z),base=high(z+3),top=base+3.6
    const deck=top+1.16
    b.box(x,base-1.12,z,8.3,.34,6.14,stone)
    for(const side of [-1,1]){
      const owner=side>0?shell:b
      owner.box(x+side*3.5,(deck+base-1.25)/2,z,1.65,deck-base+1.25,6.04,stone)
      owner.box(x+side*4.58,deck-.13,z,.77,.29,6.54,ivory)
      rail(x+side*4.83,deck,z,6.42,true,owner)
      for(let j=0;j<8;j++){
        const h=deck-base-.21-j*.47
        b.box(x+side*4.55,base+h/2,z+3.42+j*.36,.91,h,.37,stone)
      }
      b.box(x+side*1.04,base+.35,z+3.18,.22,3.15,.53,stone)
      b.box(x+side*1.04,top-.38,z-3.04,.22,2.72,.46,stone)
    }
    for(let i=-1;i<=1;i++){
      const cx=x+i*2.04
      const world=inside
      world.cyl(cx,base+.27,z+1.3,.73,1.18,steel)
      world.cyl(cx,base+1,z+1.3,.72,.26,sand)
      world.cyl(cx,base+1.51,z+1.3,.49,.74,blue)
      world.cyl(cx,(deck+base+1.25)/2,z+1.3,.121,deck-base-1.25,0x799aab)
      world.cyl(cx,deck+.24,z+1.3,.69,.52,grey)
      world.cyl(cx,deck+.9,z+1.3,.56,1.01,blue)
      world.cyl(cx,deck+1.44,z+1.3,.63,.14,0x98bec8)
      for(let j=0;j<8;j++){
        const r=j*PI/4
        world.cyl(cx+.55*cos(r),deck+.95,z+1.3+.55*sin(r),.045,.84,0x93bdd1)
      }
      motors.push([cx,deck+1.59,z+1.3])
      world.cyl(cx,deck-.04,z+1.3,.77,.2,steel)
      world.cyl(cx,base-.61,z+1.3,.81,.56,grey)
      for(const side of [-1,1]){
        world.box(cx+.69*side,deck-.08,z+.37,.18,.17,2.86,steel)
        world.cyl(cx+.55*side,deck+.12,z+1.3,.086,.22,sand)
      }
      for(const [h,d] of [[base-.24,2.76],[top-.45,-2.72]] as const)
        world.bar([cx,h,z+d-.085],[cx,h,z+d+.085],.64,0x82a3ac)
      for(let j=-2;j<=2;j++)shell.box(cx+.28*j,base+.17,z+3.11,.055,1.92,.075,steel)
      shell.box(cx,base+2.28,z+2.9,1.73,2.38,.27,0x718d95)
      for(let j=0;j<4;j++)shell.box(cx,base+1.45+j*.53,z+3.06,1.75,.081,.11,steel)
    }
    for(const side of [-1,1]){
      shell.box(x,deck+1.71,z+side*2.63,7.8,3.4,.25,ivory)
      shell.box(x,deck+1.92,z+side*2.78,7.49,1.41,.05,glass)
      shell.box(x,deck+.68,z+side*2.77,7.59,.19,.081,blue)
      for(let i=-5;i<=5;i++)shell.box(x+i*.68,deck+1.95,z+side*2.83,.065,1.43,.068,ivory)
      shell.box(x+side*3.91,deck+1.72,z,.29,3.43,5.42,ivory)
      shell.box(x+side*4.08,deck+1.86,z,.11,1.19,4.61,glass)
      for(let i=-2;i<=2;i++)shell.box(x+side*4.15,deck+1.8,z+i,.07,1.39,.08,ivory)
      for(const w of [-3.26,-1.06,1.06,3.26])shell.box(x+w,deck+.88,z+side*2.5,.23,1.82,.23,stone)
    }
    shell.box(x,deck-.16,z,8.04,.37,6.12,ivory)
    shell.box(x,deck+3.56,z,8.63,.36,5.95,blue)
    for(let j=-4;j<=4;j++)shell.box(x+.84*j,deck+3.8,z,.68,.16,4.62,0x4787ac)
    shell.box(x,deck+3.12,z+2.81,5.9,.62,.15,0xb74333)
    for(let j=-4;j<=4;j++)shell.box(x+.56*j,deck+3.14,z+2.9,.33,.09,.05,ivory)
    // 剖视保留一侧厂房框架和电机检修平台。
    inside.box(x-3.43,deck+1.65,z,.4,3.28,5.56,ivory)
    inside.box(x-.32,deck+2.72,z-2.35,7.86,.28,.31,sand)
    inside.box(x+3.34,deck-.21,z-2.35,.34,5.86,.36,stone)
    inside.box(x-1.3,deck+2.55,z-2.35,.61,.49,.54,0xb07424)
    inside.cyl(x-1.3,deck+1.92,z-2.35,.047,1.16,steel)
    inside.box(x-1.3,deck+1.32,z-2.35,.31,.21,.16,steel)
    // 剖开泵房时保留承重梁、泵座及高低池间的止水墙。
    inside.box(x,deck-.17,z+1.29,6.82,.28,1.52,stone)
    for(const dx of [-3.11,-1.02,1.02,3.11]){
      inside.box(x+dx,(deck+base-1.16)/2,z+1.85,.26,deck-base+.86,.36,stone)
      inside.box(x+dx,(deck+base-1.16)/2,z-1.3,.29,deck-base+.86,.43,stone)
    }
    inside.box(x,base-.1,z+2.44,5.78,.19,1.23,0x258aad)
    inside.box(x,base-.41,z+1.81,5.86,1.04,.13,0x236c85)
    inside.box(x,(deck+base-1.17)/2,z-2.83,6.73,deck-base+.76,.24,stone)
    for(const dx of [-2.04,0,2.04]){
      inside.box(x+dx,top-.35,z-2.66,1.41,1.65,.13,steel)
      inside.box(x+dx,base+.68,z-2.65,1.03,.1,.12,0xd8dde0)
    }
    inside.box(x,deck-.07,z-1.3,6.68,.22,1.38,stone)
    rail(x,deck,z-1.86,6.7,false,inside)
    b.box(x-8.2,base+.4,z+1.8,6.72,1.31,6.09,stone)
    house(b,x-8.3,base+1.03,z+2.5,4.47,2.51,2.46,stage?0x4c849b:0xb3442b)
    for(const dx of [-12,-7]){
      const l=x+dx
      b.cyl(l,base+4.13,z+5,.134,7.2,stone)
      b.box(l,base+7.1,z+5,1.38,.14,.16,steel)
      b.box(l,base+6.47,z+5,1.21,.14,.16,steel)
    }
  })
  for(const z of [-37,-64]){
    const h=high(z),side=z===-37?1:-1
    for(const j of [-1,1]){
      b.box(j*3.27,h,z,1.02,2.66,1.43,stone)
      b.box(j*2.45,h+2,z,.36,2.1,.44,ivory)
      b.box(j*1.27,h+1.64,z,1.74,.59,.78,blue)
      b.cyl(j*1.27,h+1.95,z,.23,.23,sand)
    }
    b.box(0,h+.24,z,.47,2.18,1.32,stone)
    b.box(0,h+1.25,z,7.9,.35,1.72,ivory)
    b.box(0,h+3.08,z,5.86,.33,1.14,0xc56a38)
    rail(0,h+1.4,z+.83*side,7.73,false)
  }
  // 江面货轮及湖中芦洲。
  for(const [x,z,h,r] of [[-17,yang(-17),.8,1],[16,yang(16),.8,1.38],[-9,-8,11.6,.72]] as const){
    b.box(x,h+.16,z,5.6*r,.64*r,1.21*r,steel)
    b.box(x,h+.52*r,z,5.31*r,.18*r,1.14*r,ivory)
    b.box(x-r*2,h+.93*r,z,r,.81*r,r,ivory)
    b.box(x-r*2,h+1.12*r,z,1.03*r,.25*r,1.02*r,glass)
    for(let i=0;i<3;i++)b.box(x+(i-.41)*r,h+.8*r,z,.88*r,.47*r,.96*r,[0xb84f39,0xd39433,0x336696][i]!)
  }
  // 沿岸村落、田间防护林与北方用水区。
  let seed=84865
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const bridges=[56,27,-70]
  const villages=[[20,55.25],[-27,26],[32,-9],[-24,-34],[-19,55.25],[28,26]] as const
  const woods=new Batch(),ground=treeGround(grade,1,false)
  const tree=(x:number,z:number,k:number)=>{
    if(bridges.some(p=>abs(p-z)<1.65&&abs(x-center(p))<21)||z< -71&&x< -13&&x> -38)return
    if(villages.some(([a,b])=>x>a-2&&x<a+11.4&&z>b-2&&z<b+7.5))return
    const m=inWindow(x,z)?cut:woods,y=ground(x,z)
    m.cyl(x,y+k*.47,z,.12*k,1.29*k,0x66554a)
    m.crown(x,y+1.62*k,z,.83*k,[0x447a48,0x558845,0x4f854f,0x769745,0x2f704b][Math.floor(rand()*5)]!)
  }
  // 平原保留短小田埂林带，大部分农田和沿渠视野留空。
  for(let i=0;i<154;i++){
    const cx=rand()*186-93,cz=rand()*186-93,n=3+Math.floor(rand()*5)
    for(let j=0;j<n;j++){
      const x=cx+(rand()-.5)*6,z=cz+(rand()-.5)*7
      if(abs(z-yellow(x))<8||abs(z-yang(x))<10||x>bank(z,-1)-6&&x<bank(z,1)+6)continue
      if(abs(x)<47&&z< -67||stations.some(v=>abs(v-z)<8&&abs(x-center(v))<14))continue
      if(abs(x)<50&&abs(x-Math.round(x/7)*7)>.86&&abs(z-Math.round(z/6)*6)>1.03)continue
      tree(x,z,.65+rand()*.54)
    }
  }
  for(let z=-95;z<=69;z+=2.73){
    if(z>=-66&&z<=-35||stations.some(q=>abs(z-q)<6))continue
    for(const side of [-1,1])if(!(side===1&&z< -76)&&rand()>.48)tree(bank(z,side)+side*(2.8+rand()*.53),z,.69+rand()*.4)
  }
  // 村落用独立的既有随机序列，改动林带不会改变楼高。
  seed=823525368
  for(const [x,z] of villages){
    for(let j=0;j<12;j++){
      const X=x+(j%4)*3.1,Z=z+Math.floor(j/4)*2.72
      house(b,X,grade(X,Z)-.16,Z,2.14,1.78,1.32+rand(),j%3?0x9d513c:0x4c697b)
    }
  }
  // 北岸水厂沉淀池、配水管和城市街区。
  const y=cityGrade+.05
  // 配水池北端收口，避免水面在模型边缘突然截断。
  b.box(center(-97),high(-97)-.21,-97,14.98,2.31,.56,stone)
  b.box(center(-97),high(-97)+.87,-97,16.24,.17,1.06,grey)
  b.box(11,y-.15,-84,19,.37,14,0xb8b6a5)
  for(const i of [6.2,11.7])for(const z of [-82,-87]){
    b.cyl(i,y+.36,z,2.13,.71,ivory)
    b.cyl(i,y+.75,z,1.88,.12,0x238fb5)
    b.cyl(i,y+1,z,.32,.53,steel)
    b.box(i,y+1.22,z,.28,.15,4.22,grey)
  }
  b.bar([-2,high(-84)-.47,-84],[4.17,14.48,-84],.35,steel)
  b.box(-.57,13.31,-84,1.03,.75,1.14,stone)
  for(const z of [-83.64,-84,-84.36])b.box(-1.12,13.46,z,.12,.67,.098,steel)
  b.bar([3.71,14.38,-84],[16,14.38,-84],.31,blue)
  house(b,17,y,-85,4.41,8.1,2.82,blue)
  for(let k=0;k<3;k++){
    b.box(-19-k*7.3,y-.015,k===0?-83.25:-84,1.38,.12,k===0?27.5:26,grey)
    for(let j=-96;j<-72;j+=1.7)b.box(-19-k*7.3,y+.061,j,.069,.021,.74,ivory)
    for(let i=0;i<5;i++)house(b,-15.77-k*7.3,y-.18,-93+i*4.87,3.32,3.5,3+rand()*5,0x809098)
  }
  for(const z of [-80.9,-90.67]){
    b.box(-25.45,y-.002,z,23.56,.13,.86,grey)
    for(let j=0;j<14;j++)b.box(-36.74+1.73*j,y+.079,z,.81,.022,.058,ivory)
  }
  const ramps=new Faces()
  for(const z of bridges){
    const x=center(z),y=high(z)+1.83
    b.box(x,y,z,11,.41,1.36,grey)
    for(const i of [-1,1]){
      b.box(x+i*4.15,y-1.29,z,.68,2.39,1.42,stone)
      // 引道顶面与梁顶齐平，坡脚落到岸上。北岸西侧接入城区第一条街。
      const a=x+i*5.5,end=z===-70&&i<0?-19:x+i*13.5
      const top=y+.205,foot=grade(end,z)+.077,plant=z===-70&&i===1
      const join=plant?end-.68:end
      ramps.quad([a,top,z-.68],[a,top,z+.68],[join,foot,z-.68],[join,foot,z+.68],grey)
      for(const edge of [z-.68,z+.68]){
        ramps.quad([a,top,edge],[a,top-1.52,edge],[join,foot,edge],[join,foot-1.52,edge],stone)
      }
      b.box(a,top-.86,z,.25,1.6,1.36,stone)
      if(plant){
        // 东岸引道顺地势下接厂区，沿用地表网格的采样间距。
        ramps.quad([join,foot,z+.68],[end+.68,foot,z+.68],[join,foot,z-.68],[end+.68,foot,z-.68],grey)
        for(let d=0;d<8;d++){
          const start=d===0?z-.68:z-d,h=grade(end,z-d)+.077,next=grade(end,z-d-1)+.077
          ramps.quad([join,h,start],[end+.68,h,start],[join,next,z-d-1],[end+.68,next,z-d-1],grey)
        }
      }
      b.box(x,y+.23,z+i*.56,11,.17,.14,ivory)
    }
  }
  ramps.build(root,'跨渠桥两岸引道')
  b.finish(root,'东线沿岸设施')
  woods.finish(root,'东线岸林')
  shell.finish(outer,'泵房外墙及屋面')
  inside.finish(section,'泵站检修层与水泵')
  cut.finish(front,'河滩防护林')
  const transform=new T.Matrix4()
  return (angle:number,open:boolean)=>{
    rotor.visible=open
    if(!open)return
    motors.forEach(([x,y,z],i)=>{
      for(let j=0;j<3;j++){
        const r=angle+j*2*PI/3
        transform.makeRotationY(r).scale(new T.Vector3(.48,.095,.16)).setPosition(x+.29*cos(r),y,eastLayout.world(z)-.29*sin(r))
        rotor.setMatrixAt(i*3+j,transform)
      }
    })
    rotor.instanceMatrix.needsUpdate=true
  }
}
