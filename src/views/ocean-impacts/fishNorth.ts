import * as T from 'three'
import { Paint } from './fishPaint'

const {sin,cos,exp,abs,PI}=Math
const smooth=T.MathUtils.smoothstep
const hill=(x:number)=>exp(-x*x)
export const harbor=(x:number)=>-8.6+1.22*sin(.62*x-.8)+.22*sin(2*x)+.14*cos(4*x)+.6*hill((x-4)/2)
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
function height(x:number,d:number){
  const shelf=.13*smooth(d,0,.29)+.24*smooth(d,.58,2.95)+.115*sin(1.5*x+d)*smooth(d,0,3)
  const bluffs=(.33+.11*sin(3*x+d))*smooth(abs(x),2.6,5)*smooth(d,.06,.52)
  const h=shelf+bluffs+.034*sin(6*x+d)*cos(9*d+3*x)*smooth(d,0,.19)
  if(d<1.59)return h
  // 海岸丘陵之后的两条山脊用互相错开的鞍部和侵蚀沟切开。
  const z=d-harbor(x)-8.6
  const u=x+.49*sin(.85*z+.47*x)+.18*sin(1.7*x-1.4*z)
  const w=z+.32*sin(.73*x+z)+.29*cos(1.17*x)
  const hills=.59+.64*hill((u+4.6)/2.9)+.28*cos(.85*x-.15*z)+.52*hill((x-6)/2.31)
  const lower=smooth(d,1.59,5.84)*(hills+.13*cos(1.5*x+.36*z)+.11*sin(2.8*x-z)+.05*sin(5.8*x-1.9*z))
  const summit=2.81*hill((u-1.6+.33*w)/4.2)*hill((w-12)/5.6)
    +2.2*hill((u-8-.18*w)/5.19)*hill((w-11)/5.7)
    +2.43*hill((u+8.51-.16*w)/4.25)*hill((w-18)/5.71)
  const ridge=.16*abs(sin(1.27*u+.4*w))+.1*abs(sin(3.7*u-.82*w))+.05*sin(6*u-w)
  return h+lower+smooth(d,3.1,11.1)*(.87+.31*sin(.46*u+.27*w)+.26*cos(.67*w)+summit)*(.84+ridge)
}

