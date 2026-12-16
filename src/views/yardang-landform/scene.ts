import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createTerrain } from './terrain'
import { createWind } from './wind'
import { createDesertSky } from '@/components/common/landform-lab/sky'
import { createProcesses } from './processes'
import { createAnnotations } from './annotations'
import { DEFAULTS } from './lesson'
import { clamp } from './formation'
import { formationTimeline } from './timeline'
import { createGenesisEffects } from './genesis-effects'
import { formationShot } from './stage-shots'
import type { SceneState, View, YardangScene, MoveDirection, Process, ProcessPhase } from './types'

export function createYardangScene(host: HTMLElement, onFlightMode: (enabled: boolean) => void = () => { }, onProcessState: (process: Process, phase: ProcessPhase, message?: string, thermalStep?: number) => void = () => { }, onAnnotationSelect: (message: string) => void = () => { }): YardangScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6))
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.10
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap; renderer.shadowMap.autoUpdate = false
  renderer.domElement.setAttribute('aria-label', '雅丹荒漠三维场景，可旋转、缩放、地面漫游和自由飞行')
  renderer.domElement.style.touchAction = 'none'; host.appendChild(renderer.domElement)
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, .15, 18000)
  const overviewPosition = new THREE.Vector3(265, 175, 355), overviewTarget = new THREE.Vector3(-35, 15, -195)
  camera.position.copy(overviewPosition)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.copy(overviewTarget); controls.enableDamping = true; controls.dampingFactor = .09; controls.enablePan = false
  controls.minDistance = 25; controls.maxDistance = 4200; controls.maxPolarAngle = Math.PI * .49; controls.minPolarAngle = .03
  controls.rotateSpeed = .6; controls.zoomSpeed = .85
  const hemisphere = new THREE.HemisphereLight('#e0e6cc', '#a89e72', 1.42); scene.add(hemisphere)
  const fill = new THREE.DirectionalLight('#b4cbd8', .65); fill.position.set(300, 250, -100); scene.add(fill)
  const sun = new THREE.DirectionalLight('#fff0d2', 4.25), sunOffset = new THREE.Vector3(-650, 650, 360)
  sun.position.copy(sunOffset); sun.castShadow = true; sun.shadow.mapSize.set(3072, 3072)
  Object.assign(sun.shadow.camera, { left: -600, right: 600, top: 600, bottom: -600, near: 1, far: 1900 })
  sun.shadow.bias = -.0012; sun.shadow.normalBias = 1.4; sun.shadow.radius = 2; sun.shadow.blurSamples = 6; scene.add(sun, sun.target)
  const sky = createDesertSky(sunOffset, true); scene.add(sky.root)
  const terrain = createTerrain(); scene.add(terrain.root)
  function surfaceHeight(x: number, z: number) { return terrain.surfaceHeight(x, z) }
  const genesis = createGenesisEffects(surfaceHeight); scene.add(genesis.root)
  const wind = createWind(surfaceHeight); scene.add(wind.root)
  const processes = createProcesses(terrain.surfaceHeight, terrain.weathering)
  let state: SceneState = { progress: .88, conditions: { ...DEFAULTS }, windVisible: true, labelsVisible: true, sectionVisible: false, panelOpen: true, active: true, playing: false, speed: 1, focus: null }
  terrain.update(state.progress, state.conditions, false, true); renderer.shadowMap.needsUpdate = true
  let disposed = false, raf = 0, lastTime = 0, lastTerrain = 0, exploring = false, flying = false, yaw = 0, pitch = 0
  let looking: { id: number; x: number; y: number } | null = null
  const keys = new Set<string>(), movement = new Set<MoveDirection>()
  type Flight = { elapsed: number; from: THREE.Vector3; to: THREE.Vector3; targetFrom: THREE.Vector3; targetTo: THREE.Vector3; arc: number; fovFrom: number; fovTo: number }
  let cameraFlight: Flight | null = null
  let pendingInspection: Process | null = null
  let inspectionPhase: ProcessPhase = 'preparing'
  let thermalStep = -1
  let inspectionReadyAt = 0
  let inspectionTarget: THREE.Vector3 | null = null
  let followStages = false, formationStage = -1, collapseAge = 0, formationCollapse = false, formationCollapseTried = false
  const daySun = new THREE.Color('#fff0d2'), nightSun = new THREE.Color('#9ab9ea'), daySky = new THREE.Color('#e0e6cc'), nightSky = new THREE.Color('#829bbc')
  const lookDirection = new THREE.Vector3(), shadowCenter = new THREE.Vector3(), rendererSize = new THREE.Vector2()
  const annotations = createAnnotations(host, surfaceHeight, mark => {
    if (mark.id === 'weathering' && inspectionTarget) {
      const offset = camera.position.clone().sub(inspectionTarget).setLength(25.5)
      startFlight(inspectionTarget.clone().add(offset), inspectionTarget.clone(), 0, 38)
      onAnnotationSelect(mark.note)
      return
    }
    const target = mark.point.clone(), offset = camera.position.clone().sub(target).normalize().multiplyScalar(mark.local ? 55 : 145)
    offset.y = Math.max(offset.y, mark.local ? 24 : 65)
    const position = target.clone().add(offset); position.y = Math.max(position.y, surfaceHeight(position.x, position.z) + 12)
    startFlight(position, target, 20, 58); onAnnotationSelect(`${mark.title}：${mark.note}。可拖动继续观察。`)
  })
  function processState(process: Process, phase: ProcessPhase, message?: string) { inspectionPhase = phase; onProcessState(process, phase, message) }
  function syncLook() { camera.getWorldDirection(lookDirection); yaw = Math.atan2(-lookDirection.x, -lookDirection.z); pitch = Math.asin(clamp(lookDirection.y, -.9, .9)) }
  function clearInput() { keys.clear(); movement.clear(); looking = null }
  function visibilityChanged() { lastTime = 0; clearInput() }
  function centerShadows(x: number, z: number) { shadowCenter.set(x, 0, z); sun.target.position.copy(shadowCenter); sun.position.copy(shadowCenter).add(sunOffset); renderer.shadowMap.needsUpdate = true }
  function resize() {
    if (disposed) return
    const w = Math.round(host.clientWidth), h = Math.round(host.clientHeight); if (!w || !h) return
    renderer.getSize(rendererSize)
    if (rendererSize.x !== w || rendererSize.y !== h) renderer.setSize(w, h, false)
    camera.aspect = w / h
    // Keep the same renderer, scene and camera across every window resize.
    if (exploring) camera.clearViewOffset()
    else camera.setViewOffset(w, h, state.focus === 'weathering' ? 0 : state.panelOpen ? 140 * THREE.MathUtils.smoothstep(w, 720, 960) : 0, -h * .02, w, h)
    camera.updateProjectionMatrix(); if (state.active) renderer.render(scene, camera)
  }
  const observer = new ResizeObserver(resize); observer.observe(host)
  function startFlight(to: THREE.Vector3, target: THREE.Vector3, arc: number, fov: number) {
    camera.getWorldDirection(lookDirection)
    const currentTarget = exploring ? camera.position.clone().addScaledVector(lookDirection, 90) : controls.target.clone()
    cameraFlight = { elapsed: 0, from: camera.position.clone(), to, targetFrom: currentTarget, targetTo: target, arc, fovFrom: camera.fov, fovTo: fov }
  }
  function setFlying(enabled: boolean) {
    if (!exploring || flying === enabled) return
    flying = enabled; onFlightMode(flying)
    if (enabled) { cameraFlight = null; camera.position.y = Math.max(camera.position.y, terrain.surfaceHeight(camera.position.x, camera.position.z) + 4.5); syncLook() }
    else {
      const end = camera.position.clone(); end.y = terrain.surfaceHeight(end.x, end.z) + 1.8
      camera.getWorldDirection(lookDirection); startFlight(end, end.clone().addScaledVector(lookDirection, 80), 0, 68)
    }
  }
  const motionCodes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyE', 'KeyQ', 'ControlLeft', 'ControlRight']
  function keyDown(e: KeyboardEvent) {
    if (!exploring || !state.active || e.defaultPrevented || e.altKey || e.metaKey || (e.ctrlKey && !e.code.startsWith('Control'))) return
    const target = e.target instanceof Element ? e.target : null
    if (target?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="slider"]')) return
    // Preserve native keyboard activation on controls while still allowing
    // WASD / E / Q after the user clicks a flight button.
    if (target?.closest('button,a[href],[role="button"]') && (e.code === 'Space' || e.code.startsWith('Arrow'))) return
    if (motionCodes.includes(e.code)) {
      e.preventDefault(); keys.add(e.code)
      if (['Space', 'KeyE'].includes(e.code)) setFlying(true)
    }
  }
  const keyUp = (e: KeyboardEvent) => keys.delete(e.code)
  function lookStart(e: PointerEvent) {
    if (!exploring || !state.active || looking || e.button !== 0) return
    e.preventDefault(); if (cameraFlight) { cameraFlight = null; syncLook(); flying = camera.position.y - terrain.surfaceHeight(camera.position.x, camera.position.z) > 4; onFlightMode(flying) }
    looking = { id: e.pointerId, x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId)
  }
  function lookMove(e: PointerEvent) { if (!looking || e.pointerId !== looking.id) return; e.preventDefault(); yaw -= (e.clientX - looking.x) * .0037; pitch = clamp(pitch - (e.clientY - looking.y) * .003, -1.2, 1.2); looking.x = e.clientX; looking.y = e.clientY }
  const lookEnd = (e: PointerEvent) => { if (looking?.id === e.pointerId) looking = null }
  const contextMenu = (e: Event) => e.preventDefault()
  const stopOrbitFlight = () => { cameraFlight = null; followStages = false }
  controls.addEventListener('start', stopOrbitFlight)
  window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp); window.addEventListener('blur', clearInput)
  document.addEventListener('visibilitychange', visibilityChanged)
  renderer.domElement.addEventListener('pointerdown', lookStart); renderer.domElement.addEventListener('pointermove', lookMove)
  renderer.domElement.addEventListener('pointerup', lookEnd); renderer.domElement.addEventListener('pointercancel', lookEnd); renderer.domElement.addEventListener('lostpointercapture', lookEnd)
  renderer.domElement.addEventListener('contextmenu', contextMenu)
  function moveFrame(dt: number) {
    const forward = Number(keys.has('KeyW') || keys.has('ArrowUp') || movement.has('forward')) - Number(keys.has('KeyS') || keys.has('ArrowDown') || movement.has('back'))
    const side = Number(keys.has('KeyD') || keys.has('ArrowRight') || movement.has('right')) - Number(keys.has('KeyA') || keys.has('ArrowLeft') || movement.has('left'))
    const vertical = Number(keys.has('Space') || keys.has('KeyE') || movement.has('up')) - Number(keys.has('KeyQ') || keys.has('ControlLeft') || keys.has('ControlRight') || movement.has('down'))
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight'), speed = flying ? (fast ? 115 : 38) : (fast ? 15 : 7), n = Math.max(1, Math.hypot(forward, side, vertical))
    const f = forward * (flying ? Math.cos(pitch) : 1)
    const dx = (-Math.sin(yaw) * f + Math.cos(yaw) * side) * speed * dt / n, dz = (-Math.cos(yaw) * f - Math.sin(yaw) * side) * speed * dt / n
    const p = camera.position, old = terrain.surfaceHeight(p.x, p.z), nx = clamp(p.x + dx, -2700, 2700), nz = clamp(p.z + dz, -2700, 2700)
    if (flying) {
      const ny = clamp(p.y + (vertical + forward * Math.sin(pitch)) * speed * dt / n, 1.8, 900)
      if (terrain.surfaceHeight(nx, nz) + 1.8 < ny) { p.x = nx; p.z = nz }
      p.y = Math.max(terrain.surfaceHeight(p.x, p.z) + 1.8, ny)
      if (vertical < 0 && p.y <= terrain.surfaceHeight(p.x, p.z) + 1.82) { flying = false; onFlightMode(false) }
    } else {
      const canStep = (x: number, z: number) => {
        const y = terrain.surfaceHeight(x, z)
        return Math.abs(y - old) < Math.max(.07, Math.hypot(dx, dz) * .85) && Math.max(terrain.surfaceHeight(x + .7, z), terrain.surfaceHeight(x - .7, z), terrain.surfaceHeight(x, z + .7), terrain.surfaceHeight(x, z - .7)) - y < .85
      }
      if (canStep(nx, nz)) { p.x = nx; p.z = nz } else if (canStep(nx, p.z)) p.x = nx; else if (canStep(p.x, nz)) p.z = nz
      p.y = THREE.MathUtils.damp(p.y, terrain.surfaceHeight(p.x, p.z) + 1.8, 12, dt)
    }
    camera.lookAt(p.x - Math.sin(yaw) * Math.cos(pitch), p.y + Math.sin(pitch), p.z - Math.cos(yaw) * Math.cos(pitch))
  }
  function frame(time: number) {
    if (disposed || !state.active) return; raf = requestAnimationFrame(frame)
    const dt = Math.min(.5, (time - (lastTime || time)) / 1000); lastTime = time
    if (document.hidden || !state.active) return
    if (time - lastTerrain > 110) { terrain.update(state.progress, state.conditions, state.sectionVisible); lastTerrain = time }
    const terrainMoving = terrain.animate(dt)
    const phase = formationTimeline(state.progress)
    const stageShotKey = phase.stage === 1 && state.progress >= .32 ? 5 : phase.stage
    if (!state.focus && followStages && stageShotKey !== formationStage) visitStage(phase.stage)
    genesis.update(phase, state.progress * 100, !state.focus && (state.playing || terrainMoving) ? dt * (state.playing ? state.speed : 1) : 0, state.conditions, !state.focus)
    if (terrainMoving) renderer.shadowMap.needsUpdate = true
    if (pendingInspection && pendingInspection !== state.focus) pendingInspection = null
    if (pendingInspection === 'collapse' && terrain.breakaway.failed) { pendingInspection = null; processState('collapse', 'unavailable', '崩塌演示暂未加载成功，请刷新页面后重试。') }
    if (pendingInspection && time >= inspectionReadyAt && !terrainMoving && (pendingInspection !== 'collapse' || terrain.breakaway.isReady)) {
      const process = pendingInspection, processSpot = processes.inspect(process)
      const blockSpot = process === 'collapse' ? terrain.breakaway.begin() : process === 'runoff' ? terrain.runoff.begin() : null
      const spot = process === 'collapse' || process === 'runoff' ? blockSpot : processSpot
      if (spot) {
        inspectionTarget = spot.target.clone(); const closeup = process === 'weathering'
        startFlight(spot.position, spot.target, closeup && camera.position.distanceTo(spot.position) < 5 ? 0 : 18, closeup ? 42 : 58)
        if (closeup) renderer.shadowMap.needsUpdate = true
        processState(process, 'running')
      }
      if (process === 'collapse' && !blockSpot) processState(process, 'unavailable', '当前条件下未找到适合观察的失稳陡壁。可先返回全景，调整侵蚀条件后再试。')
      if (process === 'runoff' && !blockSpot) processState(process, 'unavailable', '当前条件下未找到连续的岩壁—坡脚沟道。可返回全景观察整体径流作用，或调整条件后重试。')
      pendingInspection = null
    }
    // Begin the local action after the camera arrives; all local effects share
    // the same pause and playback-speed clock.
    const actionPlaying = state.playing && inspectionPhase === 'running' && !cameraFlight
    const effectDt = actionPlaying ? dt * state.speed : 0
    if (state.focus === 'collapse') { if (terrain.breakaway.update(effectDt, actionPlaying)) renderer.shadowMap.needsUpdate = true }
    else if (!state.focus && state.progress >= .90 && state.conditions.collapse) {
      if (!formationCollapseTried && !terrainMoving) {
        const spot = terrain.breakaway.begin(); formationCollapseTried = true; formationCollapse = Boolean(spot); collapseAge = 0
        if (spot && followStages) { inspectionTarget = spot.target.clone(); startFlight(spot.position, spot.target, 22, 58) }
      }
      if (formationCollapse) {
        const desired = (state.progress - .90) * 100
        if (desired < collapseAge - .01) { terrain.breakaway.end(); formationCollapseTried = false; formationCollapse = false; collapseAge = 0 }
        else { let remaining = desired - collapseAge; while (remaining > .001) { const step = Math.min(.04, remaining); if (terrain.breakaway.update(step, true)) renderer.shadowMap.needsUpdate = true; collapseAge += step; remaining -= step } }
      }
    } else { if (terrain.breakaway.end()) renderer.shadowMap.needsUpdate = true; formationCollapse = false; formationCollapseTried = false; collapseAge = 0 }
    if (state.focus === 'runoff') { if (terrain.runoff.update(effectDt, actionPlaying)) renderer.shadowMap.needsUpdate = true }
    else if (terrain.runoff.end()) renderer.shadowMap.needsUpdate = true
    terrain.showRain(state.focus === 'runoff' ? terrain.runoff.wetness : phase.runoff * state.conditions.runoff, state.focus === 'runoff' ? terrain.runoff.wetCenter : new THREE.Vector3(-55, 0, -70))
    if (cameraFlight) {
      cameraFlight.elapsed += dt
      const elapsed = clamp(cameraFlight.elapsed / 1.4), t = elapsed * elapsed * (3 - 2 * elapsed)
      camera.position.lerpVectors(cameraFlight.from, cameraFlight.to, t); camera.position.y += Math.sin(Math.PI * t) * cameraFlight.arc
      camera.position.y = Math.max(camera.position.y, surfaceHeight(camera.position.x, camera.position.z) + 1.8)
      controls.target.lerpVectors(cameraFlight.targetFrom, cameraFlight.targetTo, t); camera.lookAt(controls.target)
      camera.fov = THREE.MathUtils.lerp(cameraFlight.fovFrom, cameraFlight.fovTo, t); camera.updateProjectionMatrix()
      if (elapsed >= 1) { cameraFlight = null; syncLook() }
    }
    if (exploring && !cameraFlight) { let remaining = dt; while (remaining > 0) { const step = Math.min(.035, remaining); moveFrame(step); remaining -= step } }
    if (!exploring) { controls.update(); camera.position.y = Math.max(camera.position.y, surfaceHeight(camera.position.x, camera.position.z) + 3) }
    if (exploring && Math.hypot(camera.position.x - shadowCenter.x, camera.position.z - shadowCenter.z) > 200) centerShadows(camera.position.x, camera.position.z)
    wind.update(state.focus ? effectDt : state.playing ? dt * state.speed : 0, { ...state, windVisible: state.windVisible && state.focus !== 'weathering' && (Boolean(state.focus) || phase.stage >= 3) }, camera, exploring || state.focus === 'wind')
    if (state.focus === 'weathering' && inspectionPhase === 'running') {
      processes.update(effectDt)
      const step = Math.round(processes.weatheringProgress * 4)
      if (step !== thermalStep) {
        thermalStep = step
        onProcessState('weathering', 'running', undefined, step)
      }
    }
    terrain.showWeathering(state.conditions.weathering * (state.focus === 'weathering' ? processes.weatheringProgress : .22 * phase.drying + .78 * phase.thermal))
    const thermal = state.conditions.weathering && (state.focus === 'weathering' || (!state.focus && phase.stage === 4))
    const cycle = state.focus === 'weathering' ? processes.weatheringProgress * 2 : (state.progress - .80) * 10
    const daylight = thermal ? .5 + .5 * Math.cos(cycle * Math.PI * 2) : 1
    sun.color.copy(nightSun).lerp(daySun, daylight); sun.intensity = 1.1 + 3.15 * daylight
    hemisphere.color.copy(nightSky).lerp(daySky, daylight); hemisphere.intensity = .9 + .52 * daylight
    if (state.focus && inspectionPhase === 'running' && ((state.focus === 'runoff' && terrain.runoff.complete) || (state.focus === 'collapse' && terrain.breakaway.complete) || (state.focus === 'weathering' && processes.weatheringProgress >= 1))) processState(state.focus, 'complete')
    renderer.render(scene, camera)
    annotations.update(time, camera, state, { target: inspectionTarget, weathering: terrain.weathering.anchor && !cameraFlight ? { point: terrain.weathering.anchor, progress: processes.weatheringProgress } : null, runoff: state.focus === 'runoff' ? terrain.runoff.annotationPoints() : null, collapse: state.focus === 'collapse' || formationCollapse ? terrain.breakaway.annotationPoints() : null }, exploring)
    renderer.domElement.dataset.formation = JSON.stringify({ stage: phase.stage, progress: state.progress, waterLevel: phase.waterLevel, daylight, collapseAge, formationCollapse })
  }
  resize(); raf = requestAnimationFrame(frame)
  function fly(view: View) {
    followStages = false
    const wasExploring = exploring; exploring = false; flying = false; pendingInspection = null; inspectionTarget = null; onFlightMode(false); clearInput(); controls.enabled = state.active
    centerShadows(0, 0)
    const targets: Record<View, THREE.Vector3> = { landscape: overviewPosition, top: new THREE.Vector3(0, 1250, 1), front: new THREE.Vector3(50, 70, -650) }
    const target = targets[view].clone(); if (view === 'front') target.applyAxisAngle(new THREE.Vector3(0, 1, 0), state.conditions.direction * Math.PI / 180)
    if (wasExploring) { camera.getWorldDirection(lookDirection); controls.target.copy(camera.position).addScaledVector(lookDirection, 90) }
    startFlight(target, view === 'landscape' ? overviewTarget.clone() : new THREE.Vector3(0, 15, 0), 90, 58); resize()
  }
  function visitStage(index: number) {
    followStages = true; formationStage = index === 1 && state.progress >= .32 ? 5 : index; exploring = false; flying = false; pendingInspection = null; inspectionTarget = null; onFlightMode(false); clearInput(); controls.enabled = state.active
    const shot = formationShot(index, surfaceHeight, state.progress), target = new THREE.Vector3(...shot.target), position = new THREE.Vector3(...shot.position)
    centerShadows(target.x, target.z); startFlight(position, target, index === 0 ? 110 : 35, 58); resize()
  }
  return {
    update(next) {
      const weatheringChanged = (next.focus === 'weathering') !== (state.focus === 'weathering')
      if (weatheringChanged && state.focus === 'weathering') { processes.reset(); renderer.shadowMap.needsUpdate = true }
      const wasActive = state.active, panelChanged = weatheringChanged || state.panelOpen !== next.panelOpen, paramChanged = JSON.stringify(state.conditions) !== JSON.stringify(next.conditions); if (!next.focus && next.progress < .01 && (!state.playing && next.playing)) { followStages = true; formationStage = -1 } state = { ...next, conditions: { ...next.conditions } }; controls.enabled = state.active && !exploring; if (!state.active) { clearInput(); cancelAnimationFrame(raf) } else if (!wasActive) { lastTime = 0; raf = requestAnimationFrame(frame) } if (!state.active || !state.labelsVisible) annotations.hide(); if (paramChanged) { formationCollapse = false; formationCollapseTried = false; collapseAge = 0; terrain.update(state.progress, state.conditions, state.sectionVisible); lastTerrain = 0 } if (panelChanged) resize()
    },
    fly, visitStage,
    inspect(process) { thermalStep = -1; processes.reset(); terrain.breakaway.end(); terrain.runoff.end(); cameraFlight = null; inspectionTarget = null; exploring = false; flying = false; onFlightMode(false); clearInput(); controls.enabled = state.active; pendingInspection = process; processState(process, 'preparing'); inspectionReadyAt = performance.now() + 240; renderer.shadowMap.needsUpdate = true; resize() },
    walk(enabled) {
      if (!enabled) { fly('landscape'); return }
      pendingInspection = null; terrain.breakaway.end(); terrain.runoff.end(); renderer.shadowMap.needsUpdate = true
      exploring = true; flying = false; onFlightMode(false); clearInput(); controls.enabled = false
      const a = state.conditions.direction * Math.PI / 180, start = new THREE.Vector3(); let best = Infinity
      for (let x = 25; x <= 65; x += 4)for (let z = 70; z <= 150; z += 8) {
        const p = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), a), h = terrain.surfaceHeight(p.x, p.z)
        let score = h
        for (const d of [8, 22, 45]) { const q = p.clone().add(new THREE.Vector3(0, 0, -d).applyAxisAngle(new THREE.Vector3(0, 1, 0), a)); score += Math.max(0, terrain.surfaceHeight(q.x, q.z) - h) * 2 }
        if (score < best) { best = score; start.copy(p) }
      }
      start.y = terrain.surfaceHeight(start.x, start.z) + 1.8
      const target = start.clone().add(new THREE.Vector3(0, 1, -90).applyAxisAngle(new THREE.Vector3(0, 1, 0), a))
      startFlight(start, target, 70, 68); resize()
    },
    flight: setFlying,
    move(direction, pressed) { if (pressed) { if (direction === 'up') setFlying(true); movement.add(direction) } else movement.delete(direction) },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); observer.disconnect(); controls.removeEventListener('start', stopOrbitFlight); controls.dispose(); clearInput()
      window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp); window.removeEventListener('blur', clearInput)
      document.removeEventListener('visibilitychange', visibilityChanged)
      renderer.domElement.removeEventListener('pointerdown', lookStart); renderer.domElement.removeEventListener('pointermove', lookMove); renderer.domElement.removeEventListener('pointerup', lookEnd); renderer.domElement.removeEventListener('pointercancel', lookEnd); renderer.domElement.removeEventListener('lostpointercapture', lookEnd); renderer.domElement.removeEventListener('contextmenu', contextMenu)
      annotations.dispose(); genesis.dispose(); terrain.dispose(); wind.dispose(); sky.dispose(); sun.shadow.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove()
    },
  }
}
