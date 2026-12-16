import * as THREE from 'three'
import { clamp, mix } from '@/components/common/landform-lab/math'
import { createTerrainBuffers, intervalLookup } from '@/components/common/landform-lab/terrain-buffers'

/** Continuous regional ground, refined near observation sites without tile seams. */
export function createRegionalTerrain(material: THREE.Material, stone: THREE.Material) {
  const half = [0]; let last = 0
  for (const [end, step] of [[700, 8], [1600, 18], [4500, 35]]) { const n = Math.ceil((end! - last) / step!); for (let i = 1; i <= n; i++)half.push(mix(last, end!, i / n)); last = end! }
  const axis = [...half.slice(1).reverse().map(x => -x), ...half], n = axis.length, interval = intervalLookup(axis)
  const positions = new Float32Array(n * n * 3), indices = new Uint32Array((n - 1) * (n - 1) * 6)
  let offset = 0
  for (let j = 0; j < n; j++)for (let i = 0; i < n; i++) {
    const k = j * n + i
    positions[3 * k] = axis[i]!; positions[3 * k + 2] = axis[j]!
    if (i === n - 1 || j === n - 1) continue
    indices[offset++] = k; indices[offset++] = k + n; indices[offset++] = k + 1
    indices[offset++] = k + 1; indices[offset++] = k + n; indices[offset++] = k + n + 1
  }
  const top = createTerrainBuffers(positions, indices), { geometry, position } = top
  const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false
  const root = new THREE.Group(); root.add(mesh)
  const edges: number[] = []
  for (let i = 0; i < n - 1; i++)edges.push(i)
  for (let j = 0; j < n - 1; j++)edges.push(j * n + n - 1)
  for (let i = n - 1; i > 0; i--)edges.push((n - 1) * n + i)
  for (let j = n - 1; j > 0; j--)edges.push(j * n)
  const sp = new Float32Array(edges.length * 6), si = new Uint32Array(edges.length * 6)
  for (let i = 0; i < edges.length; i++) {
    const a = i * 2, b = (i + 1) % edges.length * 2, k = edges[i]! * 3
    si.set([a, b, a + 1, b, b + 1, a + 1], 6 * i)
    sp[6 * i] = sp[6 * i + 3] = positions[k]!
    sp[6 * i + 2] = sp[6 * i + 5] = positions[k + 2]!
    sp[6 * i + 4] = -800
  }
  const skirt = createTerrainBuffers(sp, si)
  root.add(new THREE.Mesh(skirt.geometry, stone))
  const bg = new THREE.PlaneGeometry(9000, 9000); bg.rotateX(Math.PI / 2); bg.translate(0, -800, 0); root.add(new THREE.Mesh(bg, stone))
  function sample(x: number, z: number, values?: Float32Array) {
    const i = interval(x), j = interval(z), u = clamp((x - axis[i]!) / (axis[i + 1]! - axis[i]!)), v = clamp((z - axis[j]!) / (axis[j + 1]! - axis[j]!)), k = j * n + i
    const a = values ? values[k]! : positions[3 * k + 1]!, b = values ? values[k + 1]! : positions[3 * (k + 1) + 1]!
    const c = values ? values[k + n]! : positions[3 * (k + n) + 1]!, d = values ? values[k + n + 1]! : positions[3 * (k + n + 1) + 1]!
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)
  }
  function finish() {
    top.finish()
    for (let i = 0; i < edges.length; i++)sp[6 * i + 1] = positions[3 * edges[i]! + 1]!
    skirt.finish()
  }
  return { root, mesh, position, sample, finish, dispose() { geometry.dispose(); skirt.geometry.dispose(); bg.dispose() } }
}

