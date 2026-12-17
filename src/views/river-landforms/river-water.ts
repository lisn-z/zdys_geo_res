import * as THREE from 'three'
import { EXTENT, type Basin, type Scenario } from './contract'
import { coastalLand } from './river-art-range'
import { riverMaterial } from './river-water-material'
import { createTransport } from './river-water-transport'

const { left, right, back, front, sea } = EXTENT
const stride = 11

function surfaceGeometry(buffer: THREE.InterleavedBuffer) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
  geometry.setAttribute('channel', new THREE.InterleavedBufferAttribute(buffer, 4, 3))
  geometry.setAttribute('current', new THREE.InterleavedBufferAttribute(buffer, 4, 7))
  return geometry
}

// Keep the terrain's exact triangulation, including around islands and on
// the moving lip of the falls. Upload only wet cells and their shared edges.
function riverSurface(basin: Basin) {
  const { nx, nz } = basin
  const dx = (right - left) / nx, dz = (front - back) / nz
  const row = nx + 1, size = row * (nz + 2)
  const lookup = new Int32Array(size)
  const data = new Float32Array(size * stride)
  const indices = new Uint32Array(nx * (nz + 1) * 6)
  const buffer = new THREE.InterleavedBuffer(data, stride).setUsage(THREE.DynamicDrawUsage)
  const index = new THREE.BufferAttribute(indices, 1).setUsage(THREE.DynamicDrawUsage)
  const geometry = surfaceGeometry(buffer)
  geometry.setIndex(index)
  geometry.setDrawRange(0, 0)
  const sunProbe = (n: number) => Math.round(.65 * n * dx / dz) * row - n
  const near = sunProbe(3), middle = sunProbe(7), far = sunProbe(14), ridge = sunProbe(23)
  let count = 0
  function vertex(k: number, i: number, j: number) {
    if (lookup[k]! >= 0) return lookup[k]!
    const { gridLevel, gridFlow, gridTime, gridCross, gridDirection, heights } = basin
    const y = gridLevel[k]!
    const gx = (gridLevel[i < nx ? k + 1 : k]! - gridLevel[i ? k - 1 : k]!) / (2 * dx)
    const gz = (gridLevel[j < nz ? k + row : k]! - gridLevel[j ? k - row : k]!) / (2 * dz)
    const id = count++
    lookup[k] = id
    const p = id * stride
    data[p] = left + i * dx
    data[p + 1] = y
    data[p + 2] = back + j * dz
    data[p + 3] = y - heights[k]!
    data[p + 4] = gridFlow[k]!
    data[p + 5] = gridTime[k]!
    data[p + 6] = gridCross[k]!
    // Time is local to a reach. Fade its long streaks at BOTH ends of a
    // discontinuous edge so individual triangles do not flash at junctions.
    let weight = 1
    if (i > 0 && j > 0 && i < nx && j < nz && gridFlow[k]! > 0) {
      const t = gridTime[k]!
      const jump = Math.max(Math.abs(t - gridTime[k - 1]!), Math.abs(t - gridTime[k + 1]!),
        Math.abs(t - gridTime[k - row]!), Math.abs(t - gridTime[k + row]!))
      weight = 1 - .84 * THREE.MathUtils.smoothstep(jump, .92, 2.02)
    }
    data[p + 7] = gridDirection[k * 2]! * weight
    data[p + 8] = gridDirection[k * 2 + 1]! * weight
    data[p + 9] = Math.sqrt(gx * gx + gz * gz)
    // A short series of probes in the same light direction as the terrain
    // gives the mountain streams their cool shadow without a reflection pass.
    const obstruction = i >= 23 && k + ridge < heights.length && data[p + 2]! < 16
      ? Math.max(heights[k + near]! - 4.5 * dx, heights[k + middle]! - 10.5 * dx,
        heights[k + far]! - 21 * dx, heights[k + ridge]! - 34.5 * dx) - y : -1
    data[p + 10] = THREE.MathUtils.smoothstep(obstruction, -.12, 1.32)
    return id
  }
  function source(i: number) {
    const slot = row * (nz + 1) + i
    if (lookup[slot]! >= 0) return lookup[slot]!
    const at = vertex(i, i, 0) * stride
    const id = count++, p = id * stride
    lookup[slot] = id
    data.copyWithin(p, at, at + stride)
    data[p + 1] = data[at + 1]! + .08
    data[p + 2] = back - .42
    data[p + 5] = data[at + 5]! - .42 / Math.max(.25, data[at + 4]!)
    return id
  }
  function refresh() {
    const { heights, gridLevel } = basin
    count = 0
    lookup.fill(-1)
    let n = 0
    for (let j = 0; j < nz; j++) {
      for (let i = 0, k = j * row; i < nx; i++, k++) {
        const s = k + row
        if (heights[k]! >= gridLevel[k]! && heights[k + 1]! >= gridLevel[k + 1]!
          && heights[s]! >= gridLevel[s]! && heights[s + 1]! >= gridLevel[s + 1]!) continue
        const a = vertex(k, i, j), b = vertex(s, i, j + 1)
        const c = vertex(s + 1, i + 1, j + 1), d = vertex(k + 1, i + 1, j)
        indices[n++] = a
        indices[n++] = b
        indices[n++] = d
        indices[n++] = b
        indices[n++] = c
        indices[n++] = d
      }
    }
    // Tuck the headwater into the first ring of the mountain range.
    for (let i = 0; i < nx; i++) {
      if (heights[i]! >= gridLevel[i]! && heights[i + 1]! >= gridLevel[i + 1]!) continue
      const a = source(i), b = vertex(i, i, 0), c = vertex(i + 1, i + 1, 0), d = source(i + 1)
      indices[n++] = a
      indices[n++] = b
      indices[n++] = d
      indices[n++] = b
      indices[n++] = c
      indices[n++] = d
    }
    geometry.setDrawRange(0, n)
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(0, count * stride)
    index.clearUpdateRanges()
    index.addUpdateRange(0, n)
    index.needsUpdate = buffer.needsUpdate = true
  }
  return { geometry, refresh }
}

