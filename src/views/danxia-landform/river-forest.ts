import * as THREE from 'three'
import { fbm, hash, smooth } from '@/components/common/landform-lab/math'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { OUTCROP } from './model'

type WaterSection = { x: number; width: number; y: number }
type DryLand = (x: number, z: number, margin: number) => boolean
type Site = {
  x: number; z: number; bank: number; radius: number; height: number; cos: number; sin: number; depth: number
  start: number; full: number; variant: number; color: THREE.Color
}
const limit = 14000
const variants = 4

function uploadInstances(mesh: THREE.InstancedMesh, count: number) {
  mesh.count = count
  if (!count) return
  for (const buffer of [mesh.instanceMatrix, mesh.instanceColor]) {
    if (!buffer) continue
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(0, count * buffer.itemSize)
    buffer.needsUpdate = true
  }
}

// Woodlands break up into overlapping stands of different age, colour and
// density. Their outskirts taper into the ground texture in all directions.
function woodland() {
  const sites: Site[] = []
  const palette = ['#708935', '#627c37', '#809339', '#789449', '#83953e', '#94a44b'].map(v => new THREE.Color(v))
  let seed = 251
  const random = () => hash(++seed)
  for (let i = 0; i < 1170; i++) {
    const bank = i < 220 ? (random() < .5 ? -1 : 1) : 0
    const dir = random() * Math.PI * 2, reach = Math.pow(random(), .63)
    const x = bank ? bank * (43 + random() ** 1.65 * 244) : Math.cos(dir) * reach * 2830
    const z = -360 + (bank ? (random() + random() - 1) * 4200 : Math.sin(dir) * reach * 3320)
    const lush = fbm(x * .0021 + 4, z * .0026 + 13), sun = fbm(x * .0018 + 77, z * .0018 + 23)
    const angle = random() * Math.PI, cs = Math.cos(angle), sn = Math.sin(angle)
    const dx = 65 + random() * 140, dz = 54 + random() * 72
    const count = (bank ? 12 : 6) + Math.floor(25 * lush)
    const extent = (bank ? .78 : 1.1) * (.84 + random() * .36)
    const tint = palette[Math.floor(sun * palette.length)]!
    for (let j = 0; j < count; j++) {
      const a = random() * Math.PI * 2, r = Math.sqrt(random()), u = Math.cos(a) * r * dx, v = Math.sin(a) * r * dz
      const xx = x + u * cs - v * sn, zz = z + u * sn + v * cs
      // A mixture of shrubs, subcanopy and spreading dominant crowns.
      const size = extent * (random() < .24 ? .45 : .88 + random() * .45) * (1 - .26 * r)
      const radius = (19 + random() * 17) * size
      const height = (26 + random() * 20) * size, depth = .78 + random() * .22, angle = random() * Math.PI * 2
      sites.push({
        x: xx, z: zz, bank, radius, height, depth, cos: Math.cos(angle), sin: Math.sin(angle), variant: Math.floor(random() * variants),
        start: .39 + random() * .055, full: .56 + random() * .12,
        color: tint.clone().lerp(palette[Math.floor(random() * palette.length)]!, random() * .65).multiplyScalar(.81 + random() * .43)
      })
    }
  }
  // A stable shuffle keeps the rendering budget independent of map direction.
  for (let i = sites.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1)), a = sites[i]!
    sites[i] = sites[j]!; sites[j] = a
  }
  return sites
}

