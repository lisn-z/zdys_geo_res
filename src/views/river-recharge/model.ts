import type {Focus,Source,VisualState} from './visual'

export const sources=['rain','snow','ice','lake','ground'] as const
export type Settings={temp:number;precip:number;active:Record<Source,boolean>}
export const baseline=():Settings=>({temp:0,precip:100,active:{rain:true,snow:true,ice:true,lake:true,ground:true}})
export const names:Record<Source,string>={rain:'雨水',snow:'季节性积雪融水',ice:'冰川融水',lake:'河湖交换',ground:'地下水'}
export const colors:Record<Source,string>={rain:'#117bbc',snow:'#239fa9',ice:'#506bd3',lake:'#b77524',ground:'#967257'}
export const visits:Record<Source,number>={rain:7,snow:4,ice:8,lake:10,ground:1}
const temperatures=[-9,-5,1,9,14,19,23,21,16,9,1,-6]
const rainfall=[25,32,38,48,55,95,166,124,64,42,29,25]
export interface Sample extends Record<Source,number>{
  month:number;temperature:number;precip:number;cover:number;liquid:number;recharge:number;flow:number;volume:number;runoff:number
}
const clamp=(x:number)=>Math.max(0,Math.min(1,x))
// 将湖泊活蓄量换算为与河流可比的相对水位指标。两者共用一条示意水位曲线。
const lakeFactor=.62
const flowScale=190
// 假想北半球流域约 2592 km²。按等长的 30 日教学月计算，1 mm 水深对应月均流量 1 m³/s。
// 积雪先存后融，地下水用线性蓄水库近似，冰川消融取自多年冰储量，不能外推为长期趋势。
// 开关仅移除相应入河路径，避免把同一份水同时计入直接径流与地下径流。
export function hydrograph(settings:Settings):Sample[]{
  const {temp,precip,active}=settings
  let pack=0,aquifer=0,lakeStore=0
  const series:Sample[]=[]
  // 循环到年初、年末蓄量基本相同，便于比较不同条件下的一般年份。
  for(let year=0;year<16;year++)for(let i=0;i<12;i++){
    const temperature=temperatures[i]!+temp
    const total=rainfall[i]!*precip/100
    const liquid=total*clamp((temperature+2)/6)
    pack+=total-liquid
    const thaw=Math.min(pack,Math.max(0,temperature)*8.8)
    const cover=pack-.45*thaw
    pack-=thaw
    const recharge=.18*(liquid+thaw)
    const base=aquifer*.18
    aquifer+=recharge-base
    const rain=active.rain?.52*liquid:0
    const snow=active.snow?.63*thaw:0
    const ice=active.ice?Math.max(0,temperature-12)*1.98:0
    const ground=active.ground?base:0
    const runoff=rain+snow+ice+ground
    // 连通的旁侧湖泊。入湖为负，退水期回补为正；先比较水位再限流，不能排出超过蓄量的水。
    const lake=active.lake?Math.max(-runoff,Math.min(lakeStore,.37*(lakeStore*lakeFactor-runoff))):0
    lakeStore-=lake
    if(year===15)series.push({month:i+1,temperature,precip:total,liquid,recharge,cover,flow:runoff+lake,volume:lakeStore,runoff,rain,snow,ice,ground,lake})
  }
  return series
}

export function atMonth(series:Sample[],month:number){
  const k=Math.max(0,Math.min(11,month-1)),i=Math.floor(k)
  const a=series[i]!,b=series[Math.min(11,i+1)]!
  const value={...a}
  for(const key of Object.keys(a) as (keyof Sample)[])value[key]=a[key]+(b[key]-a[key])*(k-i)
  return value
}

