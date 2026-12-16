/** A representative lake-bed pathway, not a compulsory sequence for every yardang. */
export const GENESIS_BASIN={x:-55,z:-110,rx:2400,rz:1900,waterLevel:80}
const clamp=(v:number)=>Math.max(0,Math.min(1,v))
const smooth=(a:number,b:number,v:number)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t)}
/** Upstream → lake interior. The submerged continuation avoids the teaching
 * crack patch, so the later storm can still incise that inherited network. */
export const GENESIS_RIVER=[[-3060,-2610],[-2718,-2358],[-2610,-2016],[-2250,-1872],[-2070,-1557],[-1710,-1404],[-1458,-1107],[-1116,-999],[-630,-630],[-396,-576],[36,-432],[270,-198],[216,72]] as const
const riverCurve=Array.from({length:193},(_,i)=>{
 const s=i/192*(GENESIS_RIVER.length-1),k=Math.min(GENESIS_RIVER.length-2,Math.floor(s)),u=s-k
 const a=GENESIS_RIVER[Math.max(0,k-1)]!,b=GENESIS_RIVER[k]!,c=GENESIS_RIVER[k+1]!,d=GENESIS_RIVER[Math.min(GENESIS_RIVER.length-1,k+2)]!
 const component=(j:0|1)=>.5*((2*b[j])+(-a[j]+c[j])*u+(2*a[j]-5*b[j]+4*c[j]-d[j])*u*u+(-a[j]+3*b[j]-3*c[j]+d[j])*u*u*u)
 return {x:component(0),z:component(1),length:0}
})
for(let i=1;i<riverCurve.length;i++){const a=riverCurve[i-1]!,b=riverCurve[i]!;b.length=a.length+Math.hypot(b.x-a.x,b.z-a.z)}
const riverLength=riverCurve[riverCurve.length-1]!.length
export type IncomingRiverSample={x:number;z:number;t:number;halfWidth:number;level:number;bed:number}
function riverLevels(t:number){const level=112-32*smooth(0,.72,t);return {halfWidth:75+35*smooth(0,.8,t),level,bed:level-5-19*smooth(.60,1,t)}}
export function sampleIncomingRiver(progress:number):IncomingRiverSample{
 const t=clamp(progress),distance=t*riverLength
 let lo=0,hi=riverCurve.length-1
 while(hi-lo>1){const mid=(hi+lo)>>1;if(riverCurve[mid]!.length<=distance)lo=mid;else hi=mid}
 const a=riverCurve[lo]!,b=riverCurve[hi]!,q=clamp((distance-a.length)/Math.max(.001,b.length-a.length))
 return {x:a.x+(b.x-a.x)*q,z:a.z+(b.z-a.z)*q,t,...riverLevels(t)}
}
export function nearestRiverSample(x:number,z:number):IncomingRiverSample&{distance:number}{
 let best=Infinity,bestT=0,bestX=GENESIS_RIVER[0][0] as number,bestZ=GENESIS_RIVER[0][1] as number
 for(let i=1;i<riverCurve.length;i++){
  const a=riverCurve[i-1]!,b=riverCurve[i]!,dx=b.x-a.x,dz=b.z-a.z
  const bx=Math.max(0,Math.min(a.x,b.x)-x,x-Math.max(a.x,b.x)),bz=Math.max(0,Math.min(a.z,b.z)-z,z-Math.max(a.z,b.z))
  if(bx*bx+bz*bz>=best)continue
  const q=clamp(((x-a.x)*dx+(z-a.z)*dz)/Math.max(.001,dx*dx+dz*dz)),px=a.x+dx*q,pz=a.z+dz*q,d=(x-px)**2+(z-pz)**2
  if(d<best){best=d;bestX=px;bestZ=pz;bestT=(a.length+q*(b.length-a.length))/riverLength}
 }
 return {x:bestX,z:bestZ,t:bestT,distance:Math.sqrt(best),...riverLevels(bestT)}
}
export type FormationTimeline={progress:number;stage:number;deposition:number;drying:number;cracks:number;runoff:number;wind:number;thermal:number;collapse:number;waterLevel:number}
export function formationTimeline(progress:number):FormationTimeline{
 const p=clamp(progress),drying=smooth(.18,.32,p)
 return {progress:p,stage:p<.18?0:p<.34?1:p<.50?2:p<.80?3:4,deposition:smooth(0,.18,p),drying,cracks:smooth(.22,.34,p),runoff:smooth(.34,.365,p)*(1-smooth(.475,.51,p)),wind:smooth(.50,.88,p),thermal:smooth(.80,.90,p),collapse:smooth(.84,.90,p),waterLevel:80-25*drying}
}
export const FORMATION_STAGES=[
 {p:0,short:'河湖沉积',title:'砂与黏土在湖盆中逐层沉积',text:'河流把细砂和黏土带入湖盆，水流减缓，颗粒逐渐沉降。沉积逐层累积，形成抗蚀性不同、近水平的地层；本课展示一种河湖相背景。'},
 {p:.18,short:'退水开裂',title:'水位下降，沉积面出露并开裂',text:'水位逐渐下降，湿润沉积面露出。干燥收缩等过程使原有细缝显露、张开，给后续流水和风的侵蚀提供薄弱部位。'},
 {p:.34,short:'流水初切',title:'暴雨沿裂隙集中，初沟分割台地',text:'偶发暴雨的径流沿低处和裂隙汇集，冲刷、搬运沉积物。沟槽逐渐加深，相邻较高地面相对保留；沟谷也会影响后续风蚀。'},
 {p:.50,short:'定向风蚀',title:'定向风吹蚀、磨蚀，垄槽逐渐显现',text:'地表出露后，风搬走松散颗粒，挟沙气流持续磨蚀。较易蚀的部位降低，较耐蚀岩体残留为顺风延伸的垄脊。风与流水在自然界可交替、反复作用。'},
 {p:.80,short:'风化崩塌',title:'冷暖交替松动岩体，重力促使局部崩塌',text:'昼夜冷暖变化示意反复胀缩，裂隙发展、岩体松动；已有陡壁局部失稳后，岩块在重力下掉落。风化可贯穿出露后的过程，不只发生在最后一步。'},
] as const

