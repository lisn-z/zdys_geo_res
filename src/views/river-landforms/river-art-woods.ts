import * as THREE from 'three'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { fade, noise } from './basin-relief'
import { EXTENT, type Basin } from './contract'

const { left, right, back, front } = EXTENT
const TAU = Math.PI * 2

/** Three overlapping, irregular whorls with drooping tips. */
function firGeometry() {
  const position: number[] = [], color: number[] = [], index: number[] = []
  for (let j = 0; j < 3; j++) {
    const start = position.length / 3, count = 10
    const radius = 1 - j * .235, y = .19 + .207 * j, light = .68 + .18 * j
    position.push(0, .67 + .165 * j, 0)
    color.push(1.45, 1.48, 1.12)
    for (let k = 0; k < count; k++) {
      const a = TAU * k / count + j * 1.53
      const reach = k % 2 === 0 ? 1.15 : .65
      const r = radius * (reach + .17 * Math.sin(3 * a))
      position.push(r * Math.cos(a), y + .048 * Math.cos(a * 4) + (1 - reach) * .143, r * Math.sin(a))
      color.push(light * .79 * reach, light * reach, light * 1.05)
      index.push(start, start + 1 + (k + 1) % count, start + k + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

function rushGeometry() {
  const points: number[] = [], colors: number[] = []
  for (let j = 0; j < 6; j++) {
    const a = j * 2.4, u = Math.cos(a), v = Math.sin(a)
    points.push(-.14 * v,-.12,.14 * u, .14 * v,-.12,-.14 * u, u * (.62 + j * .085),.94 - j * .077,v)
    colors.push(.41,.62,.63, .52,.68,.65, 1.65,1.5,1.23)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

type Plot = {
  x: number; z: number; u: number; v: number; k: number
  a: number; b: number; c: number; uWeight: number; vWeight: number
  height: number; cos: number; sin: number; tone: number; type: number
}

// Stable patches of mixed ages leave grassy clearings between larger stands.
// Sample the same sites throughout a seek, including any newly emerged bars.
function plots(basin: Basin) {
  let state = 782535
  const rand = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296)
  const sites: Plot[] = []
  for (let i = 0; i < 1370; i++) {
    const trees = i < 805, type = trees ? 0 : i < 1080 ? 1 : 2
    const x = (rand() - .5) * (trees ? 110 : 66)
    const z = -45 + 81 * rand()
    const density = noise(x * .12, z * .11)
    const hue = rand()
    const count = trees ? 12 + 11 * density : 9
    const a = rand() * Math.PI, c = Math.cos(a), s = Math.sin(a)
    const long = trees ? 1.65 + 4.31 * rand() : 1.24, short = long * (.31 + .45 * rand())
    for (let j = 0; j < count; j++) {
      const b = rand() * TAU, reach = Math.sqrt(rand())
      const l = long * reach * Math.cos(b), w = short * reach * Math.sin(b)
      const xx = x + l * c + w * s, zz = z - l * s + w * c
      if (xx < left + 1 || xx > right - 1 || zz < back + 1 || zz > front - 1) continue
      const u = (xx - left) * basin.nx / (right - left), v = (zz - back) * basin.nz / (front - back)
      const tx = u - Math.floor(u), tz = v - Math.floor(v)
      const stride = basin.nx + 1, origin = Math.floor(v) * stride + Math.floor(u)
      const first = tx + tz <= 1
      const spin = rand() * TAU
      // Leave open meadows where the low terraces and floodplain are studied.
      const meadow = fade(6.4,3.71,Math.abs(zz + .72)) * fade(13,7.95,Math.abs(xx + 3))
      const size = trees ? (.48 + rand() * .66) * (1 - .31 * reach) * (1 - .94 * meadow) : .055 + rand() ** 2 * .19
      const tone = .72 * hue + .28 * rand()
      if (trees && size < .12) continue
      sites.push({
        x: xx, z: zz, u, v, k: Math.round(u) + (basin.nx + 1) * Math.round(v),
        a: first ? origin : origin + stride + 1,
        b: first ? origin + 1 : origin + stride, c: first ? origin + stride : origin + 1,
        uWeight: first ? tx : 1 - tx, vWeight: first ? tz : 1 - tz,
        height: size, cos: Math.cos(spin), sin: Math.sin(spin),
        tone, type,
      })
    }
  }
  return sites
}

function sample(field: Float32Array, site: Plot) {
  const a = field[site.a]!
  return a + (field[site.b]! - a) * site.uWeight + (field[site.c]! - a) * site.vWeight
}

export function woodland(basin: Basin, slopes: Float32Array, cover: Float32Array) {
  const group = new THREE.Group(), sites = plots(basin)
  const { nx, nz } = basin, stride = nx + 1, resolution = nx / (right - left)
  const batches: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>[] = []
  const treeLimit = 6450
  function instances(label: string, g: THREE.BufferGeometry, m: THREE.Material, limit = treeLimit) {
    const mesh = new THREE.InstancedMesh(g, m, limit)
    mesh.name = label
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.count = 0
    group.add(mesh)
    batches.push(mesh)
    return mesh
  }
  const leaf = broadleafMaterial(undefined, '')
  // Soften the foliage cutout under MSAA while orbiting the valley.
  leaf.alphaToCoverage = true
  leaf.alphaTest = .36
  const crowns = instances('山麓阔叶林', branchGeometry(2), leaf)
  const firs = instances('山间针叶林', firGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
  const stemGeometry = new THREE.ConeGeometry(1, 1, 4, 1, true)
  stemGeometry.translate(0, .5, 0)
  const stems = instances('林木枝干', stemGeometry, new THREE.MeshLambertMaterial({ color: '#785039' }))
  const stones = instances('岸边砾石', new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial(), 2600)
  const rushes = instances('浅滩草丛', rushGeometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }), 2800)
  const matrix = new THREE.Matrix4(), tint = new THREE.Color()
  const broadShade = new THREE.Color('#447742'), broadSun = new THREE.Color('#bec751')
  const pineShade = new THREE.Color('#1b624d'), pineSun = new THREE.Color('#70a250')
  const pebble = new THREE.Color('#776956'), gravel = new THREE.Color('#d6b17d')
  const sedge = new THREE.Color('#6b9934'), reed = new THREE.Color('#d5c54f')

  // Paint a soft contact shadow directly on the changing terrain beneath
  // each tree, shifted away from the sun. No alpha-blended ground decals.
  function shadow(site: Plot, height: number, radius: number) {
    const u = site.u + height * resolution * .32, v = site.v - height * resolution * .21
    const r = radius * resolution + .79, r2 = r * r
    const strength = .98 * Math.min(1, radius * resolution)
    for (let j = Math.max(0, Math.ceil(v - r)); j <= Math.min(nz, v + r); j++) {
      for (let i = Math.max(0, Math.ceil(u - r)); i <= Math.min(nx, u + r); i++) {
        const s = strength * (1 - ((i - u) ** 2 + (j - v) ** 2) / r2)
        const k = (j * stride + i) * 4 + 3
        if (s > cover[k]!) cover[k] = s
      }
    }
  }

  function draw(batch: THREE.InstancedMesh, site: Plot, y: number, r: number, h: number, depth: number) {
    const { cos, sin, x, z, k } = site
    matrix.set(cos * r, 0, sin * depth, x, 0, h, 0, y, -sin * r, 0, cos * depth, z, 0, 0, 0, 1)
    tint.multiplyScalar(1 - .4 * cover[4 * k + 2]!)
    batch.setMatrixAt(batch.count, matrix)
    batch.setColorAt(batch.count++, tint)
  }

  function refresh(exclude?: (x: number, z: number) => boolean) {
    batches.forEach(mesh => mesh.count = 0)
    const { sand, shore, heights, gridLevel } = basin
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i]!
      const { x, z, k, tone, type } = site
      const bank = sample(shore, site), slope = slopes[k * 3 + 1]!
      if (bank < -.18 || slope < .5 || heights[k]! > 20 || exclude?.(x, z)) continue
      const y = sample(heights, site)
      if (type !== 1 && y <= sample(gridLevel, site)) continue
      if (type === 1) {
        if ((bank > 1.65 && slope > .86) || slope < .68 || y < -.12) continue
        const r = site.height * (1.13 - .66 * sand[k]!)
        tint.lerpColors(pebble, gravel, tone)
        draw(stones, site, y - .31 * r, r, r * .69, r * .79)
        shadow(site, r * .36, r * .84)
      } else if (type === 2) {
        if (bank < .22 || (bank > 4.8 && slope < .84) || y < .1 || y > 12 || sand[k]! > .67) continue
        tint.lerpColors(sedge, reed, tone)
        draw(rushes, site, y, site.height * .8, site.height, site.height * .8)
      } else {
        if (bank < .51 || y < .2 || stems.count >= treeLimit) continue
        const fir = y > 5 + 6.5 * tone
        const growth = fade(.48, 1.48, bank) * fade(.54,.79,slope) * fade(.66,.14,sand[k]!)
          * fade(18.4 + 2 * tone, 13.5 + tone, y) * fade(.15, .6, y)
        if (growth < .18) continue
        const h = site.height * growth * (fir ? 1.52 : 1)
        const r = Math.min(bank * .43, h * (fir ? .32 : .59))
        if (fir) tint.lerpColors(pineShade, pineSun, tone)
        else tint.lerpColors(broadShade, broadSun, tone)
        draw(fir ? firs : crowns, site, y + (fir ? .02 : .24) * h, r, h, r * .86)
        const width = h * .071
        matrix.makeScale(width, h * .79, width).setPosition(x, y - .12 * h, z)
        stems.setMatrixAt(stems.count++, matrix)
        shadow(site, h, r)
      }
    }
    for (const mesh of batches) {
      if (!mesh.count) continue
      for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
        if (!attribute) continue
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize)
        attribute.needsUpdate = true
      }
    }
  }

  function dispose() {
    for (const mesh of batches) {
      mesh.dispose()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    leaf.map?.dispose()
  }
  return { group, refresh, dispose }
}
