import * as T from 'three'
import {branchGeometry,broadleafMaterial} from '@/components/common/landform-lab/broadleaf'
import {hash,smooth} from '@/components/common/landform-lab/math'
import {groundY,riverZ,riverWidth,shoreX,field,townBounds} from './terrain'
import {buildTown,type Roof} from './town'
import {buildVillage} from './village'

const {abs,min,max,cos,sin,PI}=Math
type Place={x:number;y:number;z:number;r:number;h:number;a:number;tint:number}
const oak=[0x87af3b,0xc0c547,0x60a132,0x57982e,0x83a935]
const fir=[0x307952,0x2f7059,0x497f43,0x488650,0x6c9839]

function stand(root:T.Group,trees:Place[],leaf:T.Material,name:string){
  const wood=new T.InstancedMesh(new T.CylinderGeometry(.039,.085,1,5),new T.MeshLambertMaterial({color:0x785331}),trees.length)
  wood.name=name+' · 树干'
  const sizes=new T.Vector3(),at=new T.Vector3(),rotate=new T.Quaternion(),up=new T.Vector3(0,1,0),mat=new T.Matrix4()
  const crowns=[0,1,2].map(i=>{
    const mesh=new T.InstancedMesh(branchGeometry(i),leaf,Math.ceil(trees.length/3))
    mesh.name=name+' · 林冠'
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
    return mesh
  })
  const color=new T.Color()
  trees.forEach(({x,y,z,r,h,a,tint},i)=>{
    rotate.setFromAxisAngle(up,a)
    wood.setMatrixAt(i,mat.compose(at.set(x,y+.22*h-.12,z),rotate,sizes.set(r*1.53,h*.48+.32,r*1.53)))
    const crown=crowns[i%3]!,j=Math.floor(i/3)
    crown.setMatrixAt(j,mat.compose(at.set(x,y+.18*h,z),rotate,sizes.set(r,h*.86,r*.94)))
    crown.setColorAt(j,color.setHex(tint))
  })
  for(let i=0;i<3;i++)crowns[i]!.count=Math.floor((trees.length+2-i)/3)
  root.add(wood)
}

function boulders(root:T.Group){
  let key=8037
  const rand=()=>hash(++key)
  const rocks:Place[]=[]
  function rock(x:number,z:number,r:number,h:number){
    const y=groundY(x,z)
    rocks.push({x,y,z,r,h,a:rand()*PI*2,tint:rand()>.33?0x867f71:0xa29881})
  }
  // 碎石只在水线以外生成，保留连续的主河道。
  for(let j=0;j<92;j++){
    const x=-59+rand()*74,s=rand()<.5?-1:1
    const z=riverZ(x)+s*(riverWidth(x)+.15+rand()*.79)
    if(abs(x+9)<1.6&&s>0)continue
    for(let i=0;i<6;i++){
      const px=x+rand()*1.75,pz=z+rand()-.5,r=.062+rand()**2*.29
      if(abs(pz-riverZ(px))<riverWidth(px)+r)continue
      rock(px,pz,r,r*(.56+rand()))
    }
  }
  for(let i=0;i<83;i++){
    const z=-66+rand()*122
    if(abs(z)<7||rand()<.42&&abs(z)<25)continue
    const x=shoreX(z)+rand()*3.7-3.2
    for(let j=0;j<5;j++){
      const r=(.18+.67*rand())*(abs(z)>24?1.6:.7)
      rock(x+2*rand(),z+rand()*2,r,r*(.71+rand()*.64))
    }
  }
  for(let i=0;i<232;i++){
    const x=-72+rand()*74,z=-56+rand()*58,y=groundY(x,z)
    if(y<12||y>23||abs(z-riverZ(x))<riverWidth(x)+1.6)continue
    const r=.33+rand()**2*1.22
    rock(x,z,r,r*(1+rand()*.74))
  }
  const g=new T.DodecahedronGeometry(1)
  const pos=g.getAttribute('position')
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i)
    pos.setY(i,min(.59,pos.getY(i))+.16*x-.17*z)
  }
  g.computeVertexNormals()
  const m=new T.InstancedMesh(g,new T.MeshLambertMaterial(),rocks.length)
  const q=new T.Quaternion(),up=new T.Vector3(0,1,0),at=new T.Vector3(),size=new T.Vector3(),mat=new T.Matrix4(),tint=new T.Color()
  for(const [i,b] of rocks.entries()){
    m.setMatrixAt(i,mat.compose(at.set(b.x,b.y,b.z),q.setFromAxisAngle(up,b.a),size.set(b.r,b.h,b.r*.81)))
    m.setColorAt(i,tint.setHex(b.tint).multiplyScalar(.74+.57*rand()))
  }
  m.name='河床碎石、海滨礁石和岩坡'
  m.castShadow=m.receiveShadow=true
  root.add(m)
}

