import { headFront, processes, ramp, type Model } from './contract'
import { branches, channels, damZ, incision, mainX } from './drainage'

const {abs, sin,cos, min, max, exp, floor}=Math
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
function hash(a:number,b:number){
  let n=Math.imul(374761393,a)+Math.imul(668265263,b)|0
  n=Math.imul(n^(n>>>13),1274126177)
  return ((n^(n>>>16))>>>0)/2147483648-1
}
function noise(x:number,z:number) {
  const a=floor(x),b=floor(z),u=ramp(0,1,x-a),v=ramp(0,1,z-b)
  return mix(mix(hash(a,b),hash(a+1,b),u),mix(hash(a,b+1),hash(a+1,b+1),u),v)
}
const box=(v:number,a:number,b:number,edge:number)=>ramp(a-edge,a,v)*ramp(b+edge,b,v)
export const pillarX=-21.5,pillarZ=5
export const maoX=-39,maoZ=52
export const ridgeX=43,ridgeZ=-26
export const terraceX=46,terraceZ=33

export function sampleColumn(x:number){
  const list=channels(x)
  const center=branches[1]!.line(x)
  return (z:number)=>{
    const broad=noise(x*.032,z*.032)
    const grit=noise(x*.73,z*.73)
    const flutes=noise(x*.29+grit*.17,z*.29)
    const corrugation=noise(x*.12+flutes*.15,z*.117+grit*.09)
    const warp=1.5*corrugation+.64*flutes+.24*grit
    const basin=ramp(82,138,max(abs(x),abs(z)))
    // 较平的古地面与起伏的基底并存，远方保留层叠山脊。
    const waves=sin(.037*x-.044*z+1.1*broad)+.52*cos(.114*x+.059*z)
    const upland=ramp(19,78,x)+ramp(19,67,z)
    const raw=31.9-.024*z+broad*2.65+waves*.68+warp*.26+upland*(1.21*corrugation+1.7*waves)
    const far=25+6.6*waves+7*broad+1.7*warp+13*ramp(105,260,-z)+2.6*sin(.14*x+.082*z)
    // 古地面沿汇流洼线有微弱坡降，避免新沟下切前上游反而比下游低。
    const mainGap=abs(x-mainX(z))
    let top=mix(raw,far,basin)
    for(const c of list){
      if(c.half<.4||c.base>30)continue
      const r=abs(z-c.z)*c.scale
      if(r<7)top=mix(top,31.7-.025*z+.22*(c.base-3),ramp(7,1.24,r)*ramp(30,20,c.base))
    }
    top=mix(top,31.7-.025*z,ramp(11,3.9,mainGap)*ramp(160,117,abs(z)))
    const original=4.4+1.29*broad+1.81*waves+.32*warp+upland*.9
    const {level,head,reach}=incision(x,z,list,warp,broad,top)
    let y=mix(level,top,basin*max(ramp(9,39,mainGap),ramp(122,198,abs(z))))
    const western=box(x,-86,-36,14)*box(z,-43,-6,10)
    y=mix(y,top,western*.83)
    // 黄土梁是长条状的残留高地。沟缘陡，向两侧沟谷分出窄小支脊。
    const spine=-23-3.4*sin((x-24)*.081)+warp*.49
    const rib=box(x,26,62,14)*ramp(9,2.4,abs(z-spine))
    y=mix(y,top-.28*abs(z-spine),rib)
    // 黄土峁保留浑圆丘顶，鞍部被不同方向的小沟切开。
    const hill=box(x,-73,-25,13)*box(z,44,59,10)
    if(hill){
      const dx=x-maoX+.47*warp,dz=z-maoZ+.32*warp
      const dome=max(19.5*exp(-((dx/11)**2+(dz/9.8)**2)),
        20*exp(-(((dx+23)/12)**2+((dz+3)/10.3)**2)),15*exp(-(((dx-15)/8)**2+((dz-7)/8)**2)))
      y=mix(y,min(top,11.4+.84*dome+.8*warp+.52*broad),hill)
    }
    // 陡崖沿垂直节理破坏。崩塌前后的崖缘位置不同，碎块从这里脱离。
    const cliff=box(x,32,45,8)*box(z,-21,-12,5.8)
    let retreat=0
    if(cliff){
      const edge=z+16.15+.33*flutes+.21*sin(4.1*x)+.55*broad
      const foot=9.55+.38*warp+.11*(x-38)+.13*(z+13)
      const block=box(x,35,42,2)*2.5
      y=mix(y,mix(foot,top,1-ramp(-.85,.72,edge)),cliff)
      retreat=cliff*(top-foot)*(ramp(-.85,.72,edge+block)-ramp(-.85,.72,edge))
    }
    // 支沟边缘经侵蚀后留下大小不一的柱状残体。
    const pillars=box(x,-26,-17,5)*box(z,2,9,5)
    if(pillars){
      const peak=(cx:number,cz:number,r:number)=>1-ramp(.62,r,Math.hypot(x-cx+.13*grit,z-cz+.16*flutes))
      const amount=max(14.7*peak(pillarX,pillarZ,1.57)**.32,9.2*peak(-18.6,6.55,1.27)**.43,
        11.3*peak(-24.2,4.5,1.78)**.41)
      const apron=max(0,5.5-.75*Math.hypot((x+22)*.5,z-5))
      y=mix(y,min(top,7.4+.45*warp+apron+amount),pillars)
    }
    // 靠崖式窑洞所在的小平台和后壁，建筑按同一地面高程放置。
    const yard=box(x,-55,-37,6.7)*box(z,-3,7,5)
    if(yard){
      const ledge=20+(.035*warp-.024*z)*ramp(1,6,abs(z))
      y=mix(y,mix(top,ledge,ramp(-2.9,-.58,z+.16*flutes)),yard)
    }
    // 顺等高线的坡改梯，梯面较平，田坎承接高差。
    const terrace=box(x+1.1*warp,31,66,10)*box(z+1.6*broad,20,46,7)
    if(terrace){
      const contours=31-(z-15)*.582+2.12*cos(x*.165+z*.067)+1.17*broad+.10*warp
      y=mix(y,min(top,contours),terrace)
    }
    // 坝顶横跨沟道，坝肩接入原沟坡。淤积面仅延伸到上游坝坡。
    const side=1-ramp(6.9,9.4,abs(z-damZ))
    const dam=side*(1-ramp(8.8,11.5,abs(x+22)))
    const damRoof=12.6-max(0,abs(x+22)-.94)*.98
    const silt=ramp(-66,-60,x)*ramp(-21.9,-22.8,x)*ramp(8.5,5.1,abs(z-center))
    const earth=min(top,mix(y,3.3-.025*z,ramp(2.5,1.2,mainGap)*ramp(154,120,abs(z))))
    return {top,original,depth:top-earth,headDepth:max(0,top-head),reach,retreat,terrace,dam,silt,west:western,
      yard,damRoof,fillRoof:10.65+.038*(-22-x)}
  }
}
export type Sample=ReturnType<ReturnType<typeof sampleColumn>>
export function scaling(m:Model){
  const {growth,fall,strength,manage}=processes(m)
  const cut=ramp(.215,.69,m.p)
  const works=m.human?manage:0
  // 保持所有 27 种组合单调有别，避免中雨与强雨被截成相同的终态地形。
  const mod=.712+.216*strength
  const silt=m.human&&m.dam?ramp(.903,.972,m.p):0
  const fillGap=(6.65-23*(1-mod))*(1-silt)
  return {growth,fall,cut,mod,head:headFront(m.p),
    dam:m.human&&m.dam?ramp(.868,.9,m.p):0,
    silt,fillGap,
    terrace:m.terrace?works:0,works}
}
export type Scale=ReturnType<typeof scaling>
export function elevation(a:Sample,s:Scale) {
  const start=mix(a.original,a.top,s.growth)
  if(!s.cut)return start
  const amount=s.cut*mix(s.mod,1,a.yard)
  const head=a.headDepth*ramp(s.head-.06,s.head+.027,a.reach)
  let y=start-amount*max(a.depth+a.retreat*s.fall,head)
  if(a.terrace*s.terrace>0){
    const h=y/1.72,f=floor(h)
    const stair=(f+.44+ramp(.78,.99,h-f)*.91+(h-f)*.09)*1.72
    y=mix(y,stair,a.terrace*s.terrace)
  }
  if(a.silt*s.silt>0)y+=max(0,a.fillRoof-s.fillGap-y)*a.silt
  if(a.dam*s.dam>0)y+=max(0,a.damRoof-y)*a.dam*s.dam
  return y
}
