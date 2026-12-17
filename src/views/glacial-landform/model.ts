export type Mode = 'landform' | 'climate'
export type View = 'overview' | 'head' | 'valley' | 'terminus' | 'top' | 'section' | 'moraineLake'
export type Motion = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down'
export interface Conditions { temperature: number; snowfall: number }
export interface State { erosion: number; deposit: number; ice: number }
// Visual weather shows relative supply, not a real-time accumulation rate.
// Temperature and snowfall remain independent controls in the experiment.
export function snowfallAmount(mode:Mode,p:number,c:Conditions){
  if(mode==='climate')return .18+(Math.max(60,Math.min(140,c.snowfall))-60)/80*.76
  const t=Math.max(0,Math.min(1,p))
  return .86-.48*smooth(.12,.45,t)-.25*smooth(.72,.96,t)
}
export const DEFAULTS: Conditions = { temperature: 0, snowfall: 100 }
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** Blend intersecting erosion surfaces without a sharp min() crease. Only removes rock. */
export function smoothCut(a:number,b:number,width:number){const blend=Math.max(0,width-Math.abs(a-b))/width;return Math.min(a,b)-blend*blend*width*.25}
export function smooth(a: number, b: number, v: number) { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
export function hash(x: number, z: number) { let n = Math.imul(x, 374761393) + Math.imul(z, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295 }
export function noise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), u = smooth(0, 1, x - ix), v = smooth(0, 1, z - iz)
  return mix(mix(hash(ix, iz), hash(ix + 1, iz), u), mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v)
}
export function fbm(x: number, z: number) { return noise(x, z) * .54 + noise(x * 2.03 + 17, z * 2.03) * .27 + noise(x * 4.09, z * 4.09 + 8) * .13 + noise(x * 8.17, z * 8.17) * .06 }
export const center = (z: number) => 145 * Math.sin((z + 180) / 830) + 60 * Math.sin(z / 470)
export const floor = (z: number) => 160 + (1800 - clamp(z, -6500, 3300)) * .175
export const retreatSnow = (s:State) => smooth(.78,1,s.erosion)*(1-smooth(.12,.80,s.ice))
export const HEAD = -3500, MAX_FRONT = 1590, SECTION_Z = -1080
const peaks: [number, number, number, number, number][] = [
  [-1080,-2800,1490,1150,1750],[610,-4080,1900,1220,1630],[-1330,-1050,1280,1280,1700],
  [1170,-1280,1340,1050,1600],[-1100,1050,780,1250,1100],[1230,850,660,1200,1250],
  [-2700,-4100,1840,1550,1900],[2530,-4200,1970,1680,1900],[90,-4850,2180,1800,1450],
  [-3700,-1400,1430,1800,2100],[3450,-1700,1630,1800,2200],[-2200,2600,690,1700,1300],
  [2700,2700,800,1800,1500],[-1300,-6400,2000,1800,1300],[2900,-6400,2200,1800,1500],
]
export const cirques = [
  { x: center(-3300), z: -3300, rx: 620, rz: 670, base: 1005 },
  { x: 1130, z: -3320, rx: 600, rz: 670, base: 1160 },
  { x: -1160, z: -2380, rx: 390, rz: 450, base: 1300 },
  { x: 620, z: -4750, rx: 650, rz: 620, base: 1660 },
]
export const SOURCE=cirques[0]!
// Resistant bedrock remnants, aligned with the former down-valley ice flow (+z).
// They are part of the eroded bed, never separate boulders placed on top of it.
export const roches = [
  {x:center(180)-110,z:180,width:114,stoss:340,lee:90,height:96},
  {x:center(550)+150,z:550,width:75,stoss:225,lee:68,height:64},
  {x:center(850)-100,z:850,width:63,stoss:180,lee:53,height:49},
]
export const ROCHE=roches[0]!
export function rocheRelief(x:number,z:number){
  let relief=0
  for(const r of roches){
    const dx=(x-r.x)/r.width,dz=z-r.z
    if(Math.abs(dx)>=1||dz < -r.stoss||dz>r.lee)continue
    const longitudinal=dz<0?smooth(-r.stoss,0,dz):1-smooth(0,r.lee,dz)
    const shape=Math.pow(1-dx*dx,1.2)*longitudinal
    // Shallow grooves on the abraded stoss, rough steps on the plucked lee.
    const groove=Math.pow(.5+.5*Math.sin((x-r.x)*.43+Math.sin(z*.009)*.15),18)*.65*(1-smooth(-25,5,dz))
    const steps=dz>0?(noise(x/18,z/11)-.5)*9*smooth(0,24,dz):0
    relief=Math.max(relief,Math.max(0,(r.height-groove+steps)*shape))
  }
  return relief
}
export const HANGING={x:-775,z:-1990,mainZ:-1800}
export const TARN={x:SOURCE.x+25,z:-3240,rx:520,rz:570,bottom:942,level:1024}
/** One overdeepened bowl, with an uneven bedrock shore and a continuous lip.
 * Do not union a round hollow with the lower trough: that leaves two lobes. */
