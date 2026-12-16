import * as THREE from 'three'

export const LANDSCAPE_SIZE = 4200
export const LANDSCAPE_SEGMENTS = 480
const WATER_Y = -.85
const ROAD_ANGLES = [0, Math.PI / 2, Math.PI, Math.PI * 7 / 6]
export function riverCenter(z: number) { return 345 + 35 * Math.sin(z * .003) + 12 * Math.sin(z * .01) }
function riverHalfWidth(z: number) { return 19 + 2 * Math.sin(z * .004 + .8) }

/** Shared by the background mesh, banks, crop fields and bridge foundations. */
export function landscapeHeight(x: number, z: number) {
  const radius = Math.hypot(x, z)
  const rise = THREE.MathUtils.smoothstep(radius, 290, 900)
  const relief = 14 + 18 * Math.sin(x * .004 + .8) * Math.cos(z * .005) + 12 * Math.sin((x + z) * .007)
  const original = -.18 + rise * Math.max(0, relief)
  const distance = Math.abs(x - riverCenter(z)), half = riverHalfWidth(z)
  if (distance < half) return -3.2 + Math.pow(distance / half, 2) * .85
  const bank = THREE.MathUtils.lerp(-2.35, .22, THREE.MathUtils.smoothstep(distance, half, half + 9))
  const valley = THREE.MathUtils.lerp(bank, original, THREE.MathUtils.smoothstep(distance, half + 9, half + 105))
  return THREE.MathUtils.lerp(original, valley, THREE.MathUtils.smoothstep(radius, 290, 310))
}

/** Actual triangle interpolation, matching Three.PlaneGeometry's diagonal. */
export function sampleLandscapeHeight(x: number, z: number) {
  const step = LANDSCAPE_SIZE / LANDSCAPE_SEGMENTS, half = LANDSCAPE_SIZE / 2
  const ix = Math.floor((x + half) / step), iz = Math.floor((z + half) / step)
  const x0 = ix * step - half, z0 = iz * step - half
  const u = (x - x0) / step, v = (z - z0) / step
  const a = landscapeHeight(x0, z0), b = landscapeHeight(x0, z0 + step)
  const c = landscapeHeight(x0 + step, z0 + step), d = landscapeHeight(x0 + step, z0)
  return u + v <= 1 ? a * (1 - u - v) + d * u + b * v : b * (1 - u) + d * (1 - v) + c * (u + v - 1)
}

