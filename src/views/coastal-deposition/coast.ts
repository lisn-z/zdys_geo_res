/** 平面上 x 沿岸向右、z 指向外海。时间是相对进度，长度和高程为教学模型单位。 */
export type Conditions = { supply: number; angle: number; tide: number }
export const defaults: Conditions = { supply: 1, angle: 2, tide: 1 }
export const fields = [
  { key: 'supply', title: '来沙量', options: ['少','中','多'], note: '控制补给海滩、湾口与岛后的泥沙量。' },
  { key: 'angle', title: '波浪入射', options: ['正向','小角度','较斜'], note: '相对岸线法线，改变沿岸输沙分量。' },
  { key: 'tide', title: '观察潮位', options: ['低潮','中潮','高潮'], note: '只改变水面高度，观察哪些滩面出露。' },
] as const
export const describe = (c: Conditions) => '来沙' + fields[0].options[c.supply] + ' · ' + fields[1].options[c.angle] + ' · ' + fields[2].options[c.tide]
export const clamp = (x:number) => Math.max(0,Math.min(1,x))
export function ramp(a:number,b:number,n:number) {
  const t=clamp((n-a)/(b-a))
  return t*t*(3-2*t)
}
const {sin,cos,abs,max,min,exp,hypot}=Math
function bell(x:number) { return exp(-x*x) }
export function shore(x:number) {
  return -5+2*sin(x*.14)+.62*sin(.57*x)
    +18*bell((x+47)/12)-7*bell((x+24)/9)
    +15.5*bell((x+5)/6)-12*(1-ramp(4,15,abs(x-11)))+2*bell((x-16)/3)
    +16*bell((x-27)/7)+5*bell((x-47)/11)
    +17*bell((x-77)/12)+17*bell((x+89)/13)+5*sin(.132*x)*ramp(60,80,abs(x))
}
export function barZ(x:number) {return 7.25+3.1*sin((x+6)*.091)+1.2*cos(.25*x)+.16*sin(x*.65)}
// 沙滩外、与岸线大致平行的水下沙坝，和横跨海湾的湾口沙坝分开计算。
export function offshoreZ(x:number) {return 9.5+.46*(x+61)+.069*(x+61)**2+.19*sin(.94*x)}
export function creekX(z:number){return -25-2.1*cos(.51*z)-1.1*sin(.94*z)}
export function linkX(z:number) {return 45-2.2*sin(z*.142)+.52*cos(z*.38)}
export function spit(t:number):[number,number] {
  return [-51+37*t+2.2*sin(3.14*t), 9+9.6*sin(2.51*t)-6.4*ramp(.80,1.04,t)+.6*sin(t*8)]
}
export function state(progress:number,c:Conditions) {
  const supply=[.54,1,1.25][c.supply]!
  const drift=[0,.56,1][c.angle]!
  const tide=[-.56,0,.55][c.tide]!
  return {
    tide,drift,progress,
    ...deposits(progress,supply,drift),
    // 固定时间窗而非上一渲染帧，倒拖和跳转时也能还原同一段新沉积。
    earlier:deposits(max(0,progress-.075),supply,drift),
  }
}
function deposits(progress:number,supply:number,drift:number) {
  // 供沙和沿岸漂移共同决定纵向延伸。岛后波影区仍可接受两侧绕射波送来的沙。
  return {
    beach:clamp((.34+.66*ramp(0,.54,progress))*supply*(1.07-.12*drift)),
    gravel:clamp(supply*(.12+.88*ramp(0,.49,progress))),
    offshore:clamp(supply*ramp(.015,.59,progress)),
    mouth:min(1.08,1.07*supply*drift*ramp(.19,.87,progress)),
    tongue:min(1.04,supply*drift*ramp(.095,.725,progress)),
    link:clamp(supply*ramp(.28,.925,progress)),
    mud:clamp(supply*ramp(.07,.96,progress)),
  }
}
export type CoastState=ReturnType<typeof state>

