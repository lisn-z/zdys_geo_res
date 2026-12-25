import {clamp,mix,smooth} from '@/components/common/landform-lab/math'

const {abs,min,max,floor,sin,cos,hypot}=Math

// 河流沿 x 正方向入海。弯道、河床和汇流示意共用这条中心线。
const bends=[[-66,-16],[-60,-10],[-51,-8],[-41,-13],[-32,-4],[-24,-6],[-15,0],[-7,3],[6,-5],[16,-3],[25,0],[36,1]] as const
export function riverZ(x:number){
  for(let i=1;i<bends.length;i++){
    const [a,u]=bends[i-1]!,[b,v]=bends[i]!
    if(x>b)continue
    const [xa,ua]=bends[max(0,i-2)]!,[xb,ub]=bends[min(i+1,bends.length-1)]!
    const t=clamp((x-a)/(b-a)),k=(b-a)*t*(1-t)
    return mix(u,v,t*t*(3-2*t))+k*((1-t)*(v-ua)/(b-xa)-t*(ub-u)/(xb-a))
  }
  return 1
}

export function waterY(x:number){
  const d=max(0,19-x)
  return .029*d+.00168*max(0,d-13)**2+.00106*max(0,d-32)**2
}

export function riverWidth(x:number){
  return (1.04+.79*smooth(-57,-18,x)+.55*smooth(-20,12,x)+1.83*smooth(10,24,x)
    +.15*cos(.38*x)+.09*sin(.85*x))*smooth(-65,-59,x)
}

export function shoreX(z:number){
  return 22+2.64*sin(z*.19-.56)+1.41*cos(z*.32)+1.25*sin(z*.072)+.54*cos(z*.72)
    +13*Math.exp(-(((z+35)/10)**2))+8*Math.exp(-(((z-37)/8)**2))
    +smooth(42,110,abs(z))*(9*sin(.097*z)+14*cos(.059*z))
}

function hash(i:number,k:number){
  let v=Math.imul(i,198491317)^Math.imul(k,6542989)
  v=Math.imul(v^(v>>>13),1597334677)
  return ((v^(v>>>16))>>>0)/4294967296
}
export function field(x:number,z:number){
  const i=floor(x),j=floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j)
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v)
}
const edge=(x:number,z:number)=>1-abs(2*field(x,z)-1)

export const townY=2.45
export const townBounds={left:-20,right:2,back:8,front:20}

function surface(x:number,z:number,coast:number){
  const inland=coast-x
  const dune=field(.29*x,.28*z)-.5
  const beach=inland*(.216+.057*dune)
  const riverDistance=abs(z-riverZ(x))
  if(inland< -7)return beach
  const warp=10*(field(.043*x,.034*z)-.5)+3.3*(field(.13*x,.114*z)-.5)
  const u=x+.54*z+warp,v=z-.29*x+.34*warp
  const ridge=edge(.063*u,.039*v)
  const flank=edge(.151*u,.093*v)
  const ribs=2.18*flank+3.9*ridge+.9*edge(.39*u,.148*v)+.48*dune
  const summit=(cx:number,cz:number,sx:number,sz:number)=>max(0,1-hypot((x+.45*warp-cx)/sx,(z-cz)/sz))
  const peak=max(25*summit(-49,-33,36,24),19*summit(-66,-23,23,25),
    16*summit(-29,-39,24,32),5.6*summit(-44,1,23,14),10*summit(-72,10,21,25))
  const far=smooth(64,126,hypot(x,1.14*z))*(1-.89*smooth(10,56,z))
  const back=smooth(-7,-48,z)
  const west=smooth(-12,-71,x)
  const mountain=max(back*.73+west*.24,west,far)
  const remote=far*(4+14*edge(u*.017,v*.019)+10*edge(.03*u,.02*v)+4*ridge)*smooth(16,89,inland)
  const crag=6.9*back*edge(.044*u,.026*v)+mountain*(ribs-1.4)
  let land=2.65+peak+crag+remote+2.35*west+1.8*back
    +(1-mountain)*(.79*sin(.126*x+.21*z)+.51*cos(.38*z)+.36*warp+.17*ribs)
  // 两个岸岬夹住河口。平缓沙滩以外保留陡岸，主河谷低处不设孤立水坑。
  const cape=max(summit(21,-35,21,18),summit(18,38,21,15))
  land=mix(land,2.5+ridge*1.67+flank*.76,smooth(19,45,z)*.58)
  land+=cape*(2.6+ridge*3.5)
  land=max(1.35,land)
  land=mix(beach,land,smooth(3.6,13.9-7*cape,inland))
  const {left,right,front,back:rear}=townBounds
  const platform=max(left-x,x-right,rear-z,z-front)
  if(x> -76&&x<28){
    const w=riverWidth(x),stage=waterY(x)
    const d=riverDistance-w
    const bed=stage+min(1.16,max(-1.16, .68*d+.11*dune))
    // 主河道近侧留有低缓的阶地，从下游向山地看时能看见水面。
    const apron=stage+.71+.225*max(0,d)+.38*dune
    // 上游河源处逐渐收起两岸阶地，不沿固定经线切出一道陡壁。
    const edge=smooth(-76,-61,x)*(1-smooth(23,28,x))
    if(z>riverZ(x))land=mix(land,min(land,apron),edge*smooth(-1,2,d)*(1-smooth(5,18,d)))
    const valley=mix(bed,max(stage+.77,land),smooth(.54,5.3+west*4.4,d))
    const mouth=mix(valley,min(land,bed),smooth(11,19,x))
    if(d<14)land=mix(land,mouth,smooth(-65,-62,x)*(1-smooth(23,28,x))*(1-smooth(9,14,d)))
  }
  land=mix(townY,land,smooth(.2,3.4,platform))
  if(z<rear&&z>=riverZ(x)&&abs(x+9)<2){
    const bank=riverZ(x)+riverWidth(x),t=(z-bank)/(rear-bank)
    if(t>0)land=mix(land,mix(waterY(x),townY,smooth(0,1,t)),1-smooth(.8,2,abs(x+9)))
  }
  return land
}

// 中景加密，远山逐级减面。树根、路径和镜头查询与渲染三角面完全相同。
function axis(first:number,last:number){
  const rows:number[]=[]
  for(let i=0;i<=(last-first)*3;i++)rows.push(first+i/3)
  let step=.34
  while(rows[0]!> -560||rows[rows.length-1]!<560){
    step=min(18,step*1.055)
    rows.unshift(rows[0]!-step)
    rows.push(rows[rows.length-1]!+step)
  }
  return rows
}
export const xs=axis(-65,32),zs=axis(-37,28)
export const heights=new Float32Array(xs.length*zs.length)
for(let j=0;j<zs.length;j++){
  const z=zs[j]!,coast=shoreX(z)
  for(let i=0;i<xs.length;i++)heights[j*xs.length+i]=surface(xs[i]!,z,coast)
}
function cell(samples:number[],n:number){
  let i=0,j=samples.length-1
  while(j-i>1){
    const mid=(i+j)>>1
    if(samples[mid]!<=n)i=mid
    else j=mid
  }
  return i
}
export function groundY(x:number,z:number){
  const i=cell(xs,x),j=cell(zs,z)
  const a=clamp((x-xs[i]!)/(xs[i+1]!-xs[i]!)),b=clamp((z-zs[j]!)/(zs[j+1]!-zs[j]!))
  const k=i+j*xs.length,c=heights[k]!,f=heights[k+xs.length+1]!
  return a>b ? c*(1-a)+heights[k+1]!*(a-b)+f*b : c*(1-b)+heights[k+xs.length]!*(b-a)+f*a
}
