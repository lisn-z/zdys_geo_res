import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { MAX_DISTANCE, SITE_A, SITE_B, clampDistance, rentAt, surfaceRent, type Site, type TransportLevel } from './model'

const HEIGHT_SCALE = 0.085
const CENTER_RENT = rentAt(0)
const RADIAL_SEGMENTS = 84
const ANGULAR_SEGMENTS = 128
const ramp = ['#17608f', '#289fae', '#59c2a2', '#c8d76e', '#f4d66c', '#ef9c51', '#c9553c'].map(value => new THREE.Color(value))

export interface DemoSurfaceLabel {
  id: 'center' | Site
  text: string
  x: number
  y: number
  visible: boolean
}

function lineGeometry(vertices: number[]) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  return geometry
}

/** A constant-distance ring follows the actual surface, including the raised
 * transport corridor. At the centre a small cross replaces the zero-radius ring. */
export function buildDemoDistanceRingPositions(distance: number, level: TransportLevel) {
  const radius = clampDistance(distance)
  if (radius === 0) {
    const height = surfaceRent(0, 0, level) * HEIGHT_SCALE + 0.07
    return new Float32Array([-0.16, height, 0, 0.16, height, 0, 0, height, -0.16, 0, height, 0.16])
  }
  const positions = new Float32Array(ANGULAR_SEGMENTS * 6)
  for (let segment = 0; segment < ANGULAR_SEGMENTS; segment += 1) {
    for (let end = 0; end < 2; end += 1) {
      const angle = (segment + end) / ANGULAR_SEGMENTS * Math.PI * 2
      const x = radius * Math.cos(angle), z = radius * Math.sin(angle)
      const offset = segment * 6 + end * 3
      positions[offset] = x
      positions[offset + 1] = surfaceRent(x, z, level) * HEIGHT_SCALE + 0.07
      positions[offset + 2] = z
    }
  }
  return positions
}

/** Uses the same bid model as the comparison bars. Heights are a display scale,
 * while the colour ramp and every contour refer to the unscaled rent value. */
export function buildDemoSurfaceGeometry(level: TransportLevel) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const color = new THREE.Color()
  for (let r = 0; r <= RADIAL_SEGMENTS; r += 1) {
    for (let a = 0; a <= ANGULAR_SEGMENTS; a += 1) {
      const angle = a / ANGULAR_SEGMENTS * Math.PI * 2
      const x = r / RADIAL_SEGMENTS * MAX_DISTANCE * Math.cos(angle)
      const z = r / RADIAL_SEGMENTS * MAX_DISTANCE * Math.sin(angle)
      const rent = surfaceRent(x, z, level)
      const step = THREE.MathUtils.clamp(rent / CENTER_RENT, 0, 1) * (ramp.length - 1)
      const index = Math.min(Math.floor(step), ramp.length - 2)
      color.copy(ramp[index]!).lerp(ramp[index + 1]!, step - index)
      positions.push(x, rent * HEIGHT_SCALE, z)
      colors.push(color.r, color.g, color.b)
      if (r < RADIAL_SEGMENTS && a < ANGULAR_SEGMENTS) {
        const i = r * (ANGULAR_SEGMENTS + 1) + a
        indices.push(i, i + 1, i + ANGULAR_SEGMENTS + 1, i + 1, i + ANGULAR_SEGMENTS + 2, i + ANGULAR_SEGMENTS + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

function buildContours(geometry: THREE.BufferGeometry) {
  const positions = geometry.getAttribute('position')
  const indices = geometry.getIndex()!
  const vertices: number[] = []
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < indices.count; i += 3) {
    for (let k = 0; k < 3; k += 1) corners[k]!.fromBufferAttribute(positions, indices.getX(i + k))
    const min = Math.min(...corners.map(point => point.y / HEIGHT_SCALE))
    const max = Math.max(...corners.map(point => point.y / HEIGHT_SCALE))
    for (let rent = Math.max(5, Math.ceil(min / 5) * 5); rent < max; rent += 5) {
      const y = rent * HEIGHT_SCALE
      const crossings: THREE.Vector3[] = []
      for (let edge = 0; edge < 3; edge += 1) {
        const a = corners[edge]!, b = corners[(edge + 1) % 3]!
        if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y))
          crossings.push(a.clone().lerp(b, (y - a.y) / (b.y - a.y)))
      }
      if (crossings.length === 2) for (const point of crossings) vertices.push(point.x, point.y + 0.018, point.z)
    }
  }
  return lineGeometry(vertices)
}

function buildLattice(level: TransportLevel) {
  const vertices: number[] = []
  function append(radius: number, angle: number) {
    const x = radius * Math.cos(angle), z = radius * Math.sin(angle)
    vertices.push(x, surfaceRent(x, z, level) * HEIGHT_SCALE + 0.025, z)
  }
  for (let radius = 1; radius <= MAX_DISTANCE; radius += 1) {
    for (let a = 0; a < ANGULAR_SEGMENTS; a += 1) {
      append(radius, a / ANGULAR_SEGMENTS * Math.PI * 2)
      append(radius, (a + 1) / ANGULAR_SEGMENTS * Math.PI * 2)
    }
  }
  for (let a = 0; a < 24; a += 1) {
    for (let r = 0; r < RADIAL_SEGMENTS; r += 1) {
      append(r / RADIAL_SEGMENTS * MAX_DISTANCE, a / 24 * Math.PI * 2)
      append((r + 1) / RADIAL_SEGMENTS * MAX_DISTANCE, a / 24 * Math.PI * 2)
    }
  }
  return lineGeometry(vertices)
}

function disposeObjects(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  root.traverse(object => {
    const mesh = object as THREE.Mesh
    if (mesh.geometry) geometries.add(mesh.geometry)
    if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material)
  })
  geometries.forEach(geometry => geometry.dispose())
  materials.forEach(material => material.dispose())
}