// Fixed offshore mesh. Its three near edges use the same samples as the
// dynamic basin so the shelf and surf continue into the distant headlands.
function outerSea(basin: Basin) {
  const pos: number[] = [], triangles: number[] = []
  const { nx, nz } = basin
  const dz = (front - back) / nz, nearRows = Math.floor((front - 18) / dz)
  function patch(start: number, end: number, columns: number, rows: number) {
    let previous = 0, last = 0
    for (let i = 0; i <= columns; i++) {
      const u = i / columns
      const f = !rows ? u : start < left ? u * (1.85 - .85 * u) : u * (.15 + .85 * u)
      const x = start + (end - start) * f
      const gap = Math.abs(x) - right
      const count = Math.ceil(rows / (gap < .01 ? 1 : gap < 7 ? 2 : gap < 26 ? 4 : 7))
      const offset = pos.length / stride
      for (let j = 0; j <= count + 2; j++) {
        const z = j < count ? front - (count - j) / count * rows * dz
          : j === count ? front : j === count + 1 ? front + 9 : 330
        const depth = z > front ? 5 : sea - (x >= left && x <= right
          ? basin.height(x, z) : coastalLand(x, z, basin))
        pos.push(x, sea, z, depth, 0, 0, 0, 0, 0, 0, 0)
      }
      // Match every edge vertex while dropping samples on the outer shelf.
      let a = previous, b = offset
      const next = offset + count + 2
      while (i > 0 && (a < last || b < next)) {
        if (b === next || (a < last && pos[(a + 1) * stride + 2]! <= pos[(b + 1) * stride + 2]!)) {
          triangles.push(a, a + 1, b)
          a++
        } else {
          triangles.push(a, b + 1, b)
          b++
        }
      }
      previous = offset
      last = next
    }
  }
  patch(-284, left, 74, nearRows)
  patch(left, right, nx, 0)
  patch(right, 284, 74, nearRows)
  const geometry = surfaceGeometry(new THREE.InterleavedBuffer(new Float32Array(pos), stride))
  geometry.setIndex(triangles)
  return geometry
}

