import * as THREE from 'three'
import type { Basin, Point } from './contract'

// Coordinates in the dam frame. +z is downstream, +x across the channel.
const yaw = Math.atan2(.65, .76)
const sine = Math.sin(yaw), cosine = Math.cos(yaw)
const siteX = -30.65, siteZ = .99
const concrete = 0xcec5ac, iron = 0x405866, steel = 0x788f97, ochre = 0xe6a043
const tau = Math.PI * 2
function world(x: number, y: number, z: number): Point {
  return [siteX + cosine * x + sine * z, y, siteZ - sine * x + cosine * z]
}

// Batch architecture, narrow girders and cables into a single static mesh.
// Colour variation per face keeps the small shapes legible from the valley.
function batch() {
  const xyz: number[] = [], rgb: number[] = []
  const color = new THREE.Color()
  function quad(a: Point, b: Point, c: Point, d: Point, dye: number, shade = 1) {
    xyz.push(...a, ...b, ...c, ...a, ...c, ...d)
    color.setHex(dye).multiplyScalar(shade)
    for (let i = 0; i < 6; i++) rgb.push(color.r, color.g, color.b)
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, dye: number) {
    const p = (i: number, j: number, k: number): Point => [x + w * i / 2, y + h * j, z + d * k / 2]
    const a = p(-1, 1, -1), b = p(-1, 1, 1), c = p(1, 1, 1), e = p(1, 1, -1)
    const f = p(-1, 0, -1), g = p(-1, 0, 1), h0 = p(1, 0, 1), m = p(1, 0, -1)
    quad(a, b, c, e, dye)
    quad(a, f, g, b, dye, .85)
    quad(b, g, h0, c, dye, .73)
    quad(c, h0, m, e, dye, .46)
    quad(e, m, f, a, dye, .53)
    quad(f, m, h0, g, dye, .39)
  }
  function tube(a: Point, b: Point, r: number, dye: number, n = 6, cap = false) {
    const axis = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    const u = Math.abs(axis.y) > .999 ? new THREE.Vector3(1, 0, 0)
      : new THREE.Vector3(axis.z, 0, -axis.x).normalize()
    const v = new THREE.Vector3().crossVectors(axis, u)
    function ring(p: Point, i: number): Point {
      const a = r * Math.cos(tau * i / n), b = r * Math.sin(tau * i / n)
      return [p[0] + u.x * a + v.x * b, p[1] + v.y * b, p[2] + u.z * a + v.z * b]
    }
    for (let i = 0; i < n; i++) {
      const c = ring(a, i), d = ring(b, i), e = ring(b, i + 1), f = ring(a, i + 1)
      quad(c, d, e, f, dye, .68 + .27 * Math.sin((i + .5) * tau / n - .44))
      if (cap) { quad(a, c, f, a, dye, .58); quad(b, e, d, b, dye) }
    }
  }
  function post(x: number, y: number, z: number, r: number, h: number, dye: number) {
    tube([x, y, z], [x, y + h, z], r, dye, 18, true)
  }
  function mesh(name: string, material: THREE.Material) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    const item = new THREE.Mesh(geo, material)
    item.name = name
    return item
  }
  return { quad, box, tube, post, mesh }
}
type Works = ReturnType<typeof batch>

