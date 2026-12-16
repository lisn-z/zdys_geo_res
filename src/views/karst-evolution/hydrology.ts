import * as THREE from 'three'
import { hash, clamp, smooth } from '@/components/common/landform-lab/math'
import { caveCeiling, caveSize, caveFloor, groundwaterLevel, height, dissolution, field, surfaceAt } from './model'
import type { State, Vec3 } from '@/components/common/landform-lab/types'

export const jointAperture = (s: State) => .38 + caveSize(s.progress, s.conditions) * .87

/** The cut face samples the same 160 columns as the surface of the section block. */
const dx = 370 / 160, profileFields = Array.from({ length: 161 }, (_, i) => field(-185 + i * dx, 0))
export function sectionProfile(s: State) {
  const dose = dissolution(s.progress, s.conditions), top = profileFields.map(f => surfaceAt(f, dose))
  return (x: number) => { const u = Math.max(0, Math.min(159.999999, (x + 185) / dx)), i = Math.floor(u); return top[i]! + (top[i + 1]! - top[i]!) * (u - i) }
}

/** Descending joints stay below the evolving cut surface, including between bends. */
export function infiltrationPaths(s: State): Vec3[][] {
  const surface = sectionProfile(s), halfWidth = jointAperture(s) * .56, end = caveCeiling(-60, caveSize(s.progress, s.conditions)) - .10
  const ceiling = (x: number) => Math.min(surface(x - halfWidth), surface(x), surface(x + halfWidth)) - halfWidth - .25
  let lowest = Infinity; for (let x = -132; x <= -20; x += .5)lowest = Math.min(lowest, ceiling(x))
  const merge = end + (lowest - end) * .32
  return [-130, -98, -22].map((x, i) => {
    const top = ceiling(x), span = top - end, route: Vec3[] = [[x, top, -.10], [x, top - span * .23, -.10], [x + (i === 2 ? -11 : 12), top - span * .42, -.10], [-60, merge, -.10], [-60, end, -.10]]
    // Fit the upstream endpoint to the full surface envelope, not just to its own column.
    for (let j = 2; j >= 1; j--) { const a = route[j]!, b = route[j + 1]!; let allowed = a[1]; for (let k = 0; k < 96; k++) { const q = k / 96, xx = a[0] + (b[0] - a[0]) * q; allowed = Math.min(allowed, (ceiling(xx) - b[1] * q) / (1 - q)) } a[1] = allowed }
    return route
  })
}

/** Enlarged dissolved-ion symbols continue from a joint into the water-filled
 * passage. The low channel route is inside the actual cavity at every stage;
 * it is not a stream of mineral grains falling out of solution. */