// 共用网格顶点，岩岸、草坡、林线与积雪随坡度和迎光面过渡。
function island(){
  const xyz:number[]=[],faces:number[]=[],land:number[]=[]
  const rows=119,cols=409
  for(let j=-1;j<rows;j++)for(let i=0;i<cols;i++){
    const k=i-(cols-1)/2,x=k*.078+k**3*.0000032,d=j*.052+.000023*j**3
    const y=j<0?-.4:height(x,d)
    xyz.push(x,y,harbor(x)-d);land.push(d)
    const a=land.length-1
    if(i&&j>=0)faces.push(a-cols-1,a-cols,a,a-cols-1,a,a-1)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setIndex(faces)
  g.computeVertexNormals()
  const colors:number[]=[],normal=g.getAttribute('normal'),tint=new T.Color(),light=v(-.63,.81,.42).normalize()
  const n=new T.Vector3()
  land.forEach((d,i)=>{
    const x=xyz[i*3]!,y=xyz[i*3+1]!,z=xyz[i*3+2]!
    n.fromBufferAttribute(normal,i)
    const sun=Math.max(0,n.dot(light))
    const veins=.32*sin(2*x+z)+.18*sin(5*x-2*z)+.13*cos(12*x+.6*z)+.07*sin(73*x+5*z)
    const color=new T.Color(0xabc966)
    const mix=(col:number,t:number)=>color.lerp(tint.setHex(col),t)
    mix(0x73933f,.42+veins*.5)
    mix(0x326c4f,smooth(d+veins*.59,1.16,3.55))
    mix(0x486f75,smooth(y+.47*veins,1.03,2.65))
    mix(0x817d70,smooth(.96-n.y+veins*.22,.18,.59)*.89)
    mix(0x64879e,smooth(y+veins*.45,1.96,3.19))
    mix(0xf2fcff,smooth(y+.47*n.y+veins*.64,3.66,4.15))
    mix(0xe5cf9a,1-smooth(d+.068*veins,.17,.31))
    mix(0x96795a,1-smooth(y,.0,.081))
    color.multiplyScalar((.65+.47*sun)*(1+veins*.09))
    colors.push(color.r,color.g,color.b)
  })
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
}

export function hokkaido(){
  const art=new Paint()
  let seed=20540
  const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
  const pick=(a:number[])=>a[Math.floor(rand()*a.length)]!
  // 针阔混交林，利用错位的冠层表现树群在林缘和沟谷中的变化。
  for(let i=0;i<1370;i++){
    const x=(rand()-.5)*28,d=1.83+rand()*4.46,z=harbor(x)-d
    const y=height(x,d),h=.19+rand()*.44
    if(y>2.18||sin(3*x+d)+cos(2*d+x)>.91||abs(x-4.9)<.43&&d<2.5)continue
    const broad=rand()<.61,w=h*(broad?.43:.32)
    const color=pick(broad?[0x448041,0x698f38,0x49854d,0x779b42]:[0x205e47,0x33704e,0x1a5746,0x305f43])
    const base=y+h*.19
    art.box(x,y+h*.08,z,.024,h*.65,.024,0x544133)
    const c=new T.Color(color)
    for(let k=0;k<3;k++){
      const a=i+2.24*k,r=broad?w*(.87-.045*k):w*(1.1-.24*k)
      const dx=(broad?.6:.18)*w
      const tint=c.clone().multiplyScalar(.72+.32*k).getHex()
      const center=v(x+cos(a)*dx,base+h*k*(broad?.116:.205)+h*.16,z+sin(a)*dx)
      const edge=(j:number,b:number)=>{
        const t=a+2*PI*j/5+b*.49,scale=r*(b?.7:1)*(.97+.17*cos(3*t))
        return center.clone().add(v(scale*cos(t),h*(b?.143:-.056)+.17*r*sin(t),scale*sin(t)))
      }
      const top=center.clone().add(v(r*.1,h*(broad?.23:.31),-.09*r))
      const bottom=center.clone().add(v(0,-.26*h,0))
      for(let j=0;j<5;j++){
        const p=edge(j,0),q=edge(j+1,0),s=edge(j,1),t=edge(j+1,1)
        art.face(p,q,bottom,tint,.69)
        art.quad(p,s,t,q,tint,.9+.17*sin(j+a))
        art.face(s,t,top,tint,1.22)
      }
    }
  }
  for(let i=0;i<520;i++){
    const x=rand()*27-13,d=.38-rand()*.76
    if(abs(x)<3.41||sin(x*2.5)<-.52)continue
    const r=.03+.17*rand()**2, y=height(x,d)
    const color=pick([0x605b56,0x7a7466,0x525b5d,0x877c68])
    art.rock(x,y-.025,harbor(x)-d,r,.035+r*(.49+rand()*.67),r*1.1,color)
  }
  // 各户随港湾朝向错落布置。局部坐标内搭出斜屋檐、木板外墙和面向海港的窗格。
  const homes:number[][]=[]
  for(let k=0;k<183;k++){
    const x=rand()*9.4-4.85,d=.62+rand()*1.39
    if(abs(x-4.9)<.52||abs(x)>3&&d<.8||abs(x+.99)<.28)continue
    const z=harbor(x)-d, y=height(x,d), w=.13+rand()*.074,l=.107+rand()*.07
    if(homes.some(([a,b])=>(x-a!)**2+(z-b!)**2<.236))continue
    homes.push([x,z])
    const tile=pick([0x9e3429,0xc75438,0x235369,0x34434c,0x476373,0x4a4d54])
    const wall=pick([0xf4e9cc,0xb9d4d8,0xdab58d,0xfff0cb,0xeaaf67,0xe5ebdc])
    const levels=rand()<.38?2:1, top=y+.16*levels+.026,peak=top+.073+rand()*.064
    const angle=.47*sin(1.47*x)+.37*(rand()-.5)+(rand()<.21?PI*.5:0)
    const start=art.points.length
    art.box(0,(top+y-.275)/2,0,w*2,top-y+.275,l*2,wall)
    art.box(0,y-.037,0,w*2.03,.1,l*2.04,0x7a7770)
    for(const s of [-1,1]){
      const a=s*(w+.026),b=l+.035
      art.quad(v(a,top,b),v(0,peak,b),v(0,peak,-b),v(a,top,-b),tile)
      art.face(v(-w,top,l*s),v(0,peak,l*s),v(w,top,l*s),wall)
      art.box(a,top-.012,0,.014,.027,b*2,0x443836)
      art.box(0,top+.039,s*(l+.004),.042,.038,.009,0x4d5155)
      for(let j=0;j<levels;j++){
        const t=y+.095+j*.16
        art.box(s*w*.63,t,l+.003,.068,.077,.012,0x22435a)
        art.box(s*w*.63,t-.042,l+.012,.087,.014,.022,tile)
        art.box(s*w*.63,t,l+.011,.007,.077,.005,0xffe9bd)
        art.box(s*w,t,0,.013,.077,l*1.18,0x22435a)
      }
    }
    art.box(0,y+.069,l+.007,.065,.14,.014,0x764636)
    art.box(0,top-.017,0,w*2.046,.021,l*2.134,0x5f4842)
    art.box(0,peak,0,.024,.014,l*2+.079,tile)
    if(rand()>.42)art.box(.067,peak-.016,-.074,.049,.18,.044,0x68372a)
    if(levels===2)art.box(0,y+.183,l+.023,w*2,.016,.082,tile)
    for(let i=start;i<art.points.length;i+=3){
      const u=art.points[i]!,r=art.points[i+2]!
      art.points[i]=x+u*cos(angle)-r*sin(angle)
      art.points[i+2]=z+u*sin(angle)+r*cos(angle)
    }
  }
  for(const x of [-2.48,.05,2.13]){
    const z=harbor(x)+.3
    art.box(x,.112,z,.24,.062,1.34,0x755443)
    for(let i=0;i<20;i++)art.box(x,.15,z-.63+i*.067,.264,.022,.063,pick([0xc39058,0xcda577,0xb78058]))
    for(const side of [-1,1])for(let k=0;k<6;k++){
      const sx=x+.119*side,sz=z-.46+k*.215
      art.box(sx,-.065,sz,.04,.58,.043,0x674838)
      art.box(sx,.23,sz,.05,.022,.049,0xdab48b)
    }
    for(const k of [-1,1])art.box(x-.045,.204,z+.15*k,.092,.083,.113,k<0?0x318e92:0xe8aa4a)
  }
  const x=4.9,d=.74,z=harbor(x)-d,y=height(x,d)
  function tower(h:number,t:number,r:number,a:number,color:number){
    const p=(i:number,k:number)=>v(x+(k?a:r)*cos(PI*i/9),y+h+k*t,z+(k?a:r)*sin(PI*i/9))
    for(let i=0;i<18;i++){
      art.quad(p(i,0),p(i,1),p(i+1,1),p(i+1,0),color,.94+.27*cos(i*PI/9-2.39))
      art.face(p(i,1),p(i+1,1),v(x,y+h+t,z),color)
    }
  }
  tower(-.39,.47,.247,.19,0x7b7464)
  tower(.08,.32,.162,.138,0xfff4dc)
  tower(.4,.243,.138,.12,0xd23828)
  tower(.643,.231,.12,.10,0xfaf2dc)
  tower(.874,.055,.18,.18,0x293446)
  tower(.929,.155,.099,.099,0xffcc68)
  tower(1.084,.112,.154,.009,0xb4321b)
  tower(1.016,.012,.174,.174,0x263544)
  for(let j=0;j<12;j++){
    const a=j*PI/6
    art.box(x+.172*cos(a),y+.972,z+.172*sin(a),.012,.101,.012,0x314353)
    art.box(x+.102*cos(a),y+1.002,z+.102*sin(a),.012,.172,.012,0x27364a)
  }
  art.box(x,y+.175,z+.157,.069,.194,.021,0x384652)
  art.box(x,y+.718,z+.115,.039,.077,.018,0x384652)
  const group=new T.Group()
  group.add(island(),art.mesh())
  return group
}