function dam({ quad, box, tube }: Works) {
  const face = (y: number) => .395 + .276 * (6.074 - y)
  const segment = (x0: number, x1: number, crest: number, shade: number) => {
    const a: Point = [x0, crest, -.524], b: Point = [x1, crest, -.524]
    const c: Point = [x1, crest, face(crest)], d: Point = [x0, crest, face(crest)]
    const p: Point = [x0, 2.23, -.524], q: Point = [x1, 2.23, -.524]
    const r: Point = [x1, 2.23, face(2.23)], s: Point = [x0, 2.23, face(2.23)]
    quad(a, b, c, d, concrete)
    quad(a, b, q, p, concrete, .61)
    quad(a, d, s, p, concrete, .77)
    quad(c, b, q, r, concrete, .49)
    const edge = (x: number, y: number): Point => [x, y, face(y)]
    const levels = [2.23, 3.55, 4.23, 4.94, crest]
    for (let i = 1; i < levels.length; i++) {
      const lo = levels[i - 1]!, hi = levels[i]!
      quad(edge(x0, lo), edge(x1, lo), edge(x1, hi), edge(x0, hi), concrete,
        shade * [.53, .67, .764, .812][i - 1]!)
    }
    tube(d, s, .012, 0x807c72, 4)
  }
  const joints = [-4.37, -3.29, -2.31, -1.13, .274, 1.266, 2.32, 3.25, 4.37]
  for (let i = 1; i < joints.length; i++) {
    segment(joints[i - 1]!, joints[i]!, i === 4 ? 5.383 : 6.074, i % 2 ? 1 : .92)
  }
  box(0, 6.072, -.084, 8.45, .078, .947, 0xe0d7c0)
  box(0, 6.151, -.126, 8.32, .014, .454, 0x848988)
  for (const z of [-.489, .316]) {
    box(.133, 6.15, z, 7.68, .062, .069, concrete)
    box(.133, 6.336, z, 7.68, .022, .029, iron)
    for (let j = -12; j <= 12; j++) box(.313 * j + .133, 6.207, z, .023, .133, .024, iron)
  }
  box(-2.927, 6.156, -.317, .647, .498, .396, 0xe6e5d3)
  box(-2.927, 6.345, -.104, .618, .236, .046, 0x416375)
  box(-2.927, 6.649, -.317, .743, .065, .502, 0x417589)
  for (const x of [-3.188, -2.934, -2.689]) box(x, 6.336, -.073, .026, .263, .027, 0xcacbc0)
  // Service gates and hoists span two separate spillway bays.
  for (const x of [-1.095, -.425, .245]) {
    box(x, 5.34, .148, .104, 1.26, .601, concrete)
    box(x, 6.54, .147, .151, .125, .656, iron)
  }
  box(-.425, 6.637, .151, 1.63, .08, .64, ochre)
  for (const x of [-.761, -.089]) {
    box(x, 5.606, .33, .56, .447, .137, 0x284959)
    for (let j = 0; j < 3; j++) box(x, 5.65 + .143 * j, .41, .575, .042, .041, steel)
    box(x, 6.718, .129, .334, .123, .35, 0xbc6a2e)
    box(x, 6.841, .129, .35, .029, .356, 0x6d5243)
  }
  // Upstream intake screens, independent of the spillway gates.
  for (const x of [.967, 1.906]) {
    box(x, 4.72, -.696, .676, 1.25, .342, iron)
    for (let i = -3; i <= 3; i++) box(x + i * .085, 4.78, -.89, .023, 1.196, .048, steel)
    box(x, 5.988, -.69, .76, .097, .493, concrete)
  }
}

// Local +y is the common axis of the turbine runner and generator rotor.
// Cut away the downstream wall and the front part of the roof for viewing.
function powerhouse({ box, tube, post }: Works) {
  box(1.566, 2.436, 2.1, 2.16, 1.35, 1.635, 0xa69e8c)
  box(1.566, 3.758, 2.1, 2.31, .093, 1.745, 0xd5cdb8)
  box(1.57, 3.852, 2.148, 2.167, .02, 1.584, 0x52666c)
  for (const z of [1.52, 2.81]) {
    for (const x of [.496, 2.601]) box(x, 3.839, z, .091, 1.226, .106, 0xf2dcb3)
  }
  box(1.55, 4.31, 1.492, 2.162, .651, .049, 0x4f7983)
  for (let i = 0; i < 8; i++) box(.51 + i * .296, 4.31, 1.524, .032, .675, .06, 0xe0cd9f)
  box(2.595, 3.852, 2.17, .123, 1.055, 1.344, 0xe8dfbc)
  box(1.543, 4.979, 1.537, 2.43, .115, .614, 0x417589)
  for (let i = 0; i < 13; i++) box(.403 + i * .19, 5.087, 1.537, .022, .027, .605, 0x65a0ab)
  for (const x of [.49, 2.593]) box(x, 4.948, 2.169, .098, .106, 1.409, iron)
  box(1.537, 4.956, 2.766, 2.227, .092, .121, ochre)
  for (const x of [.967, 1.906]) {
    post(x, 3.868, 2.269, .417, .174, 0x317480)
    post(x, 4.038, 2.269, .428, .049, 0xd2d7c7)
    post(x, 4.088, 2.269, .372, .025, 0x225466)
    // Outer interrupted stator ring makes rotation clear from above.
    for (let i = 0; i < 16; i++) {
      const a = i * tau / 16
      const u = x + .372 * Math.cos(a), v = 2.269 + .372 * Math.sin(a)
      box(u, 4.089, v, .048, .094, .048, i % 2 ? 0xc58236 : 0xcda357)
    }
  }
  // Transformer bushings and radiator fins beside the machine hall.
  box(2.89, 3.49, 2.274, .617, .857, .982, 0xb7b5a1)
  box(2.9, 4.349, 2.27, .491, .511, .699, 0x527b74)
  for (let k = 0; k < 7; k++) box(2.877, 4.381, 2 + k * .089, .569, .437, .026, 0x395454)
  for (const d of [-.214, 0, .214]) {
    tube([2.901, 4.82, 2.276 + d], [2.901, 5.113, 2.276 + d], .029, iron)
    for (const y of [4.92, 4.98, 5.04]) post(2.901, y, 2.276 + d, .053, .029, 0x9dceca)
  }
}