export function dissolvedTransportPoint(s: State, route: Vec3[], phase: number): Vec3 {
  const size = caveSize(s.progress, s.conditions), q = clamp(phase), channel = (x: number) => caveFloor(x) + Math.min(.35, .12 + size * .23)
  if (q < .58) { const u = (.25 + q / .58 * .75) * (route.length - 1), j = Math.min(route.length - 2, Math.floor(u)), f = u - j, a = route[j]!, b = route[j + 1]!; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, .4] }
  if (q < .74) { const end = route[route.length - 1]!, f = (q - .58) / .16; return [end[0], end[1] + (channel(end[0]) - end[1]) * f, .4] }
  const x = -60 + (q - .74) / .26 * 245; return [x, channel(x), .4]
}
export function createHydrology() {
  const root = new THREE.Group(), soilG = new THREE.BufferGeometry(), soilM = new THREE.MeshStandardMaterial({ color: '#816343', roughness: 1, side: THREE.DoubleSide }), soil = new THREE.Mesh(soilG, soilM); root.add(soil)
  const dropG = new THREE.BufferGeometry(), dropP = new Float32Array(126 * 3), dropM = new THREE.PointsMaterial({ color: '#73cbe6', size: 2.4, transparent: true, opacity: .92, depthWrite: false }), drops = new THREE.Points(dropG, dropM); dropG.setAttribute('position', new THREE.BufferAttribute(dropP, 3)); drops.frustumCulled = false; root.add(drops)
  dropM.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat r=length(gl_PointCoord-.5);if(r>.5)discard;diffuseColor.a*=1.-smoothstep(.15,.5,r);') }
  const rainG = new THREE.BufferGeometry(), rainP = new Float32Array(110 * 6), rainM = new THREE.LineBasicMaterial({ color: '#b8dfe5', transparent: true, opacity: .82, depthWrite: false }), rain = new THREE.LineSegments(rainG, rainM); rainG.setAttribute('position', new THREE.BufferAttribute(rainP, 3)); root.add(rain); rain.frustumCulled = false
  const sedimentG = new THREE.IcosahedronGeometry(1, 0), sedimentM = new THREE.MeshStandardMaterial({ color: '#92734c', roughness: 1 }), sediment = new THREE.InstancedMesh(sedimentG, sedimentM, 35), dummy = new THREE.Object3D(); root.add(sediment); sediment.frustumCulled = false
  const gasG = new THREE.SphereGeometry(.65, 6, 4), gasM = new THREE.MeshBasicMaterial({ color: '#d7a853' }), gas = new THREE.InstancedMesh(gasG, gasM, 54), atom = new THREE.Object3D(); root.add(gas); gas.frustumCulled = false;
  const ionG = new THREE.BufferGeometry(), ionP = new Float32Array(72 * 3), ionM = new THREE.PointsMaterial({ color: '#fff2bd', size: 1.6, transparent: true, opacity: .95, depthWrite: false }), ions = new THREE.Points(ionG, ionM); ionG.setAttribute('position', new THREE.BufferAttribute(ionP, 3)); ions.frustumCulled = false; root.add(ions); ionM.onBeforeCompile = dropM.onBeforeCompile;
  let last = '', lastTime = -1, routes: Vec3[][] = [], surface: number[] = [], current: State
  function rebuild(s: State) { routes = infiltrationPaths(s); const faceSurface = sectionProfile(s); surface = Array.from({ length: 111 }, (_, i) => faceSurface(-160 + i * 1.45)); const vertices: number[] = [], indices: number[] = []; for (let i = 0; i < 111; i++) { const x = -160 + i * 1.45, y = surface[i]!; vertices.push(x, y + .20, .18, x, y - 2.2, .18); if (i < 110) { const k = i * 2; indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) } } soilG.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); soilG.setIndex(indices); soilG.computeVertexNormals(); soilG.computeBoundingSphere() }

  function update(s: State, t: number, force = false) {
    current = s; root.visible = s.section; if (!root.visible) return; const key = JSON.stringify([s.progress, s.conditions]); if (key !== last && (force || t - lastTime > .20 || !last)) { rebuild(s); last = key; lastTime = t } const d = dissolution(s.progress, s.conditions), wet = s.rain; drops.visible = wet; rain.visible = wet; sediment.visible = wet && d > .5
    gas.visible = wet && s.focus === 'soil'; ions.visible = wet && s.conditions.rock === 0 && d > .005;
    if (!wet) return
    if (gas.visible) for (let i = 0; i < 18; i++) { const q = (t * .22 + hash(i)) % 1, baseX = -130 + (i % 3) * 36, hi = height(baseX, 0, s.progress, s.conditions), x = baseX + (1 - q) * (hash(i + 9) - .5) * 28, y = hi - 1.2 + (1 - q) * 4; for (let a = 0; a < 3; a++) { atom.position.set(x + (a - 1) * (1 - q) * 1.6, y, .9); atom.scale.setScalar((a === 1 ? .7 : 1) * (1 - smooth(.76, 1, q))); atom.updateMatrix(); gas.setMatrixAt(i * 3 + a, atom.matrix) } } gas.instanceMatrix.needsUpdate = true;
    if (ions.visible) for (let i = 0; i < 72; i++) { const point = dissolvedTransportPoint(s, routes[i % routes.length]!, (t * .10 + i / 72) % 1); ionP.set(point, i * 3) } ionG.getAttribute('position').needsUpdate = true;
    for (let i = 0; i < 126; i++) { const route = routes[i % routes.length]!, q = ((t * .16 + i / 42) % 1) * (route.length - 1), j = Math.min(route.length - 2, Math.floor(q)), a = route[j]!, b = route[j + 1]!, f = q - j; dropP.set([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, .13], i * 3) } dropG.getAttribute('position').needsUpdate = true
    for (let i = 0; i < 110; i++) { const x = -160 + i * 1.45, y = surface[i]! + ((hash(i + 71) * 70 - t * 24) % 70 + 70) % 70; rainP.set([x, y, -1, x - .25, y + 6.0, -1], i * 6) } rainG.getAttribute('position').needsUpdate = true
    for (let i = 0; i < 35; i++) { const x = -108 + ((t * 8 + i * 7.4) % 244), level = groundwaterLevel(x, s.progress, s.conditions), radius = .18 + hash(i) * .35; dummy.position.set(x, Math.min(level - .15, caveFloor(x) + .5 + Math.abs(Math.sin(t * 2 + i)) * .25), -.4 - hash(i + 13) * 1.8); dummy.rotation.set(t + i, t * .7 + i, 0); dummy.scale.setScalar(radius); dummy.updateMatrix(); sediment.setMatrixAt(i, dummy.matrix) } sediment.instanceMatrix.needsUpdate = true
  }
  return { root, update, anchor(): Vec3 { return [-105, height(-105, 0, current.progress, current.conditions) - 1, .2] }, dispose() { gasG.dispose(); gasM.dispose(); ionG.dispose(); ionM.dispose();[soilG, dropG, rainG, sedimentG].forEach(g => g.dispose());[soilM, dropM, rainM, sedimentM].forEach(m => m.dispose()) } }
}
