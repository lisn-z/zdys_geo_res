import * as T from 'three'
import {coast} from './voyageCoast'
import {fbm, hash, smooth} from '@/components/common/landform-lab/math'
import {Yard} from './voyageArt'
import {container} from './voyageShip'

const gold=0xf8a41f, red=0xc74130, dark=0x28425b, pale=0xf7edce
function gantry(a:Yard,z:number){
  for(const x of [53,56])for(const d of [-1,1]){
    a.box(x,1.15,z+1.5*d,1,.34,.49,dark)
    a.rod([x,1.3,z+1.5*d],[x,7.7,z+1.12*d],.245,gold,4)
  }
  a.box(54.5,5.22,z,3.4,.45,2.84,gold)
  for(const d of [-1,1]){
    const k=z+d*.96
    a.box(53.6,7.5,k,11,.36,.33,gold)
    a.rod([53,7.5,k],[53,10.5,k],.18,gold,4)
    a.rod([53,10.5,k],[48.2,7.5,k],.052,dark)
    a.rod([53,10.5,k],[58.6,7.5,k],.067,dark)
    a.rod([53,10.5,k],[56,7.5,k],.14,gold,4)
    a.rod([50,7.5,k],[50,5.15,k],.036,dark)
  }
  a.box(53,10.6,z,.47,.31,2.39,gold)
  a.box(50,5.15,z,.92,.28,2.27,red)
  a.box(52.3,6.8,z+1,1.3,1,1.1,pale)
  a.box(52.25,6.96,z+1,1.32,.46,1.13,dark)
}
function beacon(a:Yard,x:number,z:number){
  a.rod([x,-.6,z],[x,1,z],2.2,0x7a8481,10,1.8)
  for(let j=0;j<4;j++)a.rod([x,1+j*1.35,z],[x,2.35+j*1.35,z],1.1-j*.12,j%2?red:pale,12,.98-j*.12)
  a.rod([x,6.4,z],[x,6.64,z],1.17,dark,12)
  a.rod([x,6.64,z],[x,7.75,z],.72,0xffd263,10)
  for(let k=0;k<8;k++){
    const u=x+.73*Math.cos(k*Math.PI/4), v=z+.73*Math.sin(k*Math.PI/4)
    a.rod([u,6.64,v],[u,7.75,v],.048,dark)
  }
  a.rod([x,7.75,z],[x,8.68,z],1.03,red,12,.06)
}

