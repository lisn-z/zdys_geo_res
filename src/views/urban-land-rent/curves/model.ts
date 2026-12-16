import { BID_TYPES, MAX_DISTANCE, type BidValues, type LandUse } from '../model'
import { readCurveDocument, type CurveDocument, type CurvePoint } from './document'
import { exactSegmentIntersection } from './intersection'

export interface CurveZone {
  from: number
  to: number
  /** Open-interval leaders. At exact boundaries use curveLeaders; [] means no positive bid. */
  uses: LandUse[]
}

/** Rendering input, derived from the saved curves rather than saved separately. */
export interface CurveCityPlan {
  document: CurveDocument
  zones: CurveZone[]
  /** Derived positive ties at exact crossing coordinates; never persisted. */
  intersections: { distance: number; uses: LandUse[] }[]
}

// Treat only floating-point roundoff as equal bids. An absolute tolerance
// would turn distinct tiny positive rents into wide artificial tied districts.
const BID_ROUNDOFF = 8 * Number.EPSILON

/** Join actual student points; no bid exists before the first or after the last. */
function rawRent(points: CurvePoint[], distance: number): number {
  if (distance < points[0]!.distance || distance > points[points.length - 1]!.distance) return 0
  let end = 1
  while (end < points.length - 1 && distance > points[end]!.distance) end += 1
  const a = points[end - 1]!
  const b = points[end]!
  const t = (distance - a.distance) / (b.distance - a.distance)
  // The convex form preserves a tiny positive endpoint beside a huge rent.
  return a.rent * (1 - t) + b.rent * t
}

/** Plot only the student's actual points, without inferred endpoints. */
export function curvePlotPoints(points: CurvePoint[]): CurvePoint[] {
  return points.map(point => ({ ...point }))
}

/** Input must be a document returned by readCurveDocument or the curve service. */
export function curveBids(document: CurveDocument, distance: number): BidValues {
  if (!Number.isFinite(distance)) throw new Error('Distance must be finite.')
  const values = {} as BidValues
  for (const { id } of BID_TYPES) values[id] = Math.max(0, rawRent(document.curves[id], distance))
  return values
}

/** Shared by placement hints and city generation; it never substitutes model bids. */
export function curveLeaders(document: CurveDocument, distance: number): LandUse[] {
  return leadersForBids(curveBids(document, distance))
}

/** A calculated crossing remains tied even if reevaluation loses a few ulps. */
export function curvePlanLeaders(plan: CurveCityPlan, distance: number): LandUse[] {
  const crossing = plan.intersections.find(item => item.distance === distance)
  return crossing ? [...crossing.uses] : curveLeaders(plan.document, distance)
}

function leadersForBids(values: BidValues): LandUse[] {
  const highest = Math.max(...Object.values(values))
  if (highest === 0) return []
  const tolerance = BID_ROUNDOFF * highest
  return BID_TYPES.filter(({ id }) => values[id] > 0
    && Math.abs(values[id] - highest) <= tolerance).map(({ id }) => id)
}

/** One-sided endpoint values for segments active throughout this open interval. */
function intervalBids(document: CurveDocument, left: number, right: number): [BidValues, BidValues] {
  const a = {} as BidValues
  const b = {} as BidValues
  for (const { id } of BID_TYPES) {
    const points = document.curves[id]
    const coversInterval = points[0]!.distance <= left
      && points[points.length - 1]!.distance >= right
    a[id] = coversInterval ? rawRent(points, left) : 0
    b[id] = coversInterval ? rawRent(points, right) : 0
  }
  return [a, b]
}

function intervalSegment(points: CurvePoint[], left: number, right: number): [CurvePoint, CurvePoint] | null {
  if (points[0]!.distance > left || points[points.length - 1]!.distance < right) return null
  let end = 1
  while (end < points.length - 1 && left >= points[end]!.distance) end += 1
  return [points[end - 1]!, points[end]!]
}

function sortedBreaks(values: number[]): number[] {
  return values.sort((a, b) => a - b).filter((value, i, sorted) =>
    i === 0 || value !== sorted[i - 1])
}

function sameUses(a: LandUse[], b: LandUse[]): boolean {
  return a.length === b.length && a.every((use, i) => use === b[i])
}

/**
 * Split at student vertices and intersections inside overlapping drawn ranges.
 * A range endpoint can jump to zero outside its curve: use each interval's own
 * active segments, never interpolate that jump across the neighbouring interval.
 * Then merge intervals with the same highest bidder. No district order is imposed.
 */
export function buildCurveCityPlan(input: CurveDocument): CurveCityPlan {
  const document = readCurveDocument(input)
  const vertices = sortedBreaks([0, MAX_DISTANCE, ...BID_TYPES.flatMap(({ id }) =>
    document.curves[id].map(point => point.distance))])
  const crossings = [...vertices]
  const crossingPairs = new Map<number, [LandUse, LandUse][]>()
  for (let i = 1; i < vertices.length; i += 1) {
    const left = vertices[i - 1]!
    const right = vertices[i]!
    const segments = BID_TYPES.map(({ id }) => intervalSegment(document.curves[id], left, right))
    // Valid document rents are nonnegative, so drawn segments cannot cross below zero.
    for (let u = 0; u < BID_TYPES.length; u += 1) {
      for (let v = u + 1; v < BID_TYPES.length; v += 1) {
        const first = BID_TYPES[u]!.id
        const second = BID_TYPES[v]!.id
        const firstSegment = segments[u]
        const secondSegment = segments[v]
        if (!firstSegment || !secondSegment) continue
        const crossing = exactSegmentIntersection(firstSegment, secondSegment)
        // A real crossing can coincide with another curve's vertex or a drawn
        // endpoint. Do not reject it based on rounded endpoint bid differences.
        if (crossing !== null && crossing >= left && crossing <= right) {
          crossings.push(crossing)
          const pairs = crossingPairs.get(crossing) ?? []
          if (!pairs.some(([a, b]) => a === first && b === second)) pairs.push([first, second])
          crossingPairs.set(crossing, pairs)
        }
      }
    }
  }

  const breaks = sortedBreaks(crossings)
  const zones: CurveZone[] = []
  for (let i = 1; i < breaks.length; i += 1) {
    const from = breaks[i - 1]!
    const to = breaks[i]!
    const [a, b] = intervalBids(document, from, to)
    const middle = {} as BidValues
    // Averaging segment rents also works when a tiny interval's x midpoint rounds to an endpoint.
    for (const { id } of BID_TYPES) middle[id] = a[id] / 2 + b[id] / 2
    const uses = leadersForBids(middle)
    const previous = zones[zones.length - 1]
    if (previous && sameUses(previous.uses, uses)) previous.to = to
    else zones.push({ from, to, uses })
  }
  const intersections = [...crossingPairs].map(([distance, pairs]) => {
    const leaders = new Set(curveLeaders(document, distance))
    // Three or four curves can share one crossing. Only the connected group
    // containing an actual leader is relevant; lower crossing pairs stay lower.
    for (let pass = 0; pass < BID_TYPES.length; pass += 1) {
      for (const [first, second] of pairs) {
        if (leaders.has(first) || leaders.has(second)) { leaders.add(first); leaders.add(second) }
      }
    }
    return { distance, uses: BID_TYPES.filter(({ id }) => leaders.has(id)).map(({ id }) => id) }
  }).filter(item => item.uses.length > 1).sort((a, b) => a.distance - b.distance)
  return { document, zones, intersections }
}
