import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createCity, CITY_SCALE } from './city'
import { rentAt, clampDistance, MAX_DISTANCE, BID_TYPES, type Mode, type TransportLevel } from './model'
import { curveBids, curvePlanLeaders, type CurveCityPlan } from './curves/model'
import { formatZoneRange } from './curves/presentation'
import { createDesertSky } from '@/components/common/landform-lab/sky'
import { enhanceCityMaterials } from './materials'
import { createAgriculture } from './agriculture'
import { createCountryside, LANDSCAPE_SIZE, LANDSCAPE_SEGMENTS, landscapeHeight } from './countryside'

export interface SceneLabel {
  id: string; text: string; x: number; y: number; visible: boolean
  /** A screen-space drag cue at the ball itself, rendered separately from text. */
  kind?: 'distance-marker'
}
export interface SceneState { mode: Mode; distance: number; transport: TransportLevel; labels: boolean }
type View = 'overview' | 'top' | 'street'
type Focus = 'commercial' | 'residential' | 'industrial' | 'agricultural' | 'river' | `student-zone-${number}`

const STUDY_RADIUS = MAX_DISTANCE * CITY_SCALE
const zonePositions: Record<string, THREE.Vector3> = {
  commercial: new THREE.Vector3(-24, 56, -20),
  residential: new THREE.Vector3(85, 24, 48),
  industrial: new THREE.Vector3(-132, 17, 75),
}