export function visual(sample:Sample,focus:Focus,motion:boolean):VisualState{
  const s=sample
  // 面板保留一位小数。低于显示精度的微小交换量不再绘制方向箭头。
  const flux=(value:number,scale:number)=>value<.05?0:clamp(value/scale)
  return {month:s.month,temperature:s.temperature,precipitation:clamp(s.liquid/195),infiltration:clamp(s.recharge/36),
    snowfall:clamp((s.precip-s.liquid)/55),
    rain:flux(s.rain,98),melt:flux(s.snow,57),snow:clamp(s.cover/128),
    ground:flux(s.ground,18),ice:flux(s.ice,25),lake:Math.sign(s.lake)*flux(Math.abs(s.lake),26),
    storage:clamp(s.volume*lakeFactor/flowScale),discharge:flux(s.flow,flowScale),focus,motion}
}

export function message(s:Sample,focus:Focus,active:Settings['active']){
  if(focus!=='all'&&!active[focus])return [names[focus]+'路径已关闭','这条路径不计入河流流量。重新开启后，再比较同月的流量。']
  if(focus==='lake'){
    if(s.flow<.05&&s.runoff<.05&&s.volume<.05)return ['湖泊没有可回补的蓄水','模型中的湖泊只调节前期来水。保留河湖交换，再开启一种补给，观察蓄水与回补。']
    if(Math.abs(s.lake)<.05)return ['河湖交换接近平衡','水位差很小时交换减弱。拖动月份，找出流向改变的时段。']
    return s.lake<0?['河水正在流入湖泊','河水位较高，一部分来水暂存在湖中，下游流量比入湖前小。']:['湖泊正在补给河流','河流水位回落后，湖水位相对较高。湖水流回河道，使下游退水变慢。']
  }
  if(focus==='ground')return [s.liquid>.05?'下渗的水去了哪里？':'少雨时为什么还有河水？','水沿孔隙下渗并储存在地下。这里地下水位高于河水位，地下水缓慢流入河道。']
  if(focus==='snow')return s.snow>=.05?['升温带来融雪径流','前期积雪逐渐融化。积雪耗尽后，即使继续升温，融雪量也会减小。']:s.cover>=.05?['积雪暂时储水','山坡上的积雪暂未明显融化。调到春季，观察积雪范围和河流量。']:['季节性积雪很少','山坡上几乎没有积雪可融。高海拔冰川在暖季仍可能继续消融。']
  if(focus==='ice')return s.ice>.05?['高山冰川消融','高海拔冰川在暖季消融，融水顺沟谷入河。冰体来自多年积累。']:['高处气温仍然偏低','高山比谷地冷。这里的冰川消融很弱，试着调到盛夏。']
  if(focus==='rain')return s.rain>.05?['雨水沿坡面汇流','部分降雨沿坡面汇入支流，再进入干流。另一部分会下渗或蒸发。']:['液态降水很少','气温低时，降水多以雪的形式储存在山坡，未立即形成雨水径流。']
  if(s.flow<.05)return ['观测断面断流','当前入河量接近零。试着恢复地下水或其他有水的补给路径。']
  if(s.lake>Math.max(s.rain,s.ice,s.ground,s.snow))return ['湖泊在释放蓄水','前期存入湖泊的水逐渐回流。本月湖泊回补量高于其他单项补给。']
  if(s.ice>Math.max(s.rain,s.snow,s.ground))return ['高山融冰补给为主','高处多年积累的冰在暖季消融。比较冬季和夏季，观察融水量怎样随气温变化。']
  if(s.snow>Math.max(s.rain,s.ice,s.ground))return [s.month>=3&&s.month<6?'春季的水从哪里来？':'积雪正在消融','山坡积雪融化，融雪补给最多。调到其他月份，看看主要水源怎样改变。']
  if(s.rain>Math.max(s.ice,s.ground))return ['雨水汇入干流','这段时间雨水直接补给最多。对比同月的其他水源，看看谁会放大或削弱洪峰。']
  return s.ground>.05?['地下水持续补给','地下含水层缓慢释放前期储存的水，使河流量的季节变化趋缓。']:['多条路径汇流','比较同月各条路径的流量，再调节气温和降水，找出流量峰出现的月份。']
}
