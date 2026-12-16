import type { Feature, State, Vec3 } from '@/components/common/landform-lab/types'
import { cutPosition, height, riverHeight, riverX } from './model'

export const mechanismFeatures: Feature[] = [
  { id: 'process-cement', name: '颗粒间的矿物胶结物', body: '矿物在孔隙中析出、生长，把相邻颗粒胶结起来；并非所有胶结物都是铁氧化物。', labelOnly: true },
  { id: 'process-oxidation', name: '铁质氧化着色 · 红褐色', body: '含铁矿物形成铁氧化物，为沉积岩着色；与压实胶结不是同一个过程。', labelOnly: true },
  { id: 'process-runoff', name: '坡面汇水 → 沟道', body: '水顺坡流向低处，逐渐汇入沟道。', labelOnly: true },
  { id: 'process-downstream', name: '河流沿谷流向下游', body: '流水沿河床总体坡降搬运碎屑。', labelOnly: true },
  { id: 'process-incision', name: '搬走碎屑 · 河床下切', body: '河床物质被移走，谷底逐渐降低。', labelOnly: true },
  { id: 'process-cracks', name: '裂隙扩展', body: '风化在原地削弱岩体，碎屑还需要被搬运。', labelOnly: true },
  { id: 'process-detach', name: '裂隙张开 · 岩块失稳', body: '岩块从原有陡壁中分离。', labelOnly: true },
  { id: 'process-fall', name: '重力崩落 ↓', body: '标注跟随从赤壁脱落的岩块。', labelOnly: true },
  { id: 'process-roll', name: '撞击破碎 · 滚落', body: '岩块先后撞击坡脚，碎屑飞散，较大的岩块继续翻滚。', labelOnly: true },
  { id: 'process-rest', name: '崖脚堆积', body: '岩块翻滚后停稳，成为崖脚堆积的一部分。', labelOnly: true }
]
export function mechanismAvailable(id: string, s: State, settled = false, impacted = false): boolean | undefined {
  const p = s.progress, focus = s.focus || '', event = s.eventProgress ?? Math.max(0, Math.min(1, (p - .83) / .1))
  if (focus === 'weathering') return id === 'process-cracks' && p >= .62
  if (focus === 'collapse') return id === (settled ? 'process-rest' : impacted ? 'process-roll' : event > .175 ? 'process-fall' : 'process-detach')
  if (!id.startsWith('process-')) return undefined
  if (id === 'process-oxidation') return p >= .14 && p < .25
  if (id === 'process-cement') return p >= .165 && p <= .25
  if (id === 'process-runoff') return s.rain && p >= .335 && p < .58 && (focus === 'runoff' || focus === '' && p < .48)
  if (id === 'process-downstream') return s.rain && p >= .40 && p < .93 && ['', 'runoff', 'river', 'gorge'].includes(focus)
  if (id === 'process-incision') return p >= .48 && p < .93 && ['', 'river', 'gorge'].includes(focus)
  return false
}
export function mechanismAnchor(id: string, s: State, anchor: (id: string) => Vec3, falling: Vec3): Vec3 | undefined {
  if (id === 'process-oxidation') { const z = cutPosition(s.progress); return [55, height(0, z, s.progress, s.conditions) - 55, z + 28] }
  if (id === 'process-cement') { const z = cutPosition(s.progress); return [-30, height(0, z, s.progress, s.conditions) - 82, z + 28] }
  if (id === 'process-runoff') return anchor('runoff')
  if (id === 'process-downstream') { const z = 170; return [riverX(z), riverHeight(z, s.progress, s.conditions) + 3, z] }
  if (id === 'process-incision') { const z = -150; return [riverX(z), riverHeight(z, s.progress, s.conditions) + 2, z] }
  if (id === 'process-cracks') return anchor('weathering')
  if (['process-detach', 'process-fall', 'process-roll', 'process-rest'].includes(id)) return falling
  return undefined
}
