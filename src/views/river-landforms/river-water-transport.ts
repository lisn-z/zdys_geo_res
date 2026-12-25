import * as THREE from 'three'
import { EXTENT, movingHead, type Basin, type Channel, type Sample, type Scenario } from './contract'

const { left, right, back, front } = EXTENT
const lerp = THREE.MathUtils.lerp
const smooth = THREE.MathUtils.smoothstep

// Both suspended grains and the optional arrows travel by elapsed time.
// A steeper, faster reach therefore takes less time than a slow reach of
// the same length, including on the vertical part of the waterfall.
function route(channel: Channel, phase: number) {
  const { points, id } = channel
  const fromOutlet = movingHead(id)
  const times = new Float32Array(points.length)
  let duration = 0, length = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!
    const d = Math.hypot(b.x - a.x, fromOutlet ? 0 : b.y - a.y, b.z - a.z)
    length += d
    duration += d / Math.max(.25, (a.flow + b.flow) * .5)
    times[i] = duration
  }
  const fan = id.startsWith('fan')
  const delta = id.startsWith('delta') || id === 'lower'
  const braid = id.startsWith('braid')
  // A fixed train of ten arrow intervals covers the full capture valley.
  // Clip it at the moving head instead of stretching it along the new reach.
  const extent = fromOutlet ? 51 : length
  return { points, id, times, duration, length, extent, phase, fan, delta, braid }
}

type Route = ReturnType<typeof route>
function pathFraction(path: Route, phase: number) {
  const age = phase % 1
  return path.extent === path.length ? age : 1 - (1 - age) * path.extent / path.length
}
type Station = Sample & { dx: number; dz: number }
function locate(path: Route, t: number, point: Station) {
  const { points, times } = path
  let lo = 0, hi = points.length - 1
  while (hi > lo + 1) {
    const mid = (hi + lo) >> 1
    if (times[mid]! < t) lo = mid
    else hi = mid
  }
  const u = (t - times[lo]!) / Math.max(.00001, times[hi]! - times[lo]!)
  const a = points[lo]!, b = points[hi]!
  point.x = lerp(a.x, b.x, u)
  point.y = lerp(a.y, b.y, u)
  point.z = lerp(a.z, b.z, u)
  point.width = lerp(a.width, b.width, u)
  point.flow = lerp(a.flow, b.flow, u)
  const before = points[lo - 1] ?? a, after = points[hi + 1] ?? b
  const dx = lerp(b.x - before.x, after.x - a.x, u)
  const dz = lerp(b.z - before.z, after.z - a.z, u)
  const scale = 1 / Math.max(.00001, Math.sqrt(dx * dx + dz * dz))
  point.dx = dx * scale
  point.dz = dz * scale
}

/** Interpolate the actual surface triangles rather than a spline through
 * channel centres, particularly at the lip and the foot of the waterfall. */
function waterLevel(basin: Basin, x: number, z: number) {
  const { gridLevel, nx, nz } = basin
  const u = Math.max(0, Math.min(nx, (x - left) * nx / (right - left)))
  const v = Math.max(0, Math.min(nz, (z - back) * nz / (front - back)))
  const i = Math.min(nx - 1, Math.floor(u)), j = Math.min(nz - 1, Math.floor(v))
  const k = j * (nx + 1) + i, s = k + nx + 1
  const a = u - i, b = v - j
  return a + b < 1
    ? (1 - a - b) * gridLevel[k]! + a * gridLevel[k + 1]! + b * gridLevel[s]!
    : (a + b - 1) * gridLevel[s + 1]! + (1 - a) * gridLevel[s]! + (1 - b) * gridLevel[k + 1]!
}

