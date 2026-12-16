import * as THREE from 'three'
import { hash, smooth } from '@/components/common/landform-lab/math'
import type { Vec3 } from '@/components/common/landform-lab/types'
import type { createCaveSupport } from './cave-support'

type Support = ReturnType<typeof createCaveSupport>

/** A drip builds successively wider collars and flutes near its source.
 * A column shares its contact ring, including the lobes, on both halves. */
export function calciteGeometry(up: boolean, column: boolean, seed: number) {
  const detail = column || seed === 3 || seed === 4, rows = detail ? 56 : 32, segments = detail ? 40 : 24
  const phase = hash(seed + 93) * 6.28, pulse = hash(seed + 709) * 6.28
  const profile = Array.from({ length: rows + 1 }, (_, j) => {
    const y = j / rows, t = up ? 1 - y : y
    const r = column ? .43 + .14 * smooth(.10, .62, t) + .40 * t ** 4 :
      up ? .40 * Math.pow(1 - (1 - t) ** 3, .38) + .25 * t + .32 * t ** 6 :
        .37 * Math.sqrt(t) + .22 * t + .38 * t ** 5
    return new THREE.Vector2(r, y)
  })
  const geo = new THREE.LatheGeometry(profile, segments), p = geo.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = up ? 1 - y : y, a = Math.floor(i / (rows + 1)) * Math.PI * 2 / segments
    const relief = Math.sin(t * Math.PI), bend = a + relief * (.06 * Math.sin(t * 7 + phase) + .095 * Math.cos(3 * a + pulse))
    const lobe = Math.sin(5 * bend + phase), flute = Math.sin(9 * bend + pulse + relief * .68)
    const ridge = .09 * lobe + .047 * flute + .034 * Math.cos(3 * a + phase)
    const level = t + relief * (.019 * lobe + .013 * Math.sin(3 * a))
    const collars = .088 * Math.sin(16 * level + pulse) + .048 * Math.cos(29 * level + phase) + .036 * Math.sin(44 * level)
    const r = Math.min(1.13, profile[i % (rows + 1)]!.x * (1 + ridge + relief * collars))
    const drift = relief * .074
    p.setXYZ(i, Math.sin(a) * r + drift * Math.sin(5 * t + phase), y + .009 * relief * flute,
      Math.cos(a) * r + drift * Math.cos(7 * t + pulse))
  }
  // All meridians converge at one drip tip. Omit the zero-area half of
  // each terminal quad, keeping only the triangle that meets the next ring.
  if (!column) {
    const ix = geo.index!.array, faces: number[] = [], tip = up ? rows : 0
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i]!, b = ix[i + 1]!, c = ix[i + 2]!
      if (Number(a % (rows + 1) === tip) + Number(b % (rows + 1) === tip) + Number(c % (rows + 1) === tip) < 2) faces.push(a, b, c)
    }
    geo.setIndex(faces)
  }
  geo.computeVertexNormals()
  return geo
}

/** Choose a triangle centre on the exposed front so labels remain attached
 * even when the growing tip is shorter than one world unit. */
export function depositAnchor(mesh: THREE.Mesh, level: number): Vec3 {
  const p = mesh.geometry.getAttribute('position'), ix = mesh.geometry.index!.array
  let best = -Infinity, x = 0, y = 0, z = 0
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i]!, b = ix[i + 1]!, c = ix[i + 2]!
    const my = (p.getY(a) + p.getY(b) + p.getY(c)) / 3, mz = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3
    const score = mz - Math.abs(my - level) * 12
    if (score > best) { best = score; x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3; y = my; z = mz }
  }
  return [mesh.position.x + x * mesh.scale.x, mesh.position.y + y * mesh.scale.y, mesh.position.z + z * mesh.scale.z]
}

/** Sheet flow coats the sloping wall, while the lip below the seep grows
 * into a separate, folded curtain. Both are rooted in the actual lining. */
export function calciteCurtain(support: Support, growth: number) {
  const position: number[] = [], indices: number[] = []
  const columns = 64, rows = 24
  const grid = (sample: (u: number, v: number) => Vec3) => {
    const offset = position.length / 3
    for (let i = 0; i <= columns; i++)for (let j = 0; j <= rows; j++) {
      position.push(...sample(i / columns, j / rows))
      if (i < columns && j < rows) {
        const k = offset + i * (rows + 1) + j
        indices.push(k, k + 1, k + rows + 1, k + 1, k + rows + 2, k + rows + 1)
      }
    }
    return offset
  }
  const extent = Math.sqrt(growth)
  grid((u, v) => {
    const x = -84 + (u - .5) * 26 * (.54 + .46 * extent)
    const a = .51 + .09 * Math.sin(9 * u) + v * (.41 + 1.73 * extent + .10 * Math.cos(19 * u))
    const q = support.point(x, a), fold = .5 + .5 * Math.cos(49 * u + 1.1 * Math.sin(v * 5 + u * 14))
    const border = Math.pow(Math.sin(Math.PI * u) * Math.sin(Math.PI * v), .52)
    const thickness = -.12 + border * (.64 + extent * (1.1 + fold * 1.45))
    q[1] -= Math.cos(a) * thickness; q[2] += Math.sin(a) * thickness
    return q
  })
  const front = grid((u, v) => {
    const fold = u * 41 + 1.5 * Math.sin(u * 12) + v * .74
    const x = -84 + (u - .5) * 18 * (.56 + .44 * extent) + v * .34 * Math.sin(5 * u)
    const z = -17.6 + 1.18 * Math.sin(fold) + .32 * Math.cos(3 * fold) + .77 * Math.sin(u * 14)
    const top = support.bounds(x, z)!.ceiling
    const fringe = 1.48 * Math.cos(fold) + .62 * Math.sin(u * 49) + .56 * Math.sin(u * 27)
    const length = 1.9 + extent * (7.8 + fringe + 6.2 * Math.sin(Math.PI * u))
    return [x, top + .28 - v * length, z]
  })
  // Give the pleats a narrow visible lower edge and two closed side edges.
  const back = position.length / 3
  for (let k = front; k < back; k++) {
    const u = Math.floor((k - front) / (rows + 1)) / columns
    position.push(position[k * 3]!, position[k * 3 + 1]!, position[k * 3 + 2]! - .32 - .11 * Math.cos(21 * u))
    const j = k - front, v = j % (rows + 1)
    if (u < 1 && v < rows) indices.push(back + j, back + j + rows + 1, back + j + 1, back + j + 1, back + j + rows + 1, back + j + rows + 2)
    const edge = (n: number) => indices.push(k, n, back + j, n, back + n - front, back + j)
    if (v === rows && u < 1) edge(k + rows + 1)
    if ((u === 0 || u === 1) && v < rows) edge(k + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setIndex(indices); geometry.computeVertexNormals()
  const anchor = new THREE.Vector3().fromBufferAttribute(geometry.getAttribute('position'), front + 32 * (rows + 1) + 16)
  return { geometry, anchor: anchor.toArray() as Vec3 }
}
