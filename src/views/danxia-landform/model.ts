import { clamp, fbm, hash, mix, smooth } from '@/components/common/landform-lab/math'
import type { Conditions, Shot } from '@/components/common/landform-lab/types'
import { relief } from './morphology'
import { drainage, riverWidth, riverX } from './drainage'
export { riverWidth, riverX } from './drainage'
export const DEFAULTS = { rain: 1, joints: 0, retreat: 1 }
export const cutPosition = (p: number) => 180 + 6020 * smooth(.32, .43, p)
export const history = (p: number) => ({ sediment: smooth(0, .16, p), cement: smooth(.12, .25, p), uplift: smooth(.25, .38, p) })
// Pull back continuously as the basin rises; keep a basin-wide view throughout uplift.
export function overviewShot(p: number, c: Conditions): Shot {
  const y = riverHeight(-100, Math.min(p, .23), c), q = smooth(.23, .38, p)
  return { position: [mix(330, 590, q), mix(y + 320, 1010, q), mix(760, 2130, q)], target: [mix(-20, -180, q), mix(y, 268, q), mix(-180, -850, q)] }
}
export function amount(p: number, c: Conditions) { return clamp(smooth(.38, .98, p) * [.58, .86, 1][c.rain!]!) }
export function jointDistance(x: number, z: number, dense: number) {
  x += 45 * (fbm(x * .0015, z * .0015) - .5); z = (z + 55 * (fbm(x * .0017 + 4, z * .0017) - .5)) / 1.35
  const scale = dense ? 560 : 1080, gx = Math.floor(x / scale), gz = Math.floor(z / scale); let a = 1e9, b = 1e9
  for (let i = -1; i <= 1; i++)for (let j = -1; j <= 1; j++) { const n = (gx + i) * 31 + (gz + j) * 97, px = (gx + i + .13 + hash(n) * .74) * scale, pz = (gz + j + .13 + hash(n + 11) * .74) * scale, d = Math.hypot(x - px, z - pz); if (d < a) { b = a; a = d } else if (d < b) b = d }
  return (b - a) * .5
}
export function field(x: number, z: number, joints: number) {
  const stream = drainage(x, z), shape = relief(x, z)
  const basinRadius = Math.hypot(x / 760, (z + 60) / 1160)
  const rim = (190 + 95 * fbm(x * .003 + 8, z * .003 + 3)) * smooth(.38, 1.05, basinRadius) * smooth(180, 370, stream.r)
  const top = 430 - z * .025 + 125 + 58 * fbm(x * .00065 + 26, z * .00065 + 41) + 18 * shape.fold
  const joint = jointDistance(x + 170 * (shape.crag - .5), z + 110 * (shape.fold - .5), joints)
  const gully = (1 - smooth(0, 80, joint)) * smooth(.28, .72, shape.fold)
  const valley = fbm(x * .0027 + 17, z * .0022)
  // A weathered foot slope rises unevenly above the alluvial floor. Narrow
  // joints only deepen where runoff can get at them, not across every summit.
  const split = (joints ? 103 : 43) * gully
  const flank = shape.apron - split * .65
  const crest = shape.cap - split
  const scarp = shape.edge - split * .82
  const bench = shape.outer * smooth(-92, 52, shape.backEdge)
  const upland = Math.max(flank, mix(flank, shape.backTop - split, bench))
  const bank = stream.bank
  const head = Math.min(124, stream.head)
  const shoal = 3.6 * smooth(-17, 19, bank)
  const slope = 185 + 375 * valley + 85 * shape.fold
  const shelf = 18 + 128 * smooth(.24, .76, fbm(x * .0022 + 67, z * .0023))
  return {
    x, z, basinRim: rim, basinGrade: 160 * (1 - smooth(-1300, -350, z)), top,
    river: stream.r, bank, head, shoal, shelf, slope, scarp, crest, upland, fold: shape.fold, crag: shape.crag
  }
}
export function fromField(f: ReturnType<typeof field>, p: number, c: Conditions) {
  const d = amount(p, c), datum = 430 - f.z * .025, bed = datum - 350 * d
  // Retreat consumes the inherited upland. Sculpt the lower ramp and the
  // overlying cliff separately, retaining both projecting spurs and recesses.
  const retreat = d * (c.retreat ? 64 : 25), wall = f.scarp - retreat
  const ledge = .28 * smooth(-119, -39, wall) + .72 * smooth(-42, 34 + 45 * f.fold, wall)
  const rock = Math.max(f.upland, mix(f.upland, f.crest, ledge))
  const worn = Math.min(f.top, bed + rock)
  const land = mix(f.top, worn, smooth(.01, .72, d))
  const rise = Math.max(0, f.bank - 7)
  const flank = Math.max(0, rise - f.shelf * d) / (f.slope * (.48 + .62 * d))
  const floodplain = bed + f.head + f.shoal
  const cut = floodplain + rise * (.085 + .18 * f.crag) + smooth(0, 1, flank) * (.53 + .38 * f.fold) * Math.max(0, f.top - floodplain)
  const surface = Math.min(f.top, Math.max(floodplain, Math.min(land, cut)))
  if (p >= .38) return surface
  const h = history(p), fill = 160 * h.sediment - 22 * h.cement, rim = f.basinRim, joined = Math.max(rim, fill) + Math.pow(Math.max(0, 14 - Math.abs(rim - fill)), 2) / 56
  const width = riverWidth(f.z, p)
  const deposits = -35 + joined + f.basinGrade - .018 * f.z - 2.6 * (1 - smooth(width * .58, width * .98, f.river))
  return mix(deposits, surface, h.uplift)
}
export const height = (x: number, z: number, p: number, c: Conditions) => fromField(field(x, z, c.joints!), p, c)
export const riverHeight = (z: number, p: number, c: Conditions) => p < .38 ? height(riverX(z), z, p, c) + .85 + .95 * (1 - smooth(.18, .32, p)) : 430 - z * .025 - 350 * amount(p, c) + .85
export const OUTCROP = { x: -830, z: -78 }
// Keep the eye and the view line inside the meandering channel at every stage.
export function valleyShot(p: number, c: Conditions) {
  const position: [number, number, number] = [riverX(160), riverHeight(160, p, c) + 90, 160], target: [number, number, number] = [riverX(0), riverHeight(0, p, c) + 12, 0]
  let lift = 0; for (let i = 0; i <= 40; i++) { const t = i / 40, x = mix(position[0], target[0], t), z = mix(position[2], target[2], t), y = mix(position[1], target[1], t); lift = Math.max(lift, height(x, z, p, c) + 14 - y) } position[1] += lift; target[1] += lift; return { position, target }
}
// The section samples the same fixed locations throughout playback.
const sections = new Map<number, ReturnType<typeof field>[]>()
export function profile(p: number, c: Conditions) {
  let row = sections.get(c.joints!)
  if (!row) {
    row = Array.from({ length: 101 }, (_, i) => field(-950 + i * 19, 0, c.joints!))
    sections.set(c.joints!, row)
  }
  return row.map(f => fromField(f, p, c))
}
export function removed(p: number, c: Conditions) {
  if (p < .38) return 0
  const sum = (x: number[]) => x.reduce((a, b) => a + b, 0)
  const initial = sum(profile(.38, c))
  return (initial - sum(profile(p, c))) / initial * 100
}
