import * as THREE from 'three'
import { clamp } from './basin-relief'
import { EXTENT, type Basin, type Scenario } from './contract'
import { earthPaint } from './river-art-paint'
import { rangeGeometry } from './river-art-range'
import { woodland } from './river-art-woods'

const { left, right, back, front } = EXTENT

/** Use the very same triangles as basin.height() and the shoreline clip. */
function valleyGrid(basin: Basin) {
  const { nx, nz } = basin, stride = nx + 1, count = stride * (nz + 1)
  const dx = (right - left) / nx, dz = (front - back) / nz
  const xyz = new Float32Array(3 * count), slopes = new Float32Array(3 * count)
  const cover = new Float32Array(4 * count), horizon = new Float32Array(count)
  const indices = new Uint32Array(nx * nz * 6)
  let next = 0
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const k = j * stride + i
      xyz[k * 3] = left + dx * i
      xyz[k * 3 + 2] = back + dz * j
      if (i === nx || j === nz) continue
      indices[next++] = k
      indices[next++] = k + stride
      indices[next++] = k + 1
      indices[next++] = k + 1
      indices[next++] = k + stride
      indices[next++] = k + stride + 1
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  const dynamic = (a: Float32Array, size: number) => new THREE.BufferAttribute(a, size).setUsage(THREE.DynamicDrawUsage)
  const position = dynamic(xyz, 3), normal = dynamic(slopes, 3), surface = dynamic(cover, 4)
  const change = dynamic(new Float32Array(count), 1)
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', normal)
  geometry.setAttribute('cover', surface)
  geometry.setAttribute('change', change)
  geometry.setAttribute('glacier', new THREE.BufferAttribute(new Float32Array(count), 1))
  let overlay = false
  function setChange(delta: Float32Array | null) {
    if (!delta && !overlay) return
    overlay = !!delta
    if (delta) change.array.set(delta)
    else change.array.fill(0)
    change.needsUpdate = true
  }

  // Propagate the highest occluding ridge from the sun (-40,60,26) across
  // each grid column. A single traversal replaces per-vertex ray marching.
  const side = .65 * dx / dz, drop = 1.5 * dx
  function refresh() {
    const { heights: h, shore, sand } = basin
    for (let j = nz; j >= 0; j--) {
      for (let i = 0, k = j * stride; i <= nx; i++, k++) {
        const y = h[k]!, l = i ? h[k - 1]! : y, r = i < nx ? h[k + 1]! : y
        const b = j ? h[k - stride]! : y, f = j < nz ? h[k + stride]! : y
        const x = (l - r) * .5 / dx, z = (b - f) * .5 / dz
        const scale = 1 / Math.sqrt(1 + x * x + z * z)
        xyz[3 * k + 1] = y
        slopes[3 * k] = x * scale
        slopes[3 * k + 1] = scale
        slopes[3 * k + 2] = z * scale

        const sunlight = i && j < nz ? horizon[k - 1]! * (1 - side) + horizon[k - 1 + stride]! * side - drop : y
        horizon[k] = Math.max(sunlight, y)
        const close = (l + r + b + f - 4 * y) / (4 * dx)
        const broad = i >= 4 && i < nx - 3 && j >= 4 && j < nz - 3
          ? (h[k - 4]! + h[k + 4]! + h[k - 4 * stride]! + h[k + 4 * stride]! - 4 * y) / (16 * dx)
          : 0
        cover[4 * k] = shore[k]!
        cover[4 * k + 1] = sand[k]!
        cover[4 * k + 2] = clamp((sunlight - y) / .72)
        cover[4 * k + 3] = clamp(close * .72 + broad * .64)
      }
    }
    position.needsUpdate = normal.needsUpdate = surface.needsUpdate = true
  }

  // Match the inner ring exactly, including normals, even when a source
  // channel erodes all the way to the northern edge during a demonstration.
  function join(range: THREE.BufferGeometry) {
    const p = range.getAttribute('position'), n = range.getAttribute('normal'), c = range.getAttribute('cover')
    for (let i = 0; i <= nz * 2 + nx; i++) {
      const k = i <= nz ? (nz - i) * stride : i <= nz + nx ? i - nz : nx + (i - nz - nx) * stride
      p.setY(i, xyz[k * 3 + 1]!)
      n.setXYZ(i, slopes[3 * k]!, slopes[3 * k + 1]!, slopes[3 * k + 2]!)
      c.setXYZW(i, cover[k * 4]!, cover[k * 4 + 1]!, cover[k * 4 + 2]!, cover[k * 4 + 3]!)
    }
    p.needsUpdate = n.needsUpdate = c.needsUpdate = true
  }
  return { geometry, slopes, cover, refresh, join, setChange }
}

export function createRiverArt(basin: Basin, invalidate?: () => void, exclude?: (x: number, z: number) => boolean) {
  const group = new THREE.Group(), paint = earthPaint(invalidate)
  const bed = valleyGrid(basin), plants = woodland(basin, bed.slopes, bed.cover)
  const terrain = new THREE.Mesh(bed.geometry, paint.material)
  terrain.name = '流域与泥沙'
  terrain.frustumCulled = false
  group.add(terrain, plants.group)
  let range: ReturnType<typeof rangeGeometry> | undefined
  function refresh(_scenario: Scenario) {
    bed.refresh()
    plants.refresh(exclude)
    if (!range) {
      range = rangeGeometry(basin)
      const peaks = new THREE.Mesh(range.geometry, paint.material)
      peaks.name = '远山与海岬'
      group.add(peaks)
    }
    range.refresh()
    bed.join(range.geometry)
  }
  function dispose() {
    bed.geometry.dispose()
    range?.geometry.dispose()
    plants.dispose()
    paint.dispose()
    group.clear()
  }
  return { group, refresh, setChange: bed.setChange, gully:paint.gully, runoff:paint.runoff, dispose }
}
