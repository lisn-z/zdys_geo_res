import { BID_TYPES, bids, type LandUse } from '../model'
import type { CurvePoint } from './document'

/** Teaching samples span the city; they are never copied into student curves automatically. */
export const CURVE_SAMPLES = Object.fromEntries(BID_TYPES.map(({ id }) => [
  id, [0, 4, 8, 10, 14].map(distance => ({ distance, rent: bids(distance)[id] })),
])) as Record<LandUse, CurvePoint[]>
