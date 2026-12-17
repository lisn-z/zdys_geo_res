// Mountain divides are polylines in plan view. Each node gives x, z, summit
// elevation and the distance to the foot of the slope, in scene units.
type Summit = [number, number, number, number]

const divides: Summit[][] = [
  [[-62, -50, 22, 24], [-43, -46, 26, 21], [-32, -53, 30, 17], [-24, -48, 24, 17],
    [-17, -52, 31, 15], [-12, -63, 25, 15]],
  [[-5, -63, 24, 16], [2, -54, 28, 15], [7, -48, 32, 17], [17, -43, 24, 21],
    [25, -50, 30, 24], [43, -47, 22, 17], [55, -52, 29, 19], [65, -46, 23, 22]],
  [[-59, -30, 17, 22], [-39, -34, 21, 17], [-28, -28, 25, 19],
    [-22, -31, 20, 17], [-16, -37, 23, 15], [-11, -35, 18, 14]],
  [[-26, -30, 20, 16], [-24, -22, 17, 12], [-16, -19, 14, 11], [-12, -14, 10, 9]],
  [[4, -42, 22, 15], [9, -35, 26, 17], [6, -29, 20, 16], [11, -22, 15, 13],
    [9, -14, 10, 10]],
  [[22, -34, 21, 16], [33, -33, 25, 17], [44, -25, 19, 17], [58, -29, 17, 22]],
  [[-60, -16, 15, 18], [-42, -11, 18, 18], [-36, -15, 15, 13], [-29, -6, 11, 12],
    [-23, -2, 8, 12]],
  [[21, -21, 14, 13], [25, -9, 16, 16], [36, -8, 18, 16], [43, -12, 14, 13],
    [58, -5, 17, 19]],
  [[-57, 5, 14, 19], [-38, 8, 13, 17], [-28, 14, 9, 14], [-21, 11, 7, 12],
    [-17, 14, 4, 9]],
  [[51, -2, 11, 17], [36, 6, 13, 16], [32, 14, 9, 12], [26, 21, 6, 11]],
  [[-57, 23, 8, 13], [-46, 26, 6, 12], [-35, 21, 8, 12], [-29, 26, 5, 12],
    [-20, 25, 3, 11]],
  [[58, 11, 9, 15], [43, 17, 11, 16], [46, 27, 6, 12], [37, 28, 4, 10]],
]

const spurs = divides.flatMap(line => line.slice(1).map((b, i) => {
  const a = line[i]!
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  return { a, b, dx, dz, inv: 1 / (dx * dx + dz * dz) }
}))

const grain = new Float32Array(256 * 256)
let seed = 52837
for (let i = 0; i < grain.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  grain[i] = seed / 2147483648 - 1
}

export const clamp = (t: number) => Math.min(1, Math.max(0, t))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (t: number) => t * t * (3 - 2 * t)
export const fade = (a: number, b: number, t: number) => ease(clamp((t - a) / (b - a)))

export function noise(x: number, z: number) {
  const i = Math.floor(x)
  const j = Math.floor(z)
  const u = ease(x - i)
  const v = ease(z - j)
  const a = i & 255
  const b = (i + 1) & 255
  const c = (j & 255) << 8
  const d = ((j + 1) & 255) << 8
  return mix(mix(grain[c + a]!, grain[c + b]!, u), mix(grain[d + a]!, grain[d + b]!, u), v)
}

// Ridge crests and their subsidiary spurs share the same warped coordinates.
// In particular the gullies continue seamlessly past an individual peak.
export function relief(x: number, z: number) {
  if (z > 41) return 0
  const wx = x + 3.3 * noise(x * .14, z * .11) + .85 * noise(z * .43, x * .36)
  const wz = z + 3 * noise(z * .12, x * .08 + 31) + 1.1 * noise(x * .32, z * .43)
  let summit = 0
  for (let i = 0; i < spurs.length; i++) {
    const { a, b, dx, dz, inv } = spurs[i]!
    const px = wx - a[0]
    const pz = wz - a[1]
    const t = clamp((px * dx + pz * dz) * inv)
    const width = mix(a[3], b[3], t)
    const r2 = (px - dx * t) ** 2 + (pz - dz * t) ** 2
    if (r2 >= width * width) continue
    const r = Math.sqrt(r2) / width
    summit = Math.max(summit, mix(a[2], b[2], t) * (1 - r) * (1 - .32 * r))
  }
  const a = .8 * wx + .6 * wz
  const b = .8 * wz - .6 * wx
  const ravines = Math.abs(noise(a * .16, b * .23))
    + .48 * Math.abs(noise(wx * .39, wz * .49))
    + .24 * Math.abs(noise(a * .74, b * 1.17))
    + .11 * Math.abs(noise(x * 1.9, z * 1.63))
  const folds = noise(a * .18, b * .13) + .45 * noise(wz * .29, wx * .45)
    + .18 * noise(z * .9, x * .94) + .06 * noise(x * 1.74, z * 2.23)
  return Math.max(0, summit + (folds * 1.45 + (1 - ravines) * 3.5) * fade(0, 19, summit))
}
