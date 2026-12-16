import { clamp, fbm, hash, mix, smooth } from '@/components/common/landform-lab/math'
import type { Conditions } from '@/components/common/landform-lab/types'
import { bridgeBankRelief } from './natural-bridge-shape'
import { jointDistance } from './surface-joints'
export const DEFAULTS = { water: 1, co2: 0, rock: 0 }
export const SPRING_X = 225, RIVER_END = 4500
export const PIT = { x: 80, z: 0, radius: 58 }
export const DOLINE = { x: -60, z: 0, rx: 112, rz: 94 }
// The east divide separates this shallow closed basin from the collapse pit.
// Use this same irregular rim to measure relief and to seed surface runoff.
export function dolineRadius(a: number) {
  return (1 - .34 * smooth(.25, 1, Math.cos(a))) * (1 + .047 * Math.sin(3 * a) + .028 * Math.sin(5 * a))
}
export const pitRadius = (a: number) => PIT.radius * (1 + .10 * Math.sin(2 * a) + .035 * Math.sin(5 * a) + .02 * Math.sin(9 * a))
export function pitCollapse(p: number, c: Conditions) { return smooth(.72, .93, dissolution(p, c)) }
export function dissolution(p: number, c: Conditions) { return c.rock === 1 ? 0 : 1 - Math.exp(-clamp(p) * 3 * [.6, 1, 1.4][c.water!]! * [1, 1.35][c.co2!]!) }
export function progressForDissolution(d: number, c: Conditions) { return c.rock === 1 ? 1 : clamp(-Math.log(1 - Math.min(.999999, clamp(d))) / (3 * [.6, 1, 1.4][c.water!]! * [1, 1.35][c.co2!]!)) }
export const KARREN = { x: -145, z: 145, radius: 46 }
export const STONE_FOREST = { x: -270, z: 370, radius: 68 }
// Unequal, interrupted joints cut into a common limestone bed. A long joint
// can drain several shorter fractures; a blind one leaves a spur or a saddle.
type Joint = readonly [cross: number, along: number, halfLength: number, slope: number, width: number, depth: number]
function jointCut(u: number, v: number, joints: readonly Joint[]) {
  let cut = 0
  for (const [x, z, length, slope, width, depth] of joints) {
    const t = (v - z) / length
    if (Math.abs(t) >= 1) continue
    const side = (u - x - slope * (v - z)) / width
    if (Math.abs(side) > 2.3) continue
    const end = 1 - smooth(.56, 1, Math.abs(t))
    const r = Math.abs(side) * (side > 0 ? .90 : 1.15)
    const core = 1 - smooth(.23, .84, r)
    const shoulder = 1 - smooth(.05, 1.68, r)
    cut = Math.max(cut, depth * end * (.7 * core + .3 * shoulder))
  }
  return cut
}
const forestJoints: Joint[] = [
  [-47, 3, 31, -.18, 4.6, .88], [-35, -18, 39, .09, 5.7, .98], [-26, 36, 28, .20, 3.4, .72],
  [-20, -6, 52, -.22, 4.6, .9], [-5, -23, 31, .22, 3.3, .81], [-4, 31, 25, .32, 5.4, .97],
  [7.4, 3, 64, -.03, 6.2, 1], [18, -25, 34, -.17, 3.3, .69], [21, 14, 21, .31, 4.2, .82],
  [33, -7, 54, -.21, 5.6, .96], [49, 7, 34, .19, 3.8, .8]
]
const forestBreaks: Joint[] = [
  [-38, 8, 38, .35, 5, .81], [-27, -26, 27, .13, 3.6, .73], [-15, 21, 31, .22, 4.3, .99],
  [-4, -17, 44, -.32, 5.6, .95], [12, 24, 22, -.51, 4.1, .86], [18, -31, 29, .32, 3.7, .83],
  [29, 3, 28, .14, 6, .97], [39, -14, 35, -.22, 3.2, .73], [32, 31, 27, -.44, 4.7, .94],
  [-23, 3, 10, .3, 2.4, .49], [3, 0, 15, .34, 2.4, .69], [12, -37, 13, .21, 2.2, .42]
]
export function stoneForestRelief(x: number, z: number) {
  if (x * x + z * z > 68 * 68) return 0
  const lean = .54 * z, warp = fbm(x * .11, z * .09) - .5
  const u = x - lean + 3.6 * warp + 1.85 * Math.sin(.17 * z + .04 * x) + .56 * Math.sin(z * .58 + x * .21)
  const v = z + .33 * x + 5.1 * (fbm(z * .073, x * .08) - .5) + 1.3 * Math.sin(.21 * x + .18 * z)
  const split = Math.max(jointCut(u, v, forestJoints), jointCut(v, u, forestBreaks))
  // Linked shoulders, short weathered blocks and tall blades coexist. A
  // displaced weathering front cuts facets on one side of each sloping crown.
  const body = fbm(.041 * u + 2, .029 * v + 4)
  const exposure = smooth(.24, .77, body)
  const flutes = fbm(.23 * u + 6, .095 * v)
  const edge = Math.abs(2 * flutes - 1)
  const teeth = fbm(.19 * v, .14 * u + 2)
  const blade = smooth(.37, .84, teeth) * (1 - smooth(.18, .61, edge))
  const cap = Math.abs(fbm(.36 * v + .4, .32 * u) - .5)
  const slab = smooth(.36, .66, fbm(v * .043 + 14, u * .059))
  const top = 14 + 17 * exposure + 9 * blade + 7 * (flutes - .42) + 6 * warp - 6 * smooth(.16, .36, cap)
  const crown = mix(top, 15 + 19 * exposure + 4 * blade + 5 * warp - 5 * smooth(.21, .39, cap), slab)
  const recess = 1 - smooth(.20, .49, fbm(u * .057, v * .036))
  const wall = mix(1 - split, 1 - smooth(.20, .78, split), .25 + .7 * slab)
  const height = crown * wall * (.99 - .81 * recess)
  return (height + 2.5 * body - 2.4) * (1 - smooth(44, 64, Math.hypot(x, z)))
}
const runnels: Joint[] = [
  [-38, -2, 24, -.16, 2.2, .58], [-31, -10, 30, .08, 2.8, .91], [-21, 7, 29, -.16, 3, .78],
  [-13, -5, 38, .07, 3.3, .95], [-6.4, -14, 22, -.2, 1.9, .61], [-1, 7, 47, -.02, 3.7, 1],
  [7, -17, 24, .14, 2.4, .86], [11, 23, 23, -.17, 2.7, .89], [18, 0, 42, -.04, 3.1, .97],
  [23, -14, 20, .17, 2.8, .68], [33, 7, 30, -.11, 3.2, .88]
]
const sideJoints: Joint[] = [
  [-23, 12, 21, -.22, 2.6, .76], [-13, -18, 14, .23, 1.9, .71], [-2, -9, 14, -.33, 2.3, .84],
  [8, 10, 25, .28, 2.4, .83], [19, -17, 16, -.42, 3.2, .74], [29, 8, 16, .26, 1.9, .59],
  [9, -23, 9, .44, 2.3, .53], [-7, 15, 11, .55, 2, .48], [22, 21, 16, -.32, 2.9, .77]
]
export function karrenRelief(x: number, z: number) {
  if (x * x + z * z > 46 * 46) return 0
  const u = x + .31 * z + 1.4 * Math.sin(z * .14 + x * .03) + 2.8 * (fbm(x * .14, z * .08) - .5)
  const v = z - .44 * x + 3.7 * (fbm(z * .15, x * .09) - .5)
  const slot = jointCut(u, v, runnels), cross = jointCut(v, u, sideJoints)
  const ribs = fbm(.38 * u + .4, .082 * v + 1)
  const grain = fbm(.17 * u + 4, .11 * v)
  const high = 1 + 6.3 * smooth(.23, .80, grain) + 4.4 * (ribs - .4)
  const notch = 1 - smooth(.07, .34, Math.abs(ribs * 2 - 1))
  const trough = Math.max(slot, cross)
  const weathered = high - 1.65 * notch - 1.8 * (1 - smooth(.24, .63, fbm(.08 * x, .05 * z)))
  return mix(weathered, -2.6 + .6 * ribs, trough) * (1 - smooth(29, 46, Math.hypot(x, z)))
}
// Compose differently sized massifs around open valleys. Detail never comes from
// placing a cloned cone at every grid intersection.
const heroPeaks = [
  { x: -220, z: -170, rx: 170, rz: 145, h: 230, seed: 21 }, { x: -390, z: -260, rx: 210, rz: 150, h: 208, seed: 34 },
  { x: -100, z: -330, rx: 135, rz: 190, h: 251, seed: 52 }, { x: 190, z: -305, rx: 59, rz: 72, h: 228, seed: 62 },
  { x: 405, z: -340, rx: 73, rz: 61, h: 202, seed: 78 }, { x: 345, z: 389, rx: 55, rz: 77, h: 176, seed: 90 },
  { x: 520, z: -248, rx: 54, rz: 46, h: 185, seed: 42 }, { x: 518, z: 361, rx: 74, rz: 61, h: 212, seed: 73 },
  { x: -370, z: 200, rx: 155, rz: 130, h: 185, seed: 99 }
]
function peakShape(x: number, z: number, px: number, pz: number, rx: number, rz: number, h: number, seed: number) {
  if (Math.max(Math.abs(x - px), Math.abs(z - pz)) > 2.2 * Math.max(rx, rz)) return 0
  const turn = hash(seed + 27) * Math.PI, dx = x - px, dz = z - pz, u = (dx * Math.cos(turn) + dz * Math.sin(turn)) / rx, v = (-dx * Math.sin(turn) + dz * Math.cos(turn)) / rz
  const angle = Math.atan2(v, u), r = Math.hypot(u, v) * (1 + .095 * Math.sin(angle * 3 + seed) + .045 * Math.sin(angle * 7 + seed) + .027 * Math.sin(angle * 11 - seed))
  if (r > 1.8) return 0
  // Lean and split exposed limestone shoulders. A narrower summit remains
  // attached to its pedestal. Adjacent western peaks share broad lower slopes.
  const tower = smooth(-140, 170, px)
  const cone = Math.exp(-1.28 * Math.pow(r, 1.42)) * (1 - smooth(1.25, 1.80, r))
  const bluff = Math.exp(-1.26 * Math.pow(r, 3.75)) * (1 - .16 * smooth(0, .64, r)) * (1 - smooth(1.05, 1.55, r))
  const shoulder = Math.exp(-3.5 * ((u - .37) ** 2 + (v + .26) ** 2)) * (.34 + hash(seed + 7) * .12)
  const rib = u + .35 * v, flute = Math.abs(Math.sin(5.7 * rib + seed + .38 * Math.sin(v * 4)))
  const scallop = smooth(.24, .9, r) * (1 - smooth(1., 1.55, r))
  const seam = (1 - smooth(.02, .34, flute)) * scallop
  const spur = Math.exp(-((u + .52) ** 2 * 8 + (v - .26) ** 2 * 5))
  const main = mix(cone, bluff, tower), face = main + shoulder * (1 - main) * .56
  const ledge = .15 * spur + .12 * Math.sin(u * 4.2 - v * 1.55 + seed) * smooth(.12, .53, r)
  const karst = mix(face, Math.max(face * .55, face * (1 + ledge - .21 * seam)), .55 + .45 * tower)
  const rough = .845 + .255 * fbm(x * .017 + seed, z * .017)
  return h * karst * rough
}
export function field(x: number, z: number) {
  const cell = 285, gx = Math.floor(x / cell), gz = Math.floor(z / cell), tower = smooth(-140, 170, x); let peak = 0
  for (let i = -2; i <= 2; i++)for (let j = -2; j <= 2; j++) {
    const n = (gx + i) * 137 + (gz + j) * 319, px = (gx + i + .10 + hash(n) * .80) * cell, pz = (gz + j + .10 + hash(n + 6) * .80) * cell
    if (Math.hypot(px, pz) < 560) continue
    const plains = smooth(100, 800, px) * smooth(-800, 500, pz)
    if (hash(n + 51) < .13 + plains * .48) continue
    const localTower = smooth(-140, 170, px), rx = mix(155, 85, localTower) + hash(n + 9) * 62, rz = mix(145, 78, localTower) + hash(n + 12) * 63
    peak = Math.max(peak, peakShape(x, z, px, pz, rx, rz, 80 + hash(n + 19) * 170, n))
  }
  for (const p of heroPeaks) peak = Math.max(peak, peakShape(x, z, p.x, p.z, p.rx, p.rz, p.h, p.seed))
  const joint = jointDistance(x, z), initial = 300 + 9 * fbm(x * .005, z * .005) - .9 * (1 - smooth(.5, 5, joint))
  const sharedBase = (1 - tower) * (30 + 22 * fbm(x * .004, z * .004)), plain = 12 + 5 * fbm(x * .003, z * .003)
  const target = Math.min(291, plain + sharedBase + peak)
  const pitBasin = 1 - smooth(75, 165, Math.hypot(x - PIT.x, z)), basinFloor = 68 + 13 * fbm(x * .015, z * .015) + .035 * z, aroundPit = mix(target, basinFloor, pitBasin)
  const kr = 1 - smooth(38, 80, Math.hypot(x - KARREN.x, z - KARREN.z)), limestoneFloor = 92 - (z - KARREN.z) * .20
  const dx = (x - DOLINE.x) / DOLINE.rx, dz = (z - DOLINE.z) / DOLINE.rz
  const basinR = Math.hypot(dx, dz) / dolineRadius(Math.atan2(dz, dx))
  const basin = 23 + (50 + 8 * fbm(x * .012, z * .012)) * smooth(0, 1.08, basinR)
  const withDoline = mix(aroundPit, basin, 1 - smooth(.93, 1.35, basinR))
  const local = mix(withDoline, limestoneFloor, kr) + karrenRelief(x - KARREN.x, z - KARREN.z), sf = 1 - smooth(60, 110, Math.hypot(x - STONE_FOREST.x, z - STONE_FOREST.z))
  const pinnacle = stoneForestRelief(x - STONE_FOREST.x, z - STONE_FOREST.z)
  const final = mix(local, 106 - .12 * (z - STONE_FOREST.z), sf) + pinnacle
  // Faster early removal near the drain gives way to outward slope retreat.
  // Deep joints between stone pinnacles become legible later than shallow runnels.
  const retreat = 20 * smooth(.08, .52, basinR) * (1 - smooth(.56, 1, basinR)) - pinnacle
  const incision = Math.min(14, (initial - final) * .24) * (1 - smooth(3, 18, joint))
  const n = z - outletZ(x), a = Math.abs(n)
  const channel = waterLevel(x) - 2.5 + 3.5 * smooth(7, 23, a) + bridgeBankRelief(x, n) + 4 * smooth(25, 115, a)
  const weight = (1 - smooth(105, 360, a)) * smooth(140, 225, x)
  return { x, z, initial, joint, target: final, delay: retreat - incision, channel, weight }
}
export function outletZ(x: number) { return 38 * Math.sin((x - 140) * .0045) + 14 * Math.sin((x - 140) * .009) }
export function waterLevel(x: number) { return -43 - .04 * x }
// One documented drainage history, not a universal prerequisite for every cave.
export function groundwaterLevel(x: number, p: number, c: Conditions) { return waterLevel(x) + 80 * (1 - smooth(.30, .67, dissolution(p, c))) }
export function fromField(f: ReturnType<typeof field>, p: number, c: Conditions) {
  return surfaceAt(f, dissolution(p, c))
}
export function surfaceAt(f: ReturnType<typeof field>, d: number) {
  const base = mix(f.initial, f.target, d) + f.delay * d * (1 - d)
  return base - Math.max(0, base - f.channel) * f.weight * smooth(.18, .60, d)
}
export const height = (x: number, z: number, p: number, c: Conditions) => fromField(field(x, z), p, c)
export function caveSize(p: number, c: Conditions) { return smooth(.01, .65, dissolution(p, c)) }
export function caveFloor(x: number) { return waterLevel(x) - 1.1 }
export function caveCeiling(x: number, size: number) { const chamber = 25 + 28 * Math.exp(-Math.pow((x + 22) / 75, 2)) + 8 * Math.pow(Math.sin(x * .036), 2); return caveFloor(x) + .5 + size * chamber }
export const caveRadius = (x: number, size: number) => .5 + size * (25 + 5 * Math.pow(Math.sin(x * .03), 2))
export function cavePoint(x: number, a: number, size: number): [number, number, number] { const lo = caveFloor(x), hi = caveCeiling(x, size); return [x, (lo + hi) / 2 + (hi - lo) / 2 * Math.cos(a) + size * .7 * Math.sin(x * .19 + a * 7) * Math.pow(Math.sin(a), 2), -caveRadius(x, size) * Math.sin(a)] }
export function caveBounds(x: number, z: number, size: number) { const a = Math.asin(clamp(-z / caveRadius(x, size))); return { floor: cavePoint(x, Math.PI - a, size)[1], ceiling: cavePoint(x, a, size)[1] } }
export function deposition(p: number, c: Conditions) { return smooth(.67, .94, dissolution(p, c)) }
export const profile = (p: number, c: Conditions) => Array.from({ length: 101 }, (_, i) => height(-180 + i * 3.6, 0, p, c))
export function lowering(p: number, c: Conditions) { const a = profile(0, c), b = profile(p, c); return a.reduce((sum, y, i) => sum + y - b[i]!, 0) / a.reduce((sum, y) => sum + y, 0) * 100 }
