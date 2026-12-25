import * as T from 'three'
import type { XYZ } from '@/components/common/landform-lab/water-types'

export type Tint = T.Color | string
export const mix = (a: Tint, b: Tint, t: number) => new T.Color(a).lerp(new T.Color(b), clamp(t))
export const shade = (a: Tint, scale: number) => new T.Color(a).multiplyScalar(scale)
export const lerp = (a: number, b: number, w: number) => a + w * (b - a)
export const clamp = (x: number) => Math.min(1, Math.max(0, x))
export function ease(a: number, b: number, t: number) {
  const k = clamp((t - a) / (b - a))
  return k * k * (3 - 2 * k)
}
export const phase = (a: number) => a - Math.floor(a)
export const tau = 2 * Math.PI
export function generator(seed: number) {
  let state = seed >>> 0
  return () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296
}
function randomAt(i: number, j: number) {
  let h = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801)
  h = Math.imul(h ^ h >>> 16, 2246822519)
  return ((h ^ h >>> 13) >>> 0) / 4294967296
}
export function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z)
  const u = ease(0, 1, x - i), v = ease(0, 1, z - j)
  return lerp(lerp(randomAt(i, j), randomAt(i + 1, j), u),
              lerp(randomAt(i, j + 1), randomAt(i + 1, j + 1), u), v)
}

// 批量合并同材质的地物。用一套顶点色烘焙投影和背光，井壁、渠顶用同一序列改坡。
export class Drawing {
  private positions: number[] = []
  private colors: number[] = []
  private delta: number[] = []
  private readonly tint = new T.Color()
  private vertex(p: XYZ, color: Tint, k: number) {
    this.positions.push(...p)
    const c = typeof color === 'string' ? this.tint.set(color) : color
    this.colors.push(c.r, c.g, c.b)
    this.delta.push(k)
  }
  tri(a: XYZ, b: XYZ, c: XYZ, ca: Tint, cb = ca, cc = ca, ka = 0, kb = 0, kc = 0) {
    this.vertex(a, ca, ka)
    this.vertex(b, cb, kb)
    this.vertex(c, cc, kc)
  }
  quad(a: XYZ, b: XYZ, c: XYZ, d: XYZ, ca: Tint, cb = ca, cc = ca, cd = ca,
       ka = 0, kb = 0, kc = 0, kd = 0) {
    this.tri(a, b, c, ca, cb, cc, ka, kb, kc)
    this.tri(a, c, d, ca, cc, cd, ka, kc, kd)
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, tint: Tint, angle = 0) {
    const corner = (a: number, b: number, level: number): XYZ => [
      x + a * w * Math.cos(angle) - b * d * Math.sin(angle), y + level * h,
      z + a * w * Math.sin(angle) + b * d * Math.cos(angle),
    ]
    const a = corner(-.5, .5, 0), b = corner(.5, .5, 0)
    const c = corner(.5, -.5, 0), d0 = corner(-.5, -.5, 0)
    const e = corner(-.5, .5, 1), f = corner(.5, .5, 1)
    const g = corner(.5, -.5, 1), k = corner(-.5, -.5, 1)
    this.quad(e, f, g, k, shade(tint, 1.18))
    this.quad(a, b, f, e, shade(tint, .77))
    this.quad(b, c, g, f, shade(tint, .43))
    this.quad(c, d0, k, g, shade(tint, .53))
    this.quad(d0, a, e, k, shade(tint, .96))
    this.quad(d0, c, b, a, shade(tint, .29))
  }
  // 地表碎石、葡萄架枝叶与胡杨树冠
  lump(x: number, y: number, z: number, w: number, h: number, d: number, color: Tint,
       random: () => number, sides = 6) {
    const dx = (random() - .5) * w * .6
    const top: XYZ = [x + dx, y + h, z]
    const bottom: XYZ = [x, y - .12 * h, z]
    const offset = random()
    const ring: XYZ[] = []
    for (let i = 0; i < sides; i++) {
      const angle = offset + tau * i / sides, radius = .75 + random() * .38
      ring.push([x + Math.cos(angle) * w * radius, y + h * (.25 + random() * .32), z + Math.sin(angle) * d * radius])
    }
    for (let i = 0; i < sides; i++) {
      const a = ring[i]!, b = ring[(i + 1) % sides]!
      const light = .85 - .31 * Math.cos(offset + tau * (i + .5) / sides + .65)
      this.tri(a, b, top, shade(color, light), shade(color, light), shade(color, light + .26))
      this.tri(b, a, bottom, shade(color, light * .6), shade(color, light * .6), shade(color, .27))
    }
  }
  mesh(parent: T.Group, material?: T.Material) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    const mesh = new T.Mesh(geometry, material ?? new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))
    parent.add(mesh)
    return mesh
  }
  adjustable(parent: T.Group, material?: T.Material) {
    const mesh = this.mesh(parent, material)
    const y0 = new Float32Array(this.delta.length), offsets = new Float32Array(this.delta)
    const position = mesh.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) y0[i] = position.getY(i)
    return (value: number) => {
      for (let i = 0; i < position.count; i++) position.setY(i, y0[i]! + value * offsets[i]!)
      position.needsUpdate = true
      mesh.geometry.boundingSphere = null
    }
  }
}