export function tarnRadius(x:number,z:number){
  const dz=z-TARN.z,dx=x-TARN.x+34*Math.sin(dz/240)
  const a=Math.atan2(dz/TARN.rz,dx/TARN.rx)
  return Math.hypot(dx/TARN.rx,dz/TARN.rz)*(1+.045*Math.sin(a*5+.7)+.022*Math.sin(a*9-1.1))
}
/** Exposed parts of the overdeepened basin can fill during retreat. Snow and
 * remnant ice at the head of the cirque need not disappear first. The water
 * surface is also clipped against local physical ice, not the display switch. */
export function tarnFill(s:State){return smooth(.88,1,s.erosion)*(1-smooth(.055,.25,s.ice))}
export function tarnLevel(s:State){return mix(TARN.bottom,TARN.level,tarnFill(s))}
export const MORAINE_LAKE={x:center(1300),z:1300,bottom:95,level:166}
// A bedrock basin exists before inundation. End-moraine sediment dams its outlet.
export function moraineLakeFill(s:State){return smooth(.85,1,s.erosion)*smooth(.65,1,s.deposit)*(1-smooth(.62,.98,s.ice))}
export function moraineLakeLevel(s:State){return mix(MORAINE_LAKE.bottom,MORAINE_LAKE.level,moraineLakeFill(s))}
export function branch(x: number, z: number, side: number) {
  const ax = side < 0 ? -1160 : 1130, az = side < 0 ? -2380 : -3320
  const bz = side < 0 ? -1360 : -2090, bx = center(bz)
  const dx = bx - ax, dz = bz - az, along = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz),t=clamp(along)
  const px = ax + dx * t, pz = az + dz * t
  return { t, along, endZ:bz, d: Math.hypot(x - px, z - pz), x: px, z: pz, base: mix(side < 0 ? 1300 : 1160, floor(bz) - 45, t) }
}
// Wind-cut buttresses on the flanks and a second range beyond the watershed.
// The centre of every cirque, the trunk, and all lake beds keep their analytic profiles.
function highRange(x:number,z:number,d:number) {
  const outer=smooth(2550,5200,Math.max(Math.abs(x),-z-2300,z-1500))
  const rock=smooth(540,1340,d)
  if(outer+rock===0)return 0
  const u=x+510*(noise(x/1020,z/810)-.5)+135*(noise(x/320,z/330)-.5)
  const v=z+330*(noise(z/730,x/860)-.5)
  const rib=1-Math.abs(noise(u/600,v/950)*2-1)
  const crag=1-Math.abs(noise(u/210+15,v/370)*2-1)
  const crown=1-Math.abs(noise((u+.43*v)/2100,v/1680)*2-1)
  const folds=(rib-.45)*290+(crag-.48)*118+(noise(u/90,v/130)-.5)*82
  const range=215+1130*crown*crown+380*rib*crag
  return rock*folds+outer*(range+folds*.56)
}
/** One continuous bed; ice, labels, debris, cross sections and collisions all sample it. */
export function bedPair(x: number, z: number): [number, number, number] {
  let mountain = 0
  for (const [px,pz,h,rx,rz] of peaks) {
    if(Math.abs(x-px)>rx*1.09||Math.abs(z-pz)>rz*1.09)continue
    const r = Math.hypot((x-px)/rx,(z-pz)/rz)
    const jag = .92 + .15 * noise(x / 210 + px, z / 270 + pz)
    mountain = Math.max(mountain, h * Math.pow(Math.max(0, 1 - r * jag), .83))
  }
  const rough = (fbm(x / 270, z / 270) - .48) * 170 + (noise(x / 34, z / 34) - .5) * 17
  const d = Math.abs(x - center(z)),lower=1-smooth(1850,2550,z)
  const relief=highRange(x,z,d)
  const base = floor(z) + 140 + mountain + rough + relief
  if(Math.abs(x)>2180||z< -5800||z>2550)return [base,base,0]
  const initialChannel=smooth(-3440,-3100,z)*lower,finalChannel=smooth(-3360,-3020,z)*lower
  const initialFloor=floor(z)+80+(SOURCE.base+190-floor(SOURCE.z)-80)*(1-smooth(SOURCE.z,-2700,z))
  let initial = mix(base, smoothCut(base, initialFloor + 1250 * Math.pow(d / 850, 1.05) + rough * .25,100), initialChannel)
  // The initial transverse profile is a river-cut V valley. Join its
  // shoulders smoothly into the surrounding mountain ridges.
  initial=mix(initial,initialFloor+1250*Math.pow(d/850,1.05)+rough*.1,initialChannel*(1-smooth(700,1050,d)))
  const lip=190*Math.exp(-Math.pow((z+2740)/180,2))*(1-smooth(450,720,d))
  // A broad floor rolls gradually into the steep valley sides. The old high
  // exponent plus hard minimum produced flat walls meeting the floor at a crease.
  const shoulder=smooth(368,770,d)
  const trough=floor(z)-65+lip+960*Math.pow(d/800,3.1)+rough*(.035+1.56*shoulder)+relief*shoulder*.52
  let final = mix(base, smoothCut(base,trough,145), finalChannel)
  for (const c of cirques) {
    const r = Math.hypot((x-c.x)/c.rx,(z-c.z)/c.rz)
    if(r<1.5){
      initial=smoothCut(initial,c.base+190+900*Math.pow(r,1.9)+rough*.09,40)
      final=smoothCut(final,c.base+65*r*r+1500*Math.pow(smooth(.46,1.25,r),1.7)+rough*(.045+1.56*smooth(.68,1.12,r)),75)
    }
  }
  for (const side of [-1,1]) {
    const b = branch(x,z,side)
    if (b.d < 490&&b.along>-.16&&b.along<1.20) {
      const join=(1-smooth(280,490,b.d))*smooth(-.16,.04,b.along)*(1-smooth(.92,1.20,b.along))
      initial=mix(initial,smoothCut(initial,b.base+190+750*Math.pow(b.d/350,1.1)+rough*.07,65),join)
      // The smaller tributary excavates less deeply. The main trough still
      // cuts its mouth, leaving a hanging valley with a real bedrock step.
      const retainedFloor=side<0?160*smooth(.08,.72,b.t):0
      const branchFloor=b.base+retainedFloor+650*Math.pow(b.d/380,2.8)+rough*.055
      final=mix(final,smoothCut(final,branchFloor,115),join)
    }
  }
  const basinRadius=tarnRadius(x,z)
  if(basinRadius<1.28){
    const bowl=TARN.bottom+68*basinRadius**2+280*basinRadius**4+rough*.05
    final=mix(final,bowl,1-smooth(.79,1.28,basinRadius))
  }
  // Three retreating headwalls leave a pointed, three-sided residual summit.
  // This cuts the existing mountain; it does not grow a separate peak mesh.
  const hx=x-610,hz=z+4040,hr=Math.hypot(hx,hz)
  const peakCap=2570-Math.max(.94*hx+.52*hz,-.94*hx+.52*hz,-.98*hz)+rough*.035
  final=mix(final,Math.min(final,peakCap),1-smooth(560,1000,hr))
  // Overdeepening at the former snout; the downstream end moraine is added below.
  const moraineAxis=MAX_FRONT-.0026*Math.pow(x-center(MAX_FRONT),2)
  final-=74*Math.exp(-Math.pow((z-1280)/300,4))*(1-smooth(250,380,d))*(1-smooth(moraineAxis-150,moraineAxis-70,z))
  final += rocheRelief(x,z)
  final = Math.min(initial, final)
  const lateral = Math.exp(-Math.pow((d-345)/48,2)) * smooth(-1400,-700,z) * (1-smooth(1250,1600,z)) * 31
  const endZ = MAX_FRONT - .0026 * Math.pow(x-center(MAX_FRONT),2)
  const terminal = Math.exp(-Math.pow((z-endZ)/62,2)) * (1-smooth(285,390,Math.abs(x-center(MAX_FRONT)))) * 43
  return [initial,final,lateral+terminal]
}
export function bedHeight(x: number, z: number, s: State) { const [a,b,d] = bedPair(x,z); return mix(a,b,s.erosion)+d*s.deposit }
export function evolution(p: number): State {
  // The tongue retreats while the sheltered upper cirque retains some ice.
  const ice = p < .62 ? smooth(.025,.58,p) : mix(1,.055,smooth(.70,1,p))
  return { erosion: smooth(.16,.81,p), deposit: smooth(.48,.76,p), ice }
}
export const front = (q: number) => HEAD + (MAX_FRONT-HEAD) * Math.pow(clamp(q,0,1.32), .48)
export function sourceMeltFactor(z:number){return .42+1.42*smooth(-3750,-3200,z)}
export function sourceTop(index:number,s:State){
  const c=cirques[index]!,amount=index===0?1:smooth(.025,.16,s.ice)
  // Ablation is stronger toward the lower, exposed end than at the sheltered
  // head. The whole ice surface still lowers as ice amount decreases.
  const melt=index===0?230*(1-Math.sqrt(s.ice))*(sourceMeltFactor(c.z)-1)*smooth(.78,1,s.erosion):0
  return c.base+190*(1-s.erosion)+230*Math.sqrt(s.ice)*amount-melt
}
/** The longitudinal ice surface always descends from the accumulation hollow.
 * Match its head to the snow surface, then blend to the valley's slope. */
