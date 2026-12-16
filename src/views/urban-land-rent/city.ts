import * as THREE from 'three'
import { curveBids, type CurveCityPlan } from './curves/model'
import { MAX_DISTANCE, type LandUse } from './model'
import { createFarmAppearance, FARM_PALETTE } from './farmAppearance'

/** One kilometre of the teaching model occupies 20 scene units. */
export const CITY_SCALE = 20
export const CITY_RADIUS = 200

type Use = LandUse | 'public'
type Shape = 'box' | 'cylinder' | 'trunk' | 'sphere' | 'roof'
type Surface = 'stone' | 'glass' | 'metal' | 'leaf' | 'asphalt' | 'paint' | 'roadpaint' | 'farmsoil'
type Instance = { matrix: THREE.Matrix4; color: THREE.Color }
type Batch = { shape: Shape; surface: Surface; use: Use; items: Instance[] }

export interface CityModel {
  root: THREE.Group
  pickables: THREE.Object3D[]
  dispose(): void
}

/** A closed gabled roof, not two intersecting single-sided planes. */
function roofGeometry() {
  const geometry = new THREE.BufferGeometry()
  const points = [
    [-.5, 0, -.5], [.5, 0, -.5], [0, 1, -.5],
    [-.5, 0, .5], [.5, 0, .5], [0, 1, .5],
  ]
  const indices = [0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4, 0, 1, 4, 0, 4, 3]
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3))
  geometry.setIndex(indices)
  const roof = geometry.toNonIndexed()
  roof.computeVertexNormals()
  geometry.dispose()
  return roof
}

/**
 * The city uses solid, shared geometry throughout. Windows, balconies, roof
 * equipment, street furniture and trees are instanced to keep draw calls low.
 * Its concentric functional districts are an idealised teaching arrangement.
 */
