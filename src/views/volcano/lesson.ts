import { clamp, smooth } from '@/components/common/landform-lab/math'

export const phases = [
  { start: 0, sample:.066, name:'板块俯冲', hint:'大洋板块下沉', title:'火山带为什么出现在海沟的陆侧？', text:'以大陆边缘的俯冲带为例。大洋板块从海沟处向大陆板块之下俯冲。越往陆地一侧，板片越深。观察上覆地幔中岩浆产生的位置。', view:'section' },
  { start:.09, sample:.155, name:'释水熔融', hint:'地幔部分熔融', title:'岩浆从哪里来？', text:'俯冲板片中含水矿物分解释放水，水进入上覆地幔楔，降低岩石开始熔融所需的温度。部分地幔岩石熔融，产生岩浆。', view:'section' },
  { start:.18, sample:.224, name:'熔体汇聚', hint:'浮力驱动上升', title:'熔体怎样进入地壳？', text:'熔体通常比周围固态岩石密度小，在浮力等作用下向上迁移、汇集。接下来放大观察大陆一侧的地壳。', view:'section' },
  { start:.25, sample:.33, name:'岩浆上升', hint:'聚集与减压析气', title:'地表还没有火山锥', text:'岩浆在地壳中聚集，沿裂隙向上运移。随着压力降低，溶在岩浆中的气体逐渐析出，气泡膨胀。', view:'section' },
  { start:.40, sample:.462, name:'首次喷发', hint:'地表出现小锥', title:'最初的山体从哪里来？', text:'岩浆冲出地表，熔岩在火口周围铺展，火山碎屑落在附近。冷却和堆积使原先低缓的地面逐渐隆起。', view:'side' },
  { start:.53, sample:.615, name:'反复筑锥', hint:'新层覆盖旧层', title:'山体怎样一层层增高？', text:'每次喷发都可能留下新的熔岩或火山碎屑。不同轮次的喷出物相互覆盖，火山锥逐渐加高。这里压缩了多次喷发之间的间隔。', view:'section' },
  { start:.72, sample:.816, name:'喷发堆积', hint:'熔岩与碎屑', title:'喷出物如何塑造山坡？', text:'熔岩顺坡流动，火山弹沿弧线落下。更细的火山灰随气流上升，再被风带往下风侧。', view:'overview' },
  { start:.89, sample:.978, name:'冷凝成岩', hint:'观察成层火山', title:'冷却后留下了什么？', text:'熔岩表面先冷却结壳，最终凝固成喷出岩。侧看火山锥，俯视火山口，再从剖面找出多次堆积留下的岩层。', view:'slope' },
] as const

// t 为完整地质过程，p 为当前一轮喷发。两轮早期喷发压缩了漫长的间歇期。
export function evolution(t:number) {
  if(t<.25) return {regional:true, growth:0, p:0}
  if(t<.4) return {regional:false, growth:0, p:.3*(t-.25)/.15}
  if(t<.72){
    const first=t<.53
    const q=first?(t-.4)/.13:(t-.53)/.19
    const p=first?.3+.7*q:q
    // 新一轮喷发前只有岩浆在地下运移，喷出物抵达地表后山体才继续增高。
    return {regional:false,growth:(first?0:.26)+smooth(.34,.93,p)*(first?.26:.54),p}
  }
  return {regional:false, growth:.8+.2*smooth(.72,.84,t), p:.3+.7*(t-.72)/.28}
}
export const preview=.832

export const views = [
  ['overview', '群山全景', 'eye'], ['side', '侧看锥体', 'walk'], ['top', '俯视火口', 'top'],
  ['section', '内部剖面', 'section'], ['slope', '近看熔岩', 'eye'], ['lake', '破火山口', 'top'],
] as const
export type View = typeof views[number][0]
export const features = {
  chamber: ['岩浆房', 'section', .31, '地壳中岩浆聚集的区域。这里把含晶体、熔体和气体的储集区简化画成一个囊状空间。'],
  vent: ['火山通道', 'section', .369, '岩浆沿连通地表的通道上升。压力降低时，挥发分逐渐从岩浆中析出。'],
  dike: ['岩脉', 'section', .825, '岩浆也会挤入旁侧裂隙。滞留在地下的岩浆冷凝后形成侵入岩，这里呈板状岩脉。'],
  beds: ['堆积层', 'section', 1, '剖面上深浅相间的层代表历次喷发形成的熔岩层和火山碎屑层。不同喷发留下的层厚和范围各不相同。'],
  cone: ['火山锥', 'side', 1, '从侧面看，山坡向中央火山口收拢。多次喷发的碎屑和熔岩沿四周堆积，构成锥体。'],
  rim: ['火山口', 'top', 1, '从上方看，山顶有环状凹坑，底部与地下通道相通。喷出的岩浆和碎屑常在火口周围堆积。'],
  lava: ['熔岩流', 'slope', .887, '熔岩沿坡面低处向下流动，边缘冷却成暗色外壳，内部仍然炽热。冷凝的熔岩是喷出岩。'],
  ash: ['火山灰柱', 'overview', preview, '喷发时细碎岩屑与高温气体一起上升。灰云随风扩散，粗大的火山弹落得更近。'],
  lake: ['破火山口湖', 'lake', 1, '另一座火山曾排出大量岩浆，上覆岩体失去部分支撑而塌陷。降水等补给超过渗漏、蒸发时，洼地才可能积水成湖。'],
} as const
export type Feature = keyof typeof features
export const parameters = [
  { id:'silica', name:'二氧化硅含量', min:45, max:75, step:1, unit:'%' },
  { id:'gas', name:'初始挥发分', min:1, max:6, step:.1, unit:'%' },
  { id:'temp', name:'岩浆温度', min:750, max:1200, step:10, unit:'℃' },
] as const
export const presets = [
  { name:'偏溢流', values:{silica:48, gas:1.5, temp:1160} },
  { name:'混合喷发', values:{silica:58, gas:3.2, temp:1030} },
  { name:'偏爆炸', values:{silica:70, gas:5, temp:830} },
]
export type Conditions = typeof presets[number]['values']
// 相同地形与补给下的教学映射。系数只控制画面，不计算真实黏度、流速或危险等级。
export function response(c:Conditions) {
  const viscosity = clamp(.65*(c.silica-45)/30 + .35*(1200-c.temp)/450)
  const gas = (c.gas-1)/5
  const power = clamp((.12 + .88*gas) * (.38 + 1.42*viscosity))
  const reach = clamp(1 - viscosity*.76 - power*.24)
  const style = power < .28 ? '溢流为主' : power > .68 ? '爆炸性较强' : '溢流伴爆炸'
  return {viscosity, power, reach, style}
}

export function front(p:number, reach:number) {
  return (12 + 37*reach) * smooth(.30,.79,p)
}

const storage = 'zdys-volcano-conditions-v1'
export function loadTrials(): Conditions[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storage) || '[]')
    if (Array.isArray(data)) return data.filter(c => c && parameters.every(({id,min,max}) =>
      Number.isFinite(c[id]) && c[id]>=min && c[id]<=max)).slice(0,4)
  } catch { /* 禁用本地存储时保留本次操作。 */ }
  return []
}
export function storeTrials(data:Conditions[]) {
  try { localStorage.setItem(storage, JSON.stringify(data)); return true } catch { return false }
}
