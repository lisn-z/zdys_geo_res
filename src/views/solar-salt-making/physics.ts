import type { Conditions, ExperimentRecord, SaltReading } from './types'

/** All masses are kg, time is accumulated exposure hours in a teaching model. */
export const INITIAL_WATER = 8
export const INITIAL_SALT = 2
export const MAX_TIME = 36
/** Approximate NaCl-like solubility; kg dissolved salt per kg liquid water. */
export const SOLUBILITY = 0.36
export const DEFAULT_CONDITIONS: Conditions = { sunshine: 1, wind: 3 }
export const MODEL_NOTE = '加速教学模型：每次使用相同的 10 kg 卤水（8 kg 水、2 kg 盐），固定盐槽、空气湿度和近似恒温的溶解上限。时间表示累计曝晒时间，蒸发速率为示意设定，不是盐场实测值；不能据此预测实际产量或制作时间。'

const finite = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Normalize only calculation inputs; malformed stored records are rejected below. */
export function sanitizeConditions(value: unknown): Conditions {
  const input = value && typeof value === 'object' ? value as Partial<Conditions> : {}
  return {
    sunshine: clamp(finite(input.sunshine, DEFAULT_CONDITIONS.sunshine), 0.65, 1.35),
    wind: clamp(finite(input.wind, DEFAULT_CONDITIONS.wind), 0, 6),
  }
}

/**
 * Reduced evaporation/precipitation model, not an industrial yield estimator.
 * Sunlight and wind change water loss only. Salt never evaporates or appears.
 * A NaCl-like single solute reaches a fixed solubility limit; real seawater has
 * multiple salts, sequential precipitation and residual bittern not modeled here.
 */
export function simulate(conditions: Conditions, elapsed: number): SaltReading {
  const { sunshine, wind } = sanitizeConditions(conditions)
  const time = clamp(finite(elapsed, 0), 0, MAX_TIME)
  const rate = 0.42 * sunshine * (0.85 + 0.1 * wind)
  const dryTime = INITIAL_WATER / rate
  const firstCrystalTime = (INITIAL_WATER - INITIAL_SALT / SOLUBILITY) / rate
  const water = Math.max(0, INITIAL_WATER - rate * time)
  const dissolvedSalt = Math.min(INITIAL_SALT, SOLUBILITY * water)
  const crystals = INITIAL_SALT - dissolvedSalt
  // No solution remains at dryness: zero is a storage sentinel, NOT a 0% brine.
  // Consumers must display "—" / "已晒干" when water is zero.
  const concentration = water > 0 ? 100 * dissolvedSalt / (water + dissolvedSalt) : 0
  return {
    time, water, dissolvedSalt, crystals, concentration,
    evaporated: INITIAL_WATER - water, rate, firstCrystalTime, dryTime,
  }
}

/** Exact phase changes are included so a chart cannot miss crystallization onset. */
export function sampleSeries(conditions: Conditions, until = MAX_TIME): SaltReading[] {
  const end = clamp(finite(until, MAX_TIME), 0, MAX_TIME)
  const { firstCrystalTime, dryTime } = simulate(conditions, 0)
  const times = new Set<number>([0, end])
  for (let t = 0.5; t < end; t += 0.5) times.add(t)
  for (const t of [firstCrystalTime, dryTime]) if (t > 0 && t < end) times.add(t)
  return [...times].sort((a, b) => a - b).map(t => simulate(conditions, t))
}

/** Defensive load for browser-local records; ignores stale or corrupt entries. */
export function validRecords(raw: unknown): ExperimentRecord[] {
  if (!Array.isArray(raw)) return []
  const ids = new Set<string>()
  const output: ExperimentRecord[] = []
  for (const value of raw.slice(-100)) {
    if (!value || typeof value !== 'object') continue
    const r = value as Partial<ExperimentRecord>
    if (typeof r.id !== 'string' || !r.id.trim() || r.id.length > 128 || ids.has(r.id)) continue
    if (typeof r.name !== 'string' || !r.name.trim() || r.name.length > 80) continue
    if (typeof r.createdAt !== 'string' || !Number.isFinite(Date.parse(r.createdAt))) continue
    if (!r.conditions || typeof r.conditions !== 'object') continue
    const { sunshine, wind } = r.conditions
    if (typeof sunshine !== 'number' || !Number.isFinite(sunshine) || sunshine < 0.65 || sunshine > 1.35) continue
    if (typeof wind !== 'number' || !Number.isFinite(wind) || wind < 0 || wind > 6) continue
    output.push({ id: r.id, name: r.name.trim(), createdAt: r.createdAt, conditions: { sunshine, wind } })
    ids.add(r.id)
  }
  return output.slice(-6)
}
