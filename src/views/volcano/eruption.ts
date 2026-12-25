import * as THREE from 'three'

const { clamp, smoothstep, lerp } = THREE.MathUtils
function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const turn = 2 * Math.PI
const fract = (value: number) => value - Math.floor(value)

// 将起伏的云团、朝左上方的受光、半透明边缘烘焙一次。第四格留给熔岩的光晕。
function cloudAtlas() {
  const size = 160
  const pixels = new Uint8Array(size * size * 16)
  const random = new Float32Array(256 * 256)
  const rng = randomSequence(735)
  for (let i = 0; i < random.length; ++i) random[i] = rng() - 0.5
  const value = (x: number, y: number) => random[(x & 255) + (y & 255) * 256]!
  function noise(x: number, y: number) {
    const a = Math.floor(x)
    const b = Math.floor(y)
    const u = smoothstep(x - a, 0, 1)
    const v = smoothstep(y - b, 0, 1)
    return lerp(lerp(value(a, b), value(a + 1, b), u),
      lerp(value(a, b + 1), value(a + 1, b + 1), u), v)
  }

  const relief = new Float32Array(size * size)
  const sample = (x: number, y: number) => relief[clamp(x, 0, size - 1) + size * clamp(y, 0, size - 1)]!
  for (let tile = 0; tile < 4; ++tile) {
    for (let i = 0; i < relief.length; ++i) {
      const u = 2 * (i % size) / size - 1
      const v = 2 * Math.floor(i / size) / size - 1
      let x = 3.8 * u + 76 * tile
      let y = 3.8 * v
      let turbulence = 0
      for (let weight = 0.52; weight > 0.01; weight *= 0.55) {
        turbulence += weight * noise(x, y)
        const nextX = 1.82 * x - 0.93 * y
        y = 0.93 * x + 1.82 * y
        x = nextX
      }
      relief[i] = 0.79 - Math.sqrt(u * u + v * v) + turbulence
    }
    for (let i = 0; i < relief.length; ++i) {
      const x = i % size
      const y = Math.floor(i / size)
      const u = 2 * x / size - 1
      const v = 2 * y / size - 1
      const index = ((tile % 2) * size + x + (y + (tile >> 1) * size) * size * 2) * 4
      const d = relief[i]!
      // 沿斜光方向采样多种尺度的遮蔽，让灰云有明暗分界和细部层次。
      const broad = d - sample(x - 12, y + 16)
      const fine = d - sample(x - 3, y + 4)
      const light = clamp(0.54 + 0.28 * v - 0.17 * u + 0.74 * broad + 1.1 * fine, 0.16, 1)
      const opacity = tile === 3 ? Math.pow(Math.max(0, 1 - Math.hypot(u, v)), 2.5)
        : smoothstep(d, -0.025, 0.29) * (1 - smoothstep(Math.max(Math.abs(u), Math.abs(v)), 0.79, 0.98))
      pixels[index] = pixels[index + 1] = pixels[index + 2] = tile === 3 ? 255 : Math.round(255 * light)
      pixels[index + 3] = Math.round(255 * opacity)
    }
  }
  const map = new THREE.DataTexture(pixels, size * 2, size * 2)
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

// 每类精灵共用一次提交，偏移在相机空间展开，保留原材质的深度与色彩处理。
function billboards(root: THREE.Group, map: THREE.Texture, capacity: number, glow = false) {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(capacity * 12), 3)
  const offsets = new THREE.BufferAttribute(new Float32Array(capacity * 8), 2)
  const color = new THREE.BufferAttribute(new Float32Array(capacity * 16), 4)
  const uv = new THREE.BufferAttribute(new Float32Array(capacity * 8), 2)
  const index = new Uint16Array(capacity * 6)
  for (let i = 0; i < capacity; i++) {
    const start = 4 * i
    index.set([start, start + 1, start + 2, start, start + 2, start + 3], i * 6)
  }
  geometry.setAttribute('position', position.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('puffOffset', offsets.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('color', color.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('uv', uv.setUsage(THREE.DynamicDrawUsage))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  const material = new THREE.MeshBasicMaterial({
    map, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
    fog: !glow, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute vec2 puffOffset;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', `
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
        mvPosition.xy += puffOffset;
        gl_Position = projectionMatrix * mvPosition;
      `)
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = glow ? 7 : 5
  root.add(mesh)
  let count = 0
  function add(tile: number, x: number, y: number, z: number, width: number, height: number,
    spin: number, red: number, green: number, blue: number, alpha: number) {
    if (alpha <= 0.002) return
    const cos = Math.cos(spin)
    const sin = Math.sin(spin)
    for (let i = 0; i < 4; ++i) {
      const vertex = count * 4 + i
      const dx = i === 1 || i === 2 ? 1 : -1
      const dy = i >= 2 ? 1 : -1
      position.setXYZ(vertex, x, y, z)
      offsets.setXY(vertex, width * dx * cos - height * dy * sin, height * dy * cos + width * dx * sin)
      color.setXYZW(vertex, red, green, blue, alpha)
      uv.setXY(vertex, (tile % 2) * 0.5 + 0.25 + dx * 0.245, (tile >> 1) * 0.5 + 0.25 + dy * 0.245)
    }
    count++
  }
  function finish() {
    mesh.visible = count > 0
    geometry.setDrawRange(0, count * 6)
    if (mesh.visible) position.needsUpdate = offsets.needsUpdate = color.needsUpdate = uv.needsUpdate = true
    count = 0
  }
  return { add, finish }
}

type Surface = (x: number, z: number) => number

// 弹道由初速度和重力决定。亮尾仅表示炽热的熔滴，落到坡面后停止绘制。
function fountain(root: THREE.Group, height: Surface, vent: number, glow: ReturnType<typeof billboards>) {
  const random = randomSequence(602)
  const shots = Array.from({ length: 224 }, (_, i) => {
    const angle = random() * turn
    const bomb = i < 56
    return {
      dx: Math.cos(angle), dz: Math.sin(angle), phase: random(), bomb,
      energy: 0.29 + random() ** 1.6 * 0.71, reach: (bomb ? 0.86 : 0.09) + random() * 0.58,
      size: bomb ? 0.14 + random() * 0.21 : 0.045 + random() * 0.16,
    }
  })
  const stone = new THREE.IcosahedronGeometry(1, 0)
  const shades = new THREE.BufferAttribute(new Float32Array(stone.getAttribute('position').count * 3), 3)
  for (let i = 0; i < shades.count; ++i) {
    const shade = 0.21 + 0.84 * random()
    shades.setXYZ(i, 0.56 + shade * 0.7, shade, shade * 0.84)
  }
  stone.setAttribute('color', shades)
  const outer = new THREE.InstancedMesh(stone,
    new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), shots.length)
  const streak = new THREE.ConeGeometry(1, 1, 5, 1, true)
  const gradient = new THREE.BufferAttribute(new Float32Array(streak.getAttribute('position').count * 4), 4)
  for (let i = 0; i < gradient.count; ++i) {
    const tip = streak.getAttribute('position').getY(i) > 0
    gradient.setXYZW(i, 1, tip ? 0.025 : 0.52, tip ? 0 : 0.035, tip ? 0 : 1)
  }
  streak.setAttribute('color', gradient)
  const trails = new THREE.InstancedMesh(streak,
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false,
      vertexColors: true, side: THREE.DoubleSide }), shots.length)
  trails.material.forceSinglePass = true
  trails.renderOrder = 6
  for (const mesh of [outer, trails]) {
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    root.add(mesh)
  }
  const dummy = new THREE.Object3D()
  const tail = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  const tint = new THREE.Color()
  const start = vent + 0.56
  return (time: number, p: number, power: number, section: boolean) => {
    let drawn = 0
    let streaks = 0
    for (const shot of shots) {
      if (section && shot.dz > 0) continue
      if (p <= 0.3 || p >= 0.8 || (shot.bomb && shot.phase > 0.18 + 0.82 * power)) continue
      const apex = (12 + power * (shot.bomb ? 22 : 14)) * shot.energy
      const reach = apex * shot.reach
      const duration = Math.sqrt(8 * apex / 27)
      const q = 1.44 * fract(time / (1.44 * duration) + shot.energy * 6.9)
      // 按抛射时的进度决定是否发射，让第一批从口内起飞、最后一批能落地。
      const launched = p - q * duration / 48
      const strength = smoothstep(launched, 0.3, 0.35) * (1 - smoothstep(launched, 0.65, 0.703))
      if (strength <= shot.phase) continue
      const r = 0.32 + reach * q
      const x = shot.dx * r
      const z = shot.dz * r
      const y = start + 4 * apex * q * (1 - q)
      if (y < vent + 8 && y < height(x, z)) continue
      const size = shot.size * Math.min(1, strength * 3.2)
      const hot = 1 - smoothstep(q, 0.11, 1.01)
      dummy.position.set(x, y, z)
      dummy.scale.set(size, size * 1.34, size * 0.87)
      dummy.rotation.set(shot.dz + 7 * time, 0.2, shot.dx + 9 * time)
      dummy.updateMatrix()
      outer.setMatrixAt(drawn, dummy.matrix)
      outer.setColorAt(drawn++, tint.setRGB(0.14 + 1.4 * hot, 0.028 + 0.59 * hot ** 3, 0.008 + 0.09 * hot ** 4))

      if (hot < 0.05) continue
      const previous = Math.max(0, q - (shot.bomb ? 0.054 : 0.087) * (0.28 + 0.72 * hot))
      const dr = (previous - q) * reach
      tail.set(shot.dx * dr, start + 4 * apex * previous * (1 - previous) - y, shot.dz * dr)
      const length = tail.length()
      if (length < 0.01) continue
      dummy.position.addScaledVector(tail, 0.5)
      dummy.quaternion.setFromUnitVectors(up, tail.normalize())
      const width = size * Math.sqrt(hot)
      dummy.scale.set(width, length, width)
      dummy.updateMatrix()
      trails.setMatrixAt(streaks, dummy.matrix)
      trails.setColorAt(streaks++, tint.setRGB(0.24 + hot, hot ** 1.55, hot ** 3))
      glow.add(3, x, y, z, size * 6, size * 6, 0, 1, 0.12, 0.008, hot * 0.46)
    }
    outer.count = drawn
    trails.count = streaks
    outer.visible = drawn > 0
    trails.visible = streaks > 0
    if (drawn && outer.instanceColor) outer.instanceMatrix.needsUpdate = outer.instanceColor.needsUpdate = true
    if (streaks && trails.instanceColor) trails.instanceMatrix.needsUpdate = trails.instanceColor.needsUpdate = true
  }
}

// 所有相位都可以从时间与进度直接算出，拖动进度条、暂停和重播都不积累旧粒子。
export function createEruption(root: THREE.Group, height: Surface, vent: number) {
  const atlas = cloudAtlas()
  const smoke = billboards(root, atlas, 512)
  const glow = billboards(root, atlas, 232, true)
  const spray = fountain(root, height, vent, glow)
  const random = randomSequence(79256)
  const puffs = Array.from({ length: 126 }, (_, i) => {
    const theta = turn * random()
    const spread = Math.sqrt(random())
    return {
      phase: random(), rate: 0.84 + 0.3 * random(), tile: i % 3,
      size: 0.65 + 0.53 * random(), spin: random() - 0.5,
      dx: Math.cos(theta) * spread, dz: Math.sin(theta) * spread,
    }
  }).sort((a, b) => a.dz - b.dz)
  const flakes = Array.from({ length: 290 }, () => ({
    offset: random(), speed: 0.8 + random() * 0.55, radius: 0.041 + random() * 0.12,
    x: random() * 1.08 - 0.31, z: random() * 2 - 1,
  }))

  function update(p: number, time: number, power: number, section: boolean) {
    const jet = smoothstep(p, 0.297, 0.369) * (1 - smoothstep(p, 0.65, 0.791))
    const ash = (1 - smoothstep(p, 0.715, 0.8)) * power
    const vapor = 0.39 * smoothstep(p, 0.195, 0.29) * (1 - smoothstep(p, 0.32, 0.39))
      + 0.56 * smoothstep(p, 0.65, 0.8) * (1 - 0.52 * smoothstep(p, 0.81, 1))
    const steam = vapor * (1 - jet * 0.89) + 0.21 * jet * (1 - power) ** 2
    const pulse = 0.94 + 0.05 * Math.sin(time * 4) + 0.04 * Math.sin(time * 10.5)
    const rise = 16 + 20 * Math.sqrt(power)
    const span = 1.9 + 12 * Math.sqrt(power)

    // 灰柱在减弱时自下而上消散，后续蒸气单独上升，避免云顶倒退回火山口。
    for (let layer = 0; layer < 2; layer++) {
      const vaporOnly = layer === 1
      if (vaporOnly ? !steam : !power || p <= 0.3 || p >= 0.8) continue
      const spread = vaporOnly ? 1.9 : span
      const gray = vaporOnly ? 0 : smoothstep(power, 0, 0.62)
      // 上升段卷入空气，柱顶逐渐转为水平扩散，细灰随风向右输送。
      for (let i = 0; i < puffs.length; i += vaporOnly ? 2 : 1) {
        const puff = puffs[i]!
        const age = fract(time * (vaporOnly ? 0.13 : 0.172) * puff.rate + puff.phase)
        const strength = vaporOnly ? steam : Math.min(1, power * 1.48)
          * smoothstep(p - age * 0.073, 0.3, 0.33) * (1 - smoothstep(p - age * 0.103, 0.65, 0.697))
        if (strength <= 0) continue
        const cap = smoothstep(age, 0.47, 0.88)
        const altitude = 1 - (1 - age) ** 2.65
        const swirl = age * 12 + puff.phase * turn
        const radius = spread * (0.064 + 0.31 * age + 0.72 * cap)
        const wind = (vaporOnly ? 7 : 3 + power * 16) * age ** 2
        const x = wind + radius * (puff.dx + 0.103 * Math.sin(swirl))
        const y = vent + (vaporOnly ? 12 : rise) * altitude + spread * cap * (0.12 * Math.cos(swirl) - 0.145 * puff.dx ** 2)
        const z = radius * (puff.dz + 0.11 * Math.cos(swirl)) - 0.86
        const size = puff.size * (2.6 + (1.6 + spread * 0.52) * altitude + cap * 2.6)
        const opacity = strength * (1 - smoothstep(age, 0.66, 1)) * smoothstep(age, 0, 0.056)
        const fire = jet * pulse * (1 - smoothstep(y - vent, 6, 15 + power * 6))
        const tone = lerp(1.39, 0.54, gray) * (0.68 + 0.44 * altitude - 0.18 * puff.dx)
        smoke.add(puff.tile, x, y, section ? Math.min(z, -0.18) : z, size * (0.76 + 0.39 * cap),
          size * (1.33 - 0.47 * cap), puff.spin + 0.24 * Math.cos(swirl),
          tone + fire * 1.9, tone * (1 - 0.095 * gray) + fire * 0.16,
          tone * (1 - 0.081 * gray) * (1 - 0.46 * fire), opacity * 0.92)
      }
    }

    // 落灰从伞状灰云的下侧开始，沉降至各自所在坡面。
    if (p > 0.355 && ash > 0.01) {
      for (let i = 0; i < flakes.length; i++) {
        const flake = flakes[i]!
        if (section && flake.z > 0) continue
        const age = fract(time * 0.163 * flake.speed + flake.offset)
        const released = p - age / (48 * 0.163 * flake.speed)
        if (released <= 0.355) continue
        const x = span * (0.65 + flake.x) + age * (14 + 12 * flake.speed) + 0.52 * Math.sin(age * 22)
        const z = flake.z * (span + 7 * age)
        const y = (vent + rise * 0.96) * (1 - age)
        if (y < vent + 8 && y <= height(x, z)) continue
        const a = ash * smoothstep(released, 0.355, 0.398) * smoothstep(age, 0.03, 0.2) * (1 - smoothstep(age, 0.87, 1))
        smoke.add(1, x, y, z, flake.radius, flake.radius * 1.17, time + flake.x, 0.12, 0.09, 0.083, a)
        // 更细的灰尘在下风侧形成半透明的灰幕。
        if (i < 32) {
          smoke.add(i % 3, x, y, z, 5 + 4 * age, 11, 0.39, 0.37, 0.33, 0.34, a * 0.13)
        }
      }
    }
    spray(time, p, power, section)
    if (jet > 0) {
      const base = jet * pulse
      glow.add(3, 0, vent + 5, 0, 8, 8.2, 0, 1, 0.21, 0.014, base)
      glow.add(3, 0, vent + 8, 0, 5, 10 + 4 * power, 0, 1, 0.14, 0.002, base)
    }
    smoke.finish()
    glow.finish()
  }
  return { update }
}
