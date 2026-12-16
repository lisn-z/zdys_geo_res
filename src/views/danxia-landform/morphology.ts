import { clamp, fbm, mix, noise, smooth } from '@/components/common/landform-lab/math'

// The spines trace successive outcrops of resistant sandstone. Nodes describe
// x, z, half-width and cap height above the valley. The intervening saddles,
// spurs and slopes are part of the same continuous height field.
type Node = [number, number, number, number]
const divides: Node[][] = [
  [[-2390, -670, 360, 306], [-1570, -410, 500, 430], [-1210, -110, 320, 360], [-795, -235, 305, 446], [-478, -85, 148, 352]],
  [[-1510, -420, 254, 349], [-1270, -920, 171, 245], [-935, -1140, 288, 388], [-780, -870, 121, 280]],
  [[-870, -2180, 138, 272], [-1230, -2000, 305, 440], [-1840, -2300, 464, 339], [-2630, -2020, 195, 260]],
  [[-2240, 1170, 390, 437], [-1510, 725, 206, 275], [-1150, 893, 256, 374], [-600, 1000, 168, 248], [-96, 1340, 338, 350]],
  [[-670, 1820, 170, 386], [-1320, 2160, 490, 340], [-2130, 1980, 232, 291]],
  [[655, -38, 122, 319], [755, 126, 156, 407], [827, 366, 86, 231]],
  [[1120, 143, 95, 239], [1350, 460, 257, 343], [1850, 233, 423, 409], [2600, 825, 406, 340]],
  [[713, 965, 102, 241], [1034, 1060, 138, 335], [1275, 909, 89, 202]],
  [[20, -1560, 130, 257], [336, -1360, 185, 343], [890, -1560, 365, 437], [1360, -1280, 260, 340], [2080, -1450, 327, 412]],
  [[-351, -2300, 185, 312], [35, -2260, 110, 264], [480, -2450, 270, 393], [1250, -2640, 226, 252]],
  [[1890, 2270, 512, 434], [1480, 1950, 266, 284], [1180, 1610, 142, 330]],
]
// Resistant isolated outliers range from short, blunt stacks to tilted
// narrow fins. Their shoulders rise from the same dissected apron.
const outliers: Node[][] = [
  [[-313, 45, 83, 244], [-354, 117, 49, 323]],
  [[-382, 1060, 105, 310], [-554, 1250, 60, 369]],
  [[900, 638, 53, 232], [981, 601, 90, 278]],
  [[-1640, 322, 77, 272], [-1784, 312, 129, 382]],
  [[-168, -996, 95, 330], [-108, -922, 66, 392]],
  [[-2027, -1277, 95, 382], [-1834, -1384, 56, 256]],
  [[1225, -705, 103, 275], [1144, -770, 52, 315]],
  [[-724, -1515, 85, 349], [-745, -1575, 54, 398]],
  [[308, 1820, 147, 309], [504, 1975, 71, 243]],
  [[1620, -171, 72, 307], [1516, -128, 102, 335]],
  [[-1410, -2793, 110, 285], [-1305, -2728, 74, 361]],
]
const segments = divides.concat(outliers).flatMap(nodes => nodes.slice(1).map((b, i) => {
  const a = nodes[i]!, dx = b[0] - a[0], dz = b[1] - a[1], pad = Math.max(a[2], b[2]) + 550
  return { a, b, dx, dz, inv: 1 / (dx * dx + dz * dz), left: Math.min(a[0], b[0]) - pad, right: Math.max(a[0], b[0]) + pad, back: Math.min(a[1], b[1]) - pad, front: Math.max(a[1], b[1]) + pad }
}))

export function relief(x: number, z: number) {
  const broad = fbm(x * .0012 + 35, z * .0014 + 9), fold = fbm(x * .003 + 27, z * .0033 - 11)
  const crag = fbm(x * .0091 + 8, z * .0087 + 6), fine = noise(x * .027, z * .027)
  const u = x + 275 * (fold - .5) + 67 * (crag - .5)
  const v = z + 310 * (fbm(x * .0022 - 7, z * .0026 + 52) - .5) + 55 * (fbm(x * .009, z * .008 + 14) - .5)
  let edge = -800, crest = 0
  for (const s of segments) {
    if (u < s.left || u > s.right || v < s.back || v > s.front) continue
    const dx = u - s.a[0], dz = v - s.a[1], q = clamp((dx * s.dx + dz * s.dz) * s.inv)
    const inward = mix(s.a[2], s.b[2], q) - Math.sqrt((dx - q * s.dx) ** 2 + (dz - q * s.dz) ** 2)
    if (inward > edge) { edge = inward; crest = mix(s.a[3], s.b[3], q) }
  }
  const outer = smooth(1800, 3050, Math.max(Math.abs(x), Math.abs(z) * .93))
  const reliefNoise = fbm((u + .35 * v) * .0014, (v - .35 * u) * .0023)
  // Large connected ranges close the skyline. Talus, lateral ravines and
  // rounded summits break up the abrupt change in gradient at the red cliff.
  const backEdge = (reliefNoise - .53) * 1150
  const flank = 53 + 125 * broad + 62 * fold + 35 * crag + 11 * fine
  const shoulder = clamp(1 - Math.abs(2 * reliefNoise - 1))
  const low = flank * .66 + 80 * shoulder * shoulder + outer * (150 * reliefNoise + 30)
  const apron = low + (76 + 70 * fold) * smooth(-445, 120, edge)
  const cap = crest + 96 * (fold - .5) + 57 * (crag - .5) + 14 * (fine - .5) + Math.min(68, Math.max(0, edge) * .34)
  const corrugation = (crag - .5) * 65 + (fine - .5) * 13
  return { apron, cap, edge: edge + corrugation, outer, backEdge: backEdge + corrugation, backTop: 235 + 420 * broad + 155 * (fold - .5), fold, crag }
}
