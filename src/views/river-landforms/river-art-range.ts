import * as THREE from 'three'
import { fade, mix, noise, relief } from './basin-relief'
import { EXTENT, type Basin } from './contract'

const { left, right, back, front } = EXTENT

export const streamStep = .24
export function headwater(basin: Basin) {
  return basin.gridLevel[Math.round((-8.12 - left) * basin.nx / (right - left))]!
}

/** d increases uphill from the river source. All three meltwater channels
 * share the longitudinal grade, so both confluences are level and continuous. */
export function iceSection(d: number) {
  const axis = -8.12 + .18 * d + .57 * Math.sin(.51 * d)
  const main = axis + .56 * Math.sin(.91 * d) * fade(.6, 4, d)
  const west = main - fade(2.9, 7.2, d) * (1.54 + .16 * d + .36 * Math.sin(1.43 * d))
  const east = mix(main, -5.18 + .117 * d + .33 * Math.sin(1.47 * d), fade(4, 9.2, d))
  const grade = -.067 + d * .603 + .19 * fade(0, .39, d)
    + .13 * fade(1.1, 2.5, d) + .43 * fade(6.2, 7.5, d)
  const radius = .89 - .27 * fade(1.2, 5.4, d) - .19 * fade(5.2, 10.2, d)
  const width = 1.72 + .36 * d + .43 * Math.sin(.81 * d)
  function bank(x: number) {
    return Math.min(
      Math.abs(x - main) / radius + 1.9 * fade(12.1, 15.9, d),
      Math.abs(x - west) / .41 + 1.9 * fade(10.3, 13.4, d),
      Math.abs(x - east) / .43 + 1.9 * fade(9.8, 12.1, d),
    )
  }
  return { axis, width, main, west, east, grade, bank }
}

// Subdivide just the snowfield around the narrow meltwater channels.
function northLine(span: number, stride: number, refine: boolean) {
  const line = [-span]
  function edge(to: number, interval: number) {
    const from = line[line.length - 1]!
    const n = Math.ceil((to - from) / interval)
    for (let i = 1; i <= n; i++) line.push(mix(from, to, i / n))
  }
  if (refine) {
    edge(-16, stride)
    edge(3, .122)
  }
  edge(span, stride)
  return line
}

/** Extend the same headlands into the sea for the ground and surf meshes. */
export function coastalLand(x: number, z: number, basin: Basin) {
  const gap = Math.abs(x) - right
  const shore = 34 + noise(x * .056, 3) * 6 + noise(x * .14, 12) * 2.3
  const bluff = fade(shore, shore - 7, z) * (1 + noise(.078 * x, .096 * z)) ** 2
  const beach = (shore - z) * .16 + 1.8 * bluff
  if (gap >= 9) return beach
  return mix(basin.height(x > 0 ? right : left, z), beach, fade(0, 9, gap))
}

// Several staggered ranges, with rugged ridges cut into their flanks. The
// side ranges descend into headlands instead of enclosing the sea.
function heights(x: number, z: number, gap: number, basin: Basin) {
  if (z >= 18) return coastalLand(x, z, basin)
  const u = x + 4 * noise(z * .062, x * .08)
  const v = z + 6.4 * noise(x * .05, z * .075)
  const a = .6 * u - .8 * v, b = .8 * u + .6 * v
  const north = fade(33, -73, z)
  const spur = Math.abs(noise(.047 * a, .023 * b)) + .43 * Math.abs(noise(.104 * u, .092 * v))
    + .22 * Math.abs(noise(.196 * a, .14 * b)) + .08 * Math.abs(noise(.48 * v, .39 * u))
  const high = fade(-39, -107, z) * (7 + 11 * noise(u * .027, v * .019))
  let h = 4.2 + high + (5.4 + 27 * north) * (1 - .6 * spur + noise(.02 * u, .043 * v) * .23)
  if (gap < 12) {
    const bx = Math.max(left, Math.min(right, x)), bz = Math.max(back, z)
    const inherited = basin.height(bx, bz) + (relief(x, z) - relief(bx, bz)) * .8
    h = mix(inherited, h, fade(0, 12, gap))
  }
  if (z > 6) h = mix(h, coastalLand(x, z, basin), fade(6, 18, z))
  return Math.max(.3, h)
}

