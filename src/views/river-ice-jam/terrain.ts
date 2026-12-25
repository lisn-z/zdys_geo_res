import type {IceState} from './model'
const {abs,cos,sin,exp,min,max}=Math
const smooth=(x:number)=>{const t=min(1,max(0,x));return t*t*(3-2*t)}
// 岸坡和水面必须共用同一组站点。观察区保留原网格，远处逐级降低密度。
export function valleyAxis(fine:number,limit=444){
  const axis=[0]
  for(let d=.5;d<=limit;d+=d<fine?.5:d<88?1:d<126?2:d<198?4:d<294?6:10)axis.push(-d,d)
  return axis.sort((a,b)=>a-b)
}
export const stations=valleyAxis(72)
export const center=(z:number)=>9*sin(.058*z+.22)-3.6*cos(.093*z)+4.9*sin(.031*z)+21*smooth((-z-108)/66)
export const width=(z:number)=>10.3+1.15*sin(.133*z)-5.45*exp(-((z/10)**2))
// 只调整观测段的横断面。三种河道在上游标杆、村庄、坝闸处完全重合。
// 同宽的宽弯和顺直河段用于单独比较弯曲的影响，宽弯与弯窄只改变宽度。
type Channel=IceState['channel']
function crossSection(z:number,channel:Channel){
  const c=center(z),w=width(z)
  const blend=smooth((17-z)/13)*smooth((z+55)/21)
  const shift=channel==='straight'?(5+.34*z-c)*blend:0
  const widen=blend*(10.7-w)
  return {c,w,shift,widen}
}
export function channelX(x:number,z:number,channel:Channel){
  if(channel==='narrow'||z>=17||z<=-55)return x
  const {c,w,shift,widen}=crossSection(z,channel)
  return x+shift+widen*max(-1,min(1,(x-c)/w))
}
// 逆映射供相机贴地约束使用。
export function initialX(x:number,z:number,channel:Channel){
  if(channel==='narrow'||z>=17||z<=-55)return x
  const {c,w,shift,widen}=crossSection(z,channel)
  return x-shift-widen*max(-1,min(1,(x-shift-c)/(w+widen)))
}
export const axisX=(z:number,channel:Channel)=>channelX(center(z),z,channel)
export const bedWater=(z:number)=>2+.012*z
// 堵冰上游形成回水，靠近卡冰断面水面落差集中，远上游抬升逐渐减弱。
// 最大壅高 3.58，平滑曲线的最大导数为 1.5。将回水渐变段延长到 360，
// 使最大衰减坡度小于河道原坡度 0.012，上游水面不再向堵冰处爬升。
export const tail=(z:number,v:IceState)=>bedWater(z)+v.level*smooth((z+4)/10)*(1-.76*smooth((z-39)/360))
export const damZ=56
export const poolLevel=(v:IceState)=>v.defense==='store'?5.05+.96*v.storage:0
export const surface=(z:number,v:IceState)=>z>=damZ?max(tail(z,v),poolLevel(v)):tail(z,v)
export const bankX=(z:number)=>center(z)+width(z)
export function riverBank(x:number,z:number){
  const dx=x-center(z),d=abs(dx)-width(z)
  const base=bedWater(z)
  if(d<0)return base-2.3*smooth(-d/4)-min(-d*.32,.5)
  const valley=dx>0?smooth((z-8)/14)*smooth((59-z)/13):0
  const shelf=1.25*min(1,d/1.8)+.1*d+.035*max(0,min(24,d)-13)**2+.43*max(0,d-24)
  const ridge=1.28*min(1,d/1.6)+d*.47+smooth(d/32)*(3.2*sin(z*.2+x*.15)+1.7*cos(.34*z-.18*x)+sin(x*.7))
  return base+ridge*(1-valley)+shelf*valley+min(1,d/3)*.038*sin(.83*z+.25*d)
}
// 村庄对岸是顺河延伸的滩地，近河的天然堤与山麓缓坡之间留出浅洼。
export const gateZ=32
export const pondX=-20,pondZ=26,flatBase=.82
export const inletZ=(x:number)=>gateZ-6*smooth(-x/19)
export const inletFloor=(x:number)=>1.04+.009*x
export function ground(x:number,z:number){
  const y=riverBank(x,z)
  if(x>=0||x< -84||z< -18||z>76)return y
  const fromBank=center(z)-width(z)-x
  const t=z-pondZ
  const lateral=x-pondX-3.7*sin(.16*t)-.07*t
  const bed=flatBase+(.0076+.0024*sin(.24*t))*lateral*lateral+.0044*t*t
    +.016*(1-cos(.67*lateral))+.04*(1-cos(.7*t))
  // 不在滩缘截断坡面。向西逐渐抬升至山脚，向东由天然堤隔开干流。
  const blend=smooth((fromBank-4.8)/14)*smooth((84+x)/26)*smooth((z+18)/22)*smooth((76-z)/24)
  return y+min(0,bed-y)*blend
}
// 分凌渠沿负 x 通向低地。两侧护坡包住闸翼，避免主河越过闸侧直接灌入。
export function cutBank(x:number,z:number,y:number){
  if(x< -22||x>9||abs(z-gateZ)>13)return y
  const d=abs(z-inletZ(x))
  const bottom=inletFloor(x)
  const banks=bottom+max(0,d-2.35)*1.76
  return y+min(0,banks-y)*smooth((x+22)/3)*smooth((9-x)/3)
}
export const floodZ=32
export const floodX=Math.round((bankX(floodZ)+6)*2)/2 // 与地面网格顶点重合
export const threshold=ground(floodX,floodZ)-bedWater(floodZ)
