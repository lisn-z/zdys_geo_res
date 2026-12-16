import * as THREE from 'three'
import { hash, mix, smooth } from '@/components/common/landform-lab/math'
import { caveSize, dissolution, dolineRadius, DOLINE } from './model'
import type { State } from '@/components/common/landform-lab/types'
import { surfaceJoints } from './surface-joints'

/** Follow the rendered basin slopes; never animate water uphill toward a preset point. */
export function dolineRunoffPaths(ground: (x: number, z: number) => number) {
  const routes: THREE.Vector3[][] = []
  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * Math.PI * 2 + .13, r = .70 * dolineRadius(angle)
    let x = DOLINE.x + Math.cos(angle) * DOLINE.rx * r, z = DOLINE.z + Math.sin(angle) * DOLINE.rz * r
    const startDistance = Math.hypot(x - DOLINE.x, z - DOLINE.z)
    const path: THREE.Vector3[] = []
    for (let step = 0; step < 85; step++) {
      const y = ground(x, z); path.push(new THREE.Vector3(x, y + .45, z))
      if (Math.hypot(x - DOLINE.x, z - DOLINE.z) < 4) break
      let nx = x, nz = z, low = y
      for (let j = 0; j < 16; j++) {
        const a = j / 16 * Math.PI * 2, xx = x + Math.cos(a) * 2.8, zz = z + Math.sin(a) * 2.8, yy = ground(xx, zz)
        if (yy < low - .0001) { low = yy; nx = xx; nz = zz }
      }
      if (nx === x && nz === z) break
      x = nx; z = nz
    }
    const end = path[path.length - 1]!
    const distance = Math.hypot(end.x - DOLINE.x, end.z - DOLINE.z)
    if (path.length <= 5 || distance >= startDistance * .65) continue
    // The last gradient step can end just outside the shaft. Only connect a
    // route if the intervening sill is below the height of the arriving water.
    if (distance < 6) {
      const middle = ground((end.x + DOLINE.x) / 2, (end.z + DOLINE.z) / 2)
      const lip = ground(DOLINE.x, DOLINE.z)
      if (Math.max(middle, lip) < end.y) {
        const top = Math.min(end.y, lip + .35)
        path.push(new THREE.Vector3(DOLINE.x, top, DOLINE.z), new THREE.Vector3(DOLINE.x, top - 2, DOLINE.z), new THREE.Vector3(DOLINE.x, top - 7, DOLINE.z))
      }
    }
    routes.push(path)
  }
  return routes
}