export function life(root:T.Group){
  const roofs:{rural:Roof[];street:Roof[]}={rural:[],street:[]}
  root.userData.roofs=roofs
  const town=buildTown(root,roofs.street)
  const village=buildVillage(root,roofs.rural)
  const fieldGroup=new T.Group()
  fieldGroup.name='自然草地与疏林'
  root.add(fieldGroup)
  let key=716
  const rand=()=>hash(++key)
  const forest:Place[]=[],meadow:Place[]=[],street:Place[]=[]
  const {left,right,back,front}=townBounds
  // 用林缘的缓冲带留出主河、沙滩和雨水入河路径，在谷坡上保留大片草地空隙。
  for(let i=0;i<14300;i++){
    const x=-115+rand()*149,z=-82+rand()*137
    const h=groundY(x,z)
    if(h>19.5||h<.67||x>shoreX(z)-4.2)continue
    const r=.48+rand()**.84
    const dist=abs(z-riverZ(x))-riverWidth(x)
    if(x> -65&&dist<r+1.34+(z>riverZ(x)?1.27:0))continue
    if(x>left-1.36&&x<right+1.36&&z>back-1.66&&z<front+1.36)continue
    const slope=abs(groundY(x+r*.5,z)-groundY(x-r*.5,z))+abs(groundY(x,z+r*.5)-groundY(x,z-r*.5))
    if(slope>1.56*r)continue
    const woods=.65*field(x*.107,z*.098)+.35*field(x*.067,z*.051)
    const density=(.035+.62*smooth(.45,.78,woods))*(1-smooth(14.7,19.5,h))
    if(rand()>density*(z>17?.57:1))continue
    const high=h>7+6*rand(),palette=high?fir:oak
    forest.push({x,y:h,z,r:r*(high?.86:1),h:r*(high?2.74:1.9),a:rand()*PI*2,tint:palette[Math.floor(rand()*palette.length)]!})
  }
  for(let i=0;i<27;i++){
    const x=left+1+rand()*20,z=back+1+rand()*10
    if(abs(x+9)<1.5||meadow.some(t=>Math.hypot(x-t.x,z-t.z)<1.65))continue
    const r=.51+rand()*.51
    meadow.push({x,y:groundY(x,z),z,r,h:r*2.3,a:rand()*PI*2,tint:oak[i%oak.length]!})
  }
  for(const x of [-18.49,-14.58,-10.56,-7.44,-3.42,.61])for(const z of [12.77,15.17]){
    street.push({x,y:groundY(x,z),z,r:.268,h:.83,a:rand()*PI*2,tint:oak[Math.floor(rand()*5)]!})
  }
  // 防护林沿村口和田埂间断分布，给田间浅流留出通往河道的空间。
  const rural:Place[]=[]
  for(const [x,z,r] of [
    [-20.29,9.85,.68],[-18.84,8.54,.49],[-17.35,8.3,.61],[-14.13,8.36,.54],
    [-19.56,12.74,.58],[-19.01,13.5,.35],[-13.42,12.16,.47],[-13.39,8.93,.36],
    [-10.41,8.44,.45],[-5.36,9.34,.49],[-1.74,9.06,.67],[.92,8.42,.54],
    [-19.71,16.1,.65],[-19.64,17.6,.71],[-18.61,19.61,.58],[-17.7,19.65,.47],
    [-15.45,15.27,.49],[-15.45,16.51,.36],[-12.02,17.34,.52],[-7.26,18.83,.48],
    [-.73,19.22,.57],[1.8,19.1,.59],[1.7,18.06,.41],[1.86,15.11,.51],
  ] as const){
    rural.push({x,y:groundY(x,z),z,r,h:r*2.35,a:rand()*PI*2,tint:oak[Math.floor(rand()*5)]!})
  }
  const leaf=broadleafMaterial(undefined,'')
  root.userData.canopies={meadow,street,rural,forest}
  stand(root,forest,leaf,'山林')
  stand(fieldGroup,meadow,leaf,'林地')
  stand(village,rural,leaf,'乡村林木')
  stand(town,street,leaf,'行道树')
  boulders(root)
  return (urban:boolean,before:boolean)=>{
    town.visible=urban
    village.visible=before&&!urban
    fieldGroup.visible=!urban&&!before
  }
}
