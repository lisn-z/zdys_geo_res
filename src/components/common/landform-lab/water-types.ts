import type { Group, Plane } from 'three'

export type XYZ=[number,number,number]
export type WaterState={
  built:boolean // 保留水源、镜头与考察位置，只切换工程及其直接影响
  stage:number // 0–4 为重点位置，progress 为 0–1 的沿线行程
  excavation?:number // 施工演示进度，与水滴跟踪互斥
  journey?:number // 水滴跟踪进度，仅在剖面讲解中启用
  progress:number
  view:number // 0 全景，1 第二视角，2 沿线近看
  source:number // 0/1/2
  condition:number // 0/1/2
  motion:boolean
  detail:boolean
  labels:boolean
}
export type WaterPin={name:string;at:XYZ;stage:number;dx?:number;dy?:number}
// 距离以场景单位计，仰角从水平面起算，方位角为相对预设方向允许左右旋转的弧度。
export type WaterCameraBounds={
  minDistance?:number
  maxDistance?:number
  minElevation?:number
  maxElevation?:number
  /** 全景中需要同时看清的目标半宽，单位与地形一致。 */
  focusWidth?:number
  maxAzimuth?:number
  floor?:(x:number,z:number)=>number
}
export type WaterScene={
  root:Group
  /** 仅剖面课件提供，平面数量在整堂课内不变。 */
  clippingPlanes?:Plane[]
  // 仅剖切或还原实体且原视线在新地形内部时，随模型同步换到安全机位。
  pose:(s:WaterState,compact?:boolean,current?:{eye:XYZ;target:XYZ})=>{eye:XYZ;target:XYZ;cut?:boolean}
  cameraBounds?:(s:WaterState)=>WaterCameraBounds
  daylight?:'snow'|'plain'|'gorge'
  pins:(s:WaterState)=>WaterPin[]
  pinVisible?:(at:XYZ,eye:{x:number,y:number,z:number})=>boolean
  // 标注避开当前步骤的示踪轨迹，防止标签盖住运动物体。
  tracePath?:(s:WaterState)=>XYZ[]
  // 当左右面板之间无法容纳整段路线时，让镜头沿剖面跟随关键位置。
  trackX?:(s:WaterState)=>number|undefined
  // 演示物体移动时平移轨道中心，保留用户手动选定的方位和距离。
  follow?:(s:WaterState)=>XYZ|undefined
  frame:(s:WaterState,time:number,dt:number)=>void|boolean
  dispose?:()=>void
  sky?:string
  fog?:[number,number]
  polar?:number
  // 仅静止地形和建筑投影。切换工程状态或剖面时才重绘阴影贴图。
  staticShadows?:{target:XYZ, radius:number, key:()=>string}
}
export type SurveyQuestion={
  title:string
  ask:string
  options:string[]
  answer:number
  explain:string
  before:[number,number,number]
  after:[number,number,number]
}