/** Raindrops receive a visible, enlarged CO2 symbol, then enter the same surface joints. */
export function createSurfaceWater() {
  const root = new THREE.Group(), g = new THREE.BufferGeometry(), positions: number[] = [], ix: number[] = []
  for (const line of surfaceJoints) for (let n = 0; n < line.length - 1; n++) { const a = line[n]!, b = line[n + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len, steps = Math.ceil(len / 2), off = positions.length / 3; for (let j = 0; j <= steps; j++) { const q = j / steps, x = mix(a[0], b[0], q), z = mix(a[1], b[1], q), w = .52 + .16 * Math.sin(q * 10 + n); positions.push(x + nx * w, 0, z + nz * w, x - nx * w, 0, z - nz * w); if (j < steps) { const k = off + j * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) } } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); g.setIndex(ix); const m = new THREE.MeshStandardMaterial({ color: '#575546', roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: .85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), joints = new THREE.Mesh(g, m); joints.frustumCulled = false; root.add(joints)
  // A joint becomes an open shaft here. Do not leave a strip of rock across it.
  const opening = { value: new THREE.Vector3(DOLINE.x, DOLINE.z, 0) }
  m.onBeforeCompile = shader => {
    shader.uniforms.jointOpening = opening
    shader.vertexShader = 'varying vec2 jointXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\njointXZ=position.xz;')
    shader.fragmentShader = 'uniform vec3 jointOpening; varying vec2 jointXZ;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(distance(jointXZ,jointOpening.xy)<jointOpening.z) discard;')
  }
  const dropG = new THREE.SphereGeometry(.85, 10, 8), dropM = new THREE.MeshPhysicalMaterial({ color: '#76c4db', roughness: .16, clearcoat: .7, metalness: 0, transparent: true, opacity: .9 }), drops = new THREE.InstancedMesh(dropG, dropM, 48), gasG = new THREE.SphereGeometry(.5, 6, 5), gasM = new THREE.MeshBasicMaterial({ color: '#e8b961', transparent: true, opacity: .95 }), gas = new THREE.InstancedMesh(gasG, gasM, 72), dummy = new THREE.Object3D(); root.add(drops, gas); drops.frustumCulled = gas.frustumCulled = false
  let ground: (x: number, z: number) => number = () => 300
  let runoff: THREE.Vector3[][] = []
  function refresh(sample: (x: number, z: number) => number) { ground = sample; const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++)p.setY(i, ground(p.getX(i), p.getZ(i)) + .065); p.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); runoff = dolineRunoffPaths(ground) }
  function update(s: State, t: number) {
    const dose = dissolution(s.progress, s.conditions), alpha = 1 - smooth(.48, .78, dose)
    root.visible = !s.section; m.opacity = alpha * .85; joints.visible = alpha > .001
    opening.value.z = 2.6 * caveSize(s.progress, s.conditions)
    drops.visible = s.rain && root.visible
    gas.visible = drops.visible && dose < .42 && (!s.focus || s.focus === 'limestone' || s.focus === 'soil')
    if (!drops.visible) return
    for (let i = 0; i < 24; i++) {
      const line = surfaceJoints[i % surfaceJoints.length]!, segment = Math.floor(i / surfaceJoints.length) % (line.length - 1)
      const a = line[segment]!, b = line[segment + 1]!, f = .2 + hash(i + 17) * .6, x = mix(a[0], b[0], f), z = mix(a[1], b[1], f), y = ground(x, z), q = (t * .20 + hash(i)) % 1
      // Above-ground fall and CO2 uptake finish before the drop vanishes into the rock.
      const yy = q < .75 ? y + (1 - q / .75) * 38 : y - (q - .75) * 28
      dummy.position.set(x, yy, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(.9 * alpha, 1.45 * alpha, .9 * alpha); dummy.updateMatrix(); drops.setMatrixAt(i, dummy.matrix)
      for (let k = 0; k < 3; k++) { const r = 1 - smooth(.1, .60, q), angle = hash(i + 5) * 6.28; dummy.position.set(x + Math.cos(angle) * r * 11 + (k - 1) * r * 1.2, yy + (k === 1 ? 0 : .2), z + Math.sin(angle) * r * 11); dummy.scale.setScalar(q > .62 ? 0 : r * (k === 1 ? .7 : 1)); dummy.updateMatrix(); gas.setMatrixAt(i * 3 + k, dummy.matrix) }
    }
    for (let i = 0; i < 24; i++) {
      const path = runoff.length ? runoff[i % runoff.length] : undefined, q = (t * .16 + hash(i + 103)) % 1
      if (path && dose > .025) {
        const u = q * (path.length - 1), j = Math.floor(u), a = path[j]!, b = path[Math.min(j + 1, path.length - 1)]!
        dummy.position.lerpVectors(a, b, u - j)
        const size = smooth(.025, .15, dose) * (1 - smooth(.94, 1, q))
        dummy.scale.set(.8 * size, .46 * size, 1.35 * size)
        dummy.rotation.set(Math.atan2(a.y - b.y, Math.hypot(b.x - a.x, b.z - a.z)), Math.atan2(b.x - a.x, b.z - a.z), 0, 'YXZ')
      } else dummy.scale.setScalar(0)
      dummy.updateMatrix(); drops.setMatrixAt(i + 24, dummy.matrix)
    }
    drops.instanceMatrix.needsUpdate = true; gas.instanceMatrix.needsUpdate = true
  }
  return { root, refresh, update, dispose() { g.dispose(); m.dispose(); dropG.dispose(); dropM.dispose(); gasG.dispose(); gasM.dispose() } }
}