function rotor(material: THREE.Material) {
  const part = batch()
  for (let i = 0; i < 8; i++) {
    const pt = (r: number, phase: number, y: number): Point => {
      const a = tau * i / 8 + phase
      return [r * Math.cos(a), y, r * Math.sin(a)]
    }
    part.quad(pt(.077, 0, 0), pt(.337, .37, .051), pt(.338, .752, .121), pt(.077, .62, .087),
      i % 4 === 0 ? 0xf8ad35 : 0xb2d9d9)
  }
  part.post(0, .003, 0, .082, .298, 0xb5cdcf)
  part.post(0, .216, 0, .205, .14, 0xcc7944)
  part.post(0, .346, 0, .218, .044, 0x554b3e)
  part.post(0, .39, 0, .175, .036, 0xf6c361)
  part.box(.077, .426, 0, .151, .009, .063, 0x5e4439)
  return part.mesh('水轮机与发电机转子', material)
}

type Section = [x: number, y: number, z: number, radius: number]

// Flow strips follow the sloping apron, the inspection windows of the two
// penstocks and the tailrace. Only the last two depend on generator state.
function waterways({ box, tube, quad }: Works) {
  const xyz: number[] = [], coords: number[] = [], index: number[] = []
  function strip(sections: Section[], kind: number) {
    let distance = 0
    for (let i = 0; i < sections.length; i++) {
      const [x, y, z, r] = sections[i]!, a = sections[i - 1] ?? sections[i]!
      if (i) distance += Math.hypot(x - a[0], y - a[1], z - a[2])
      const k = xyz.length / 3
      xyz.push(x - r, y, z, x + r, y, z)
      coords.push(-1, distance, kind, 1, distance, kind)
      if (i) index.push(k - 2, k, k - 1, k, k + 1, k - 1)
    }
  }
  for (const x of [-.761, -.089]) {
    const chute: Section[] = [[x, 5.66, -.542, .251], [x, 5.568, .14, .251], [x, 5.555, .587, .251],
      [x, 5.488, .74, .247], [x, 5.273, .856, .246], [x, 4.92, .993, .236],
      [x * .92, 4.14, 1.238, .232], [x * .79, 3.476, 1.475, .21],
      [x * .71, 3.284, 1.662, .213], [x * .658, 3.164, 1.921, .217],
      [x * .65, 2.98, 2.433, .219]]
    strip(chute, 0)
    for (let i = 1; i < chute.length - 2; i++) {
      const a = chute[i - 1]!, b = chute[i]!
      const edge = (v: Section, side: number, h: number): Point => [v[0] + side * v[3], v[1] + h, v[2]]
      quad(edge(a, -1, -.077), edge(a, 1, -.077), edge(b, 1, -.077), edge(b, -1, -.077), 0x486d78)
      for (const side of [-1, 1]) {
        quad(edge(a, side, .061), edge(b, side, .061), edge(b, side, -.177), edge(a, side, -.177), 0x958f83)
        tube(edge(a, side, .06), edge(b, side, .06), .049, concrete, 6)
      }
    }
  }
  for (const x of [.967, 1.906]) {
    const points: Point[] = [[x, 5.48, .396], [x, 5.48, .716], [x, 5.325, .89],
      [x, 4.356, 1.26], [x, 4.15, 1.434], [x, 4.024, 1.716], [x, 4.024, 2.27]]
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!
      tube(a, b, .176, 0x2c6575, 16, true)
      for (const t of i === 3 ? [.09, .545, .91] : [.052]) {
        const ring = (u: number): Point => [x, a[1] + u * (b[1] - a[1]), a[2] + u * (b[2] - a[2])]
        tube(ring(t), ring(t + .065), .196, 0x9aa9a0, 16)
      }
    }
    strip([[x, 5.65, .53, .086], [x, 5.65, .757, .086], [x, 5.426, 1.038, .086],
      [x, 4.455, 1.437, .086], [x, 4.303, 1.574, .079], [x, 4.19, 1.781, .067]], 1)
  }
  box(.851, 3.181, 2.922, .557, .317, .053, 0x234556)
  box(.85, 3.49, 2.953, .703, .094, .186, concrete)
  strip([[.851, 3.285, 2.94, .256], [.79, 3.27, 3.071, .247], [.573, 3.14, 3.242, .216],
    [.342, 2.931, 3.474, .21], [.254, 2.787, 3.657, .174]], 2)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('course', new THREE.Float32BufferAttribute(coords, 3))
  geometry.setIndex(index)
  const clock = { value: 0 }, power = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), clock, power },
    side: THREE.DoubleSide, fog: true, transparent: true, depthWrite: false, forceSinglePass: true,
    vertexShader: /* glsl */ `
      attribute vec3 course;
      varying vec3 path;
      #include <fog_pars_vertex>
      void main() {
        path = course;
        vec4 mvPosition = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float clock, power;
      varying vec3 path;
      #include <fog_pars_fragment>
      void main() {
        if (path.z > 1.5 && power < .5) discard;
        float down = path.y - clock * 2.33;
        float across = path.x + .057 * sin(down * 5. + path.x * 7.);
        float waves = sin(13. * across + 2. * down) + .6 * sin(24.*across+7.*down);
        float streak = smoothstep(-.64,.93,waves);
        vec3 dye = mix(vec3(.07,.489,.609),vec3(.71,.929,.945),streak);
        dye = mix(dye,vec3(.92,.985,1.),smoothstep(2.1,3.1,path.y)*.53);
        float alpha = 1. - smoothstep(4.08,4.72,path.y+.091*waves);
        if(path.z > 1.5) alpha = 1. - smoothstep(.54,.997,path.y+.052*waves);
        if (path.z > .5 && path.z < 1.5) {
          float stripe = smoothstep(.24,.82,cos(12.*(down+.086*abs(path.x))));
          dye = mix(vec3(.034,.121,.169), mix(vec3(.02,.53,.69),vec3(.77,1.,1.),stripe),power);
        }
        gl_FragColor = vec4(dye,alpha);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.renderOrder = 1
  mesh.name = '溢流、引水及发电尾水'
  return { mesh, update(time: number, running: boolean) { clock.value = time; power.value = running ? 1 : 0 },
    dispose() { geometry.dispose(); material.dispose() } }
}

// Water drops rise from both spillway outlets. The smaller tailrace spray
// stops with the turbines, independently of flow through the spillway.
function outflow() {
  const geometry = new THREE.BufferGeometry()
  const coords = new Float32Array(264 * 3)
  for (let i = 0; i < 264; i++) {
    coords[3 * i] = i * .61803399 % 1
    coords[3 * i + 1] = i * .75487766 % 1
    coords[3 * i + 2] = i * .41421356 % 1
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(coords, 3))
  const clock = { value: 0 }, power = { value: 0 }, viewport = { value: new THREE.Vector2() }
  const material = new THREE.ShaderMaterial({
    uniforms: { clock, power, viewport },
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float clock, power;
      uniform vec2 viewport;
      varying float opacity;
      void main(){
        float t = fract(clock * (.84 + position.x) + position.y);
        float tail = step(.72,position.z);
        float plume = step(.61,position.x);
        float arc = 4. * t * (1.-t);
        float x = mix(-.269 + (position.x-.5)*.964, .343 + (position.x-.5)*.454, tail);
        float z = mix(1.89,3.372,tail) + t * mix(.817,.42,plume);
        float y = 3.447 - .168 * z + arc * mix(.022,.235*position.y,plume);
        vec4 mv = modelViewMatrix * vec4(x,y,z,1.);
        gl_Position = projectionMatrix * mv;
        float r = mix(.038+.075*position.y, .011+.015*position.z, plume);
        gl_PointSize = clamp(r * viewport.y * projectionMatrix[1][1] / max(.1,-mv.z), 1., 44.);
        opacity = arc * mix(.57,.92,plume) * mix(1.,power,tail);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float opacity;
      void main(){
        gl_FragColor = vec4(.806,.975,1.,opacity*(1.-smoothstep(.127,.5,length(gl_PointCoord-.5))));
        #include <colorspace_fragment>
      }
    `,
  })
  const points = new THREE.Points(geometry, material)
  points.name = '溢流消能与尾水白沫'
  points.frustumCulled = false
  points.renderOrder = 2
  points.onBeforeRender = renderer => { renderer.getDrawingBufferSize(viewport.value) }
  return { points, update(time: number, running: boolean) { clock.value = time; power.value = running ? 1 : 0 },
    dispose() { geometry.dispose(); material.dispose() } }
}