type Point=[number,number]
const trunk:Point[]=[[-77,-126],[-72,-118],[-73,-109],[-66,-105],[-67,-97],[-58,-93],[-56,-85],[-48,-80],[-50,-71],[-42,-64],[-43,-56],[-35,-20],[-20,30],[5,80],[35,145],[42,215],[75,285]]
export const EARLY_CHANNELS:Point[][]=[trunk,[[-165,-165],[-135,-125],[-98,-92],[-86,-97],[-78,-103],...trunk.slice(3)],[[-10,-150],[-12,-110],[-21,-82],[-29,-88],[-36,-91],[-45,-89],...trunk.slice(6)]]
const trunkLevels:number[]=[62]
for(let i=1;i<trunk.length;i++)trunkLevels.push(trunkLevels[i-1]!-Math.hypot(trunk[i]![0]-trunk[i-1]![0],trunk[i]![1]-trunk[i-1]![1])*.045)
const channelSegments=EARLY_CHANNELS.flatMap(route=>{
 const levels=route.map(p=>{const i=trunk.findIndex(t=>t[0]===p[0]&&t[1]===p[1]);return i<0?NaN:trunkLevels[i]!})
 for(let i=route.length-2;i>=0;i--)if(!Number.isFinite(levels[i]))levels[i]=levels[i+1]!+Math.hypot(route[i+1]![0]-route[i]![0],route[i+1]![1]-route[i]![1])*.045
 return route.slice(1).map((b,i)=>({a:route[i]!,b,ya:levels[i]!,yb:levels[i+1]!}))
})
/** The same inherited branches guide the actual incision and the water tracer. */
export function earlyChannelSample(x:number,z:number){
 let distance=Infinity,bed=0
 for(const s of channelSegments){const dx=s.b[0]-s.a[0],dz=s.b[1]-s.a[1],q=clamp(((x-s.a[0])*dx+(z-s.a[1])*dz)/(dx*dx+dz*dz)),d=Math.hypot(x-s.a[0]-q*dx,z-s.a[1]-q*dz);if(d<distance){distance=d;bed=s.ya+(s.yb-s.ya)*q}}
 return {distance,bed}
}
export function basinShape(x:number,z:number){
 const r=Math.hypot((x-GENESIS_BASIN.x)/GENESIS_BASIN.rx,(z-GENESIS_BASIN.z)/GENESIS_BASIN.rz),edge=r*(1+.045*Math.sin(x*.018)+.035*Math.sin(z*.014))
 // Broad, irregular upland shoulder rather than a narrow enclosing berm.
 // This early palaeolake relief is removed continuously during later erosion.
 return {inside:1-smooth(.66,.96,edge),rim:48*smooth(.52,1.02,edge)*(1-smooth(1.1,3.3,edge))}
}
