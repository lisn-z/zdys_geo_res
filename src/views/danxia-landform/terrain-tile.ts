import * as THREE from 'three'
import { clamp } from '@/components/common/landform-lab/math'

/** Closed terrain tile. The high-resolution surface and its boundary walls
 * share the same sampled edge heights at every erosion step. */
export function createTerrainTile(width: number, segments: number, material: THREE.Material, wallMaterial: THREE.Material, inner = 0) {
  const geometry = new THREE.PlaneGeometry(width, width, segments, segments); geometry.rotateX(-Math.PI / 2)
  const surfaceMaterial = inner ? material.clone() : material;
  if (inner) { surfaceMaterial.onBeforeCompile = (sh, r) => { material.onBeforeCompile(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(max(abs(labWorld.x),abs(labWorld.z))<' + inner.toFixed(1) + ')discard;') }; surfaceMaterial.customProgramCacheKey = () => material.customProgramCacheKey() + '-outer-' + inner }
  const mesh = new THREE.Mesh(geometry, surfaceMaterial), root = new THREE.Group(); root.add(mesh); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false
  const p = geometry.getAttribute('position'), n = segments + 1, edge: number[] = []
  for (let i = 0; i < segments; i++)edge.push(i)
  for (let j = 0; j < segments; j++)edge.push(j * n + segments)
  for (let i = segments; i > 0; i--)edge.push(segments * n + i)
  for (let j = segments; j > 0; j--)edge.push(j * n)
  const side = new THREE.BufferGeometry(), sp = new Float32Array(edge.length * 6), ix: number[] = []
  for (let i = 0; i < edge.length; i++) { const a = i * 2, b = ((i + 1) % edge.length) * 2; ix.push(a, b, a + 1, b, b + 1, a + 1) }
  side.setAttribute('position', new THREE.BufferAttribute(sp, 3)); side.setIndex(ix); const walls = new THREE.Mesh(side, wallMaterial); walls.castShadow = false; walls.receiveShadow = true; walls.frustumCulled = false; root.add(walls)
  const bottomG = new THREE.PlaneGeometry(width, width); bottomG.rotateX(Math.PI / 2); bottomG.translate(0, -1200, 0); const bottom = new THREE.Mesh(bottomG, wallMaterial); root.add(bottom)
  function finish() { p.needsUpdate = true; geometry.computeVertexNormals(); geometry.computeBoundingSphere(); const v = side.getAttribute('position'); edge.forEach((index, i) => { v.setXYZ(i * 2, p.getX(index), p.getY(index), p.getZ(index)); v.setXYZ(i * 2 + 1, p.getX(index), -1200, p.getZ(index)) }); v.needsUpdate = true; side.computeVertexNormals(); side.computeBoundingSphere() }
  function sample(x: number, z: number) { const gx = clamp((x / width + .5) * segments, 0, segments - .000001), gz = clamp((z / width + .5) * segments, 0, segments - .000001), i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, a = j * n + i, h00 = p.getY(a), h10 = p.getY(a + 1), h01 = p.getY(a + n), h11 = p.getY(a + n + 1); return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v) }
  return { root, mesh, walls, position: p, finish, sample, dispose() { geometry.dispose(); side.dispose(); bottomG.dispose(); if (inner) surfaceMaterial.dispose() } }
}
