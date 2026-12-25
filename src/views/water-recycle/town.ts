import * as T from 'three'
import {hash} from '@/components/common/landform-lab/math'
import {townY} from './terrain'

// 降雨与建筑共用屋脊、坡度和檐口范围，雨丝落在斜屋面上。
export type Roof={x:number;z:number;w:number;d:number;y:number;pitch:number}

// 临街草带在主路两侧断开。按雨强逐个启用同一批渗水点，既有水路不随雨强平移。
const grassStart=19.58, grassEnd=19.98
const grassSpans=[[-19.95,-9.86],[-8.14,1.95]] as const
export const townSeepX=[-12.64,-5.36,-18.8,.8,-15.1] as const

export function blockwork(group:T.Group,roofs:Roof[]){
  const blocks:T.Matrix4[]=[],tints:T.Color[]=[]
  const rotation=new T.Quaternion(),at=new T.Vector3(),size=new T.Vector3(),east=new T.Vector3(1,0,0)
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,tilt=0){
    blocks.push(new T.Matrix4().compose(at.set(x,y+townY,z),rotation.setFromAxisAngle(east,tilt),size.set(w,h,d)))
    tints.push(new T.Color(color))
  }
  // 山墙封住两端的三角空隙，避免侧面看穿瓦顶。
  const triangles:number[]=[],colors:number[]=[]
  function pitchedRoof(x:number,z:number,w:number,d:number,top:number,wall:number,tile:number,pitch=.46){
    const angle=Math.atan(pitch),span=d+.32,peak=top+pitch*d/2
    for(const side of [-1,1]){
      box(x,peak-pitch*span/4,z+side*span/4,w+.32,.084,span/2/Math.cos(angle),tile,side*angle)
      const end=x+side*w/2
      triangles.push(end,top+townY,z+side*d/2,end,top+townY,z-side*d/2,end,peak+townY,z)
      const tint=new T.Color(wall)
      for(let i=0;i<3;i++)colors.push(tint.r,tint.g,tint.b)
    }
    box(x,peak+.018,z,w+.36,.096,.128,tile)
    roofs.push({x,z,w:w+.32,d:span,y:townY+peak+.05,pitch})
  }
  function finish(name:string){
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),blocks.length)
    blocks.forEach((matrix,i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tints[i]!)})
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
    if(triangles.length){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(triangles,3))
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
      g.computeVertexNormals()
      const walls=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true}))
      walls.name=name+' · 山墙'
      walls.castShadow=walls.receiveShadow=true
      group.add(walls)
    }
  }
  return {box,pitchedRoof,finish}
}

