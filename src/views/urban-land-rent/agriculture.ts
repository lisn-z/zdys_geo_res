import * as THREE from 'three'
import { createFarmAppearance, FARM_PALETTE } from './farmAppearance'

export interface AgricultureObstacle { x: number; z: number; width: number; depth: number; rotation: number }
export interface AgricultureModel { root: THREE.Group; focus: THREE.Vector3; dispose(): void }
type Point = { x: number; z: number }
type Instance = { matrix: THREE.Matrix4; color: THREE.Color }
const INNER = 207
const OUTER = 286
const ROAD_ANGLES = [0, Math.PI / 2, Math.PI, Math.PI * 7 / 6]

function rectangle(o: AgricultureObstacle, margin = 0): Point[] {
  const c = Math.cos(o.rotation), s = Math.sin(o.rotation)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const x = a! * (o.width / 2 + margin), z = b! * (o.depth / 2 + margin)
    return { x: o.x + c * x + s * z, z: o.z - s * x + c * z }
  })
}
function inside(point: Point, polygon: Point[]): boolean {
  let result = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!
    if ((a.z > point.z) !== (b.z > point.z)
      && point.x < (b.x - a.x) * (point.z - a.z) / (b.z - a.z) + a.x) result = !result
  }
  return result
}
function cross(a: Point, b: Point, c: Point) { return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) }
function overlap(a: Point[], b: Point[]): boolean {
  if (a.some(p => inside(p, b)) || b.some(p => inside(p, a))) return true
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
    const p = a[i]!, q = a[(i + 1) % a.length]!, r = b[j]!, s = b[(j + 1) % b.length]!
    if (cross(p, q, r) * cross(p, q, s) < 0 && cross(r, s, p) * cross(r, s, q) < 0) return true
  }
  return false
}
function polar(radius: number, angle: number): Point { return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius } }
function roofGeometry() {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -.5, 0, -.5, .5, 0, -.5, 0, 1, -.5, -.5, 0, .5, .5, 0, .5, 0, 1, .5,
  ], 3))
  geometry.setIndex([0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4, 0, 1, 4, 0, 4, 3])
  const flat = geometry.toNonIndexed()
  flat.computeVertexNormals()
  geometry.dispose()
  return flat
}

/** An agricultural fringe outside the teaching city's industrial ring.
 * Field meshes are single top surfaces; every accepted field avoids roads and
 * building footprints. Crop furrows fade to their average below pixel scale.
 */
