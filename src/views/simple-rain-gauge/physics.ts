import type { Conditions, GaugeResult, Trial, WeekRow } from './types'

/** Both collectors have a horizontal, circular mouth of diameter 20 cm. */
export const collectorAreaCm2 = Math.PI * 10 ** 2
export const STORAGE_AREA_RATIO = 4
export const MAX_TRIALS = 100

function clampFinite(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min
}

/** Physical water-column depth, not the calibrated rainfall-scale reading. */
export function calibrationDepth(rainfall: number, improved: boolean): number {
  const depth = Number.isFinite(rainfall) ? Math.max(0, rainfall) : 0
  return depth * (improved ? STORAGE_AREA_RATIO : 1)
}

/** 1 mm = 0.1 cm; 1 cubic centimetre = 1 mL. */
export function waterVolumeMl(rainfall: number): number {
  const depth = Number.isFinite(rainfall) ? Math.max(0, rainfall) : 0
  return collectorAreaCm2 * depth / 10
}

/**
 * Illustrative post-rain evaporation model, NOT a measured or forecast rate.
 * Rain first fills both dry gauges; delay starts after rain has stopped.
 * The improved gauge combines a narrow neck and solar shielding, with the
 * same collecting area. Its 0.16 multiplier is a teaching assumption.
 * No leakage, splash, condensation, wind undercatch or overflow is simulated.
 * Every output is expressed as rainfall-equivalent millimetres.
 */
export function simulate(conditions: Conditions): GaugeResult {
  const reference = clampFinite(conditions.rainfall, 0, 60)
  const hours = clampFinite(conditions.delayHours, 0, 24)
  const wind = clampFinite(conditions.wind, 0, 6)
  const sunshineFactor = conditions.sunshine === 'sunny' ? 0.18 : 0.07
  const openRate = sunshineFactor * (1 + wind * 0.14)
  const openLoss = Math.min(reference, openRate * hours)
  const improvedLoss = Math.min(reference, openRate * hours * 0.16)
  return {
    reference,
    open: reference - openLoss,
    improved: reference - improvedLoss,
    openLoss,
    improvedLoss,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

/** Load only well-formed records; persisted readings are re-derived from conditions. */
export function validTrials(raw: unknown): Trial[] {
  let candidate = raw
  if (typeof candidate === 'string') {
    try { candidate = JSON.parse(candidate) as unknown } catch { return [] }
  }
  if (!Array.isArray(candidate)) return []
  const ids = new Set<string>()
  const rows: Trial[] = []
  for (const item of candidate.slice(-MAX_TRIALS)) {
    if (!isRecord(item) || !isRecord(item.conditions)) continue
    const conditions = item.conditions
    if (
      typeof item.id !== 'string' || !item.id.trim() || item.id.length > 128 || ids.has(item.id) ||
      typeof item.createdAt !== 'string' || !Number.isFinite(Date.parse(item.createdAt)) ||
      !inRange(conditions.rainfall, 0, 60) || !inRange(conditions.delayHours, 0, 24) ||
      !inRange(conditions.wind, 0, 6) ||
      (conditions.sunshine !== 'sunny' && conditions.sunshine !== 'cloudy') ||
      !inRange(item.open, 0, conditions.rainfall) || !inRange(item.improved, 0, conditions.rainfall)
    ) continue
    const clean: Conditions = {
      rainfall: conditions.rainfall,
      delayHours: conditions.delayHours,
      sunshine: conditions.sunshine,
      wind: conditions.wind,
    }
    const result = simulate(clean)
    ids.add(item.id)
    rows.push({ id: item.id, conditions: clean, open: result.open, improved: result.improved, createdAt: item.createdAt })
  }
  return rows
}

/** Missing observations remain missing. Count allows the UI to identify partial sums. */
export function weekTotal(rows: readonly WeekRow[], key: 'open' | 'improved' | 'reference'): { total: number; count: number } {
  let total = 0
  let count = 0
  for (const row of rows) {
    const value = row[key]
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      total += value
      count += 1
    }
  }
  return { total, count }
}

export const WEEK_DEMO_NOTE = '教学示例：参考列是同地、同场降雨的理想值，并非真实气象站记录。每天独立收集，读数后倒空；第7天把7次降雨量相加，不能求平均。实际活动请填入当地气象站同一起止时段的数据。'

const demoConditions: Conditions[] = [
  { rainfall: 12, delayHours: 6, sunshine: 'cloudy', wind: 2 },
  { rainfall: 0, delayHours: 12, sunshine: 'sunny', wind: 3 },
  { rainfall: 7.5, delayHours: 8, sunshine: 'sunny', wind: 1 },
  { rainfall: 23, delayHours: 4, sunshine: 'cloudy', wind: 4 },
  { rainfall: 3, delayHours: 12, sunshine: 'sunny', wind: 3 },
  { rainfall: 0, delayHours: 10, sunshine: 'cloudy', wind: 2 },
  { rainfall: 16, delayHours: 6, sunshine: 'sunny', wind: 2 },
]

/** Values are rounded to match a classroom record sheet, once per observation. */
export const WEEK_DEMO: WeekRow[] = demoConditions.map((conditions, index) => {
  const result = simulate(conditions)
  const weather = conditions.sunshine === 'sunny' ? '雨后晴朗' : '雨后阴天'
  return {
    day: index + 1,
    open: Math.round(result.open * 10) / 10,
    improved: Math.round(result.improved * 10) / 10,
    reference: result.reference,
    note: conditions.rainfall === 0
      ? '无雨；当天从空容器开始'
      : `${weather}；风速 ${conditions.wind} m/s；雨停后 ${conditions.delayHours} 小时读数`,
  }
})
