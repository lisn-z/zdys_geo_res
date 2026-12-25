export const modes = {
  seaLand: '海陆间循环', land: '陆地内循环', ocean: '海上内循环', urbanCompare: '城镇化对比',
}
export type Mode = keyof typeof modes

type Point = [number, number, number]
// 同一组坐标控制蒸发、气流、落雨、标注和镜头。海上内循环的两端都在外海。
const highland: Point = [-47, 43, -9]
const offshore: Point = [93, 35, -9]
const town: Point = [-10, 34, 12]
export const paths = {
  seaLand: { sourceX: 81, cloud: highland, wind: [18, 39, 0] },
  land: { sourceX: 3, cloud: highland, wind: [-23, 35, 2] },
  ocean: { sourceX: 162, cloud: offshore, wind: [128, 33, -1] },
  urbanCompare: { sourceX: -9, cloud: town, wind: [-8, 28, 8] },
} satisfies Record<Mode, {sourceX: number; cloud: Point; wind: Point}>
export const forestX = -6

export const layers = {
  evaporation: '蒸发', transpiration: '植物蒸腾', transport: '水汽输送', condensation: '凝结成云',
  precipitation: '降水', runoff: '地表径流', infiltration: '下渗', groundwater: '地下径流',
}
export type Layer = keyof typeof layers
export type CycleFrame = {
  mode: Mode
  urban: boolean
  time: number
  progress: number
  rain: number
  heat: number
  phase: Record<Layer, number>
}

const all = Object.keys(layers) as Layer[]
export function available(mode: Mode) {
  if (mode === 'ocean') return all.filter(k => ['evaporation','transport','condensation','precipitation'].includes(k))
  if (mode === 'seaLand') return all.filter(k => k !== 'transpiration')
  return all
}
export type Station = {
  name: string
  title: string
  body: string
  active: Layer[]
}
const vapor: Station = {
  name:'蒸发', title:'太阳照着海面，水去了哪里？',
  body:'海水吸收热量，部分液态水变成水汽进入大气。盐分大多留在海里。上升的光迹示意看不见的水汽。',
  active:['evaporation'],
}
const plants: Station = {
  name:'蒸散', title:'森林也能把水送回天空吗？',
  body:'河面和湿润地表的水会蒸发。植物根系吸水后，水分还会以水汽形式从叶片散出，这叫蒸腾。',
  active:['evaporation','transpiration'],
}
const cloud: Station = {
  name:'成云', title:'看不见的水汽怎样变成云？',
  body:'湿空气上升、膨胀、冷却，达到饱和后，水汽可凝结成小水滴。云由小水滴或冰晶组成。',
  active:['transport','condensation'],
}
const rain: Station = {
  name:'降水', title:'云里的水为什么会落下来？',
  body:'小水滴或冰晶逐渐长大，当上升气流托不住它们，就会下落。到达地面的雨、雪等都属于降水。',
  active:['precipitation','condensation'],
}
const ground: Station = {
  name:'入地', title:'落在山坡上的雨都进了河吗？',
  body:'有的雨水沿坡面汇流，有的渗入土壤。部分下渗水继续向下，补给地下水。切到地下剖面观察分流。',
  active:['infiltration','runoff','groundwater'],
}
const oceanAir: Station = {
  name:'输送', title:'海洋上空的水汽往哪走？',
  body:'风把水汽带到海洋上空的其他地方。这次追踪的是又降回海洋的那一部分水。',
  active:['transport','evaporation'],
}
const onshore: Station = {
  name:'输送', title:'海上的水为何能落到山里？',
  body:'风把含水汽的空气从海洋上空带到陆地上空。遇到山地，湿空气可沿迎风坡抬升。',
  active:['transport','evaporation'],
}
const inland: Station = {
  name:'输送', title:'这次水汽来自哪里？',
  body:'沿着气流回看，水汽来自陆地的蒸发和蒸腾。这里追踪的水汽仍在陆地上空移动。',
  active:['transport','evaporation','transpiration'],
}
const returnFlow: Station = {
  name:'回海', title:'水沿着哪些路回到海洋？',
  body:'地表径流汇入河流后入海。地下水可先补给河流，也可经海床排入海洋。切到剖面看两条路径。',
  active:['runoff','groundwater'],
}
function overview(title:string, body:string): Station {
  return {name:'全程',title,body,active:[]}
}

