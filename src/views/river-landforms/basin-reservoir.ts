import { EXTENT, type Basin } from './contract'
import { clamp, fade, mix } from './basin-relief'

const { left, right, back, front } = EXTENT
const xDam = -30.65, zDam = .99
const length = Math.hypot(.65, .76)
const tx = .65 / length, tz = .76 / length
const pool = 5.7
const tail = (s: number) => 3.44 - .168 * Math.max(0, s)
const stage = (s: number) => mix(pool, tail(s), fade(-.14, .14, s))

/** Apply the modern impoundment after carving the natural west tributary.
 * Coordinates s and v run downstream and across the dam respectively. */
export function impound(b: Basin) {
  const { nx, nz, heights, gridLevel, gridFlow, gridDirection, gridCross, shore, sand, anchors } = b
  const dx = (right - left) / nx, dz = (front - back) / nz
  const stride = nx + 1
  const index = (x: number, z: number) => Math.round((z - back) / dz) * stride + Math.round((x - left) / dx)
  const east = (k: number) => left + (k % stride) * dx - xDam
  const south = (k: number) => back + Math.floor(k / stride) * dz - zDam
  const station = (k: number) => east(k) * tx + south(k) * tz

  // Short tailrace and a shelf on the north bank. The transition between
  // headwater and tailwater is entirely inside the concrete structure.
  const first = Math.max(0, Math.floor((-3 - back) / dz)), last = Math.min(nz, Math.ceil((7 - back) / dz))
  for (let j = first; j <= last; j++) {
    for (let i = Math.floor((-35 - left) / dx); i <= Math.ceil((-23 - left) / dx); i++) {
      const k = j * stride + i
      const v = east(k) * tz - south(k) * tx, s = station(k)
      if (s < -.44 || s > 4.6 || v < -2.58 || v > 3.73) continue
      const weight = fade(-.44, .26, s) * fade(4.6, 3.24, s) * fade(-2.58, -1.47, v) * fade(3.73, 2.33, v)
      const lateral = (v + .104) / .958
      const edge = Math.abs(lateral) - 1
      const cut = edge < 0 ? -.55 * (1 - lateral * lateral) : Math.min(v > 0 ? .43 : 1.62, 1.13 * edge)
      const y = heights[k] = mix(heights[k]!, tail(s) + cut, weight)
      if (s < 0) continue
      const level = gridLevel[k] = mix(gridLevel[k]!, stage(s), s < .14 ? 1 : weight)
      const d = mix(shore[k]!, .958 * edge, weight)
      shore[k] = y < level ? -Math.max(.01, Math.abs(d)) : Math.max(.01, Math.abs(d))
      gridFlow[k] = mix(gridFlow[k]!, 1.73 - .46 * fade(.5, 3.6, s), weight)
      gridCross[k] = mix(gridCross[k]!, lateral, weight)
      gridDirection[2 * k] = mix(gridDirection[2 * k]!, tx, weight)
      gridDirection[2 * k + 1] = mix(gridDirection[2 * k + 1]!, tz, weight)
    }
  }

  // Flood from immediately behind the dam, following the edges of the same
  // terrain triangles that the renderer uses. Disconnected hollows stay dry.
  const visited = new Set<number>()
  const queue = [index(xDam - tx, zDam - tz)]
  const steps = [1, -1, stride, -stride, stride - 1, 1 - stride]
  for (let head = 0; head < queue.length; head++) {
    const k = queue[head]!
    if (k < stride || k >= stride * nz || k % stride === 0 || k % stride === nx || visited.has(k)) continue
    visited.add(k)
    const s = station(k)
    if (s >= 0 || gridLevel[k]! > pool) continue
    const y = heights[k]!, level = stage(s)
    const lift = level - gridLevel[k]!
    gridLevel[k] = level
    shore[k] = Math.min(shore[k]!, y - level)
    if (y >= pool) continue
    const slack = fade(.02, .52, lift)
    gridFlow[k] = mix(gridFlow[k]!, .047, slack)
    gridCross[k] = mix(gridCross[k]!, 2 * clamp(.5 + gridCross[k]! * .14) - 1, slack)
    sand[k] = sand[k]! * (1 - .72 * slack)
    for (const step of steps) queue.push(k + step)
  }

  const west = b.channels.find(channel => channel.id === 'west')!
  for (const pt of west.points) {
    const s = (pt.x - xDam) * tx + (pt.z - zDam) * tz
    if (s < 0 && pt.y <= pool) {
      const slack = fade(.02, .52, pool - pt.y)
      pt.y = stage(s)
      pt.flow = mix(pt.flow, .047, slack)
    } else if (s >= 0 && s <= 4.6) {
      const t = fade(4.6, 3.24, s)
      pt.y = mix(pt.y, stage(s), t)
      pt.width = mix(pt.width, .958, t)
      pt.flow = mix(pt.flow, 1.73 - .46 * fade(.5, 3.6, s), t)
    }
  }
  anchors.dam = [xDam, 6.15, zDam]
  anchors.reservoir = [-35.7, pool, -2.7]
  anchors.tailwater = [xDam + 2 * tx, tail(2), zDam + 2 * tz]
}
