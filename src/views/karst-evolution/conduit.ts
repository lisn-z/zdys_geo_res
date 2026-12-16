import { clamp, mix, smooth } from '@/components/common/landform-lab/math'
import type { Vec3, State } from '@/components/common/landform-lab/types'
import { PIT, cavePoint, caveFloor, groundwaterLevel, outletZ, pitCollapse } from './model'

// The teaching slice ends at x=185. Its downstream face cuts the outlet
// conduit; the natural passage continues to the spring at x=225.
export const SECTION_END = 185
export const conduitX = Array.from({ length: 154 }, (_, i) => Math.min(SECTION_END, -120 + i * 2))
export const springZ = (x: number) => outletZ(x) * smooth(SECTION_END, 205, x)
export function conduitPoint(x: number, a: number, size: number): Vec3 {
  if (x <= 148) return cavePoint(x, a, size)
  const t = smooth(148, SECTION_END, x), p = cavePoint(x, a, size)
  return [x, mix(p[1], caveFloor(x) + (.25 + 4.75 * size) * (1 + Math.cos(a)), t),
    springZ(x) + mix(p[2], -(.5 + 10.5 * size) * Math.sin(a), t)]
}

// Split at the actual shaft and pit lips and at the same columns as both
// adjacent meshes. No voxel threshold may bridge a narrow opening.
export function cutFace(s: State, size: number, surface: (x: number) => number) {
  const half = size * 2.6, open = pitCollapse(s.progress, s.conditions) > 0
  const edges = new Set([...conduitX, -60 - half, -60 + half, PIT.x - PIT.radius, PIT.x + PIT.radius])
  for (let i = 0; i <= 160; i++)edges.add(-185 + i * 370 / 160)
  const xs = [...edges].sort((a, b) => a - b), vertices: number[] = []
  function panel(x: number, n: number, base: number, nextBase: number, top: number, nextTop: number) {
    vertices.push(x, base, 0, n, nextBase, 0, n, nextTop, 0, x, base, 0, n, nextTop, 0, x, top, 0)
  }
  for (let i = 0; i < xs.length - 1; i++) {
    const x = xs[i]!, n = xs[i + 1]!, mid = (x + n) * .5
    if (mid < -120 || size <= .001) { panel(x, n, -100, -100, surface(x), surface(n)); continue }
    panel(x, n, -100, -100, caveFloor(x), caveFloor(n))
    if (Math.abs(mid + 60) < half || open && Math.abs(mid - PIT.x) < PIT.radius) continue
    panel(x, n, conduitPoint(x, 0, size)[1], conduitPoint(n, 0, size)[1], surface(x), surface(n))
  }
  return vertices
}

// The waterline follows the same polygonal cross-section that is drawn,
// including the irregular bed. A flooded roof limits the exposed water.
export function waterSection(x: number, size: number, s: State) {
  const floor = caveFloor(x), ceiling = conduitPoint(x, 0, size)[1]
  const level = clamp(groundwaterLevel(x, s.progress, s.conditions), floor + .01, ceiling - .01)
  let a = conduitPoint(x, 0, size)
  for (let j = 1; j <= 40; j++) {
    const b = conduitPoint(x, j * Math.PI / 40, size)
    if (b[1] <= level) {
      const q = (a[1] - level) / (a[1] - b[1])
      return { floor, level, width: springZ(x) - mix(a[2], b[2], q) }
    }
    a = b
  }
  return { floor, level, width: 0 }
}
