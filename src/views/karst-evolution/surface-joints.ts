import { clamp, hash, mix, noise } from '@/components/common/landform-lab/math'

export type JointPoint = readonly [number, number]
export type JointSegment = { a: JointPoint; b: JointPoint }

// These three connected traces also feed the selected underground section.
export const surfaceJoints: readonly (readonly JointPoint[])[] = [
  [[-155, 105], [-130, 40], [-98, -28], [-112, -135]],
  [[-198, 8], [-130, 40], [-98, 0], [-22, 0], [15, -88]],
  [[-55, 106], [-22, 0], [-70, -82]]
]

// Two irregular joint sets, with interrupted traces and unequal spacing.
// Their widths are enhanced for teaching; they are not open canyons at time zero.
export const regionalJoints: JointSegment[] = []
for (const [angle, spacing, seed] of [[.28, 205, 31], [1.46, 265, 83]]) {
  const c = Math.cos(angle!), s = Math.sin(angle!)
  for (let row = -30; row <= 30; row++) {
    const offset = (row + (hash(row + seed!) - .5) * .72) * spacing!
    let previous: JointPoint | undefined
    for (let along = -6200; along <= 6200; along += 95) {
      const u = offset + (noise(along * .0028, row * .71 + seed!) - .5) * 38
      const point: JointPoint = [u * c - along * s, u * s + along * c]
      if (previous && Math.max(Math.abs(point[0]), Math.abs(point[1]), Math.abs(previous[0]), Math.abs(previous[1])) < 4580 && noise(along * .0023, row + seed!) > .40) {
        // Preserve the connected teaching traces near the infiltration close-up.
        const mx = (point[0] + previous[0]) / 2, mz = (point[1] + previous[1]) / 2
        if (Math.hypot(mx + 100, mz) > 150) regionalJoints.push({ a: previous, b: point })
      }
      previous = point
    }
  }
}
for (const points of surfaceJoints) for (let i = 1; i < points.length; i++)regionalJoints.push({ a: points[i - 1]!, b: points[i]! })

export function segmentDistance(x: number, z: number, { a, b }: JointSegment) {
  const dx = b[0] - a[0], dz = b[1] - a[1], q = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))
  return Math.hypot(x - mix(a[0], b[0], q), z - mix(a[1], b[1], q))
}

const cellSize = 160, radius = 28, cells = new Map<string, JointSegment[]>()
for (const segment of regionalJoints) {
  const { a, b } = segment
  for (let i = Math.floor((Math.min(a[0], b[0]) - radius) / cellSize); i <= Math.floor((Math.max(a[0], b[0]) + radius) / cellSize); i++)
    for (let j = Math.floor((Math.min(a[1], b[1]) - radius) / cellSize); j <= Math.floor((Math.max(a[1], b[1]) + radius) / cellSize); j++) {
      const key = i + ',' + j, list = cells.get(key) || []; list.push(segment); cells.set(key, list)
    }
}
export function jointDistance(x: number, z: number) {
  let distance = radius
  for (const segment of cells.get(Math.floor(x / cellSize) + ',' + Math.floor(z / cellSize)) || []) distance = Math.min(distance, segmentDistance(x, z, segment))
  return distance
}

/** A distance mask, rasterised once; no floating strips or added terrain faces. */
export function jointDistanceMap(size = 2048) {
  const span = 9000, step = span / size, data = new Uint8Array(size * size); data.fill(255)
  for (const segment of regionalJoints) {
    const { a, b } = segment
    const minX = Math.max(0, Math.floor((Math.min(a[0], b[0]) - radius + span / 2) / step)), maxX = Math.min(size - 1, Math.ceil((Math.max(a[0], b[0]) + radius + span / 2) / step))
    const minZ = Math.max(0, Math.floor((Math.min(a[1], b[1]) - radius + span / 2) / step)), maxZ = Math.min(size - 1, Math.ceil((Math.max(a[1], b[1]) + radius + span / 2) / step))
    for (let j = minZ; j <= maxZ; j++)for (let i = minX; i <= maxX; i++) {
      const distance = segmentDistance((i + .5) * step - span / 2, (j + .5) * step - span / 2, segment), k = j * size + i
      data[k] = Math.min(data[k]!, Math.round(clamp(distance / radius) * 255))
    }
  }
  return { data, size, span, radius }
}
