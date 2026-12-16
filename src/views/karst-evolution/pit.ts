import * as THREE from 'three'
import { clamp, hash, smooth } from '@/components/common/landform-lab/math'
import { createPitBed } from './pit-bed'
import { PIT, pitRadius, caveFloor, field, fromField, pitCollapse, caveSize, caveBounds, caveRadius } from './model'
import type { State, Vec3 } from '@/components/common/landform-lab/types'
type XY = [number, number]
/** Adjacent irregular roof fragments fall from their original positions once. */
export function createPit(terrain: THREE.MeshStandardMaterial, stone: THREE.MeshStandardMaterial) {
  const roofMaterial = terrain.clone(); const collapseTint = { value: 0 }, roofCompile = terrain.userData.baseCompile || terrain.onBeforeCompile; roofMaterial.onBeforeCompile = (sh, r) => { roofCompile(sh, r); sh.uniforms.collapseTint = collapseTint; sh.fragmentShader = 'uniform float collapseTint;\n' + sh.fragmentShader.replace('diffuseColor.rgb=mix(diffuseColor.rgb,foliage,cover)', 'diffuseColor.rgb=mix(diffuseColor.rgb,foliage,cover*(1.-collapseTint))') }; roofMaterial.customProgramCacheKey = () => 'karst-pit-roof'
  const root = new THREE.Group(), wallG = new THREE.BufferGeometry(), vertices: number[] = [], ix: number[] = [], segments = 128, levels = 28
  // Vertical flutes follow joints. Offset shallow benches along bedding,
  // keeping the rim, bottom and exposed section edges on the original shell.
  for (let j = 0; j <= levels; j++)for (let i = 0; i <= segments; i++) {
    const a = i / segments * Math.PI * 2, t = j / levels
    const joint = 1 - smooth(.04, .32, Math.abs(Math.sin(a * 9 + .46 * Math.sin(a * 13))))
    const level = t + .009 * Math.sin(5 * a) + .014 * Math.cos(3 * a)
    const benches = 1.5 * smooth(.2, .26, level) - 2.4 * smooth(.32, .36, level) + 1.9 * smooth(.51, .61, level)
    const flutes = 1.55 * Math.sin(a * 13 + .36 * t) + .75 * Math.sin(a * 30 + t * 3) + 3.2 * joint
    const r = pitRadius(a) + (flutes + benches) * Math.sin(Math.PI * t) * smooth(.01, .38, Math.abs(Math.sin(a)))
    vertices.push(PIT.x + Math.cos(a) * r, 0, Math.sin(a) * r)
    if (j < levels && i < segments) { const k = j * (segments + 1) + i; ix.push(k, k + 1, k + segments + 1, k + 1, k + segments + 2, k + segments + 1) }
  }
  wallG.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); wallG.setIndex(ix)
  const wallMat = stone.clone(); wallMat.onBeforeCompile = (shader, renderer) => {
    stone.onBeforeCompile(shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
   float moisture=texture2D(labNoise,labWorld.xz*.00076+labWorld.y*.000023).r;
   float moss=smoothstep(.57,.87,moisture*.59+grain*.46+.18*staining+.14*norm.y);
   float surfaceLight=smoothstep(-51.,67.,labWorld.y);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.048,.135,.046),moss*(.17+.77*surfaceLight));
   diffuseColor.rgb*=.69+.26*surfaceLight;
   #include <alphamap_fragment>`)
  }; wallMat.customProgramCacheKey = () => 'karst-pit-wall'; wallMat.side = THREE.DoubleSide; wallMat.color.set('#8d9787'); wallMat.vertexColors = true; wallG.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: (segments + 1) * (levels + 1) }, (_, i) => { const t = Math.floor(i / (segments + 1)) / levels, v = 1 - .65 * t; return [v, v, v * .96] }).flat(), 3)); const wall = new THREE.Mesh(wallG, wallMat); root.add(wall)
  const bed = createPitBed(), floorG = bed.geometry, floorMat = stone.clone()
  floorMat.onBeforeCompile = stone.onBeforeCompile; floorMat.customProgramCacheKey = () => 'karst-pit-bed'
  const floor = new THREE.Mesh(floorG, floorMat); root.add(floor)
  const ring: XY[] = Array.from({ length: 128 }, (_, i) => { const a = i / 128 * Math.PI * 2, r = pitRadius(a); return [Math.cos(a) * r, Math.sin(a) * r] })
  const seeds: XY[] = Array.from({ length: 36 }, (_, i) => { const a = i * 2.39996, r = Math.sqrt((i + .5) / 36) * 51; return [Math.cos(a) * r, Math.sin(a) * r] })
  const chunkMaterial = stone.clone(); chunkMaterial.onBeforeCompile = stone.onBeforeCompile; chunkMaterial.customProgramCacheKey = () => 'karst-pit-block'; chunkMaterial.side = THREE.DoubleSide; const sectionClip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0); let clipped = false;
  const chunks = seeds.map((seed, index) => {
    let polygon = ring.slice(); seeds.forEach((other, k) => { if (k === index) return; const nx = other[0] - seed[0], nz = other[1] - seed[1], c = (other[0] ** 2 + other[1] ** 2 - seed[0] ** 2 - seed[1] ** 2) / 2, input = polygon; polygon = []; for (let i = 0; i < input.length; i++) { const a = input[i]!, b = input[(i + 1) % input.length]!, da = c - a[0] * nx - a[1] * nz, db = c - b[0] * nx - b[1] * nz; if (da >= 0) polygon.push(a); if ((da >= 0) !== (db >= 0)) { const q = da / (da - db); polygon.push([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]) } } })
    const cx = PIT.x + polygon.reduce((v, p) => v + p[0], 0) / polygon.length, cz = polygon.reduce((v, p) => v + p[1], 0) / polygon.length, points: XY[] = [[cx - PIT.x, cz], ...polygon], pos: number[] = [], data: { f: ReturnType<typeof field>; lower: boolean }[] = [], groups: { start: number; count: number; materialIndex: number }[] = []
    function vertex(k: number, lower: boolean) { const p = points[k]!; pos.push(PIT.x + p[0] - cx, 0, p[1] - cz); data.push({ f: field(PIT.x + p[0], p[1]), lower }) }
    for (const lower of [false, true]) { const start = pos.length / 3; for (let j = 1; j < points.length; j++) { const k = j === points.length - 1 ? 1 : j + 1; for (const n of lower ? [0, j, k] : [0, k, j]) vertex(n, lower) } groups.push({ start, count: pos.length / 3 - start, materialIndex: lower ? 1 : 0 }) }
    const start = pos.length / 3; for (let j = 1; j < points.length; j++) { const k = j === points.length - 1 ? 1 : j + 1; for (const [n, l] of [[j, false], [k, false], [j, true], [k, false], [k, true], [j, true]] as [number, boolean][]) vertex(n, l) } groups.push({ start, count: pos.length / 3 - start, materialIndex: 1 })
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); groups.forEach(g => geometry.addGroup(g.start, g.count, g.materialIndex)); const mesh = new THREE.Mesh(geometry, [roofMaterial, chunkMaterial]); mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); return { mesh, data, cx, cz, f: field(cx, cz) }
  })
  const wallFields = Array.from({ length: segments + 1 }, (_, i) => field(vertices[i * 3]!, vertices[i * 3 + 2]!)), temp = new THREE.Vector3(); let last = ''
  function update(s: State, ground?: (x: number, z: number) => number) {
    const c = pitCollapse(s.progress, s.conditions); collapseTint.value = c; root.visible = c > 0; if (!root.visible) return; const key = JSON.stringify([s.progress, s.conditions, s.section]); if (key === last) return; last = key; if (clipped !== s.section) { clipped = s.section; for (const mat of [wallMat, roofMaterial, floorMat, chunkMaterial]) { mat.clippingPlanes = clipped ? [sectionClip] : []; mat.needsUpdate = true } }
    const p = wallG.getAttribute('position'), size = caveSize(s.progress, s.conditions)
    for (let i = 0; i <= segments; i++) {
      const f = wallFields[i]!, x = f.x, z = f.z
      const top = (ground ? ground(x, z) : fromField(f, s.progress, s.conditions)) + .22
      const bottom = Math.abs(z) < caveRadius(x, size) ? caveBounds(x, -Math.abs(z), size).ceiling - .15 : bed.sample(x, z) - 1
      for (let j = 0; j <= levels; j++)p.setY(j * (segments + 1) + i, top + (bottom - top) * j / levels)
    }
    p.needsUpdate = true; wallG.computeVertexNormals(); wallG.computeBoundingSphere()
    chunks.forEach(({ mesh, data, cx, cz, f }, i) => {
      const p = mesh.geometry.getAttribute('position'), top = ground ? ground(f.x, f.z) : fromField(f, s.progress, s.conditions)
      const q = clamp((c - hash(i + 30) * .42) / .45)
      for (let k = 0; k < p.count; k++) {
        const v = data[k]!
        p.setY(k, (ground ? ground(v.f.x, v.f.z) : fromField(v.f, s.progress, s.conditions)) - top - (v.lower ? 2.5 + hash(i + 91) * 2.7 : 0))
      }
      p.needsUpdate = true; mesh.geometry.computeVertexNormals(); mesh.geometry.computeBoundingSphere()
      mesh.position.set(cx, top - (top - caveFloor(cx) + 45) * q * q, cz)
      mesh.rotation.set(q * (hash(i + 4) - .5) * 1.5, q * (hash(i + 61) - .5) * .3, q * (hash(i + 17) - .5) * 1.8)
      // Move fragments toward the two banks, keeping the watercourse open.
      // Keep every landing point inside the supported part of the pit floor.
      const sign = cz < 0 ? -1 : 1
      let near = Infinity
      for (let k = 0; k < p.count; k++) {
        temp.fromBufferAttribute(p, k).applyEuler(mesh.rotation)
        near = Math.min(near, sign * temp.z)
      }
      let bx = cx, bz = sign * Math.max(Math.abs(cz), 11 - near)
      for (let j = 0; j < 12; j++) {
        let excess = 0
        for (let k = 0; k < p.count; k++) {
          temp.fromBufferAttribute(p, k).applyEuler(mesh.rotation)
          const x = bx + temp.x - PIT.x, z = bz + temp.z
          excess = Math.max(excess, Math.hypot(x, z) - pitRadius(Math.atan2(z, x)) + 3)
        }
        if (!excess) break
        bx += (PIT.x - bx) * .15; bz = sign * Math.max(11 - near, Math.abs(bz) * .85 + 26 * .15)
      }
      const slide = smooth(.12, .78, q)
      mesh.position.x += (bx - cx) * slide; mesh.position.z += (bz - cz) * slide
      mesh.updateMatrix()
      let lift = 0
      for (let k = 0; k < p.count; k++) {
        temp.fromBufferAttribute(p, k).applyMatrix4(mesh.matrix)
        lift = Math.max(lift, bed.sample(temp.x, temp.z) - temp.y)
      }
      if (lift > 0) { mesh.position.y += lift; mesh.updateMatrix() }
    })
  }
  function anchor(id: string): Vec3 {
    const p = wallG.getAttribute('position')
    if (id === 'pit-rim' || id === 'pit-wall') {
      const k = id === 'pit-rim' ? 78 : Math.floor(levels * .52) * (segments + 1) + 96
      return [p.getX(k), p.getY(k), p.getZ(k)]
    }
    if (id === 'pit-floor') {
      // On the bank, not the water. Clip to the back half in the cutaway.
      const m = chunks[8]!.mesh
      let best = -Infinity, visible: Vec3 | undefined
      for (const { mesh } of chunks) {
        if (mesh.position.z > -16 || Math.abs(mesh.position.x - PIT.x - 15) > 20) continue
        const vertices = mesh.geometry.getAttribute('position')
        for (let j = 0; j < vertices.count; j++) {
          temp.fromBufferAttribute(vertices, j).applyMatrix4(mesh.matrix)
          if (temp.y > best && temp.z < -11) { best = temp.y; visible = [temp.x, temp.y, temp.z] }
        }
      }
      return visible ?? [m.position.x, m.position.y, m.position.z]
    }
    const x = PIT.x, z = 0
    return [x, caveFloor(x) + 1.1, z]
  }
  return { root, anchor, update, dispose() { wallG.dispose(); wallMat.dispose(); roofMaterial.dispose(); chunkMaterial.dispose(); floorG.dispose(); floorMat.dispose(); chunks.forEach(c => c.mesh.geometry.dispose()) } }
}