/** A small, demand-rendered surface for the existing exploration panel. It has
 * its own camera; orbiting it never moves the city behind the panel. */
export function createDemoRentSurfaceScene(host: HTMLElement, onLabels: (labels: DemoSurfaceLabel[]) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.setClearColor('#172b30')
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'
  canvas.setAttribute('aria-label', '模型地租曲面，可拖动旋转、滚轮缩放，比较甲乙两地')
  host.appendChild(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 300)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = false
  controls.enablePan = false
  controls.minDistance = 10
  controls.maxDistance = 95
  controls.minPolarAngle = 0.015
  controls.maxPolarAngle = Math.PI / 2 - 0.05
  controls.rotateSpeed = 0.7
  controls.zoomSpeed = 0.8
  scene.add(new THREE.HemisphereLight('#e2f3f1', '#384348', 2))
  const sun = new THREE.DirectionalLight('#fff1d5', 2)
  sun.position.set(-12, 25, 18)
  scene.add(sun)
  const mesh = new THREE.Mesh(buildDemoSurfaceGeometry(0), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 }))
  const contours = new THREE.LineSegments(buildContours(mesh.geometry), new THREE.LineBasicMaterial({ color: '#fff3d1', transparent: true, opacity: 0.65 }))
  const lattice = new THREE.LineSegments(buildLattice(0), new THREE.LineBasicMaterial({ color: '#e3f4ec', transparent: true, opacity: 0.2 }))
  const route = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#e5c787', transparent: true, opacity: 0.9 }))
  const edgeHeight = rentAt(MAX_DISTANCE) * HEIGHT_SCALE
  const base = new THREE.Mesh(new THREE.CylinderGeometry(MAX_DISTANCE, MAX_DISTANCE, edgeHeight + 0.2, 128), new THREE.MeshStandardMaterial({ color: '#244d59', roughness: 0.75 }))
  base.position.y = edgeHeight / 2 - 0.1
  scene.add(mesh, contours, lattice, route, base)
  const probeGeometry = new THREE.SphereGeometry(0.19, 16, 10)
  const probes = [SITE_A, SITE_B].map((site, index) => {
    const probe = new THREE.Mesh(probeGeometry, new THREE.MeshBasicMaterial({ color: index === 0 ? '#f3be62' : '#7cd5eb' }))
    probe.position.set(site.x, 0, site.z)
    scene.add(probe)
    return probe
  })
  const focusRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 32), new THREE.MeshBasicMaterial({ color: '#fff2bc' }))
  focusRing.rotation.x = -Math.PI / 2
  focusRing.visible = false
  scene.add(focusRing)

  // Reuse the position buffer while dragging; only the small highlight changes.
  const distanceRingGeometry = new THREE.BufferGeometry()
  const distanceRingPositions = new THREE.BufferAttribute(new Float32Array(ANGULAR_SEGMENTS * 6), 3)
  distanceRingPositions.setUsage(THREE.DynamicDrawUsage)
  distanceRingGeometry.setAttribute('position', distanceRingPositions)
  const distanceRing = new THREE.LineSegments(distanceRingGeometry,
    new THREE.LineBasicMaterial({ color: '#ffe39d', depthTest: false, depthWrite: false }))
  distanceRing.renderOrder = 5
  distanceRing.frustumCulled = false
  scene.add(distanceRing)

  let level: TransportLevel = 0
  let distance = 0
  let selectedSite: Site | null = null
  let width = 0, height = 0
  let pendingWidth = 1, pendingHeight = 1
  let frame = 0, disposed = false
  let viewMode: 'overview' | 'top' | 'custom' = 'overview'
  const projected = new THREE.Vector3()

  function publishLabels() {
    const anchors: { id: DemoSurfaceLabel['id']; text: string; position: THREE.Vector3 }[] = [
      { id: 'center', text: `中心 ${CENTER_RENT}`, position: new THREE.Vector3(0, CENTER_RENT * HEIGHT_SCALE + 0.45, 0) },
      ...probes.map((probe, index) => ({ id: (index === 0 ? 'a' : 'b') as Site, text: `${index === 0 ? '甲' : '乙'} ${Number(surfaceRent(probe.position.x, probe.position.z, level).toFixed(1))}`, position: probe.position.clone().add(new THREE.Vector3(0, 0.5, 0)) })),
    ]
    onLabels(anchors.map(anchor => {
      projected.copy(anchor.position).project(camera)
      const x = (projected.x + 1) * width / 2, y = (1 - projected.y) * height / 2
      return { id: anchor.id, text: anchor.text, x, y, visible: projected.z > -1 && projected.z < 1 && x > 25 && x < width - 25 && y > 25 && y < height - 4 }
    }))
  }

  function fitView() {
    const distance = MAX_DISTANCE / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.13 / Math.min(1, camera.aspect)
    controls.target.set(0, viewMode === 'top' ? 0 : 2, 0)
    const direction = viewMode === 'top' ? new THREE.Vector3(0, 1, 0.015) : new THREE.Vector3(0.52, 0.65, 0.75).normalize()
    camera.position.copy(controls.target).addScaledVector(direction, distance)
    controls.update()
  }

  function draw() {
    frame = 0
    if (disposed || document.hidden || !host.clientWidth || !host.clientHeight) return
    if (width !== pendingWidth || height !== pendingHeight) {
      width = pendingWidth; height = pendingHeight
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      if (viewMode !== 'custom') fitView()
    }
    renderer.render(scene, camera)
    publishLabels()
  }
  function requestRender() {
    if (!disposed && !frame) frame = requestAnimationFrame(draw)
  }
  function resize() {
    pendingWidth = Math.max(1, host.clientWidth)
    pendingHeight = Math.max(1, host.clientHeight)
    requestRender()
  }
  function updateRouteAndProbes() {
    const vertices: number[] = []
    for (let i = 0; i <= 140; i += 1) {
      const x = -MAX_DISTANCE + i / 140 * MAX_DISTANCE * 2
      vertices.push(x, surfaceRent(x, 0, level) * HEIGHT_SCALE + 0.045, 0)
    }
    route.geometry.dispose()
    route.geometry = lineGeometry(vertices)
    probes.forEach(probe => { probe.position.y = surfaceRent(probe.position.x, probe.position.z, level) * HEIGHT_SCALE + 0.2 })
    if (selectedSite) focusRing.position.copy(probes[selectedSite === 'a' ? 0 : 1]!.position)
  }
  function setTransport(value: TransportLevel) {
    if (level === value) return
    level = value
    mesh.geometry.dispose(); contours.geometry.dispose(); lattice.geometry.dispose()
    mesh.geometry = buildDemoSurfaceGeometry(level)
    contours.geometry = buildContours(mesh.geometry)
    lattice.geometry = buildLattice(level)
    updateRouteAndProbes()
    setDistance(distance)
    requestRender()
  }
  function setDistance(value: number) {
    distance = clampDistance(value)
    const positions = buildDemoDistanceRingPositions(distance, level)
    distanceRingPositions.array.set(positions)
    distanceRingPositions.needsUpdate = true
    distanceRingGeometry.setDrawRange(0, positions.length / 3)
    requestRender()
  }
  function view(value: 'overview' | 'top') {
    viewMode = value
    selectedSite = null
    focusRing.visible = false
    fitView()
    requestRender()
  }
  function focus(site: Site) {
    viewMode = 'custom'
    selectedSite = site
    const point = probes[site === 'a' ? 0 : 1]!.position
    focusRing.position.copy(point)
    focusRing.visible = true
    controls.target.copy(point)
    camera.position.copy(point).add(new THREE.Vector3(site === 'a' ? 10 : -10, 14, 18))
    controls.update()
    requestRender()
  }
  function startOrbit() { viewMode = 'custom' }
  function stopPropagation(event: PointerEvent) { event.stopPropagation() }
  controls.addEventListener('change', requestRender)
  controls.addEventListener('start', startOrbit)
  canvas.addEventListener('pointerdown', stopPropagation)
  document.addEventListener('visibilitychange', requestRender)
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  updateRouteAndProbes()
  setDistance(distance)
  resize()
  return {
    setTransport, setDistance, view, focus,
    dispose() {
      if (disposed) return
      disposed = true
      if (frame) cancelAnimationFrame(frame)
      observer.disconnect()
      controls.removeEventListener('change', requestRender)
      controls.removeEventListener('start', startOrbit)
      controls.dispose()
      canvas.removeEventListener('pointerdown', stopPropagation)
      document.removeEventListener('visibilitychange', requestRender)
      disposeObjects(scene)
      renderer.dispose()
      canvas.remove()
    },
  }
}