// 与 terrain.ts 的网格及对角线方向相同。只遍历湾口和岛后两小块，
// 沙脊在偏离中心线的位置接岸时也能按实际水陆分布判定。
export const dx=.5,dz=.375
export function crossing(x0:number,z0:number,cols:number,rows:number,acrossX:boolean){
  const size=cols*rows
  const samples=Array.from({length:size},(_,i)=>survey(x0+i%cols*dx,z0+Math.floor(i/cols)*dz))
  const seen=new Uint8Array(size),queue=new Int32Array(size)
  return (s:CoastState)=>{
    seen.fill(0)
    let count=0
    function visit(i:number){
      if(seen[i])return
      seen[i]=1
      if(height(samples[i]!,s)>s.tide)queue[count++]=i
    }
    if(acrossX){for(let i=0;i<size;i+=cols)visit(i)}
    else {for(let i=0;i<cols;i++)visit(i)}
    for(let j=0;j<count;j++){
      const i=queue[j]!,col=i%cols
      if(acrossX?col===cols-1:i>=size-cols)return true
      if(i>=cols)visit(i-cols)
      if(i<size-cols)visit(i+cols)
      if(col>0){visit(i-1);if(i<size-cols)visit(i+cols-1)}
      if(col<cols-1){visit(i+1);if(i>=cols)visit(i-cols+1)}
    }
    return false
  }
}
const path=Array.from({length:61},(_,i)=>spit(i/60))
// 逐段投影到弯曲沙脊，端点保持圆滑，不按矩形截断沙头。
function closestSpit(x:number,z:number) {
  let best=9999,t=0
  for(let i=0;i<path.length-1;i++){
    const [ax,az]=path[i]!,[bx,bz]=path[i+1]!,dx=bx-ax,dz=bz-az
    const f=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz))
    const d=(x-ax-f*dx)**2+(z-az-f*dz)**2
    if(d<best){best=d;t=(i+f)/60}
  }
  return [Math.sqrt(best),t] as const
}

export function substrate(x:number,z:number) {
  const inland=shore(x)-z
  const d=inland+(-z-5-inland)*ramp(18,59,-z)
  const nx=x+.9*sin(z*.57)+.28*cos(z*1.4)
  const nz=z+.8*sin(x*.81)+.2*cos(x*1.6)
  const ridges=sin(.123*nx+.071*nz)+.65*sin(.27*nz-.084*nx)+.37*cos(.32*nx+.34*nz)
  const crags=.57*sin(nx*.84+nz*.81)+.32*cos(.67*nz-1.12*nx)+.17*sin(2.47*nz+nx)
  const hills=ramp(4,29,d)*(3.9+2.7*ridges+crags)+ramp(23,85,d)*(16+8*sin(.055*nx+.062*nz)+6*cos(.071*nx-.095*nz))
  const head=bell((x+5)/5.6)+bell((x-27)/7.2)+.78*bell((x+47)/6.5)
  const shelf= (d>=0?min(5,d*.217)+max(-d*.12,hills)+head*ramp(.3,10,d)*(3.4+ridges+crags)
    : max(-12,d*.173)) + (.075*sin(nx*.75+nz*.34)+.048*cos(nz*1.21+nx*.39))
  const island=hypot((x-45+.38*sin(z*1.12))*.91,(z-24+.47*cos(x*.8))*1.02)
  const rock=5.6-.41*island-3.92*ramp(2,9.2,island)+ramp(1.4,6,island)*(.59*ridges+crags*.56)
  return max(shelf,rock-max(0,island-9)*.38)
}

