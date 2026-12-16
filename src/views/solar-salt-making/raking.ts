import * as THREE from 'three'

/** Shared with the visible wooden rake: all marks follow these exact tips. */
export const RAKE_CONTACT = Object.freeze({
  teeth: 9, spacing: .12, tipY: .015, tipZ: .18,
  fieldY: .08, baseY: .065, toothRadius: .018,
})

export interface RakingUpdate {
  desired: THREE.Vector3
  active: boolean
  progress: number
  drying: number
  /** Seconds since the last rendered frame. */
  delta: number
}

/** Tracks the nine teeth through damp mud; nothing is stamped on untouched land. */
export function createRaking(scene: THREE.Scene, mud: THREE.MeshStandardMaterial) {
  const TEETH = RAKE_CONTACT.teeth, CAPACITY = 960, MAX_SEGMENT = .09
  const position = new THREE.Vector3(-6.5, RAKE_CONTACT.baseY, .5)
  const goal = position.clone(), previous = position.clone()
  const step = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3()
  const dummy = new THREE.Object3D(), tint = new THREE.Color()
  const group = new THREE.Group(); scene.add(group)
  const grooveMaterial = mud.clone(), ridgeMaterial = mud.clone()
  grooveMaterial.roughness = ridgeMaterial.roughness = 1
  grooveMaterial.polygonOffset = true; grooveMaterial.polygonOffsetFactor = -1
  grooveMaterial.polygonOffsetUnits = -1
  const grooveGeometry = new THREE.PlaneGeometry(1, 1)
  grooveGeometry.rotateX(-Math.PI / 2)
  const ridgeGeometry = new THREE.IcosahedronGeometry(1, 0)
  const clodGeometry = new THREE.DodecahedronGeometry(1, 0)
  const grooves = new THREE.InstancedMesh(grooveGeometry, grooveMaterial, CAPACITY * TEETH)
  const ridges = new THREE.InstancedMesh(ridgeGeometry, ridgeMaterial, CAPACITY * TEETH * 2)
  const clods = new THREE.InstancedMesh(clodGeometry, ridgeMaterial, CAPACITY * 2)
  for (const mesh of [grooves, ridges, clods]) {
    mesh.count = 0; mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.receiveShadow = true; group.add(mesh)
  }
  // Tiny, pale ridges catch the scene light without expensive per-grain shadows.
  ridges.castShadow = clods.castShadow = false
  let cursor = 0, stampCount = 0, previousProgress = 0, wasActive = false
  let dirty = false, autoPhase = 0, settling = false, automaticIndex = 0
  const autoFrom = position.clone(), autoTo = position.clone()
  const autoQueue: number[] = []
  const hash = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v) }
  function place(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number,
    sx: number, sy: number, sz: number, rotation: number) {
    dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz)
    dummy.rotation.set(0, rotation, 0); dummy.updateMatrix(); mesh.setMatrixAt(index, dummy.matrix)
  }
  function stamp(a: THREE.Vector3, b: THREE.Vector3) {
    const dx = b.x - a.x, dz = b.z - a.z, distance = Math.hypot(dx, dz)
    if (distance < .00001) return
    const angle = Math.atan2(dx, dz), nx = dz / distance, nz = -dx / distance
    const midX = (a.x + b.x) / 2, midZ = (a.z + b.z) / 2 + RAKE_CONTACT.tipZ
    for (let tooth = 0; tooth < TEETH; tooth++) {
      const id = cursor * TEETH + tooth, n = hash(stampCount * 17 + tooth)
      const x = midX + (tooth - (TEETH - 1) / 2) * RAKE_CONTACT.spacing, z = midZ
      // Nine narrow channels lie behind the actual rake teeth, with a little
      // displaced earth on either edge; they never cross the retaining banks.
      if (x < -8.35 || x > -1.65 || z < -2.8 || z > 2.0) {
        place(grooves, id, 0, 0, 0, 0, 0, 0, 0)
        place(ridges, id * 2, 0, 0, 0, 0, 0, 0, 0)
        place(ridges, id * 2 + 1, 0, 0, 0, 0, 0, 0, 0)
        continue
      }
      place(grooves, id, x, RAKE_CONTACT.fieldY + .0006, z, .026 + n * .004, 1, distance * 1.015, angle)
      tint.setScalar(.82 + n * .2); grooves.setColorAt(id, tint)
      for (let side = 0; side < 2; side++) {
        const sign = side === 0 ? -1 : 1
        place(ridges, id * 2 + side, x + nx * .022 * sign, .084 + n * .002,
          z + nz * .022 * sign, .011 + n * .006, .007 + n * .005, distance * .52, angle)
        tint.setScalar(.92 + n * .16); ridges.setColorAt(id * 2 + side, tint)
      }
    }
    for (let n = 0; n < 2; n++) {
      const seed = hash(stampCount * 37 + n), x = THREE.MathUtils.clamp(midX + (hash(stampCount * 59 + n) - .5) * 1.06, -8.3, -1.7)
      const z = THREE.MathUtils.clamp(midZ + (seed - .5) * .17, -2.75, 1.95), size = .016 + seed * .024
      const amount = distance > .025 && seed > .7 ? size : 0
      place(clods, cursor * 2 + n, x, .083 + size * .45, z, amount * 1.2, amount * .65, amount, seed * 6.28)
      tint.setScalar(.88 + seed * .22); clods.setColorAt(cursor * 2 + n, tint)
    }
    stampCount++; cursor = (cursor + 1) % CAPACITY
    const count = Math.min(stampCount, CAPACITY)
    grooves.count = count * TEETH; ridges.count = count * TEETH * 2; clods.count = count * 2
    dirty = true
  }
  function commit() {
    if (!dirty) return
    for (const mesh of [grooves, ridges, clods]) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    dirty = false
  }
  function reset() {
    cursor = stampCount = 0; previousProgress = 0; wasActive = settling = false
    autoQueue.length = 0; autoPhase = automaticIndex = 0
    position.set(-6.5, RAKE_CONTACT.baseY, .5); goal.copy(position)
    for (const mesh of [grooves, ridges, clods]) mesh.count = 0
    group.visible = false
  }
  function beginAutomatic(index: number) {
    autoPhase = .0001
    autoFrom.copy(position)
    // The button/keyboard alternative performs a short visible rake stroke,
    // using different strips instead of revealing a pre-made field texture.
    autoTo.set(-7.3 + (index % 5) * 1.12, RAKE_CONTACT.baseY, index % 2 ? -1.7 : .95)
  }
  /** Only call from the explicit keyboard/button action, never infer it from progress. */
  function queueStroke() { autoQueue.push(automaticIndex++) }
  /** Preserve the last pointer target even if a whole short drag occurred between frames. */
  function endStroke(desired?: THREE.Vector3) {
    if (desired) {
      autoQueue.length = 0; autoPhase = 0
      goal.set(THREE.MathUtils.clamp(desired.x, -8, -2), RAKE_CONTACT.baseY,
        THREE.MathUtils.clamp(desired.z, -2.6, 1.8))
    }
    settling = position.distanceTo(goal) > .0001
  }
  function update({desired, active, progress, drying, delta}: RakingUpdate) {
    if (progress + 1e-5 < previousProgress) reset()
    const dt = THREE.MathUtils.clamp(delta || 1 / 40, 0, .05)
    previousProgress = progress
    if (active) { autoQueue.length = 0; autoPhase = 0; settling = false }
    else if (wasActive) endStroke()
    if (!active && autoPhase === 0 && autoQueue.length) beginAutomatic(autoQueue.shift()!)
    let writing = active || settling
    if (autoPhase > 0) {
      autoPhase += dt
      const p = Math.min(1, autoPhase / .65)
      goal.lerpVectors(autoFrom, autoTo, p * p * (3 - 2 * p))
      writing = true
      if (p === 1 && position.distanceTo(autoTo) < .001) { autoPhase = 0; settling = true }
    } else if (active) {
      goal.set(THREE.MathUtils.clamp(desired.x, -8, -2), RAKE_CONTACT.baseY, THREE.MathUtils.clamp(desired.z, -2.6, 1.8))
    } else if (!settling) goal.copy(position)
    previous.copy(position)
    // A light 24 ms response keeps a little weight without the former hard speed
    // cap. The tail continues to the final pointer target after release.
    step.copy(goal).sub(position).multiplyScalar(1 - Math.exp(-42 * dt))
    position.add(step); position.y = RAKE_CONTACT.baseY
    if (settling && position.distanceTo(goal) < .001) { position.copy(goal); settling = false }
    if (writing) {
      // Each rendered movement is the actual tool path. Subdivide long moves,
      // retain short ones, and flush every endpoint, so corners and tails meet.
      const distance = Math.hypot(position.x - previous.x, position.z - previous.z)
      const segments = Math.ceil(distance / MAX_SEGMENT)
      for (let i = 0; i < segments; i++) {
        from.lerpVectors(previous, position, i / segments)
        to.lerpVectors(previous, position, (i + 1) / segments)
        stamp(from, to)
      }
    }
    wasActive = active
    // Track the parent mud's drying colour rather than leaving wet black scars.
    grooveMaterial.color.copy(mud.color).multiplyScalar(.74 + drying * .09)
    ridgeMaterial.color.copy(mud.color).multiplyScalar(1.055)
    group.visible = stampCount > 0
    commit()
  }
  function dispose() {
    scene.remove(group)
    grooveGeometry.dispose(); ridgeGeometry.dispose(); clodGeometry.dispose()
    grooveMaterial.dispose(); ridgeMaterial.dispose()
    grooves.dispose(); ridges.dispose(); clods.dispose()
  }
  return {position, update, queueStroke, endStroke, reset, dispose}
}
