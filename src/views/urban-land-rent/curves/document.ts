import { BID_TYPES, MAX_DISTANCE, type LandUse } from '../model'

export interface CurvePoint {
  distance: number
  rent: number
}

/** The complete persisted work: four student curves, without identity or history. */
export interface CurveDocument {
  curves: Record<LandUse, CurvePoint[]>
}

export const MAX_CURVE_POINTS = 128

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Validate external JSON and copy only the supported curve fields. */
export function readCurveDocument(value: unknown): CurveDocument {
  if (!isRecord(value) || !isRecord(value.curves)) {
    throw new Error('Curve data must contain four land-use curves.')
  }
  const curves = {} as CurveDocument['curves']
  for (const { id } of BID_TYPES) {
    const source = value.curves[id]
    if (!Array.isArray(source) || source.length < 2 || source.length > MAX_CURVE_POINTS) {
      throw new Error(`${id}: a curve must contain 2 to ${MAX_CURVE_POINTS} points.`)
    }
    const points = source.map((point: unknown): CurvePoint => {
      if (!isRecord(point)
        || typeof point.distance !== 'number' || !Number.isFinite(point.distance)
        || point.distance < 0 || point.distance > MAX_DISTANCE
        || typeof point.rent !== 'number' || !Number.isFinite(point.rent)
        || point.rent < 0) {
        throw new Error(`${id}: invalid distance or rent.`)
      }
      return { distance: point.distance, rent: point.rent }
    })

    for (let i = 1; i < points.length; i += 1) {
      if (points[i]!.distance <= points[i - 1]!.distance) {
        throw new Error(`${id}: curve distances must be strictly increasing.`)
      }
    }
    curves[id] = points
  }
  return { curves }
}

export function parseCurveDocument(json: string): CurveDocument {
  return readCurveDocument(JSON.parse(json) as unknown)
}

export function serializeCurveDocument(document: CurveDocument): string {
  return JSON.stringify(readCurveDocument(document))
}
