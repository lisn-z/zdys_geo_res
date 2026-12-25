import * as T from 'three'
import { paths, forestX, partition, type CycleFrame, type Mode } from './model'
import { groundY, riverWidth, riverZ, waterY } from './terrain'
import type { Roof } from './town'

type Point = [number, number, number]
type Step = (intensity: number, dt: number, rate: number) => void
const { sin, cos, PI, max, min } = Math
const TAU = 2 * PI

// 同一地形、同一场雨可在两种地表上重放，切换条件不会重抽雨点。
function sequence(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
}

function surface(x: number, z: number) {
  const bed = groundY(x, z)
  return Math.abs(z - riverZ(x)) < riverWidth(x) ? max(bed, waterY(x)) : max(0, bed)
}

const highland = paths.land.cloud
const offshore = paths.ocean.cloud
const town = paths.urbanCompare.cloud
const cloudDepth = (at: Point) => at === highland ? 10.6 : 7.5

// 低平的云底上托起不同尺度的云塔，向光面偏暖，背光面为冷灰色。
function cumulus(root: T.Group) {
  const rnd = sequence(322)
  const sphere = new T.SphereGeometry(1, 28, 20)
  const unit = sphere.getAttribute('position')
  const positions: number[] = [], indices: number[] = []
  function lobe(x: number, y: number, z: number, a: number, b: number, c: number) {
    const offset = positions.length / 3
    const phase = rnd() * TAU
    for (let i = 0; i < unit.count; i++) {
      const u = unit.getX(i), v = unit.getY(i), w = unit.getZ(i)
      const n = 1 + .088 * sin(5 * u + 2 * v + phase) * sin(6 * w + phase)
        + .051 * sin(8 * v + 3 * w) * cos(7 * u - phase) + .026 * sin(13 * w - 11 * v + phase)
      const h = y + b * n * v
      positions.push(x + a * n * u, h < -1.8 ? -1.8 + (h + 1.8) * .38 : h, z + c * n * w)
    }
    for (const index of sphere.index!.array) indices.push(index + offset)
  }
  lobe(0, 0, 0, 14.8, 3.7, 8)
  lobe(-2, 3, -1, 7, 6.7, 6)
  lobe(5, 2.1, -.7, 5.1, 4.8, 5.4)
  lobe(-8, 1, .5, 5.6, 4.8, 5.7)
  for (let j = 0; j < 26; j++) {
    const t = TAU * j / 26, x = cos(t) * 12.6, z = sin(t) * 5.6
    const r = 1.55 + rnd() * 2.25
    lobe(x, rnd() * 2 - 1, z, r * 1.32, r * .87, r)
  }
  for (let j = 0; j < 14; j++) {
    const t = TAU * j / 14, r = 1.4 + rnd() * 1.9
    lobe(-1.7 + 6.1 * cos(t), 3.3 + rnd() * 2.6, 4.5 * sin(t), r * 1.3, r, r)
  }
  sphere.dispose()
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const light = new T.Vector3(-.44, .83, .35).normalize()
  const normal = geometry.getAttribute('normal'), p = geometry.getAttribute('position')
  const v = new T.Vector3(), colors = []
  const shade = new T.Color(0x6489ac), mid = new T.Color(0xd1e4ef), sun = new T.Color(0xfffdf0)
  const color = new T.Color()
  for (let i = 0; i < p.count; i++) {
    const high = T.MathUtils.smoothstep(p.getY(i), -3, 6)
    const l = T.MathUtils.smoothstep(light.dot(v.fromBufferAttribute(normal, i)), -.9, .8)
    const value = high * .46 + .54 * l
    color.copy(shade).lerp(mid, min(1, value * 1.54)).lerp(sun, T.MathUtils.smoothstep(value, .62, .94))
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const material = new T.MeshBasicMaterial({ vertexColors: true, transparent: true })
  const cloud = new T.Mesh(geometry, material)
  root.add(cloud)
  cloud.name = '积云'
  cloud.renderOrder = 1
  return (at: Point, amount: number, rain: number, time: number) => {
    cloud.visible = amount > .003
    if (!cloud.visible) return
    cloud.position.set(at[0] + .56 * sin(.43 * time), at[1] + .16 * cos(.31 * time), at[2])
    const k = .37 + .63 * Math.sqrt(amount)
    cloud.scale.set(k, k * (.79 + .24 * rain), k * cloudDepth(at) / 7.5)
    material.opacity = min(1, amount * 1.6)
    material.color.setRGB(1 - rain * .29, 1 - rain * .23, 1 - rain * .115)
  }
}

interface Route {
  path: Point[]
  width: number
  offset: number
}

// 沿路径的真实距离推进亮纹。河道上的箭头沿水面展开，避免低视角时半边沉入水下。
const vaporTransport = 0x8034e8
function streams(root: T.Group, name: string, routes: Route[], tint: number, spacing: number, baseSpeed: number, channel = false): Step {
  const position: number[] = [], tangent: number[] = [], uv: number[] = []
  const params: number[] = [], index: number[] = []
  const xyz = new T.Vector3()
  for (const { path, width, offset } of routes) {
    const nodes = path.map(p => new T.Vector3(...p))
    const lengths = [0]
    for (let i = 1; i < nodes.length; i++) lengths.push(lengths[i - 1]! + nodes[i]!.distanceTo(nodes[i - 1]!))
    const total = lengths[lengths.length - 1]!
    for (let i = 0; i < nodes.length; i++) {
      const k = position.length / 3
      xyz.subVectors(nodes[min(i + 1, nodes.length - 1)]!, nodes[max(i - 1, 0)]!).normalize()
      for (const side of [-1, 1]) {
        position.push(...path[i]!)
        tangent.push(xyz.x, xyz.y, xyz.z)
        uv.push(lengths[i]!, side)
        params.push(total, width, offset)
      }
      if (i) index.push(k - 2, k - 1, k, k, k - 1, k + 1)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(index)
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geometry.setAttribute('flowDir', new T.Float32BufferAttribute(tangent, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('routeData', new T.Float32BufferAttribute(params, 3))
  const uniforms = {
    travel: { value: 0 }, opacity: { value: 1 }, widthScale: { value: 1 },
    gap: { value: spacing }, tint: { value: new T.Color(tint) },
  }
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    vertexShader: `
      attribute vec3 flowDir;
      attribute vec3 routeData;
      uniform float widthScale;
      varying vec4 flow;
      void main() {
        float reach = uv.y * routeData.y * widthScale;
        vec4 p = modelViewMatrix * vec4(position, 1.);
        vec3 dir = mat3(modelViewMatrix) * flowDir;
        vec2 side = vec2(-dir.y, dir.x);
        side /= max(.05, length(side));
        #ifdef CHANNEL
          vec3 alongWater = normalize(vec3(flowDir.z, 0., -flowDir.x));
          // 近看贴水，远看稍微托起箭头以补偿低视角的透视压缩。
          float lift = smoothstep(42., 118., -p.z) * (1. - abs(modelViewMatrix[1].z));
          p.xyz += mat3(modelViewMatrix) * alongWater * reach;
          p.y += (1. + uv.y * side.y) * routeData.y * widthScale * lift;
        #else
          p.xy += side * reach;
        #endif
        gl_Position = projectionMatrix * p;
        flow = vec4(uv, routeData.x, routeData.z);
      }`,
    fragmentShader: `
      varying vec4 flow;
      uniform float travel, opacity, gap;
      uniform vec3 tint;
      void main(){
        float side = abs(flow.y);
        float ends = smoothstep(0., min(2.2, .13 * flow.z), min(flow.x, flow.z-flow.x));
        float t = fract((flow.x - travel) / gap + flow.w);
        float veil = (1.-smoothstep(.0, 1., side)) * .26;
        float fade = smoothstep(.04, .77, t);
        float trail = fade * (1.-smoothstep(.77, .87, t))
          * (1.-smoothstep(.0, .16 + fade * .41, side));
        float head = (1.-smoothstep(.01, .045, abs(t-.87 + side * .115)))
          * (1.-smoothstep(.57, .88, side));
        // 近水面用深青色衬托白色流向，尤其在剖面低角度看向河口时。
        float surge = min(1., trail + head);
        float a = min(1., veil + surge) * ends * opacity;
        #ifdef CHANNEL
          float contrast = (1.-smoothstep(.04,.12, abs(t-.87 + side*.115)))
                         * (1.-smoothstep(.62,.98,side));
          a = min(1., veil + .88 * contrast + surge) * ends * opacity;
        #endif
        #ifdef TRANSPORT
          a = min(1., veil * 2.1 + head + 1.4 * trail) * ends * opacity;
          gl_FragColor = vec4(mix(tint, vec3(1.), head), a);
        #else
          gl_FragColor = vec4(mix(tint, vec3(1.,1.,.94), min(1., head + trail * .37)), a);
        #endif
        #include <colorspace_fragment>
      }`,
  })
  if (channel) material.defines.CHANNEL = 1
  if (tint === vaporTransport) material.defines.TRANSPORT = 1
  const mesh = new T.Mesh(geometry, material)
  mesh.name = name
  mesh.renderOrder = 3
  root.add(mesh)
  return (amount, dt, rate) => {
    // 只对本帧新增时间应用当前速度，切换雨量或铺装条件时保留已走过的距离。
    uniforms.travel.value += dt * baseSpeed * rate
    mesh.visible = amount > .003
    if (!mesh.visible) return
    uniforms.opacity.value = min(1, amount)
    uniforms.widthScale.value = .54 + .46 * min(1.58, amount)
  }
}

function curve(points: Point[], width: number, offset: number): Route {
  const line = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)))
  return { path: line.getPoints(52).map(p => [p.x, p.y, p.z]), width, offset }
}

