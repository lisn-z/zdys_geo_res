import { smooth } from '@/components/common/landform-lab/math'

// u follows a cross-section measured from the trunk channel. Both the rock
// surface and the water mesh use this coordinate, including their confluences.
export function riverX(z: number) {
  return 305 * Math.sin(z * .00132 + .25) + 137 * Math.sin(z * .00259 - .49) + 32 * Math.sin(z * .0048)
}
export function riverWidth(z: number, p: number) {
  return 121 + 22 * Math.sin(z * .00176 + .4) + 12 * Math.sin(z * .0038) + 5 * Math.sin(z * .009 + .6)
    + 25 * smooth(-600, 200, z) * (1 - smooth(.18, .38, p))
}
type Branch = { side: number; mouth: number; reach: number; grade: number; bend: number; phase: number; width: number }
export const branches: Branch[] = [
  { side: -1, mouth: 565, reach: 2140, grade: .40, bend: 160, phase: .1, width: 52 },
  { side: 1, mouth: -335, reach: 2230, grade: .51, bend: 152, phase: 2.5, width: 50 },
  { side: -1, mouth: -1350, reach: 2090, grade: .34, bend: 176, phase: 3.8, width: 42 },
  { side: 1, mouth: 1510, reach: 2110, grade: .38, bend: 195, phase: 4.7, width: 46 },
  { side: 1, mouth: -2250, reach: 1900, grade: .48, bend: 128, phase: 1.1, width: 41 }
]
export function branchZ(b: Branch, r: number) {
  return b.mouth - b.grade * r + b.bend * Math.sin(.0046 * r + b.phase) + 42 * Math.sin(.011 * r + b.phase * 3)
}
export function drainage(x: number, z: number) {
  const u = x - riverX(z), r = Math.abs(u), width = riverWidth(z, 1)
  let bank = r - width
  for (const b of branches) {
    if (b.side * u < 0 || r > b.reach + 400 || z > b.mouth + 750 || z < b.mouth - b.grade * b.reach - 740) continue
    const cross = Math.abs(z - branchZ(b, r)), end = Math.max(0, r - b.reach)
    const halfWidth = b.width * (1 - .225 * smooth(560, b.reach, r)) * (.95 + .09 * Math.sin(r * .014 + b.phase))
    bank = Math.min(bank, Math.hypot(cross, end) - halfWidth)
  }
  // The water plane inclines across the tributaries but levels out as they
  // enter the trunk. Its head decreases continuously toward the main valley.
  const head = .048 * Math.max(0, r - width * .85)
  return { bank, head, r }
}
export function dryLand(x: number, z: number, margin: number) {
  return drainage(x, z).bank > margin * 1.45 + 5
}