export function trunkProfile(z:number,s:State){const a=315*Math.pow(s.ice,.36),head=floor(SOURCE.z)-65+a;return floor(z)-65+a+(sourceTop(0,s)-head)*(1-smooth(SOURCE.z,-2100,z))}
export function sheetHeight(x:number,z:number,s:State,bed=bedHeight(x,z,s)){
  const q=s.ice;if(q<=.00001)return bed-2
  const end=SOURCE.z+(front(q)-SOURCE.z)*smooth(.06,.30,q),a=315*Math.pow(q,.36)
  const d=Math.abs(x-center(z)),width=470+50*Math.sin(z/900)
  let h=bed-2
  // Taper thickness to the actual bed, not a fixed vertical amount. The
  // rounded, gently irregular snout reaches zero before its mesh boundary.
  const snout=end-120*(d/width)**2+26*Math.sin(x*.016+q*3)+12*Math.sin(x*.041)
  if(d<width&&z>=SOURCE.z&&z<snout){
    const envelope=trunkProfile(z,s)-a*(d/width)**2
    const contact=(1-smooth(snout-650,snout,z))*(1-smooth(width-95,width,d))
    h=bed-2+Math.max(0,envelope-bed+2)*contact
    // A thick tongue bridges the overdeepening upstream of the end moraine.
    // Blend back to the actual bed at the margins and the last metres of ice.
    const bridge=smooth(1000,1210,z)*smooth(1430,1485,snout)
      *(1-smooth(snout-99,snout,z))*(1-smooth(175,305,d))
    const sill=35+145*(1-s.erosion)
    h+=Math.max(0,envelope-(a-sill)*(1-contact)-h)*bridge
  }
  for(const side of [-1,1]){
    const b=branch(x,z,side),advance=1.26*smooth(.12,.62,q),w=260*(1-.58*smooth(.65,1,b.t))
    if(b.along<0||b.along>1||b.t>=advance||b.d>=w)continue
    const head=sourceTop(side<0?2:1,s),join=trunkProfile(b.endZ,s)
    const envelope=mix(head,join,b.t)-230*Math.sqrt(q)*(b.d/w)**2
    const contact=(1-smooth(advance-.22,advance,b.t))*(1-smooth(w*.68,w,b.d))
    h=Math.max(h,bed-2+Math.max(0,envelope-bed+2)*contact)
  }
  return h
}
/** Snow fills a hollow below a smooth upper surface; it is never extruded
 * vertically from a steep rock wall. The bed clips this volume at contact. */
