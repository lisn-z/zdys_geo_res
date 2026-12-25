export type Mode = 'ship'|'flood'|'power'|'season'|'town'|'sediment'
export const stations={
  season:['消落','腾库','拦洪','蓄水','补水'],
  town:['沿江','建镇','搬迁','蓄水','新岸'],
  sediment:['来沙','减速','落淤','下泄','冲刷']
}
export const seasonStops=[0,65,106,185,291]
// 从 4 月 1 日起的一个示意水文年。逐日结算库容，流量是该日平均值。
// 水位目标、来水与线性库容关系是教学假设，不能用于调度或预报。
const year=[
  [0,161,8300],[33,156,13900],[65,145,19000],[103,145,36500],
  [107,145,61000],[112,145,34000],[127,145,22600],[162,145,24400],
  [190,166,18000],[213,175,13700],[244,175,8200],[291,167,3500],
  [319,162,4700],[365,161,8300]
]
export const autumnLevels=[155,165,175]
// 改变汛末蓄水目标，仅缩放非汛期可动用的库容，汛期洪水过程和天然来水保持一致。
export function annualCycle(target=175){
  const rate=capacity/30/86400
  const nodes=year.map(([d,h,q])=>[d!,d!<=65||d!>=162?145+(h!-145)*(target-145)/30:h!,q!] as const)
  const days=Array.from({length:365},(_,day)=>{
    const i=nodes.findIndex(a=>day<a[0])
    const [a,h,q]=nodes[i-1]!, [b,j,r]=nodes[i]!
    const t=(day-a)/(b-a)
    const incoming=q+(r-q)*t
    const delta=(j-h)/(b-a)
    const date=new Date(Date.UTC(2025,3,1+day))
    return {day,date:(date.getUTCMonth()+1)+' 月 '+date.getUTCDate()+' 日',
      incoming,release:incoming-rate*delta,height:h+delta*(day-a+1)}
  })
  // 这场示意洪水单独按流量调蓄。下泄过程推迟达峰，退水末回到 145 米。
  // 两段直线的梯形面积等于同期来水总量，两端流量与天然过程相同。
  const start=103, crest=111, end=127
  const first=days[start]!.incoming,last=days[end]!.incoming
  const total=days.slice(start,end).reduce((v,d)=>v+d.incoming,0)
  const peak=(2*total-first*(crest-start+1)-last*(end-crest-1))/(end-start)
  let height=145
  for(let i=start;i<end;i++){
    const d=days[i]!
    d.release=i<crest?first+(peak-first)*(i-start)/(crest-start):peak+(last-peak)*(i-crest)/(end-crest)
    height+=(d.incoming-d.release)/rate
    d.height=height
  }
  // 枯水期补水逐步减弱。以原转折日为中心对称过渡，保持这 18 天补水总量不变。
  const mid=319,half=9
  const extra=(i:number)=>days[i]!.release-days[i]!.incoming
  const before=extra(mid-1),after=extra(mid)
  height=days[mid-half-1]!.height
  for(let i=mid-half;i<mid+half;i++){
    const d=days[i]!,t=(i-mid+half+.5)/(half*2)
    d.release=d.incoming+before+(after-before)*t
    height+=(d.incoming-d.release)/rate
    d.height=height
  }
  return days
}
// 把演示流量换算为下游示例河段的相对水面高程，非实际站点水位。
export function plainLevel(q:number){
  if(q<5500)return .30+Math.max(0,q-3500)*.00050
  if(q<35000)return 1.30+(q-5500)/29500
  return Math.min(6,2.30+(q-35000)*.000075)
}
export const levelNote=(h:number)=>h>=5.5?'高处农田也受淹':h>=4.2?'水进入低处村镇':h>=3?'漫过滩地农田':h>=2.4?'接近低滩':'河水留在主槽'
export const townPhases=[
  ['老街为什么靠江？','临江平地便于耕作和水运。先看老街、码头与河面的高差。'],
  ['新镇建在哪里？','蓄水会抬高上游水位。先在淹没线以上整地、建房，修通上山道路。'],
  ['先搬迁，再蓄水','居民沿临时便道迁往新镇。搬迁完成后拆除便道、清理旧址，再开始蓄水。'],
  ['河谷变成库湾','水面抬升，低处的耕地、旧址和沿江旧路陆续被淹。新镇高架路仍在水面以上。'],
  ['新岸线上的生活','航道水深增加，低处的土地也被占用。安置还要解决交通、耕地和就业问题。']
] as const
export const sedimentPhases=[
  ['泥沙随江水入库','砂粒与细颗粒随水流进入库区，比较建坝前后的水面和颗粒去向。'],
  ['库区流速怎样变？','相同来水下，过水断面增大，平均流速减小。水流搬动粗颗粒的能力下降。'],
  ['粗颗粒先沉降','部分泥沙留在库区。切换来沙量，观察上游淤积体怎样增厚。'],
  ['还有泥沙过坝吗？','较细的颗粒仍可随水下泄。来沙量和调度方式都会影响排出的沙量。'],
  ['下游河床可能下切','下泄水流携带的泥沙减少，在可冲刷的河段可能带走床沙。支流来沙、河床组成也会影响冲淤。']
] as const
export const levels=[145,160,175]
export const peaks=[42000,65000,85000]
export const discharge=[0,6000,12000]
export const floodNames=['起涨','涨水','洪峰','退水','消退']
export const powerNames=['进水','输水','转轮','发电','送电']
export const chambers=['一闸室','二闸室','三闸室','四闸室','五闸室']