function grid(basin: Basin, part: Works) {
  const { tube, box } = part
  function terrain(x: number, z: number) {
    const p = world(x, 0, z)
    return basin.height(p[0], p[2])
  }
  function tower(x: number, z: number) {
    const y = terrain(x, z) + .417
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      const u = x + i * .302, v = z + j * .302
      const h = terrain(u, v) - .212
      box(u, h, v, .173, y - h, .16, 0x988f76)
      const point = (k: number, side: number): Point => {
        const r = .302 - k * .044
        return [x + i * r, y + .405 * k, z + j * side * r]
      }
      tube(point(0, 1), point(5, 1), .027, iron)
      for (let k = 0; k < 5; k++) {
        tube(point(k, 1), point(k + 1, -1), .017, steel, 4)
        const to = point(k + 1, 1)
        to[0] = 2 * x - to[0]
        tube(point(k, 1), to, .015, iron, 4)
      }
      tube(point(5, 1), [x, y + 2.65, z], .031, iron)
    }
    for (const side of [-1, 1]) {
      tube([x, y + 2.066, z], [x, y + 2.115, z + side * .764], .034, iron)
      tube([x, y + 1.77, z], [x, y + 2.115, z + side * .764], .023, iron)
      tube([x, y + 2.115, z + side * .764], [x, y + 1.96, z + side * .764], .039, 0x427470)
    }
    return (i: number): Point => [x, y + (i ? 1.96 : 2.65), z + i * .764]
  }
  const near = tower(3.685, 2.906), crest = tower(7.47, 4.14), far = tower(13.7, 6.44)
  function cable(a: Point, b: Point) {
    let last = a
    for (let j = 1; j <= 16; j++) {
      const u = j / 16
      const next: Point = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 1.54 * u * (1 - u),
        a[2] + (b[2] - a[2]) * u]
      tube(last, next, .012, 0x364545, 4)
      last = next
    }
  }
  for (const i of [-1, 0, 1]) {
    tube([2.901, 5.113, 2.276 + i * .214], near(i), .012, 0x354848, 4)
    cable(near(i), crest(i))
    cable(crest(i), far(i))
  }
  const p = near(0)
  basin.anchors.pylon = world(...p)
}

