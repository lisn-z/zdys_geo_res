import * as THREE from 'three'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { clamp, fbm, hash, mix, noise, smooth } from '@/components/common/landform-lab/math'
import { intervalLookup } from '@/components/common/landform-lab/terrain-buffers'

const { sin, cos, abs, exp, PI, hypot } = Math
const bell = (v: number) => exp(-v * v)
const road = (x: number) => -44 + 2.8 * sin(.072 * x) + 1.45 * sin(.146 * x + 1.29)
const headland = (x: number, z: number) => bell((x + 37) / 8) * bell((z + 38) / 5)
const woods = (x: number, z: number) => fbm(x * .055 + 76, z * .047) + .26 * smooth(50, 80, -z)

// 用内陆距离 d 建网。首两排完全平坦，使沙滩接缝两侧的顶点色和法线一致。
function elevation(x: number, d: number) {
  const dunes = smooth(27, 38, d) * (1 - smooth(38, 45, d)) * (1.3 * fbm(x / 9, d / 5) - .31)
  const shoulder = smooth(.8, 5.4, -road(x) - d)
  const rise = smooth(53, 119, d + 7 * sin(x / 17)) * (1 + .57 * smooth(110, 179, d))
  const ridge = fbm(x / 42, d / 29) + .27 * noise(x / 11, d / 12) + .14 * sin(x * .071 + d * .08)
  const valley = .34 + .66 * smooth(0, 42, abs(x - 8 + 17 * sin(d * .057)))
  return 3.4 + (dunes + 1.65 * headland(x, -d) * smooth(27, 35, d)) * shoulder
    + smooth(29, 64, d) * (1.3 + .57 * sin(x * .145) + .7 * noise(x * .125, d * .16))
    + rise * valley * (3 + 27 * ridge)
}

function landscape(root: THREE.Group) {
  const half: number[] = [], ds: number[] = []
  for (let x = 0; x <= 300; x += x < 108 ? 1 : 4) half.push(x)
  const xs = [...half.slice(1).reverse().map(x => -x), ...half]
  for (let d = 26; d <= 290; d += d < 74 ? 1 : d < 146 ? 3 : 6) ds.push(d)
  const n = xs.length, count = n * ds.length
  const points = new Float32Array(count * 3), colors = new Float32Array(count * 3)
  const indices: number[] = []
  const ix = intervalLookup(xs), iz = intervalLookup(ds)
  const sand = new THREE.Color('#dfc380'), pale = new THREE.Color('#c8b971')
  const olive = new THREE.Color('#91a752'), pasture = new THREE.Color('#76964c')
  const forest = new THREE.Color('#405f46'), c = new THREE.Color()
  ds.forEach((d, j) => xs.forEach((x, i) => {
    const k = j * n + i
    const patch = fbm(x * .12, d * .16), green = woods(x, -d)
    const margin = d + 5 * (patch - .5) + 1.7 * sin(x * .26)
    const bed = smooth(28, 35, margin) * smooth(27, 32, d)
    c.copy(sand).lerp(pale, bed).lerp(olive, smooth(31, 42, margin) * (.63 + .37 * patch))
    c.lerp(pasture, smooth(34, 56, margin)).lerp(forest, smooth(.43, .86, green) * bed)
    c.multiplyScalar(1 + bed * (.58 * (patch - .5) + .22 * (hash(k) - .5)))
    c.toArray(colors, k * 3)
    points.set([x, elevation(x, d), -d], k * 3)
    if (j && i) indices.push(k - n - 1, k - n, k - 1, k - 1, k - n, k)
  }))
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(points, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
  ground.name = '海滨草坡与远山'
  root.add(ground)

  // 建筑和树干取下方真实三角面的高度，避免坡上浮空。
  function height(x: number, z: number) {
    const i = ix(x), j = iz(-z), k = (i + j * n) * 3 + 1
    const u = (x - xs[i]!) / (xs[i + 1]! - xs[i]!), v = (-z - ds[j]!) / (ds[j + 1]! - ds[j]!)
    const a = points[k]!, b = points[k + 3]!, c = points[k + 3 * n]!, d = points[k + 3 * n + 3]!
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)
  }
  const occlusion = new Float32Array(count)
  function shade(x: number, z: number, rx: number, rz: number, opacity: number) {
    const last = ix(x + rx) + 1, end = iz(-z + rz) + 1
    for (let j = Math.max(2, iz(-z - rz)); j <= end; j++) {
      for (let i = ix(x - rx); i <= last; i++) {
        const k = i + j * n
        const d = ((xs[i]! - x) / rx) ** 2 + ((ds[j]! + z) / rz) ** 2
        if (d >= 1) continue
        const dark = Math.max(occlusion[k]!, opacity * (1 - d) ** .64)
        const a = (1 - dark) / (1 - occlusion[k]!)
        for (let ch = 0; ch < 3; ch++) colors[3 * k + ch]! *= a
        occlusion[k] = dark
      }
    }
  }
  return { height, shade }
}