/** Sample the rendered triangles after each terrain update. */
export function createDanxiaForest() {
  const root = new THREE.Group(), cut = new THREE.Plane(new THREE.Vector3(0, 0, -1), 6200)
  root.name = 'Danxia mixed woodland'; root.visible = false
  const material = broadleafMaterial(cut), sites = woodland()
  const crowns = Array.from({ length: variants }, (_, i) => {
    const mesh = new THREE.InstancedMesh(branchGeometry(i), material, sites.filter(s => s.variant === i).length)
    mesh.name = 'Broadleaf canopy ' + i; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; root.add(mesh); return mesh
  })
  const bark = new THREE.MeshLambertMaterial({ color: '#67543d', clippingPlanes: [cut] })
  const trunkGeometry = new THREE.CylinderGeometry(0, 1.08, 1, 3, 1, true)
  trunkGeometry.translate(0, .5, 0)
  const trunks = new THREE.InstancedMesh(trunkGeometry, bark, limit)
  trunks.name = 'Rooted stems'; trunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  trunks.frustumCulled = false; trunks.count = 0; root.add(trunks)
  const matrix = new THREE.Matrix4(), counts = new Uint16Array(variants)

  // After emergence (p > .39) the river plan stays fixed. Check the mature
  // footprint once, so a young tree will not pop out of existence as it grows.
  // Only steepness, root height and the cut plane need reevaluating each step.
  const shoreFit = new Int8Array(sites.length), xAt = new Float64Array(sites.length)
  let previousLand: DryLand | undefined
  function fitShore(site: Site, x: number, bankDistance: number, water: (z: number) => WaterSection, dryLand?: DryLand) {
    const { cos, sin, z, radius, depth } = site, margin = radius * 1.55
    if (bankDistance < 7 || dryLand && !dryLand(x, z, 3)) return -1
    if (dryLand ? dryLand(x, z, margin * 2.5) : bankDistance > margin * 2.5 + 4) return 1
    const shrub = bankDistance < margin + 3 || dryLand && !dryLand(x, z, radius)
    const size = radius * (shrub ? .46 : 1)
    const points = crowns[site.variant]!.geometry.getAttribute('position')
    for (let j = 0; j < points.count; j++) {
      const dx = points.getX(j) * size, dz = points.getZ(j) * size * depth
      const xx = x + dx * cos + dz * sin, zz = z - dx * sin + dz * cos
      if (dryLand) {
        if (!dryLand(xx, zz, 0)) return -1
      } else {
        const section = water(zz)
        if (Math.abs(xx - section.x) < section.width + 1) return -1
      }
    }
    return shrub ? 2 : 1
  }

  function update(p: number, ground: (x: number, z: number) => number, water: (z: number) => WaterSection, cutZ: number, dryLand?: DryLand) {
    cut.constant = cutZ; root.visible = p > .39
    if (!root.visible) return
    if (!dryLand || dryLand !== previousLand) { shoreFit.fill(0); previousLand = dryLand }
    // The exposed main river has a straight longitudinal grade (riverHeight).
    // Only its elevation changes with erosion. Custom channels without a
    // fixed drainage plan still use the exact supplied section at each site.
    const datum = dryLand ? water(0).y : 0, grade = dryLand ? (water(4000).y - datum) / 4000 : 0
    counts.fill(0); let trunkCount = 0
    for (let i = 0; i < sites.length && trunkCount < limit; i++) {
      if (shoreFit[i] === -1) continue
      const site = sites[i]!
      const growth = smooth(site.start, site.full, p)
      if (growth < .025) continue
      const z = site.z, margin = site.radius * 1.55
      if (z + margin > cutZ) continue
      let waterY = datum + grade * z
      if (!shoreFit[i]) {
        const w = water(z), x = site.bank ? site.x + w.x + site.bank * w.width : site.x
        // Leave the actual cliff face, rockfall path and camera approach open.
        const dx = x - OUTCROP.x, dz = z - OUTCROP.z, localX = .866 * dx + .5 * dz, localZ = -.5 * dx + .866 * dz
        const inPath = Math.abs(localX) < 46 + margin && localZ > -22 - margin && localZ < 135 + margin
        shoreFit[i] = inPath ? -1 : fitShore(site, x, Math.abs(x - w.x) - w.width, water, dryLand)
        if (shoreFit[i] === -1) continue
        xAt[i] = x; waterY = w.y
      }
      const x = xAt[i]!, y = ground(x, z)
      if (!Number.isFinite(y) || y < waterY + .25) continue
      const shore = shoreFit[i] === 2
      const treeHeight = site.height * growth * (shore ? .72 : 1)
      const crownRadius = site.radius * growth * (shore ? .46 : 1)
      const crown = crowns[site.variant]!, points = crown.geometry.getAttribute('position')
      const { cos, sin } = site
      // Fit the canopy to the uphill side, rejecting exposed cliff margins.
      let lift = 0, blocked = false
      for (let j = 0; j < points.count; j++) {
        const dx = points.getX(j) * crownRadius, dz = points.getZ(j) * crownRadius * site.depth
        const xx = x + dx * cos + dz * sin, zz = z - dx * sin + dz * cos
        const h = ground(xx, zz)
        if (Math.abs(h - y) > treeHeight * .88) { blocked = true; break }
        lift = Math.max(lift, h - y - points.getY(j) * treeHeight)
      }
      if (blocked || lift > treeHeight * .72) continue
      const r = crownRadius, d = crownRadius * site.depth
      matrix.set(cos * r, 0, sin * d, x, 0, treeHeight, 0, y + .25 + lift, -sin * r, 0, cos * d, z, 0, 0, 0, 1)
      const index = counts[site.variant]!
      crown.setMatrixAt(index, matrix); crown.setColorAt(index, site.color); counts[site.variant] = index + 1
      matrix.makeScale(growth, treeHeight * .58 + lift + 1.2, growth).setPosition(x, y - .9, z)
      trunks.setMatrixAt(trunkCount++, matrix)
    }
    crowns.forEach((mesh, i) => uploadInstances(mesh, counts[i]!))
    uploadInstances(trunks, trunkCount)
  }
  function dispose() {
    crowns.forEach(mesh => { mesh.dispose(); mesh.geometry.dispose() })
    trunks.dispose(); trunkGeometry.dispose()
    material.map?.dispose(); material.dispose(); bark.dispose()
  }
  return { root, update, dispose }
}
