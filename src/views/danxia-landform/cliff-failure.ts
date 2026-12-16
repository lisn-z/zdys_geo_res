import * as THREE from 'three'
import { clamp, hash, smooth } from '@/components/common/landform-lab/math'
import type { Vec3, State, Shot } from '@/components/common/landform-lab/types'
import { OUTCROP } from './model'
import { createAttachedFlakes } from './attached-flakes'
import { createFallingRock, fitRockfall, makeCollapseBlockGeometry } from './falling-rock'
import { createCollapseDust } from './collapse-dust'
import { createRockFragments } from './rock-fragments'
import { createJointMap } from './joint-map'
import { attachCliffWeathering, makeSlabMaterial } from '@/components/common/landform-lab/danxia-surface'

type Ground = (x: number, z: number) => number
const cos = Math.sqrt(.75), sin = .5
// Local +z points down an existing southwest-facing scarp. There is no
// replacement wall. Both joints and the moving block use the terrain mesh.
export function createCliffFailure(stone: THREE.Material, ground: Ground, terrain: THREE.Material) {
  const root = new THREE.Group()
  root.name = '赤壁节理与崩积体'
  root.rotation.y = -Math.PI / 6
  root.position.set(OUTCROP.x, 0, OUTCROP.z)
  const world = (x: number, y: number, z: number): Vec3 => [OUTCROP.x + cos * x - sin * z, root.position.y + y, OUTCROP.z + sin * x + cos * z]
  const floor = (x: number, z: number) => ground(OUTCROP.x + cos * x - sin * z, OUTCROP.z + sin * x + cos * z) - root.position.y
  const joints = createJointMap()
  const slab = makeCollapseBlockGeometry(), material = makeSlabMaterial(stone, root.position)
  material.vertexColors = true
  const pieces = createRockFragments(slab).map((geometry, i) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = '节理岩块 ' + (i + 1)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    return { mesh, ...createFallingRock(mesh, floor) }
  })
  slab.dispose()
  const contacts = pieces.map(() => new THREE.Vector3())
  const fracture = attachCliffWeathering(terrain, root.position, joints, contacts)
  const core = pieces[4]!
  const dust = createCollapseDust(floor)
  const flakes = createAttachedFlakes(stone)
  const chipG = new THREE.IcosahedronGeometry(1, 0), chips = new THREE.InstancedMesh(chipG, stone, 76)
  chips.frustumCulled = false
  chips.castShadow = chips.receiveShadow = true
  const helper = new THREE.Object3D(), v = new THREE.Vector3(), chipP = chipG.getAttribute('position')
  root.add(chips, flakes.mesh, dust.root)
  function fitFace(weather: number) {
    fracture.strength.value = .14 + .86 * weather
    flakes.update((x, t, out) => {
      const z = (.5 - t) * 28
      return out.set(x, floor(x, z), z)
    }, weather)
  }
  function scatter() {
    // Each local strike feeds the talus. Stagger the ejection and let fines
    // travel farther than the heavy fragments, on the actual changing floor.
    let count = 0
    for (let i = 0; i < 76; i++) {
      const piece = pieces[i % pieces.length]!, impact = piece.impact
      const loose = i >= 10, h = hash(i + 24), a = hash(i + 52), b = hash(i + 73)
      const age = piece.sinceImpact() - .14 * h
      if (loose && age <= 0) continue
      const r = loose ? clamp(age / (.94 + .68 * h)) : 1, travel = 1 - (1 - r) ** 2
      const x = loose ? impact.x + (a - .5) * (95 - 19 * b) * travel : (a - .5) * 89
      const z = loose ? impact.z + (h * 36 - 7) * travel : 63 + h * 27
      const size = loose ? 1.1 + b * b * 5.3 : 1.5 + b * 3
      helper.scale.set(size, size * (.52 + h * .45), size * .84)
      helper.rotation.set(h + travel * 4, a * 6, b + travel * 3)
      helper.position.set(x, 0, z)
      helper.updateMatrix()
      let y = -Infinity
      for (let j = 0; j < chipP.count; j++) {
        v.fromBufferAttribute(chipP, j).applyMatrix4(helper.matrix)
        y = Math.max(y, floor(v.x, v.z) - v.y)
      }
      helper.position.y = y + (loose ? 4 * r * (1 - r) * (6 + 14 * a) : 0)
      helper.updateMatrix(); chips.setMatrixAt(count++, helper.matrix)
    }
    chips.count = count; chips.instanceMatrix.needsUpdate = true
  }
  let fitKey = '', previous = -1
  function update(s: State, key: string) {
    root.visible = s.progress >= .62
    if (!root.visible) { fracture.strength.value = fracture.opening.value = 0; fitKey = ''; return }
    const phase = s.eventProgress ?? clamp((s.progress - .83) / .1)
    if (key === fitKey && phase === previous) return
    if (key !== fitKey) {
      root.position.y = ground(OUTCROP.x, OUTCROP.z)
      fitFace(smooth(.62, .83, s.progress) * (s.conditions.retreat ? 1 : .62))
      fitRockfall(pieces)
      fitKey = key
    }
    fracture.opening.value = smooth(.085, .32, phase)
    pieces.forEach((piece, i) => {
      piece.update(phase)
      contacts[i]!.copy(piece.center).applyMatrix4(piece.mesh.matrix)
    })
    scatter()
    dust.update(phase, pieces)
    previous = phase
  }
  function shot(weathering: boolean): Shot {
    if (weathering) return { target: world(-7, -8, 6), position: world(-47, 15, 107) }
    // At a deeper scarp the falling block travels farther. Keep both its seat
    // and the talus above the timeline without pushing the rock behind the HUD.
    const deep = 1 - smooth(-147, -130, floor(0, 75))
    return { target: world(3, -81 - 11 * deep, 56), position: world(-249 - 17 * deep, 102 + 41 * deep, 235 - 5 * deep) }
  }
  return {
    root, blocks: pieces.map(piece => piece.mesh), update, shot,
    settled: () => pieces.every(piece => piece.settled()), impacted: () => pieces.some(piece => piece.sinceImpact() >= 0),
    source: () => world(21, 15, 2),
    anchor: () => {
      v.copy(core.center).applyMatrix4(core.mesh.matrix)
      return world(v.x, v.y + 10, v.z)
    },
    dispose() {
      for (const piece of pieces) piece.mesh.geometry.dispose()
      material.dispose(); chipG.dispose(); chips.dispose()
      joints.dispose(); dust.dispose(); flakes.dispose()
    }
  }
}
