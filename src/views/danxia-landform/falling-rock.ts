import * as THREE from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
import { clamp, smooth } from '@/components/common/landform-lab/math'

// The rear break line is also used to trace the joint in the parent rock.
export const breakLine = [[-26, -15], [-10, -28], [15, -23], [25, -8], [20, 22], [-8, 28], [-27, 9]] as const
export function makeCollapseBlockGeometry() {
  const faces = [
    [-22, -14, 8], [-9, -22, 14], [6, -19, 14], [19, -8, 8], [16, 16, 10], [-6, 23, 12], [-23, 6, 6],
    [-8, 4, 16], [11, 6, 14], [-18, 17, 8]
  ] as const
  const rim = breakLine.map(([x, y]) => new THREE.Vector3(x, y, -9 - y * .34))
  return new ConvexGeometry([...rim, ...faces.map(([x, y, z]) => new THREE.Vector3(x, y, z - y * .34))])
}

// Scrubbing and playback use the same time of flight. Re-solve first contact
// only when the surrounding terrain changes, including a change of rainfall.
export function createFallingRock(mesh: THREE.Mesh, ground: (x: number, z: number) => number) {
  const p = mesh.geometry.getAttribute('position'), v = new THREE.Vector3(), impact = new THREE.Vector3()
  const corners: THREE.Vector3[] = []
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    if (!corners.some(pt => pt.equals(v))) corners.push(v.clone())
  }
  // Keep material coordinates in the parent slab, but rotate each piece
  // about its own centre. The unsupported lower rim parts before the crest.
  const center = new THREE.Vector3()
  for (const pt of corners) center.add(pt)
  center.divideScalar(corners.length)
  const release = 2.32 + center.y * .036
  const tumble = .31 + .007 * center.x
  const lateral = center.x * .345
  const speed = 10.3 + .115 * center.y
  const rest = new THREE.Quaternion(), candidate = new THREE.Quaternion()
  const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)]
  let hit = 0, time = 0
  function place() {
    mesh.position.sub(v.copy(center).applyQuaternion(mesh.quaternion))
    mesh.updateMatrix()
  }
  function pose(t: number, opening = 1) {
    mesh.position.copy(center)
    mesh.position.x += lateral * t + center.x * .055 * opening
    mesh.position.y -= 4.9 * t * t
    mesh.position.z += 3 + opening * (11 + .13 * center.y) + speed * t
    mesh.rotation.set(.16 * opening + tumble * t, .011 * center.x * t, -.012 * center.x * t)
    place()
  }
  function support(record = false) {
    let lift = -Infinity
    for (const pt of corners) {
      v.copy(pt).applyMatrix4(mesh.matrix)
      const dy = ground(v.x, v.z) - v.y
      if (dy > lift) { lift = dy; if (record) impact.set(v.x, v.y + dy, v.z) }
    }
    return lift
  }
  // The first corner strike is not a stable resting pose. With the remaining
  // momentum the slab rolls forward, then tips toward lower potential energy.
  // Resolve the attitude from the same height field, independent of frame rate.
  const rollDistance = 14 + .15 * center.x + .13 * center.y
  const duration = 1.45 + .018 * center.x
  const contact = new THREE.Vector3(), landing = new THREE.Vector3()
  function rollTo(r: number) {
    mesh.position.lerpVectors(contact, landing, r)
    place()
  }
  function prepareLanding() {
    contact.copy(center).applyMatrix4(mesh.matrix)
    landing.copy(contact)
    landing.x += lateral * 1.85
    landing.z += rollDistance
  }
  function findRest() {
    rest.setFromAxisAngle(axes[0]!, rollDistance * .087).multiply(mesh.quaternion)
    mesh.quaternion.copy(rest); rollTo(1)
    let lowest = support()
    for (let step = .19; step > .001; step *= .5)for (const axis of axes) {
      for (const sign of [-1, 1]) {
        candidate.setFromAxisAngle(axis, step * sign).multiply(rest)
        mesh.quaternion.copy(candidate); rollTo(1)
        const lift = support()
        if (lift < lowest) { lowest = lift; rest.copy(candidate) }
      }
    }
  }
  function fit() {
    let lo = 0, hi = 7
    for (let i = 0; i < 15; i++) {
      const mid = (lo + hi) * .5
      pose(mid)
      if (support() >= 0) hi = mid
      else lo = mid
    }
    hit = hi
    pose(hit); support(true); prepareLanding()
  }
  function update(phase: number) {
    time = (phase * 10 - release) * 1.25
    pose(clamp(time, 0, hit), smooth(release - 1.55, release, phase * 10))
    if (time >= hit) {
      const age = clamp((time - hit) / duration)
      const roll = 1 - (1 - age) ** 2
      mesh.quaternion.slerp(rest, roll)
      rollTo(roll)
      // A short first bounce and a smaller one, then contact at the
      // lowest supported vertex, even when the timeline is scrubbed.
      const q = age < .66 ? age / .66 : (age - .66) / .34
      mesh.position.y += support() + 4 * q * (1 - q) * (age < .66 ? 2.4 : .46)
      mesh.updateMatrix()
    }
  }
  return { fit, update, impact, center, contact, landing, findRest, settled: () => time >= hit + duration, sinceImpact: () => (time - hit) / 1.25 }
}

// Spread the talus on the slope before solving the final rotations. Use
// the same small number of separation passes for replay and reverse seeks.
export function fitRockfall(pieces: ReturnType<typeof createFallingRock>[]) {
  for (const piece of pieces) piece.fit()
  for (let step = 0; step < 9; step++) {
    for (let i = 0; i < pieces.length; i++)for (let j = 0; j < i; j++) {
      const a = pieces[i]!.landing, b = pieces[j]!.landing
      const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz)
      if (d >= 24 || d < 1e-6) continue
      const f = .51 * (24 - d) / d
      a.x += dx * f; b.x -= dx * f
      a.z += dz * f; b.z -= dz * f
    }
    for (const { landing, contact } of pieces) landing.z = clamp(landing.z, contact.z + 2, contact.z + 27)
  }
  for (const piece of pieces) piece.findRest()
}