const rows = 8, maxArrows = 144
function createArrows() {
  const geometry = new THREE.BufferGeometry()
  const points = maxArrows * (rows + 1) * 2
  const position = new THREE.BufferAttribute(new Float32Array(points * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const mask = new THREE.BufferAttribute(new Float32Array(points * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const triangles: number[] = []
  for (let i = 0; i < maxArrows; i++) {
    for (let j = 0; j < rows; j++) {
      const a = (i * (rows + 1) + j) * 2
      triangles.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  geometry.setAttribute('position', position)
  geometry.setAttribute('mask', mask)
  geometry.setIndex(triangles)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */ `
      attribute vec3 mask;
      varying vec3 arrow;
      void main() {
        arrow = mask;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 arrow;
      void main() {
        float x = abs(arrow.x);
        float y = arrow.y;
        float shaft = max(x - .245, abs(y - .36) * 2. - .59);
        float head = max((.52 - y) * 2., (y - .924) * 2. + x);
        float distanceToInk = min(shaft, head);
        float edge = max(.014, fwidth(distanceToInk) * .62);
        float ink = smoothstep(-edge, edge, distanceToInk);
        vec3 dye = mix(vec3(1., .963, .67), vec3(.002, .118, .15), ink);
        float alpha = 1. - smoothstep(.093 - edge, .093 + edge, distanceToInk);
        gl_FragColor = vec4(dye, alpha * arrow.z);
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '水流方向'
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  function draw(basin: Basin, paths: Route[], station: Station) {
    let count = 0
    for (const path of paths) {
      const n = Math.max(1, Math.round(path.extent / 5.1))
      for (let i = 0; i < n && count < maxArrows; i++) {
        const t = pathFraction(path, i / n + path.phase) * path.duration
        if (t <= 0) continue
        locate(path, t, station)
        const span = Math.min(1.035, station.width * .73) / Math.max(.25, station.flow)
        const fade = smooth(Math.min(t, path.duration - t) / span, .5, .89)
          * smooth(station.width, .12, .46) * smooth(station.flow, .01, .26)
        if (fade <= .01 || station.z < back) continue
        const radius = Math.min(.42, station.width * .285)
        const { dx, dz } = station
        for (let j = 0; j <= rows; j++) {
          const u = j / rows
          locate(path, t + (u - .5) * span, station)
          for (let side = 0; side < 2; side++) {
            const k = (count * (rows + 1) + j) * 2 + side
            const across = (side * 2 - 1) * radius
            const x = station.x + dz * across, z = station.z - dx * across
            const y = waterLevel(basin, x, z)
            position.setXYZ(k, x, y + .038, z)
            mask.setXYZ(k, side * 2 - 1, u, fade * smooth(z, back, back + .6))
          }
        }
        count++
      }
    }
    geometry.setDrawRange(0, count * rows * 6)
    mask.needsUpdate = position.needsUpdate = true
  }
  return { mesh, draw, dispose() { geometry.dispose(); material.dispose() } }
}

// The coarse fraction saltates near the bed and stops first. Slower reaches
// on the fan and delta deposit both fractions, the fines farther downstream.
const capacity = 1700
function createGrains() {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const grain = new THREE.BufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('grain', grain)
  // The particles are a teaching overlay within the water column. Rendering
  // after the translucent surface keeps ochre grains legible while the real
  // banks and every bar still occlude them in the depth buffer.
  const viewport = { value: new THREE.Vector2() }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), viewport },
    transparent: true, depthWrite: false, fog: true,
    vertexShader: /* glsl */ `
      attribute vec2 grain;
      uniform vec2 viewport;
      varying vec2 tint;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mvPosition;
        float diameter = grain.x * viewport.y * projectionMatrix[1][1] / max(.1, -mvPosition.z);
        gl_PointSize = clamp(diameter, 1., max(4., min(viewport.x,viewport.y) * (.006 + .002 * grain.y)));
        tint = vec2(grain.y, smoothstep(.35, 1.48, diameter));
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 tint;
      #include <fog_pars_fragment>
      void main() {
        vec3 color = mix(vec3(1., .744, .172), vec3(.928, .298, .032), tint.x);
        float r = 2. * length(gl_PointCoord - .5);
        gl_FragColor = vec4(color, .85 * tint.y * (1. - smoothstep(.61, 1., r)));
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  const mesh = new THREE.Points(geometry, material)
  mesh.onBeforeRender = renderer => { renderer.getDrawingBufferSize(viewport.value) }
  mesh.name = '河床推移质与悬移质'
  mesh.renderOrder = 1
  mesh.visible = false
  mesh.frustumCulled = false
  let state = 4852
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const seeds = Array.from({ length: capacity }, () => ({
    size: random(), stop: random(), lane: random() * 2 - 1, phase: random(),
  }))
  function draw(basin: Basin, paths: Route[], station: Station, s: Scenario) {
    let count = 0
    for (const path of paths) {
      const scour = path.id === 'main' && ['valley', 'falls', 'terrace', 'flood'].includes(s.id)
      const focus = path.fan && s.id === 'fan' || path.delta && s.id === 'delta'
        || path.braid && s.id === 'braid' || path.id === 'bend' && s.id === 'bend' || scour
      const n = Math.ceil(path.extent * (focus ? 3.28 + .91 * s.level : 1.85))
      for (let i = 0; i < n && count < capacity; i++) {
        const seed = seeds[(i + path.id.charCodeAt(0) * 13) % capacity]!
        const coarse = seed.size > .59
        const settles = path.fan || path.delta || path.braid || path.id === 'bend' && seed.lane < -.2
        const limit = path.fan ? (coarse ? .34 : .73) + .26 * seed.stop
          : path.id === 'lower' ? .74 + .26 * seed.stop : (coarse ? .37 : .69) + .3 * seed.stop
        const phase = (path.phase / (settles ? limit * 1.4 : 1) + seed.phase) % 1
        const age = pathFraction(path, phase)
        if (age <= 0) continue
        const elapsed = Math.min(1.28, age * 1.4)
        const rest = settles ? smooth(elapsed, .72, 1.28) : 0
        // Uniform advection, then linearly decreasing velocity until rest.
        const travel = settles ? limit * (elapsed - Math.max(0, elapsed - .72) ** 2 / 1.12) : age
        locate(path, travel * path.duration, station)
        if (station.flow <= .01 || station.z < back || station.width < .1) continue
        const bank = path.braid ? .77 : path.id === 'bend' ? -.81 : Math.sign(seed.lane) * .76
        const lane = lerp(.72 * seed.lane, bank, rest * .72)
        const across = station.width * (lane + .072 * Math.sin(phase * 28 + i) * (1 - rest))
        const x = station.x + across * station.dz, z = station.z - across * station.dx
        const floor = basin.height(x, z), top = waterLevel(basin, x, z)
        const depth = top - floor
        if (depth < .045 || z < back) continue
        const envelope = smooth(age, .0, .054) * (1 - smooth(age, .965, 1)) * smooth(station.flow, .01, .21)
        const radius = Math.min(depth * .35, (focus ? .72 : .6) * (.054 + .077 * seed.size)) * envelope
        const hopPhase = settles ? travel : phase
        const hop = coarse ? (scour ? .39 : .18) * Math.abs(Math.sin(hopPhase * 227 + i))
          : .66 + .16 * Math.sin(hopPhase * 78 + i)
        const y = floor + radius * .56 + (depth - 1.4 * radius) * hop * (1 - rest)
        position.setXYZ(count, x, y, z)
        grain.setXY(count, radius, coarse ? 1 : 0)
        count++
      }
    }
    // Only overbank floods carry grains onto the floodplain. Animate this
    // parcel by stage so rewinding the hydrograph also rewinds deposition.
    if (s.id === 'flood' && s.level > 0 && s.p > .21) {
      for (let i = 0; i < 82 * s.level && count < capacity; i++) {
        const seed = seeds[i]!
        const coarse = seed.size > .49
        const start = (s.level === 2 ? .224 : .305) + .156 * seed.phase
        if (s.p <= start) continue
        const spread = smooth(s.p, start, start + (coarse ? .17 : .24))
        const settle = smooth(s.p, .49, coarse ? .61 : .71)
        const target = (coarse ? 1.74 : 2.34) + seed.stop * (coarse ? .48 : .66)
        const x = -3 + (i % 2 ? 1 : -1) * lerp(1.06, target, spread)
        const z = -1.13 + 2.94 * seed.lane + 1.065 * spread
        const bottom = basin.height(x, z)
        const depth = Math.max(0, waterLevel(basin, x, z) - bottom)
        if (depth <= .002 && s.p < .5) continue
        const y = bottom + .019 + (1 - settle) * depth * (coarse ? .28 : .73)
        const size = (coarse ? .071 : .048) * smooth(s.p, start, start + .045) * (1 - .57 * smooth(s.p, .72, 1))
        position.setXYZ(count, x, y, z)
        grain.setXY(count, size, coarse ? 1 : 0)
        count++
      }
    }
    geometry.setDrawRange(0, count)
    position.needsUpdate = grain.needsUpdate = true
  }
  return { mesh, draw, dispose() { geometry.dispose(); material.dispose() } }
}

export function createTransport(basin: Basin) {
  const group = new THREE.Group()
  const arrows = createArrows(), grains = createGrains()
  group.add(grains.mesh, arrows.mesh)
  const station: Station = { x: 0, y: 0, z: 0, dx: 0, dz: 1, width: 0, flow: 0 }
  let paths: Route[] = []
  let previous = 0
  let scenario: Scenario
  function refresh(s: Scenario) {
    scenario = s
    const phases = new Map(paths.map(path => [path.id, path.phase]))
    paths = basin.channels
      .map((ch, i) => route(ch, phases.get(ch.id) ?? (.31 + i * .618) % 1))
      .filter(path => path.length > .4 && path.points.some(p => p.flow > .01))
  }
  function update(time: number, flow: boolean, sediment: boolean) {
    const dt = time - previous
    previous = time
    for (const path of paths) path.phase += Math.max(0, dt) / path.duration * path.length / path.extent
    arrows.mesh.visible = flow
    grains.mesh.visible = sediment
    if (flow) arrows.draw(basin, paths, station)
    if (sediment) grains.draw(basin, paths, station, scenario)
  }
  return { group, refresh, update, dispose() { arrows.dispose(); grains.dispose() } }
}
