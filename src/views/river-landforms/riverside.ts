import * as THREE from 'three'
import type { Basin, Point } from './contract'

export const uses = [
  { key: 'dam', name: '大坝发电', at: [-30.15, 5.1, 1.49], eye: [-25.34, 10.51, 11.46], text: '大坝抬高上游水位，形成落差。水沿压力管道带动水轮机，发电机随轴旋转，尾水回到下游。切换机组，比较溢流和发电用水。' },
  { key: 'village', name: '阶地聚落', at: [-11.3, 2.97, -.36], eye: [-3.7, 8.3, 7.4], text: '房屋建在较高、较平的阶地上。沿着村前的路向河边看，涨水时低滩先被淹，高处村落受淹的可能性较小。' },
  { key: 'bridge', name: '跨河交通', at: [-3, 2, -2], eye: [.5, 5.9, 7.9], text: '桥位选择相对顺直、狭窄的河段，桥台落在两岸。观察洪水位与桥面之间还留有多少空间。' },
  { key: 'farm', name: '平原灌溉', at: [-4.5, 1.2, 12.1], eye: [4, 9.5, 18.3], text: '平坦的冲积平原便于耕作。沿着蓝色水渠找泵站，河水被提到高于河面的农田，再分配到田块。' },
  { key: 'port', name: '河港航运', at: [-.6, .65, 28.4], eye: [7.55, 6.8, 23.8], text: '码头接通陆路和水运。向下游看，河口沙洲会改变航道，航运还要考虑水深和泥沙淤积。' },
] as const
export type UseId = typeof uses[number]['key']

const eastRoad = (x: number) => -2 + .087 * (x - 3.2) ** 2
export function inSettlement(x: number, z: number) {
  if (x < -15 && x > -37) {
    const u = .76 * (x + 30.65) - .65 * (z - .99), s = .65 * (x + 30.65) + .76 * (z - .99)
    if (Math.abs(u) < 4.42 && s > -.88 && s < 1.48 || u > -.72 && u < 4.36 && s > 0 && s < 4) return true
    if (u > 3.6 && u < 14.53 && Math.abs(s - 2.84 - .35 * (u - 3.65)) < .96) return true
  }
  return (Math.abs(x + 12.1) < 2.6 && Math.abs(z) < 2.72)
    || (x > -10.64 && x < 4.6 && Math.abs(z + 2) < .93)
    || (x > 3.2 && x < 9.3 && Math.abs(z - eastRoad(x)) < .55)
    || (x > -10.72 && x < 1.58 && z > 9 && z < 15.4)
    || (x > -6.96 && x < 1.95 && z > 26.35 && z < 30.43)
}

