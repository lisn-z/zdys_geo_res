/** Idealised single-centre teaching model. Values are relative, not actual rents. */
export type Mode = 'city' | 'curves' | 'surface'
export type LandUse = 'commercial' | 'residential' | 'industrial' | 'agricultural'
export type TransportLevel = 0 | 1 | 2
export type Site = 'a' | 'b'
export type BidValues = Record<LandUse, number>
export const MAX_DISTANCE = 14

export const BID_TYPES: { id: LandUse; name: string; color: string }[] = [
  { id: 'commercial', name: '商业', color: '#ef875f' },
  { id: 'residential', name: '住宅', color: '#6cb6d7' },
  { id: 'industrial', name: '工业', color: '#ae94d2' },
  { id: 'agricultural', name: '农业', color: '#98b971' },
]
export const SITE_A = { x: 8, z: 0 }
export const SITE_B = { x: -8, z: 0 }
export const MODEL_NOTE = '单中心、其他条件相同的理想化模型；数值为相对值，实际城市还受地形、规划与多中心结构等影响。'
const BONUSES: BidValues = { commercial: 34, residential: 4, industrial: 7, agricultural: 0 }

export function clampDistance(distance: number): number {
  if (Number.isNaN(distance)) return 0
  return Math.max(0, Math.min(MAX_DISTANCE, distance))
}

export function bids(distance: number): BidValues {
  const d = clampDistance(distance)
  return {
    commercial: Math.max(0, 104 - 18 * d),
    residential: Math.max(0, 71 - 7 * d),
    industrial: Math.max(0, 50 - 4 * d),
    agricultural: Math.max(0, 15 - .5 * d),
  }
}

export function rentAt(distance: number): number {
  const value = bids(distance)
  return Math.max(...Object.values(value))
}

function transportFactor(level: TransportLevel): number {
  return Number.isFinite(level) ? Math.max(0, Math.min(2, level)) / 2 : 0
}

function addTransport(value: BidValues, influence: number): BidValues {
  return {
    commercial: value.commercial + BONUSES.commercial * influence,
    residential: value.residential + BONUSES.residential * influence,
    industrial: value.industrial + BONUSES.industrial * influence,
    agricultural: value.agricultural + BONUSES.agricultural * influence,
  }
}

/** A and B are both 8 km from the CBD; only A receives improved access. */
export function siteBids(site: Site, transport: TransportLevel = 0): BidValues {
  return addTransport(bids(8), site === 'a' ? transportFactor(transport) : 0)
}

/** Passing a site applies that site's accessibility condition at the given distance. */
export function leaders(distance: number, transport: TransportLevel = 0, site?: Site): LandUse[] {
  const value = addTransport(bids(distance), site === 'a' ? transportFactor(transport) : 0)
  const highest = Math.max(...Object.values(value))
  if (highest <= 1e-9) return []
  return BID_TYPES.filter(type => Math.abs(value[type.id] - highest) < 1e-8).map(type => type.id)
}

// Compact C1 bump: both the value and slope vanish at the support boundary.
function bump(normalizedDistance: number): number {
  const t = Math.abs(normalizedDistance)
  if (t >= 1) return 0
  return (1 - t * t) ** 2
}

/** The surface is the highest bid, including a local station and access corridor. */
export function surfaceRent(x: number, z: number, transport: TransportLevel = 0): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0
  const radius = Math.hypot(x, z)
  const station = bump(Math.hypot(x - SITE_A.x, z) / 2)
  const corridor = 0.24 * bump((x - 5) / 5) * bump(Math.abs(z) / 0.85)
  // Smooth union stays in [0,1], gives exactly 1 at A and 0 at B and the CBD.
  const edge = bump(Math.max(0, radius - 8) / 2)
  const influence = (station + corridor * (1 - station)) * edge * transportFactor(transport)
  const value = addTransport(bids(radius), influence)
  return Math.max(...Object.values(value))
}
