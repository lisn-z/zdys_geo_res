import * as THREE from 'three'
import { clamp, hash, mix, smooth } from '@/components/common/landform-lab/math'
import { height, history, riverHeight, riverWidth, riverX } from './model'
import type { State } from '@/components/common/landform-lab/types'

/** Enlarged grains stay in the same channel as the water and settle onto its bed. */
export function sedimentParticle(i: number, phase: number, s: State, ground = (x: number, z: number) => height(x, z, s.progress, s.conditions)) {
  const gravel = i % 3 === 0, stop = gravel ? -105 + hash(i + 63) * 120 : 45 + hash(i + 63) * 100
  const u = clamp(phase / .84), z = mix(-610, stop, 1 - Math.pow(1 - u, 1.7)), settled = smooth(.53, .84, phase)
  const radius = gravel ? .95 + hash(i + 34) * .65 : .34 + hash(i + 34) * .30
  const lateral = (hash(i + 71) - .5) * (gravel ? .78 : .94) * riverWidth(z, s.progress), x = riverX(z) + lateral
  const floor = ground(x, z), water = riverHeight(z, s.progress, s.conditions)
  // Gravel rolls/hops along the bed; smaller suspended grains travel farther before settling.
  const hop = gravel ? Math.abs(Math.sin(phase * 42 + i)) * .20 : .42 + .14 * Math.sin(phase * 25 + i)
  const y = floor + radius * (.68 + .32 * (1 - settled)) + Math.max(0, Math.min(hop, water - floor - radius * .3)) * (1 - settled)
  return { x, y, z, radius, gravel, settled, scale: smooth(0, .035, phase) * (1 - smooth(.94, 1, phase)) }
}

export function createSedimentTransport() {
  const root = new THREE.Group(), g = new THREE.IcosahedronGeometry(1, 1), m = new THREE.MeshStandardMaterial({ roughness: .92, transparent: true }), moving = new THREE.InstancedMesh(g, m, 420), bed = new THREE.InstancedMesh(g, m, 640), o = new THREE.Object3D(), color = new THREE.Color()
  root.add(moving, bed); moving.frustumCulled = bed.frustumCulled = false; moving.castShadow = bed.castShadow = false; moving.receiveShadow = bed.receiveShadow = true
  for (let i = 0; i < 420; i++) { color.set(i % 3 === 0 ? '#70523a' : '#e3c48b'); color.multiplyScalar(.85 + hash(i + 8) * .35); moving.setColorAt(i, color) }
  for (let i = 0; i < 640; i++) { color.set(i % 3 === 0 ? '#987047' : '#ddbb7e'); color.multiplyScalar(.84 + hash(i + 9) * .30); bed.setColorAt(i, color) }
  let last = -1, lastTime = -1
  function update(s: State, ground: (x: number, z: number) => number, time: number) {
    const opacity = 1 - smooth(.17, .25, s.progress); root.visible = opacity > .001; if (!root.visible) return; m.opacity = opacity
    if (s.progress === last && time === lastTime) return
    lastTime = time
    // The bed records geological progress. Suspended grains follow the water clock.
    for (let i = 0; i < 420; i++) {
      const phase = (time * .12 + hash(i + 19)) % 1, p = sedimentParticle(i, phase, s, ground)
      o.position.set(p.x, p.y, p.z); o.rotation.set((i + phase * 13) * (1 - p.settled), i * .7 + Math.min(.84, phase) * 8, i * .37 * (1 - p.settled)); o.scale.set(p.radius * p.scale, p.radius * .68 * p.scale, p.radius * .85 * p.scale); o.updateMatrix(); moving.setMatrixAt(i, o.matrix)
    }
    moving.instanceMatrix.needsUpdate = true
    if (s.progress === last) return
    last = s.progress
    const count = Math.round(history(s.progress).sediment * 640); bed.count = count
    for (let i = 0; i < count; i++) {
      const coarse = i % 3 === 0, z = coarse ? -105 + hash(i + 120) * 120 : 45 + hash(i + 120) * 100, x = riverX(z) + (hash(i + 133) - .5) * riverWidth(z, s.progress) * .96, r = coarse ? .85 + hash(i + 154) * .65 : .27 + hash(i + 154) * .30
      o.position.set(x, ground(x, z) + r * .45, z); o.rotation.set(.4, hash(i + 163) * 6.28, .2); o.scale.set(r, r * .60, r * .86); o.updateMatrix(); bed.setMatrixAt(i, o.matrix)
    }
    bed.instanceMatrix.needsUpdate = true
  }
  return { root, update, dispose() { g.dispose(); m.dispose() } }
}
