import type { Group } from 'three'

export type Mode = 'climate' | 'voyage' | 'fish' | 'spill'
export type State = {
  mode: Mode
  t: number // 当前实验进度 0..1
  time: number // 环境动效秒数
  arrows: boolean // 过程示意开关
  current: -1 | 0 | 1 // 气候 寒/无/暖
  onshore: boolean // 气候 向岸风/离岸风
  route: 0 | 1 // 航运 直达/绕行
  east: boolean // 航运 自西向东/自东向西
  knots: number // 航运 静水速度 12..20 节
  drift: number // 航运 向东洋流强度 0..4 节
  peru: boolean // 渔场 false 北海道，true 秘鲁
  power: 0 | 1 | 2 // 渔场 交汇强度 / 沿岸风  弱 中 强
  currentSpeed: -1 | 0 | 1 // 漂移 西 无 东
  wind: 0 | 1 | 2 // 漂移 向岸风
  spread: boolean // 强扩散
}
export type XYZ = [number,number,number]
export type Pose = {eye: XYZ; target: XYZ}
export type Pin = {name: string; at: XYZ; color?: string}
export type World = {
  root: Group
  update(s: State): void
  pose(view: number, s: State): Pose // 0全景，1俯视，2局部近景；镜头可随时读取，默认不跟随
  pins(s: State): Pin[]
  polar?: number // 最大极角，默认1.39
  azimuth?: number // 左右限角，仅剖面需要
  dispose?(): void // 几何体、材质、纹理由主场景统一释放
}