type Point = [number, number, number]
type Local = (x: number, y: number, z: number) => Point

// 将建筑、路面和植株的木质部分合成一个静态网格。
function scenery(root: THREE.Group) {
  const p: number[] = [], colors: number[] = []
  const c = new THREE.Color()
  function tri(a: Point, b: Point, d: Point, tint: number) {
    c.setHex(tint)
    p.push(...a, ...b, ...d)
    for (let i = 0; i < 3; i++) colors.push(c.r, c.g, c.b)
  }
  function quad(a: Point, b: Point, d: Point, e: Point, tint: number) {
    tri(a, b, d, tint)
    tri(a, d, e, tint)
  }
  function local(x: number, y: number, z: number, turn = 0): Local {
    const co = cos(turn), si = sin(turn)
    return (u, h, v) => [x + u * co - v * si, y + h, z + u * si + v * co]
  }
  function tower(at: Local, y: number, h: number, r: number, top: number, tint: number, sides = 16) {
    const edge = (a: number, upper: boolean) => {
      const t = a * PI * 2 / sides, radius = upper ? top : r
      return at(cos(t) * radius, y + (upper ? h : 0), sin(t) * radius)
    }
    for (let i = 0; i < sides; i++) {
      quad(edge(i, false), edge(i + 1, false), edge(i + 1, true), edge(i, true), tint)
      if (top > .03) tri(edge(i, true), edge(i + 1, true), at(0, y + h, 0), tint)
    }
  }
  function finish() {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    mesh.name = '海岸公路、村舍与航标'
    root.add(mesh)
  }
  return { tri, quad, local, tower, finish }
}