export function createCity(plan?: CurveCityPlan, onTextureReady: () => void = () => {}): CityModel {
  const root = new THREE.Group()
  root.name = 'Three-dimensional urban districts'
  const pickables: THREE.Object3D[] = []
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const farmVertices: number[] = [], farmColors: number[] = [], farmUvs: number[] = []
  const fieldBankInstances = new Set<Instance>()
  let disposed = false
  const farmAppearance = createFarmAppearance({ onTextureReady, loadTextures: !!plan?.zones.some(zone => zone.uses.includes('agricultural')) })
  const farmMaterial = farmAppearance.fieldMaterial
  const batches = new Map<string, Batch>()
  const unitGeometries: Record<Shape, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cylinder: new THREE.CylinderGeometry(.5, .5, 1, 16),
    trunk: new THREE.CylinderGeometry(.5, .5, 1, 7),
    sphere: new THREE.SphereGeometry(1, 8, 6),
    roof: roofGeometry(),
  }
  Object.values(unitGeometries).forEach(geometry => geometries.add(geometry))
  const palettes: Record<Surface, THREE.MeshStandardMaterial> = {
    stone: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .83 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .45, roughness: .24 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .35, roughness: .5 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 }),
    asphalt: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .96 }),
    paint: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8 }),
    roadpaint: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .94 }),
    farmsoil: farmAppearance.soilMaterial,
  }
  Object.values(palettes).forEach(material => { if (material !== farmAppearance.soilMaterial) materials.add(material) })
  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  let seed = 41273
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const choose = <T>(values: T[]) => values[Math.floor(random() * values.length)]!
  function item(shape: Shape, surface: Surface, use: Use, color: string | number,
    x: number, y: number, z: number, sx: number, sy: number, sz: number, angle = 0) {
    const key = `${shape}:${surface}:${use}`
    let batch = batches.get(key)
    if (!batch) { batch = { shape, surface, use, items: [] }; batches.set(key, batch) }
    position.set(x, y, z)
    quaternion.setFromAxisAngle(up, angle)
    scale.set(sx, sy, sz)
    matrix.compose(position, quaternion, scale)
    batch.items.push({ matrix: matrix.clone(), color: new THREE.Color(color) })
  }
  function box(surface: Surface, use: Use, color: string | number,
    x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) {
    item('box', surface, use, color, x, y, z, w, h, d, angle)
  }
  function cylinder(surface: Surface, use: Use, color: string | number,
    x: number, y: number, z: number, diameter: number, h: number) {
    item('cylinder', surface, use, color, x, y, z, diameter, h, diameter)
  }
  function mesh(geometry: THREE.BufferGeometry, color: number, y = 0) {
    const material = new THREE.MeshStandardMaterial({ color, roughness: .92 })
    const object = new THREE.Mesh(geometry, material)
    object.position.y = y
    object.receiveShadow = true
    object.userData.landUse = 'public'
    geometries.add(geometry)
    materials.add(material)
    root.add(object)
    return object
  }
  type Point = { x: number; z: number }
  const streetSegments = 192
  const angleStep = Math.PI * 2 / streetSegments
  const avenueHalfWidth = 3.6
  const studentAvenueStart = 20
  // Clip the ring triangles at the exact straight avenue edges. Adjacent road
  // surfaces meet along shared boundaries rather than covering one another.
  function clipPolygon(polygon: Point[], nx: number, nz: number, limit: number) {
    const result: Point[] = []
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!
      const da = a.x * nx + a.z * nz - limit, db = b.x * nx + b.z * nz - limit
      if (da >= -1e-9) result.push(a)
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db)
        result.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
      }
    }
    return result
  }
  function ringBand(r0: number, r1: number, color: number, y: number) {
    const vertices: number[] = []
    for (let k = 0; k < 12; k++) {
      const a0 = k * Math.PI / 6, a1 = (k + 1) * Math.PI / 6
      for (let j = 0; j < 16; j++) {
        const a = a0 + j * angleStep, b = a + angleStep
        let polygon: Point[] = [
          { x: r0 * Math.cos(a), z: r0 * Math.sin(a) },
          { x: r0 * Math.cos(b), z: r0 * Math.sin(b) },
          { x: r1 * Math.cos(b), z: r1 * Math.sin(b) },
          { x: r1 * Math.cos(a), z: r1 * Math.sin(a) },
        ]
        polygon = clipPolygon(polygon, -Math.sin(a0), Math.cos(a0), avenueHalfWidth)
        polygon = clipPolygon(polygon, Math.sin(a1), -Math.cos(a1), avenueHalfWidth)
        for (let i = 1; i + 1 < polygon.length; i++) {
          for (const p of [polygon[0]!, polygon[i]!, polygon[i + 1]!]) vertices.push(p.x, y, p.z)
        }
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.computeVertexNormals()
    return mesh(geometry, color)
  }
  // Intersection with the SAME inscribed 192-gon used by ringBand, not an
  // analytic circle approximation which would leave overlapping slivers.
  function ringBoundaryX(radius: number, z: number) {
    const theta = Math.asin(z / radius), segment = Math.floor(theta / angleStep)
    const a = segment * angleStep, b = a + angleStep
    const z0 = radius * Math.sin(a), z1 = radius * Math.sin(b)
    return radius * Math.cos(a) + (radius * Math.cos(b) - radius * Math.cos(a)) * (z - z0) / (z1 - z0)
  }
  function avenueCurbs(angle: number, start: number, end: number, crossRings: number[]) {
    const boundaries = [start, ...crossRings.flatMap(radius => [radius - (radius === 28 ? 3.25 : 4.5), radius + (radius === 28 ? 3.25 : 4.5)]), end]
    const vertices: number[] = []
    const c = Math.cos(angle), s = Math.sin(angle)
    for (let interval = 0; interval + 1 < boundaries.length; interval += 2) {
      const left = boundaries[interval]!, right = boundaries[interval + 1]!
      for (const side of [-1, 1]) {
        const cuts = [3.6, 4.5]
        for (const radius of [left, right]) {
          if (radius === start || radius === end) continue
          for (let j = 1; j < 9; j++) {
            const z = radius * Math.sin(j * angleStep)
            if (z > 3.6 && z < 4.5) cuts.push(z)
          }
        }
        cuts.sort((a, b) => a - b)
        for (let i = 0; i + 1 < cuts.length; i++) {
          const z0 = cuts[i]! * side, z1 = cuts[i + 1]! * side
          const x00 = left === start ? start : ringBoundaryX(left, z0)
          const x01 = left === start ? start : ringBoundaryX(left, z1)
          const x10 = right === end ? end : ringBoundaryX(right, z0)
          const x11 = right === end ? end : ringBoundaryX(right, z1)
          const quad = [{ x: x00, z: z0 }, { x: x01, z: z1 }, { x: x11, z: z1 }, { x: x10, z: z0 }]
          if (side < 0) quad.reverse()
          for (const n of [0, 1, 2, 0, 2, 3]) {
            const p = quad[n]!
            vertices.push(c * p.x - s * p.z, .4, s * p.x + c * p.z)
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.computeVertexNormals()
    return mesh(geometry, 0xb8b9af)
  }
  function sector(r0: number, r1: number, a0: number, a1: number, color: number) {
    const count = 18
    const vertices: number[] = []
    const indices: number[] = []
    for (let i = 0; i <= count; i++) {
      const a = a0 + (a1 - a0) * i / count
      vertices.push(Math.cos(a) * r0, .1, Math.sin(a) * r0,
        Math.cos(a) * r1, .1, Math.sin(a) * r1)
      if (i < count) {
        const n = i * 2
        indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    mesh(geometry, color)
  }

  // The teaching districts sit on continuous land, without a raised model disc.
  const cityRadius = plan ? MAX_DISTANCE * CITY_SCALE : CITY_RADIUS
  const landGeometry = new THREE.CircleGeometry(cityRadius, 192)
  landGeometry.rotateX(-Math.PI / 2)
  const base = mesh(landGeometry, 0xa6af9d, -.025)
  pickables.push(base)
  // Streets are infrastructure, independent of the winning bid. A narrow
  // district must not disappear entirely beneath a ring road.
  const rings = plan
    ? [28, 60, 100, 140, 190, 235, 275].flatMap(preferred => {
      // Move a road into nearby available land instead of deleting every ring
      // when narrow student districts happen to coincide with the old roads.
      const offsets = [0, ...Array.from({ length: 30 }, (_, i) => [i + 1, -i - 1]).flat()]
      const radius = offsets.map(offset => preferred + offset).find(candidate => candidate > 25 && candidate < cityRadius - 5
        && !plan.zones.some(zone => zone.uses.length > 0 && zone.from * CITY_SCALE >= candidate - 5.5
          && zone.to * CITY_SCALE <= candidate + 5.5))
      return radius === undefined ? [] : [radius]
    }).filter((radius, index, values) => index === 0 || radius - values[index - 1]! > 12)
    : [28, 60, 100, 140, 190]
  if (!plan) {
  for (let k = 0; k < 12; k++) {
    const a0 = k * Math.PI / 6
    const a1 = a0 + Math.PI / 6
    sector(66, 94, a0 + .055, a1 - .055, k % 3 === 1 ? 0x9aaa82 : 0xc2c2b2)
    sector(107, 133, a0 + .045, a1 - .045, k % 4 === 0 ? 0xa7af8b : 0xc9c5b6)
    sector(147, 183, a0 + .038, a1 - .038, k % 5 === 0 ? 0xa9b294 : 0xb8bcaf)
  }
  }
  for (const radius of rings) {
    const halfRoad = radius === 28 ? 2.65 : 3.75
    const halfStreet = radius === 28 ? 3.25 : 4.5
    ringBand(radius - halfStreet, radius - halfRoad, 0xb9baae, .4)
    ringBand(radius + halfRoad, radius + halfStreet, 0xb9baae, .4)
    if (radius === 28) ringBand(radius - halfRoad, radius + halfRoad, 0x4e595c, .31)
    else {
      ringBand(radius - halfRoad, radius - .275, 0x4e595c, .31)
      ringBand(radius + .275, radius + halfRoad, 0x4e595c, .31)
      ringBand(radius - .275, radius + .275, 0x7d8f6c, .4)
    }
    const n = Math.floor(Math.PI * radius / 2.8)
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n
      const nearestRadial = Math.abs(Math.sin(a * 6)) * radius / 6
      if (nearestRadial < 5.5) continue
      for (const offset of [-1.8, 1.8]) {
        box('roadpaint', 'public', 0xcacabc, Math.cos(a) * (radius + offset), .4,
          Math.sin(a) * (radius + offset), .24, .024, 1.5, -a)
      }
    }
  }
  // Twelve connected avenues. The eastward avenue is also the distance transect.
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6
    const x = Math.cos(a), z = Math.sin(a)
    const avenueStart = plan ? studentAvenueStart : 24
    const avenueEnd = plan ? cityRadius : 195
    avenueCurbs(a, avenueStart, avenueEnd, rings)
    box('asphalt', 'public', 0x505c60, x * (avenueStart + avenueEnd) / 2, .055,
      z * (avenueStart + avenueEnd) / 2, avenueEnd - avenueStart, .51, 7.2, -a)
    for (let r = plan ? 17 : 33; r < avenueEnd - 5; r += 5.2) {
      if (rings.some(radius => Math.abs(radius - r) < 6)) continue
      const touchesCrosswalk = rings.filter(radius => radius !== 28).some(radius =>
        [-1, 1].some(side => Math.abs(r - (radius + side * 6.7)) < 1.25 + .9 + .15))
      if (touchesCrosswalk) continue
      box('roadpaint', 'public', 0xc8bf9e, x * r, .4, z * r, 2.5, .024, .24, -a)
    }
    for (const radius of rings.filter(radius => radius !== 28)) {
      for (const side of [-1, 1]) {
        const r = radius + side * 6.7
        if (r > avenueEnd - 1) continue
        for (let stripe = -2; stripe <= 2; stripe++) {
          box('roadpaint', 'public', 0xd8d6c8, x * r - z * stripe, .4,
            z * r + x * stripe, 1.8, .024, .5, -a)
        }
      }
    }
  }
  if (!plan) {
    cylinder('stone', 'public', 0xe4dcca, 0, .35, 0, 17, .7)
    cylinder('stone', 'public', 0x7c9483, 0, .8, 0, 9, .6)
    cylinder('metal', 'public', 0x9caeaa, 0, 3, 0, 1.8, 4.5)
  }

  // Building-local coordinates let every block face its adjacent street.
  function buildingFrame(x: number, z: number, angle: number, use: Use) {
    const c = Math.cos(angle), s = Math.sin(angle)
    return {
      box(surface: Surface, color: string | number, u: number, y: number, v: number,
        w: number, h: number, d: number) {
        box(surface, use, color, x + c * u + s * v, y, z - s * u + c * v, w, h, d, angle)
      },
      cylinder(surface: Surface, color: string | number, u: number, y: number, v: number, diameter: number, h: number) {
        cylinder(surface, use, color, x + c * u + s * v, y, z - s * u + c * v, diameter, h)
      },
      roof(color: string | number, y: number, w: number, h: number, d: number) {
        item('roof', 'metal', use, color, x, y, z, w, h, d, angle)
      },
    }
  }
  type Footprint = { width: number; depth: number }
  const buildingPositions: { x: number; z: number; radius: number; width: number; depth: number; height: number; rotation: number; landUse: Use; zoneIndex?: number; uses?: LandUse[]; footprint?: Footprint }[] = []

  function tower(x: number, z: number, width: number, depth: number, height: number, a: number, variation: number) {
    const b = buildingFrame(x, z, a, 'commercial')
    const glass = choose([0x73949c, 0x547d8e, 0x839eaa, 0x547d83, 0x779ba5])
    const stone = choose([0xaab4b0, 0xc3c2b6, 0xaaa99f, 0xb6b6aa])
    b.box('stone', 0xbabbb0, 0, .24, 0, width + 1.6, .48, depth + 1.6)
    b.box('stone', stone, 0, 2.2, 0, width + 1.3, 4, depth + 1.3)
    b.box('glass', 0x425f68, 0, 1.85, depth / 2 + .67, width * .8, 2.6, .1)
    b.box('metal', 0x83918e, 0, 3.4, depth / 2 + 1.3, width + 1.7, .26, 1.6)
    const setback = variation % 3 === 0
    const lowerHeight = setback ? height * .7 : height - 4
    b.box('glass', glass, 0, 4 + lowerHeight / 2, 0, width, lowerHeight, depth)
    const upperHeight = height - lowerHeight - 4
    if (setback) {
      b.box('stone', stone, 0, lowerHeight + 4.2, 0, width + .35, .45, depth + .35)
      b.box('glass', glass, 0, lowerHeight + 4 + upperHeight / 2, 0, width * .76, upperHeight, depth * .78)
    }
    // Actual recessed glass panels separated by structural mullions and spandrels.
    for (let y = 5.5; y < height - .5; y += 2.4) {
      const w = setback && y > lowerHeight + 4 ? width * .76 : width
      const d = setback && y > lowerHeight + 4 ? depth * .78 : depth
      b.box('metal', 0x819a9e, 0, y, 0, w + .14, .13, d + .14)
    }
    for (const side of [-1, 1]) {
      for (let u = -width / 2; u <= width / 2 + .01; u += width / 5) {
        b.box('metal', stone, u, 4 + lowerHeight / 2, side * (depth / 2 + .035), .12, lowerHeight, .1)
      }
      for (let v = -depth / 2; v <= depth / 2 + .01; v += depth / 4) {
        b.box('metal', stone, side * (width / 2 + .035), 4 + lowerHeight / 2, v, .1, lowerHeight, .12)
      }
    }
    const rw = setback ? width * .76 : width
    const rd = setback ? depth * .78 : depth
    b.box('stone', stone, 0, height + .2, 0, rw + .3, .4, rd + .3)
    b.box('metal', 0x879391, -.9, height + .9, 0, rw * .45, 1.4, rd * .43)
    b.cylinder('metal', 0xc8d0c9, rw * .25, height + .75, -rd * .2, 1.25, 1)
    if (height > 64) b.cylinder('metal', 0xb7c4c1, 0, height + 3.15, 0, .2, 5.5)
    buildingPositions.push({ x, z, radius: Math.hypot(x, z), width, depth, height, rotation: a, landUse: 'commercial' })
  }

  function apartment(x: number, z: number, width: number, depth: number, height: number, angle: number, variant: number) {
    const b = buildingFrame(x, z, angle, 'residential')
    const facade = choose([0xa99a83, 0xbcab95, 0xcac2b1, 0xa1aaa5, 0xb6b0a4, 0x9e9c92])
    b.box('stone', 0xbcbcaf, 0, .23, 0, width + 1.3, .46, depth + 2.3)
    b.box('stone', facade, 0, .5 + height / 2, 0, width, height, depth)
    b.box('stone', 0x8b9289, 0, .72, 0, width + .16, .8, depth + .16)
    const floorCount = Math.floor(height / 2.6)
    const columns = Math.max(3, Math.floor(width / 2.2))
    for (let floor = 0; floor < floorCount; floor++) {
      const y = 2.1 + floor * 2.6
      for (let column = 0; column < columns; column++) {
        const u = (column - (columns - 1) / 2) * width / columns
        for (const side of [-1, 1]) {
          const color = (floor + column + variant) % 7 === 0 ? 0xb5c4ba : 0x4c6f79
          b.box('glass', color, u, y, side * (depth / 2 + .035), width / columns * .58, 1.3, .08)
          if (floor > 0 && column % 2 === 0) {
            b.box('stone', 0xb8b6a7, u, y - .71, side * (depth / 2 + .42), width / columns * .86, .17, .84)
            b.box('metal', 0x8c9b98, u, y - .25, side * (depth / 2 + .82), width / columns * .83, .64, .065)
          }
        }
      }
      for (const side of [-1, 1]) {
        for (const v of [-depth * .24, depth * .24])
          b.box('glass', 0x67818a, side * (width / 2 + .045), y, v, .08, 1.3, 1.1)
      }
    }
    b.box('glass', 0x344c52, 0, 1.4, depth / 2 + .06, 1.35, 2.15, .12)
    b.box('metal', 0xa6aaa0, 0, 2.7, depth / 2 + .7, 2.7, .15, 1.5)
    const flat = variant % 4 === 0
    if (flat) {
      b.box('stone', 0xc5c4b6, 0, height + .65, 0, width + .4, .45, depth + .4)
      b.box('metal', 0x8d9c98, width * .2, height + 1.2, 0, 2.5, .9, 2)
    } else {
      b.roof(choose([0x8c6a52, 0x7b6f60, 0xaa7658, 0x738183]), height + .45, width + .7, 1.7, depth + .7)
      b.cylinder('stone', 0xb6b4a6, width * .24, height + 2.1, 0, .6, 1.8)
    }
    buildingPositions.push({ x, z, radius: Math.hypot(x, z), width, depth, height, rotation: angle, landUse: 'residential' })
  }

  function factory(x: number, z: number, width: number, depth: number, angle: number, variant: number) {
    const b = buildingFrame(x, z, angle, 'industrial')
    const height = 6.3 + random() * 2
    b.box('stone', 0xc6c4b7, 0, .22, 0, width + 3.2, .44, depth + 4)
    b.box('stone', choose([0xb5b5a8, 0x9ea69e, 0xb7ac97, 0xa4a49a]), 0, .4 + height / 2, 0, width, height, depth)
    b.roof(choose([0x738e99, 0x858f8e, 0x637f89]), height + .4, width + .7, 1.8, depth + .7)
    for (let u = -width / 2 + 1; u < width / 2; u += 3) {
      b.box('stone', 0xb8beb1, u, height * .5, depth / 2 + .07, .27, height, .17)
      b.box('glass', 0x6c8c96, u + .8, height - 1.3, depth / 2 + .08, 1.25, 1.1, .12)
    }
    for (let v = -depth / 2 + 2; v < depth / 2; v += 4) {
      b.box('metal', 0x6f7773, width / 2 + .065, 2.2, v, .15, 3.3, 2.6)
      b.box('stone', 0xdcdacd, width / 2 + .6, .45, v, 1.2, .45, 3.2)
    }
    b.box('metal', 0xc5d0cd, 0, height + 2.35, 0, 1.7, .8, depth * .7)
    if (variant % 3 === 0) {
      // Service equipment is on the roof and always supported by the shed.
      b.box('metal', 0x9ba8a1, -width * .28, height + 1.05, depth * .24, 3.1, 1.5, 3.1)
      b.cylinder('metal', 0xcdd2c7, -width * .28, height + 3.2, depth * .24, 2.7, 2.8)
      b.cylinder('metal', 0x9ca9a4, -width * .28, height + 4.65, depth * .24, 2.8, .18)
    }
    buildingPositions.push({ x, z, radius: Math.hypot(x, z), width, depth, height, rotation: angle, landUse: 'industrial' })
  }

  type Parcel = {
    zoneIndex: number; from: number; to: number; uses: LandUse[]; landUse: LandUse
    kind: 'building' | 'field' | 'farm' | 'garden' | 'surface'; x: number; z: number; rotation: number
    radialFrom: number; radialTo: number; sectorIndex: number; footprint?: Footprint
    focus: { x: number; y: number; z: number }
  }
  const parcels: Parcel[] = []
  let farmCount = 0
  let fieldCount = 0
  const curveZones = plan?.zones.map((zone, zoneIndex) => ({
    zoneIndex, from: zone.from, to: zone.to, uses: [...zone.uses],
    focus: { x: Math.cos(Math.PI / 12) * (zone.from + zone.to) * CITY_SCALE / 2,
      y: 1, z: Math.sin(Math.PI / 12) * (zone.from + zone.to) * CITY_SCALE / 2 },
    buildingCount: 0, parcelCount: 0,
  })) ?? []

  if (!plan) {
  // Small inner blocks and larger outer blocks retain real street clearances.
  for (let k = 0; k < 12; k++) {
    const a = (k + .5) * Math.PI / 6
    const radius = 18.3
    tower(Math.cos(a) * radius, Math.sin(a) * radius, 5.6, 6.4, 49 + random() * 27, Math.PI / 2 - a, k)
    const radius2 = 43.3
    tower(Math.cos(a) * radius2, Math.sin(a) * radius2, 8, 13,
      30 + random() * 25, Math.PI / 2 - a, k + 4)
  }
  let apartmentIndex = 0
  for (let sectorIndex = 0; sectorIndex < 12; sectorIndex++) {
    for (const band of [{ radius: 80, count: 2, w: 10.4, d: 15 }, { radius: 120, count: 3, w: 10.8, d: 17 }]) {
      for (let j = 0; j < band.count; j++) {
        const a = sectorIndex * Math.PI / 6 + (j + 1) * (Math.PI / 6) / (band.count + 1)
          + (random() - .5) * .002
        const blockRadius = band.radius + (random() - .5) * .8
        // Leave selected courtyards open, rather than filling every parcel.
        if (sectorIndex === 2 && band.radius === 80 && j === 1) continue
        apartment(Math.cos(a) * blockRadius, Math.sin(a) * blockRadius, band.w,
          band.d, 11 + Math.floor(random() * 4) * 2.6, Math.PI / 2 - a, apartmentIndex++)
      }
    }
    for (let j = 0; j < 3; j++) {
      const a = sectorIndex * Math.PI / 6 + (j + 1) * Math.PI / 24
      const radius = 166
      factory(Math.cos(a) * radius, Math.sin(a) * radius, 15.5, 25, Math.PI / 2 - a, sectorIndex * 3 + j)
    }
  }

  } else {
    const groundColors: Record<LandUse, number> = {
      commercial: 0xbfb5a5, residential: 0xb2baa2, industrial: 0xb5b6a9, agricultural: 0x88935c,
    }
    // Heights are illustrative, not a calibrated rent-to-floor-area model.
    // Sample the student's actual winning portions, including their vertices;
    // no assumed central peak or default model bid enters the arrangement.
    const commercialRents: number[] = []
    if (plan.document) {
      for (const zone of plan.zones) {
        if (!zone.uses.includes('commercial')) continue
        const distances = [zone.from, zone.to, ...plan.document.curves.commercial
          .filter(point => point.distance > zone.from && point.distance < zone.to)
          .map(point => point.distance)]
        for (const distance of distances) commercialRents.push(curveBids(plan.document, distance).commercial)
      }
    }
    const minimumCommercialRent = commercialRents.length ? Math.min(...commercialRents) : 0
    const maximumCommercialRent = commercialRents.length ? Math.max(...commercialRents) : 0
    const commercialRentRange = maximumCommercialRent - minimumCommercialRent
    // Reserve the complete street, including kerbs. These intervals, rather
    // than the nominal former CBD/suburb radii, constrain every new parcel.
    function clearIntervals(from: number, to: number) {
      let intervals = [{ from, to }]
      for (const radius of rings) {
        const half = (radius === 28 ? 3.25 : 4.5) + .6
        const next: typeof intervals = []
        for (const interval of intervals) {
          if (interval.to <= radius - half || interval.from >= radius + half) next.push(interval)
          else {
            if (interval.from < radius - half) next.push({ from: interval.from, to: radius - half })
            if (interval.to > radius + half) next.push({ from: radius + half, to: interval.to })
          }
        }
        intervals = next
      }
      return intervals.filter(interval => interval.to > interval.from)
    }
    // Curved ground strips survive even when a district is too narrow for a
    // house. The inner edge is circumscribed, so triangles never cut into the
    // neighbouring use. Road edges and tied-use sector edges are clipped.
    function parcelSurface(from: number, to: number, a0: number, a1: number, color: number, roadside: boolean, y = .11, farmland = false, banks = false,
      field?: { sectorStart: number; sectorEnd: number; rowAngle: number; phase: number }) {
      const gap = Math.min(.025, (to - from) * .04)
      const inner = from + (from > 0 ? gap : 0), outer = to - gap
      if (outer <= inner) return false
      const step = Math.min(.018, Math.sqrt(Math.max(1e-12, 2 * (outer - inner) * .2 / Math.max(1, inner))))
      const count = Math.min(4096, Math.max(2, Math.ceil((a1 - a0) / step)))
      const da = (a1 - a0) / count
      const safeInner = inner / Math.cos(da / 2)
      if (safeInner >= outer) return false
      const vertices: number[] = []
      // Both edges bend together inside the reserved margin. The winning
      // radial interval never moves, including very thin agricultural bands.
      const margin = Math.min(.6, (outer - safeInner) * .035)
      const boundary = (angle: number, edge: 'inner' | 'outer'): Point => {
        const wander = field ? margin * .6 * Math.sin(angle * 13 + field.phase)
          + margin * .3 * Math.sin(angle * 29 + field.phase * .7) : 0
        const radius = edge === 'inner' ? safeInner + (field ? margin : 0) + wander
          : outer - (field ? margin : 0) + wander * .65
        return { x: radius * Math.cos(angle), z: radius * Math.sin(angle) }
      }
      const clipStart = field?.sectorStart ?? a0, clipEnd = field?.sectorEnd ?? a1
      for (let segment = 0; segment < count; segment++) {
        const a = a0 + segment * da, b = a + da
        let polygon: Point[] = [
          boundary(a, 'inner'), boundary(b, 'inner'), boundary(b, 'outer'), boundary(a, 'outer'),
        ]
        if (roadside) {
          polygon = clipPolygon(polygon, -Math.sin(clipStart), Math.cos(clipStart), banks ? 5 : 4.65)
          polygon = clipPolygon(polygon, Math.sin(clipEnd), -Math.cos(clipEnd), banks ? 5 : 4.65)
        } else if (banks) {
          polygon = clipPolygon(polygon, -Math.sin(clipStart), Math.cos(clipStart), .24)
          polygon = clipPolygon(polygon, Math.sin(clipEnd), -Math.cos(clipEnd), .24)
        }
        for (let i = 1; i + 1 < polygon.length; i++) {
          for (const point of [polygon[0]!, polygon[i]!, polygon[i + 1]!])
            vertices.push(point.x, y, point.z)
        }
      }
      if (vertices.length === 0) return false
      if (farmland) {
        fieldCount++
        const tint = new THREE.Color(color), angle = field?.rowAngle ?? (a0 + a1) / 2 + .18
        const c = Math.cos(angle), s = Math.sin(angle)
        const edges = new Map<string, { a: Point; b: Point; count: number }>()
        for (let i = 0; i < vertices.length; i += 3) {
          const x = vertices[i]!, z = vertices[i + 2]!
          farmVertices.push(x, vertices[i + 1]!, z)
          farmColors.push(tint.r, tint.g, tint.b)
          farmUvs.push(x * c + z * s, -x * s + z * c)
        }
        if (banks) for (let i = 0; i < vertices.length; i += 9) {
          for (const [first, second] of [[0, 3], [3, 6], [6, 0]]) {
            const a = { x: vertices[i + first!]!, z: vertices[i + first! + 2]! }
            const b = { x: vertices[i + second!]!, z: vertices[i + second! + 2]! }
            const keys = [a, b].map(p => `${p.x.toFixed(5)},${p.z.toFixed(5)}`).sort()
            const key = keys.join(':')
            const edge = edges.get(key)
            if (edge) edge.count++
            else edges.set(key, { a, b, count: 1 })
          }
        }
        for (const { a, b, count } of edges.values()) {
          const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz)
          if (count !== 1 || length < .2) continue
          box('farmsoil', 'agricultural', 0x8b8866, (a.x + b.x) / 2, y - .051, (a.z + b.z) / 2,
            length, .22, .42, -Math.atan2(dz, dx))
          const items = batches.get('box:farmsoil:agricultural')!.items
          fieldBankInstances.add(items[items.length - 1]!)
        }
        return true
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
      geometry.computeVertexNormals()
      mesh(geometry, color)
      return true
    }
    function agriculturalSurface(inner: number, outer: number, a0: number, a1: number, roadside: boolean) {
      const span = outer - inner
      if (span < 1.4) return parcelSurface(inner, outer, a0, a1, FARM_PALETTE[2]!, roadside, .11, true)
      const rows = Math.max(1, Math.ceil(span / 24))
      // Independent deterministic variation leaves building choices unchanged.
      const fieldNoise = (row: number, column: number, phase: number) => {
        const n = Math.sin(inner * .17 + outer * .31 + a0 * 29 + row * 11.7 + column * 23.9 + phase * 41.3) * 43758.5453
        return n - Math.floor(n)
      }
      let visible = false
      for (let row = 0; row < rows; row++) {
        const from = inner + span * row / rows + .32, to = inner + span * (row + 1) / rows - .32
        const columns = Math.max(1, Math.round((a1 - a0) * (from + to) / 2 / 34))
        const weights = Array.from({ length: columns }, (_, column) => .7 + fieldNoise(row, column, 0) * .6)
        const total = weights.reduce((sum, weight) => sum + weight, 0)
        let start = a0
        for (let column = 0; column < columns; column++) {
        const end = column === columns - 1 ? a1 : start + (a1 - a0) * weights[column]! / total
        const angularGap = Math.min(.008, .35 / Math.max(1, from))
        visible = parcelSurface(from, to, start + angularGap, end - angularGap,
          FARM_PALETTE[Math.floor(fieldNoise(row, column, 1) * FARM_PALETTE.length)]!, roadside, .11, true, true,
          { sectorStart: a0, sectorEnd: a1,
            rowAngle: (start + end) / 2 + (fieldNoise(row, column, 2) > .6 ? Math.PI / 2 : .18),
            phase: fieldNoise(row, column, 3) * Math.PI * 2 }) || visible
        start = end
        }
      }
      return visible
    }
    function fits(radius: number, angle: number, width: number, depth: number,
      inner: number, outer: number, a0: number, a1: number) {
      // Minimum radius is attained at the middle of the inward-facing edge;
      // maximum radius and signed avenue distances are attained at corners.
      if (radius - depth / 2 < inner + .2 || Math.hypot(radius + depth / 2, width / 2) > outer - .2) return false
      const c = Math.cos(angle), s = Math.sin(angle)
      for (const u of [-width / 2, width / 2]) for (const v of [-depth / 2, depth / 2]) {
        const x = c * (radius + v) + s * u, z = s * (radius + v) - c * u
        if (-Math.sin(a0) * x + Math.cos(a0) * z < 4.85
          || Math.sin(a1) * x - Math.cos(a1) * z < 4.85) return false
      }
      return true
    }
    let variant = 0
    for (let zoneIndex = 0; zoneIndex < plan.zones.length; zoneIndex++) {
      const zone = plan.zones[zoneIndex]!
      if (zone.uses.length === 0) continue
      const from = Math.max(0, zone.from * CITY_SCALE)
      const to = Math.min(cityRadius, zone.to * CITY_SCALE)
      if (to <= from) continue
      const intervals = clearIntervals(Math.max(studentAvenueStart, from), to)
      for (let sectorIndex = 0; sectorIndex < 12; sectorIndex++) {
        // 12 sectors divide evenly among two, three or four simultaneous
        // leaders. Keep the complete tie in metadata instead of breaking it.
        const use = zone.uses[sectorIndex % zone.uses.length]!
        const a0 = sectorIndex * Math.PI / 6, a1 = (sectorIndex + 1) * Math.PI / 6
        if (from < studentAvenueStart) {
          const centralTo = Math.min(to, studentAvenueStart), angle = (a0 + a1) / 2, mid = (from + centralTo) / 2
          const visible = use === 'agricultural' ? agriculturalSurface(from, centralTo, a0, a1, false)
            : parcelSurface(from, centralTo, a0, a1, groundColors[use], false)
          if (visible) {
          parcels.push({ zoneIndex, from: zone.from, to: zone.to, uses: [...zone.uses], landUse: use,
            kind: 'surface', x: Math.cos(angle) * mid, z: Math.sin(angle) * mid,
            rotation: Math.PI / 2 - angle, radialFrom: from, radialTo: centralTo, sectorIndex,
            focus: { x: Math.cos(angle) * mid, y: .4, z: Math.sin(angle) * mid } })
          }
        }
        for (const interval of intervals) {
          const inner = interval.from, outer = interval.to, span = outer - inner
          const visible = use === 'agricultural' ? agriculturalSurface(inner, outer, a0, a1, true)
            : parcelSurface(inner, outer, a0, a1, groundColors[use], true)
          if (!visible) continue
          const mid = (inner + outer) / 2, angle = (a0 + a1) / 2
          parcels.push({ zoneIndex, from: zone.from, to: zone.to, uses: [...zone.uses], landUse: use,
            kind: 'surface', x: Math.cos(angle) * mid, z: Math.sin(angle) * mid,
            rotation: Math.PI / 2 - angle, radialFrom: inner, radialTo: outer, sectorIndex,
            focus: { x: Math.cos(angle) * mid, y: .4, z: Math.sin(angle) * mid } })
          const extraW = use === 'industrial' ? 3.2 : use === 'commercial' ? 1.8 : use === 'residential' ? 1.3 : 0
          const extraD = use === 'industrial' ? 4 : use === 'commercial' ? 4.3 : use === 'residential' ? 3 : 0
          const desiredW = use === 'industrial' ? 15.5 : use === 'commercial' ? 8 : use === 'residential' ? 10.4 : 20
          const desiredD = use === 'industrial' ? 23 : use === 'commercial' ? 12 : use === 'residential' ? 15 : 15
          const minimumD = use === 'industrial' ? 10 : use === 'agricultural' ? 3 : 6
          const depth = Math.min(desiredD, span - extraD - 2)
          if (depth < minimumD) continue
          const footprintD = depth + extraD
          const rowCount = Math.max(1, Math.floor(span / (footprintD + 4)))
          for (let row = 0; row < rowCount; row++) {
            const radius = inner + span * (row + .5) / rowCount
            const availableWidth = 2 * ((radius - footprintD / 2) * Math.tan(Math.PI / 12) - 5.5)
            const width = Math.min(desiredW, availableWidth - extraW)
            if (width < (use === 'industrial' ? 9 : use === 'agricultural' ? 3 : 5)) continue
            const footprintW = width + extraW
            const angularMargin = Math.asin(Math.min(1, 5.2 / Math.max(5.3, radius - footprintD / 2)))
              + Math.atan2(footprintW / 2, radius - footprintD / 2)
            const start = a0 + angularMargin, end = a1 - angularMargin
            if (end < start) continue
            const angularSpacing = 2 * Math.atan2(footprintW / 2 + 2, radius - footprintD / 2)
            const columns = Math.max(1, Math.floor((end - start) / angularSpacing) + 1)
            for (let column = 0; column < columns; column++) {
              const angle = columns === 1 ? (a0 + a1) / 2 : start + (end - start) * column / (columns - 1)
              if (!fits(radius, angle, footprintW, footprintD, inner, outer, a0, a1)) continue
              const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius
              const rotation = Math.PI / 2 - angle
              let height = .45
              let kind: Parcel['kind'] = use === 'agricultural' ? 'field' : 'building'
              let actualWidth = width, actualDepth = depth
              if (use === 'commercial') {
                const rent = plan.document ? curveBids(plan.document, radius / CITY_SCALE).commercial : 0
                const intensity = commercialRentRange > 1e-8
                  ? .18 + .82 * Math.max(0, Math.min(1, (rent - minimumCommercialRent) / commercialRentRange)) : .55
                // Broad, irregular groups break the repeated ring of equal
                // towers. Open courts still belong to the commercial parcel.
                const cluster = .5 + .5 * Math.sin(x * .037 + z * .019) * Math.sin(z * .031 - x * .011)
                const parcelNoise = (phase: number) => {
                  const value = Math.sin(x * .73 + z * 1.13 + phase * 37.719) * 43758.5453
                  return value - Math.floor(value)
                }
                if (parcelNoise(1) < .22 + .2 * (1 - cluster) + .12 * (1 - intensity)) {
                  kind = 'garden'
                  height = 4.5
                  const garden = buildingFrame(x, z, rotation, use)
                  garden.box('leaf', choose([0x8b9f6c, 0x96a47b, 0x7e9567]), 0, .23, 0,
                    width * .86, .24, depth * .9)
                  garden.box('stone', 0xc4c1ae, 0, .38, 0, Math.min(1.1, width * .16), .06, depth * .9)
                  for (const side of [-1, 1]) {
                    const u = side * width * .22, v = side * depth * .18
                    const size = Math.min(.78 + random() * .12,
                      (footprintW / 2 - Math.abs(u)) * .32, (footprintD / 2 - Math.abs(v)) * .32)
                    tree(x + Math.cos(rotation) * u + Math.sin(rotation) * v,
                      z - Math.sin(rotation) * u + Math.cos(rotation) * v, size, use)
                  }
                } else {
                  const tier = parcelNoise(2)
                  if (tier < .5 - .16 * intensity + .12 * (1 - cluster)) height = 8 + 6 * intensity + parcelNoise(3) * 5
                  else if (tier < .89 - .12 * intensity * cluster) height = 17 + 18 * intensity + parcelNoise(3) * 8
                  else height = 34 + 29 * intensity + parcelNoise(3) * 13
                  const slender = height > 40 ? .7 : .78
                  actualWidth = Math.max(5, width * (slender + parcelNoise(4) * (1 - slender)))
                  actualDepth = Math.max(6, depth * (.76 + parcelNoise(5) * .24))
                  tower(x, z, actualWidth, actualDepth, height, rotation, variant++)
                }
              } else if (use === 'residential') {
                height = 11 + Math.floor(random() * 4) * 2.6
                apartment(x, z, width, depth, height, rotation, variant++)
              } else if (use === 'industrial') {
                factory(x, z, width, depth, rotation, variant++)
                height = buildingPositions[buildingPositions.length - 1]!.height
              } else {
                if (width >= 19 && depth >= 14 && variant++ % 31 === 0) {
                  kind = 'farm'
                  height = 6.4
                  farmCount++
                  const farm = buildingFrame(x, z, rotation, use)
                  farm.box('farmsoil', 0xb4ad95, 0, .16, 0, width, .1, depth)
                  farm.box('farmsoil', 0xa7a18e, -3, .285, -2, 7, .35, 6.7)
                  farm.box('farmsoil', 0xc5c2aa, -3, 2.61, -2, 6.5, 4.3, 6.2)
                  const farmRoof = (u: number, y: number, v: number, w: number, h: number, d: number, color: number) =>
                    item('roof', 'farmsoil', use, color, x + Math.cos(rotation) * u + Math.sin(rotation) * v,
                      y, z - Math.sin(rotation) * u + Math.cos(rotation) * v, w, h, d, rotation)
                  farmRoof(-3, 4.76, -2, 7.15, 1.8, 6.9, 0x575f5e)
                  for (const side of [-1, 1]) for (const u of [-5.1, -1.1]) {
                    farm.box('farmsoil', 0xb5b19e, u, 2.8, -2 + side * 3.14, 1.25, 1.55, .1)
                    farm.box('farmsoil', 0x43585a, u, 2.8, -2 + side * 3.205, .97, 1.27, .035)
                  }
                  farm.box('farmsoil', 0x6e6657, -3.1, 1.46, 1.15, 1.2, 2, .12)
                  farm.box('farmsoil', 0xa39e87, 6, 1.71, -3, 4.6, 3, 6.6)
                  farmRoof(6, 3.21, -3, 5, .95, 7, 0x68716b)
                  farm.box('farmsoil', 0x48524c, 6, 1.46, .36, 3.1, 2.5, .06)
                  for (const [u, v] of [[-7, 5], [7, 4]]) {
                    tree(x + Math.cos(rotation) * u! + Math.sin(rotation) * v!,
                      z - Math.sin(rotation) * u! + Math.cos(rotation) * v!, .65, use)
                  }
                }
              }
              const footprint = { width: footprintW, depth: footprintD }
              if (kind === 'building') Object.assign(buildingPositions[buildingPositions.length - 1]!,
                { zoneIndex, uses: [...zone.uses], footprint: { width: actualWidth + extraW, depth: actualDepth + extraD } })
              parcels.push({ zoneIndex, from: zone.from, to: zone.to, uses: [...zone.uses], landUse: use,
                kind, x, z, rotation,
                radialFrom: radius - footprintD / 2, radialTo: Math.hypot(radius + footprintD / 2, footprintW / 2),
                sectorIndex, footprint, focus: { x, y: height / 2, z } })
            }
          }
        }
      }
      const zoneParcels = parcels.filter(parcel => parcel.zoneIndex === zoneIndex)
      const solidParcels = zoneParcels.filter(parcel => parcel.kind === 'building' || parcel.kind === 'field' || parcel.kind === 'farm')
      const preferred = solidParcels[Math.floor(solidParcels.length / 3)] ?? zoneParcels[Math.floor(zoneParcels.length / 3)]
      const info = curveZones[zoneIndex]!
      if (preferred) info.focus = { ...preferred.focus }
      info.buildingCount = solidParcels.filter(parcel => parcel.kind === 'building').length
      info.parcelCount = solidParcels.length
    }
    // Farm yards reserve real footprints just as in the reference agriculture:
    // remove any field-bank segment intersecting a yard instead of allowing an
    // earthen ridge to run through the farmhouse or its access apron.
    const yards = parcels.filter(parcel => parcel.kind === 'farm').map(parcel => {
      const c = Math.cos(parcel.rotation), s = Math.sin(parcel.rotation)
      const w = parcel.footprint!.width / 2 + .25, d = parcel.footprint!.depth / 2 + .25
      return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) =>
        ({ x: parcel.x + c * u! + s * v!, z: parcel.z - s * u! + c * v! }))
    })
    const polygonsOverlap = (a: Point[], b: Point[]) => {
      for (const polygon of [a, b]) for (let i = 0; i < polygon.length; i++) {
        const first = polygon[i]!, next = polygon[(i + 1) % polygon.length]!
        const nx = -(next.z - first.z), nz = next.x - first.x
        const pa = a.map(p => p.x * nx + p.z * nz), pb = b.map(p => p.x * nx + p.z * nz)
        if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false
      }
      return true
    }
    const bankBatch = batches.get('box:farmsoil:agricultural')
    if (bankBatch && yards.length) bankBatch.items = bankBatch.items.filter(instance => {
      if (!fieldBankInstances.has(instance)) return true
      const e = instance.matrix.elements
      const polygon = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].map(([u, v]) =>
        ({ x: e[12]! + e[0]! * u! + e[8]! * v!, z: e[14]! + e[2]! * u! + e[10]! * v! }))
      return !yards.some(yard => polygonsOverlap(polygon, yard))
    })
  }

  // Human-scale planting: visible trunks, irregular overlapping crown volumes.
  function tree(x: number, z: number, size = 1, use: Use = 'public') {
    const color = choose([0x567347, 0x496a43, 0x73834f, 0x5c794b, 0x758b5b])
    const trunkHeight = (2.5 + random()) * size
    item('trunk', 'stone', use, 0x6b624e, x, trunkHeight / 2, z, .24 * size, trunkHeight, .24 * size)
    const spread = (.95 + random() * .55) * size
    for (let clump = 0; clump < 3; clump++) {
      const a = clump * Math.PI * 2 / 3 + random() * .9
      const distance = clump ? spread * .52 : .1
      const radius = (.85 + random() * .5) * spread
      item('sphere', 'leaf', use, color,
        x + Math.cos(a) * distance, trunkHeight + (.2 + random() * .7) * size,
        z + Math.sin(a) * distance, radius, radius * (.8 + random() * .3), radius * (.9 + random() * .25))
    }
  }
  if (!plan) {
  for (const radius of [65.6, 95.1, 105.4, 134.9, 145.4, 195.8]) {
    const count = Math.floor(2 * Math.PI * radius / 7.6)
    for (let i = 0; i < count; i++) {
      const a = (i + .25) * Math.PI * 2 / count
      if (Math.abs(Math.sin(a * 6)) * radius / 6 < 6.4) continue
      if (random() < .24) continue
      tree(Math.cos(a) * radius, Math.sin(a) * radius, .72 + random() * .55)
    }
  }
  // Pocket gardens between the two residential belts, with paths and benches.
  for (let k = 0; k < 12; k++) {
    const a = (k + .5) * Math.PI / 6
    const x = Math.cos(a) * 91, z = Math.sin(a) * 91
    const b = buildingFrame(x, z, Math.PI / 2 - a, 'public')
    b.box('leaf', 0x899d69, 0, .22, 0, 15, .28, 4)
    b.box('stone', 0xd4cebb, 0, .38, 0, 15, .12, .75)
    for (const side of [-1, 1]) {
      b.box('stone', 0x9b8366, side * 4, .8, 1.3, 2.3, .25, .55)
      b.box('metal', 0x626f65, side * 4, .47, 1.3, 1.8, .5, .25)
    }
  }

  // Industry infrastructure placed in the clear gaps between individual sheds.
  for (let k = 0; k < 12; k++) {
    const a = (k + .5) * Math.PI / 6
    for (const side of [-1, 1]) {
      const a2 = a + side * .058
      const r = 181.3
      const x = Math.cos(a2) * r, z = Math.sin(a2) * r
      cylinder('metal', 'industrial', 0xcbd1c9, x, 3.1, z, 4.2, 6)
      cylinder('metal', 'industrial', 0x8f9c96, x, 6.15, z, 4.35, .2)
      cylinder('metal', 'industrial', 0xa4b2ac, x, .35, z, 4.5, .5)
      for (const y of [1.6, 4.5]) cylinder('metal', 'industrial', 0xa1aca6, x, y, z, 4.27, .13)
    }
    if (k % 3 === 0) {
      const x = Math.cos(a + .035) * 151, z = Math.sin(a + .035) * 151
      cylinder('stone', 'industrial', 0xb5aca0, x, 6.6, z, 1.8, 13)
      for (let j = 0; j < 3; j++) cylinder('stone', 'industrial', 0xa86950, x, 8 + j * 2, z, 1.82, .9)
      cylinder('metal', 'industrial', 0x596a67, x, 13.18, z, 1.9, .25)
    }
  }

  // Streets continue into small mixed outskirts; there is no bright circular
  // retaining wall or isolated display platform around the functional rings.
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 7 / 6]) {
    const c = Math.cos(a), s = Math.sin(a)
    avenueCurbs(a, 195, 290, [])
    box('asphalt', 'public', 0x505c60, c * 242.5, .055, s * 242.5, 95, .51, 7.2, -a)
    for (let radius = 200; radius < 288; radius += 5.2)
      box('roadpaint', 'public', 0xc8bf9e, c * radius, .4, s * radius, 2.5, .024, .24, -a)
    for (const side of [-1, 1]) {
      const angle = a + side * .105
      const radius = 220
      factory(Math.cos(angle) * radius, Math.sin(angle) * radius, 14.5, 20, Math.PI / 2 - a,
        47 + Math.floor(a * 3) + side)
      const angle2 = a + side * .088
      apartment(Math.cos(angle2) * 250, Math.sin(angle2) * 250, 10.5, 12.5,
        8.4 + random() * 3, Math.PI / 2 - a, 90 + side)
      for (let j = 0; j < 4; j++) {
        const radius2 = 202 + j * 17
        tree(c * radius2 - s * side * 7, s * radius2 + c * side * 7, .9 + random() * .3)
      }
    }
  }

  }
  // Vehicles are actual small bodies, glazed cabins and axles on the road.
  function car(x: number, z: number, angle: number, color: number, truck = false) {
    const b = buildingFrame(x, z, angle, 'public')
    const length = truck ? 4 : 2.6
    b.box('metal', color, 0, .9, 0, 1.35, .72, length)
    b.box('glass', 0x3e5863, 0, 1.43, -.15, 1.19, .62, truck ? 1.1 : 1.4)
    b.box('metal', color, 0, 1.77, -.15, 1.22, .1, truck ? 1.15 : 1.48)
    for (const side of [-1, 1]) {
      b.box('asphalt', 0x313b3d, 0, .59, side * length * .3, 1.52, .43, .43)
      b.box('paint', 0xe8e4cd, side * .43, .92, length / 2 + .015, .3, .19, .04)
    }
  }
  const carColors = [0xd8d8ce, 0xe8e3d2, 0x526d78, 0xa46950, 0x8d9d9f, 0x617b71]
  for (let i = 0; i < 110; i++) {
    if (plan && rings.length === 0) break
    const ring = choose(plan ? rings : [60, 100, 140, 190])
    const radius = ring + choose(ring === 28 ? [-1.5, 1.5] : [-2.4, 2.4])
    const a = random() * Math.PI * 2
    if (Math.abs(Math.sin(a * 6)) * radius / 6 < 7) continue
    car(Math.cos(a) * radius, Math.sin(a) * radius, -a, choose(carColors), i % 17 === 0)
  }
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6
    for (const radius of [40, 82, 121, 167]) {
      const side = k % 2 ? -2 : 2
      car(Math.cos(a) * radius - Math.sin(a) * side,
        Math.sin(a) * radius + Math.cos(a) * side, Math.PI / 2 - a, choose(carColors))
    }
    for (const r of [49, 88, 128, 178]) {
      const x = Math.cos(a) * r - Math.sin(a) * 4.3
      const z = Math.sin(a) * r + Math.cos(a) * 4.3
      cylinder('metal', 'public', 0x7a8985, x, 3.3, z, .14, 6.5)
      box('metal', 'public', 0x7a8985, x, 6.45, z, .16, .15, 1.9, -a)
      box('paint', 'public', 0xe8e4cf, x - Math.sin(a) * .7, 6.35, z + Math.cos(a) * .7, .5, .18, .6, -a)
    }
  }

  // All ground parcels and road surfaces share a single vertex-coloured mesh.
  // No large coplanar overlay, texture canvas, or individual draw per parcel.
  const groundVertices: number[] = [], groundNormals: number[] = [], groundColors: number[] = []
  const groundIndices: number[] = []
  let vertexOffset = 0
  for (const child of [...root.children]) {
    if (!(child instanceof THREE.Mesh)) continue
    const geometry = child.geometry
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
    const color = (child.material as THREE.MeshStandardMaterial).color
    for (let i = 0; i < p.count; i++) {
      groundVertices.push(p.getX(i), p.getY(i) + child.position.y, p.getZ(i))
      groundNormals.push(n.getX(i), n.getY(i), n.getZ(i))
      groundColors.push(color.r, color.g, color.b)
    }
    if (geometry.index) for (let i = 0; i < geometry.index.count; i++) groundIndices.push(geometry.index.getX(i) + vertexOffset)
    else for (let i = 0; i < p.count; i++) groundIndices.push(i + vertexOffset)
    vertexOffset += p.count
    root.remove(child)
    geometry.dispose()
    geometries.delete(geometry)
    const material = child.material as THREE.Material
    material.dispose()
    materials.delete(material)
  }
  const groundGeometry = new THREE.BufferGeometry()
  groundGeometry.setAttribute('position', new THREE.Float32BufferAttribute(groundVertices, 3))
  groundGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(groundNormals, 3))
  groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(groundColors, 3))
  groundGeometry.setIndex(groundIndices)
  const groundMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 })
  const groundMesh = new THREE.Mesh(groundGeometry, groundMaterial)
  groundMesh.name = 'Street network, pavements and gardens'
  groundMesh.receiveShadow = true
  geometries.add(groundGeometry)
  materials.add(groundMaterial)
  root.add(groundMesh)
  pickables.length = 0
  pickables.push(groundMesh)
  if (farmVertices.length) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(farmVertices, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(farmColors, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(farmUvs, 2))
    geometry.computeVertexNormals()
    const fields = new THREE.Mesh(geometry, farmMaterial)
    fields.name = 'Merged cultivation parcels / agricultural'
    fields.userData.landUse = 'agricultural'
    fields.receiveShadow = true
    geometries.add(geometry)
    root.add(fields)
    pickables.push(fields)
  }

  let instances = 0
  for (const batch of batches.values()) {
    const object = new THREE.InstancedMesh(unitGeometries[batch.shape], palettes[batch.surface], batch.items.length)
    object.name = `${batch.use} / ${batch.surface} / ${batch.shape}`
    object.userData.landUse = batch.use
    for (let i = 0; i < batch.items.length; i++) {
      object.setMatrixAt(i, batch.items[i]!.matrix)
      object.setColorAt(i, batch.items[i]!.color)
    }
    object.castShadow = batch.surface !== 'paint' && batch.surface !== 'roadpaint' && batch.surface !== 'asphalt'
    object.receiveShadow = true
    object.computeBoundingSphere()
    root.add(object)
    if (batch.use !== 'public') pickables.push(object)
    instances += batch.items.length
  }
  root.userData.buildingPositions = buildingPositions
  root.userData.instanceCount = instances
  root.userData.buildingCount = buildingPositions.length
  if (plan) {
    root.userData.curveZones = curveZones
    root.userData.parcels = parcels
    root.userData.streetRings = [...rings]
    root.userData.cityRadius = cityRadius
    root.userData.avenueStart = studentAvenueStart
    root.userData.fieldCount = fieldCount
    root.userData.farmCount = farmCount
    root.userData.focusByUse = Object.fromEntries((['commercial', 'residential', 'industrial', 'agricultural'] as LandUse[])
      .map(use => [use, parcels.find(parcel => parcel.landUse === use && (parcel.kind === 'building' || parcel.kind === 'field'))?.focus
        ?? parcels.find(parcel => parcel.landUse === use)?.focus]))
  }
  return {
    root,
    pickables,
    dispose() {
      if (disposed) return
      disposed = true
      root.traverse(object => { if (object instanceof THREE.InstancedMesh) object.dispose() })
      geometries.forEach(geometry => geometry.dispose())
      materials.forEach(material => material.dispose())
      farmAppearance.dispose()
      root.clear()
    },
  }
}
