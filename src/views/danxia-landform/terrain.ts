import * as THREE from 'three'
import { clamp, mix } from '@/components/common/landform-lab/math'
import { createTerrainBuffers, intervalLookup } from '@/components/common/landform-lab/terrain-buffers'
import { riverX } from './model'

// One connected mesh. Rows follow the river, with dense cells at its banks.
// This avoids joining independently sampled terrain tiles across a moving channel.
function coordinates(bands: readonly (readonly [number, number])[]) {
  const positive = [0]; let previous = 0
  for (const [end, spacing] of bands) { const count = Math.ceil((end - previous) / spacing); for (let i = 1; i <= count; i++)positive.push(mix(previous, end, i / count)); previous = end }
  return [...positive.slice(1).reverse().map(x => -x), ...positive]
}
export function createDanxiaTerrain(material: THREE.Material, wallMaterial: THREE.Material) {
  const xs = coordinates([[180, 9], [1820, 15], [2600, 26], [6000, 110]]), zs = coordinates([[1250, 14], [3490, 21], [6000, 110]]), nx = xs.length, nz = zs.length
  const xCell = intervalLookup(xs), zCell = intervalLookup(zs), centers = zs.map(riverX)
  const positions = new Float32Array(nx * nz * 3), indices = new Uint32Array((nx - 1) * (nz - 1) * 6)
  let offset = 0
  for (let j = 0; j < nz; j++)for (let i = 0; i < nx; i++) {
    const k = j * nx + i
    positions[3 * k] = xs[i]! + centers[j]!; positions[3 * k + 2] = zs[j]!
    if (i === nx - 1 || j === nz - 1) continue
    indices[offset++] = k; indices[offset++] = k + nx; indices[offset++] = k + 1
    indices[offset++] = k + 1; indices[offset++] = k + nx; indices[offset++] = k + nx + 1
  }
  const top = createTerrainBuffers(positions, indices), { geometry, position } = top
  const mesh = new THREE.Mesh(geometry, material), root = new THREE.Group(); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; root.add(mesh)
  const edge: number[] = []
  for (let i = 0; i < nx - 1; i++)edge.push(i)
  for (let j = 0; j < nz - 1; j++)edge.push(j * nx + nx - 1)
  for (let i = nx - 1; i > 0; i--)edge.push((nz - 1) * nx + i)
  for (let j = nz - 1; j > 0; j--)edge.push(j * nx)
  const sp = new Float32Array(edge.length * 6), sideIndices = new Uint32Array(edge.length * 6)
  for (let i = 0; i < edge.length; i++) {
    const a = i * 2, b = (i + 1) % edge.length * 2, k = edge[i]! * 3
    sideIndices.set([a, b, a + 1, b, b + 1, a + 1], 6 * i)
    sp[6 * i] = sp[6 * i + 3] = positions[k]!
    sp[6 * i + 2] = sp[6 * i + 5] = positions[k + 2]!
    sp[6 * i + 4] = -1200
  }
  const skirt = createTerrainBuffers(sp, sideIndices), side = skirt.geometry
  const walls = new THREE.Mesh(side, wallMaterial); walls.frustumCulled = false; root.add(walls)
  const bottomG = new THREE.PlaneGeometry(13000, 12000); bottomG.rotateX(Math.PI / 2); bottomG.translate(0, -1200, 0); root.add(new THREE.Mesh(bottomG, wallMaterial))
  function sample(x: number, z: number) {
    const j = zCell(z), v = clamp((z - zs[j]!) / (zs[j + 1]! - zs[j]!)), shift = mix(centers[j]!, centers[j + 1]!, v), local = x - shift, i = xCell(local), u = clamp((local - xs[i]!) / (xs[i + 1]! - xs[i]!)), a = j * nx + i
    const h00 = position.getY(a), h10 = position.getY(a + 1), h01 = position.getY(a + nx), h11 = position.getY(a + nx + 1)
    return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v)
  }
  function channel(q: number) { const row = clamp(q) * (nz - 1), j = Math.min(nz - 2, Math.floor(row)), v = row - j; return { x: mix(centers[j]!, centers[j + 1]!, v), z: mix(zs[j]!, zs[j + 1]!, v) } }
  function finish() {
    top.finish()
    for (let i = 0; i < edge.length; i++)sp[6 * i + 1] = positions[3 * edge[i]! + 1]!
    skirt.finish()
  }
  return { root, mesh, walls, position, sample, channel, rows: nz - 1, finish, dispose() { geometry.dispose(); side.dispose(); bottomG.dispose() } }
}
