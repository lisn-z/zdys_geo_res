import type { Feature, State, Vec3 } from '@/components/common/landform-lab/types'
import { caveSize, deposition, dissolution, pitCollapse } from './model'
import { bridgeOpening } from './natural-bridge-shape'

export const mechanismFeatures: Feature[] = [
  { id: 'process-absorb', name: '雨水吸收 CO₂', body: '空气和土壤提供二氧化碳，水进入石灰岩裂隙。', labelOnly: true },
  { id: 'process-infiltrate', name: '含 CO₂ 水沿裂隙向下', body: '水沿可连通的裂隙入渗，接触碳酸盐岩。', labelOnly: true, section: true },
  { id: 'process-dissolve', name: '岩石溶解 · 离子随水离开', body: '碳酸钙转为溶解离子被带走；可见符号为放大示意。', labelOnly: true, section: true },
  { id: 'process-doline', name: '汇水入渗 · 溶蚀加深', body: '水汇向低处并入渗，洼地逐渐加深。', labelOnly: true },
  { id: 'process-grooves', name: '溶沟加深 · 岩柱相对保留', body: '沟槽中的岩石被溶解移走，岩柱并不是向上生长。', labelOnly: true },
  { id: 'process-cave', name: '溶蚀扩大地下通道', body: '水循环与溶蚀使原有通道扩大。', labelOnly: true, section: true },
  { id: 'process-drain', name: '地下水向出口流动', body: '水把溶解物和部分碎屑带向下游。', labelOnly: true, section: true },
  { id: 'process-pit', name: '洞顶失稳 · 向下崩落 ↓', body: '上方岩体失去支撑，局部崩塌形成开口。', labelOnly: true },
  { id: 'process-bridge', name: '邻近洞顶崩落 · 中部保留', body: '部分洞顶坍塌，较完整岩体仍连接两岸。', labelOnly: true },
  { id: 'process-precipitate', name: 'CO₂ 逸出 · CaCO₃ 析出', body: '含气洞穴中，滴水释放二氧化碳可促进碳酸钙重新沉积。', labelOnly: true, section: true },
  { id: 'process-stalagmite', name: '滴水落点 · 石笋向上生长', body: '滴水在洞底继续沉积碳酸钙。', labelOnly: true, section: true }
]
export function mechanismAvailable(id: string, s: State): boolean | undefined {
  if (!id.startsWith('process-')) return undefined
  if (s.conditions.rock !== 0) return false
  const d = dissolution(s.progress, s.conditions), focus = s.focus || '', size = caveSize(s.progress, s.conditions), growth = deposition(s.progress, s.conditions)
  // An untouched final panorama remains a landform overview. Process labels
  // return when a local mechanism is selected, even at its final frame.
  if (s.progress >= 1 && !focus) return false
  if (id === 'process-absorb') return !s.section && s.rain && d < .42 && ['', 'limestone', 'soil'].includes(focus)
  if (id === 'process-infiltrate') return s.section && s.rain && d < .67 && ['', 'soil', 'infiltration'].includes(focus)
  if (id === 'process-dissolve') return s.section && s.rain && d > .005 && d < .67 && ['', 'infiltration'].includes(focus)
  if (id === 'process-doline') return !s.section && s.rain && d > .10 && d < .88 && ['', 'doline', 'surface'].includes(focus)
  if (id === 'process-grooves') return !s.section && s.rain && d > .12 && ['stone-forest', 'karren'].includes(focus)
  if (id === 'process-cave') return s.section && size > .18 && d < .67 && ['cave', 'water-table'].includes(focus)
  if (id === 'process-drain') return s.section && s.rain && size > .45 && focus === 'river'
  if (id === 'process-pit') { const collapse = pitCollapse(s.progress, s.conditions); return !s.section && focus === 'pit' && collapse > .01 && collapse < .87 }
  if (id === 'process-bridge') { const opening = bridgeOpening(d); return !s.section && focus === 'natural-bridge' && opening > .01 && opening < .98 }
  if (id === 'process-precipitate' || id === 'process-stalagmite') return s.section && s.rain && growth > .01 && ['', 'cave', 'stalactite', 'stalagmite', 'column', 'flowstone'].includes(focus)
  return false
}
export function mechanismAnchor(id: string, anchor: (id: string) => Vec3): Vec3 | undefined {
  const target: Record<string, string> = {
    'process-absorb': 'limestone', 'process-infiltrate': 'infiltration', 'process-dissolve': 'solute-flow',
    'process-doline': 'shaft', 'process-grooves': 'groove', 'process-cave': 'cave', 'process-drain': 'river',
    'process-pit': 'pit-collapse', 'process-bridge': 'natural-bridge', 'process-precipitate': 'stalactite', 'process-stalagmite': 'stalagmite'
  }
  const feature = target[id]; if (!feature) return undefined
  const point = anchor(feature); point[1] += id === 'process-absorb' ? 24 : 3; return point
}
