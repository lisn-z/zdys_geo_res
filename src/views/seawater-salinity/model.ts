export type Current = 'none' | 'warm' | 'cold'
export type Ice = 'none' | 'freeze' | 'melt'
export interface Conditions {
  evap: number
  rain: number
  river: number
  opening: number
  current: Current
  ice: Ice
  iceRate: number
}

export const defaults: Readonly<Conditions> = {
  evap: 6,
  rain: 2,
  river: 1,
  opening: 75,
  current: 'none',
  ice: 'none',
  iceRate: 6,
}

export const initialSalinity = 35
export const referenceMass = 100
const initialSalt = (referenceMass * initialSalinity) / 1000
// The temperature of a current does not determine its salinity. These source
// waters are explicit classroom examples, shared by presets and manual edits.
export const sourceSalinity = { none: initialSalinity, warm: 36, cold: 32 } as const

export function evaluate(p: Conditions) {
  const evaporation = (referenceMass * p.evap) / 100
  const rainfall = (referenceMass * p.rain) / 100
  const runoff = (referenceMass * p.river) / 100
  const freeze = p.ice === 'freeze' ? (referenceMass * p.iceRate) / 100 : 0
  const melt = p.ice === 'melt' ? (referenceMass * p.iceRate) / 100 : 0
  const netFreshwater = rainfall + runoff + melt - evaporation - freeze
  const waterMass = referenceMass + netFreshwater
  // An idealized, bounded mixing fraction. The same mass enters and leaves.
  const exchangeFraction = 0.8 * (p.opening / 100) ** 2
  const exchangedMass = waterMass * exchangeFraction
  const saltOut = initialSalt * exchangeFraction
  const saltIn = (exchangedMass * sourceSalinity[p.current]) / 1000
  const netSalt = saltIn - saltOut
  const saltMass = initialSalt + netSalt
  return {
    waterMass,
    saltMass,
    salinity: (saltMass / waterMass) * 1000,
    waterRatio: waterMass / referenceMass,
    saltRatio: saltMass / initialSalt,
    budget: {
      evaporation,
      rainfall,
      runoff,
      freeze,
      melt,
      netFreshwater,
      exchangeFraction,
      exchangedMass,
      saltIn,
      saltOut,
      netSalt,
    },
  }
}
export type Result = ReturnType<typeof evaluate>

export const scenarios: { id: string; label: string; values: Partial<Conditions> }[] = [
  { id: 'evap', label: '仅蒸发作用', values: { evap: 6 } },
  { id: 'rain', label: '仅降水作用', values: { rain: 6 } },
  { id: 'river', label: '仅河流作用', values: { river: 6 } },
  { id: 'closedDry', label: '封闭海湾 · 蒸发旺盛', values: { evap: 8, rain: 1, opening: 0 } },
  { id: 'openDry', label: '开阔海湾 · 蒸发旺盛', values: { evap: 8, rain: 1, opening: 100 } },
  { id: 'closedWet', label: '封闭海湾 · 淡水充足', values: { evap: 2, rain: 8, river: 4, opening: 0 } },
  { id: 'openWet', label: '开阔海湾 · 淡水充足', values: { evap: 2, rain: 8, river: 4, opening: 100 } },
  { id: 'warm', label: '暖流示例 · 高盐来水', values: { opening: 50, current: 'warm' } },
  { id: 'cold', label: '寒流示例 · 低盐来水', values: { opening: 50, current: 'cold' } },
  { id: 'freeze', label: '只观察结冰', values: { ice: 'freeze', iceRate: 6 } },
  { id: 'melt', label: '只观察融冰', values: { ice: 'melt', iceRate: 6 } },
]
export function paramsFor(id: string): Conditions | undefined {
  const preset = scenarios.find((item) => item.id === id)
  if (preset) return { ...defaults, evap: 0, rain: 0, river: 0, opening: 0, ...preset.values }
}

export function seaStatus(opening: number) {
  return opening === 0
    ? '封闭'
    : opening <= 25
      ? '较封闭'
      : opening < 70
        ? '半开阔'
        : opening < 100
          ? '较开阔'
          : '开阔'
}

export function describe(p: Conditions) {
  const parts = [
    '蒸发 ' + p.evap + '%',
    '降水 ' + p.rain + '%',
    '径流 ' + p.river + '%',
    '海区' + seaStatus(p.opening) + '（连通程度 ' + p.opening + '%）',
  ]
  if (p.current !== 'none') parts.push(p.current === 'warm' ? '暖流示例' : '寒流示例')
  if (p.ice !== 'none') parts.push((p.ice === 'freeze' ? '结冰 ' : '融冰 ') + p.iceRate + '%')
  return parts.join(' · ')
}
