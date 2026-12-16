import * as THREE from 'three'
import { clamp, hash } from '@/components/common/landform-lab/math'
import { breakLine } from './falling-rock'

type Point = readonly [number, number]

// One small, deterministic distance map in the cliff's local x/y plane.
// R encodes a tapered crack, G the sunward lip and B the newly exposed bed.
// The material widens them in place, without offset mesh strips or z-fighting.
export function createJointMap() {
  const size = 512, scale = size / 192, half = size / 2, pixels = new Uint8Array(size * size * 4)
  let seed = 107
  function branch(a: Point, b: Point, width: number, endWidth: number, depth = 4) {
    const dx = b[0] - a[0], dy = b[1] - a[1]
    if (depth) {
      const r = .36 + .26 * hash(seed++), bend = (hash(seed++) - .5) * .31
      const mid: Point = [a[0] + dx * r + dy * bend, a[1] + dy * r - dx * bend]
      const w = (width + endWidth) * (.4 + .21 * hash(seed++))
      branch(a, mid, width, w, depth - 1)
      branch(mid, b, w, endWidth, depth - 1)
      if (depth === 3 && w > .38 && hash(seed++) > .41) {
        const sign = hash(seed++) > .5 ? 1 : -1
        branch(mid, [mid[0] + dx * .32 + sign * dy * .43, mid[1] + dy * .32 - sign * dx * .43], w * .63, .05, 2)
      }
      return
    }
    const x0 = half + a[0] * scale, y0 = half + a[1] * scale, x1 = half + b[0] * scale, y1 = half + b[1] * scale
    const pad = Math.ceil(3 * scale * Math.max(width, endWidth))
    const lowX = Math.max(0, Math.floor(Math.min(x0, x1)) - pad), highX = Math.min(size - 1, Math.ceil(Math.max(x0, x1)) + pad)
    const lowY = Math.max(0, Math.floor(Math.min(y0, y1)) - pad), highY = Math.min(size - 1, Math.ceil(Math.max(y0, y1)) + pad)
    for (let y = lowY; y <= highY; y++)for (let x = lowX; x <= highX; x++) {
      const t = clamp(((x - x0) * dx + (y - y0) * dy) / (scale * (dx * dx + dy * dy)))
      const u = (x - x0) / scale - t * dx, v = (y - y0) / scale - t * dy
      const d = Math.sqrt(u * u + v * v) / Math.max(.12, width + (endWidth - width) * t), i = (y * size + x) * 4
      pixels[i] = Math.max(pixels[i]!, 255 * clamp(1 - d * .47))
      if (v - u * .64 > 0) pixels[i + 1] = Math.max(pixels[i + 1]!, 255 * clamp(1 - Math.abs(d - 1.28) * 1.05))
    }
  }
  // Convex rear face, counterclockwise. A soft margin hides the small
  // offsets between the broken edge and its undisturbed seat.
  const rim = breakLine.map((a, i) => ({ a, b: breakLine[(i + 1) % breakLine.length]! }))
  for (const { a, b } of rim) branch(a, b, 1.12, 1.12)
  for (let j = -78; j <= 78; j++)for (let i = -78; i <= 78; i++) {
    let d = Infinity
    for (const { a, b } of rim) {
      const dx = b[0] - a[0], dy = b[1] - a[1]
      d = Math.min(d, (dx * (j / scale - a[1]) - dy * (i / scale - a[0])) / Math.sqrt(dx * dx + dy * dy))
    }
    pixels[((j + half) * size + i + half) * 4 + 2] = 255 * clamp((d + 2) / 5)
  }
  const traces: Point[][] = [
    [[-27, 9], [-43, 11], [-48, 31], [-43, 66]],
    [[-43, 11], [-60, 4], [-78, 9]],
    [[-26, -15], [-34, -13], [-42, -34], [-39, -48], [-52, -77]],
    [[-8, 28], [-13, 53], [-3, 79]],
    [[-13, 53], [4, 48], [9, 57]],
    [[20, 22], [32, 31], [33, 60], [44, 70]],
    [[25, -8], [38, -14], [54, -3], [61, 18], [83, 29]],
    [[54, -3], [64, -25], [58, -44]],
    [[15, -23], [9, -38], [13, -69]],
    [[-10, -28], [-3, -53], [-19, -61]]
  ]
  for (const trace of traces) for (let i = 1; i < trace.length; i++) {
    const w = .85 / (trace.length - 1)
    branch(trace[i - 1]!, trace[i]!, w * (trace.length - i), w * (trace.length - i - 1) + .04)
  }
  const texture = new THREE.DataTexture(pixels, size, size)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipMapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