// 相同的 12 天合成洪水，按小时守恒。流量 m³/s，库容 m³。
// 145~175 m 间的防洪库容为 221.5 亿 m³。线性水位、固定控泄目标均为课堂简化。
const capacity=221.5e8
export function routeFlood(initial:number,peak:number,built:boolean) {
  const start=(initial-145)/30*capacity
  let volume=start
  return Array.from({length:289},(_,hour)=>{
    const pulse=Math.max(0,1-Math.abs(hour-108)/108)
    const incoming=20000+(peak-20000)*pulse
    // 按当前流量差估算还能调蓄多久。示意规则在不足半天时渐减蓄放量，
    // 防止库满或本次蓄水耗尽时整批开关泄洪孔。实际变化仍受库容硬约束。
    const requested=(incoming-35000)*3600
    const room=requested>0?capacity-volume:volume-start
    const factor=requested===0?0:Math.min(1,Math.sqrt(room/(12*Math.abs(requested))))
    const change=built?Math.max(start-volume,Math.min(capacity-volume,requested*factor)):0
    volume+=change
    const release=incoming-change/3600
    return {incoming,release,volume:volume-start,height:145+volume/capacity*30,free:capacity-volume}
  })
}

type WaterBudget={incoming:number;release:number;height:number}
// 逐时、逐日记录给出时段平均流量和时段末水位。演示把平均流量标在时段中心。
// 相邻中心之间流量线性变化，水位由净入流积分得到。以 a 的末水位为基准，
// 减去左侧三角形并加上右侧三角形，得到任意时刻的库容变化。
export function readReservoir(series:WaterBudget[],time:number,unit:'hour'|'day'){
  const t=Math.max(0,Math.min(series.length-1,time))
  const i=Math.floor(t),a=series[i]!,b=series[i+1]??a,u=t-i
  const incoming=a.incoming+(b.incoming-a.incoming)*u
  const release=a.release+(b.release-a.release)*u
  const seconds=unit==='hour'?3600:86400
  const volume=seconds/2*((b.incoming-b.release)*u*u-(a.incoming-a.release)*(1-u)**2)
  const height=Math.max(145,Math.min(175,a.height+volume*30/capacity))
  const free=(175-height)*capacity/30
  return {incoming,release,height,free,net:Math.round(incoming)-Math.round(release)}
}

// 保留边界两侧的差别，避免尚在蓄水却显示“175.0 米、剩余 0.0 亿”。
export function levelReading(height:number,upper=175,lower=145){
  if(height<upper-1e-8&&height>upper-.05)return '< '+upper
  if(height>lower+1e-8&&height<lower+.05)return '> '+lower
  return height.toFixed(1)
}
export const spaceReading=(free:number)=>free>1&&free<5e6?'< 0.1':(free/1e8).toFixed(1)

export function floodExplanation(r:ReturnType<typeof readReservoir>,built:boolean){
  if(!built)return '没有水库调蓄，洪水沿河谷下泄。比较同一次来水下，有坝和无坝时的峰值。'
  if(r.free<=1)return '预留防洪库容已用完。这个简化模型中，当前来水全部下泄。'
  if(r.net>0)return r.free<5e6?'防洪库容接近用完，剩余空间不足 0.1 亿立方米。现在仍有少量来水留在库中。':
    '入库比出库多，部分洪水暂存在库区。水位上升，可用的防洪库容随之减少。'
  if(r.net<0)return '洪峰已过，逐步排出之前拦蓄的水。此时出库流量可以大于入库流量。'
  return '入库和出库大致相等。试试在同一场洪水来临前，分别把起始水位设为 145 米和 175 米。'
}
export const outputMW=(flow:number,level:number)=>Math.round(.9*1000*9.81*flow*(level-65)/1e6)
export function lockPhase(progress:number){
  // 与 lockState 的闸门动画采用相同精度，避免 95.6% 的「驶出」误判成「移入下一级」。
  const p=Math.round(progress*5e9)/1e9
  const i=Math.min(4,Math.floor(p)),u=Math.round((p-i)*1e9)/1e9
  // 同一扇人字门是上一闸室的出口和下一闸室的入口。
  const part=[.22,.34,.66,.78].findIndex(t=>u<t)
  const action=part<0?0:part
  const stop=part<0?(i===4?1:(i+1.22)/5):(i+[.22,.34,.66,.78][part]!)/5
  return {i,u,action,stop}
}
export function actionText(progress:number,descending:boolean){
  const {i,u,action}=lockPhase(progress)
  const actions=[progress>=1?'重新通航':i===4&&u>=.78?'驶出船闸':i===0&&u<.22?'驶入闸室':'移入下一级','关闭后门',descending?'泄水降船':'充水抬船','打开前门']
  return {actions,action}
}
export const principles=[
  {title:'水从哪里来？',body:'库水从高处流向低处。进水口拦下大块漂浮物，水流进入坝内的压力管道。'},
  {title:'水位差有什么用？',body:'上游水位高、下游水位低，水流沿管道进入机组。保持流量不变，试着调高上游水位。'},
  {title:'水怎样带动转轮？',body:'水流推动水轮机转轮，转轴随之转动。做过功的水经尾水管回到下游。'},
  {title:'旋转怎样变成电？',body:'转轴带动发电机的转子旋转。磁场相对线圈变化，产生感应电动势。'},
  {title:'电与水各往哪里去？',body:'电能经变压器升压后送入电网。发电后的水回到江中，还能继续向下游供水。'}
]
