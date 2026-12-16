import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { BID_TYPES, MAX_DISTANCE } from '../model'
import type { CurveDocument, CurvePoint } from './document'
import { curveBids, type CurveCityPlan } from './model'

export const STUDENT_SURFACE_HEIGHT_SCALE = 0.085

export interface StudentSurfaceSpan {
  from: number
  to: number
  fromRent: number
  toRent: number
}

export interface StudentSurfaceProfile {
  spans: StudentSurfaceSpan[]
  maxRent: number
  heightScale: number
}

function interpolate(points: CurvePoint[], distance: number): number {
  let end = 1
  while (end < points.length - 1 && distance > points[end]!.distance) end += 1
  const a = points[end - 1]!
  const b = points[end]!
  const t = (distance - a.distance) / (b.distance - a.distance)
  return a.rent * (1 - t) + b.rent * t
}

function uniqueSorted(values: number[]): number[] {
  return [...new Set(values)].sort((a, b) => a - b)
}

/** One-sided segment values: an endpoint alone never activates its neighbouring gap. */
function activeValues(document: CurveDocument, from: number, to: number): [number, number][] {
  return BID_TYPES.map(({ id }) => {
    const points = document.curves[id]
    return points[0]!.distance <= from && points[points.length - 1]!.distance >= to
      ? [interpolate(points, from), interpolate(points, to)] : [0, 0]
  })
}

/** Exact radial envelope of the drawn segments, including all real max-curve kinks. */
export function buildStudentSurfaceProfile(plan: CurveCityPlan): StudentSurfaceProfile {
  const document = plan.document
  const vertices = uniqueSorted([0, MAX_DISTANCE, ...BID_TYPES.flatMap(({ id }) =>
    document.curves[id].map(point => point.distance))])
  const breaks = [...vertices]
  for (let i = 1; i < vertices.length; i += 1) {
    const from = vertices[i - 1]!
    const to = vertices[i]!
    const values = activeValues(document, from, to)
    for (let a = 0; a < values.length; a += 1) {
      for (let b = a + 1; b < values.length; b += 1) {
        const left = values[a]![0] - values[b]![0]
        const right = values[a]![1] - values[b]![1]
        if ((left < 0 && right > 0) || (left > 0 && right < 0)) {
          const magnitude = Math.max(Math.abs(left), Math.abs(right))
          const fraction = (Math.abs(left) / magnitude) / (Math.abs(left) / magnitude + Math.abs(right) / magnitude)
          const crossing = from + (to - from) * fraction
          if (crossing > from && crossing < to) breaks.push(crossing)
        }
      }
    }
  }
  const distances = uniqueSorted(breaks)
  const spans: StudentSurfaceSpan[] = []
  let maxRent = 0
  for (let i = 1; i < distances.length; i += 1) {
    const from = distances[i - 1]!
    const to = distances[i]!
    const values = activeValues(document, from, to)
    const fromRent = Math.max(0, ...values.map(value => value[0]))
    const toRent = Math.max(0, ...values.map(value => value[1]))
    spans.push({ from, to, fromRent, toRent })
    maxRent = Math.max(maxRent, fromRent, toRent)
  }
  return { spans, maxRent, heightScale: Math.min(STUDENT_SURFACE_HEIGHT_SCALE, 11 / Math.max(1, maxRent)) }
}

/** At a shared endpoint, the higher of its one-sided values is the actual bid. */
export function sampleStudentSurfaceProfile(profile: StudentSurfaceProfile, distance: number): number {
  if (!Number.isFinite(distance)) throw new Error('Distance must be finite.')
  let rent = 0
  for (const span of profile.spans) {
    if (distance < span.from || distance > span.to) continue
    const t = (distance - span.from) / (span.to - span.from)
    rent = Math.max(rent, span.fromRent * (1 - t) + span.toRent * t)
  }
  return rent
}

const lowColor = new THREE.Color('#457f91')
const middleColor = new THREE.Color('#92b894')
const highColor = new THREE.Color('#f0bf75')

