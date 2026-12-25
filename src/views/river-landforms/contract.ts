/** 统一世界坐标，y 向上，河源位于 -z。p 仅对应当前演示的相对进度。 */
export type ProcessId = 'overview' | 'valley' | 'falls' | 'capture' | 'fan' | 'terrace' | 'bend' | 'flood' | 'delta' | 'braid' | 'plain'
export interface Scenario {
  id: ProcessId
  /** 水库仅在现代流域开启人文层时蓄水。 */
  modern?: boolean
  slope?: number
  resistance?: number
  p: number
  /** 三档情景，0 弱/少，1 常规，2 强/多。 */
  level: number
}
/** Relative erosion rates for a controlled classroom comparison, not field coefficients. */
export function captureRate(s:Scenario) {
  return ([.58,1,1.2][s.level]??1)*([.57,1,1.16][s.slope??1]??1)*([1.16,1,.55][s.resistance??1]??1)
}
export function captureProgress(s:Scenario) {
  return Math.min(1.23,s.p*captureRate(s))
}
export type Point = [number, number, number]
export interface Sample {
  x: number
  y: number
  z: number
  /** 水面半宽 */
  width: number
  /** 流速相对量 0 为静水，1 为常规，2 为急流 */
  flow: number
}
export interface Channel {
  id: string
  points: Sample[]
}
// For these reaches only the upstream end moves during river capture.
export function movingHead(id: string) {
  return id === 'capture' || id === 'old'
}
export interface Basin {
  /** 从 z=-58 到 56，x=-56 到 56，按 (iz * (nx + 1) + ix) 逐行存储 */
  nx: number
  nz: number
  heights: Float32Array
  gridLevel: Float32Array
  gridFlow: Float32Array
  /** 水流单位方向，按 x,z 交错存储 */
  gridDirection: Float32Array
  /** 沿 (dirZ,-dirX) 相对中心线的有符号横向距离，以河道半宽为单位 */
  gridCross: Float32Array
  gridTime: Float32Array
  /** 到最近水边的水平距离，水下为负 */
  shore: Float32Array
  /** 局部泥沙沉积物表面覆盖程度 0~1 */
  sand: Float32Array
  channels: Channel[]
  /** 任意 x z 对应的地表高度 */
  height(x: number, z: number): number
  /** 标注锚点与相机参照，坐标为 [x,y,z] */
  anchors: Record<string, Point>
  update(s: Scenario): void
}
export const EXTENT = { left: -56, right: 56, back: -58, front: 56, sea: 0, coast: 35 } as const