export function port(sign:number){
  const a=new Yard()
  const g=new T.Group()
  const clock=coast(sign,g,a)
  a.box(62,.32,6,20,1.17,35,0x839599)
  a.box(62,.93,6,20,.09,35,0xc6c6af)
  for(let i=0;i<14;i++)a.box(52,.47,-10+2.48*i,.4,1.15,.75,dark)
  for(const z of [-6,15])gantry(a,z)
  for(let i=0;i<3;i++)for(let j=0;j<17;j++)for(let k=0;k<1+hash(i*17+j)*1.8;k++){
    const x=58.5+i*2.75, z=-9.4+j*1.61
    container(a,x,1.46+k*.968,z,1.1,i*7+j+k,i===0)
    if(k===0)a.box(x+.1,.982,z-.07,2.62,.01,1.32,0x797b73)
  }
  for(const z of [-7,4,15]) {
    a.box(68,2.46,z,5.3,3,8.5,pale)
    a.box(68,4,z,5.55,.3,8.72,0x446384)
    for(let i=-1;i<=1;i++)a.box(65.3,1.98,z+i*2.56,.15,2,2.12,0x4b656d)
  }
  a.box(72.55,.8,6,3,.21,36,0x647680)
  for(let i=-5;i<7;i++)a.box(72.55,.92,6+i*2.8,.11,.04,1.4,pale)
  for(let i=0;i<2;i++)for(let j=0;j<9;j++){
    const x=76+4*i,z=-9+3.5*j,h=3+Math.floor(hash(i*53+j*43+sign)*(sign>0?11:5))
    const face=[0xffddd0,0xf9efcd,0xe4ebe8,0xabc9cc][(j+i*3)%4]!
    a.box(x,.75+h*.5,z,2.9,h,2.96,face)
    a.box(x,.87+h,z,3,.28,3.12,sign>0?0x45748a:red)
    a.box(x,1.26+h,z,1.6,.51,1.34,0x80786c)
    a.box(x,1.54+h,z,1.68,.08,1.43,pale)
    if(j%3===0)a.rod([x,h+1,z],[x,h+3.3,z],.079,dark,5,.016)
    for(let k=0;k<h;k++)a.box(x,1.27+k,z,2.94,.57,3,0x3c6572)
    for(const d of [-1,1])for(const dx of [-1.16,-.39,.39,1.16]){
      a.box(x+dx,.75+h*.5,z+1.51*d,.13,h,.09,face)
      a.box(x+1.48*d,.75+h*.5,z+dx,.09,h,.13,face)
    }
  }
  a.box(48.5,.24,23,7,1.09,1.72,0x899596)
  beacon(a,45,23)
  // 向湾心伸出的栈桥，主体和堆场连为一体。
  const z=sign<0?-11:-6.3
  a.box(43,.77,z,18,.47,4,0xa6b7af)
  for(let i=0;i<9;i++)for(const d of [-1,1]){
    a.box(34.5+2.1*i,.05,z+d*1.57,.42,1.4,.44,dark)
    a.box(34.5+2.1*i,1.13,z+d*1.89,.71,.27,.18,i%2?dark:gold)
    a.box(35+2.04*i,1.01,z+d*.98,1.6,.024,.105,pale)
  }
  a.box(38,.73,z-4,8,.58,4,0x9ca9a0)
  for(let i=0;i<4;i++)a.box(34.5+2.2*i,.05,z-5.52,.48,1.4,.49,dark)
  for(let j=0;j<2;j++)for(let k=0;k<3;k++)
    container(a,35.5+k*2.44,1.47,z-5+1.47*j,1,j+2*k)
  a.rod([39,1,z],[39,3.1,z],.56,0x20667a,12)
  a.rod([39,3.1,z],[39,3.86,z],.82,gold,12)
  a.box(39,4.28,z,1.65,.89,1.25,0xffca34)
  a.box(38.54,4.38,z,.89,.46,1.32,0x344e61)
  for(const s of [-1,1]){
    const v=z+.46*s
    a.rod([39.4,4.6,v],[35,8.52,v],.22,gold,4,.12)
    a.rod([35,8.52,v],[31.69,8.21,v],.12,gold,4)
    a.rod([39.6,4.71,v],[39.2,6.82,v],.13,gold,4)
    a.rod([39.2,6.82,v],[35,8.52,v],.041,dark)
    a.rod([31.74,8.22,v],[31.74,4.18,v],.034,dark)
  }
  a.box(31.74,4.18,z,.39,.38,1.4,red)
  a.box(39.25,6.82,z,.38,.12,1.1,gold)
  for(let j=0;j<7;j++){
    const v=-8.9+j*4.5
    a.rod([51.54,-.2,v],[51.54,1.18,v],.12,dark)
    a.rod([51.54,1.18,v],[51.54,1.49,v],.155,gold)
    a.rod([70.85,.88,v],[70.85,3.36,v],.08,dark)
    a.box(71.11,3.39,v,.67,.09,.19,0xf6e6ac)
    a.box(54.3,.988,v,2.16,.01,.085,0xffe395)
  }
  g.scale.x=sign
  g.add(a.build())
  return {mesh:g,clock}
}

// 远岸的软轮廓留出海峡出口，两端渐入海平面，转动镜头时看不见断面。
export function headlands(){
  const g=new T.PlaneGeometry(1,1,188,92)
  const pos=g.getAttribute('position')
  const colors:number[]=[]
  const group=new T.Group()
  for(const side of [-1,1]){
    colors.length=0
    for(let i=0;i<pos.count;i++){
      const x=i%189*2-188,z=(Math.floor(i/189)*1.75+99)*side
      const edge=1-smooth(.48,1,Math.hypot((x-28*side)/152,(z-196*side)/80)+.22*(fbm(x*.04,z*.035)-.5))
      const f=fbm(x*.045,z*.038)
      const y=-4+edge*(7+34*f+14*Math.cos(x*.075+1)*Math.sin(z*.047)+7*fbm(x*.15,z*.14))
      pos.setXYZ(i,x,y,z)
      const c=new T.Color(0x4b8265).lerp(new T.Color(0x6388a6),smooth(5,28,y)).lerp(new T.Color(0xffebbc),1-smooth(0,2,y))
      c.multiplyScalar(.8+f*.44)
      colors.push(c.r,c.g,c.b)
    }
    const geo=g.clone()
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geo.computeVertexNormals()
    group.add(new T.Mesh(geo,new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})))
  }
  g.dispose()
  return group
}
