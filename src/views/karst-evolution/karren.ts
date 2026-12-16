import * as THREE from 'three'
import { smooth, mix, hash } from '@/components/common/landform-lab/math'
import { field, surfaceAt, dissolution, KARREN } from './model'
import { heightMesh } from '@/components/common/landform-lab/materials'
import type { State } from '@/components/common/landform-lab/types'

/** Local refinement of the SAME rock surface, with a circular buried boundary. */
export function createKarren(material: THREE.MeshStandardMaterial, site: { x: number; z: number; radius: number } = KARREN) {
  // The regional terrain cuts out a circle. Bury the outer two units of
  // the fine grid in the surrounding rock so the two triangulations overlap.
  const extent = site.radius + 2
  const mat = material.clone(), compile = material.userData.baseCompile || material.onBeforeCompile
  mat.onBeforeCompile = (sh, r) => {
    compile(sh, r)
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif(length(labWorld.xz-vec2(${site.x}.,${site.z}.))>${extent}.)discard;`)
  }
  mat.customProgramCacheKey = () => 'karren-refined-surface-' + site.x
  const segments = site.radius > 50 ? 176 : 128, stride = segments + 1
  const surface = heightMesh(extent * 2, segments, mat), root = new THREE.Group(); surface.mesh.position.set(site.x, 0, site.z); root.add(surface.mesh)
  const pos = surface.mesh.geometry.getAttribute('position'), blend = new Float32Array(pos.count), rim = new Float32Array(pos.count)
  const fields = Array.from({ length: pos.count }, (_, i) => {
    const x = pos.getX(i), z = pos.getZ(i)
    const radius = Math.hypot(x, z)
    blend[i] = smooth(site.radius * .76, site.radius - 1.5, radius)
    rim[i] = .16 * smooth(site.radius - 2, site.radius, radius) - 1.7 * smooth(site.radius + .25, extent, radius)
    return field(x + site.x, z + site.z)
  })
  const p = new Float32Array(90 * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.PointsMaterial({ color: '#d0e2df', size: .4, transparent: true, opacity: .8, depthWrite: false }), water = new THREE.Points(g, m); root.add(water); water.frustumCulled = false
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat r=length(gl_PointCoord-.5);if(r>.5)discard;diffuseColor.a*=1.-smoothstep(.1,.5,r);') }
  // Start on different shoulders of the outcrop. Descending along real edges
  // keeps every interpolated particle on its triangle, even at the base of a fin.
  const sources = Array.from({ length: 36 }, (_, i) => {
    const a = i * 2.39996, r = (.08 + .25 * Math.sqrt(hash(127 + i))) * segments
    return Math.round(segments / 2 + Math.cos(a) * r) + stride * Math.round(segments / 2 + Math.sin(a) * r)
  })
  const edges = [-1, 1, -stride, stride, 1 - stride, stride - 1], routes: number[][] = []
  function refresh(s: State, ground?: (x: number, z: number) => number) {
    const dose = dissolution(s.progress, s.conditions)
    for (let i = 0; i < pos.count; i++) {
      const f = fields[i]!, h = surfaceAt(f, dose), weight = blend[i]!
      pos.setY(i, ground && weight > 0 ? mix(h, ground(f.x, f.z), weight) + rim[i]! : h)
    }
    pos.needsUpdate = true; surface.mesh.geometry.computeVertexNormals(); surface.mesh.geometry.computeBoundingSphere()
    routes.length = 0
    if (dose <= .02) return
    for (const source of sources) {
      const path = [source]
      let current = source
      for (let j = 0; j < 110; j++) {
        const h = pos.getY(current)
        let next = current, steepest = 0
        for (let k = 0; k < edges.length; k++) {
          const i = current + edges[k]!
          const grade = (h - pos.getY(i)) * (k < 4 ? 1 : Math.SQRT1_2)
          if (grade > steepest) { steepest = grade; next = i }
        }
        if (next === current || blend[next]! > .85) break
        current = next; path.push(current)
      }
      if (path.length > 4) routes.push(path)
    }
  }
  function update(s: State, t: number) {
    water.visible = s.rain && routes.length > 0 && dissolution(s.progress, s.conditions) > .02
    if (!water.visible) return
    for (let i = 0; i < 90; i++) {
      const path = routes[i % routes.length]!, q = (t * .24 + i * .137) % 1 * (path.length - 1)
      const j = Math.floor(q), a = path[j]!, b = path[Math.min(path.length - 1, j + 1)]!
      p[i * 3] = mix(fields[a]!.x, fields[b]!.x, q - j)
      p[i * 3 + 1] = mix(pos.getY(a), pos.getY(b), q - j) + .25
      p[i * 3 + 2] = mix(fields[a]!.z, fields[b]!.z, q - j)
    }
    g.getAttribute('position').needsUpdate = true
  }
  return { root, mesh: surface.mesh, refresh, update, sample: (x: number, z: number) => surface.sample(x - site.x, z - site.z), dispose() { surface.dispose(); mat.dispose(); g.dispose(); m.dispose() } }
}
