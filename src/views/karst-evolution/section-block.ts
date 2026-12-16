import * as THREE from 'three'
import { field, surfaceAt, dissolution, pitCollapse, caveSize } from './model'
import { conduitPoint, SECTION_END } from './conduit'
import type { State } from '@/components/common/landform-lab/types'

/** Finite, closed teaching section. The cave module owns its perforated front face. */
export function createSectionBlock(terrain: THREE.MeshStandardMaterial, stone: THREE.MeshStandardMaterial) {
  const root = new THREE.Group(), topG = new THREE.PlaneGeometry(370, 90, 160, 32); topG.rotateX(-Math.PI / 2); topG.translate(0, 0, -45)
  const topM = terrain.clone(), sideM = stone.clone(); topM.onBeforeCompile = terrain.userData.baseCompile || terrain.onBeforeCompile; sideM.onBeforeCompile = stone.onBeforeCompile; topM.clippingPlanes = []; sideM.clippingPlanes = []; sideM.side = THREE.DoubleSide; const compile = topM.onBeforeCompile, pitOpen = { value: 0 }, shaftRadius = { value: 0 }; topM.onBeforeCompile = (sh, r) => { compile(sh, r); sh.uniforms.sectionPit = pitOpen; sh.uniforms.sectionShaft = shaftRadius; sh.fragmentShader = 'uniform float sectionPit;uniform float sectionShaft;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nvec2 v=labWorld.xz-vec2(80.,0.);float a=atan(v.y,v.x),r=58.*(1.+.10*sin(2.*a)+.035*sin(5.*a)+.02*sin(9.*a));if((sectionPit>.5&&length(v)<r)||length(labWorld.xz-vec2(-60.,0.))<sectionShaft)discard;') }; topM.customProgramCacheKey = () => 'karst-section-top-openings'; sideM.customProgramCacheKey = () => 'karst-section-sides'
  const top = new THREE.Mesh(topG, topM), sideG = new THREE.BufferGeometry(), side = new THREE.Mesh(sideG, sideM), bottomG = new THREE.PlaneGeometry(370, 90); bottomG.rotateX(Math.PI / 2); bottomG.translate(0, -100, -45); root.add(top, side, new THREE.Mesh(bottomG, sideM)); top.receiveShadow = true; side.receiveShadow = true
  const p = topG.getAttribute('position')
  const fields = Array.from({ length: p.count }, (_, i) => field(p.getX(i), p.getZ(i)))
  function update(s: State) {
    pitOpen.value = Number(pitCollapse(s.progress, s.conditions) > 0); shaftRadius.value = 2.6 * caveSize(s.progress, s.conditions)
    const dose = dissolution(s.progress, s.conditions)
    for (let i = 0; i < p.count; i++)p.setY(i, surfaceAt(fields[i]!, dose))
    p.needsUpdate = true; topG.computeVertexNormals(); topG.computeBoundingSphere()
    const points: number[] = []; function quad(a: number[], b: number[]) { points.push(...a, ...b, b[0]!, -100, b[2]!, ...a, b[0]!, -100, b[2]!, a[0]!, -100, a[2]!) }
    for (let i = 0; i < 160; i++)quad([p.getX(i), p.getY(i), -90], [p.getX(i + 1), p.getY(i + 1), -90])
    const size = caveSize(s.progress, s.conditions)
    for (const x of [-185, SECTION_END]) {
      const sideTop = (z: number) => {
        const u = (z + 90) * 32 / 90, i = Math.max(0, Math.min(31, Math.floor(u)))
        return p.getY(i * 161 + (x > 0 ? 160 : 0)) * (1 - u + i) + p.getY((i + 1) * 161 + (x > 0 ? 160 : 0)) * (u - i)
      }
      const lip = x > 0 && size > .001 ? conduitPoint(x, Math.PI / 2, size)[2] : 0
      for (let i = 0; i < 32; i++) {
        const z = -90 + i * 90 / 32, n = Math.min(lip, -90 + (i + 1) * 90 / 32)
        if (z < n) quad([x, sideTop(z), z], [x, sideTop(n), n])
      }
      if (lip < 0) for (let i = 0; i < 20; i++) {
        const a = i * Math.PI / 40, b = (i + 1) * Math.PI / 40
        const v = conduitPoint(x, a, size), w = conduitPoint(x, b, size)
        quad(conduitPoint(x, Math.PI - a, size), conduitPoint(x, Math.PI - b, size))
        points.push(...v, ...w, x, sideTop(w[2]), w[2], ...v, x, sideTop(w[2]), w[2], x, sideTop(v[2]), v[2])
      }
    }
    sideG.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); sideG.computeVertexNormals(); sideG.computeBoundingSphere()
  }
  return { root, update, dispose() { topG.dispose(); sideG.dispose(); bottomG.dispose(); topM.dispose(); sideM.dispose() } }
}
