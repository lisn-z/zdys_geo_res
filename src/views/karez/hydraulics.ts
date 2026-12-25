// 纵剖面作图参数。暗渠长 3 km，图中水平每格 50 m、竖直每格 2 m。
// 母井地下水位相对出口 +4 / +10 / +16 m，出口处地下水位为 −8 m。
// 表示未开挖前的天然水位线，忽略集水后的局地降深和渗漏。
export const inlet = -36, outlet = 24
export const waterLevel = (source: number) => 2 + 3 * source
// 标注与入流箭头使用未取整的交点，界面百分数仅用于读数。
export const collectionLength = (head: number) =>
  head <= 0 ? 0 : (outlet - inlet) * head / (head + 8)
export const seepageCount = (length: number) => Math.ceil(length / 4)
// 集水段延伸时依次增加渗入点，已出现的点不再按整段长度重新分布。
export const seepageX = (length: number, i: number, p: number) =>
  inlet + Math.min(length, 4 * i + 1.3) - (1-p) * 1.22
export const seepageY = (x: number, condition: number, p: number) =>
  bed(x,condition) - .47 - (1-p) * 2.35

export function flow(source: number, condition: number) {
  const slope = [0.5, 2, 4][condition] ?? 2
  const head = waterLevel(source) * 2 - slope * 3
  const fraction = collectionLength(head) / (outlet - inlet)
  // 课堂对比指数，以集水段比例和同一断面下的相对输水能力共同估算。
  // 不作流量预测，也不用于确定实际工程的设计坡降。
  const water = Math.min(100, Math.round(180 * fraction * Math.sqrt(slope / 2)))
  return { head, slope, length: Math.round(100 * fraction), water }
}
export const streamDepth = (water: number) => water > 0 ? .41 + water*.006 : 0
export const gradient = (condition: number) => flow(1, condition).slope / 40
export const bed = (x: number, condition: number) => (outlet - x) * gradient(condition)
export const waterTable = (x: number, source: number) => {
  const level = waterLevel(source)
  if (x < inlet) return level + .18 * (inlet - x)
  if (x > outlet) return -4 - .045 * (x - outlet)
  return level - (level + 4) * (x - inlet) / (outlet - inlet)
}