/** The main viewport always shows the city; rent surfaces own a panel renderer. */
export function createUrbanScene(host: HTMLElement, onSelect: (distance: number) => void,
  onLabels: (labels: SceneLabel[]) => void) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#b6cdd3')
  scene.fog = new THREE.Fog('#c7d8d6', 1150, 2400)
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label', '三维城市模型，可拖动旋转、滚轮缩放，点击街区选择距离')
  canvas.style.touchAction = 'none'
  host.appendChild(canvas)
  const camera = new THREE.PerspectiveCamera(42, 1, 1.5, 3000)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = .12
  controls.minDistance = 22
  controls.maxDistance = 850
  controls.minPolarAngle = .03
  controls.maxPolarAngle = Math.PI * .485
  controls.enablePan = true
  controls.screenSpacePanning = false
  controls.target.set(60, 6, 0)
  camera.position.set(270, 430, 610)
  controls.update()

  const sunPosition = new THREE.Vector3(-210, 350, 180)
  const sky = createDesertSky(sunPosition, true)
  sky.root.material.uniforms.horizon!.value.set('#d5dfdb')
  sky.root.material.uniforms.upperSky!.value.set('#78b4d1')
  scene.add(sky.root)
  scene.add(new THREE.HemisphereLight('#d8edff', '#b7b49b', 1.55))
  const sun = new THREE.DirectionalLight('#fff1da', 3.25)
  sun.position.copy(sunPosition)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -255, right: 255, top: 255, bottom: -255, near: 50, far: 850 })
  sun.shadow.bias = -.00025
  sun.shadow.normalBias = .22
  sun.shadow.radius = 2
  scene.add(sun)
  const fill = new THREE.DirectionalLight('#c6e1ef', .65)
  fill.position.set(180, 140, -200)
  scene.add(fill)
  // Continuous outskirts replace the empty studio floor. The city has no pedestal.
  const countryside = createCountryside(() => invalidate())
  scene.add(countryside.root)
  const landscape = new THREE.PlaneGeometry(LANDSCAPE_SIZE, LANDSCAPE_SIZE, LANDSCAPE_SEGMENTS, LANDSCAPE_SEGMENTS)
  landscape.rotateX(-Math.PI / 2)
  const landPositions = landscape.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < landPositions.count; i++) {
    const x = landPositions.getX(i), z = landPositions.getZ(i)
    landPositions.setY(i, landscapeHeight(x, z))
  }
  landscape.computeVertexNormals()
  const floor = new THREE.Mesh(landscape, countryside.terrainMaterial)
  floor.receiveShadow = true
  scene.add(floor)
  let studentPlan: CurveCityPlan | null = null
  let city = createCity()
  let cityTextures = enhanceCityMaterials(city.root, () => invalidate())
  scene.add(city.root)
  const agriculture = createAgriculture(city.root.userData.buildingPositions, () => invalidate())
  scene.add(agriculture.root)

  // A thin measurement transect stays above the avenue, not through buildings.
  const transect = new THREE.Group()
  const guide = new THREE.Mesh(new THREE.BoxGeometry(STUDY_RADIUS, .09, .42),
    new THREE.MeshBasicMaterial({ color: '#f4db8d' }))
  guide.position.set(STUDY_RADIUS / 2, .48, 0)
  transect.add(guide)
  const marker = new THREE.Mesh(new THREE.SphereGeometry(2.05, 20, 12),
    new THREE.MeshStandardMaterial({ color: '#ffcc51', emissive: '#e0a323', emissiveIntensity: .25, roughness: .3 }))
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.1, .32, 8, 32), new THREE.MeshBasicMaterial({ color: '#fff3c8' }))
  ring.rotation.x = -Math.PI / 2
  marker.add(ring)
  marker.position.set(44, 3.5, 0)
  transect.add(marker)
  const transectStops = new THREE.Group()
  const stopGeometry = new THREE.CylinderGeometry(.8, .8, .1, 16)
  const stopMaterial = new THREE.MeshBasicMaterial({ color: '#f8f2dc' })
  transect.add(transectStops)
  function updateTransectStops() {
    transectStops.clear()
    const boundaries = studentPlan
      ? [...new Set(studentPlan.zones.flatMap(zone => [zone.from, zone.to]))]
      : [0, 3, 7, 10, MAX_DISTANCE]
    for (const d of boundaries) {
      const dot = new THREE.Mesh(stopGeometry, stopMaterial)
      dot.position.set(d * CITY_SCALE, .6, 0)
      transectStops.add(dot)
    }
  }
  updateTransectStops()
  scene.add(transect)

  let state: SceneState = { mode: 'city', distance: 2.2, transport: 0, labels: true }
  let width = 0, height = 0, pendingWidth = 1, pendingHeight = 1
  let disposed = false, frame = 0, dirty = true, shadowDirty = true, canvasResizes = 0
  let tween: { start: number; position: THREE.Vector3; target: THREE.Vector3; end: THREE.Vector3; aim: THREE.Vector3 } | null = null
  const projectVector = new THREE.Vector3()
  const labelSources: { id: string; text: string; position: THREE.Vector3; kind?: SceneLabel['kind'] }[] = []
  const studentFocus = new Map<string, THREE.Vector3>()
  const studentLabels: { id: string; text: string; position: THREE.Vector3 }[] = []
  function updateStudentZones() {
    studentFocus.clear()
    studentLabels.length = 0
    if (!studentPlan) return
    const zones = city.root.userData.curveZones as {
      zoneIndex: number; focus: { x: number; y: number; z: number }
    }[] | undefined
    const buildings = city.root.userData.buildingPositions as {
      x: number; z: number; height: number; zoneIndex?: number
    }[] | undefined
    studentPlan.zones.forEach((zone, index) => {
      const id = `student-zone-${index}`
      const anchor = zones?.find(candidate => candidate.zoneIndex === index)?.focus
      const building = !anchor ? buildings?.find(candidate => candidate.zoneIndex === index) : undefined
      const radius = (zone.from + zone.to) / 2 * CITY_SCALE
      const angle = -.7 + (index % 3) * .62
      const point = anchor ? new THREE.Vector3(anchor.x, anchor.y, anchor.z)
        : building ? new THREE.Vector3(building.x, building.height / 2, building.z)
          : new THREE.Vector3(radius * Math.cos(angle), .4, radius * Math.sin(angle))
      studentFocus.set(id, point)
      const names = zone.uses.map(use => BID_TYPES.find(type => type.id === use)!.name)
      const name = names.length ? `${names.join('、')}${names.length > 1 ? '并列' : ''}区` : '无有效竞租'
      studentLabels.push({
        id, text: `${name} · ${formatZoneRange(zone.from, zone.to)}`,
        position: point.clone().setY(Math.max(8, point.y * 2 + 8))
      })
    })
  }
  // Source labels change with the selected distance or model; camera-only draws
  // just project the cached anchors and never rebuild the student's plan.
  function rebuildLabels() {
    labelSources.length = 0
    if (studentPlan) labelSources.push(...studentLabels)
    else {
      for (const [id, text] of [['commercial', '商业区 · 0—3 km'], ['residential', '居住区 · 3—7 km'], ['industrial', '工业区 · 7—10 km']])
        labelSources.push({ id: id!, text: text!, position: zonePositions[id!]! })
      labelSources.push({ id: 'agricultural', text: `农业区 · 10—${MAX_DISTANCE} km`, position: agriculture.focus })
    }
    labelSources.push({ id: 'river', text: '河流与跨河桥', position: new THREE.Vector3(345, 4, 0) })
    let selectedText = `${state.distance.toFixed(1)} km · 地租 ${rentAt(state.distance).toFixed(1)}`
    if (studentPlan) {
      const values = curveBids(studentPlan.document, state.distance)
      const leaders = curvePlanLeaders(studentPlan, state.distance)
      const names = leaders.map(use => BID_TYPES.find(type => type.id === use)!.name)
      selectedText = `${state.distance.toFixed(1)} km · 地租 ${Math.max(...Object.values(values)).toFixed(1)} · ${names.length ? names.join('、') + (names.length > 1 ? '并列' : '') : '无有效竞租'}`
    }
    labelSources.push({ id: 'selected', text: selectedText, position: marker.position.clone().add(new THREE.Vector3(0, 10, 0)) })
    // CSS can animate the two-dimensional ripple without keeping WebGL awake.
    // Use the ball's actual center, independently of the raised text label.
    labelSources.push({ id: 'distance-marker', kind: 'distance-marker', text: '', position: marker.position })
  }
  function updateLabels() {
    onLabels(labelSources.map(label => {
      projectVector.copy(label.position).project(camera)
      return {
        id: label.id, kind: label.kind, text: label.text, x: (projectVector.x + 1) / 2 * width, y: (1 - projectVector.y) / 2 * height,
        visible: (label.kind === 'distance-marker' || state.labels) && projectVector.z > -1 && projectVector.z < 1 && Math.abs(projectVector.x) < .96 && Math.abs(projectVector.y) < .94
      }
    }))
  }
  function invalidate() { dirty = true; if (!frame && !disposed) frame = requestAnimationFrame(draw) }
  function draw(now: number) {
    frame = 0
    if (disposed || document.hidden) return
    // Changing a canvas size clears its drawing buffer. Resize and redraw in the
    // same frame, and never reset that buffer for a duplicate observer callback.
    if (width !== pendingWidth || height !== pendingHeight) {
      width = pendingWidth; height = pendingHeight
      camera.aspect = width / height
      camera.setViewOffset(width, height, width > 900 ? width * .065 : 0, height * .025, width, height)
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      host.dataset.canvasResizes = String(++canvasResizes)
      dirty = true
    }
    if (tween) {
      const progress = Math.min(1, (now - tween.start) / 950)
      const t = progress * progress * (3 - 2 * progress)
      camera.position.lerpVectors(tween.position, tween.end, t)
      controls.target.lerpVectors(tween.target, tween.aim, t)
      if (progress >= 1) tween = null
      dirty = true
    }
    const moved = distanceDrag ? false : controls.update()
    if (dirty || moved) {
      renderer.shadowMap.needsUpdate = shadowDirty
      renderer.render(scene, camera)
      shadowDirty = false
      updateLabels()
      host.dataset.drawCalls = String(renderer.info.render.calls)
      host.dataset.triangles = String(renderer.info.render.triangles)
      dirty = false
    }
    if (moved || tween) invalidate()
  }
  function fly(position: THREE.Vector3, target: THREE.Vector3) {
    finishDistanceDrag()
    tween = { start: performance.now(), position: camera.position.clone(), target: controls.target.clone(), end: position, aim: target }
    invalidate()
  }
  function view(id: View) {
    if (id === 'top') fly(new THREE.Vector3(0, 620, .5), new THREE.Vector3())
    else if (id === 'street') fly(new THREE.Vector3(165, 27, 16), new THREE.Vector3(12, 25, 0))
    else fly(new THREE.Vector3(270, 430, 610), new THREE.Vector3(60, 6, 0))
  }
  function focus(id: Focus) {
    if (studentPlan && (id.startsWith('student-zone-') || BID_TYPES.some(type => type.id === id))) {
      const zoneIndex = studentPlan.zones.findIndex(zone => zone.uses.some(use => use === id))
      const point = studentFocus.get(id.startsWith('student-zone-') ? id : `student-zone-${zoneIndex}`)
      if (!point) return
      fly(point.clone().add(new THREE.Vector3(65, 58, 80)), point.clone())
    } else if (id.startsWith('student-zone-')) return
    else if (id === 'river') {
      fly(new THREE.Vector3(420, 84, 105), new THREE.Vector3(345, 0, 0))
    } else if (id === 'agricultural') {
      fly(agriculture.focus.clone().add(new THREE.Vector3(46, 58, 72)), agriculture.focus.clone())
    } else {
      const point = zonePositions[id]!
      const offset = id === 'commercial' ? new THREE.Vector3(95, 25, 100) : new THREE.Vector3(65, 40, 80)
      fly(point.clone().add(offset), point.clone().multiply(new THREE.Vector3(1, .55, 1)))
    }
  }
  function setStudentPlan(plan: CurveCityPlan | null) {
    if (disposed || studentPlan === plan) return
    finishDistanceDrag()
    const nextCity = createCity(plan ?? undefined, invalidate)
    const nextTextures = enhanceCityMaterials(nextCity.root, () => invalidate())
    scene.remove(city.root)
    cityTextures.dispose()
    city.dispose()
    city = nextCity
    cityTextures = nextTextures
    studentPlan = plan
    scene.add(city.root)
    updateStudentZones()
    updateTransectStops()
    host.dataset.studentZoneCount = String(plan?.zones.length ?? 0)
    host.dataset.currentStudentPlan = plan ? 'student' : 'reference'
    shadowDirty = true
    setState(state)
  }
  function setState(next: SceneState) {
    // Observation modes belong to the panels. Keep the city and measurement
    // marker available while the curve or traffic surface is open.
    state = { ...next, mode: 'city', distance: clampDistance(next.distance) }
    agriculture.root.visible = !studentPlan
    marker.position.x = state.distance * CITY_SCALE
    rebuildLabels()
    invalidate()
  }
  function resize() {
    pendingWidth = host.clientWidth || 1
    pendingHeight = host.clientHeight || 1
    if (pendingWidth !== width || pendingHeight !== height) { finishDistanceDrag(); invalidate() }
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(host)
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2()
  const probeScreen = new THREE.Vector3()
  let distanceDrag: {
    pointerId: number; x: number; y: number; from: number; to: number
    dx: number; dy: number; lengthSq: number; screenFraction: number
    fromDepth: number; toDepth: number; controlsEnabled: boolean
  } | null = null
  let downX = 0, downY = 0, clickPointerId = -1
  function rayAt(clientX: number, clientY: number) {
    const bounds = canvas.getBoundingClientRect()
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY) || !bounds.width || !bounds.height
      || clientX < bounds.left || clientX > bounds.right || clientY < bounds.top || clientY > bounds.bottom) return false
    pointer.set((clientX - bounds.left) / bounds.width * 2 - 1, -(clientY - bounds.top) / bounds.height * 2 + 1)
    camera.updateMatrixWorld()
    raycaster.setFromCamera(pointer, camera)
    return true
  }
  function ray(event: PointerEvent) { return rayAt(event.clientX, event.clientY) }
  /** Returns an actual hit's unrounded radial distance for city selection. */
  function getDistanceAt(clientX: number, clientY: number): number | null {
    if (disposed || !rayAt(clientX, clientY)) return null
    city.root.updateMatrixWorld(true)
    if (!studentPlan) agriculture.root.updateMatrixWorld(true)
    const hits = raycaster.intersectObjects(studentPlan
      ? city.pickables : [...city.pickables, agriculture.root], true)
    // The landscape is below every study-area parcel. Only raycast its large
    // background mesh when the ray missed the city and its agricultural plots.
    floor.updateMatrixWorld()
    const hit = hits[0] ?? raycaster.intersectObject(floor)[0]
    if (!hit) return null
    const distance = Math.hypot(hit.point.x, hit.point.z) / CITY_SCALE
    return distance <= MAX_DISTANCE ? distance : null
  }
  function pointerDown(event: PointerEvent) {
    if (event.button !== 0) return
    if (event.pointerType === 'touch' && !event.isPrimary) { clickPointerId = -1; return }
    if (distanceDrag) { event.preventDefault(); event.stopImmediatePropagation(); return }
    clickPointerId = event.pointerId
    downX = event.clientX; downY = event.clientY
    if (hitsDistanceMarker(event)) beginDistanceDrag(event)
  }
  function hitsDistanceMarker(event: PointerEvent) {
    const bounds = canvas.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return false
    camera.updateMatrixWorld()
    marker.getWorldPosition(probeScreen).project(camera)
    if (probeScreen.z <= -1 || probeScreen.z >= 1) return false
    const x = bounds.left + (probeScreen.x + 1) / 2 * bounds.width
    const y = bounds.top + (1 - probeScreen.y) / 2 * bounds.height
    // The visible sphere becomes tiny in overview; retain a usable touch target.
    if (Math.hypot(event.clientX - x, event.clientY - y) <= 18) return true
    if (!ray(event)) return false
    return raycaster.intersectObject(marker, true).length > 0
  }
  function clearOrbitMomentum() {
    const position = camera.position.clone(), target = controls.target.clone()
    const damping = controls.enableDamping
    controls.enableDamping = false
    controls.update()
    camera.position.copy(position)
    controls.target.copy(target)
    controls.update()
    controls.enableDamping = damping
  }
  /** Also accepts pointerdown from the floating selected-distance label. */
  function beginDistanceDrag(event: PointerEvent): void {
    if (disposed || event.button !== 0 || distanceDrag
      || (event.pointerType === 'touch' && !event.isPrimary)) return
    const bounds = canvas.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    tween = null
    clearOrbitMomentum()
    camera.updateMatrixWorld()
    const start = new THREE.Vector3(0, marker.position.y, 0)
    const end = new THREE.Vector3(STUDY_RADIUS, marker.position.y, 0)
    const startDepth = -start.clone().applyMatrix4(camera.matrixWorldInverse).z
    const endDepth = -end.clone().applyMatrix4(camera.matrixWorldInverse).z
    const near = camera.near * 1.01
    if (startDepth < near && endDepth < near) return
    // Street views may put one end behind the camera: use only the visible part.
    const from = startDepth < near ? MAX_DISTANCE * (near - startDepth) / (endDepth - startDepth) : 0
    const to = endDepth < near ? MAX_DISTANCE * (startDepth - near) / (startDepth - endDepth) : MAX_DISTANCE
    if (to - from < 1e-9) return
    let fromDepth = startDepth + (endDepth - startDepth) * from / MAX_DISTANCE
    let toDepth = startDepth + (endDepth - startDepth) * to / MAX_DISTANCE
    start.x = from * CITY_SCALE
    end.x = to * CITY_SCALE
    start.project(camera)
    end.project(camera)
    let dx = (end.x - start.x) / 2 * bounds.width
    let dy = -(end.y - start.y) / 2 * bounds.height
    let lengthSq = dx * dx + dy * dy
    const fraction = THREE.MathUtils.clamp((state.distance - from) / (to - from), 0, 1)
    let screenFraction = fraction * toDepth / ((1 - fraction) * fromDepth + fraction * toDepth)
    if (lengthSq < 16) {
      // An end-on transect has no useful screen direction; horizontal drag still
      // lets the student adjust it without needing to rotate the camera first.
      dx = Math.max(120, Math.min(320, bounds.width / 2)); dy = 0
      lengthSq = dx * dx
      fromDepth = toDepth = 1
      screenFraction = fraction
    }
    distanceDrag = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      from, to, dx, dy, lengthSq, screenFraction, fromDepth, toDepth, controlsEnabled: controls.enabled
    }
    clickPointerId = -1
    controls.enabled = false
    canvas.style.cursor = 'grabbing'
    // A canvas may capture an active pointer whose down event came from a label.
    // Document capture listeners also cover a capture failure or a removed label.
    document.addEventListener('pointermove', dragDistance, { capture: true, passive: false })
    document.addEventListener('pointerup', endDistanceDrag, true)
    document.addEventListener('pointercancel', cancelDistanceDrag, true)
    document.addEventListener('lostpointercapture', cancelDistanceDrag, true)
    try { canvas.setPointerCapture(event.pointerId) } catch { /* Document listeners remain active. */ }
    event.preventDefault()
    event.stopImmediatePropagation()
    invalidate()
  }
  function dragDistance(event: PointerEvent) {
    const drag = distanceDrag
    if (!drag || event.pointerId !== drag.pointerId) return
    // Project motion onto the transect, then undo perspective shortening. Keep
    // the initial screen offset so picking the label never makes the point jump.
    const screenFraction = THREE.MathUtils.clamp(drag.screenFraction
      + ((event.clientX - drag.x) * drag.dx + (event.clientY - drag.y) * drag.dy) / drag.lengthSq, 0, 1)
    const fraction = screenFraction * drag.fromDepth
      / ((1 - screenFraction) * drag.toDepth + screenFraction * drag.fromDepth)
    onSelect(clampDistance(drag.from + (drag.to - drag.from) * fraction))
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  function finishDistanceDrag() {
    const drag = distanceDrag
    if (!drag) return
    distanceDrag = null
    document.removeEventListener('pointermove', dragDistance, true)
    document.removeEventListener('pointerup', endDistanceDrag, true)
    document.removeEventListener('pointercancel', cancelDistanceDrag, true)
    document.removeEventListener('lostpointercapture', cancelDistanceDrag, true)
    if (canvas.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId)
    controls.enabled = drag.controlsEnabled
    canvas.style.cursor = ''
    clickPointerId = -1
    invalidate()
  }
  function endDistanceDrag(event: PointerEvent) {
    if (!distanceDrag || event.pointerId !== distanceDrag.pointerId) return
    dragDistance(event)
    finishDistanceDrag()
  }
  function cancelDistanceDrag(event: PointerEvent) {
    if (!distanceDrag || event.pointerId !== distanceDrag.pointerId) return
    if (event.type === 'lostpointercapture' && event.target !== canvas) return
    event.stopImmediatePropagation()
    finishDistanceDrag()
  }
  function pointerMove(event: PointerEvent) {
    if (distanceDrag || event.pointerType === 'touch') return
    canvas.style.cursor = hitsDistanceMarker(event) ? 'grab' : ''
  }
  function pointerUp(event: PointerEvent) {
    const wasClick = event.pointerId === clickPointerId
    clickPointerId = -1
    if (!wasClick || event.button !== 0 || Math.hypot(event.clientX - downX, event.clientY - downY) > 5) return
    const distance = getDistanceAt(event.clientX, event.clientY)
    if (distance !== null) onSelect(Math.round(distance * 10) / 10)
  }
  function cancelPointer() { clickPointerId = -1 }
  function stopFlight() { tween = null; invalidate() }
  function visibility() { if (document.hidden) finishDistanceDrag(); else invalidate() }
  controls.addEventListener('change', invalidate)
  controls.addEventListener('start', stopFlight)
  canvas.addEventListener('pointerdown', pointerDown, true)
  canvas.addEventListener('pointermove', pointerMove)
  canvas.addEventListener('pointerup', pointerUp)
  canvas.addEventListener('pointercancel', cancelPointer)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('blur', finishDistanceDrag)
  rebuildLabels()
  resize()
  return {
    setState, setStudentPlan, beginDistanceDrag, view, focus, dispose() {
      disposed = true
      finishDistanceDrag()
      if (frame) cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      controls.removeEventListener('change', invalidate)
      controls.removeEventListener('start', stopFlight)
      controls.dispose()
      canvas.removeEventListener('pointerdown', pointerDown, true)
      canvas.removeEventListener('pointermove', pointerMove)
      canvas.removeEventListener('pointerup', pointerUp)
      canvas.removeEventListener('pointercancel', cancelPointer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('blur', finishDistanceDrag)
      city.dispose(); agriculture.dispose(); countryside.dispose(); cityTextures.dispose(); sky.dispose()
      const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>()
      for (const root of [floor, transect]) root.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          geometries.add(object.geometry)
          const list = Array.isArray(object.material) ? object.material : [object.material]
          list.forEach(material => materials.add(material))
        }
      })
      geometries.forEach(geometry => geometry.dispose())
      materials.delete(countryside.terrainMaterial)
      materials.forEach(material => material.dispose())
      // Shared stop resources also need releasing if an empty plan hid all stops.
      if (!geometries.has(stopGeometry)) stopGeometry.dispose()
      if (!materials.has(stopMaterial)) stopMaterial.dispose()
      sun.shadow.map?.dispose()
      renderer.dispose()
      canvas.remove()
      onLabels([])
    }
  }
}
