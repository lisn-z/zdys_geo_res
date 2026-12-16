import * as THREE from 'three'
import { hash } from '@/components/common/landform-lab/math'

/** Thin weathered shells: every rim remains embedded in the parent rock face. */
export function createAttachedFlakes(material: THREE.Material) {
  // Centres are already in local wall coordinates, so a single continuous
  // surface mapping applies to the whole rim of each flake.
  const scars = [[-41, .57], [-46, .73], [-33, .40], [-59, .32], [35, .32], [53, .48], [31, .75], [34, .82]] as const
  const geometry = new THREE.BufferGeometry(), sectors = 18, rings = 5, count = scars.length, positions = new Float32Array(count * (rings + 1) * sectors * 3), indices: number[] = []
  for (let n = 0; n < count; n++)for (let j = 0; j < rings; j++)for (let i = 0; i < sectors; i++) {
    const a = n * (rings + 1) * sectors + j * sectors + i, b = n * (rings + 1) * sectors + j * sectors + (i + 1) % sectors, c = a + sectors, d = b + sectors
    indices.push(a, c, b, b, c, d)
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geometry.setIndex(indices)
  const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false
  const point = new THREE.Vector3()
  function update(surface: (x: number, v: number, target: THREE.Vector3) => THREE.Vector3, weather: number) {
    const p = geometry.getAttribute('position')
    for (let n = 0; n < count; n++) {
      const [cx, cv] = scars[n]!, rx = 2 + hash(n + 11) * 2.5, ry = .038 + hash(n + 61) * .031, turn = hash(n + 19) * Math.PI
      for (let j = 0; j <= rings; j++)for (let i = 0; i < sectors; i++) {
        const r = j / rings, a = i / sectors * Math.PI * 2, edge = 1 + .13 * Math.sin(a * 3 + n) + .08 * Math.sin(a * 5 + n), u = Math.cos(a) * rx * r * edge, v = Math.sin(a) * ry * r * edge
        const x = cx + u * Math.cos(turn) - v * 53 * Math.sin(turn), y = cv + u / 53 * Math.sin(turn) + v * Math.cos(turn)
        surface(x, y, point)
        point.z += -.28 + Math.pow(1 - r * r, 1.5) * (.4 + 2.3 * weather) * (1 + .35 * r * Math.sin(a))
        p.setXYZ((n * (rings + 1) + j) * sectors + i, point.x, point.y, point.z)
      }
    }
    p.needsUpdate = true; geometry.computeVertexNormals(); geometry.computeBoundingSphere()
  }
  return { mesh, update, dispose() { geometry.dispose() } }
}
