import { smooth } from '@/components/common/landform-lab/math'

// A remnant of a limestone cave roof across the existing drainage corridor.
// Coordinates follow the river, so the opening and both abutments share its bed.
export const NATURAL_BRIDGE = { x: 960, halfSpan: 74, reach: 174 }
export function bridgeBankRelief(x: number, n: number) {
  const u = x - NATURAL_BRIDGE.x, a = Math.abs(n)
  const length = 1 - smooth(134 + 12 * Math.sin(n * .026), 245 + 14 * Math.sin(n * .043), Math.abs(u))
  return 122 * length * smooth(40, 91, a) * (1 - smooth(120, 215, a)) * (.94 + .06 * Math.sin(u * .016 + n * .027))
}
export function bridgeEdge(n: number) { return 36 + 5.7 * Math.sin(n * .047) + 3.6 * Math.sin(n * .113 + .7) + 1.2 * Math.sin(n * .31) }
export function bridgeRoof(u: number, n: number) {
  return 116 - 64 * Math.pow(Math.min(1, Math.abs(n) / 145), 1.7)
    + 6 * Math.sin(n * .041 + .6) + 2.2 * Math.sin(u * .14 + n * .07) + 1.25 * Math.cos(n * .30 + u * .10)
}
export function bridgeSoffit(u: number, n: number, d: number) {
  const span = 74 + 3 * Math.sin(u * .047), offset = 3 * Math.sin(u * .031) + 5.5
  const arch = Math.pow(Math.max(0, 1 - ((n + offset) / span) ** 2), .62)
  const growth = smooth(.36, .75, d)
  return -12 + (18 + 64 * growth) * arch + arch * (3.6 * Math.sin(n * .12 + u * .055) + 1.45 * Math.sin(u * .27) + 1.15 * Math.cos(n * .37 + u * .15))
}
// The first peripheral blocks move at ~.714. The last blocks bordering
// the retained arch finish falling and breaking up by .895.
export const bridgeOpening = (d: number) => smooth(.713, .895, d)