export function createHinterland(root: THREE.Group): void {
  const { height, shade } = landscape(root)
  const { local, tri, quad, tower, finish } = scenery(root)
  let seed = 661
  const rand = () => hash(seed++)
  const occupied: [number, number, number][] = [[-37, -38, 3.5]]
  const roofColors = [0xb55b42, 0xc37551, 0x607783, 0xab5138, 0x7b8483, 0xd7885f]
  function house(x: number, z: number, w: number, d: number, h: number, angle: number) {
    const y = height(x, z)
    const at = local(x, y, z, angle), roof = roofColors[Math.floor(rand() * roofColors.length)]!
    const wall = rand() > .4 ? 0xfff2d4 : 0xe5ddd1
    const peak = h + d * (.37 + .18 * rand())
    const trim = hash(x) < .58 ? 0x665849 : 0x467676
    const floors = h > 2.28 ? 2 : 1
    occupied.push([x, z, hypot(w, d) + .2])
    shade(x - .9, z - .95, w + 2.2, d + 1.9, .56)
    for (const s of [-1, 1]) {
      quad(at(-w, -.8, s * d), at(w, -.8, s * d), at(w, h, s * d), at(-w, h, s * d), wall)
      quad(at(s * w, -.8, -d), at(s * w, -.8, d), at(s * w, h, d), at(s * w, h, -d), wall)
      tri(at(s * w, h, -d), at(s * w, h, d), at(s * w, peak, 0), wall)
      const edge = s * (d + .21), a = w + .21
      quad(at(-a, h - .045, edge), at(a, h - .045, edge), at(a, peak + .04, 0), at(-a, peak + .04, 0), roof)
      quad(at(-a, h - .16, edge), at(a, h - .16, edge), at(a, h - .045, edge), at(-a, h - .045, edge), trim)
      quad(at(-a, peak + .05, 0), at(a, peak + .05, 0), at(a, peak + .02, .13 * s), at(-a, peak + .02, .13 * s), 0x734535)
      if (s > 0 && hash(x + 29) > .37) {
        const h0 = h / floors * .83
        quad(at(-.63, h0, d), at(.63, h0, d), at(.63, h0 - .11, d + .48), at(-.63, h0 - .11, d + .48), trim)
        for (const u of [-.56, .56]) {
          quad(at(u, -.31, d + .44), at(u + .055, -.31, d + .44),
            at(u + .055, h0 - .08, d + .44), at(u, h0 - .08, d + .44), 0xd3be9a)
        }
      }
      for (let f = 0; f < floors; f++) {
        const xSide = s * (w + .026)
        const y0 = (f + .34) * h / floors, y1 = (f + .74) * h / floors
        quad(at(xSide, y0, -.28), at(xSide, y0, .28), at(xSide, y1, .28), at(xSide, y1, -.28), 0x546773)
        for (const u of [-.62, 0, .62]) {
          const bottom = u || f ? (f + .32) * h / floors : -.32
          const top = (f + .78) * h / floors
          const side = s * (d + .025)
          quad(at(w * u - .24, bottom, side), at(w * u + .24, bottom, side),
            at(w * u + .24, top, side), at(w * u - .24, top, side), u || f ? 0x3b5960 : trim)
          if (u && hash(x - 621) > .42) {
            quad(at(w * u - .34, bottom - .08, side), at(w * u + .34, bottom - .08, side),
              at(w * u + .34, bottom, side), at(w * u - .34, bottom, side), trim)
          }
        }
      }
    }
    if (rand() < .54) {
      const [u,,v] = at(w * .46, 0, -.38)
      tower(local(u, y, v), peak - .53, .9, .22, .22, 0xf5e6c9, 4)
    }
  }

  // 公路顺着沙丘背坡起伏。横断面贴地细分，避免路肩在弯道处穿坡。
  const lane = (x: number, d: number, lift = 0): Point => {
    const z = road(x) + d
    return [x, height(x, z) + .06 + lift, z]
  }
  for (let i = -244; i < 244; i++) {
    const x = i * .75, next = x + .75
    const band = (from: number, to: number, color: number, lift = 0) => {
      quad(lane(x, from, lift), lane(next, from, lift), lane(next, to, lift), lane(x, to, lift), color)
    }
    for (const s of [-1, 1]) {
      band(0, s * 1.29, 0x7e8684)
      band(s * 1.29, s * 1.36, 0xe6debf)
      band(s * 1.36, s * 1.72, 0xc9b08b)
    }
    if (i % 4 === 0) band(-.042, .042, 0xeee5bd, .024)
  }
  function drive(x: number, end: number) {
    const start = road(x), side = Math.sign(end - start)
    let previous = start
    const at = (s: number, z: number): Point => [x + s, height(x + s, z) + .04, z]
    for (let j = 1; j <= 18; j++) {
      const z = mix(start, end, j / 18)
      quad(at(-.5, previous), at(.5, previous), at(.5, z), at(-.5, z), 0xd5c39d)
      previous = z
    }
    occupied.push([x, start + side * 2.9, 1])
  }

  // 沿路的小村由几个疏密不同的院落组成，空隙保留草坡和林带。
  for (const x of [-91, -82, -67, -60, -54, -28, -19, -13, -6, 12, 19, 27, 39, 47, 54, 71, 82, 88]) {
    const z = road(x) - 4.7 - rand() * 3
    const angle = Math.atan(road(x + .5) - road(x - .5)) + (rand() - .5) * .33
    house(x, z, 1.44 + rand() * .85, 1.05 + rand() * .63, 1.49 + rand() * 1.35, angle)
    drive(x, z)
    if (abs(x) < 64 && rand() < .66) {
      const xx = x + 1.8 + rand()
      house(xx, z - 5.2, 1.2 + rand() * .56, 1.08 + rand() * .41, 1.55 + rand(), angle + .36)
    }
  }

  // 红白灯塔立在公路临海一侧的天然高地，灯室有挑台、栏杆和窗棂。
  const lx = -37, lz = -38, ly = height(lx, lz)
  const beacon = local(lx, ly, lz)
  const white = 0xfff5dd, red = 0xd54834, steel = 0x374850
  drive(lx, lz)
  house(-32.4, -38.2, 1.25, .93, 1.36, -.21)
  shade(lx, lz, 3.2, 2.85, .56)
  for (let k = 1; k <= 6; k++) shade(lx - .73 * k, lz - .67 * k, 1.68, 1.56, .36)
  tower(beacon, -1, 1.3, 1.83, 1.72, 0xb8a689)
  tower(beacon, .3, .44, 1.44, 1.35, white)
  for (let j = 0; j < 4; j++) tower(beacon, .74 + 1.4 * j, 1.4, 1.25 - j * .13, 1.12 - j * .13, j % 2 ? red : white)
  tower(beacon, 6.34, .25, .85, 1.31, steel)
  tower(beacon, 6.59, .13, 1.31, 1.31, white)
  tower(beacon, 6.72, .92, .71, .71, 0xfac36b, 10)
  tower(beacon, 7.64, .16, .92, .92, steel)
  tower(beacon, 7.8, .52, .94, .13, red)
  tower(beacon, 8.32, .43, .06, .02, steel, 6)
  for (let i = 0; i < 10; i++) {
    const a = i * PI / 5, b = (i + 1) * PI / 5
    const post = (t: number, r: number, y: number) => beacon(cos(t) * r, y, sin(t) * r)
    quad(post(a - .04, .72, 6.7), post(a + .04, .72, 6.7), post(a + .04, .72, 7.65), post(a - .04, .72, 7.65), steel)
    quad(post(a - .025, 1.24, 6.72), post(a + .025, 1.24, 6.72), post(a + .025, 1.24, 7.13), post(a - .025, 1.24, 7.13), steel)
    quad(post(a, 1.24, 7.08), post(b, 1.24, 7.08), post(b, 1.24, 7.14), post(a, 1.24, 7.14), steel)
  }
  quad(beacon(-.25, .3, 1.46), beacon(.25, .3, 1.46), beacon(.25, 1.46, 1.22), beacon(-.25, 1.46, 1.22), steel)
  for (let k = 1; k < 4; k++) {
    const radius = 1.27 - (k + .32) * .13
    const at = local(lx, ly + .98 + k * 1.4, lz, .43 * k)
    quad(at(-.11, 0, radius), at(.11, 0, radius), at(.11, .37, radius - .027), at(-.11, .37, radius - .027), steel)
  }

  const foliage = broadleafMaterial(undefined, '')
  const canopy = new THREE.InstancedMesh(branchGeometry(1), foliage, 3200)
  canopy.name = '海岸防护林与山林'
  const dummy = new THREE.Object3D(), tint = new THREE.Color()
  let count = 0
  for (let i = 0; i < 8500 && count < canopy.instanceMatrix.count; i++) {
    const x = (rand() - .5) * 272, z = -31 - 108 * rand() ** 1.58
    const scrub = z > road(x)
    const cover = woods(x, z)
    const chance = smooth(.39, .85, cover) * (scrub ? .66 * smooth(30, 37, -z) : 1)
    if (rand() > chance) continue
    const h = scrub ? .4 + rand() ** 2 * 1.64 : 1.45 + 3.95 * rand() ** 1.28
    const radius = h * (.31 + .22 * rand()) + (scrub ? .37 : 0)
    if (abs(z - road(x)) < 2 + radius * .73) continue
    if (z > -67 && occupied.some(([u, v, r]) => (x - u) ** 2 + (z - v) ** 2 < (r + radius) ** 2)) continue
    const y = height(x, z), trunk = scrub ? 0 : .18 * h
    const angle = rand() * PI * 2, r = .04 * h
    if (!scrub) {
      const at = local(x, y, z, angle)
      quad(at(-r, -.17, 0), at(r, -.17, 0), at(.3 * r, .68 * h, 0), at(-.3 * r, .68 * h, 0), 0x654832)
      quad(at(0, -.17, -r), at(0, -.17, r), at(0, .68 * h, .3 * r), at(0, .68 * h, -.3 * r), 0x5e4230)
    }
    dummy.position.set(x, y + trunk - .12, z)
    dummy.rotation.set(0, angle, (rand() - .5) * .23)
    dummy.scale.set(radius, h - trunk, radius * (.79 + rand() * .32))
    dummy.updateMatrix()
    canopy.setMatrixAt(count, dummy.matrix)
    tint.setHSL(.19 + rand() * .09, .29 + .17 * rand(), .19 + rand() * .18 + (scrub ? .09 : 0))
    canopy.setColorAt(count++, tint)
    shade(x - .29 * h, z - .26 * h, 1.32 * radius + .48, 1.21 * radius + .44, .61)
  }
  canopy.count = count
  root.add(canopy)

  // 沙丘迎海侧的矮草，只在零散的沙斑上生长。
  for (let i = 0; i < 1870; i++) {
    const x = (rand() - .5) * 187, z = -28.5 - 10.5 * rand()
    if (abs(z - road(x)) < 2 || noise(x * .51, z * .44) < .43 || rand() > smooth(28, 36, -z)) continue
    if (occupied.some(([u, v, r]) => (x - u) ** 2 + (z - v) ** 2 < r * r)) continue
    const at = local(x, height(x, z), z, rand() * PI)
    for (let j = 0; j < 4; j++) {
      const a = rand() * PI * 2, h = .12 + rand() * .51
      tri(at(-.12, -.055, .07 * j), at(.14, -.055, .07 * j),
        at(h * cos(a), h, h * sin(a) + .07 * j), rand() < .4 ? 0xc6b461 : 0x8a953e)
    }
  }
  finish()
}
