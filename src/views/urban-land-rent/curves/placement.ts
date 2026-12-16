import { BID_TYPES, type BidValues, type LandUse } from '../model'
import { curveBids, curvePlanLeaders, type CurveCityPlan } from './model'

export type PlacementStatus = 'matched' | 'tied' | 'outbid' | 'no-bid'

export interface PlacementEvaluation {
  bids: BidValues
  selectedBid: number
  highestBid: number
  leaders: LandUse[]
  /** The highest student bid minus the selected use's bid, in relative rent units. */
  gap: number
  /** no-bid means all four bids are zero; a zero bid below a positive one is outbid. */
  status: PlacementStatus
}

export interface PreferredRange {
  from: number
  to: number
  includeFrom: boolean
  includeTo: boolean
}

/** Evaluate the submitted curves at this exact distance, including drawn endpoints. */
export function evaluatePlacement(plan: CurveCityPlan, use: LandUse, distance: number): PlacementEvaluation {
  const bids = curveBids(plan.document, distance)
  const selectedBid = bids[use]
  const highestBid = Math.max(...Object.values(bids))
  const leaders = curvePlanLeaders(plan, distance)
  const status: PlacementStatus = highestBid === 0
    ? 'no-bid'
    : leaders.includes(use)
      ? leaders.length > 1 ? 'tied' : 'matched'
      : 'outbid'
  return { bids, selectedBid, highestBid, leaders, gap: highestBid - selectedBid, status }
}

/**
 * All distances where this use has a positive highest bid, including ties.
 * Endpoint flags preserve drawn-range jumps and zero bids. An isolated winning
 * or tied point is represented by from === to with both flags true.
 * Pass the current plan from buildCurveCityPlan; no standard answer is consulted.
 */
export function findPreferredRanges(plan: CurveCityPlan, use: LandUse): PreferredRange[] {
  // Merged zones retain open-interval leaders, but can hide a tangent tie or a
  // zero at a student vertex. Keep every original vertex for exact point checks.
  const breaks = [
    ...plan.zones.flatMap(zone => [zone.from, zone.to]),
    ...plan.intersections.map(point => point.distance),
    ...BID_TYPES.flatMap(({ id }) => plan.document.curves[id].map(point => point.distance)),
  ].sort((a, b) => a - b).filter((value, i, sorted) => i === 0 || value !== sorted[i - 1])
  const included = breaks.map(distance => curvePlanLeaders(plan, distance).includes(use))
  const ranges: PreferredRange[] = []

  function append(range: PreferredRange): void {
    const previous = ranges[ranges.length - 1]
    if (previous && previous.to === range.from && (previous.includeTo || range.includeFrom)) {
      previous.to = range.to
      previous.includeTo = range.includeTo
    } else ranges.push(range)
  }

  let zoneIndex = 0
  for (let i = 0; i < breaks.length; i += 1) {
    const from = breaks[i]!
    if (included[i]) append({ from, to: from, includeFrom: true, includeTo: true })
    if (i === breaks.length - 1) break
    const to = breaks[i + 1]!
    while (zoneIndex < plan.zones.length && plan.zones[zoneIndex]!.to <= from) zoneIndex += 1
    const zone = plan.zones[zoneIndex]
    // Use the zone's open interior, not an x midpoint that may round to an endpoint.
    if (zone && zone.from <= from && zone.to >= to && zone.uses.includes(use)) {
      append({ from, to, includeFrom: included[i]!, includeTo: included[i + 1]! })
    }
  }
  return ranges
}
