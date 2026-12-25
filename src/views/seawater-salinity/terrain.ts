import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createSky, horizon } from './sky'
import { createVolumetricCloud } from './volumetric-cloud'
import {
  shapeStrait,
  straitCenter,
  riverHalfWidth,
  riverBedHeight,
  currentVisibility,
} from './coast-geometry'
import { createRiverSurface } from './river-surface'
import type { Conditions, Result } from './model'
import { createBayWater, loadNormalMap } from './ocean'

export type BayTerrain = ReturnType<typeof createTerrain>
interface SceneOptions {
  state: Result
  section: boolean
  panels: boolean
}
type Position2D = [number, number]
type AxisSection = [number, number, number]
type Viewport = { w: number; h: number; dpr: number }

const terrainAssets = '/geo-resources-folder/images/seawater-salinity/'

// The bay is a continuous, fully navigable 3D land-and-seabed mesh.
export function createTerrain(container: HTMLElement) {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  } catch {
    throw new Error('当前浏览器未能启动 WebGL 三维场景，请启用硬件加速并重新打开课件。')
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.03
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  renderer.setClearColor(0x032132, 0)
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none'
  renderer.domElement.setAttribute('aria-label', '海湾与外海三维地形')
  container.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  const seaFog = new THREE.Fog(horizon, 52, 168)
  scene.fog = seaFog
  const camera = new THREE.PerspectiveCamera(42, 1, 0.15, 4096)
  const viewCamera = camera.clone()
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.07
  controls.minDistance = 18
  controls.maxDistance = 70
  controls.maxPolarAngle = Math.PI * 0.465
  controls.minPolarAngle = 0.25
  controls.enablePan = true
  controls.panSpeed = 0.55
  controls.rotateSpeed = 0.48
  let sectionEnabled = false
  const homeTarget = new THREE.Vector3(1.5, 0.5, 1.4)
  let manualView = false,
    withCurrent = false,
    panels = true
  controls.addEventListener('start', () => {
    manualView = true
  })
  const homePosition = new THREE.Vector3(7.5, 30, 26)
  function resetView() {
    // Consume pending damped gestures before assigning an exact home camera.
    const damp = controls.enableDamping
    controls.enableDamping = false
    controls.update()
    manualView = false
    const showCurrent = withCurrent && !sectionEnabled
    const visibleWidth = panels
      ? Math.max(width * 0.38, width - Math.min(710, Math.max(600, width * 0.445 + 48)))
      : width
    const span = sectionEnabled ? 13.8 : showCurrent ? 16.5 : 10.2
    const d = clamp(
      (span * height) / Math.max(1, visibleWidth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))),
      sectionEnabled ? 34 : 30,
      66,
    )
    homeTarget.set(
      sectionEnabled ? 0 : showCurrent ? 5.9 : 1.3,
      0.5,
      sectionEnabled ? 0 : showCurrent ? 2.7 : 1.5,
    )
    controls.target.copy(homeTarget)
    camera.position
      .copy(sectionEnabled ? new THREE.Vector3(5.3, 18, 29) : homePosition)
      .normalize()
      .multiplyScalar(d)
      .add(controls.target)
    controls.update()
    controls.enableDamping = damp
  }
  scene.add(new THREE.HemisphereLight(0xcceeff, 0x405145, 1.65))
  const sun = new THREE.DirectionalLight(0xfff0d5, 2.7)
  sun.position.set(-17, 29, -13)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 19, bottom: -19, near: 1, far: 65 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.035
  scene.add(sun)
  const sky = createSky()
  scene.add(sky)
  const rim = new THREE.DirectionalLight(0x9ddbe8, 0.65)
  rim.position.set(12, 9, -15)
  scene.add(rim)

  const clamp = THREE.MathUtils.clamp
  const smooth = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
  }
  const fract = (x: number) => x - Math.floor(x)
  function hash(x: number, z: number) {
    return fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453123)
  }
  function noise(x: number, z: number) {
    const ix = Math.floor(x),
      iz = Math.floor(z),
      fx = x - ix,
      fz = z - iz
    const u = fx * fx * (3 - 2 * fx),
      v = fz * fz * (3 - 2 * fz)
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(hash(ix, iz), hash(ix + 1, iz), u),
      THREE.MathUtils.lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), u),
      v,
    )
  }
  function fbm(x: number, z: number) {
    let n = 0,
      a = 0.55
    for (let k = 0; k < 5; k++) {
      n += noise(x, z) * a
      x = x * 2.03 + 31.7
      z = z * 2.01 + 7.3
      a *= 0.5
    }
    return n
  }
  function ridge(x: number, z: number) {
    let n = 0,
      a = 0.6
    for (let k = 0; k < 4; k++) {
      n += (1 - Math.abs(noise(x, z) * 2 - 1)) * a
      x = x * 2.05 + 19
      z = z * 2.05 + 37
      a *= 0.48
    }
    return n
  }
  const g = (x: number, z: number, cx: number, cz: number, sx: number, sz: number) =>
    Math.exp(-((x - cx) ** 2 / (sx * sx) + (z - cz) ** 2 / (sz * sz)))
  const riverCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-9.2, 2.8, -8.5),
      new THREE.Vector3(-7.8, 2.24, -6.8),
      new THREE.Vector3(-8.55, 1.7, -5.3),
      new THREE.Vector3(-7.55, 1.18, -3.9),
      new THREE.Vector3(-8.1, 0.67, -2.45),
      new THREE.Vector3(-7.4, 0.23, -0.9),
      new THREE.Vector3(-6.2, 0.018, 0.25),
      new THREE.Vector3(-5.35, 0.012, 0.75),
    ],
    false,
    'catmullrom',
    0.35,
  )
  const riverPoints = riverCurve.getPoints(190)
  for (const p of riverPoints) p.y *= 0.66
  function riverAt(x: number, z: number, points = riverPoints) {
    let best = Infinity,
      water = 0,
      fraction = 0
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]!,
        b = points[i + 1]!,
        dx = b.x - a.x,
        dz = b.z - a.z
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1)
      const d = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2
      if (d < best) {
        best = d
        water = a.y + (b.y - a.y) * t
        fraction = (i + t) / (points.length - 1)
      }
    }
    return { distance: Math.sqrt(best), water, fraction }
  }
  function terrainHeight(x: number, z: number, river = true) {
    // Broad mountain masses, interrupted ridges and asymmetric promontories.
    const back = 5.7 * g(x, z, -5.5, -7.4, 8.7, 3.6) + 3.3 * g(x, z, 3.3, -6.7, 6.4, 2.65)
    const west = 4.4 * g(x, z, -10.7, -1.9, 4.2, 5.9) + 2.8 * g(x, z, -10.2, 4.0, 3.4, 3.65)
    const eastRear = 3.2 * g(x, z, 5.8, -5.2, 4.2, 2.5)
    const frontHeadland = 3.9 * g(x, z, 5.8, 9.8, 4.8, 2.6)
    const coastWarp = 0.12 * Math.sin(z * 1.9 + x * 0.9) + 0.09 * Math.cos(x * 2.3 - z)
    const south = 3.8 * g(x, z, -3, 13.7, 16, 5)
    const mass = back + west + eastRear + frontHeadland + south
    const rough = ridge(x * 0.29, z * 0.3) * 0.46 + fbm(x * 0.16, z * 0.16) * 0.25
    let h = -2.3 + mass * (0.73 + rough * 0.35) + coastWarp * smooth(0.2, 4, mass)
    h += (fbm(x * 3.6, z * 3.6) - 0.5) * 0.1 * smooth(0, 1, h)
    // Distinct sand shelf and gently varying submerged bathymetry.
    if (h < 0.35) h += 0.11 * Math.sin(x * 0.8 + z * 0.5) + 0.12 * (fbm(x * 1.4, z * 1.4) - 0.5)
    if (river && x > -14 && x < -2 && z > -12 && z < 4) {
      const r = riverAt(x, z),
        width = riverHalfWidth(r.fraction, 20) * 1.08
      const bed = riverBedHeight(r.water, r.fraction),
        bank = Math.max(0, r.distance - width)
      h = THREE.MathUtils.lerp(
        h,
        Math.min(h, bed + bank * bank * 0.7),
        1 - smooth(width + 1.8, width + 3.4, r.distance),
      )
    }
    return h
  }
  function stoneTexture(size: number) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法建立地形剖面纹理')
    const im = ctx.createImageData(size, size)
    for (let z = 0; z < size; z++)
      for (let x = 0; x < size; x++) {
        const i = (z * size + x) * 4
        const n = hash(x, z),
          m = noise(x / 11, z / 11),
          f = noise(x / 37, z / 37)
        let v = 105 + n * 60 + m * 45
        if (Math.abs(Math.sin(z * 0.13 + f * 5)) < 0.1) v *= 0.7
        im.data[i] = v
        im.data[i + 1] = v * 0.98
        im.data[i + 2] = v * 0.91
        im.data[i + 3] = 255
      }
    ctx.putImageData(im, 0, 0)
    const tex = new THREE.CanvasTexture(canvas)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(9, 4)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    return tex
  }
  const stoneTex = stoneTexture(256)
  function photoTexture(url: string) {
    const tex = new THREE.TextureLoader().load(url)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    tex.repeat.set(3.6, 2.7)
    return tex
  }
  const forestTex = photoTexture(terrainAssets + 'forest.jpg')
  const rockTex = photoTexture(terrainAssets + 'rock.jpg')
  const grassTex = photoTexture(terrainAssets + 'grass.jpg')
  const landGeo = new THREE.PlaneGeometry(24, 18, 288, 216)
  landGeo.rotateX(-Math.PI / 2)
  const lp = landGeo.getAttribute('position')
  for (let i = 0; i < lp.count; i++) lp.setY(i, terrainHeight(lp.getX(i), lp.getZ(i)))
  landGeo.computeVertexNormals()
  const originalLandHeight = Float32Array.from({ length: lp.count }, (_, i) => lp.getY(i))
  const landMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: forestTex,
    bumpMap: forestTex,
    bumpScale: 0.07,
    roughness: 0.97,
    metalness: 0,
    side: THREE.DoubleSide,
  })
  landMat.onBeforeCompile = (shader) => {
    shader.uniforms.forestPhoto = { value: forestTex }
    shader.uniforms.rockPhoto = { value: rockTex }
    shader.uniforms.grassPhoto = { value: grassTex }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLandPos; varying vec3 vLandNormal;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvLandPos = position; vLandNormal = normal;',
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nuniform sampler2D forestPhoto, rockPhoto, grassPhoto; varying vec3 vLandPos; varying vec3 vLandNormal;',
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec3 landN=normalize(vLandNormal); vec3 weights=pow(abs(landN),vec3(4.));weights/=max(.001,weights.x+weights.y+weights.z);
      vec3 forest=texture2D(forestPhoto,vLandPos.xz*.15).rgb;vec3 meadow=texture2D(grassPhoto,vLandPos.xz*.18).rgb;
      vec3 cliff=texture2D(rockPhoto,vLandPos.zy*.32).rgb*weights.x+texture2D(rockPhoto,vLandPos.xz*.32).rgb*weights.y+texture2D(rockPhoto,vLandPos.xy*.32).rgb*weights.z;
      float slope=1.-abs(landN.y),coverPatch=.5+.5*sin(vLandPos.x*.72+sin(vLandPos.z*.63));
      vec3 cover=mix(forest*1.18,meadow*.85,smoothstep(.55,.95,coverPatch)*.38);
      cover=mix(cover,cliff*.84,smoothstep(.38,.8,slope)*.82);
      float sandGrain=dot(texture2D(grassPhoto,vLandPos.xz*.7).rgb,vec3(.3,.5,.2));vec3 beach=mix(vec3(.46,.37,.24),vec3(.72,.63,.44),sandGrain*1.2);
      cover=mix(beach,cover,smoothstep(.16,.57,vLandPos.y));diffuseColor.rgb*=cover;
    `,
    )
  }
  landMat.customProgramCacheKey = () => 'photographic-terrain-triplanar-v1'
  const land = new THREE.Mesh(landGeo, landMat)
  land.receiveShadow = true
  land.castShadow = true
  scene.add(land)
  const naturalSurroundings = new THREE.Group()
  scene.add(naturalSurroundings)
  function outsideHeight(x: number, z: number) {
    // Reuse the identical inner grid, including the river cut, for both views.
    if (x >= -12 && x <= 12 && z >= -8.9 && z <= 9) return sampleSurface(x, z)
    const h = terrainHeight(x, z)
    const shore = -12 - smooth(12, 48, x) * (13 + 4 * Math.sin(x * 0.21) + 3 * Math.sin(x * 0.6))
    const north = smooth(shore + 3.1, shore - 3, z) * (1 - smooth(44, 76, x)),
      westBlend = smooth(-11.9, -18, x) * (1 - smooth(7, 17, z))
    const continent =
      2.2 +
      fbm(x * 0.08, z * 0.08) * 3.2 +
      ridge(x * 0.12, z * 0.13) * 2.5 +
      2.3 * g(x, z, -8, -24, 15, 10) +
      1.6 * g(x, z, 17, -28, 14, 12)
    return THREE.MathUtils.lerp(h, continent, Math.max(north, westBlend))
  }
  // One indexed surface for the entire natural landscape. The denser central
  // grid and coarser distant grid share vertices, so there are no tile seams.
  function axis(parts: AxisSection[]) {
    const out: number[] = []
    for (const [a, b, step] of parts) {
      const n = Math.round((b - a) / step)
      for (let i = 0; i < n; i++) out.push(a + ((b - a) * i) / n)
    }
    out.push(parts[parts.length - 1]![1])
    return out
  }
  const groundX = axis([
    [-80, -24, 2],
    [-24, -14, 0.5],
    [-14, 14, 1 / 12],
    [14, 24, 0.5],
    [24, 80, 2],
  ])
  const groundZ = axis([
    [-120, -20, 2],
    [-20, -11, 0.5],
    [-11, 11, 1 / 12],
    [11, 20, 0.5],
    [20, 40, 2],
  ])
  const columns = groundX.length,
    rows = groundZ.length
  const aroundGeo = new THREE.PlaneGeometry(1, 1, columns - 1, rows - 1)
  aroundGeo.rotateX(-Math.PI / 2)
  const ap = aroundGeo.getAttribute('position')
  for (let i = 0; i < ap.count; i++) {
    const x = groundX[i % columns]!,
      z = groundZ[Math.floor(i / columns)]!
    ap.setXYZ(i, x, outsideHeight(x, z), z)
  }
  const originalAroundHeight = Float32Array.from({ length: ap.count }, (_, i) => ap.getY(i))
  aroundGeo.computeVertexNormals()
  const surroundings = new THREE.Mesh(aroundGeo, landMat)
  surroundings.receiveShadow = true
  surroundings.castShadow = true
  naturalSurroundings.add(surroundings)
  function interval(values: number[], q: number) {
    let low = 0,
      high = values.length - 1
    while (high - low > 1) {
      const mid = (low + high) >> 1
      if (values[mid]! <= q) low = mid
      else high = mid
    }
    return Math.min(values.length - 2, low)
  }
  function sampleAroundSurface(x: number, z: number) {
    const ix = interval(groundX, x),
      iz = interval(groundZ, z),
      u = clamp((x - groundX[ix]!) / (groundX[ix + 1]! - groundX[ix]!), 0, 1),
      v = clamp((z - groundZ[iz]!) / (groundZ[iz + 1]! - groundZ[iz]!), 0, 1),
      k = iz * columns + ix
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(ap.getY(k), ap.getY(k + 1), u),
      THREE.MathUtils.lerp(ap.getY(k + columns), ap.getY(k + columns + 1), u),
      v,
    )
  }
  function sampleGround(x: number, z: number) {
    return sectionEnabled ? sampleSurface(x, z) : sampleAroundSurface(x, z)
  }
  const baseBottom = -3.65,
    sides = new THREE.Group()
  scene.add(sides)
  function sampleSurface(x: number, z: number) {
    const fx = clamp(((x + 12) / 24) * 288, 0, 288),
      fz = clamp(((z + 9) / 18) * 216, 0, 216),
      ix = Math.min(287, Math.floor(fx)),
      iz = Math.min(215, Math.floor(fz)),
      u = fx - ix,
      v = fz - iz,
      k = iz * 289 + ix
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(lp.getY(k), lp.getY(k + 1), u),
      THREE.MathUtils.lerp(lp.getY(k + 289), lp.getY(k + 290), u),
      v,
    )
  }
  const sideMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    vertexColors: true,
    roughness: 1,
    bumpMap: stoneTex,
    bumpScale: 0.13,
    side: THREE.DoubleSide,
  })
  function edgeWall(a: Position2D, b: Position2D, segments: number) {
    const verts: number[] = [],
      uv: number[] = [],
      col: number[] = [],
      indices: number[] = []
    for (let i = 0; i <= segments; i++) {
      const u = i / segments,
        x = a[0] + (b[0] - a[0]) * u,
        z = a[1] + (b[1] - a[1]) * u,
        y = sampleSurface(x, z)
      for (let row = 0; row <= 12; row++) {
        const v = row / 12,
          yy = baseBottom + (y - baseBottom) * v
        verts.push(x, yy, z)
        uv.push(u, v)
        const c = new THREE.Color('#82745e')
          .lerp(new THREE.Color('#b7a381'), v)
          .multiplyScalar(0.8 + 0.2 * noise(x * 3 + yy, z * 2 - yy * 5))
        col.push(c.r, c.g, c.b)
      }
      if (i < segments)
        for (let row = 0; row < 12; row++) {
          const k = i * 13 + row
          indices.push(k, k + 13, k + 1, k + 1, k + 13, k + 14)
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const wall = new THREE.Mesh(geo, sideMat)
    wall.receiveShadow = true
    sides.add(wall)
  }
  // Match every boundary vertex to the corresponding top-grid vertex exactly.
  edgeWall([-12, 9], [12, 9], 288)
  edgeWall([12, 9], [12, -9], 216)
  edgeWall([12, -9], [-12, -9], 288)
  edgeWall([-12, -9], [-12, 9], 216)
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(24.03, 0.16, 18.03),
    new THREE.MeshStandardMaterial({ color: 0x3a443c, roughness: 0.86 }),
  )
  plinth.position.y = baseBottom - 0.08
  plinth.receiveShadow = true
  scene.add(plinth)

  // One Water instance, two horizontal geometries, a shared normal map.
  const normalMap = loadNormalMap(renderer)
  const waterUniforms = { time: { value: 0 }, section: { value: 0 } }
  const waterGeo = new THREE.PlaneGeometry(24, 18, 192, 144)
  const wp = waterGeo.getAttribute('position'),
    depths = new Float32Array(wp.count)
  waterGeo.setAttribute('bedDepth', new THREE.BufferAttribute(depths, 1))
  const openOceanGeo = new THREE.PlaneGeometry(240, 240, 360, 360)
  const op = openOceanGeo.getAttribute('position'),
    oceanDepth = new Float32Array(op.count)
  // 近岸保留密集采样，向外逐渐拉开网格，将海面延至实际视线的尽头。
  function oceanAxis(value: number) {
    const fraction = Math.max(0, (Math.abs(value) - 45) / 75)
    return value + Math.sign(value) * 1800 * fraction ** 4
  }
  for (let i = 0; i < op.count; i++) {
    const x = oceanAxis(op.getX(i))
    const z = -oceanAxis(op.getY(i))
    op.setXY(i, x, -z)
    oceanDepth[i] = Math.abs(x) < 80 && z < 40 ? Math.max(0, -sampleAroundSurface(x, z)) : 9
  }
  // Natural mode uses ONE uninterrupted water mesh. The cutaway plane is hidden.
  openOceanGeo.setAttribute('bedDepth', new THREE.BufferAttribute(oceanDepth, 1))
  const ocean = createBayWater(openOceanGeo, normalMap, sun.position.clone().normalize())
  const water = ocean.water
  scene.add(water)
  const cutaway = new THREE.Group()
  scene.add(cutaway)
  const sectionMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: waterUniforms,
    vertexShader: `varying vec3 vPos;void main(){vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float time;varying vec3 vPos;void main(){float d=clamp(-vPos.y/3.,0.,1.);float bands=sin(vPos.x*3.1+vPos.z*4.2+vPos.y*2.1+time*.3)*.025;vec3 c=mix(vec3(.08,.51,.56),vec3(.005,.16,.23),d);c+=bands;gl_FragColor=vec4(c,.38+d*.12);}`,
  })
  function waterWall(a: Position2D, b: Position2D, count: number) {
    const p: number[] = [],
      ix: number[] = []
    for (let i = 0; i <= count; i++) {
      const u = i / count,
        x = a[0] + (b[0] - a[0]) * u,
        z = a[1] + (b[1] - a[1]) * u,
        h = Math.min(0.025, sampleSurface(x, z))
      p.push(x, h, z, x, 0.025, z)
      if (i < count) {
        const k = i * 2
        ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    geo.setIndex(ix)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, sectionMat)
    mesh.renderOrder = 6
    cutaway.add(mesh)
  }
  waterWall([-12, 9], [12, 9], 288)
  waterWall([12, 9], [12, -9], 216)
  waterWall([12, -9], [-12, -9], 288)
  waterWall([-12, -9], [-12, 9], 216)
  // River surfaces share the cut bed and dissolve into the receiving water.
  const riverSystem = createRiverSurface(
    scene,
    riverPoints,
    normalMap,
    sun.position.clone().normalize(),
    sampleGround,
  )
  const currentCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(17.5, 0, 3.3),
    new THREE.Vector3(13.7, 0, 2.7),
    new THREE.Vector3(11.9, 0, 2.7),
    new THREE.Vector3(8.8, 0, 2.5),
    new THREE.Vector3(6, 0, 1.85),
    new THREE.Vector3(2.8, 0, 2.0),
    new THREE.Vector3(-2.8, 0, 3.3),
  ])
  function makeCurrentGeometry(curve: THREE.CatmullRomCurve3, bandWidth = 4.1) {
    const currentV: number[] = [],
      currentUV: number[] = [],
      currentI: number[] = [],
      currentCenters: number[] = []
    for (let i = 0; i <= 128; i++) {
      const u = i / 128,
        p = curve.getPoint(u),
        d = curve.getTangent(u)
      for (let j = 0; j <= 8; j++) {
        const v = j / 8,
          side = (v - 0.5) * bandWidth
        currentV.push(p.x + d.z * side, 0, p.z - d.x * side)
        currentCenters.push(p.x, 0, p.z)
        currentUV.push(u, v)
      }
      if (i < 128)
        for (let j = 0; j < 8; j++) {
          const k = i * 9 + j
          currentI.push(k, k + 9, k + 1, k + 1, k + 9, k + 10)
        }
    }
    const currentGeo = new THREE.BufferGeometry()
    currentGeo.setAttribute('position', new THREE.Float32BufferAttribute(currentV, 3))
    currentGeo.setAttribute('uv', new THREE.Float32BufferAttribute(currentUV, 2))
    currentGeo.setIndex(currentI)
    currentGeo.computeVertexNormals()
    currentGeo.setAttribute('flowCenter', new THREE.Float32BufferAttribute(currentCenters, 3))
    return currentGeo
  }
  const currentGeo = makeCurrentGeometry(currentCurve)
  const offshoreCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(52, 0, -3),
    new THREE.Vector3(35, 0, -2.8),
    new THREE.Vector3(23, 0, -1.4),
    new THREE.Vector3(19.2, 0, 1),
    new THREE.Vector3(19, 0, 5),
    new THREE.Vector3(20, 0, 12),
    new THREE.Vector3(29, 0, 20),
    new THREE.Vector3(47, 0, 25),
  ])
  const currentUniforms = {
    section: waterUniforms.section,
    time: waterUniforms.time,
    widthFactor: { value: 1 },
    deep: { value: new THREE.Vector3(0, 0.255, 0.678) },
    mid: { value: new THREE.Vector3(0, 0.643, 0.937) },
    foam: { value: new THREE.Vector3(0.545, 0.929, 1) },
    amount: { value: 0 },
  }
  const currentMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: currentUniforms,
    vertexShader: `uniform float widthFactor;attribute vec3 flowCenter;varying vec2 vUv;varying float vX;
      void main(){vUv=uv;vec3 p=mix(flowCenter,position,widthFactor);vX=p.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float time,section;uniform vec3 deep,mid,foam;uniform float amount;varying vec2 vUv;varying float vX;
      const float TAU=6.2831853;
      float stream(float u,float lane,float q,float center,float width,float start,float end,float strength){float progress=clamp((u-start)/(end-start),0.,1.);float swell=pow(max(0.,sin(3.14159*progress)),.68);float thickness=width*(.24+.76*swell);float edge=.035*sin(TAU*5.*q+lane*3.)+.025*sin(TAU*11.*q-lane*6.);float transverse=exp(-.5*pow((lane-center-edge)/max(.025,thickness),2.));return transverse*smoothstep(start,start+.16,u)*(1.-smoothstep(end-.22,end,u))*strength;}
      void main(){if(section>.5 && vX>12.) discard; float u=vUv.x,v=(vUv.y-.5)*3.4,phase=time*.075,q=u-phase;float center=.19*sin(TAU*1.2*u)+.1*sin(TAU*2.5*u+.8)+.035*sin(TAU*(4.*u-phase));float lane=v-center,sx=q,sy=lane;
        for(int i=0;i<5;i++){float f=float(i),c=.13+f*.193,bank=sin(f*2.3)*.46,spin=sin(f*3.7+1.)*1.9;float dx=mod(sx-c+.5,1.)-.5,dy=sy-bank;vec2 n=vec2(dx/.105,dy/.72);float a=spin*exp(-dot(n,n)*1.25),ca=cos(a),sa=sin(a);vec2 rot=vec2(n.x*ca-n.y*sa,n.x*sa+n.y*ca);sx+=(rot.x-n.x)*.105;sy+=(rot.y-n.y)*.72;}
        float density=0.;for(int i=0;i<7;i++){float f=float(i);density+=sin(TAU*(2.+f*1.47)*sx+(1.+f*.41)*sy+f*2.7)/(2.+f);}density*=.32;
        float folds=8.*sy+1.4*sin(TAU*3.*sx)+.7*sin(TAU*7.*sx+2.*sy),irregular=sin(folds)+.25*sin(2.7*folds+TAU*4.*sx);float ridge=exp(-irregular*irregular/.12),detail=exp(-pow(sin(39.*sy+2.8*sin(TAU*5.*sx-1.6*sy)),2.)/.05),glints=.5+.5*sin(TAU*8.*sx+2.4*sy);float foamValue=clamp((.92*ridge+.18*detail)*(.45+.55*glints)*(.9+1.1*density),0.,1.);
        float width=(.29+.11*pow(sin(TAU*1.65*u),2.)+.11*exp(-pow((u-.52)/.19,2.)))*(1.+.12*sin(TAU*(3.*u-phase)));float left=-.7*pow(sin(3.14159*clamp((u-.06)/.91,0.,1.)),2.),right=.77*pow(sin(3.14159*clamp((u+.12)/1.02,0.,1.)),2.),loose=1.04*exp(-pow((u-.68)/.17,2.))-.1;
        float a=stream(u,lane,q,0.,width,-.075,1.04,.92),b=stream(u,lane,q,left,.18+.055*pow(sin(TAU*u),2.),.04,.97,.72),c=stream(u,lane,q,right,.16+.06*pow(sin(TAU*u+.8),2.),-.12,.9,.65),d=stream(u,lane,q,loose,.085,.3,1.1,.5);float envelope=1.-(1.-a)*(1.-b)*(1.-c)*(1.-d);envelope*=clamp(.82+density*.7+.08*sin(TAU*9.*sx-5.*sy),.42,1.)+.14*envelope;
        float nx=0.,ny=0.,height=0.;for(int i=0;i<24;i++){float f=float(i),af=3.+mod(f*2.71,19.),cf=4.+mod(f*7.13,34.),w=TAU*af*sx+cf*sy+f*1.83,amp=inversesqrt(af*af+cf*cf);nx+=cos(w)*(TAU*af/11.)*amp;ny+=cos(w)*(cf/3.2)*amp;height+=sin(w)*amp;}nx*=3.8;ny*=3.8;float reflection=clamp((.3*nx-.35*ny+.86)/sqrt(nx*nx+ny*ny+1.),0.,1.),specular=pow(reflection,16.),rough=clamp(.4+height*1.1+density*.55,0.,1.),shine=clamp(specular*1.15+foamValue*.22,0.,.95);vec3 rgb=mix(mix(deep,mid,rough),foam,shine);float alpha=envelope*(.39+.14*rough+.32*shine)*(1.+.3*a*a)+.3*a*a*envelope;alpha*=smoothstep(0.,.06,u)*(1.-smoothstep(.93,1.,u));gl_FragColor=vec4(rgb,clamp(alpha*amount*.85,0.,.9));}`,
  })
  const currentBand = new THREE.Mesh(currentGeo, currentMat)
  currentBand.position.set(0, 0.08, 0)
  currentBand.renderOrder = 4
  scene.add(currentBand)
  const offshoreUniforms = { ...currentUniforms, widthFactor: { value: 1 }, amount: { value: 0 } }
  const offshoreMaterial = currentMat.clone()
  offshoreMaterial.uniforms = offshoreUniforms
  const offshoreBand = new THREE.Mesh(makeCurrentGeometry(offshoreCurve, 4.2), offshoreMaterial)
  offshoreBand.renderOrder = 4
  scene.add(offshoreBand)

  const marker = new THREE.Group()
  marker.position.set(-2, 0.1, 3)
  scene.add(marker)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x50ffe0, transparent: true, opacity: 0.9 })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.024, 8, 48), ringMat)
  ring.rotation.x = -Math.PI / 2
  marker.add(ring)
  const markerDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xeefff9 }),
  )
  markerDot.position.y = 0.05
  marker.add(markerDot)
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.012, 8, 48), ringMat.clone())
  outerRing.rotation.x = -Math.PI / 2
  marker.add(outerRing)

  const vaporGeo = new THREE.BufferGeometry(),
    vaporPos = new Float32Array(200 * 3)
  vaporGeo.setAttribute('position', new THREE.BufferAttribute(vaporPos, 3).setUsage(THREE.DynamicDrawUsage))
  const vapor = new THREE.Points(
    vaporGeo,
    new THREE.PointsMaterial({
      color: 0xffd1a1,
      size: 0.055,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  vapor.frustumCulled = false
  scene.add(vapor)

  const rainCount = 500,
    rainPos = new Float32Array(rainCount * 6),
    rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage))
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xcbeeff,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  })
  const rain = new THREE.LineSegments(rainGeo, rainMat)
  rain.frustumCulled = false
  scene.add(rain)
  const volumetricCloud = createVolumetricCloud()
  scene.add(volumetricCloud.mesh)

  const iceGroup = new THREE.Group()
  const icePhases: number[] = []
  scene.add(iceGroup)
  const iceMaterial = new THREE.MeshStandardMaterial({
    color: 0xd7f8ff,
    roughness: 0.4,
    metalness: 0.03,
    transparent: true,
    opacity: 0.95,
  })
  for (let i = 0; i < 100; i++) {
    const shape = new THREE.Shape(),
      n = 5 + (i % 3),
      size = 0.32 + hash(i, 81) * 0.47
    for (let j = 0; j < n; j++) {
      const angle = (j / n) * Math.PI * 2,
        r = size * (0.75 + hash(i * 7 + j, 82) * 0.45)
      const x = Math.cos(angle) * r,
        y = Math.sin(angle) * r
      j === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)
    }
    shape.closePath()
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.035,
      bevelEnabled: true,
      bevelSize: 0.018,
      bevelThickness: 0.012,
      bevelSegments: 1,
      steps: 1,
    })
    geo.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(geo, iceMaterial)
    mesh.position.set(-5.9 + hash(i, 83) * 11.5, 0.075, -0.7 + hash(i, 84) * 7.0)
    mesh.rotation.y = hash(i, 85) * 6.28
    icePhases.push(hash(i, 86) * Math.PI * 2)
    iceGroup.add(mesh)
  }
  const anchor = {
    river: new THREE.Vector3(-6, 0.3, 0.5),
    evap: new THREE.Vector3(0.5, 2.7, -0.7),
    exchange: new THREE.Vector3(9.8, 0.3, 2.8),
    observation: new THREE.Vector3(-2, 0.2, 3),
    evapBase: new THREE.Vector3(0.3, 0.2, -0.5),
    evapTop: new THREE.Vector3(0.3, 3.0, -0.5),
    exchangeIn: new THREE.Vector3(12, 0.2, 2.65),
    exchangeOut: new THREE.Vector3(6, 0.2, 2.2),
    river0: new THREE.Vector3(),
    riverUp0: new THREE.Vector3(),
    riverOut0: new THREE.Vector3(),
    strait: new THREE.Vector3(8.5, 0.3, straitCenter(8.5)),
    offshoreIn: new THREE.Vector3(20, 0.2, -0.8),
    offshoreMid: new THREE.Vector3(19, 0.2, 4.5),
    offshoreOut: new THREE.Vector3(19.7, 0.2, 11),
  }
  const anchors = new Map(Object.entries(anchor))
  const projected = new THREE.Vector3()
  let width = 1,
    height = 1,
    lastOpening = -1,
    lastLevel = NaN,
    pendingSize: Viewport | null = null,
    activeDpr = Math.min(window.devicePixelRatio || 1, 1.75)
  function resize() {
    const w = Math.round(container.clientWidth),
      h = Math.round(container.clientHeight),
      dpr = Math.min(window.devicePixelRatio || 1, 1.75)
    if (w < 2 || h < 2) return
    if (w !== width || h !== height || dpr !== activeDpr) pendingSize = { w, h, dpr }
  }
  function applyResize() {
    if (!pendingSize) return
    const s = pendingSize
    pendingSize = null
    if (s.w === width && s.h === height && s.dpr === activeDpr) return
    width = s.w
    height = s.h
    if (s.dpr !== activeDpr) {
      activeDpr = s.dpr
      renderer.setPixelRatio(activeDpr)
    }
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    if (!manualView) resetView()
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(container)
  resize()
  applyResize()
  // 只修正渲染相机，保持用户设定的环绕角度。贴近陆地时避开山脊，
  // 转回外海后可以自然恢复原来的低视角。
  function syncViewCamera() {
    viewCamera.copy(camera, false)
    const eye = viewCamera.position
    const target = controls.target
    if (!sectionEnabled) {
      const dx = eye.x - target.x, dz = eye.z - target.z
      let floor = 1.1
      for (let i = 12; i <= 50; i++) {
        const f = i / 50
        const elevation = sampleAroundSurface(target.x + dx * f, target.z + dz * f)
        floor = Math.max(floor, target.y + (elevation + 0.75 - target.y) / f)
      }
      if (eye.y < floor) {
        eye.y = floor
        viewCamera.lookAt(target)
      }
    }
    viewCamera.updateMatrixWorld()
  }
  function occluded(point: THREE.Vector3) {
    const eye = viewCamera.position
    const dx = point.x - eye.x,
      dy = point.y - eye.y,
      dz = point.z - eye.z
    const steps = Math.min(180, Math.max(30, Math.ceil(Math.hypot(dx, dz) / 0.22)))
    for (let i = 1; i < steps; i++) {
      const f = i / steps,
        x = eye.x + dx * f,
        z = eye.z + dz * f,
        y = eye.y + dy * f
      const core = x >= -12 && x <= 12 && z >= -9 && z <= 9
      if (sectionEnabled && !core) continue
      const bed = sampleGround(x, z)
      if (bed > y + 0.045) return true
    }
    return false
  }
  function project(name: string) {
    const point = anchors.get(name)
    if (!point || (sectionEnabled && (name.startsWith('offshore') || name === 'exchange')))
      return { x: 0, y: 0, visible: false }
    projected.copy(point).project(viewCamera)
    return {
      x: (projected.x * 0.5 + 0.5) * width,
      y: (-projected.y * 0.5 + 0.5) * height,
      visible:
        projected.z > -1 &&
        projected.z < 1 &&
        Math.abs(projected.x) < 1.2 &&
        Math.abs(projected.y) < 1.2 &&
        !occluded(point),
    }
  }
  function setSection(value: boolean) {
    const changed = sectionEnabled !== !!value
    sectionEnabled = !!value
    land.visible = cutaway.visible = sides.visible = plinth.visible = sectionEnabled
    naturalSurroundings.visible = sky.visible = !sectionEnabled
    water.geometry = sectionEnabled ? waterGeo : openOceanGeo
    renderer.shadowMap.needsUpdate = true
    scene.background = sectionEnabled ? new THREE.Color(0x032132) : null
    scene.fog = sectionEnabled ? null : seaFog
    waterUniforms.section.value = sectionEnabled ? 1 : 0
    if (changed) resetView()
  }
  function zoom(delta: number) {
    manualView = true
    const offset = camera.position
      .clone()
      .sub(controls.target)
      .multiplyScalar(Math.exp(-delta * 1.2))
    offset.setLength(clamp(offset.length(), controls.minDistance, controls.maxDistance))
    camera.position.copy(controls.target).add(offset)
    controls.update()
  }
  let vaporTravel = 0, lastTime = 0
  function update(timeSeconds: number, params: Conditions, opts: SceneOptions) {
    const dt = Math.max(0, timeSeconds - lastTime)
    lastTime = timeSeconds
    if (params.evap > 0) vaporTravel += dt * (0.18 + params.evap * 0.006)
    // Resize the drawing buffer immediately before its next render, never in RO.
    if (Math.min(window.devicePixelRatio || 1, 1.75) !== activeDpr) resize()
    applyResize()
    const sectionChanged = opts.section !== sectionEnabled
    const showCurrent = params.current !== 'none'
    const reframe = showCurrent !== withCurrent || opts.panels !== panels
    withCurrent = showCurrent
    panels = opts.panels
    if (sectionChanged) setSection(opts.section)
    else if (reframe && !manualView) resetView()
    const t = timeSeconds
    waterUniforms.time.value = sky.material.uniforms.time!.value = t
    // Exaggerated vertical scale makes changes in the mixed-water reservoir visible.
    const waterRatio = opts.state.waterRatio
    const level = clamp((waterRatio - 1) * 0.8, -0.12, 0.12)
    marker.position.y = level + 0.1
    anchor.observation.y = level + 0.2
    anchor.evap.y = level + 1.8 + 4 * Math.sqrt(clamp(params.evap / 20, 0, 1))
    anchor.evapBase.y = level + 0.2
    anchor.evapTop.y = level + 1.8 + 4 * Math.sqrt(clamp(params.evap / 20, 0, 1))
    anchor.exchangeIn.y = anchor.exchangeOut.y = level + 0.2
    offshoreBand.position.y = currentBand.position.y = level + 0.075
    const opening = clamp(params.opening / 100, 0, 1),
      flow = params.river
    const openingChanged = opening !== lastOpening
    if (openingChanged) {
      renderer.shadowMap.needsUpdate = true
      for (let i = 0; i < lp.count; i++) {
        const x = lp.getX(i),
          z = lp.getZ(i)
        lp.setY(i, shapeStrait(x, z, originalLandHeight[i]!, opening))
      }
      lp.needsUpdate = true
      landGeo.computeVertexNormals()
      // Carry the same natural ridge through the domain edge, then taper it
      // into the existing offshore bed; reopening restores the original bed.
      for (let i = 0; i < ap.count; i++) {
        const x = ap.getX(i),
          z = ap.getZ(i)
        ap.setY(i, shapeStrait(x, z, originalAroundHeight[i]!, opening))
      }
      ap.needsUpdate = true
      aroundGeo.computeVertexNormals()
      for (const wall of sides.children) {
        if (!(wall instanceof THREE.Mesh)) continue
        const pos = wall.geometry.getAttribute('position')
        for (let i = 0; i < pos.count; i++) {
          const row = i % 13,
            top = sampleSurface(pos.getX(i), pos.getZ(i))
          pos.setY(i, baseBottom + ((top - baseBottom) * row) / 12)
        }
        pos.needsUpdate = true
        wall.geometry.computeVertexNormals()
      }
      for (let i = 0; i < wp.count; i++) depths[i] = Math.max(0, -sampleSurface(wp.getX(i), -wp.getY(i)))
      waterGeo.getAttribute('bedDepth').needsUpdate = true
      for (let i = 0; i < op.count; i++) {
        const x = op.getX(i),
          z = -op.getY(i)
        if (x >= 2.5 && x <= 17 && z >= -8.5 && z <= 14)
          oceanDepth[i] = Math.max(0, -sampleAroundSurface(x, z))
      }
      openOceanGeo.getAttribute('bedDepth').needsUpdate = true
      lastOpening = opening
    }
    if (openingChanged || Math.abs(level - lastLevel) > 0.0001 || !Number.isFinite(lastLevel)) {
      for (const wall of cutaway.children) {
        if (!(wall instanceof THREE.Mesh)) continue
        const pos = wall.geometry.getAttribute('position')
        for (let i = 0; i < pos.count; i++)
          pos.setY(
            i,
            i % 2 ? 0.025 + level : Math.min(sampleSurface(pos.getX(i), pos.getZ(i)), 0.025 + level),
          )
        pos.needsUpdate = true
      }
    }
    riverSystem.update(t, flow, level)
    lastLevel = level
    const { mouthIndex, mouth } = riverSystem
    const up = riverPoints[Math.max(0, mouthIndex - 32)]!
    const before = riverPoints[Math.max(0, mouthIndex - 8)]!
    const direction = mouth.clone().sub(before).setY(0).normalize()
    anchor.river0.copy(mouth).y += 0.13
    anchor.riverUp0.copy(up)
    anchor.riverUp0.y = Math.max(level + 0.12, up.y + 0.1)
    anchor.riverOut0.copy(mouth).addScaledVector(direction, 0.1).y = level + 0.16
    anchor.river.copy(mouth).y += 0.15
    const visibility = currentVisibility(opening, params.current !== 'none')
    offshoreUniforms.amount.value = visibility.offshore
    offshoreBand.visible = !sectionEnabled && visibility.offshore > 0
    currentBand.visible = visibility.exchange > 0
    anchor.strait.y = Math.max(level, sampleGround(8.5, straitCenter(8.5))) + 0.25
    anchor.offshoreIn.y = anchor.offshoreMid.y = anchor.offshoreOut.y = level + 0.2
    anchor.exchange.set(
      params.current !== 'none' ? 19 : 9.8,
      level + 0.3,
      params.current !== 'none' ? 4.2 : 2.8,
    )
    currentUniforms.amount.value = visibility.exchange
    currentUniforms.widthFactor.value = 0.25 + 0.6 * Math.sqrt(opening)
    if (params.current === 'warm') {
      currentUniforms.deep.value.set(199 / 255, 58 / 255, 2 / 255)
      currentUniforms.mid.value.set(1, 132 / 255, 8 / 255)
      currentUniforms.foam.value.set(1, 222 / 255, 123 / 255)
    } else {
      currentUniforms.deep.value.set(0, 65 / 255, 173 / 255)
      currentUniforms.mid.value.set(0, 164 / 255, 239 / 255)
      currentUniforms.foam.value.set(139 / 255, 237 / 255, 1)
    }
    vapor.visible = params.evap > 0
    if (vapor.visible) {
      const n = Math.min(200, Math.round(params.evap * 10))
      vaporGeo.setDrawRange(0, n)
      for (let i = 0; i < n; i++) {
        const rise = fract(hash(i, 111) + vaporTravel)
        vaporPos[i * 3] = -1.5 + hash(i, 112) * 4 + Math.sin(t * 0.4 + i) * rise * 0.15
        vaporPos[i * 3 + 1] = level + 0.12 + rise * 2.3
        vaporPos[i * 3 + 2] = -1.8 + hash(i, 113) * 2
      }
      vaporGeo.getAttribute('position').needsUpdate = true
    }
    const rainAmount = params.rain
    rain.visible = rainAmount > 0
    volumetricCloud.update(t, rainAmount)
    if (rainAmount > 0) {
      const n = Math.min(rainCount, Math.round(rainAmount * 23 + 20))
      rainGeo.setDrawRange(0, n * 2)
      for (let i = 0; i < n; i++) {
        const x = -6.7 + hash(i, 91) * 4.9,
          z = -4.8 + hash(i, 92) * 3.6,
          yy = 5.65 - fract(hash(i, 93) + t * 0.55) * 4.6
        const floor = Math.max(0.08, terrainHeight(x, z, false))
        rainPos[i * 6] = x
        rainPos[i * 6 + 1] = Math.max(yy, floor)
        rainPos[i * 6 + 2] = z
        rainPos[i * 6 + 3] = x - 0.035
        rainPos[i * 6 + 4] = Math.max(yy - 0.24, floor)
        rainPos[i * 6 + 5] = z + 0.025
      }
      rainGeo.getAttribute('position').needsUpdate = true
    }
    iceGroup.visible = params.ice === 'melt' || (params.ice === 'freeze' && params.iceRate > 0)
    if (iceGroup.visible)
      iceGroup.children.forEach((mesh, i) => {
        const rate = clamp(params.iceRate / 20, 0, 1)
        const amount = params.ice === 'freeze' ? rate : 1 - rate,
          scale = Math.sqrt(amount) * 1.8
        mesh.visible = amount > 0.0001 && sampleGround(mesh.position.x, mesh.position.z) < level - 0.23
        mesh.position.y = level + 0.075 + Math.sin(t + icePhases[i]!) * 0.018
        mesh.rotation.z = Math.sin(t * 0.6 + i) * 0.015
        mesh.scale.setScalar(scale)
      })
    const pulse = 1 + 0.13 * Math.sin(t * 2)
    outerRing.scale.setScalar(pulse)
    outerRing.material.opacity = 0.45 + Math.sin(t * 2) * 0.15
    ocean.update(t, level, sectionEnabled, openingChanged || sectionChanged)
    controls.update()
    syncViewCamera()
    renderer.render(scene, viewCamera)
  }
  setSection(false)
  return {
    update,
    resetView,
    zoom,
    project,
    dispose() {
      resizeObserver.disconnect()
      controls.dispose()
      volumetricCloud.dispose()
      ocean.dispose()
      sun.shadow.dispose()
      const geometries = new Set<THREE.BufferGeometry>([waterGeo, openOceanGeo])
      const materials = new Set<THREE.Material>()
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points)) return
        geometries.add(o.geometry)
        if (o.material) {
          const list = Array.isArray(o.material) ? o.material : [o.material]
          for (const m of list) materials.add(m)
        }
      })
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) material.dispose()
      for (const tex of [normalMap, stoneTex, forestTex, rockTex, grassTex]) tex.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