export function snowSurface(x:number,z:number,s:State,bed=bedHeight(x,z,s)) {
  if(s.ice<=.00001)return bed-2
  let top=bed-2
  for(let i=0;i<3;i++){
    const c=cirques[i]!,r2=((x-c.x)/c.rx)**2+((z-c.z)/c.rz)**2,amount=i===0?1:smooth(.025,.16,s.ice)
    if(r2<1.4&&amount>0){
      let along=sourceTop(i,s)
      if(i===0){
        if(z>c.z)along=trunkProfile(z,s)
        else along+=230*(1-Math.sqrt(s.ice))*(sourceMeltFactor(c.z)-sourceMeltFactor(z))*smooth(.78,1,s.erosion)
      }
      if(i>0){const b=branch(x,z,i===2?-1:1);along=mix(along,trunkProfile(b.endZ,s),Math.max(0,b.along))}
      top=Math.max(top,bed-2+Math.max(0,along-95*r2-bed+2)*(1-smooth(1.02,1.4,r2)))
    }
  }
  return top
}
export function iceSurface(x:number,z:number,s:State,bed=bedHeight(x,z,s)) {
  const relief=(3+1.4*Math.sin(x*.032+z*.009)+.9*Math.sin(x*.014-z*.026))*(1-smooth(.12,.4,s.ice))*smooth(.8,1,s.erosion)
  return Math.max(bed,Math.max(sheetHeight(x,z,s,bed),snowSurface(x,z,s,bed))-relief)
}
export function iceHeight(x:number,z:number,s:State) { const bed=bedHeight(x,z,s);return Math.max(bed,iceSurface(x,z,s,bed)) }
export const thickness = (x:number,z:number,s:State) => iceHeight(x,z,s)-bedHeight(x,z,s)