export function createAgriculture(obstacles: AgricultureObstacle[] = [], onTextureReady: () => void = () => {}): AgricultureModel {
  const root = new THREE.Group()
  root.name = 'Agricultural fringe outside the industrial district'
  root.userData.landUse = 'agriculture'
  const focusPoint = polar(252, 2.25)
  const focus = new THREE.Vector3(focusPoint.x, 2, focusPoint.z)
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  let disposed = false
  const appearance = createFarmAppearance({ onTextureReady })
  let seed = 17293
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const roads: AgricultureObstacle[] = ROAD_ANGLES.map(angle => ({
    x: Math.cos(angle) * 245, z: Math.sin(angle) * 245,
    width: 90, depth: 13, rotation: -angle,
  }))
  const supplied = obstacles.filter(o => Number.isFinite(o.x + o.z + o.width + o.depth + o.rotation) && o.width > 0 && o.depth > 0)
  const blocked = [...roads, ...supplied].map(o => rectangle(o, 1.4))
  const farms: AgricultureObstacle[] = [
    { ...polar(251.5, 2.25), width: 25, depth: 19, rotation: -2.25 },
    { ...polar(273, .65), width: 21, depth: 15, rotation: -.65 },
    { ...polar(250, 4.78), width: 20, depth: 17, rotation: -4.78 },
  ].filter(o => !blocked.some(p => overlap(rectangle(o, 2), p)))
  const reserved = [...blocked, ...farms.map(o => rectangle(o, 2.2))]
  const fieldPositions: number[] = [], fieldNormals: number[] = [], fieldColors: number[] = [], fieldUvs: number[] = [], fieldIndices: number[] = []
  const acceptedFields: Point[][] = []
  // Three broad cultivation bands maintain the urban-to-rural sequence while
  // differing parcel widths and softly wandering margins avoid a checkerboard.
  const bands = [[208.7, 231.3], [237.5, 257.7], [264.1, 284.2]]
  for (let band = 0; band < bands.length; band++) {
    const radii = bands[band]!
    let angle = .011 + band * .047
    while (angle < Math.PI * 2) {
      const width = .105 + random() * .095
      const start = angle + .0045, end = Math.min(Math.PI * 2 - .008, angle + width - .0045)
      angle += width
      if (end - start < .035) continue
      const strips = 6
      const inner: Point[] = [], outer: Point[] = []
      const phase = random() * Math.PI * 2
      for (let i = 0; i <= strips; i++) {
        const a = THREE.MathUtils.lerp(start, end, i / strips)
        const wander = .55 * Math.sin(a * 13 + band) + .3 * Math.sin(a * 29 + phase)
        inner.push(polar(radii[0]! + wander, a))
        outer.push(polar(radii[1]! + wander * .65, a))
      }
      const polygon = [...inner, ...outer.slice().reverse()]
      if (reserved.some(p => overlap(polygon, p))) continue
      acceptedFields.push(polygon)
      const color = new THREE.Color(FARM_PALETTE[Math.floor(random() * FARM_PALETTE.length)]!)
      const rowAngle = (start + end) / 2 + (random() > .6 ? Math.PI / 2 : .18)
      const c = Math.cos(rowAngle), s = Math.sin(rowAngle), offset = fieldPositions.length / 3
      for (let i = 0; i <= strips; i++) for (const point of [inner[i]!, outer[i]!]) {
        fieldPositions.push(point.x, .026, point.z)
        fieldNormals.push(0, 1, 0)
        fieldColors.push(color.r, color.g, color.b)
        fieldUvs.push(point.x * c + point.z * s, -point.x * s + point.z * c)
      }
      for (let i = 0; i < strips; i++) {
        const n = offset + i * 2
        fieldIndices.push(n, n + 2, n + 1, n + 2, n + 3, n + 1)
      }
    }
  }
  const fields = new THREE.BufferGeometry()
  fields.setAttribute('position', new THREE.Float32BufferAttribute(fieldPositions, 3))
  fields.setAttribute('normal', new THREE.Float32BufferAttribute(fieldNormals, 3))
  fields.setAttribute('color', new THREE.Float32BufferAttribute(fieldColors, 3))
  fields.setAttribute('uv', new THREE.Float32BufferAttribute(fieldUvs, 2))
  fields.setIndex(fieldIndices)
  fields.computeBoundingSphere()
  const fieldMesh = new THREE.Mesh(fields, appearance.fieldMaterial)
  fieldMesh.name = 'Merged irregular cultivation parcels'
  fieldMesh.receiveShadow = true
  root.add(fieldMesh)
  geometries.add(fields)

  const unit = {
    box: new THREE.BoxGeometry(1, 1, 1),
    roof: roofGeometry(),
    trunk: new THREE.CylinderGeometry(.5, .65, 1, 7),
    canopy: new THREE.SphereGeometry(1, 10, 7),
  }
  Object.values(unit).forEach(g => geometries.add(g))
  const foliage = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .96 })
  materials.add(foliage)
  const batches = new Map<keyof typeof unit, Instance[]>()
  const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  function item(shape: keyof typeof unit, color: THREE.ColorRepresentation, x: number, y: number, z: number, sx: number, sy: number, sz: number, rotation = 0) {
    const list = batches.get(shape) ?? []
    quaternion.setFromAxisAngle(up, rotation)
    matrix.compose(new THREE.Vector3(x, y, z), quaternion, new THREE.Vector3(sx, sy, sz))
    list.push({ matrix: matrix.clone(), color: new THREE.Color(color) })
    batches.set(shape, list)
  }
  function local(farm: AgricultureObstacle, x: number, z: number): Point {
    const c = Math.cos(farm.rotation), s = Math.sin(farm.rotation)
    return { x: farm.x + c * x + s * z, z: farm.z - s * x + c * z }
  }
  function farmBox(farm: AgricultureObstacle, color: THREE.ColorRepresentation, x: number, y: number, z: number, w: number, h: number, d: number, shape: 'box' | 'roof' = 'box') {
    const p = local(farm, x, z)
    item(shape, color, p.x, y, p.z, w, h, d, farm.rotation)
  }
  function tree(x: number, z: number, size = 1) {
    const h = (2.4 + random() * 1.1) * size
    item('trunk', '#756750', x, h / 2 - .16, z, .24 * size, h, .24 * size)
    for (let j = 0; j < 3; j++) {
      const a = j * Math.PI * 2 / 3 + random() * .5
      const spread = (.85 + random() * .35) * size
      item('canopy', j === 0 ? '#657d45' : '#778c52', x + Math.cos(a) * .55 * size,
        h - .22 + random() * .45, z + Math.sin(a) * .55 * size, spread, spread * .94, spread * .8)
    }
  }
  // Low earthen field banks have an actual height and continuous contact with
  // the soil. They replace the impression of unrelated coloured paper sheets.
  for (const polygon of acceptedFields) {
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!
      const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz)
      if (length < .2) continue
      item('box', '#8b8866', (a.x + b.x) / 2, -.025, (a.z + b.z) / 2,
        length, .22, .42, -Math.atan2(dz, dx))
    }
  }
  for (const [index, farm] of farms.entries()) {
    // A single thin gravel yard, separated from fields by the reserved footprint.
    farmBox(farm, '#b4ad95', 0, -.045, 0, farm.width, .1, farm.depth)
    const w = index === 0 ? 7.5 : 6.5, d = 6.2, height = 4.3
    farmBox(farm, '#a7a18e', -3, .08, -2, w + .5, .35, d + .5)
    farmBox(farm, '#c5c2aa', -3, .255 + height / 2, -2, w, height, d)
    farmBox(farm, '#575f5e', -3, .255 + height, -2, w + .65, 1.8, d + .7, 'roof')
    // Window planes are shallow solid insets on both street-facing elevations.
    for (const side of [-1, 1]) for (const wx of [-5.1, -1.1]) {
      farmBox(farm, '#b5b19e', wx, 2.6, -2 + side * (d / 2 + .04), 1.25, 1.55, .1)
      farmBox(farm, '#43585a', wx, 2.6, -2 + side * (d / 2 + .105), .97, 1.27, .035)
    }
    farmBox(farm, '#6e6657', -3.1, 1.25, -2 + d / 2 + .05, 1.2, 2, .12)
    // Low working shed: open-looking dark doorway, metal grey gable and apron.
    farmBox(farm, '#a39e87', 6, 1.5, -3, 4.6, 3, 6.6)
    farmBox(farm, '#68716b', 6, 3, -3, 5, .95, 7, 'roof')
    farmBox(farm, '#48524c', 6, 1.25, .36, 3.1, 2.5, .06)
    for (const p of [[-9, 6], [-7, 7], [9, 5]]) {
      const point = local(farm, p[0]!, p[1]!)
      tree(point.x, point.z, .9 + random() * .2)
    }
  }

  // Farm access lanes occupy the gaps between crop bands; no coplanar overlay
  // is used. Short strips are omitted beside buildings and existing city roads.
  const laneVertices: number[] = [], laneIndices: number[] = []
  for (const base of [234.25, 261]) {
    for (let i = 0; i < 240; i++) {
      const a = i * Math.PI * 2 / 240, b = (i + 1) * Math.PI * 2 / 240
      const radiusA = base + .4 * Math.sin(a * 7), radiusB = base + .4 * Math.sin(b * 7)
      const points = [polar(radiusA - .78, a), polar(radiusA + .78, a), polar(radiusB + .78, b), polar(radiusB - .78, b)]
      if (reserved.some(p => overlap(points, p))) continue
      const offset = laneVertices.length / 3
      points.forEach(p => laneVertices.push(p.x, .008, p.z))
      laneIndices.push(offset, offset + 3, offset + 1, offset + 3, offset + 2, offset + 1)
    }
  }
  const lanes = new THREE.BufferGeometry()
  lanes.setAttribute('position', new THREE.Float32BufferAttribute(laneVertices, 3))
  lanes.setIndex(laneIndices); lanes.computeVertexNormals()
  const laneMaterial = new THREE.MeshStandardMaterial({ color: '#a39a7e', roughness: 1 })
  const laneMesh = new THREE.Mesh(lanes, laneMaterial)
  laneMesh.name = 'Farm access lanes'; laneMesh.receiveShadow = true
  root.add(laneMesh); geometries.add(lanes); materials.add(laneMaterial)
  for (let i = 0; i < 75; i++) {
    const angle = random() * Math.PI * 2, radius = 258.9 + random() * .4
    const p = polar(radius, angle), footprint = rectangle({ ...p, width: 3.6, depth: 3.6, rotation: 0 })
    // Sparse hedgerow groups, with irregular gaps rather than repeated rows.
    if (i % 7 > 3 || reserved.some(q => overlap(footprint, q))) continue
    tree(p.x, p.z, .7 + random() * .35)
  }
  for (const [shape, instances] of batches) {
    const mesh = new THREE.InstancedMesh(unit[shape], shape === 'canopy' ? foliage : appearance.soilMaterial, instances.length)
    mesh.name = `Agriculture ${shape}`
    instances.forEach((instance, i) => { mesh.setMatrixAt(i, instance.matrix); mesh.setColorAt(i, instance.color) })
    mesh.castShadow = true; mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    root.add(mesh)
  }
  root.userData.fieldCount = acceptedFields.length
  root.userData.fieldPolygons = acceptedFields
  root.userData.obstaclePolygons = blocked
  root.userData.farmCount = farms.length
  root.userData.radialBounds = [INNER, OUTER]
  return { root, focus, dispose() {
    if (disposed) return
    disposed = true
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose())
    appearance.dispose()
    root.removeFromParent(); root.clear()
  } }
}
