import {ramp, type Stream, type XZ} from './contract'
const {sin,cos,abs,hypot}=Math
export const mainX=(z:number)=>-2+6.3*sin(.071*z+.34)-4.9*cos(z*.137+.51)+1.22*sin(.25*z)
export const floor=(z:number)=>3.3-.025*z
// 每条支沟在干沟的实测位置汇入；沿沟从源头到下游排列。
type Branch={start:number;mouth:number;length:number;end:number;width:number;line:(x:number)=>number}
function branch(start:number,mouth:number,source:number,bow:number,bend:number,width=1.26):Branch{
  const end=mainX(mouth), length=start-end
  return {start,end,length,mouth,width,line:(x:number)=>{
    const u=(x-end)/length
    return mouth+(source-mouth)*u+sin(Math.PI*u)*(bow+bend*sin(.18*x+source)+.42*sin(x*.42))
  }}
}
export const branches=[
  branch(77,-21,-50,-8,2.45,1.55), // 溯源沟
  branch(-76,38,18,1.4,1.6,1.73), // 西侧治理示范沟
  branch(89,1,-16,-5.6,1.4),
  branch(-87,9,10,5.1,1.4),
  branch(94,19,-3,-3,1.5),
  branch(98,62,38,1,2),
  branch(-97,75,55,1.2,3.1),
  branch(-39,-17,-45,1.1,1.85),
  branch(-110,-47,-80,-9,3.7),
  branch(110,-62,-92,2.6,4.3),
  branch(65,93,74,2,2.6),
  branch(-100,110,76,4.1,2.3),
  branch(-90,-85,-108,2.3,2.8),
]
export const damZ=branches[1]!.line(-22)
export const streams:Stream[]=[
  {path:Array.from({length:481},(_,i):XZ=>[mainX(i*.5-120),i*.5-120]),width:3.5},
  ...branches.map(b=>({width:b.width,path:Array.from({length:181},(_,i):XZ=>{
    const x=b.start-b.length*i/180
    return [x,b.line(x)]
  })})),
]

// 将支沟、毛沟预采样到每一列。细小沟谷从母沟分叉，越接近分水岭越浅。
interface Channel { z:number;scale:number;base:number;half:number;slope:number;reach:number;head:boolean }
export function channels(x:number){
  const row:Channel[]=[]
  for(let i=0;i<branches.length;i++){
    const b=branches[i]!
    const u=(x-b.end)/b.length
    if(u<-.036||u>1.08)continue
    const dz=b.line(x+.5)-b.line(x-.5)
    const base=floor(b.mouth)+Math.max(0,u)*8.6+14*ramp(.53,1.08,u)+13*ramp(.94,1.08,u)
    row.push({z:b.line(x),scale:1/hypot(1,dz),base,half:b.width*.58,
      slope:1.52+.22*cos(3*i)+.16*sin(.32*x),reach:1-u,head:i===0})
    if(i===0)continue
    for(let j=0;j<6;j++){
      const seed=i*20+j
      const at=.15+j*.129+.035*sin(seed*13)
      const run=.095+.107*(.5+.5*cos(seed*.53)),v=(u-at)/run
      if(v<0||v>1.1)continue
      const extent=(9+5.5*(.5+.5*sin(seed*4.7)))*(j%2===0?1:-1)
      const z=b.line(b.end+at*b.length)+extent*(v+.086*sin(v*5))
      const start=floor(b.mouth)+at*8.6+14*ramp(.53,1.08,at)
      row.push({z,scale:1/hypot(1,extent/(run*b.length)),base:start+(35-start)*v**1.51,
        half:.1,slope:2.1+.41*cos(seed),reach:0,head:false})
    }
  }
  return row
}

export function incision(x:number,z:number,row:Channel[],rugged:number,warp:number,top:number) {
  const dist=abs(x-mainX(z))/hypot(1,mainX(z+.5)-mainX(z-.5))
  const bank=Math.max(0,dist-2.14)
  let level=floor(z)+bank*1.05+4.8*ramp(8,20,bank)
  let head=top,reach=1
  for(const c of row){
    const d=abs(z-c.z)*c.scale
    if(d>24)continue
    const flank=Math.max(0,d-c.half)
    const y=c.base+c.slope*flank-.7*ramp(.5,4,flank)
    if(c.head){head=y;reach=c.reach}
    else if(y<level)level=y
  }
  const erode=(y:number)=>{
    const w=ramp(1.5,12,y-floor(z))*(1-ramp(top-3,top+6,y))
    return Math.min(top,y+w*(rugged*1.7+warp*1.12))
  }
  return {level:erode(level),head:head===top?top:erode(head),reach}
}
