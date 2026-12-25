// 场景坐标 +x 向东、+z 向南，z=0 为东西向剖线。时间、水平和垂直尺度分别压缩。
export const modes = ['cold','warm','stationary','cyclone','high','frontal'] as const
export type Mode = typeof modes[number]
export type View = 'world' | 'section' | 'top' | 'station'
export interface Experiment {
  mode:Mode; t:number; strength:number; humidity:number; station:number; south:boolean
  view:View; air:boolean; flow:boolean; clouds:boolean; rain:boolean; labels:boolean
}
export const duration=22
// 每格为全程的千分之一。限步避免低帧率快放产生倒转错觉。
export const maxFrameTicks=16
export const stations = [-38,0,38] as const
export const names:Record<Mode,string> = {
  cold:'冷锋',warm:'暖锋',stationary:'准静止锋',cyclone:'气旋',high:'反气旋',frontal:'锋面气旋',
}
export function initial(mode:Mode='cold'):Experiment{
  return {mode,t:mode==='stationary'?.17:mode==='frontal'?.5:mode==='cold'?.44:.42,
    humidity:mode==='cold'?.87:.8,strength:mode==='cold'?.88:.65,station:1,south:false,
    view:'world',air:true,flow:true,clouds:true,rain:true,labels:true}
}
export const clamp=(n:number)=>Math.min(1,Math.max(0,n))
export function smooth(a:number,b:number,n:number){
  const k=clamp((n-a)/(b-a))
  return k*k*(3-2*k)
}
const bell=(x:number,width:number)=>Math.exp(-((x/width)**2))
export const vortex=(mode:Mode)=>mode==='cyclone'||mode==='high'
export const hasHemisphere=(mode:Mode)=>vortex(mode)||mode==='frontal'
// 以三站所在的东西向剖线为镜像轴。两锋沿赤道方向延伸，低压中心位于极侧。
export const frontAxis=(s:Experiment)=>s.mode==='frontal'&&s.south?-1:1
export const frontalOffset=35
export const frontShape={cold:.81,warm:1.22,curve:.002} as const
const alongFront=(s:Experiment,z:number)=>frontalOffset+frontAxis(s)*z
// 从正上方看，+1 为逆时针。气压系统整体东移和绕中心旋转分别计算。
export const rotationSign=(mode:Mode,south:boolean)=>(mode==='high'?-1:1)*(south?-1:1)
// 场景 +z 向南，xz 平面极角增大对应俯视顺时针。
export const bandTurn=(s:Experiment)=>-rotationSign(s.mode,s.south)*(s.t-.5)*(3.6+2*s.strength)
export const stationX=(s:Experiment)=>stations[s.station]??0
// 单锋强度改变温差、抬升和推进距离，准静止锋在窄带内往返。
export function center(s:Experiment){
  return {x:(2*s.t-1)*(s.mode==='frontal'?102:74),z:s.mode==='frontal'?-frontalOffset*frontAxis(s):0}
}
export function frontX(s:Experiment,z=0){
  if(s.mode==='frontal')return center(s).x-frontShape.cold*Math.max(0,alongFront(s,z))
  const bend=4.2*Math.sin(.037*z)
  if(s.mode==='stationary')return (6+6*s.strength)*Math.sin(s.t*3*Math.PI)+bend
  return (s.t*2-1)*(58+24*s.strength)+bend
}
export function warmX(s:Experiment,z=0){
  if(s.mode!=='frontal')return frontX(s,z)
  const d=Math.max(0,alongFront(s,z))
  return center(s).x+frontShape.warm*d+frontShape.curve*d*d
}
// 剖面上冷空气的上边界。暖锋缓、冷锋陡；锋面气旋的两条锋围出中间暖区。
export function coldDepth(s:Experiment,x:number,z=0){
  const d=x-frontX(s,z)
  if(s.mode==='frontal'&&alongFront(s,z)<0)return 42
  const behind=s.mode==='warm'?0:Math.max(0,-d)
  const ahead=s.mode==='warm'||s.mode==='frontal'?Math.max(0,x-warmX(s,z)):0
  const steep=behind*(s.mode==='stationary'?.61:1.08+.38*s.strength)
  return Math.min(45,Math.max(steep,ahead*.455))
}
export function weatherAt(s:Experiment,x:number,z=0){
  const {strength:k,humidity:h,mode}=s
  const moisture=smooth(.15,.92,h)
  const c=center(s),dx=x-c.x,dz=z-c.z,r=Math.hypot(dx,dz)
  if(vortex(mode)){
    const low=mode==='cyclone',sign=low?1:-1
    const swirl=rotationSign(mode,s.south)
    // 有眼热带气旋采用成熟阶段的强风量级。最大风速环在眼墙附近，外围衰减。
    const scale=low?(43+18*k)*bell(Math.max(0,r-19),56):7*(.34+k)
    const speed=(1-Math.exp(-r*r/104))*Math.exp(-r/79)*scale
    const radial=-.35*sign
    const windX=(swirl*dz+radial*dx)/Math.max(.01,r)*speed
    const windZ=(-swirl*dx+radial*dz)/Math.max(.01,r)*speed
    const eye=smooth(7,13,r),eyeWall=bell(r-16,6.5)
    const bands=low?(.5+.5*Math.cos(3*(Math.atan2(dz,dx)-bandTurn(s))-swirl*r*.185))**2:0
    const lift=eye*clamp(eyeWall+.76*bell(r-29,26)*(.23+.77*bands))
    const core=bell(r,low?34:46)
    const cloud=low?clamp((.2+.84*h)*(.45+.68*k)*eye*(.54*bell(r-24,31)+.8*lift)):.15*h*(1-core)
    return {temp:low?27-2*lift:16+2*core,pressure:1012-sign*core*(low?30+27*k:7+14*k),
      windX,windZ,cloud,rain:low?clamp(lift*moisture*(.47+.66*k)):0}
  }
  const d=x-frontX(s,z),w=x-warmX(s,z)
  const stalled=mode==='stationary',pair=mode==='frontal'
  const hasCold=mode!=='warm',hasWarm=mode==='warm'||pair
  const westCold=hasCold?1-smooth(-6,6,d):0
  const eastCold=hasWarm?smooth(-8,8,w):0
  const distance=pair?alongFront(s,z):0
  const warm=pair?smooth(0,9,distance)*(1-westCold)*(1-eastCold):1-westCold-eastCold
  const width=stalled?20:10
  const coldRain=hasCold?bell(d+(stalled?3:7),width):0
  const warmRain=hasWarm?.64*bell(w-19,19):0
  const frontZone=pair?smooth(-9,7,distance):1
  const lift=frontZone*Math.max(coldRain*(stalled?.63:1),warmRain)
  const sheet=Math.max(hasCold?bell(d+10,stalled?31:19):0,hasWarm?bell(w-24,34):0)
  const rain=clamp(lift*(.48+.68*k)*moisture)
  const cloud=clamp((.18+.87*h)*(.55+.54*k)*frontZone*(sheet+.2*lift))
  const temp=13+(5+10*k)*warm
  let pressure=1012+(1-warm)*(3+5*k)-2.8*lift
  let windX=(stalled?(westCold-.52)*3:1.35+(mode==='warm'?warm:westCold)*3.3)*(.5+k)
  let windZ=(1-2*warm)*(1.55+1.65*k)
  if(pair){
    const u=(5+6*k)*Math.exp(-r/100)/Math.max(r,3)
    pressure=1015-(14+16*k)*bell(r,58)-2*lift*(1-bell(r,58))
    const spin=rotationSign(mode,s.south)
    windX=(spin*dz-.3*dx)*u
    windZ=(-spin*dx-.3*dz)*u
  }
  return {temp,pressure,windX,windZ,cloud,rain}
}
export const observe=(s:Experiment)=>weatherAt(s,stationX(s))
export const windSpeed=(wx:number,wz:number)=>Math.hypot(wx,wz)
// 风向标指向来风。自地理正北顺时针量角，静风不分配方位。
export function windBearing(wx:number,wz:number){
  return windSpeed(wx,wz)<.3 ? null : (Math.atan2(-wx,wz)*180/Math.PI+360)%360
}
export function windName(wx:number,wz:number){
  const bearing=windBearing(wx,wz)
  if(bearing===null)return '静风'
  return ['北','东北','东','东南','南','西南','西','西北'][Math.round(bearing/45)%8]+'风'
}