/** Continuous rural context, with a channel cut into the SAME background land. */
export function createCountryside(onTextureReady: () => void = () => {}) {
  const root = new THREE.Group()
  root.name = 'Continuous farmland, woodland and river valley'
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures: THREE.Texture[] = []
  let disposed = false, seed = 917243
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const terrainMaterial = new THREE.MeshStandardMaterial({ color: '#7f8b5c', roughness: 1 })
  materials.add(terrainMaterial)
  let grass: THREE.Texture | null = null
  if (typeof document !== 'undefined') {
    grass = new THREE.TextureLoader().load('/geo-resources-folder/images/karst-evolution/forest.png', () => { if (!disposed) onTextureReady() })
    grass.wrapS = grass.wrapT = THREE.RepeatWrapping
    grass.colorSpace = THREE.SRGBColorSpace
    grass.anisotropy = 8
    grass.minFilter = THREE.LinearMipmapLinearFilter
    textures.push(grass)
  }
  function soilShader(material: THREE.MeshStandardMaterial, fields = false) {
    material.onBeforeCompile = shader => {
      shader.uniforms.ruralGrass = { value: grass }
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRuralWorld;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRuralWorld = (modelMatrix * vec4(position, 1.0)).xyz;')
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRuralWorld;\nuniform sampler2D ruralGrass;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 ruralUV = vRuralWorld.xz / 25.0;
          vec3 sampledGrass = texture2D(ruralGrass, ruralUV).rgb;
          float grassDetail = dot(sampledGrass, vec3(.299,.587,.114));
          float broad = sin(vRuralWorld.x * .009 + sin(vRuralWorld.z * .006)) * cos(vRuralWorld.z * .011);
          float resolved = 1.0 - smoothstep(.4, 1.2, max(length(dFdx(ruralUV)),length(dFdy(ruralUV))));
          diffuseColor.rgb *= (.96 + broad * .08) * mix(1.0, .62 + grassDetail * 1.4, resolved);
          ${fields ? '' : 'float bankX = 345.0 + 35.0*sin(vRuralWorld.z*.003) + 12.0*sin(vRuralWorld.z*.01); float bankHalf = 19.0+2.0*sin(vRuralWorld.z*.004+.8); float damp = 1.0-smoothstep(bankHalf+6.0,bankHalf+15.0,abs(vRuralWorld.x-bankX)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.145,.09),damp*.65);'}
        `)
    }
    material.customProgramCacheKey = () => fields ? 'rural-crop-mipped-v1' : 'rural-terrain-mipped-v1'
  }
  soilShader(terrainMaterial)
  const fieldMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .98 })
  soilShader(fieldMaterial, true)
  materials.add(fieldMaterial)
  type Point = { x: number; z: number }
  const cropPositions: number[] = [], cropColors: number[] = []
  const bankPositions: number[] = [], bankColors: number[] = []
  const fieldPalette = ['#718049', '#849352', '#a19662', '#928868', '#687b4a', '#a59a76', '#7d8b59']
  const fieldPolygons: Point[][] = []
  function pushTriangle(target: number[], colors: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) {
    for (const p of [a, b, c]) { target.push(p.x, p.y, p.z); colors.push(color.r, color.g, color.b) }
  }
  function surfacePoint(p: Point, offset: number) { return new THREE.Vector3(p.x, sampleLandscapeHeight(p.x, p.z) + offset, p.z) }
  // Intersect each parcel with the background triangles. Merely sampling a
  // second, differently spaced mesh would cut through the ground between nodes.
  function conformPolygon(polygon: Point[], color: THREE.Color, offset: number, target: number[], colors: number[]) {
    const step = LANDSCAPE_SIZE / LANDSCAPE_SEGMENTS, half = LANDSCAPE_SIZE / 2
    const minX = Math.floor((Math.min(...polygon.map(p => p.x)) + half) / step)
    const maxX = Math.floor((Math.max(...polygon.map(p => p.x)) + half) / step)
    const minZ = Math.floor((Math.min(...polygon.map(p => p.z)) + half) / step)
    const maxZ = Math.floor((Math.max(...polygon.map(p => p.z)) + half) / step)
    for (let ix = minX; ix <= maxX; ix++) for (let iz = minZ; iz <= maxZ; iz++) {
      const x = ix * step - half, z = iz * step - half
      const a = { x, z }, b = { x, z: z + step }, c = { x: x + step, z: z + step }, d = { x: x + step, z }
      for (const triangle of [[a, b, d], [b, c, d]]) {
        let clipped = triangle
        for (let edge = 0; edge < polygon.length && clipped.length; edge++) {
          const p = polygon[edge]!, q = polygon[(edge + 1) % polygon.length]!, next: Point[] = []
          const signed = (v: Point) => (q.x - p.x) * (v.z - p.z) - (q.z - p.z) * (v.x - p.x)
          for (let i = 0; i < clipped.length; i++) {
            const u = clipped[i]!, v = clipped[(i + 1) % clipped.length]!, du = signed(u), dv = signed(v)
            if (du <= 1e-8) next.push(u)
            if ((du <= 0) !== (dv <= 0)) {
              const t = du / (du - dv)
              next.push({ x: u.x + (v.x - u.x) * t, z: u.z + (v.z - u.z) * t })
            }
          }
          clipped = next
        }
        for (let i = 1; i + 1 < clipped.length; i++)
          pushTriangle(target, colors, surfacePoint(clipped[0]!, offset), surfacePoint(clipped[i]!, offset), surfacePoint(clipped[i + 1]!, offset), color)
      }
    }
  }
  function ribbon(points: Point[], width: number, color: THREE.Color, target = bankPositions, colors = bankColors, offset = .12) {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]!, b = points[i + 1]!, length = Math.hypot(b.x - a.x, b.z - a.z)
      if (length < .001) continue
      const nx = -(b.z - a.z) / length * width / 2, nz = (b.x - a.x) / length * width / 2
      conformPolygon([{ x: a.x + nx, z: a.z + nz }, { x: b.x + nx, z: b.z + nz },
        { x: b.x - nx, z: b.z - nz }, { x: a.x - nx, z: a.z - nz }], color, offset, target, colors)
    }
  }
  const jitter = (x: number, z: number) => Math.sin(x * 78.233 + z * 32.73) * 8
  const roadClear = (x: number, z: number, margin: number) => {
    if (Math.abs(z) < margin + 5 && x > 278 && x < 720) return false
    if (Math.abs(z) < 770 && Math.hypot(x, z) >= 291 && [-1, 1].some(side =>
      Math.abs(x - (side * (294 + 21 * Math.sin(z * .008)) - (side > 0 ? 30 : 0))) < margin + 3)) return false
    if (Math.hypot(x, z) < 360 && ROAD_ANGLES.some(a => x * Math.cos(a) + z * Math.sin(a) > 200 && Math.abs(-x * Math.sin(a) + z * Math.cos(a)) < margin + 6.5)) return false
    return true
  }
  for (let gx = -12; gx < 12; gx++) for (let gz = -12; gz < 12; gz++) {
    const vertices: Point[] = [[gx, gz], [gx, gz + 1], [gx + 1, gz + 1], [gx + 1, gz]].map(([a, b]) =>
      ({ x: a! * 69 + jitter(a!, b!), z: b! * 69 + jitter(b! + 17, a! - 8) }))
    const center = { x: vertices.reduce((sum, p) => sum + p.x, 0) / 4, z: vertices.reduce((sum, p) => sum + p.z, 0) / 4 }
    const radius = Math.hypot(center.x, center.z)
    if (radius > 1000 || vertices.some(p => Math.hypot(p.x, p.z) < 291) || (radius > 650 && random() < .34)) continue
    const minX = Math.min(...vertices.map(p => p.x)), maxX = Math.max(...vertices.map(p => p.x))
    const riverXs = vertices.map(p => riverCenter(p.z))
    if (maxX > Math.min(...riverXs) - 34 && minX < Math.max(...riverXs) + 34) continue
    if (!roadClear(center.x, center.z, 43)) continue
    const corners = vertices.map(p => ({ x: THREE.MathUtils.lerp(center.x, p.x, .91), z: THREE.MathUtils.lerp(center.z, p.z, .91) }))
    fieldPolygons.push(corners)
    const color = new THREE.Color(fieldPalette[Math.floor(random() * fieldPalette.length)]!)
    conformPolygon(corners, color, .14, cropPositions, cropColors)
    for (let edge = 0; edge < 4; edge++) {
      const a = corners[edge]!, b = corners[(edge + 1) % 4]!, points: Point[] = []
      for (let i = 0; i <= 8; i++) points.push({ x: THREE.MathUtils.lerp(a.x, b.x, i / 8), z: THREE.MathUtils.lerp(a.z, b.z, i / 8) })
      ribbon(points, .85, new THREE.Color('#8a8967'), bankPositions, bankColors, .22)
    }
  }
  // Narrow country lanes wander through the gaps, rather than another ring.
  for (const side of [-1, 1]) {
    const points: Point[] = []
    for (let i = 0; i <= 95; i++) {
      const z = -760 + i * 16, x = side * (294 + 21 * Math.sin(z * .008)) - (side > 0 ? 30 : 0)
      if (Math.hypot(x, z) < 294) { if (points.length > 1) ribbon(points, 2.3, new THREE.Color('#9b9176')); points.length = 0; continue }
      points.push({ x, z })
    }
    ribbon(points, 2.3, new THREE.Color('#9b9176'))
  }
  function addSurface(name: string, positions: number[], colors: number[], material: THREE.Material) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.computeVertexNormals(); geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.receiveShadow = true
    geometries.add(geometry); root.add(mesh)
    return mesh
  }
  addSurface('Continuous outer cultivation parcels', cropPositions, cropColors, fieldMaterial)
  const bankMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
  materials.add(bankMaterial)
  addSurface('Earthen field banks and rural lanes', bankPositions, bankColors, bankMaterial)

  // Intersect the horizontal water plane with the actual background triangles.
  // A sampled ribbon would leave slivers where shoreline slope changes between
  // its samples; this mesh shares the exact piecewise-linear bank boundary.
  const waterPositions: number[] = [], waterColors: number[] = []
  const shallow = new THREE.Color('#4ca6a5'), deep = new THREE.Color('#147a98')
  const gridStep = LANDSCAPE_SIZE / LANDSCAPE_SEGMENTS, gridHalf = LANDSCAPE_SIZE / 2
  for (let ix = Math.floor((250 + gridHalf) / gridStep); ix <= Math.ceil((450 + gridHalf) / gridStep); ix++) {
    for (let iz = 0; iz < LANDSCAPE_SEGMENTS; iz++) {
      const x = ix * gridStep - gridHalf, z = iz * gridStep - gridHalf
      const point = (px: number, pz: number) => new THREE.Vector3(px, landscapeHeight(px, pz), pz)
      const a = point(x, z), b = point(x, z + gridStep), c = point(x + gridStep, z + gridStep), d = point(x + gridStep, z)
      for (const triangle of [[a, b, d], [b, c, d]]) {
        const clipped: THREE.Vector3[] = []
        for (let i = 0; i < 3; i++) {
          const p = triangle[i]!, q = triangle[(i + 1) % 3]!
          if (p.y <= WATER_Y) clipped.push(p)
          if ((p.y <= WATER_Y) !== (q.y <= WATER_Y)) clipped.push(p.clone().lerp(q, (WATER_Y - p.y) / (q.y - p.y)))
        }
        for (let i = 1; i + 1 < clipped.length; i++) for (const p of [clipped[0]!, clipped[i]!, clipped[i + 1]!]) {
          const depth = Math.max(0, WATER_Y - p.y)
          const color = shallow.clone().lerp(deep, THREE.MathUtils.smoothstep(depth, .05, 1.8))
          waterPositions.push(p.x, WATER_Y, p.z); waterColors.push(color.r, color.g, color.b)
        }
      }
    }
  }
  // Controlled water colour does not wash grey under the bright city sunlight.
  const waterMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  waterMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRiver;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRiver=position.xz;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRiver;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float p=vRiver.y*.42+sin(vRiver.x*.16)*1.5;
        float waveFilter=1.0-smoothstep(.7,2.0,fwidth(p));
        float wave=sin(p)*sin(vRiver.x*.23+vRiver.y*.045);
        diffuseColor.rgb*=1.0+wave*.055*waveFilter;
        vec3 waterView=normalize(cameraPosition-vec3(vRiver.x,-.85,vRiver.y));
        float grazing=pow(1.0-clamp(waterView.y,0.0,1.0),3.0);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.42,.49),grazing*.09);
        float highlight=pow(max(0.0,sin(p*.36+vRiver.x*.08)),14.0)*.018*waveFilter;
        diffuseColor.rgb+=vec3(.35,.63,.64)*highlight;
      `)
  }
  waterMaterial.customProgramCacheKey = () => 'rural-river-blue-green-filtered-v2'
  materials.add(waterMaterial)
  addSurface('River inside the carved channel', waterPositions, waterColors, waterMaterial)

  const shapes = { box: new THREE.BoxGeometry(1, 1, 1), trunk: new THREE.CylinderGeometry(.5, .65, 1, 7), crown: new THREE.SphereGeometry(1, 8, 6) }
  Object.values(shapes).forEach(g => geometries.add(g))
  const batches = new Map<keyof typeof shapes, { matrix: THREE.Matrix4; color: THREE.Color }[]>()
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion()
  function instance(shape: keyof typeof shapes, color: string, x: number, y: number, z: number, w: number, h: number, d: number) {
    matrix.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, h, d))
    const entries = batches.get(shape) ?? []; entries.push({ matrix: matrix.clone(), color: new THREE.Color(color) }); batches.set(shape, entries)
  }
  for (let cluster = 0; cluster < 100; cluster++) {
    const angle = random() * Math.PI * 2, radius = 296 + random() * 670
    const cx = Math.cos(angle) * radius, cz = Math.sin(angle) * radius
    for (let j = 0; j < 5 + Math.floor(random() * 5); j++) {
      const x = cx + (random() - .5) * 26, z = cz + (random() - .5) * 26
      if (Math.hypot(x, z) < 288 || !roadClear(x, z, 4) || Math.abs(x - riverCenter(z)) < riverHalfWidth(z) + 13) continue
      // Keep groves in fallow gaps and the riparian strip, rather than in crops.
      if (fieldPolygons.some(p => x > Math.min(...p.map(v => v.x)) - 2 && x < Math.max(...p.map(v => v.x)) + 2 && z > Math.min(...p.map(v => v.z)) - 2 && z < Math.max(...p.map(v => v.z)) + 2)) continue
      const ground = sampleLandscapeHeight(x, z), size = .85 + random() * .8, height = 3.2 * size
      instance('trunk', '#70634e', x, ground + height / 2, z, .3 * size, height, .3 * size)
      for (let k = 0; k < 3; k++) {
        const a = k * Math.PI * 2 / 3 + random(), r = (1.1 + random() * .6) * size
        instance('crown', k % 2 ? '#6f854f' : '#587447', x + Math.cos(a) * size * .6,
          ground + height + (random() - .3) * size, z + Math.sin(a) * size * .6, r, r * .9, r * .85)
      }
    }
  }

  const riverAtBridge = riverCenter(0), bridgeHalfSpan = 36, bridgeY = 1.22
  instance('box', '#969b8f', riverAtBridge, bridgeY, 0, bridgeHalfSpan * 2, .75, 8.3)
  instance('box', '#505e60', riverAtBridge, bridgeY + .43, 0, bridgeHalfSpan * 2, .11, 6.7)
  for (const side of [-1, 1]) {
    instance('box', '#a6ada0', riverAtBridge, bridgeY + 1.18, side * 3.92, bridgeHalfSpan * 2, .16, .19)
    for (let i = -35; i <= 35; i += 7)
      instance('box', '#8c978e', riverAtBridge + i, bridgeY + .79, side * 3.92, .2, .82, .2)
    const x = riverAtBridge + side * 14, bed = sampleLandscapeHeight(x, 0)
    for (const z of [-2.6, 2.6]) instance('box', '#92958a', x, (bed + bridgeY - .375) / 2, z, 2.1, bridgeY - .375 - bed + .2, 1.55)
  }
  // Embanked approaches share the bridge top at their final vertex.
  const approachPositions: number[] = [], approachColors: number[] = [], asphaltColor = new THREE.Color('#67706a')
  for (const [start, end] of [[290, riverAtBridge - bridgeHalfSpan], [riverAtBridge + bridgeHalfSpan, 700]]) {
    const count = Math.ceil((end! - start!) / 6)
    for (let i = 0; i < count; i++) {
      const x0 = THREE.MathUtils.lerp(start!, end!, i / count), x1 = THREE.MathUtils.lerp(start!, end!, (i + 1) / count)
      const height = (x: number) => {
        if (x < riverAtBridge - bridgeHalfSpan) return THREE.MathUtils.lerp(.31, bridgeY + .485,
          THREE.MathUtils.smoothstep(x, 290, riverAtBridge - bridgeHalfSpan))
        const d = Math.min(Math.abs(x - (riverAtBridge - bridgeHalfSpan)), Math.abs(x - (riverAtBridge + bridgeHalfSpan)))
        return THREE.MathUtils.lerp(bridgeY + .485, sampleLandscapeHeight(x, 0) + .31, THREE.MathUtils.smoothstep(d, 0, 25))
      }
      const a = new THREE.Vector3(x0, height(x0), -3.6), b = new THREE.Vector3(x0, height(x0), 3.6)
      const c = new THREE.Vector3(x1, height(x1), 3.6), d = new THREE.Vector3(x1, height(x1), -3.6)
      pushTriangle(approachPositions, approachColors, a, b, d, asphaltColor); pushTriangle(approachPositions, approachColors, b, c, d, asphaltColor)
      for (const side of [-1, 1]) {
        const top0 = new THREE.Vector3(x0, height(x0), side * 3.6), top1 = new THREE.Vector3(x1, height(x1), side * 3.6)
        const low0 = surfacePoint({ x: x0, z: side * 6.2 }, .025), low1 = surfacePoint({ x: x1, z: side * 6.2 }, .025)
        const earth = new THREE.Color('#878669')
        if (side > 0) { pushTriangle(approachPositions, approachColors, top0, low0, low1, earth); pushTriangle(approachPositions, approachColors, top0, low1, top1, earth) }
        else { pushTriangle(approachPositions, approachColors, top0, low1, low0, earth); pushTriangle(approachPositions, approachColors, top0, top1, low1, earth) }
      }
    }
  }
  addSurface('Road and supported river bridge approaches', approachPositions, approachColors, bankMaterial)
  const objectMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 })
  materials.add(objectMaterial)
  for (const [shape, entries] of batches) {
    const mesh = new THREE.InstancedMesh(shapes[shape], objectMaterial, entries.length)
    entries.forEach((entry, i) => { mesh.setMatrixAt(i, entry.matrix); mesh.setColorAt(i, entry.color) })
    mesh.name = `Countryside ${shape}`; mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); root.add(mesh)
  }
  root.userData.fieldCount = fieldPolygons.length
  root.userData.riverWaterLevel = WATER_Y
  root.userData.riverBridge = { x: riverAtBridge, z: 0, y: bridgeY }
  return { root, terrainMaterial, dispose() {
    if (disposed) return
    disposed = true; geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose())
    root.removeFromParent(); root.clear()
  } }
}