// Water droplets follow short ballistic arcs. A separate group of soft
// billboards widens and fades above the plunge pool, tied to drop height.
function createSpray(surface: ReturnType<typeof riverMaterial>) {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
  ], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const count = 294
  const seed = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    seed[i * 4] = (i * .61803399) % 1
    seed[i * 4 + 1] = (i * .41421356) % 1
    seed[i * 4 + 2] = (i * .75487766) % 1
    seed[i * 4 + 3] = i < 42 ? 1 : 0
  }
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4))
  geometry.instanceCount = count
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      clock: surface.clock, pool: surface.pool, dropHeight: surface.dropHeight },
    vertexShader: /* glsl */ `
      uniform float clock;
      uniform vec4 pool;
      uniform float dropHeight;
      attribute vec4 seed;
      varying vec2 coord;
      varying vec2 spray;
      #include <fog_pars_vertex>
      void main() {
        float mist = seed.w;
        float t = fract(clock * (.94 + .81 * seed.x) * mix(1., .43, mist) + seed.y);
        float energy = smoothstep(.17, 2.4, dropHeight);
        float theta = seed.z * 6.2832;
        vec3 center = pool.xyz;
        center.x += (seed.y - .5) * pool.w * 1.48 + t * cos(theta) * .75;
        center.z += (.26 + .67 * t) * sin(theta) + .55 * t;
        center.y += energy * mix(4. * t * (1. - t) * (.21 + .62 * seed.x), t * 1.18, mist);
        vec4 mvPosition = modelViewMatrix * vec4(center, 1.);
        float size = mix(.011 + .025 * seed.z, .32 + .48 * t, mist);
        mvPosition.xy += position.xy * size * vec2(1., mix(1.47, .81, mist));
        gl_Position = projectionMatrix * mvPosition;
        coord = position.xy;
        spray = vec2(mist, 4. * t * (1. - t) * energy);
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 coord;
      varying vec2 spray;
      #include <fog_pars_fragment>
      void main() {
        float r = dot(coord, coord);
        float alpha = mix(.91 * (1. - smoothstep(.43, 1., r)), .135 * pow(max(0., 1. - r), 2.), spray.x);
        gl_FragColor = vec4(.79, .952, 1., alpha * spray.y);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  mesh.name = '跌水潭飞沫'
  return { mesh, dispose() { geometry.dispose(); material.dispose() } }
}

export function createRiverWater(basin: Basin) {
  const group = new THREE.Group()
  const surface = riverMaterial(), spray = createSpray(surface)
  const river = riverSurface(basin), seaGeometry = outerSea(basin)
  const water = new THREE.Mesh(river.geometry, surface.material)
  const ocean = new THREE.Mesh(seaGeometry, surface.material)
  const transport = createTransport(basin)
  water.frustumCulled = false
  water.name = '河网与浅海'
  ocean.name = '外海'
  group.add(water, ocean, spray.mesh, transport.group)

  function refresh(s: Scenario) {
    river.refresh()
    const { falls, pool } = basin.anchors
    const drop = pool && falls ? Math.max(0, falls[1] - pool[1]) : 0
    surface.dropHeight.value = drop
    spray.mesh.visible = drop > .17
    if (pool) {
      let width = 1, nearest = Infinity
      for (const p of basin.channels.find(ch => ch.id === 'main')?.points ?? []) {
        const d = (p.x - pool[0]) ** 2 + (p.z - pool[2]) ** 2
        if (d < nearest) { width = p.width; nearest = d }
      }
      surface.pool.value.set(pool[0], pool[1], pool[2], Math.max(.36, width * .85))
    }
    transport.refresh(s)
  }
  function update(time: number, showFlow: boolean, showSediment: boolean) {
    surface.clock.value = time
    surface.grains.value = showSediment ? 1 : 0
    transport.update(time, showFlow, showSediment)
  }
  function dispose() {
    river.geometry.dispose()
    seaGeometry.dispose()
    surface.dispose()
    spray.dispose()
    transport.dispose()
  }
  return { group, refresh, update, dispose }
}
