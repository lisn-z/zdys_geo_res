import * as T from 'three'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { clamp, fbm, hash, noise, smooth } from '@/components/common/landform-lab/math'

type Strip = { start: number; end: number; bounds: (x: number) => [number, number] }
type Point = [number, number, number]
const deck = 1.18
const { sin, cos, abs, max, min, pow } = Math

// 平面压缩示意。南侧大陆、崇明南沿、北支和北侧大陆依次向北。
// 只造陆地，潮滩下缘埋入最低水位以下，水位变化时自然出露。
const mouth = (x: number) => pow(max(0, x - 40), 1.52) * .072
const southEdge = (x: number) => 37.8 + sin(x * .069) * 1.45 + sin(x * .158) * .78 + mouth(x)
const south: Strip = {
  start: -380, end: 315, bounds: x => [southEdge(x), 540],
}
const north: Strip = {
  start: -380, end: 309,
  bounds: x => [-540, -37 - 55 * smooth(-182, -74, x) - 2.6 * sin(.075 * x) - mouth(x) * .86],
}
function bar(x: number, z: number, a: number, b: number, drift: number): Strip {
  return {
    start: x - a, end: x + a,
    bounds: u => {
      const t = (u - x) / a
      const mid = z + drift * t + b * (.067 * sin(5 * t) + .03 * cos(9 * t))
      const w = b * pow(clamp(1 - t * t), .59) * (1 + .044 * sin(t * 8))
      return [mid - w, mid + w]
    },
  }
}
const chongming = bar(-20, -54, 109, 23.6, -2.3)
const hengsha = bar(55, 19.8, 14.8, 9.7, 1.3)
const shoals = [bar(-122, -21.2, 21, 3.6, -1), bar(-164, 23.5, 26, 5.8, -1.6), bar(83, -39, 17, 3.7, -3)]

