import * as THREE from 'three'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { karstMist } from '@/components/common/landform-lab/painted-daylight'
import type { Vec3 } from '@/components/common/landform-lab/types'
import { hash, smooth } from '@/components/common/landform-lab/math'
import { KARREN, STONE_FOREST, PIT, pitRadius, DOLINE, SPRING_X, outletZ } from './model'
import { NATURAL_BRIDGE } from './natural-bridge-shape'

type Sample = (x: number, z: number) => number
type Tree = { x: number; z: number; cos: number; sin: number; size: number; ratio: number; start: number; tint: THREE.Color; roof?: number }

// Build stands once, not a grid or two straight belts of trees. Use the
// same land-use raster as the terrain to keep farmland and lanes clear.
function stands(crop: Sample) {
  const groups: Tree[][] = [[], [], []]
  const colors = ['#719440', '#48773d', '#92a94c', '#698e34', '#758932', '#597f36'].map(c => new THREE.Color(c))
  let n = 805
  const r = () => hash(n++)
  for (let stand = 0; stand < 505; stand++) {
    const near = stand < 315
    const cx = (r() - .47) * (near ? 1710 : 3450), cz = (r() - .51) * (near ? 1560 : 3110)
    const stretch = 24 + 48 * r(), tone = colors[Math.floor(r() * colors.length)]!
    const count = 12 + 20 * r(), h = 7 + 9 * r(), age = .31 + .32 * r()
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + r() * .45, dist = Math.sqrt(r()) * stretch
      const x = cx + Math.cos(a) * dist, z = cz + Math.sin(a) * dist * .79
      if (Math.hypot(x - KARREN.x, z - KARREN.z) < KARREN.radius + 10 ||
        Math.hypot(x - STONE_FOREST.x, z - STONE_FOREST.z) < STONE_FOREST.radius + 12 ||
        Math.hypot(x - PIT.x, z - PIT.z) < PIT.radius + 24 ||
        Math.hypot((x - DOLINE.x) * .89, z - DOLINE.z) < 107) continue
      if (x > SPRING_X - 42 && Math.abs(z - outletZ(x)) < (Math.abs(x - NATURAL_BRIDGE.x) < 160 ? 142 : 124)) continue
      if (crop(x, z) || crop(x - 6, z) || crop(x + 6, z) || crop(x, z - 6) || crop(x, z + 6)) continue
      const size = h * (.63 + r() * .64), angle = r() * 6.283
      const tint = tone.clone().lerp(colors[Math.floor(r() * colors.length)]!, r() * .58).multiplyScalar(.68 + r() * .68)
      groups[Math.floor(r() * groups.length)]!.push({
        x, z, size, ratio: .58 + r() * .38,
        cos: Math.cos(angle), sin: Math.sin(angle), start: age + .10 * r(), tint
      })
    }
  }
  // Low shrubs follow breaks in the limestone rim. Keep their full spread
  // outside the open shaft so the collapse and groundwater remain visible.
  for (let i = 0; i < 115; i++) {
    const a = i * 2.39996
    if (Math.sin(5 * a) + Math.sin(11 * a) * .4 < -.24) continue
    const distance = pitRadius(a) + 3.5 + r() * 9
    const x = PIT.x + Math.cos(a) * distance, z = PIT.z + Math.sin(a) * distance
    groups[i % 3]!.push({
      x, z, size: 1.8 + r() * 4, ratio: .92, start: .65 + r() * .1,
      cos: Math.cos(a), sin: Math.sin(a), tint: colors[i % colors.length]!
    })
  }
  return groups
}

export function hillsideForest(crop: Sample, finalGround: Sample, rim: Vec3[]) {
  const root = new THREE.Group(), material = broadleafMaterial(undefined, karstMist)
  // Reject cliffs once, including sites where only one side is steep. All
  // later placements use the current rendered triangles, never final heights.
  const groups = stands(crop).map(group => group.filter(({ x, z }) => {
    const h = finalGround(x, z)
    return Math.max(Math.abs(finalGround(x + 5, z) - h), Math.abs(finalGround(x - 5, z) - h),
      Math.abs(finalGround(x, z + 5) - h), Math.abs(finalGround(x, z - 5) - h)) < 7
  }))
  // Low thickets on the stable roof and shoulders. Delay until exposure.
  rim.forEach(([x, roof, z], i) => {
    if (hash(i + 804) < .27 || finalGround(x, z) > roof - 1) return
    const angle = i * 2.4
    groups[i % 3]!.push({
      x, z, roof, cos: Math.cos(angle), sin: Math.sin(angle),
      size: 3 + hash(i + 169) * 6, ratio: .87, start: .676 + hash(i + 110) * .03,
      tint: new THREE.Color(i % 3 === 0 ? '#5a853b' : '#749443')
    })
  })
  const mesh = groups.map((trees, i) => {
    const m = new THREE.InstancedMesh(branchGeometry(i), material, trees.length)
    m.frustumCulled = false; m.receiveShadow = true
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    trees.forEach((tree, index) => m.setColorAt(index, tree.tint))
    root.add(m)
    return m
  })
  const bark = new THREE.MeshLambertMaterial({ color: '#594933' })
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.16, .37, 1, 4, 1, true), bark, groups.reduce((n, g) => n + g.length, 0))
  trunks.frustumCulled = false; trunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(trunks)
  const matrix = new THREE.Matrix4()
  function refresh(dose: number, sample: Sample) {
    root.visible = dose > .31
    if (!root.visible) return
    let trunk = 0
    groups.forEach((trees, i) => {
      const crown = mesh[i]!
      for (let j = 0; j < trees.length; j++) {
        const { x, z, cos, sin, ratio, start, size, roof } = trees[j]!
        const growth = smooth(start, start + .22, dose), height = size * growth, radius = height * ratio
        const y = roof ?? sample(x, z)
        matrix.set(cos * radius, 0, sin * radius, x, 0, height, 0, y + .11 * height, -sin * radius, 0, cos * radius, z, 0, 0, 0, 1)
        crown.setMatrixAt(j, matrix)
        matrix.makeScale(growth, height * .73 + growth, growth).setPosition(x, y + height * .365 - .5, z)
        trunks.setMatrixAt(trunk++, matrix)
      }
      crown.instanceMatrix.needsUpdate = true
    })
    trunks.instanceMatrix.needsUpdate = true
  }
  function dispose() {
    for (const m of [...mesh, trunks]) { m.geometry.dispose(); m.dispose() }
    material.map?.dispose(); material.dispose(); bark.dispose()
  }
  return { root, refresh, dispose }
}
