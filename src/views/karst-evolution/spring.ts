import * as THREE from 'three'
import { mix, smooth } from '@/components/common/landform-lab/math'
import { SECTION_END, conduitPoint, springZ } from './conduit'
import { SPRING_X, waterLevel, outletZ } from './model'

// Match the terminal bed and arch in conduitPoint after the water table
// has fallen. Cut only where this tunnel intersects the rendered terrain.
export const springClip = `
 if(springOpen>.5 && labWorld.x>185. && labWorld.x<=225.){
  float sx=labWorld.x,sw=sx-140.;
  float sz=(38.*sin(sw*.0045)+14.*sin(sw*.009))*smoothstep(185.,205.,sx);
  vec2 q=vec2((labWorld.y+39.1+.04*sx)/5.,(labWorld.z-sz)/11.);
  if(dot(q,q)<1.)discard;
 }`

export function createSpring(stone: THREE.Material, water: THREE.Material) {
  const root = new THREE.Group(), shell = new THREE.BufferGeometry(), surface = new THREE.BufferGeometry()
  root.name = 'Spring outlet'; root.visible = false
  root.add(new THREE.Mesh(shell, stone), new THREE.Mesh(surface, water))
  const around = 80, rows = 24, points = new Float32Array((rows + 1) * (around + 1) * 3), indices: number[] = []
  const waterPoints: number[] = [], uv: number[] = [], waterIx: number[] = []
  const dz = outletZ(SPRING_X + .001) - outletZ(SPRING_X), slope = dz / .001
  const springWidth = 23 + 3 * Math.sin(SPRING_X * .009) + 1.5 * Math.sin(SPRING_X * .029)
  for (let i = 0; i <= rows; i++) {
    const t = i / rows
    if (i < rows) for (let j = 0; j < around; j++) {
      const k = i * (around + 1) + j
      indices.push(k, k + around + 1, k + 1, k + 1, k + around + 1, k + around + 2)
    }
    // Match the oblique first row of the river without a gap or overlapping
    // transparent surfaces. Only widen after the spring reaches open air.
    for (let j = 0; j <= 12; j++) {
      const u = j / 6 - 1, f = smooth(.9, 1, t), offset = u * springWidth / Math.hypot(1, slope)
      const x = mix(SECTION_END, SPRING_X, t) + f * offset * slope, y = waterLevel(mix(SECTION_END, SPRING_X, t)) + .35 * t
      const depth = y - (waterLevel(x) - 1.1), half = 11 * Math.sqrt(Math.max(0, 1 - (depth / 5 - 1) ** 2))
      waterPoints.push(x, y, mix(springZ(x) - u * half, outletZ(SPRING_X) - offset, f)); uv.push(j / 12, i / 10)
      if (i < rows && j < 12) { const k = i * 13 + j; waterIx.push(k, k + 13, k + 1, k + 1, k + 13, k + 14) }
    }
  }
  surface.setAttribute('position', new THREE.Float32BufferAttribute(waterPoints, 3))
  surface.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); surface.setIndex(waterIx); surface.computeVertexNormals()
  const p = new THREE.BufferAttribute(points, 3)
  shell.setAttribute('position', p); shell.setIndex(indices)
  function refresh(ground: (x: number, z: number) => number) {
    for (let j = 0; j <= around; j++) {
      const angle = j * Math.PI * 2 / around
      let lo = SECTION_END, hi = SPRING_X
      for (let n = 0; n < 13; n++) {
        const x = (lo + hi) * .5, [, y, z] = conduitPoint(x, angle, 1)
        if (ground(x, z) > y) lo = x
        else hi = x
      }
      for (let i = 0; i <= rows; i++) {
        const x = mix(SECTION_END, hi, i / rows)
        p.setXYZ(i * (around + 1) + j, ...conduitPoint(x, angle, 1))
      }
    }
    p.needsUpdate = true; shell.computeVertexNormals(); shell.computeBoundingSphere()
  }
  return { root, refresh, dispose() { shell.dispose(); surface.dispose() } }
}