/**
 * Each ring follows the left, back and right edges of the previous one.
 * Join unequal edge counts in parameter order, retaining every vertex of
 * the original boundary and reducing resolution towards the horizon.
 */
export function rangeGeometry(basin: Basin) {
  const xyz: number[] = [], cover: number[] = [], ice: number[] = [], triangles: number[] = []
  const { nx, nz } = basin
  const source = headwater(basin)
  const tongue: { index: number; base: number; weight: number }[] = []
  let inner: number[][] = []
  for (let d = 0; d < 220; d += d < 16.5 ? streamStep : Math.min(6, .42 + .108 * d)) {
    const span = right + d, rear = back - d
    const stride = .74 + Math.min(4.1, d * .094)
    const long = d ? Math.ceil((front - rear) / stride) : nz
    const north = d ? northLine(span, stride, d < 17.5) : undefined
    const across = north ? north.length - 1 : nx
    const glacier = iceSection(d)
    const outer: number[][] = []
    for (let side = 0; side < 3; side++) {
      const segments = side === 1 ? across : long
      const line: number[] = []
      for (let i = 0; i <= segments; i++) {
        if (i === 0 && side !== 0) {
          line.push(xyz.length / 3 - 1)
          continue
        }
        const t = i / segments
        const x = side === 1 ? north?.[i] ?? mix(-span, span, t) : side === 0 ? -span : span
        const z = side === 1 ? rear : side === 0 ? mix(front, rear, t) : mix(rear, front, t)
        let y = d ? heights(x, z, d, basin) : basin.height(x, z)
        // The same channels are cut into the ice and filled by melt.ts.
        let frozen = 0
        if (side === 1 && d > 0 && d < 22) {
          const { axis, width, grade, bank } = glacier
          const u = Math.abs(x - axis) / width
          const weight = fade(22, 16, d) * fade(1.66, 1.02, u)
          if (weight > 0) {
            const distance = bank(x)
            const drift = .63 + .32 * noise(x * .78, z * .92) + .13 * noise(x * 2.18, z * 1.57)
            const incision = -.195 + .56 * fade(.28, 1.6, distance)
            const line = grade + mix(incision,drift,fade(1.1, 2.9, distance))
            const base = mix(y, line, weight)
            tongue.push({ index: xyz.length / 3, base, weight })
            y = base + source * weight
            frozen = fade(1.23, .89, u) * fade(22, 14, d)
          }
        }
        line.push(xyz.length / 3)
        ice.push(frozen)
        xyz.push(x, y, z)
        const beach = fade(20, 31, z) * fade(1, .08, y)
        cover.push(z > 20 ? Math.min(9, y * 4) : 10, beach, 0, 0)
      }
      const old = inner[side]
      if (old) {
        const last = old.length - 1
        let j = 0, k = 0
        while (j < last || k < segments) {
          const advance = j < last && k < segments && (side === 1
            ? xyz[3 * old[j + 1]!]! <= xyz[3 * line[k + 1]!]!
            : (j + 1) * segments <= (k + 1) * last)
          if (k === segments || advance) {
            triangles.push(old[j]!, old[j + 1]!, line[k]!)
            j++
          } else {
            triangles.push(old[j]!, line[k + 1]!, line[k]!)
            k++
          }
        }
      }
      outer.push(line)
    }
    inner = outer
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('cover', new THREE.Float32BufferAttribute(cover, 4))
  geometry.setAttribute('glacier', new THREE.Float32BufferAttribute(ice, 1))
  geometry.setAttribute('change', new THREE.BufferAttribute(new Float32Array(ice.length), 1))
  geometry.setIndex(triangles)
  geometry.computeVertexNormals()
  function refresh() {
    const position = geometry.getAttribute('position')
    const elevation = headwater(basin)
    for (const point of tongue) position.setY(point.index, point.base + elevation * point.weight)
  }
  return { geometry, refresh }
}
