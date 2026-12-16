import * as THREE from 'three'
import { clamp, hash, mix, smooth } from '@/components/common/landform-lab/math'
import type { State, Vec3 } from '@/components/common/landform-lab/types'
import { dissolution, outletZ, waterLevel } from './model'
import { NATURAL_BRIDGE, bridgeEdge, bridgeRoof, bridgeSoffit, bridgeOpening } from './natural-bridge-shape'

type Vertex = { u: number; n: number; layer: number }
type Piece = { start: number; end: number; u: number; n: number; delay: number; seed: number }

/** Closed rock volumes, not a bridge laid over the scenery. Before denudation
 * they are buried inside the regional rock mass. Neighbouring roof blocks fall;
 * the middle roof stays in place and the river continues through the opening. */
export function createNaturalBridge(terrainMaterial: THREE.MeshStandardMaterial) {
  const root = new THREE.Group(); root.name = 'natural-bridge'
  const material = terrainMaterial.clone()
  material.onBeforeCompile = terrainMaterial.userData.baseCompile || terrainMaterial.onBeforeCompile
  material.customProgramCacheKey = () => 'karst-natural-bridge-v1'
  const vertices: Vertex[] = [], indices: number[] = [], pieces: Piece[] = []

  function volume(point: (s: number, t: number) => [number, number], nx: number, ny: number, levels = 8) {
    const start = vertices.length, lookup = new Map<string, number>()
    const o = point(0, 0), s = point(1, 0), t = point(0, 1)
    const reversed = (s[0] - o[0]) * (t[1] - o[1]) - (s[1] - o[1]) * (t[0] - o[0]) < 0
    function at(i: number, j: number, k: number) {
      const key = i + ',' + j + ',' + k, known = lookup.get(key); if (known !== undefined) return known
      const [u, n] = point(i / nx, j / ny), index = vertices.length
      vertices.push({ u, n, layer: k / levels }); lookup.set(key, index); return index
    }
    function quad(a: number, b: number, c: number, e: number) {
      if (reversed) indices.push(a, c, b, a, e, c); else indices.push(a, b, c, a, c, e)
    }
    // +Y upper surface, -Y lower surface, with the four boundaries sealed.
    for (let i = 0; i < nx; i++)for (let j = 0; j < ny; j++) {
      quad(at(i, j, levels), at(i, j + 1, levels), at(i + 1, j + 1, levels), at(i + 1, j, levels))
      quad(at(i, j, 0), at(i + 1, j, 0), at(i + 1, j + 1, 0), at(i, j + 1, 0))
    }
    for (let k = 0; k < levels; k++)for (let j = 0; j < ny; j++) {
      quad(at(0, j, k + 1), at(0, j, k), at(0, j + 1, k), at(0, j + 1, k + 1))
      quad(at(nx, j, k + 1), at(nx, j + 1, k + 1), at(nx, j + 1, k), at(nx, j, k))
    }
    for (let k = 0; k < levels; k++)for (let i = 0; i < nx; i++) {
      quad(at(i, 0, k + 1), at(i + 1, 0, k + 1), at(i + 1, 0, k), at(i, 0, k))
      quad(at(i, ny, k + 1), at(i, ny, k), at(i + 1, ny, k), at(i + 1, ny, k + 1))
    }
    return { start, end: vertices.length }
  }
  const crossSection = Array.from({ length: 53 }, (_, j) => j <= 8 ? mix(-145, -92, j / 8) : j <= 44 ? mix(-92, 92, (j - 8) / 36) : mix(92, 145, (j - 44) / 8))
  const permanent = volume((s, t) => { const n = crossSection[Math.round(t * 52)]!; return [(s * 2 - 1) * bridgeEdge(n), n] }, 12, 52)
  const permanentEnd = indices.length
  // Two neighbouring cave roofs share their boundaries until they detach.
  // The staggered failures advance towards the stronger retained central roof.
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++)for (let j = 0; j < 6; j++) {
    const point = (s: number, t: number): [number, number] => {
      const v = (j + t) / 6, k = (i + s) / 6
      const n = mix(-92, 92, v) + Math.sin(Math.PI * v) * Math.sin(Math.PI * k) * 8 * Math.sin(k * 8 + v * 6 + side)
      const bend = k + Math.sin(Math.PI * k) * .06 * Math.sin(v * 9 + side)
      return [side * mix(bridgeEdge(n), 174, bend), n]
    }
    const range = volume(point, 3, 6, 4), [u, n] = point(.5, .5), seed = i * 19 + j * 71 + (side + 1) * 91
    pieces.push({ ...range, u, n, seed, delay: .705 + (1 - (i + .5) / 6) * .105 + hash(seed) * .018 })
  }
  const geometry = new THREE.BufferGeometry(), position = new THREE.Float32BufferAttribute(new Float32Array(vertices.length * 3), 3)
  geometry.setAttribute('position', position); geometry.setIndex(indices)
  const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; root.add(mesh)
  let last = '', currentD = 0
  const rotation = new THREE.Euler(), quaternion = new THREE.Quaternion(), v = new THREE.Vector3()

  function original(vertex: Vertex, d: number): Vec3 {
    const u = vertex.u, n = vertex.n, baseX = NATURAL_BRIDGE.x + u
    const y = waterLevel(baseX) + mix(bridgeSoffit(u, n, d), bridgeRoof(u, n), vertex.layer)
    const relief = 2.2 * Math.sin(y * .11 + n * .047) + .9 * Math.sin(n * .21 + y * .19)
    const x = baseX + relief
    return [x, y, outletZ(baseX) + n]
  }
  function update(state: State, ground: (x: number, z: number) => number) {
    const d = dissolution(state.progress, state.conditions); currentD = d
    root.visible = !state.section && d > .12
    const key = d.toFixed(7); if (key === last) return; last = key
    for (let i = permanent.start; i < permanent.end; i++)position.setXYZ(i, ...original(vertices[i]!, d))
    for (const piece of pieces) {
      const q = clamp((d - piece.delay) / .075), fall = smooth(0, .64, q), weather = smooth(.65, 1, q)
      const x = NATURAL_BRIDGE.x + piece.u
      const bank = Math.abs(piece.n) > 43
      const bankDrift = bank ? Math.sign(piece.n) * Math.max(0, Math.abs(piece.n) - 27 - hash(piece.seed + 31) * 11) : 0
      const z = outletZ(x) + piece.n - bankDrift * smooth(.59, 1, q), centerY = waterLevel(x) + (bridgeRoof(piece.u, piece.n) + bridgeSoffit(piece.u, piece.n, d)) * .5
      // Small remnants stay on the banks; fragments in the active channel are
      // progressively broken down and carried away over the accelerated interval.
      const scale = mix(1, bank ? .052 + .048 * hash(piece.seed + 47) : 0, weather)
      rotation.set(fall * (hash(piece.seed + 1) - .5) * .6, fall * (hash(piece.seed + 2) - .5) * .35, fall * (hash(piece.seed + 3) - .5) * .5); quaternion.setFromEuler(rotation)
      let lowest = Infinity
      for (let k = piece.start; k < piece.end; k++) {
        const p = original(vertices[k]!, d)
        v.set(p[0] - x, p[1] - centerY, p[2] - outletZ(x) - piece.n).applyQuaternion(quaternion).multiplyScalar(scale)
        v.y *= 1 - .77 * weather
        position.setXYZ(k, x + v.x, centerY + v.y, z + v.z)
        lowest = Math.min(lowest, centerY + v.y - ground(x + v.x, z + v.z))
      }
      // Falling blocks stop at the actual supporting surface, never hang in air.
      const drop = Math.max(0, lowest) * fall * fall
      for (let k = piece.start; k < piece.end; k++)position.setY(k, position.getY(k) - drop)
    }
    position.needsUpdate = true; geometry.computeVertexNormals()
    // Coincident block faces are internal before failure. Share their boundary
    // normals so the unbroken roof is one rock surface, not a checkerboard.
    const normals = geometry.getAttribute('normal'), shared = new Map<string, { x: number; y: number; z: number; ids: number[] }>()
    for (let i = 0; i < position.count; i++) {
      const key = Math.round(position.getX(i) * 1000) + ',' + Math.round(position.getY(i) * 1000) + ',' + Math.round(position.getZ(i) * 1000)
      let group = shared.get(key); if (!group) { group = { x: 0, y: 0, z: 0, ids: [] }; shared.set(key, group) }
      group.x += normals.getX(i); group.y += normals.getY(i); group.z += normals.getZ(i); group.ids.push(i)
    }
    for (const group of shared.values()) if (group.ids.length > 1) { v.set(group.x, group.y, group.z).normalize(); for (const i of group.ids) normals.setXYZ(i, v.x, v.y, v.z) }
    normals.needsUpdate = true; geometry.computeBoundingSphere()
  }
  // The retained roof is time-independent. Derive the planting sites
  // directly from top-face vertices so no crown can float above it.
  const rim = vertices.slice(permanent.start, permanent.end)
    .filter(p => p.layer === 1 && Math.abs(p.n) < 74 && Math.sin(p.n * .14) + .8 * Math.cos(p.u * .13) > .02)
    .map(p => original(p, 1))
  const anchor = (): Vec3 => [NATURAL_BRIDGE.x + bridgeEdge(0), waterLevel(NATURAL_BRIDGE.x) + bridgeRoof(0, 0) + 2, outletZ(NATURAL_BRIDGE.x)]
  function upperSurface(x: number, z: number) {
    const u = x - NATURAL_BRIDGE.x, n = z - outletZ(x)
    if (currentD <= .12 || Math.abs(n) > 145 || Math.abs(u) > bridgeEdge(n)) return -Infinity
    return waterLevel(x) + bridgeRoof(u, n)
  }
  return {
    root, mesh, geometry, rim, vertices, pieces, permanentEnd, anchor, upperSurface, update,
    opening: () => bridgeOpening(currentD), dispose() { geometry.dispose(); material.dispose() }
  }
}