// 同一片低阶地上的两种下垫面。路中线 x=-9 从街区穿出，连接北侧的汇水沟。
export function buildTown(root:T.Group,roofs:Roof[]){
  const town=new T.Group()
  town.name='铺装路面与滨河小镇'
  root.add(town)
  const {box,pitchedRoof,finish}=blockwork(town,roofs)
  const concrete=0xd7c5a2,pavement=0x536778,chalk=0xfff0d0
  // 主、次道路在四个街角闭合。路面略高于基层，路缘在交叉口断开。
  // 铺装止于外侧路缘，前缘绿地与土层相接。中央车道单独保留基层。
  const back=8.045
  box(-9,.011,(back+grassStart)/2,21.9,.022,grassStart-back,concrete)
  box(-9,.011,(grassStart+grassEnd)/2,1.72,.022,grassEnd-grassStart,concrete)
  const grass=blockwork(town,roofs)
  for(const [left,right] of grassSpans){
    grass.box((left+right)/2,.015,(grassStart+grassEnd)/2,right-left,.05,grassEnd-grassStart,0x8ca34c)
  }
  grass.finish('街区下渗绿带')
  for(const z of [9,14,19]){
    const main=z===14
    box(-9,.04,z,main?21.86:15.18,.043,main?1.72:1.16,pavement)
    for(const sign of [-1,1]){
      for(const x of [-12.6,-5.4]){
        box(x,.068,z+sign*(main?.81:.53),5.48,.009,.04,chalk)
      }
    }
  }
  for(const x of [-16,-9,-2]){
    const main=x===-9
    box(x,.047,14,main?1.72:1.16,.045,main?11.96:11.11,pavement)
    for(const i of [-1,1]){
      for(const side of [-1,1])box(x+side*(main?.81:.53),.072,14+i*2.67,.043,.008,3.42,chalk)
      if(main){
        for(let j=0;j<6;j++)box(x,.073,14+i*(1.43+j*.54),.041,.007,.24,0xffdb8d)
        for(let j=0;j<8;j++)box(x-.65+j*.185,.072,14+i*1.09,.085,.004,.24,chalk)
        for(let j=0;j<8;j++)box(x+i*1.09,.0655,14-.65+j*.185,.24,.004,.085,chalk)
      }
    }
  }
  const colors=[0xf1d693,0xf8ebc5,0xecd7b5,0xf7edd7,0xffe4b3]
  const tiles=[0x416788,0xac5137,0x33747d,0xb9663f,0x52657b]
  let key=202
  const rand=()=>hash(++key)
  function building(x:number,z:number,levels:number,w:number,d:number){
    const tall=levels>2,floor=.66,height=levels*floor
    const tint=colors[Math.floor(5*rand())]!,roof=tiles[Math.floor(5*rand())]!
    box(x,.05,z,w+.28,.068,d+.25,0xad9f87)
    box(x,.08+height*.5,z,w,height,d,tint)
    for(let j=0;j<levels;j++){
      const y=.42+floor*j
      for(const sign of [-1,1]){
        const dz=z+sign*(d/2+.015)
        for(let i=-1;i<=1;i++){
          const door=i===0&&j===0&&sign>0
          const px=x+i*w*.307
          box(px,y-(door?.071:0),dz,.185*w,door?.51:.3,.057,door?0x835133:0x305068)
          if(!door)box(px,y-.15,dz,.21*w,.043,.084,chalk)
        }
        box(x+sign*(w/2+.015),y,z,.041,.28,d*.51,0x395c70)
      }
      if(j)box(x,y-.326,z,w+.062,.053,d+.066,0xd3b790)
    }
    if(tall){
      box(x,height+.113,z,w+.18,.133,d+.16,chalk)
      box(x,height+.185,z,w-.12,.023,d-.16,0x748284)
      box(x+w*.2,height+.29,z,.46,.23,.61,0xb5c1bd)
      box(x-w*.15,height+.251,z,.62,.091,.42,0x3c647d)
      if(levels>=6){
        for(const side of [-1,1]){
          box(x+side*(w*.5+.037),height*.5+.1,z,.05,height,d*.34,0x38718b)
          for(const j of [-1,1])box(x+side*(w*.5+.038),height*.5+.1,z+j*d*.174,.075,height,.054,chalk)
        }
      }
      roofs.push({x,z,w:w+.18,d:d+.16,y:townY+height+.197,pitch:0})
    }else{
      pitchedRoof(x,z,w,d,height+.08,tint,roof)
      if(rand()>.6)box(x+.3,height+.32,z-.32,.17,.66,.155,0xa26d4c)
    }
  }
  // 高层集中在临河一排，两侧次高，近侧保留低层，暴露道路和出水口。
  for(const x of [-12.64,-5.36])for(const z of [11.37,16.63]){
    box(x,.036,z,5.09,.024,3.18,0x8ca34c)
    for(const side of [-1,1]){
      const px=x+1.24*side
      const floors=z>14?1+Math.floor(rand()*2):x< -9?(side<0?9:6):(side<0?7:10)
      building(px,z+.25*(rand()-.5),floors,1.74+.23*rand(),1.68+.24*rand())
    }
  }
  for(const x of [-18.24,.24])for(const z of [10.89,17.14]){
    box(x,.036,z,2.79,.024,4.08,0x9cae57)
    building(x,z,z<14?4:2,1.92,2.14)
  }
  finish('街道、庭院与住宅')
  town.visible=false
  return town
}