function rentColor(rent: number, maximum: number): THREE.Color {
  const t = maximum > 0 ? THREE.MathUtils.clamp(rent / maximum, 0, 1) : 0
  return t <= 0.5 ? lowColor.clone().lerp(middleColor, t * 2)
    : middleColor.clone().lerp(highColor, (t - 0.5) * 2)
}

/** Separate annular patches share no vertices across a gap or a discontinuity. */
export function buildStudentSurfaceGeometry(profile: StudentSurfaceProfile, sectors = 80): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  for (const span of profile.spans) {
    if (span.fromRent === 0 && span.toRent === 0) continue
    const base = positions.length / 3
    const rings = Math.max(1, Math.ceil((span.to - span.from) / 0.6))
    for (let ring = 0; ring <= rings; ring += 1) {
      const t = ring / rings
      const radius = span.from * (1 - t) + span.to * t
      const rent = span.fromRent * (1 - t) + span.toRent * t
      const color = rentColor(rent, profile.maxRent)
      for (let sector = 0; sector <= sectors; sector += 1) {
        const angle = sector / sectors * Math.PI * 2
        positions.push(Math.cos(angle) * radius, rent * profile.heightScale, Math.sin(angle) * radius)
        colors.push(color.r, color.g, color.b)
      }
    }
    for (let ring = 0; ring < rings; ring += 1) {
      for (let sector = 0; sector < sectors; sector += 1) {
        const a = base + ring * (sectors + 1) + sector
        const b = a + sectors + 1
        if (span.from !== 0 || ring !== 0) indices.push(a, a + 1, b)
        indices.push(a + 1, b + 1, b)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function lineGeometry(positions: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return geometry
}

function ringSegments(positions: number[], radius: number, height: number, sectors = 80) {
  for (let i = 0; i < sectors; i += 1) {
    const a = i / sectors * Math.PI * 2
    const b = (i + 1) / sectors * Math.PI * 2
    positions.push(Math.cos(a) * radius, height, Math.sin(a) * radius,
      Math.cos(b) * radius, height, Math.sin(b) * radius)
  }
}

function buildSurfaceDetails(profile: StudentSurfaceProfile): THREE.Group {
  const group = new THREE.Group()
  const grid: number[] = []
  const walls: number[] = []
  for (const span of profile.spans) {
    if (span.fromRent === 0 && span.toRent === 0) continue
    for (let spoke = 0; spoke < 16; spoke += 1) {
      const angle = spoke / 16 * Math.PI * 2
      grid.push(Math.cos(angle) * span.from, span.fromRent * profile.heightScale + 0.02, Math.sin(angle) * span.from,
        Math.cos(angle) * span.to, span.toRent * profile.heightScale + 0.02, Math.sin(angle) * span.to)
    }
    const radii = uniqueSorted([span.from, span.to, ...[2, 4, 6, 8, 10, 12, 14].filter(radius => radius > span.from && radius < span.to)])
    for (const radius of radii) {
      const t = (radius - span.from) / (span.to - span.from)
      const rent = span.fromRent * (1 - t) + span.toRent * t
      ringSegments(grid, radius, rent * profile.heightScale + 0.02)
    }
  }
  // One wall at each discontinuity. An empty side has zero height, never a sloping bridge.
  for (let i = 0; i <= profile.spans.length; i += 1) {
    const before = profile.spans[i - 1]
    const after = profile.spans[i]
    const radius = before?.to ?? after?.from ?? 0
    const low = Math.min(before?.toRent ?? 0, after?.fromRent ?? 0) * profile.heightScale
    const high = Math.max(before?.toRent ?? 0, after?.fromRent ?? 0) * profile.heightScale
    if (radius === 0 || high === low) continue
    for (let sector = 0; sector < 80; sector += 1) {
      const a = sector / 80 * Math.PI * 2
      const b = (sector + 1) / 80 * Math.PI * 2
      const x1 = Math.cos(a) * radius, z1 = Math.sin(a) * radius
      const x2 = Math.cos(b) * radius, z2 = Math.sin(b) * radius
      walls.push(x1, low, z1, x1, high, z1, x2, high, z2, x1, low, z1, x2, high, z2, x2, low, z2)
    }
  }
  group.add(new THREE.LineSegments(lineGeometry(grid), new THREE.LineBasicMaterial({ color: '#eff1cd', transparent: true, opacity: 0.23 })))
  if (walls.length) {
    const geometry = lineGeometry(walls)
    geometry.computeVertexNormals()
    group.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#83a793', side: THREE.DoubleSide, roughness: 0.9, transparent: true, opacity: 0.55 })))
  }
  return group
}

function disposeGroup(group: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  group.traverse(object => {
    const drawable = object as THREE.Mesh
    if (drawable.geometry) geometries.add(drawable.geometry)
    if (drawable.material) {
      for (const material of Array.isArray(drawable.material) ? drawable.material : [drawable.material]) materials.add(material)
    }
  })
  geometries.forEach(geometry => geometry.dispose())
  materials.forEach(material => material.dispose())
}

/** Small, independent demand-rendered scene; it never invokes the ideal rent model. */
export function createStudentRentSurfaceScene(host: HTMLElement, onSelect: (distance: number) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' })
  renderer.setClearColor('#172b30')
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const canvas = renderer.domElement
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.touchAction = 'none'
  canvas.setAttribute('aria-label', '自己的三维地租曲面，可旋转缩放和点击选择距离')
  host.appendChild(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = false
  controls.enablePan = false
  controls.minDistance = 10
  controls.maxDistance = 110
  controls.minPolarAngle = 0.08
  controls.maxPolarAngle = Math.PI / 2 - 0.04
  controls.rotateSpeed = 0.65
  controls.zoomSpeed = 0.8
  scene.add(new THREE.HemisphereLight('#e3eedc', '#354149', 2.2))
  const sun = new THREE.DirectionalLight('#ffe1ac', 2)
  sun.position.set(-10, 22, 12)
  scene.add(sun)
  const floor = new THREE.Mesh(new THREE.CircleGeometry(MAX_DISTANCE, 100), new THREE.MeshBasicMaterial({ color: '#20383e', side: THREE.DoubleSide }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.04
  scene.add(floor)
  const floorLines: number[] = []
  for (let distance = 2; distance <= MAX_DISTANCE; distance += 2) ringSegments(floorLines, distance, -0.02)
  for (let i = 0; i < 16; i += 1) {
    const angle = i / 16 * Math.PI * 2
    floorLines.push(0, -0.02, 0, Math.cos(angle) * MAX_DISTANCE, -0.02, Math.sin(angle) * MAX_DISTANCE)
  }
  scene.add(new THREE.LineSegments(lineGeometry(floorLines), new THREE.LineBasicMaterial({ color: '#9bb0a3', transparent: true, opacity: 0.23 })))
  const selection = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#fff0ba' }))
  selection.renderOrder = 3
  scene.add(selection)
  let plan: CurveCityPlan | null = null
  let surface: THREE.Group | null = null
  let profile: StudentSurfaceProfile = { spans: [], maxRent: 0, heightScale: STUDENT_SURFACE_HEIGHT_SCALE }
  let distance = 0
  let disposed = false
  let frame = 0
  let width = 0, height = 0
  let pixelRatio = renderer.getPixelRatio()
  let pendingWidth = 0, pendingHeight = 0, pendingPixelRatio = pixelRatio
  const raycaster = new THREE.Raycaster()
  let pointer: { id: number; x: number; y: number; moved: boolean } | null = null

  function requestRender() {
    if (disposed || frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (disposed || host.clientWidth < 1 || host.clientHeight < 1 || document.visibilityState === 'hidden') return
      if (pendingWidth < 1 || pendingHeight < 1) {
        pendingWidth = host.clientWidth; pendingHeight = host.clientHeight
      }
      // Resizing clears the drawing buffer. Apply the latest observer values
      // immediately before drawing, so resizing the panel cannot paint a blank
      // buffer while waiting for the next animation frame.
      if (pixelRatio !== pendingPixelRatio) {
        pixelRatio = pendingPixelRatio
        renderer.setPixelRatio(pixelRatio)
      }
      if (width !== pendingWidth || height !== pendingHeight) {
        width = pendingWidth; height = pendingHeight
        renderer.setSize(width, height, false)
        camera.aspect = width / height
        camera.updateProjectionMatrix()
      }
      renderer.render(scene, camera)
    })
  }
  function resize() {
    const nextWidth = host.clientWidth, nextHeight = host.clientHeight
    if (nextWidth < 1 || nextHeight < 1) return
    pendingWidth = nextWidth; pendingHeight = nextHeight
    pendingPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
    if (width !== pendingWidth || height !== pendingHeight || pixelRatio !== pendingPixelRatio) requestRender()
  }
  function resetView() {
    const height = profile.maxRent * profile.heightScale
    controls.target.set(0, height * 0.3, 0)
    camera.position.set(25, 19 + height * 0.4, 28)
    controls.update()
    requestRender()
  }
  function setDistance(value: number) {
    distance = Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, MAX_DISTANCE) : 0
    const rent = plan ? Math.max(...Object.values(curveBids(plan.document, distance))) : 0
    const positions: number[] = []
    const height = rent * profile.heightScale + 0.055
    if (distance === 0) positions.push(-0.16, height, 0, 0.16, height, 0, 0, height, -0.16, 0, height, 0.16)
    else ringSegments(positions, distance, height, 120)
    selection.geometry.dispose()
    selection.geometry = lineGeometry(positions)
    requestRender()
  }
  function setPlan(value: CurveCityPlan) {
    plan = value
    profile = buildStudentSurfaceProfile(value)
    if (surface) { scene.remove(surface); disposeGroup(surface) }
    surface = buildSurfaceDetails(profile)
    const surfaceMesh = new THREE.Mesh(buildStudentSurfaceGeometry(profile), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 }))
    surface.add(surfaceMesh)
    scene.add(surface)
    setDistance(distance)
    resetView()
  }
  function pointerDown(event: PointerEvent) {
    event.stopPropagation()
    if (pointer) { pointer.moved = true; return }
    if (event.button === 0) pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
  }
  function pointerMove(event: PointerEvent) {
    if (pointer?.id === event.pointerId && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 4) pointer.moved = true
  }
  function pointerUp(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId) return
    const clicked = !pointer.moved && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) <= 4
    pointer = null
    if (!clicked || !plan) return
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    camera.updateMatrixWorld()
    scene.updateMatrixWorld(true)
    raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera)
    const targets: THREE.Object3D[] = [floor]
    surface?.traverse(object => { if ((object as THREE.Mesh).isMesh) targets.push(object) })
    const hit = raycaster.intersectObjects(targets, false)[0]
    if (hit) onSelect(Math.round(THREE.MathUtils.clamp(Math.hypot(hit.point.x, hit.point.z), 0, MAX_DISTANCE) * 10) / 10)
  }
  function cancelPointer() { pointer = null }
  controls.addEventListener('change', requestRender)
  canvas.addEventListener('pointerdown', pointerDown)
  canvas.addEventListener('pointermove', pointerMove)
  canvas.addEventListener('pointerup', pointerUp)
  canvas.addEventListener('pointercancel', cancelPointer)
  document.addEventListener('visibilitychange', requestRender)
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resetView()
  resize()
  return {
    setPlan, setDistance, resetView,
    dispose() {
      if (disposed) return
      disposed = true
      if (frame) cancelAnimationFrame(frame)
      observer.disconnect()
      controls.removeEventListener('change', requestRender)
      controls.dispose()
      canvas.removeEventListener('pointerdown', pointerDown)
      canvas.removeEventListener('pointermove', pointerMove)
      canvas.removeEventListener('pointerup', pointerUp)
      canvas.removeEventListener('pointercancel', cancelPointer)
      document.removeEventListener('visibilitychange', requestRender)
      disposeGroup(scene)
      renderer.dispose()
      canvas.remove()
    },
  }
}
