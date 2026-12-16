import { cavePoint, PIT, pitRadius } from './model'
import { hash } from '@/components/common/landform-lab/math'

type Point = [number, number, number]
export const CAVE_SITES = Array.from({ length: 55 }, (_, i) => ({
  x: i === 3 ? -20 : i === 4 ? 12 : i === 6 ? -45 : -108 + hash(i + 213) * 235,
  z: i === 3 ? -8 : i === 4 ? -11 : i === 6 ? -12 : -5 - hash(i + 14) * 16,
  column: i === 6 || i === 19,
}))
export function inCaveOpening(x: number, z: number, open: boolean, margin = 0) {
  if (!open) return false
  const dx = x - PIT.x, dz = z - PIT.z
  return Math.hypot(dx, dz) < pitRadius(Math.atan2(dz, dx)) + margin
}

/** Exactly the 2-unit × π/40 triangles used by cave.ts, rounded as Float32. */
export function createCaveSupport(size: number) {
  const vertices = Array.from({ length: 135 }, (_, i) => Array.from({ length: 41 }, (_, j) => cavePoint(-120 + i * 2, j * Math.PI / 40, size).map(Math.fround) as Point))
  function point(x: number, angle: number): Point {
    const ix = Math.max(0, Math.min(133, Math.floor((x + 120) / 2))), ja = Math.max(0, Math.min(39, Math.floor(angle * 40 / Math.PI)))
    const u = (x + 120) / 2 - ix, v = angle * 40 / Math.PI - ja
    const a = vertices[ix]![ja]!, b = vertices[ix + 1]![ja]!, c = vertices[ix]![ja + 1]!, d = vertices[ix + 1]![ja + 1]!
    return [0, 1, 2].map(k => u + v <= 1 ? a[k]! * (1 - u - v) + b[k]! * u + c[k]! * v : d[k]! * (u + v - 1) + b[k]! * (1 - v) + c[k]! * (1 - u)) as Point
  }
  function bounds(x: number, z: number) {
    if (x < -120 || x > 148 || z > 0) return null
    const ix = Math.max(0, Math.min(133, Math.floor((x + 120) / 2)))
    let floor = Infinity, ceiling = -Infinity
    function triangle(a: Point, b: Point, c: Point) {
      const denominator = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
      if (Math.abs(denominator) < 1e-9) return
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / denominator
      const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / denominator
      if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) return
      const y = u * a[1] + v * b[1] + (1 - u - v) * c[1]
      floor = Math.min(floor, y); ceiling = Math.max(ceiling, y)
    }
    for (let j = 0; j < 40; j++) {
      const a = vertices[ix]![j]!, b = vertices[ix + 1]![j]!, c = vertices[ix]![j + 1]!, d = vertices[ix + 1]![j + 1]!
      triangle(a, b, c); triangle(c, b, d)
    }
    return Number.isFinite(floor) && ceiling > floor + .01 ? { floor, ceiling } : null
  }
  function footprint(x: number, z: number, radius: number, open: boolean) {
    const center = bounds(x, z)
    if (!center || inCaveOpening(x, z, open, radius + .3)) return null
    let floor = center.floor, ceiling = center.ceiling
    // Include the lobed root of the lathed deposits, not just the centre point.
    for (let i = 0; i < 32; i++) {
      const angle = i / 32 * Math.PI * 2, px = x + Math.cos(angle) * radius, pz = z + Math.sin(angle) * radius
      const support = bounds(px, pz)
      if (!support || inCaveOpening(px, pz, open, .3)) return null
      floor = Math.min(floor, support.floor); ceiling = Math.max(ceiling, support.ceiling)
    }
    return { floor: floor - .16, ceiling: ceiling + .16 }
  }
  return { point, bounds, footprint }
}
