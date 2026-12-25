import * as T from 'three'
import {Yard} from './voyageArt'
import type {Point} from './voyageArt'

const navy=0x153451, white=0xfff6dd, red=0xdb4934, rail=0xffcf53
const steel=0x49677a, glass=0x153f55
const cargo=[0xe96031,0x2c879c,0xeaaa28,0x305b8a,0xb93c34,0xf4dfb7]

export function container(a:Yard,x:number,y:number,z:number,h:number,i:number, detailed=true){
  const col=cargo[i%cargo.length]!
  a.box(x,y,z,2.2*h,.88*h,h,col)
  if(!detailed)return
  a.box(x+h*1.104,y,z,.012*h,.78*h,h*.93,steel,.7)
  for(const d of [-1,1]) {
    a.box(x+h*1.123,y,z+d*.25*h,.027*h,.77*h,h*.4,col,.9)
    for(let k=-4;k<=4;k++)
      a.box(x+.222*k*h,y,z+.51*d*h,h*.046,h*.79,h*.024,col,.68)
  }
}

// 局部 +x 指向艏，y=0 为水线。变截面形成外飘的船艏和方艉。
function ship(oil:boolean){
  const a=new Yard()
  const hull=[[-5.96,.75],[-5.6,.98],[-4.94,1.02],[3.45,1.02],[4.36,.93],[5.11,.67],[5.7,.29],[6,0]] as const
  const coating=oil?0x244456:0x115586
  for(const side of [-1,1]){
    let prev:Point[]|undefined
    for(const [x,w] of hull) {
      const arch = Math.max(0,x-4)*.12
      const lean = Math.max(0,x-4)*.17
      const p:Point[]=[
        [x-lean,-.62,w*.75*side],[x-lean,.17,w*.94*side],
        [x-.3*lean,.94+arch,w*side],[x,1.01+arch,w*side],
        [x,1.16+arch,w*side],[x,1.16+arch,0]
      ]
      if(prev)for(let j=0;j<5;j++)a.quad(prev[j]!,p[j]!,p[j+1]!,prev[j+1]!,[red,coating,white,coating,oil?0x438980:steel][j]!)
      prev=p
    }
    a.quad([-5.96,-.55,0],[-5.96,-.55,.75*side],[-5.96,1.16,.75*side],[-5.96,1.16,0],coating)
    for(let j=-5;j<5;j+=.5)a.box(j,1.265,side*.92,.022,.21,.022,white)
    a.box(-.5,1.365,side*.92,9,.019,.024,white)
    a.box(-.5,1.283,side*.92,9,.012,.018,white)
    a.box(4.94,.76,side*.755,.15,.15,.042,navy)
    // 吃水刻度、舷窗和双斜饰带按船壳各层宽度外移，避免与壳体闪烁。
    for(const x of [-4.72,3.07])for(let i=0;i<5;i++){
      const y=.22+i*.068
      a.box(x,y,(.965+.08*(y-.17))*side,i%2?.063:.127,.025,.014,white)
    }
    for(let i=0;i<5;i++)a.box(-4.72+.27*i,.765,side*1.011,.125,.087,.018,navy)
    for(let i=0;i<2;i++){
      const x=1.31+i*.32
      a.quad([x,.23,.972*side],[x+.19,.23,.972*side],[x+.66,.895,1.021*side],[x+.47,.895,1.021*side],i?white:rail)
    }
    for(let i=0;i<3;i++){
      const off=i*.34
      a.rod([4.5+off,1.26+off*.12,side*(.86-.32*off)],[4.5+off,1.49+off*.12,side*(.86-.32*off)],.014,white)
    }
    a.rod([4,1.363,side*.92],[5.18,1.58,side*.64],.018,white)
    a.rod([5.18,1.58,side*.64],[5.92,1.63,0],.018,white)
  }
  // 层叠生活舱、翼桥、航行灯及雷达。
  a.box(-4.09,1.87,0,1.25,1.43,1.51,white)
  for(let j=0;j<3;j++){
    const y=1.5+.39*j
    a.box(-4.09,y-.14,0,1.34,.057,1.59,0xc0d5d8)
    for(const d of [-1,1])for(let k=-2;k<=2;k++)a.box(-4.09+k*.224,y,d*.759,.122,.147,.014,glass)
  }
  a.box(-4,2.65,0,1.33,.27,1.99,glass)
  a.box(-4,2.84,0,1.46,.12,2.13,white)
  for(let i=-4;i<=4;i++)a.box(-3.33,2.66,.228*i,.026,.28,.028,white)
  a.rod([-4,2.9,0],[-4,3.88,0],.044,steel,6,.022)
  a.box(-4,3.4,0,.046,.05,.91,white)
  a.box(-4,3.72,0,.18,.096,.6,white)
  a.rod([-4.2,2.91,.42],[-4,3.46,0],.014,steel)
  a.rod([-4.2,2.91,-.42],[-4,3.46,0],.014,steel)
  a.rod([-4.19,2.9,-.5],[-4.19,3.38,-.5],.026,steel)
  a.box(-4.19,3.42,-.5,.21,.09,.11,white)
  a.rod([-4,3.82,0],[-5.93,1.46,0],.009,steel,4)
  a.box(-5.08,1.92,0,.62,1.52,.62,red)
  a.box(-5.08,2.61,0,.65,.3,.65,navy)
  a.box(-5.08,2.28,0,.63,.15,.63,white)
  for(const d of [-1,1]){
    a.box(-4.92,1.47,d*.672,.67,.32,.32,0xff7923)
    a.box(-4,2.95,d*.93,.11,.11,.11,d<0?red:0x31af59)
  }
  if(oil) {
    for(let j=0;j<6;j++){
      const x=-2.85+1.32*j
      for(const side of [-1,1]){
        const z=.57*side
        a.rod([x,1.17,z],[x,1.31,z],.24,white,12)
        a.rod([x,1.31,z],[x,1.36,z],.175,red,12)
        a.rod([x,1.32,z],[x,1.45,z],.046,rail)
        a.rod([x,1.45,z],[x,1.45,0],.046,rail)
      }
    }
    for(let k=-1;k<=1;k++)a.rod([-3.6,1.51,k*.18],[4.1,1.51,k*.18],.071,k===0?white:rail,8)
    for(const x of [-1.9,2.6]){
      a.rod([x,1.21,.33],[x,2.35,.33],.095,rail)
      a.rod([x,2.35,.33],[x+1.4,2.12,.33],.085,rail,6,.04)
      a.rod([x,2.65,.33],[x+1.4,2.12,.33],.016,navy)
      a.rod([x,2.32,.33],[x,2.66,.33],.045,steel)
    }
  }else{
    for(let j=0;j<6;j++)for(let k=0;k<3;k++)for(let r=0;r<(j===5?1:(j+k)%3===0?3:2);r++)
      container(a,-2.8+j*1.34,1.42+.518*r,.6*(k-1),.588,(j*11+13*k+3*r)%6)
  }
  a.rod([5.42,1.32,0],[5.42,2.36,0],.04,steel,5,.019)
  a.box(5.4,2.21,0,.074,.062,.51,white)
  a.box(4.85,1.34,0,.35,.18,.64,navy)
  a.rod([4.61,1.28,.38],[4.61,1.45,.38],.086,rail,8)
  a.rod([4.61,1.28,-.38],[4.61,1.45,-.38],.086,rail,8)
  const root=new T.Group()
  root.add(a.build())
  return root
}
export const tanker=()=>ship(true)
export const merchant=()=>ship(false)