export const routes: Record<Mode, Station[]> = {
  seaLand:[vapor,onshore,cloud,rain,ground,returnFlow,
    overview('从海面到山谷，再回到海洋','先看海上升起的水汽，再沿风向找到山间的雨。看河水如何回海，再打开地下剖面找另一条路。')],
  land:[plants,inland,cloud,rain,ground,
    overview('留在陆地上的循环','陆地上的水经蒸发、蒸腾进入大气，其中一部分又降在陆地上。河水最终入海的路径属于海陆间循环。')],
  ocean:[vapor,oceanAir,cloud,rain,
    overview('一场落回海面的雨','这部分水从海洋蒸发，凝结成云，再以降水回到海洋。对比海陆间循环，观察降水落点的差别。')],
  urbanCompare:[rain,
    {...ground,title:'雨水落到不同地面后，去了哪里？',body:'雨水能渗入农田和绿地，在硬化路面上则更容易汇流。打开地下剖面，对比两种地表。'},
    {name:'汇流',title:'同样一场雨，哪里汇水更快？',body:'屋顶和路面不容易透水，雨水沿道路集中排向河流。比较建设前后的地表汇流和下渗。',active:['precipitation','condensation','runoff','infiltration','groundwater']},
    {name:'蒸散',title:'树木减少后，蒸腾怎样变化？',body:'这里假设没有额外灌溉。部分农田和林地被建筑、道路占用后，地表蒸发和植物蒸腾通常减弱。',active:['evaporation','transpiration']},
    overview('从乡村到城市，雨水去了哪里？','保持雨量与时段相同，比较农田与街道上的汇流、下渗和雨后的蒸散。')],
}

export const stationIndex = (mode:Mode, progress:number) =>
  Math.round(Math.max(0, Math.min(1, progress)) * (routes[mode].length-1))
export const stationProgress = (mode:Mode, i:number) =>
  Math.round(i*1000/(routes[mode].length-1))/1000

// 每次降雨最初的去向，三项互斥。后续蒸散和地下排泄不能再叠加进同一次分配。
export function partition(urban:boolean, rain:number) {
  const held = Math.round((urban ? 6 : 14) / rain)
  // 等历时增强降雨，地表逐渐接近入渗能力上限。下渗占比降低，折算的水量不减少。
  const infiltration = Math.round(urban ? 21 - 13*(rain-1) : 58 - 20*(rain-1))
  return {runoff:100-held-infiltration, infiltration, held}
}

export function phases(mode:Mode, progress:number, enabled:Record<Layer,boolean>){
  const stops=routes[mode]
  const t=Math.min(1,Math.max(0,progress))*(stops.length-1)
  const i=Math.floor(t), a=stops[i]!, b=stops[i+1]??a
  const u=Math.max(0,Math.min(1,(t-i-.18)/.64))
  const mix=u*u*(3-2*u)
  const allowed=available(mode)
  const result={} as Record<Layer,number>
  function weight(step:Station, k:Layer) {
    if(!step.active.length || step.active.includes(k))return 1
    if(k==='precipitation' && step.name==='入地')return .43
    if(k==='condensation' && step.name==='入地')return .66
    return 0
  }
  for(const key of all){
    result[key]=enabled[key] && allowed.includes(key) ? (1-mix)*weight(a,key)+mix*weight(b,key) : 0
  }
  return result
}

export const questions = [
  {mode:'seaLand',q:'哪一步把海洋的水分带到陆地上空？',options:['水汽输送','地表径流','植物蒸腾'],key:0,
    why:'蒸发使水进入大气，风再把水汽从海洋上空输送到陆地上空。'},
  {mode:'ocean',q:'海水蒸发后又降回海面，属于哪种循环？',options:['陆地内循环','海上内循环','海陆间循环'],key:1,
    why:'看蒸发的来源和降水的落点。两端都在海洋，这条路径属于海上内循环。'},
  {mode:'urbanCompare',q:'同一场雨，乡村的农田改为硬化路面后，哪项通常增加？',options:['植物蒸腾','下渗','地表径流'],key:2,
    why:'地表硬化减少下渗，较多的水在地表汇集。是否积水还与排水能力有关。'},
] as const
