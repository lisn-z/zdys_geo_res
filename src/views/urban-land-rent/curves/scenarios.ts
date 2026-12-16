import { BID_TYPES, bids, type LandUse } from '../model'
import type { CurveDocument } from './document'

export type CurveScenarioId = 'mixed' | LandUse

export const CURVE_SCENARIOS: { id: CurveScenarioId; title: string; description: string }[] = [
  { id: 'mixed', title: '多种用地交替', description: '四条完整曲线在不同距离交替成为最高出价，形成商业、住宅、工业、农业区域。' },
  ...BID_TYPES.map(type => ({ id: type.id, title: `仅${type.name}占优`, description: `${type.name}在全部距离上出价最高，其他用途的曲线仍可比较和修改。` })),
]

/** 每次返回新的草稿，载入情境不保存，也不改变已有城市。 */
export function createCurveScenario(id: CurveScenarioId): CurveDocument {
  if (!CURVE_SCENARIOS.some(item => item.id === id)) throw new Error('未知曲线情境')
  const curves = {} as CurveDocument['curves']
  const distances = [0, 2, 4, 6, 8, 10, 12, 14]
  BID_TYPES.forEach((type, index) => {
    curves[type.id] = distances.map(distance => ({
      distance,
      rent: id === 'mixed' ? bids(distance)[type.id] : Math.round(Math.max(0,
        type.id === id ? 100 - 2.4 * distance
          : [52, 46, 38, 24][index]! - [3.5, 2.4, 1.6, .5][index]! * distance,
      ) * 10) / 10,
    }))
  })
  return { curves }
}