export function createHydro(basin: Basin) {
  const group = new THREE.Group()
  group.position.set(siteX, 0, siteZ)
  group.rotation.y = yaw
  group.name = '西支流水库与水电站'
  const fixed = batch()
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  dam(fixed)
  powerhouse(fixed)
  grid(basin, fixed)
  const water = waterways(fixed)
  const foam = outflow()
  const works = fixed.mesh('坝体、泄洪闸、发电厂房和输电线路', material)
  const first = rotor(material), second = new THREE.Mesh(first.geometry, material)
  first.position.set(.967, 4.116, 2.269)
  second.position.set(1.906, 4.116, 2.269)
  group.add(works, first, second, water.mesh, foam.points)
  basin.anchors.dam = [-30.15, 5.1, 1.49]
  basin.anchors.reservoir = [-34.47, 5.71, -1.97]
  basin.anchors.turbine = world(1.423, 4.34, 2.269)
  basin.anchors.tailrace = world(.41, 3.011, 3.259)
  let previous: number | undefined
  function update(timeSeconds: number, running: boolean) {
    const dt = previous === undefined ? 0 : Math.max(0, Math.min(.17, timeSeconds - previous))
    previous = timeSeconds
    if (running) {
      first.rotation.y = (first.rotation.y + dt * 4.91) % tau
      second.rotation.y = first.rotation.y + .32
    }
    water.update(timeSeconds, running)
    foam.update(timeSeconds, running)
  }
  function dispose() {
    works.geometry.dispose()
    first.geometry.dispose()
    material.dispose()
    water.dispose()
    foam.dispose()
    group.clear()
  }
  return { group, update, dispose }
}