/** Conceptual mass-balance experiment, not a calibrated regional forecast.
 * Constant snow supply; warmer air increases ablation. The ablation area
 * scales with volume^(2/3). Geometry responds to volume, never reversed flow.
 */
export function climateSeries(c: Conditions) {
  const result = [1]; let volume = 1
  const accumulation = c.snowfall/100, melt = Math.exp(c.temperature*.24), dt=.1
  for(let i=1;i<=1000;i++) {
    const rate=(v:number)=>.019*(accumulation-melt*Math.pow(Math.max(.001,v),2/3))
    const k1=rate(volume), k2=rate(volume+k1*dt/2), k3=rate(volume+k2*dt/2), k4=rate(volume+k3*dt)
    volume=Math.max(.001,volume+dt*(k1+2*k2+2*k3+k4)/6)
    if(i%10===0)result.push(volume)
  }
  return result
}
export function climateVolume(series: number[], p:number) { const at=clamp(p)*100,i=Math.min(99,Math.floor(at)); return mix(series[i]!,series[i+1]!,at-i) }
export function climateState(series:number[],p:number):State { return {erosion:1,deposit:1,ice:.61*Math.pow(climateVolume(series,p),.7)} }
export function lengthPercent(volume:number) { return 100*Math.pow(volume,.7*.48) }
export function validConditions(value:unknown):value is Conditions {
  if(!value || typeof value!=='object')return false
  const c=value as Conditions
  return Number.isFinite(c.temperature)&&c.temperature>=-2&&c.temperature<=2&&Number.isFinite(c.snowfall)&&c.snowfall>=60&&c.snowfall<=140
}
export function stageAt(p:number,mode:Mode,volume=1,conditions:Conditions=DEFAULTS) {
  if(mode==='climate'){
    const balance=conditions.snowfall/100-Math.exp(conditions.temperature*.24)*Math.pow(Math.max(.001,volume),2/3)
    return {number:'实验',title:balance>.015?'积累超过消融':balance<-.015?'消融超过积累':'冰量基本平衡',text:balance>.015?'积累超过消融时，冰川增厚，末端逐渐向谷地下游推进。':balance<-.015?'消融超过积累时，冰体变薄，末端退向上游；冰体仍沿坡向下流动。':'冰体持续流动，积累与消融相抵时，末端可以大致保持位置。'}
  }
  if(p<.14)return {number:'01',title:'积雪成冰',text:'当多年积雪的积累超过消融，雪层增厚，经压实、再结晶逐渐成冰；达到一定厚度后受重力驱动流动。画面加速概括长期变化。'}
  if(p<.43)return {number:'02',title:'冰川占据山谷',text:'冰体向山谷内延伸，并可携带岩屑向下游搬运。冰底碎屑磨蚀岩床，拔蚀可带走松动岩块；对照横剖面看谷底加深、拓宽。冰面上的岩屑并不直接磨蚀谷底。'}
  if(p<.73)return {number:'03',title:'冰川侵蚀山地',text:'谷底拓宽、谷壁变陡；上游冰斗扩大，相邻冰斗间可留下刃脊，多侧侵蚀可形成角峰。岩屑持续向下游搬运，冰缘消融处可释放碎屑。'}
  return {number:'04',title:'冰退，地貌显露',text:'冰川退缩，U 形谷、悬谷和羊背石露出，谷底仍保留斑块状薄雪和残冰。融水可汇入终碛垄内侧的冰碛湖；上游冰斗凹盆也可蓄水形成冰斗湖。'}
}
export const SOURCES = [
  {title:'美国国家公园管理局：冰川运动机制',note:'冰体变形与底部运动；冰流方向取决于冰面坡降，冰体可越过基岩凸起。',url:'https://www.nps.gov/articles/howglaciersmove.htm'},
  {title:'美国国家公园管理局：侵蚀、搬运与沉积',note:'冰底岩屑磨蚀、基岩拔蚀，以及消融释放碎屑；冰面岩屑与冰底侵蚀分开解释。',url:'https://www.nps.gov/articles/howglacierchangethelandscape.htm'},
  {title:'NSIDC：冰川湖泊的形成',note:'退冰洼地积水、冰坝或有阻水能力的冰碛坝蓄水，均需具备相应条件。',url:'https://nsidc.org/learn/ask-scientist/what-are-glacial-lakes'},
  {title:'美国国家公园管理局：终碛与退缩碛',note:'冰川末端堆积碎屑；冰退后，终碛垄可拦蓄融水。不是每条冰碛垄都会成湖。',url:'https://home.nps.gov/articles/terminalandrecessionalmoraines.htm'},
  {title:'USGS：冰碛堰塞湖的形成与保存',note:'足够高且有阻水能力的冰碛垄、可蓄水的洼地与冰川退缩共同影响成湖。',url:'https://pubs.usgs.gov/pp/1606/report.pdf'},
  {title:'上海高中《地理·选择性必修1 自然地理基础》',note:'第42页：冰斗、刃脊、角峰；第43—44页：搬运与堆积。U 形谷、悬谷、冰斗湖、羊背石与擦痕、冰碛及冰量实验为配套拓展。',url:'https://r1-ndr.ykt.cbern.com.cn/edu_product/esp/assets/416cedfa-fac4-439e-a69c-e74404cf92f2.pkg/pdf.pdf'},
  {title:'美国国家公园管理局：冰川结构与运动',note:'积累、消融、冰川流动与侵蚀、搬运。',url:'https://www.nps.gov/glba/learn/nature/anatomy-of-a-glacier.htm'},
  {title:'美国地质调查局：冰川国家公园地质',note:'冰斗、刃脊、角峰、U 形谷与冰碛。',url:'https://www.usgs.gov/geology-and-ecology-of-national-parks/geology-glacier-national-park'},
  {title:'美国国家公园管理局：冰斗',note:'冰斗的凹地形态，以及冰流受冰面坡度影响。',url:'https://www.nps.gov/articles/cirques.htm'},
  {title:'NASA：退缩冰川与扩展的湖泊',note:'冰川退缩过程中，前方可出现并扩展湖面；成湖不要求冰川及周围积雪全部消失。该资料说明冰湖并存，并不将所有冰前湖都视为冰斗湖。',url:'https://science.nasa.gov/earth/earth-observatory/alaskas-fast-growing-glacial-lakes-153638/'},
  {title:'美国国家公园管理局：刃脊与角峰',note:'相邻冰斗之间的窄脊、多侧冰川侵蚀留下的尖峰。',url:'https://www.nps.gov/articles/nunataksareteshorns.htm'},
  {title:'美国国家公园管理局：侧碛与中碛',note:'支流冰川汇合后，相邻的侧碛形成冰面上的中碛带。',url:'https://www.nps.gov/articles/lateralmedialmoraines.htm'},
  {title:'美国国家公园管理局：U 形谷与悬谷',note:'主、支冰川侵蚀深度不同，冰退后支谷谷底高于主谷。',url:'https://www.nps.gov/articles/ushapedvalleysfjordshangingvalleys.htm'},
  {title:'魁北克自然资源部门：羊背石',note:'迎冰面缓、磨光并常有擦痕；背冰面陡，受拔蚀作用。',url:'https://gq.mines.gouv.qc.ca/quaternaire_en/roche-moutonnee_en/'},
  {title:'美国国家公园管理局：冰川擦痕',note:'冰底夹带的岩屑刻划基岩，与冰体自身的裂隙不同。',url:'https://www.nps.gov/articles/glacialstriations.htm'},
]