/** 重的地形和距离计算仅初始化一次，动态高度用同一函数驱动网格、剖面和标签。 */
export function survey(x:number,z:number) {
  const d=shore(x)-z,base=substrate(x,z)
  const [spitD,spitT] = x>-58&&x<-6&&z>-1&&z<28?closestSpit(x,z):[100,0]
  const ripple=.05*sin(x*.87+z*.48)+.024*cos(z*1.45-x*.37)
  const spitY=1.13+.18*cos(spitT*11)-(.055+.057*spitT)*spitD**2-.1*spitD+ripple
  const barT=(x+6)/34
  const barD=hypot(z-barZ(x),max(-x-6,x-28,0))
  const barY=.98+.16*sin(x*.45)-(.112+.028*sin(x*.31))*barD**2-.09*barD+ripple
  const linkD=hypot(x-linkX(z),max(-z-2,z-23,0))
  const linkY=.8-.27*ramp(3,11,z)+.24*ramp(12,19,z)-(.068+.055*bell((z-9)/5))*linkD**2-.094*linkD+ripple
  const mud=1-ramp(.56,1.1,hypot((x+25)/14.6,(z+5)/14))
  const creek=x-creekX(z)
  const runnel=min(abs(creek),.89*abs(x+28-z*.56+sin(.74*z)*1.6)+2*ramp(-1,3,z),abs(x+21+.41*z+.84*cos(z))+2*ramp(0,3,z))
  const mudY=.23-.047*(z+7)-1.05*bell(runnel/1.13)+ripple
  const shelter=max(ramp(30,42,x)*ramp(59,48,x)*ramp(22,13,z),ramp(-14,-2,x)*ramp(32,24,x)*ramp(10,3,z),mud)
  const beach=bell((x+61)/10.5)*bell((d+1.3)/4.1)
  // 上冲在高滩形成微隆的滩肩，向海侧坡度较大。两端逐渐过渡到砂质滩。
  const gravelMask=ramp(-79,-74,x)*ramp(-65,-70,x)
  const gravel=gravelMask*(.88*bell((d-.28)/1.94)+.32*bell((d+1.36)/2.34))
  const shoal=ramp(-73,-66,x)*ramp(-50,-57,x)
  const offshore=shoal*max(0,-.36+ripple-base)*bell((z-offshoreZ(x))/(2.06+.18*sin(x)))
  const swash=ramp(-80,-74,x)*ramp(-51,-56,x)*ramp(.8,-.2,d)*ramp(-8,-5.6,d)
  return { base,beach,gravel,gravelMask,offshore,swash,spitT,spitY,barT,barY,linkY,linkT:(z+1)/20,mud,mudY,shelter }
}
export type Sample=ReturnType<typeof survey>
export function height(a:Sample,s:ReturnType<typeof deposits>) {
  let y=a.base+a.beach*s.beach*1.13+a.gravel*s.gravel+a.offshore*s.offshore
  if(a.mud>0)y=max(y,y+(a.mudY-y)*a.mud*s.mud)
  // 从浅海底逐渐淤高，未出水时可从水色看到沙脊。连岛沙洲两侧向波影区中段靠拢。
  if(s.tongue>0)y+=ramp(0,.05,s.tongue)*max(0,a.spitY-105*max(0,a.spitT-s.tongue+.05)**2-.52*(1-s.tongue)-y)
  if(s.mouth>0)y+=ramp(0,.05,s.mouth)*max(0,a.barY-92*max(0,a.barT-s.mouth+.07)**2-.38*(1-s.mouth)-y)
  if(a.linkY>y&&s.link>0)y+=ramp(0,.05,s.link)*max(0,a.linkY-12*max(0,1-s.link-abs(a.linkT-.5)*2)**1.35-.63*(1-s.link)-y)
  return y
}
export const bed=(x:number,z:number,s:CoastState)=>height(survey(x,z),s)
const transect=Array.from({length:121},(_,i)=>survey(10,-22+.38*i))
export const section=(s:CoastState)=>transect.map(a=>height(a,s))
export const crest=(s:CoastState)=>Math.max(...section(s).slice(70,100))-s.tide