type Roofs = { rural: Roof[]; street: Roof[] }

// 乡村和城镇共用一场雨。落点沿雨丝的倾斜方向回推，与实际屋面求交。
function roofHit(x: number, z: number, ground: number, roofs?: Roof[]) {
  let highest = 0
  if (!roofs) return highest
  for (const roof of roofs) {
    const dy = roof.y - ground, dz = z - roof.z
    const slope = dz > .011 * dy ? roof.pitch : -roof.pitch
    const hit = (dy - slope * dz) / (1 - .011 * slope)
    if (Math.abs(x + .058 * hit - roof.x) <= roof.w / 2 && Math.abs(dz - .011 * hit) <= roof.d / 2) {
      highest = max(highest, hit)
    }
  }
  return highest
}

// 同一时刻切换地表，只截短已触及屋顶的雨丝，空中雨滴的位置和节奏保持不变。
function showers(root: T.Group, at: Point, roofs?: Roofs) {
  const rnd = sequence(214)
  const position: number[] = [], data: number[] = [], uv: number[] = [], hits: number[] = [], index: number[] = []
  const [x, y, z] = at
  for (let i = 0; i < 790; i++) {
    const angle = rnd() * TAU, r = Math.sqrt(rnd())
    const px = x + 13.6 * r * cos(angle), pz = z + cloudDepth(at) * r * sin(angle)
    const base = surface(px, pz), fall = y - 1.3 - base
    if (fall < 1) continue
    const rural = roofHit(px, pz, base, roofs?.rural), paved = roofHit(px, pz, base, roofs?.street)
    const seed = rnd(), length = .65 + rnd() * 1.2
    // 海上的雨点抵达水面时展开一圈涟漪，沿用相同落距和时钟。
    const patches = at === offshore ? 2 : 1
    for (let patch = 0; patch < patches; patch++) {
      const k = position.length / 3
      for (let j = 0; j < 4; j++) {
        position.push(px, y - 1.3, pz)
        data.push(fall, seed, length, i / 790)
        hits.push(rural, paved)
        uv.push(j % 2 - .5, (j < 2 ? 0 : 1) + 2 * patch)
      }
      index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  g.setAttribute('drop', new T.Float32BufferAttribute(data, 4))
  g.setAttribute('roofHit', new T.Float32BufferAttribute(hits, 2))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  const uniforms = { time: { value: 0 }, amount: { value: 0 }, urban: { value: false } }
  const m = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    vertexShader: `
      attribute vec4 drop;
      attribute vec2 roofHit;
      uniform bool urban;
      uniform float time, amount;
      varying float alpha, edge;
      varying vec2 ring;
      void main(){
        float speed = 17. + 2.*drop.z;
        float d = fract(drop.y + time*speed / drop.x) * drop.x;
        float strength = (.45 + .54*amount) * smoothstep(.0, .18, amount)
              * (1.-smoothstep(amount*.65, amount*.65+.045, drop.w));
        if(uv.y > 1.5){
          float age = min(1., mod(d+drop.z, drop.x) / (speed*.52));
          ring = vec2(uv.x, uv.y-2.5)*2.;
          vec3 p = position + vec3(0., .046-drop.x, 0.);
          p.xz += (.09+.62*age)*ring;
          gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
          alpha = strength * (1.-age) * .83;
          edge = 2.;
          return;
        }
        ring = vec2(0.);
        float contact = drop.x - (urban ? roofHit.y : roofHit.x);
        float h = min(contact, d+uv.y * drop.z);
        vec3 p = position + vec3(.058*(drop.x-h), -h, .011*(h-drop.x));
        vec4 view = modelViewMatrix * vec4(p,1.);
        view.x += uv.x * (.125 + .052 * drop.z);
        gl_Position = projectionMatrix * view;
        edge = uv.x;
        alpha = smoothstep(0.,1.8,h) * smoothstep(0.,.25,contact-d)
              * (.35+.58*uv.y) * strength;
      }`,
    fragmentShader: `
      varying float alpha, edge;
      varying vec2 ring;
      void main(){
        vec3 water = mix(vec3(.042,.26,.59),vec3(.58,.95,1.),smoothstep(-.22,.08,edge));
        float profile = 1.-smoothstep(.19,.5,abs(edge));
        if(edge>1.){
          profile = 1.-smoothstep(.05,.25,abs(length(ring)-.73));
          water = vec3(.77,.99,1.);
        }
        gl_FragColor=vec4(water,alpha*profile);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(g, m)
  mesh.name = '云下雨幕'
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  root.add(mesh)
  return (amount: number, time: number, urban = false) => {
    mesh.visible = amount > .003
    uniforms.amount.value = amount
    uniforms.time.value = time
    uniforms.urban.value = urban
  }
}

interface Canopy { x: number; y: number; z: number; h: number }

function vapor(mode: Mode, crowns?: Canopy[], street = false) {
  const routes: Route[] = []
  const sea = mode === 'seaLand' || mode === 'ocean', trees = !!crowns
  const center = trees ? (mode === 'land' ? forestX : -16) : paths[mode].sourceX
  const count = street ? 2 : sea ? 6 : 4
  const pool = crowns?.slice()
  for (let i = 0; i < count; i++) {
    const shift = i - (count - 1) * .5
    const aim = center + shift * (sea ? 4.6 : 2.7)
    const depth = sea ? 5 + 3 * sin(i * 4) : trees ? 12 + 2.4 * sin(i * 2) : riverZ(aim)
    const distance = (tree: Canopy) => Math.hypot(tree.x - aim, tree.z - depth)
    const tree = pool?.sort((a, b) => distance(b) - distance(a)).pop()
    const x = tree?.x ?? aim, z = tree?.z ?? depth
    const y = tree ? tree.y + tree.h * .85 : sea ? .04 : trees ? surface(x, z) + 1.2 : waterY(x) + .05
    const top = (sea ? 30 : trees ? 25 : 27) + 2 * sin(i * 1.5)
    const sway = sin(i * 3 + .5)
    routes.push(curve([[x, y, z], [x + sway, y + 4.5, z + .4],
      [x - .7 * sway, y + 10, z + 1], [x + .65 * sway - 1, top - 6, z - .7],
      [x - 3.8 - shift * .55, top, z - 2]], sea ? 1.19 : .97, .23 * i))
  }
  return routes
}

function airborne(mode: Mode) {
  const {sourceX, wind, cloud} = paths[mode]
  const tracks: Route[] = []
  for (let i = -1; i <= 1; i++) {
    const d = i * 3.2
    const mid: Point = [wind[0],wind[1]+d,wind[2]]
    const end: Point = [cloud[0]+2,cloud[1]+.3*d,cloud[2]]
    let nodes: Point[]
    if (mode === 'urbanCompare') {
      nodes = [[-8+d,21,3],mid,end]
    } else if (mode === 'land') {
      nodes = [[sourceX-6+d,21,5],[sourceX-12+d,29+d,5],mid,[-36,39+d,-3],end]
    } else {
      const rise: Point = [sourceX-2+d,24,4]
      const bend: Point = [sourceX-11,31+d,1]
      nodes = mode === 'seaLand'
        ? [rise,bend,[47,37+d,-2],mid,[-9,39+d,2],[-30,42+d,-3],end]
        : [rise,bend,mid,[cloud[0]+16,34+d,-5],end]
    }
    tracks.push(curve(nodes, i === 0 ? 1.56 : 1.03, .25 * i))
  }
  return tracks
}

function trace(sample: (t: number) => Point, steps: number, width: number, offset = 0): Route {
  const path = Array.from({ length: steps + 1 }, (_, i) => sample(i / steps))
  // 轨迹厚度内跨过微地形，不能显示向高处倒流的水迹。
  for (let i = steps - 1; i >= 0; i--) path[i]![1] = max(path[i]![1], path[i + 1]![1])
  return { path, width, offset }
}

function hillside() {
  // 山坡两侧分别顺坡汇入河槽，轨迹采样与地表三角网共用高程。
  const routes: Route[] = []
  for (const [i, offset] of [-8, -4, 0, 4, 8].entries()) {
    const start = highland[0] + offset
    for (const bank of [-1, 1]) {
      const reach = .94 * cloudDepth(highland) * Math.sqrt(1 - ((start - highland[0]) / 13.6) ** 2)
      const first = bank < 0 ? max(highland[2] - reach, riverZ(start) - 8.2) : min(highland[2] + reach, .15)
      routes.push(trace(t => {
        const x = start + 1.1 * t + .19 * sin(TAU * (t + .19 * i))
        const z = first + t * (riverZ(x) - first)
        return [x, surface(x, z) + .16, z]
      }, 72, .63, .18 * i))
    }
  }
  return routes
}

// 两侧支路汇入横街，沿中间主路穿过低岸到达河道。
function streets() {
  const roads = [
    [-16, 19, -16, 14], [-2, 19, -2, 14], [-16, 9, -16, 14], [-2, 9, -2, 14],
    [-19, 14, -9, 14], [1, 14, -9, 14], [-9, 19.4, -9, riverZ(-9)],
  ] as const
  return roads.map(([x0, z0, x1, z1], i) => trace(t => {
    const x = x0 + t * (x1 - x0), z = z0 + t * (z1 - z0)
    return [x, surface(x, z) + .18, z]
  }, 62, i === 6 ? .89 : .51, .27 * i))
}

// 未硬化的地表以分散浅流为主，不能预先画出尚未修建的路网。
function farmland() {
  return [-16, -11, -5, -.5].map((start, i) => trace(t => {
    const x = -9 + (1 - t) * (start + 9 + .77 * sin(8 * t + 2.42 * i))
    const z = 8 + (11.4 - i) * (1 - t)
    return [x, surface(x, z) + .16, z]
  }, 56, .78, .31 * i)).concat(trace(t => {
    const x = -9, z = 8 + t * (riverZ(x) - 8)
    return [x, surface(x, z) + .16, z]
  }, 40, .91))
}

function channel(start: number, end: number, width = .98) {
  return [trace(t => {
    const x = start + (end - start) * t
    return [x, waterY(x) + .17, riverZ(x)]
  }, 260, width)]
}

// 乡村可透水的区域包括耕地和庭院，城镇保留下来的少量绿地避开屋面、车道。
const lawns = [[-12.64, 17.98], [-5.36, 17.98], [-18.8, 18.75], [.8, 18.75]] as const
const farmlandSpots = [...lawns, [-14, 15], [-8, 12], [-2.5, 15], [-6, 11], [-10, 16], [-3, 12]] as const
const mountainSpots = [[-44, .3], [-48, -.5], [-51, -1.8], [-40, -9], [-53, -3], [-46, -2], [-38, -7]] as const
function wetSoil(paved: boolean) {
  const sources = paved ? [lawns[1]] : [lawns[1], lawns[0], farmlandSpots[7], farmlandSpots[6]]
  return sources.map(([x,z], i) => curve([
    [x, groundY(x,z) + .1, z], [x, 5.4, z], [x + .4 * sin(i), 10, z - .5],
    [x - 1, 16, z - 1.3], [x - 2.5, 21, z - 2.8],
  ], .79, .29 * i))
}
function seepage(points: readonly (readonly [number, number])[], scale: number) {
  return points.map(([x, z], i) => {
    const y = groundY(x,z) + .06
    return trace(t => [x, y + scale * (1 - t), z], 5, .22 * scale, .41 * i)
  })
}

export function weather(root: T.Group) {
  const cloud = cumulus(root)
  const mountainRain = showers(root, highland), seaRain = showers(root, offshore), townRain = showers(root, town, root.userData.roofs)
  const sea = streams(root, '海面蒸发', vapor('seaLand'), 0xffc461, 12, 4.3)
  const offshoreVapor = streams(root, '远海蒸发', vapor('ocean'), 0xffc461, 11, 4.3)
  const river = streams(root, '水面蒸发', vapor('land'), 0xffc461, 11, 4.3)
  const townRiver = streams(root, '水面蒸发', vapor('urbanCompare'), 0xffc461, 11, 4.3)
  const trees = root.userData.canopies as { meadow: Canopy[]; rural: Canopy[]; street: Canopy[] } | undefined
  const forest = streams(root, '植物蒸腾', vapor('land', trees?.meadow), 0xffe577, 9.5, 3.9)
  const hedges = streams(root, '植物蒸腾', vapor('urbanCompare', trees?.rural), 0xffe577, 9.5, 3.9)
  const street = streams(root, '植物蒸腾', vapor('urbanCompare', trees?.street, true), 0xffe577, 9.5, 3.9)
  const fieldVapor = streams(root, '地表蒸发', wetSoil(false), 0xffb958, 8.7, 3.6)
  const lawnVapor = streams(root, '地表蒸发', wetSoil(true), 0xffb958, 8.7, 3.6)
  const transfer = {
    seaLand: streams(root, '海陆间水汽输送', airborne('seaLand'), vaporTransport, 21, 11),
    land: streams(root, '陆地内水汽输送', airborne('land'), vaporTransport, 14, 7.3),
    ocean: streams(root, '海洋上空水汽输送', airborne('ocean'), vaporTransport, 15, 8.7),
    urbanCompare: streams(root, '城镇上空水汽输送', airborne('urbanCompare'), vaporTransport, 9, 5.8),
  }
  const transfers = Object.keys(transfer) as (keyof typeof transfer)[]
  const slopes = streams(root, '坡面汇流', hillside(), 0x43d4ff, 6, 4.2)
  const natural = streams(root, '田间浅流', farmland(), 0x36beff, 5.7, 2.5)
  const paved = streams(root, '街道汇流', streets(), 0x35caff, 5, 3.6)
  const toSea = streams(root, '地表径流入海', channel(highland[0] - 9, 31, 1.28), 0x056bad, 8.2, 6.7, true)
  const toLand = streams(root, '河水流至平原', channel(highland[0] - 9, 6), 0x056bad, 9.5, 6.7, true)
  const throughTown = streams(root, '镇旁河流', channel(-10, 11), 0x056bad, 8, 5, true)
  const hillsideSeep = streams(root, '地表下渗示意', seepage(mountainSpots, 3.2), 0x145aa5, 2.8, 1.4)
  const fieldSeep = streams(root, '地表下渗示意', seepage(farmlandSpots, 1.45), 0x145aa5, 1.15, .83)
  const lawnSeep = streams(root, '地表下渗示意', seepage(lawns, 1.45), 0x145aa5, 1.15, .83)

  let lastTime = 0
  return ({ time, mode, phase, urban, rain, heat }: CycleFrame, exposed = false) => {
    const dt = max(0, time - lastTime)
    lastTime = time
    const seaLand = mode === 'seaLand', ocean = mode === 'ocean', city = mode === 'urbanCompare'
    const mountain = mode === 'land' || seaLand
    const wet = phase.precipitation * rain * (exposed ? .78 : 1)
    const amount = exposed ? 0 : phase.condensation
    cloud(ocean ? offshore : city ? town : highland, amount, min(1, wet), time)
    mountainRain(mountain ? wet : 0, time)
    seaRain(ocean ? wet : 0, time)
    townRain(city ? wet : 0, time, urban)
    const heatRate = .55 + .45 * heat
    const evaporation = exposed ? 0 : phase.evaporation * heat
    const transpiration = exposed ? 0 : phase.transpiration * heat
    sea(seaLand ? evaporation : 0, dt, heatRate)
    offshoreVapor(ocean ? evaporation : 0, dt, heatRate)
    river(mode === 'land' ? evaporation : 0, dt, heatRate)
    townRiver(city ? evaporation : 0, dt, heatRate)
    fieldVapor(city && !urban ? evaporation : 0, dt, heatRate)
    lawnVapor(city && urban ? evaporation * .47 : 0, dt, heatRate)
    forest(mode === 'land' ? transpiration : 0, dt, heatRate)
    hedges(city && !urban ? transpiration : 0, dt, heatRate)
    street(city && urban ? transpiration * .46 : 0, dt, heatRate)
    for (const key of transfers) {
      transfer[key](key === mode && !exposed ? phase.transport : 0, dt, 1)
    }
    const rate = .76 + rain * .24
    const flow = phase.runoff * Math.sqrt(rain)
    const budget = partition(urban, rain)
    // 用本场降水量乘以各自份额，避免只按百分比显示而把大雨画成更少的下渗水。
    const infiltration = exposed ? 0 : phase.infiltration * Math.sqrt(rain * budget.infiltration / 58)
    hillsideSeep(mountain ? infiltration : 0, dt, 1)
    fieldSeep(city && !urban ? infiltration : 0, dt, 1)
    lawnSeep(city && urban ? infiltration : 0, dt, 1)
    slopes(mountain ? flow : 0, dt, rate)
    toSea(seaLand ? flow * (exposed ? 1.32 : 1) : 0, dt, rate)
    toLand(mode === 'land' ? flow : 0, dt, rate)
    const outflow = city ? flow * Math.sqrt(budget.runoff / 64) : 0
    throughTown(outflow, dt, rate * (urban ? 1.15 : .79))
    natural(!urban ? outflow : 0, dt, rate)
    paved(urban ? outflow : 0, dt, rate * 1.39)
  }
}