// Static present-day features share a single vertex-colour draw call.
// The ground is sampled before the flood, so neither the deck nor the
// abutments rise with the river. No buildings travel back in geological time.
export function createRiverside(basin: Basin) {
  const group = new THREE.Group()
  group.name = '人地关系'
  const ground = basin.height
  const pts: number[] = [], cols: number[] = []
  const color = new THREE.Color()
  function tri(a: Point, b: Point, c: Point, hex: number, brightness = 1) {
    pts.push(...a, ...b, ...c)
    color.setHex(hex).multiplyScalar(brightness)
    for (let i = 0; i < 3; i++) cols.push(color.r, color.g, color.b)
  }
  function quad(a: Point, b: Point, c: Point, d: Point, hex: number, brightness = 1) {
    tri(a, b, c, hex, brightness)
    tri(a, c, d, hex, brightness)
  }
  // y is the bottom face. Keep soffits closed when looking up from water level.
  function box(x: number, y: number, z: number, w: number, h: number, d: number, hex: number) {
    const p = (r: number, t: number, v: number): Point => [x + r * w / 2, y + t * h, z + v * d / 2]
    const a = p(-1, 1, -1), b = p(-1, 1, 1), c = p(1, 1, 1), e = p(1, 1, -1)
    quad(a, b, c, e, hex)
    quad(a, p(-1, 0, -1), p(-1, 0, 1), b, hex, .84)
    quad(b, p(-1, 0, 1), p(1, 0, 1), c, hex, .71)
    quad(c, p(1, 0, 1), p(1, 0, -1), e, hex, .51)
    quad(e, p(1, 0, -1), p(-1, 0, -1), a, hex, .56)
    quad(p(-1, 0, -1), p(1, 0, -1), p(1, 0, 1), p(-1, 0, 1), hex, .36)
  }
  function beam(a: Point, b: Point, size: number, hex: number) {
    const along = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a)).normalize()
    const u = Math.abs(along.y) > .999 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(along.z, 0, -along.x).normalize()
    const v = new THREE.Vector3().crossVectors(along, u)
    const corner = (p: Point, k: number): Point => {
      const m = k === 0 || k === 3 ? -size / 2 : size / 2, n = k < 2 ? -size / 2 : size / 2
      return [p[0] + u.x * m + v.x * n, p[1] + v.y * n, p[2] + u.z * m + v.z * n]
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      quad(corner(a, i), corner(a, j), corner(b, j), corner(b, i), hex, i < 2 ? .57 : .98)
    }
  }
  // Fine ground-following tessellation avoids hovering fields or paths.
  function plot(x: number, z: number, w: number, d: number, hex: number, bias = .026) {
    const p = (s: number, t: number): Point => [s, ground(s, t) + bias, t]
    const n = Math.ceil(w / .29), m = Math.ceil(d / .29)
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const u = x + w * i / n, v = z + d * j / m
      quad(p(u, v), p(u + w / n, v), p(u + w / n, v + d / m), p(u, v + d / m),
        hex, .985 + .045 * Math.sin(13 * u + v * 17))
    }
  }
  const wood = 0x785039
  function house(x: number, z: number, size: number, roof: number) {
    const y = ground(x, z) + .071
    const part = (u: number, h: number, v: number, w: number, rise: number, d: number, dye: number) =>
      box(x + u * size, y + h * size, z + v * size, w * size, rise * size, d * size, dye)
    part(0, -.23, 0, .816, .244, .61, 0x94846c)
    part(0, .01, 0, .75, .462, .52, 0xffedc7)
    part(0, .012, .263, .137, .304, .014, 0x663924)
    part(0, -.052, .301, .19, .077, .126, 0xd6bc8c)
    part(0, .452, 0, .894, .033, .675, wood)
    for (const i of [-1, 1]) {
      part(i * .236, .154, .266, .114, .157, .016, 0x34535d)
      part(i * .236, .145, .275, .14, .023, .052, wood)
      part(i * .236, .157, .279, .012, .155, .013, 0xe7cd91)
      part(i * .376, .162, 0, .014, .159, .15, 0x385361)
      part(i * .355, .012, .265, .025, .442, .019, wood)
      const a: Point = [x - .46 * size, y + .472 * size, z + i * .353 * size]
      const b: Point = [x + .46 * size, a[1], a[2]]
      const c: Point = [x + .304 * size, y + .722 * size, z], d: Point = [x - .304 * size, c[1], z]
      quad(a, b, c, d, roof, i === 1 ? 1 : .64)
      tri([x + i * .46 * size, a[1], z - .353 * size], [x + i * .46 * size, a[1], z + .353 * size],
        i === 1 ? c : d, roof, i === 1 ? .56 : .84)
    }
    part(0, .712, 0, .672, .024, .05, 0x613f32)
    if (size > .9) {
      part(-.198, .55, -.112, .081, .232, .083, 0x956248)
      part(-.198, .779, -.112, .106, .024, .105, 0xc69062)
    }
  }

  // A compact village and two lanes on the higher terrace. The middle
  // street leads to the stone steps and the west approach to the bridge.
  function village() {
    plot(-14.08, -.91, 3.64, .33, 0xcba376)
    plot(-12.766, -2.19, .244, 4.14, 0xc9a673, .034)
    plot(-12.63, .26, 2.04, .245, 0xdab382)
    plot(-12.58, -.58, .94, .84, 0xdab789)
    const sites = [
      [-13.46, -1.586, 1.09], [-12.08, -1.566, .95], [-10.98, -1.51, .79],
      [-13.38, -.074, .96], [-11.17, -.18, .945], [-13.59, .958, .802],
      [-12.02, .963, .94], [-10.998, 1.124, 1.06], [-13.03, 1.873, .74],
    ] as const
    for (const [i, [x, z, scale]] of sites.entries()) {
      house(x, z, scale, [0x9e462e, 0x617480, 0xbf6536, 0x874335][i % 4]!)
    }
    for (let i = 0; i < 8; i++) {
      const x = -14.05 + .434 * i, y = ground(x, -2.17)
      box(x, y - .08, -2.17, .044, .27, .05, wood)
      if (i) beam([x - .434, ground(x - .434, -2.17) + .13, -2.17], [x, y + .13, -2.17], .032, wood)
    }
    // Fit each tread between two cross sections of the terrace scarp.
    const step = (i: number, side: number, y?: number): Point => {
      const x = -10.545 + 1.393 * i / 15 + side * .142
      const z = -.722 - 1.278 * i / 15 + side * .154
      return [x, y ?? ground(x, z), z]
    }
    for (let i = 0; i < 15; i++) {
      const y = Math.max(step(i, 1)[1], step(i + 1, 1)[1]) + .036
      const a = step(i, -1, y), b = step(i, 1, y)
      const c = step(i + 1, 1, y), d = step(i + 1, -1, y)
      quad(a, b, c, d, i % 2 ? 0xc2a27a : 0xb49a79)
      quad(c, d, step(i + 1, -1), step(i + 1, 1), 0x998365)
      quad(b, c, step(i + 1, 1), step(i, 1), 0x897560)
    }
  }

  function bridge() {
    const deck = 2.28, z = -2
    const piers = [-7.27, -4.88, -1.12, 1.27]
    const stone = 0xc6b396
    for (let i = 0; i < piers.length; i++) {
      const x = piers[i]!
      const y = Math.min(ground(x, z), ground(x, z - .36), ground(x, z + .36)) - .22
      box(x, y, z, .29, deck - .08 - y, .81, 0x9c917e)
      box(x, deck - .22, z, .386, .14, .89, stone)
      if (i === 0) continue
      const start = piers[i - 1]!, r = (x - start) / 2
      const apex = deck - .2
      const arch = (k: number, side: number, lip: number): Point => {
        const theta = Math.PI * k / 15
        return [start + r - r * Math.cos(theta), apex - .61 + .61 * Math.sin(theta) + lip, z + side * .348]
      }
      for (let k = 0; k < 15; k++) {
        quad(arch(k, -1, 0), arch(k + 1, -1, 0), arch(k + 1, 1, 0), arch(k, 1, 0), 0x655743)
        for (const side of [-1, 1]) {
          const a = arch(k, side, .085), b = arch(k + 1, side, .085)
          quad(arch(k, side, 0), arch(k + 1, side, 0), b, a, k % 2 ? 0xa79b87 : 0xb8a38a)
          quad(a, b, [b[0], deck - .08, b[2]], [a[0], deck - .08, a[2]], stone, side > 0 ? .84 : .63)
        }
      }
    }
    box(-3, deck - .081, z, 8.87, .081, .754, 0xd7b681)
    for (const side of [-1, 1]) {
      const edge = z + side * .35
      box(-3, deck + .157, edge, 8.87, .036, .047, 0x644532)
      box(-3, deck + .068, edge, 8.87, .024, .03, wood)
      for (let j = -13; j <= 13; j++) {
        const post = j % 4 === 0
        box(-3 + .337 * j, deck, edge, post ? .082 : .036, post ? .224 : .163, post ? .08 : .04,
          post ? 0xd4c5a5 : wood)
      }
      // Both ramps meet the bridge deck and descend to real abutments.
      const x0 = -3 + 4.434 * side, x1 = x0 + 1.79 * side
      const p = (x: number, top: boolean, across: number): Point => {
        const v = z + across * .372
        return [x, top ? (x === x0 ? deck : ground(x, v) + .042) : ground(x, v) - .106, v]
      }
      quad(p(x0, true, -1), p(x0, true, 1), p(x1, true, 1), p(x1, true, -1), 0xd2ab79)
      for (const k of [-1, 1]) {
        quad(p(x0, true, k), p(x1, true, k), p(x1, false, k), p(x0, false, k), 0x93836a)
      }
    }
    const verge = (i: number, side: number): Point => {
      const x = 3.19 + i * .145, z = eastRoad(x) + side * (.292 - .0057 * i)
      return [x, ground(x, z) + .037, z]
    }
    for (let i = 0; i < 44; i++) {
      quad(verge(i, -1), verge(i, 1), verge(i + 1, 1), verge(i + 1, -1), 0xc3a174, 1 - .004 * i)
    }
  }

  function farm() {
    const wheat = [0xb3c54a, 0xe4b842, 0x80ac47, 0xdad36b, 0x7d9d34, 0x9bc861]
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const x = -10.04 + i * 2.267, z = 9.552 + j * 1.326
      const crop = wheat[(i * 2 + j * 3 + (j > 1 ? 1 : 0)) % wheat.length]!
      plot(x, z, 2.135, 1.149, 0x82913c)
      for (let k = 0; k < 7; k++) plot(x, z + .164 * k, 2.135, .137, crop, .044)
    }
    // Raised, lined flumes. Their sills stay above even the highest plot.
    function flume(x: number, z: number, w: number, d: number, y: number) {
      const horizontal = w > d
      box(x, .768, z, w, y - .787, d, 0xa99770)
      box(x, y - .019, z, w, .019, d, 0x43b9c8)
      for (const side of [-1, 1]) {
        if (!horizontal && side < 0) continue
        box(x + (horizontal ? 0 : side * w / 2), y - .02, z + (horizontal ? side * d / 2 : 0),
          horizontal ? w : .037, .043, horizontal ? .037 : d, 0xf1d8a4)
      }
    }
    flume(-.846, 12.109, .169, 5.454, 1.226)
    for (let i = 0; i < 3; i++) {
      const z = 9.462 + i * 2.646, y = 1.2 - i * .057
      flume(-5.507, z, 9.156, .134, y)
      if (i < 2) box(-.93, 1.206, z + 1.323, .037, .043, 2.512, 0xf1d8a4)
      box(-.937, y, z, .025, 1.226 - y, .131, 0x62d1d8)
      // Short turnouts feed the individual plots.
      for (let k = 0; k < 4; k++) {
        const x = -9.65 + k * 2.267
        for (const side of i === 1 ? [-1, 1] : [i === 0 ? 1 : -1]) {
          const outlet = z + .226 * side
          beam([x, y + .032, z], [x, y + .032, z + .105 * side], .053, 0x4ab3ba)
          beam([x, y + .032, z + .105 * side], [x, ground(x, outlet) + .045, outlet], .052, 0x66bcca)
        }
      }
    }
    // The intake is submerged, the delivery end discharges into the high
    // main channel beside the pumping house.
    house(-.125, 11.636, .87, 0x984426)
    box(.028, .857, 12.153, 1.024, .242, .372, 0x9f987f)
    box(-.252, 1.086, 12.16, .36, .264, .248, 0x44757b)
    const elbow: Point = [1.672, .738, 12.158]
    beam([1.672, .42, 12.158], elbow, .122, 0x557171)
    beam(elbow, [-.08, 1.23, 12.158], .118, 0x557171)
    beam([-.26, 1.265, 12.158], [-.855, 1.265, 12.158], .11, 0x42636a)
    box(-.22, 1.344, 12.16, .142, .07, .147, 0xf7bb59)
    box(1.672, .686, 12.158, .14, .111, .141, 0x49686e)
    box(1.671, .63, 12.158, .215, .087, .226, 0xe0a448)
    box(.875, ground(.875, 12.16) - .07, 12.16, .106, .171, .185, 0x837766)
  }

  function port() {
    const quay = .744
    // Continuous wharf with a short access road on land and a pile-supported
    // jetty ending in a berth parallel to the channel.
    box(-2.48, -.372, 28.286, 3.62, quay + .372, 2.827, 0x9b907e)
    box(-2.48, quay, 28.286, 3.68, .048, 2.86, 0xd0b990)
    plot(-6.54, 28.19, 2.25, .51, 0xc7a377, .052)
    box(-4.379, .566, 28.45, .176, .203, .515, 0xc2aa83)
    for (let i = 0; i < 2; i++) {
      const z = 27.558 + i * 1.39, x = -2.087
      box(x, .785, z, 1.394, .54, .974, 0xe4d2ae)
      for (const side of [-1, 1]) {
        const a: Point = [x - .766, 1.29, z + side * .565]
        const b: Point = [x + .766, a[1], a[2]]
        quad(a, b, [b[0], 1.565, z], [a[0], 1.565, z], 0x4e7280, side === 1 ? 1 : .6)
        const wall = x + side * .698
        tri([wall, 1.317, z - .487], [wall, 1.317, z + .487], [wall, 1.565, z], 0x9b8765)
      }
      box(x + .699, .794, z, .027, .411, .513, 0x496571)
      for (const dz of [-.224, .224]) box(x + .72, .806, z + dz, .018, .421, .031, 0x875738)
      for (let j = 0; j < 4; j++) box(x - .456 + j * .306, 1.041, z + .49, .215, .14, .014, 0x37555f)
    }
    const cargo = [0xb44c31, 0xd9932b, 0x357689]
    for (const i of [0, 1, 2, 4, 5]) {
      const z = 27.13 + i * .471, rise = i === 1 || i === 4 ? .744 : .389
      box(-3.522, .793, z, .87, rise, .386, cargo[i % 3]!)
      for (const k of [-1, 1]) box(-3.522 + k * .308, .793, z, .027, rise + .009, .392, 0xcdbf95)
    }
    for (const z of [28.03, 28.578]) for (const x of [-.56, .393, 1.327, 2.02]) {
      const base = ground(x, z) - .125
      box(x, base, z, .107, .756 - base, .107, 0x654633)
    }
    box(.739, .624, 28.303, 2.94, .103, .645, 0x815636)
    for (let i = 0; i < 25; i++) box(-.663 + i * .116, .728, 28.303, .111, .04, .685, i % 3 ? 0xba8655 : 0xc18e5b)
    box(2.128, .62, 28.303, .313, .119, 1.906, 0x91653d)
    for (const z of [27.49, 29.116]) {
      const y = ground(2.13, z) - .12
      box(2.13, y, z, .123, .927 - y, .139, wood)
    }
    // A moored freight boat with a tapered bow, deckhouse and two hawsers.
    const keel = 2.715
    const hull = [[-.006, -1.225], [.266, -.768], [.309, .74], [.231, 1.084],
      [-.231, 1.084], [-.309, .74], [-.266, -.768]] as const
    for (let i = 0; i < hull.length; i++) {
      const point = (j: number, y: number, scale = 1): Point => {
        const [u, v] = hull[j % hull.length]!
        return [keel + u * scale, y, 28.362 + v * scale]
      }
      tri(point(i, .384), point(i + 1, .384), [keel, .384, 28.36], 0xd7b783)
      quad(point(i, .035, .844), point(i + 1, .035, .844), point(i + 1, .32), point(i, .32), 0x2c4454)
      quad(point(i, .32), point(i + 1, .32), point(i + 1, .384), point(i, .384), 0xd56939)
    }
    box(keel, .384, 29.007, .461, .253, .534, 0xffefcc)
    box(keel, .637, 29.007, .461, .162, .51, 0x345262)
    box(keel, .799, 29.007, .538, .055, .586, 0xe6ded1)
    box(keel, .854, 29.024, .074, .222, .084, 0x6b5849)
    for (let i = 0; i < 4; i++) box(keel, .386, 27.729 + .274 * i, .461, .204, .255, cargo[(i + 2) % 3]!)
    for (const side of [-1, 1]) beam([2.127, .79, 28.303 + side * .813],
      [keel - .19, .385, 28.35 + side * .915], .018, 0x73513b)
    // Small quayside derrick on a concrete pad.
    box(-.961, .794, 27.774, .425, .12, .418, 0x746652)
    box(-.961, .914, 27.774, .151, 1.203, .157, 0xd19434)
    const end: Point = [.536, 1.983, 28.296]
    beam([-.93, 1.31, 27.774], end, .086, 0xf0b837)
    beam([-.96, 2.086, 27.774], end, .016, 0x594733)
    beam(end, [.536, 1.42, 28.296], .015, 0x594733)
    box(.536, 1.318, 28.296, .063, .119, .069, 0x875333)
  }

  village()
  bridge()
  farm()
  port()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  group.add(new THREE.Mesh(geometry, material))
  return { group, dispose() { geometry.dispose(); material.dispose(); group.clear() } }
}