/** 长江口低平冲积地、滩涂和聚落。长兴岛与取水工程由主场景独立布置。 */
export function addLand(root: T.Group): void {
  let seed = 2337
  const random = () => hash(seed++)
  const pick = (items: string[]) => items[Math.floor(random() * items.length)]!
  const ground = new T.Group()
  ground.name = '长江口 · 三角洲平原'
  root.add(ground)

  // 所有岸带共用一张顶点色网格。内侧耕地保持平整，近水一侧加密。
  const xyz: number[] = [], rgb: number[] = [], indices: number[] = []
  const mud = new T.Color('#9b8568'), sand = new T.Color('#dfbd81')
  const sedge = new T.Color('#a5b45b'), grass = new T.Color('#6f9d4f')
  const tint = new T.Color()
  function terrain(s: Strip, divisions: number) {
    const offset = xyz.length / 3
    const xs = [s.start]
    for (let x = s.start; x < s.end;) {
      x = min(s.end, x + (x < -185 || x > 136 ? 5.5 : s === north || s === south ? 1.85 : 1.14))
      xs.push(x)
    }
    const pitch = divisions + 1
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!
      const [lo, hi] = s.bounds(x)
      const width = hi - lo
      for (let j = 0; j <= divisions; j++) {
        const f = j / divisions
        // 由河岸向内陆渐疏。避免远景陆地跨过入海口。
        const v = s === south ? f ** 2.65 : s === north ? 1 - (1 - f) ** 2.65 : .5 - cos(Math.PI * f) * .5
        const z = lo + v * width
        const d = min(z - lo, hi - z)
        const coarse = fbm(x * .118, z * .164)
        const fine = noise(x * 1.35, z * .88)
        const tidal = smooth(.06, 3.55 + coarse * .6, d + (fine - .5) * .67)
        const y = T.MathUtils.lerp(-1.19, deck, tidal)
        tint.copy(mud).lerp(sand, smooth(.2, .79, tidal))
          .lerp(sedge, smooth(.8, 1, tidal)).lerp(grass, smooth(2.8, 7, d) * (.32 + .68 * coarse))
          .multiplyScalar(.72 + .41 * coarse + .18 * fine)
        xyz.push(x, y, z)
        rgb.push(tint.r, tint.g, tint.b)
        if (j && i) {
          const k = offset + i * pitch + j
          indices.push(k - pitch - 1, k - pitch, k, k - pitch - 1, k, k - 1)
        }
      }
    }
  }
  terrain(south, 34)
  terrain(north, 30)
  terrain(chongming, 34)
  terrain(hengsha, 19)
  for (const spit of shoals) terrain(spit, 10)
  const land = new T.BufferGeometry()
  land.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  land.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  land.setIndex(indices)
  land.computeVertexNormals()
  ground.add(new T.Mesh(land, new T.MeshLambertMaterial({ vertexColors: true })))

  // 小体量构件按几何合批。矩阵中包含尺寸，可复用同一条椽、塔柱或树枝。
  type Batch = { matrix: T.Matrix4; color: string }[]
  const buildings: Batch = [], leaves: Batch = []
  const obj = new T.Object3D()
  const remember = (batch: Batch, color: string) => {
    obj.updateMatrix()
    batch.push({ matrix: obj.matrix.clone(), color })
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, pitch = 0) {
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    obj.rotation.set(pitch, 0, 0)
    remember(buildings, color)
  }
  const up = new T.Vector3(0, 1, 0), line = new T.Vector3()
  function beam(a: Point, b: Point, r: number, color: string) {
    line.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    obj.position.fromArray(a).addScaledVector(line, .5)
    obj.scale.set(r, line.length(), r)
    obj.quaternion.setFromUnitVectors(up, line.normalize())
    remember(buildings, color)
  }
  function place(batch: Batch, geometry: T.BufferGeometry, material: T.Material) {
    const mesh = new T.InstancedMesh(geometry, material, batch.length)
    batch.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, tint.set(color))
    })
    mesh.instanceMatrix.setUsage(T.StaticDrawUsage)
    ground.add(mesh)
  }

  const leafColors = ['#89bd53', '#95b947', '#abc954', '#499264', '#629b47', '#66a959']
  const townSites = [-49, 3, 38]
  function tree(x: number, z: number) {
    const h = .97 + random() * 1.62
    const r = h * (.22 + random() * .19)
    box(x, deck + .22 * h, z, .066 * h, h * .57, .066 * h, '#725439')
    obj.position.set(x, deck + .23 * h, z)
    obj.scale.set(r, .86 * h, r)
    obj.rotation.set(0, random() * Math.PI, 0)
    remember(leaves, pick(leafColors))
  }
  function contains(s: Strip, x: number, z: number, clearance: number) {
    if (x < s.start + clearance || x > s.end - clearance) return false
    const [lo, hi] = s.bounds(x)
    return z > lo + clearance && z < hi - clearance
  }
  // 间断的防护林带，堤岸、房前屋后成簇，留出大片开阔农田。
  for (const s of [north, south, chongming, hengsha]) {
    for (let x = max(-235, s.start + 3); x < min(170, s.end); x += 5 + random() * 11) {
      const [lo, hi] = s.bounds(x)
      const z = s === south || (s === chongming && random() < .28) ? lo + 6 : hi - 6
      const count = 3 + Math.floor(random() * 7)
      for (let j = 0; j < count; j++) {
        const u = x + j * .76, v = z + (random() - .5) * 2.2
        if (s === south && u > -51 && u < -16) continue
        if (s === chongming && townSites.some(site => abs(site - u) < 9 && abs(v - chongming.bounds(site)[1] + 8.35) < 1.2)) continue
        if (contains(s, u, v, 5.1)) tree(u, v)
      }
    }
  }

  const fields = ['#76a251', '#b6bb55', '#94b64a', '#779f47', '#d0b354', '#90ad5a', '#a8ba55']
  const plaster = ['#f0ebd2', '#e5e2ce', '#fff4db']
  const tile = ['#3f4d55', '#4b606a', '#364253']
  function house(x: number, z: number) {
    const h = .79 + random() * .59, w = 1.62 + random() * .64
    const roof = pick(tile), wall = pick(plaster)
    box(x, deck + h / 2, z, w, h, 1.19, wall)
    box(x, deck + h + .067, z, w - .04, .17, .77, wall)
    for (const side of [-1, 1]) {
      box(x, deck + h + .11, z + side * .36, w + .22, .092, .83, roof, side * .47)
      box(x, deck + h * .58, z + .61 * side, w * .64, .22, .041, '#54656c')
    }
    box(x, deck + h + .315, z, w + .31, .094, .104, roof)
  }
  // 田块顺着圩堤成组布置，浅色田埂和窄渠把相邻地块连起来。
  function polder(x: number, z: number, homes: boolean, w = 15.6, d = 8.5) {
    box(x, deck, z, w, .062, d, '#b0ad68')
    const split = 2.7 + random() * 2.2
    let start = x - w / 2
    const n = 3 + Math.floor(random() * 2)
    for (let i = 0; i < n; i++) {
      const span = i === n - 1 ? x + w / 2 - start : w / n + random() - .55
      const mid = start + span / 2
      box(mid, deck + .027, z - d / 2 + split / 2, span - .16, .077, split - .14, pick(fields))
      if (!homes) {
        box(mid, deck + .027, z + split / 2, span - .13, .077, d - split - .16, pick(fields))
      }
      start += span
    }
    box(x, deck + .055, z - d / 2 + split, w, .042, .2, '#468882')
    if (homes) {
      box(x, deck + .031, z + 3.67, w, .079, .63, '#ddd0a7')
      for (let j = -2; j <= 2; j++) {
        if (j === 1) { tree(x + 3, z + 2); tree(x + 4, z + 2.1); continue }
        house(x + j * 3, z + 2.03 + random() * .34)
      }
    }
  }
  function farmland(s: Strip, from: number, end: number, z: number, rows: number) {
    for (let i = 0; i < rows; i++) {
      const v = z + i * 9.25
      for (let x = from; x <= end; x += 16.12) {
        if (![x - 8, x, x + 8].every(u => contains(s, u, v, 10.8))) continue
        if (random() < .12) {
          for (let j = 0; j < 7; j++) tree(x - 3 + j, v - 3 + random() * 1.7)
          continue
        }
        polder(x, v, random() < .19)
      }
    }
  }
  farmland(chongming, -99, 72, -64.7, 3)
  farmland(north, -176, 90, -145, 5)
  farmland(north, -224, -160, -95, 5)
  farmland(south, -189, -113, 53, 4)
  farmland(south, -3, 83, 50, 6)
  polder(54, 19.9, false, 11, 6.4)
  for (let i = 0; i < 3; i++) house(51 + i * 3, 18.65)

  // 崇明南岸小镇。用村落和成片农田衬出崇明低平的尺度。
  for (const x of townSites) {
    const edge = chongming.bounds(x)[1]
    for (let i = 0; i < 7; i++) {
      const u = x - 7 + i * 2.42, z = edge - 8.35
      if (contains(chongming, u, z, 7.1) && z > -40.15) house(u, z)
    }
  }

  // 电塔的四条塔脚落在堤内，导线在相邻横担之间按抛物线悬垂。
  const wires: number[] = []
  const steel = '#617176'
  const pylons = [-66, -39, -12, 15, 42, 69]
  const towerZ = -51.6
  for (const [i, x] of pylons.entries()) {
    for (const side of [-1, 1]) {
      for (const face of [-1, 1]) {
        beam([x + .69 * side, deck - .08, towerZ + .53 * face],
          [x + .1 * side, deck + 4.82, towerZ + .1 * face], .083, steel)
      }
      beam([x - .65 * side, deck + .34, towerZ], [x + .39 * side, deck + 2.65, towerZ], .058, steel)
      box(x, deck + 4.25, towerZ + side * .57, .165, .142, 1.21, steel)
      box(x, deck + 4.83, towerZ + side * .38, .15, .116, .91, steel)
      if (i === 0) continue
      const start = pylons[i - 1]!
      const cord = (t: number) => [T.MathUtils.lerp(start, x, t), deck + 4.25 - 3.52 * t * (1 - t), towerZ + side * 1.08]
      for (let j = 0; j < 16; j++) wires.push(...cord(j / 16), ...cord((j + 1) / 16))
    }
  }
  const grid = new T.BufferGeometry()
  grid.setAttribute('position', new T.Float32BufferAttribute(wires, 3))
  ground.add(new T.LineSegments(grid, new T.LineBasicMaterial({ color: '#536369', transparent: true, opacity: .58, depthWrite: false })))

  // 南岸港区，码头前沿由桩柱托起，后沿嵌入岸坡；桥吊臂伸向泊位。
  const quay = 1.52
  box(-33, quay - .19, 40.75, 29, .38, 12, '#a1a6a0')
  for (let i = 0; i < 15; i++) {
    for (const z of [35.2, 38.4, 41.6]) box(-46.7 + i * 1.95, .1, z, .31, 2.8, .32, '#606c6f')
  }
  for (const z of [35.76, 38.25]) box(-33, quay + .035, z, 28.6, .07, .1, steel)
  const vermilion = '#c95331', coral = '#f07e49'
  for (const x of [-43, -34, -25]) {
    const a = quay + 3.65
    for (const side of [-1, 1]) {
      for (const z of [35.76, 38.25]) {
        beam([x + 1.46 * side, quay, z], [x + .45 * side, a, z], .16, vermilion)
      }
      box(x + .45 * side, a, 34.55, .17, .31, 11.9, coral)
      box(x + .45 * side, a + 1.12, 35.7, .15, 2.35, .17, vermilion)
      const tip: Point = [x + .45 * side, a + 2.29, 35.7]
      for (const z of [28.7, 31.9, 40.4]) beam(tip, [x + .45 * side, a, z], .062, steel)
    }
    box(x, a + .4, 39.2, 1.37, .67, 1.95, '#f5eada')
    box(x, a + .05, 32.6, 1.11, .4, .73, '#ffe3a0')
    box(x, a - .95, 32.6, .063, 1.8, .062, steel)
    box(x, a - 1.8, 32.6, 1.12, .17, .39, vermilion)
  }
  const cargo = ['#c0573f', '#236d82', '#e6bb61', '#ecdfcc', '#4e9a95']
  for (let i = 0; i < 12; i++) {
    for (const z of [41.5, 42.64, 44.3]) {
      const count = 1 + Math.floor(random() * 3)
      for (let j = 0; j < count; j++) box(-45 + i * 2.18, quay + .31 + j * .62, z, 2.02, .62, .85, pick(cargo))
    }
  }

  // 远景浦东建筑群沿南岸向内陆抬高。错开高度与朝向，留出几条通风廊道。
  const glass = ['#6794aa', '#73a2b2', '#60869b', '#7399ab', '#8eb8bc']
  for (let row = 0; row < 6; row++) {
    for (let k = 0; k < 19; k++) {
      const x = -103 + k * 5 + random(), z = 56 + row * 6 + random()
      const mass = smooth(-108, -57, x) * smooth(-7, -43, x)
      if (random() > .48 + .41 * mass) continue
      if (row === 0 && k % 2) {
        for (let j = 0; j < 5; j++) tree(x + random() * 3, z + random() * 2)
        continue
      }
      const h = 1.7 + random() ** 1.6 * (3.8 + (row + 2) * mass * 1.8)
      const w = 1.8 + random() * 2, d = 1.95 + random() * 1.62
      const color = pick(glass)
      box(x, deck + h / 2, z, w, h, d, color)
      box(x, deck + h + .07, z, w + .04, .16, d + .04, '#c3d8d7')
      if (h > 5) box(x, deck + h + .47, z, w * .58, .87, d * .73, '#84a4ad')
      for (const side of [-1, 1]) {
        box(x + w * .464 * side, deck + h / 2, z, w * .075, h, d + .058, '#ced5cc')
      }
    }
  }
  // 简化的城市轮廓。塔身逐段收窄，用桁架与开窗区分塔冠。
  for (let i = 0; i < 8; i++) {
    const b = 4.6 - i * .27
    box(-53 + i * .1, deck + i * 3.23 + 1.6, 93, b, 3.29, b, i % 2 ? '#7ca1b3' : '#80aaba')
  }
  box(-43, deck + 8.4, 93, 4.16, 16.8, 2.94, '#59879e')
  for (const side of [-1, 1]) {
    beam([-43 + side * 1.74, deck + 16.35, 93], [-43 + side * 1.47, deck + 21.7, 93], .65, '#8bb2c5')
  }
  box(-43, deck + 21.72, 93, 3.69, .84, 1.24, '#96b8c7')
  const mastX = -61
  box(mastX, deck + 10.5, 90, .61, 21, .61, '#b4c6cd')
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3
    beam([mastX + 2.9 * cos(a), deck, 90 + 2.9 * sin(a)], [mastX, deck + 7, 90], .33, '#d9d8cb')
  }
  const sphere = new T.SphereGeometry(1, 10, 7)
  const steelRose = new T.MeshLambertMaterial({ color: '#c6776c' })
  for (const [height, r] of [[7, 2.18], [15.8, 1.54], [19, .61]] as const) {
    const ball = new T.Mesh(sphere, steelRose)
    ball.position.set(mastX, deck + height, 90)
    ball.scale.setScalar(r)
    ground.add(ball)
  }
  place(buildings, new T.BoxGeometry(), new T.MeshLambertMaterial())
  place(leaves, branchGeometry(2), broadleafMaterial())
}
