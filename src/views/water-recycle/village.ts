import * as T from 'three'
import {hash} from '@/components/common/landform-lab/math'
import {townY} from './terrain'
import {blockwork,type Roof} from './town'

// 河边留下出水口，村落集中在西北侧。村庄和城镇都在同一块平坦的低阶地上。
function farms(group:T.Group){
  const points:number[]=[],rgb:number[]=[],indices:number[]=[]
  const tint=new T.Color()
  const lane=(x:number)=>14.25+.29*Math.sin(x*.37)+.19*Math.cos(x*.69)
  function patch(x0:number,x1:number,back0:number,back1:number,front0:number,front1:number,
    y0:number,y1:number,color:number,light=1){
    const k=points.length/3
    points.push(x0,townY+y0,back0,x0,townY+y1,front0,x1,townY+y1,front1,x1,townY+y0,back1)
    tint.setHex(color).multiplyScalar(light)
    for(let i=0;i<4;i++)rgb.push(tint.r,tint.g,tint.b)
    indices.push(k,k+1,k+2,k,k+2,k+3)
  }
  // 田地用成片的低垄，垄顶低于径流的示意线。田埂、土路之间留出草缘。
  function parcel(x0:number,x1:number,rear:boolean,color:number,rows:number){
    const z0=(x:number)=>rear?8.45+.24*Math.sin(x*.72):lane(x)+.47
    const z1=(x:number)=>rear?lane(x)-.47:19.59+.19*Math.sin(x*.43)
    const spans=Math.ceil(x1-x0)
    for(let j=0;j<spans;j++){
      const a=x0+(x1-x0)*j/spans,b=x0+(x1-x0)*(j+1)/spans
      const v=(x:number,i:number)=>z0(x)+(z1(x)-z0(x))*i/rows
      for(let i=0;i<rows;i++){
        const light=.88+.18*hash(i*213+j+rows)
        const y=.052+.028*hash(37*i+rows)
        patch(a,b,v(a,i),v(b,i),v(a,i+.53),v(b,i+.53),.016,y,color,light)
        patch(a,b,v(a,i+.53),v(b,i+.53),v(a,i+1),v(b,i+1),y,.016,color,.83*light)
      }
    }
  }
  parcel(-13.28,-10.5,true,0xd7bf49,14)
  parcel(-10.3,-5.49,true,0x94b945,8)
  parcel(-5.23,-1.87,true,0x579345,12)
  parcel(-1.63,1.84,true,0xb4bc41,10)
  parcel(-19.64,-15.59,false,0x97b741,10)
  parcel(-15.33,-12.12,false,0x629546,9)
  parcel(-11.91,-7.41,false,0xe2b850,11)
  parcel(-7.15,-.87,false,0xb5c447,14)
  parcel(-.58,1.72,false,0x61913c,9)
  for(let x=-20;x<2;x++){
    const a=lane(x),b=lane(x+1)
    patch(x,x+1,a-.26,b-.26,a+.26,b+.26,.016,.016,0xd8b278)
  }
  patch(-19.87,-13.56,8.86,8.52,13.67,13.56,.012,.012,0xb1ae66)
  patch(-19.87,-13.56,11.03,11.16,11.58,11.68,.024,.024,0xe1c48f)
  patch(-19.46,-18.96,11.53,11.53,lane(-19.46),lane(-18.96),.026,.026,0xe1c48f)
  patch(-14.07,-13.66,11.63,11.63,lane(-14.07),lane(-13.66),.025,.025,0xe1c48f)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const fields=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true}))
  fields.name='农田与田间小路'
  fields.receiveShadow=true
  group.add(fields)
}

export function buildVillage(root:T.Group,roofs:Roof[]){
  const village=new T.Group()
  village.name='滨河乡村'
  village.visible=false
  root.add(village)
  farms(village)
  const {box,pitchedRoof,finish}=blockwork(village,roofs)
  function cottage(x:number,z:number,w:number,d:number,h:number,tile:number,wall=0xf3e5bd){
    box(x,.067,z,w+.14,.11,d+.16,0x918571)
    box(x,h/2+.059,z,w,h-.118,d,wall)
    pitchedRoof(x,z,w,d,h,wall,tile,.56)
    // 木门、两侧窗、山墙窗和檐下横梁。
    for(const sign of [-1,1]){
      const front=z+sign*(d/2+.008)
      box(x,h-.12,front,w+.035,.052,.055,0x765133)
      box(x+sign*w*.5,h*.50,z,.038,.245,d*.31,0x3a4d54)
      box(x+sign*w*.5,h+.093,z,.03,.088,.15,0x6b584c)
      box(x,h*.45+.026,front,.238,h*.77,.032,0x744729)
      for(const side of [-1,1]){
        const dx=x+w*side*.297
        box(dx,h*.49,front,.17*w,.244,.039,0x34485a)
        box(dx,h*.49-.13,front,.17*w+.05,.039,.105,0xb99563)
        box(dx,h*.49,front,.031,.266,.044,0x9f7d5b)
      }
    }
  }
  cottage(-18.49,9.94,1.65,1.25,.84,0x4e6271)
  cottage(-16.08,9.96,1.99,1.4,1.02,0xa75339)
  cottage(-14.19,10.17,1.11,1.16,.73,0x50596a,0xddbf97)
  cottage(-17.43,12.52,1.92,1.35,.91,0xb85b39)
  cottage(-15.09,12.66,1.41,1.21,.78,0x425c6c)
  for(const x of [-18.3,-15.85]){
    for(let i=0;i<5;i++)box(x+i*.38,.178,13.63,.067,.325,.06,0x83623c)
    for(const h of [.14,.27])box(x+.76,h,13.61,1.59,.047,.041,0xae8650)
  }
  finish('农宅与院落')
  return village
}
