import * as THREE from 'three'
import { hash, mix, smooth } from '@/components/common/landform-lab/math'
import { PIT, KARREN, STONE_FOREST, dissolution, outletZ } from './model'
import type { State } from '@/components/common/landform-lab/types'
import { createLandCover, type Lane } from './land-cover'
import { createVillageTrees } from './village-trees'
import { NATURAL_BRIDGE } from './natural-bridge-shape'

type Point = [number, number]
type Plot = { corners: Point[]; seed: number }
const villageSites = [{ x: 620, n: 91, count: 18 }, { x: 1340, n: -91, count: 25 }, { x: 2380, n: 89, count: 17 }]

/** Modern land use follows the existing low ground; it never generates the landform. */
export function createLandUse(finalGround: (x: number, z: number) => number, groundMaterial: THREE.MeshStandardMaterial) {
  const root = new THREE.Group(), plots: Plot[] = [], materials: THREE.MeshStandardMaterial[] = [], geometries: THREE.BufferGeometry[] = []
  function protectedSite(x: number, z: number) { return Math.abs(x - NATURAL_BRIDGE.x) < 250 && Math.abs(z - outletZ(x)) < 220 || Math.hypot(x - PIT.x, z) < 165 || Math.hypot(x - KARREN.x, z - KARREN.z) < 80 || Math.hypot(x - STONE_FOREST.x, z - STONE_FOREST.z) < 110 || villageSites.some(v => Math.hypot(x - v.x, z - outletZ(v.x) - v.n) < 51) }
  function addPlot(corners: Point[], seed: number) {
    const samples = [...corners, [(corners[0]![0] + corners[2]![0]) / 2, (corners[0]![1] + corners[2]![1]) / 2] as Point]
    const hs = samples.map(p => finalGround(...p)); if (Math.max(...hs) - Math.min(...hs) > 5.5 || samples.some(([x, z]) => protectedSite(x, z) || x > 180 && Math.abs(z - outletZ(x)) < 29) || hash(seed + 15) < .10) return
    plots.push({ corners, seed })
  }
  // Field boundaries share perturbed survey corners rather than isolated, equal squares.
  function corner(i: number, j: number): Point { const seed = i * 197 + j * 71; return [i * 86 + (hash(seed) - .5) * 32, j * 77 + (hash(seed + 6) - .5) * 28] }
  for (let j = -15; j <= 23; j++)for (let i = -6; i <= 35; i++) { const corners = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)]; if (corners.some(([x, z]) => x > 180 && Math.abs(z - outletZ(x)) < 112)) continue; addPlot(corners, i * 137 + j * 39 + 112) }
  // Narrow valley plots bend with the river and keep a continuous uncultivated margin.
  for (let side = -1; side <= 1; side += 2)for (let i = 0; i < 49; i++)for (let j = 0; j < 2; j++) {
    const x0 = 300 + i * 82, x1 = x0 + 79, n0 = side * (32 + j * 30), n1 = side * (59 + j * 30), corners: Point[] = [[x0, outletZ(x0) + n0], [x1, outletZ(x1) + n0], [x1, outletZ(x1) + n1], [x0, outletZ(x0) + n1]]; if (side < 0) corners.reverse(); addPlot(corners, 9000 + i * 11 + j + side)
  }
  const lanes: Lane[] = []
  function road(points: Point[], width: number) { lanes.push({ points, width }) }
  for (const side of [-1, 1]) { let points: Point[] = []; for (let i = 0; i < 90; i++) { const x = 345 + i * 46; if (Math.abs(x - NATURAL_BRIDGE.x) < 260) { if (points.length > 1) road(points, 1.6); points = [] } else points.push([x, outletZ(x) + side * (102 + 4 * Math.sin(x * .008))]) } if (points.length > 1) road(points, 1.6) }
  const houseSites: { x: number; z: number; angle: number; w: number; d: number; h: number }[] = []
  villageSites.forEach((v, vi) => {
    const z = outletZ(v.x) + v.n; road([[v.x - 52, z], [v.x, z + Math.sign(v.n) * 9], [v.x + 49, z + 4]], 1.45); for (let i = 0; i < v.count; i++) {
      const row = i % 3, col = Math.floor(i / 3), x = v.x + (col - (v.count / 3 - 1) / 2) * 14 + (hash(i + vi * 61) - .5) * 4, zz = z + (row - 1) * 17 + (hash(i + 77) - .5) * 4, hs = [finalGround(x - 5, zz - 5), finalGround(x + 5, zz + 5), finalGround(x, zz)]; if (Math.max(...hs) - Math.min(...hs) > 2.4 || Math.abs(zz - outletZ(x)) < 32) continue
      houseSites.push({ x, z: zz, angle: (hash(i + vi * 31) - .5) * .28, w: 6 + hash(i + 57) * 3, d: 8 + hash(i + 91) * 4, h: 4.2 + hash(i + 11) * 2.8 })
    }
  })
  const cover = createLandCover(groundMaterial, plots, lanes)
  const wallG = new THREE.BoxGeometry(1, 1, 1), roofG = new THREE.BufferGeometry(); roofG.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, -.5, .5, 0, -.5, 0, 1, -.5, -.5, 0, .5, 0, 1, .5, .5, 0, .5, -.5, 0, -.5, 0, 1, -.5, -.5, 0, .5, 0, 1, -.5, 0, 1, .5, -.5, 0, .5, 0, 1, -.5, .5, 0, -.5, 0, 1, .5, .5, 0, -.5, .5, 0, .5, 0, 1, .5], 3)); roofG.computeVertexNormals(); geometries.push(wallG, roofG)
  const wallM = new THREE.MeshStandardMaterial({ color: '#e0d7bd', roughness: 1, transparent: true, opacity: 0 }), roofM = new THREE.MeshStandardMaterial({ color: '#575b55', roughness: .95, side: THREE.DoubleSide, transparent: true, opacity: 0 }), baseM = new THREE.MeshStandardMaterial({ color: '#89897b', roughness: 1, transparent: true, opacity: 0 }); materials.push(wallM, roofM, baseM)
  const walls = new THREE.InstancedMesh(wallG, wallM, houseSites.length), roofs = new THREE.InstancedMesh(roofG, roofM, houseSites.length), bases = new THREE.InstancedMesh(wallG, baseM, houseSites.length), dummy = new THREE.Object3D(); root.add(walls, roofs, bases); for (const m of [walls, roofs, bases]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true }
  const windowsM = new THREE.MeshStandardMaterial({ color: '#3c4a45', roughness: .8, transparent: true, opacity: 0 }); materials.push(windowsM); const windows = new THREE.InstancedMesh(wallG, windowsM, houseSites.length * 3); root.add(windows); windows.frustumCulled = false
  const treeSites: { x: number; z: number; size: number; seed: number }[] = []
  villageSites.forEach((v, j) => {
    for (let i = 0; i < 32; i++) {
      const seed = i + j * 95, a = hash(seed) * Math.PI * 2, r = 34 + hash(seed + 51) * 38, x = v.x + Math.cos(a) * r, z = outletZ(v.x) + v.n + Math.sin(a) * r, size = 2.6 + hash(seed + 18) * 1.35;
      if (Math.abs(z - outletZ(x)) < 32 || treeSites.some(t => Math.hypot(t.x - x, t.z - z) < (t.size + size) * 1.05)) continue
      if (houseSites.some(h => { const cs = Math.cos(h.angle), sn = Math.sin(h.angle), dx = x - h.x, dz = z - h.z, u = dx * cs - dz * sn, w = dx * sn + dz * cs; return Math.hypot(Math.max(0, Math.abs(u) - h.w / 2 - 1), Math.max(0, Math.abs(w) - h.d / 2 - 1)) < size * 1.12 + 1 })) continue
      treeSites.push({ x, z, size, seed })
    }
  })
  const trees = createVillageTrees(treeSites); root.add(trees.root)
  function refresh(ground: (x: number, z: number) => number) {
    houseSites.forEach((h, i) => { const cs = Math.cos(h.angle), sn = Math.sin(h.angle), corners = [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]].map(([u, v]) => ground(h.x + u! * h.w * cs + v! * h.d * sn, h.z - u! * h.w * sn + v! * h.d * cs)), top = Math.max(...corners) + .22, bottom = Math.min(...corners) - .3; dummy.rotation.set(0, h.angle, 0); dummy.position.set(h.x, top + h.h / 2, h.z); dummy.scale.set(h.w, h.h, h.d); dummy.updateMatrix(); walls.setMatrixAt(i, dummy.matrix); dummy.position.y = (top + bottom) / 2; dummy.scale.set(h.w + .35, top - bottom, h.d + .35); dummy.updateMatrix(); bases.setMatrixAt(i, dummy.matrix); dummy.position.y = top + h.h; dummy.scale.set(h.w + 1, 2.3, h.d + 1); dummy.updateMatrix(); roofs.setMatrixAt(i, dummy.matrix); for (let k = 0; k < 3; k++) { const lx = (k - 1) * h.w * .29, lz = h.d / 2 + .025; dummy.position.set(h.x + lx * cs + lz * sn, top + (k === 1 ? 1.3 : 2.8), h.z - lx * sn + lz * cs); dummy.scale.set(k === 1 ? 1.2 : .9, k === 1 ? 2.6 : 1.1, .10); dummy.updateMatrix(); windows.setMatrixAt(i * 3 + k, dummy.matrix) } })
    for (const m of [walls, roofs, bases, windows]) m.instanceMatrix.needsUpdate = true
    trees.refresh(ground)
  }
  function update(s: State) { const a = smooth(.74, .90, dissolution(s.progress, s.conditions)); root.visible = !s.section && a > .001; materials.forEach(m => m.opacity = a); cover.setOpacity(s.section ? 0 : a); trees.setOpacity(a) }
  const plotCenter = (p: Plot): Point => [p.corners.reduce((s, a) => s + a[0], 0) / 4, p.corners.reduce((s, a) => s + a[1], 0) / 4], closest = plots.reduce((best, p) => { const a = plotCenter(p), b = plotCenter(best); return Math.hypot(a[0] - 580, a[1] - 270) < Math.hypot(b[0] - 580, b[1] - 270) ? p : best }, plots[0]!); const points = { village: [620, outletZ(620) + 91] as Point, farmland: plotCenter(closest) }
  return { root, refresh, update, points, cover, treeSites, stats: { plots: plots.length, houses: houseSites.length, trees: treeSites.length }, dispose() { cover.dispose(); trees.dispose(); geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()) } }
}
