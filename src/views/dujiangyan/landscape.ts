import {bridgeZ,canalHalfWidth,canalX,leveeBank,leveePath,riverEdge,tipZ} from './headworks'
import * as THREE from 'three'
import { buildVillage, type Building } from './architecture'

type Sample = (x: number, z: number) => number
type Random = () => number
const tau = 2 * Math.PI

function seeded(seed: number): Random {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Six broadleaf clusters, a forked trunk and a fan of riverside grasses.
// The colour of a leaf group depends on both the height and the side of the crown.
function foliageMap() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  const rand = seeded(88831)
  function dab(x: number, y: number, w: number, h: number, angle: number, color: string) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x, y, w, h, angle, 0, tau)
    ctx.fill()
  }

  for (let n = 0; n < 6; n++) {
    ctx.setTransform(1, 0, 0, 1, (n % 4) * 256 + 128, Math.floor(n / 4) * 256 + 128)
    const groups = []
    for (let i = 0; i < 46; i++) {
      const a = i * 2.4, r = Math.sqrt(rand()) * (81 + 9 * Math.sin(a * 4 + n))
      const x = r * Math.cos(a), y = r * Math.sin(a)
      groups.push({ x, y, size: 17 + rand() * 11, shade: rand() * .35 - .12 })
    }
    // Dark leaf mass remains continuous when the texture is minified.
    dab(0, 4, 74, 71, 0, '#225336')
    groups.sort((a, b) => b.y - a.y)
    const colors = ['#143f35', '#255740', '#346942', '#458044', '#659d4b', '#8db957', '#b2d46c', '#e5e98e']
    for (const { x, y, size, shade } of groups) {
      const value = 2.8 + shade * 4 - y / 53 - x / 127
      const color = (v: number) => colors[Math.max(0, Math.min(7, Math.round(v + value)))]!
      dab(x, y, size * .94, size * .82, rand() - .5, color(-1.45))
      for (let i = 0; i < 67; i++) {
        const a = rand() * tau, r = Math.sqrt(rand()) * size
        const dx = r * Math.cos(a), dy = r * Math.sin(a)
        const k = 1.6 + rand() * 4.7
        dab(x + dx, y + dy * .9, k, k * .55, rand() * 2.3 - 1.3,
          color(rand() * 2.3 - .7 - dy / size * 1.6 - dx / size * .65))
      }
    }
  }
  ctx.setTransform(1, 0, 0, 1, 512, 256)
  ctx.lineCap = 'round'
  function branch(x: number, y: number, dx: number, dy: number, width: number, depth: number) {
    const x1 = x + dx, y1 = y + dy
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x1, y1)
    ctx.lineWidth = width
    ctx.strokeStyle = '#483e33'
    ctx.stroke()
    ctx.lineWidth = width * .44
    ctx.strokeStyle = '#896950'
    ctx.stroke()
    if (depth) {
      branch(x1, y1, dx * .66 + rand() * 21 - 10, dy * .82, width * .66, depth - 1)
      for (const side of [-1, 1]) {
        branch(x1, y1, side * (6 + depth * 5 + rand() * 12), -12 - rand() * 25, width * .43, depth - 1)
      }
    }
  }
  branch(128, 245, -1, -64, 13, 4)
  ctx.setTransform(1, 0, 0, 1, 768, 256)
  for (let i = 0; i < 70; i++) {
    const x = 128 + (rand() - .5) * 83
    const dx = (x - 128) * 1.6 + (rand() - .5) * 48
    const y = 35 + rand() * 117 + Math.abs(dx) * .5
    ctx.fillStyle = ['#3e643d', '#749544', '#acad4f', '#ced967'][Math.floor(rand() * 4)]!
    ctx.beginPath()
    ctx.moveTo(x, 237)
    ctx.quadraticCurveTo(x + dx * .5 - 14, y, x + dx, y)
    ctx.quadraticCurveTo(x + dx * .5, y, x + 8, 237)
    ctx.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// Crossed trunks support three tilted clusters and a cap visible from overhead.
// Static planes keep the shape of every tree fixed as the camera moves.
function vegetation(kind: number) {
  const xyz: number[] = [], uv: number[] = [], rgb: number[] = [], indices: number[] = []
  function card(tile: number, angle: number, center: number, offset: number, width: number,
    length: number, tilt: number, bottom: number, top: number) {
    const first = xyz.length / 3
    const dx = Math.cos(angle), dz = Math.sin(angle)
    for (const v of [0, 1]) {
      const rise = length * (v - .5)
      const radius = offset - rise * Math.sin(tilt)
      const light = v ? top : bottom
      for (const u of [0, 1]) {
        const tangent = width * (u - .5)
        xyz.push(dx * radius + dz * tangent, center + rise * Math.cos(tilt), dz * radius - dx * tangent)
        uv.push((tile % 4 + .02 + .96 * u) / 4, 1 - (Math.floor(tile / 4) + .98 - .96 * v) / 2)
        rgb.push(light, light, light)
      }
    }
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
  }
  if (kind === 3) {
    for (let i = 0; i < 3; i++) card(7, i * tau / 3, .37, 0, 1, 1, .35, .43, 1.25)
  } else if (kind === 4) {
    // Along the path, smaller sprays fan out around each limb. Their normals
    // follow an ellipsoid so no flat slice crosses the entire crown in closeup.
    const rand = seeded(53017)
    for (let i = 0; i < 2; i++) card(6, i * Math.PI / 2, .34, 0, .81, .94, 0, .6, .88)
    for (let i = 0; i < 44; i++) {
      const a = i * 2.39996
      const u = (i + .5) / 22 - 1
      const slope = Math.asin(u)
      const radius = (.267 + rand() * .083) * Math.cos(slope)
      const y = .625 + .317 * u + (rand() - .5) * .087
      const light = .74 + u * .36 + (rand() - .5) * .12
      card(i % 6, a, y, radius, .37 + rand() * .15, .29 + rand() * .175,
        slope + (rand() - .5) * .46, light * .77, light * 1.12)
    }
  } else {
    for (let i = 0; i < 2; i++) card(6, i * Math.PI / 2, .34, 0, .81, .94, 0, .6, .88)
    for (let i = 0; i < 3; i++) {
      const variation = Math.sin(i * 4 + kind * 2)
      card((i + kind) % 6, i * tau / 3, .58 + .068 * variation, .158, .97 + variation * .09,
        .94, .64 + .22 * variation, .45, 1.04)
    }
    card(kind + 3, kind + .5, .84, -.015, .92, .88, 1.21, .82, 1.22)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  g.setIndex(indices)
  return g
}

class Instances {
  private readonly matrices: THREE.Matrix4[] = []
  private readonly colors: THREE.Color[] = []
  private naturalCount = 0
  private readonly changes: { index: number, before: number, after: number }[] = []

  add(matrix: THREE.Matrix4, color?: THREE.Color) {
    this.matrices.push(matrix)
    if (color) this.colors.push(color)
  }

  markNaturalEnd(ground: Sample, natural: Sample, tree: boolean, shadows?: ReturnType<typeof groundShading>) {
    // Keep shared objects at the front. Exclude the stone and reed lines of
    // the man-made banks. Re-seat trees only on genuinely dry natural slopes.
    for (let i = 0; i < this.matrices.length; i++) {
      const e = this.matrices[i]!.elements
      const x = e[12], z = e[14], y = natural(x, z), delta = y - ground(x, z)
      if (!tree && Math.abs(delta) > .001) continue
      if (tree && (y < 1.26 || Math.abs(delta) > 1.65)) continue
      const j = this.naturalCount++
      if (j !== i) {
        const temp = this.matrices[j]!, tint = this.colors[j]!
        this.matrices[j] = this.matrices[i]!
        this.matrices[i] = temp
        this.colors[j] = this.colors[i]!
        this.colors[i] = tint
      }
      if (Math.abs(delta) > 1e-6) this.changes.push({ index: j, before: e[13] + delta, after: e[13] })
      const w = Math.hypot(e[0], e[2])
      if (tree) {
        const h = e[5]
        shadows?.mark(x + h * .18, z - h * .22, w * .83, w * .87)
        shadows?.mark(x, z, w * .47, w * .47)
      } else shadows?.mark(x, z, w * 1.2, w * 1.2)
    }
  }

  draw(parent: THREE.Group, name: string, geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.InstancedMesh(geometry, material, this.matrices.length)
    mesh.name = name
    this.matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
    this.colors.forEach((c, i) => mesh.setColorAt(i, c))
    parent.add(mesh)
    const all = mesh.count, natural = this.naturalCount
    const changes = this.changes
    let current = true
    return (built: boolean) => {
      if (current === built) return
      current = built
      mesh.count = built ? all : natural
      mesh.visible = mesh.count > 0
      if (changes.length) {
        for (const item of changes) mesh.instanceMatrix.array[item.index * 16 + 13] = built ? item.after : item.before
        mesh.instanceMatrix.needsUpdate = true
      }
    }
  }
}

function matrix(x: number, y: number, z: number, yaw: number, w: number, h: number, d: number) {
  return new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z)
}

// Bake soft ambient and directional shadows into the valley's own vertices.
// They follow even the roughest bank without offset planes or depth fighting.
function groundShading(grid: THREE.PlaneGeometry) {
  const { width, height, widthSegments: nx, heightSegments: nz } = grid.parameters
  const attr = grid.getAttribute('color')
  const shade = new Float32Array(attr.count)
  const kx = nx / width, kz = nz / height
  function mark(x: number, z: number, w: number, d: number) {
    const cx = nx / 2 + x * kx, cz = nz / 2 + z * kz
    const rx = w * kx, rz = d * kz
    const j0 = Math.max(0, Math.ceil(cz - rz)), j1 = Math.min(nz, Math.floor(cz + rz))
    const i0 = Math.max(0, Math.ceil(cx - rx)), i1 = Math.min(nx, Math.floor(cx + rx))
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const weight = 1 - ((i - cx) / rx) ** 2 - ((j - cz) / rz) ** 2
        if (weight <= 0) continue
        const k = j * (nx + 1) + i
        shade[k] = Math.max(shade[k]!, weight * weight)
      }
    }
  }
  function apply() {
    for (let i = 0; i < attr.count; i++) {
      const v = shade[i]!
      if (!v) continue
      attr.setXYZ(i, attr.getX(i) * (1 - .61 * v), attr.getY(i) * (1 - .48 * v), attr.getZ(i) * (1 - .35 * v))
    }
    attr.needsUpdate = true
  }
  return { mark, apply }
}

function reserved(x: number, z: number) {
  if (x > 4.6 && x < 13.9 && z > 16.2 && z < 27) return false
  return (z >= 27.2 && x > 3.8) || (Math.abs(z - bridgeZ) < 2 && Math.abs(x) < 39)
    || (x < -4 && x > -34 && z > tipZ+4 && z < tipZ+13)
    || (z > tipZ-1 && z < 11 && Math.abs(x) < 8) || (z >= 11 && z < 27.2 && x > -5 && x < 28.2)
}

const footprint = { house: [1.25, .83], tower: [1.65, 1.65], hall: [2.3, 1.4] } as const

function placeBuildings(ground: Sample, clearance: Sample) {
  const rand = seeded(12891)
  const buildings: Building[] = []
  const lots: { x: number, z: number, r: number }[] = []
  function occupied(x: number, z: number, margin: number) {
    return lots.some(lot => (lot.x - x) ** 2 + (lot.z - z) ** 2 < (lot.r + margin) ** 2)
  }

  // Search the actual heightfield for a ledge. All four corners and the
  // midpoints of every facade must sit on land within reach of the plinth.
  function choose(kind: Building['kind'], x0: number, z0: number, scale: number, angle: number, span: number) {
    const [w, d] = footprint[kind]
    const r = Math.hypot(w, d) * scale
    const cos = Math.cos(angle) * scale, sin = Math.sin(angle) * scale
    const house = kind === 'house'
    let best: Building | undefined
    let score = Infinity
    const attempts = span === 0 ? 1 : house ? 22 : 138
    for (let i = 0; i < attempts; i++) {
      const x = i ? x0 + (rand() * 2 - 1) * span : x0
      const z = i ? z0 + (rand() * 2 - 1) * span : z0
      if (occupied(x, z, r + .13) || clearance(x, z) < r + .7) continue
      let low = ground(x, z), high = low
      for (let j = 0; j < 8; j++) {
        const a = j * tau / 8
        const dx = Math.round(Math.cos(a)) * w
        const dz = Math.round(Math.sin(a)) * d
        const px = x + dx * cos + dz * sin, pz = z - dx * sin + dz * cos
        if (reserved(px, pz) || clearance(px, pz) < .68) {
          low = -Infinity
          break
        }
        const y = ground(px, pz)
        low = Math.min(low, y)
        high = Math.max(high, y)
      }
      const limit = (house ? .62 : 1.96) * scale
      if (low < .55 || high - low > limit) continue
      const penalty = Math.hypot(x - x0, z - z0) + (high - low) * 2.8 + (house ? 0 : Math.abs(high - 4) * .44)
      if (penalty < score) {
        best = { kind, x, z, scale, angle, floor: high + .055, base: low - .11 }
        score = penalty
      }
    }
    if (best) {
      // Check between the corners too so a rocky spur cannot pierce the floor.
      for (let i = -6; i <= 6; i++) {
        for (let j = -6; j <= 6; j++) {
          const u = i * w / 6, v = j * d / 6
          const y = ground(best.x + u * cos + v * sin, best.z - u * sin + v * cos)
          best.floor = Math.max(best.floor, y + .055)
          best.base = Math.min(best.base, y - .11)
        }
      }
      buildings.push(best)
      lots.push({ x: best.x, z: best.z, r })
    }
    return best
  }
  // 离堆顶部建筑取伏龙观的位置作参照，外形用川西殿宇示意。
  choose('hall', 11.7, 21.8, .83, -.16, 0)
  const tower = choose('tower', 33.5, -12.5, 1.02, -.68, 6)
    ?? choose('tower', 24, -6, .84, -.68, 14)
  if (tower) {
    choose('hall', tower.x - 5, tower.z, .76, -1.08, 4)
    choose('hall', tower.x + 3.7, tower.z - 3, .72, -1.08, 4)
  }
  choose('hall', -29.5, 11.5, .82, .78, 7)
  function hamlet(cx: number, cz: number, angle: number, rows: number, cols: number) {
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const u = (j - (cols - 1) * .5) * 3.2, v = (i - (rows - 1) * .5) * 2.85
        const x = cx + u * Math.cos(angle) + v * Math.sin(angle)
        const z = cz - u * Math.sin(angle) + v * Math.cos(angle)
        const yaw = angle + (rand() - .5) * .26 + (rand() < .24 ? Math.PI * .5 : 0)
        choose('house', x, z, .74 + rand() * .28, yaw, 2.1)
      }
    }
  }
  hamlet(-30, 50, .32, 3, 4)
  hamlet(.4, 34, -.14, 3, 3)
  hamlet(-34.5, 30, .42, 2, 2)
  return { buildings, occupied }
}

function roundedStone() {
  const g = new THREE.IcosahedronGeometry(1, 0)
  const p = g.getAttribute('position')
  const colors: number[] = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const warp = 1 + .11 * Math.sin(x * 6 + y * 4 + z * 11)
    p.setXYZ(i, x * warp + y * .12, y * warp, z * warp)
    const value = .66 + y * .4
    colors.push(value, value * .98, value * .96)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

// 金刚堤顶留出通行带，两列乔木错位，桥下和飞沙堰前留空。
function dressLevee(root: THREE.Group, ground: Sample, clearance: Sample, plants: Instances[],
  stones: Instances, shades?: ReturnType<typeof groundShading>) {
  const rand = seeded(146225)
  const trunks = new Instances()
  const middle = leveePath
  const bank = leveeBank
  const gravel = (x: number, z: number, r: number) => {
    const y = ground(x, z)
    const tone = new THREE.Color(0xa19781).lerp(new THREE.Color(0x6f7c78), rand())
    tone.multiplyScalar(.7 + rand() * .63)
    stones.add(matrix(x, y - r * .11, z, rand() * tau, r, r * (.55 + .47 * rand()), r * 1.31), tone)
    shades?.mark(x, z, r * 1.8, r * 1.8)
  }
  for (const side of [-1, 1]) {
    for (let z = bridgeZ + 2.32 + (side > 0 ? .75 : 0); z < 2.8; z += 1.71 + rand() * .59) {
      const width = Math.abs(bank(side, z) - middle(z))
      const offset = THREE.MathUtils.clamp(width * .53 + rand() * .37, 1.73, 2.67)
      const x = middle(z) + side * offset
      if (clearance(x, z) < 1.27 || (side > 0 && Math.abs(z + 6) < 1.15)) continue
      const adult = THREE.MathUtils.smoothstep(z, bridgeZ+2, bridgeZ+8)
      const h = 1.36 + .57 * adult + rand() * .93, w = h * (.57 + .22 * rand())
      const tint = new THREE.Color(.79, .86, .88).lerp(new THREE.Color(1.6, 1.23, .69), rand())
      const y = ground(x, z)
      const yaw = rand() * tau
      plants[4]!.add(matrix(x, y, z, yaw, w, h, w), tint)
      trunks.add(matrix(x, y, z, rand() * tau, w, h, w))
      shades?.mark(x + h * .19, z - h * .24, w, w * 1.05)
      shades?.mark(x, z, w * .56, w * .56)
    }

    for (let i = 0; i < 88; i++) {
      const z = bridgeZ + 2.1 + rand() * (1.51 - bridgeZ)
      const opening = Math.abs(bank(side, z) - middle(z)) - 2.65
      const x = middle(z) + side * (1.42 + rand() * opening)
      if (clearance(x, z) < 1.12) continue
      const h = .17 + rand() ** 2 * .43, w = h * (1.16 + rand() * .68)
      const kind = rand() > .71 ? Math.floor(rand() * 3) : 3
      plants[kind]!.add(matrix(x, ground(x, z), z, rand() * tau, w, h, w),
        new THREE.Color(.81 + rand() * .6, .88 + rand() * .23, .78))
      shades?.mark(x, z, w * .7, w * .7)
      if (i % 2 === 0) gravel(x, z + .19, .05 + .087 * rand())
    }

    // 护岸背坡碎砾及迎水面坡脚的压脚石。每块都埋入原始河床，随水位露出。
    for (let z = bridgeZ + 2.04; z < 3.72; z += .12 + rand() * .23) {
      const edge = bank(side, z)
      const r = .15 + .24 * rand()
      gravel(edge + side * (.17 + rand() * .42), z, r)
      if (rand() > .19) gravel(edge - side * (.91 + rand() * .31), z, .075 + .17 * rand())
    }
  }
  const wood = new THREE.CylinderGeometry(.013, .035, .58, 8, 1, true).translate(0, .235, 0)
  trunks.draw(root, '金刚堤行道树干', wood, new THREE.MeshLambertMaterial({ color: 0x6c5138 }))
}

// 天然低滩的砾石随水位隐现，山脊上的小片林木只生长在高于丰水面的坡地。
function dressNaturalBank(root: THREE.Group, ground: Sample, leaf: THREE.Material, shades: ReturnType<typeof groundShading>) {
  const rand = seeded(91832)
  const gravel = new Instances(), trees = new Instances()
  for (let j = 0; j < 240; j++) {
    const x = rand() * 19 - 9, z = rand() * 80 - 29
    if (ground(x, z) > 1.05) continue
    const count = 3 + Math.floor(rand() * 5)
    for (let i = 0; i < count; i++) {
      const px = x + rand() * 1.25 - .625, pz = z + rand() * 1.9 - .95, y = ground(px, pz)
      if (y < -.18 || y > 1.1) continue
      const r = .055 + rand() ** 2 * .24
      gravel.add(matrix(px, y - .1 * r, pz, rand() * tau, r, .64 * r, r * 1.38),
        new THREE.Color(0xada189).lerp(new THREE.Color(0x85938c), rand()))
      shades.mark(px, pz, 1.68 * r, 1.68 * r)
    }
  }
  for (let i = 0; i < 280; i++) {
    const x = 5 + rand() * 21, z = rand() * 52 - 23
    const y = ground(x, z)
    if (y < 2.6 || Math.hypot(x - 21, z - 20) < 3) continue
    const slope = Math.hypot(ground(x + .5, z) - ground(x - .5, z), ground(x, z + .5) - ground(x, z - .5))
    if (slope > 1.12 || rand() < .26) continue
    const h = 1.1 + rand() * 1.7
    trees.add(matrix(x, y, z, rand() * tau, .82 * h, h, .82 * h),
      new THREE.Color(.64 + rand() * .56, .8 + rand() * .32, .86))
    shades.mark(x + h * .14, z - h * .16, h * .73, h * .78)
  }
  gravel.draw(root, '天然砾滩', roundedStone(), new THREE.MeshLambertMaterial({ vertexColors: true }))
  trees.draw(root, '天然山脊林', vegetation(1), leaf)
}

export function dressValley(root: THREE.Group, ground: Sample, clearance: Sample, grid?: THREE.PlaneGeometry,
  oldGrid?: THREE.PlaneGeometry, natural: Sample = ground): (built: boolean) => void {
  const rand = seeded(7027721)
  const { buildings, occupied } = placeBuildings(ground, clearance)
  const developed = new THREE.Group()
  developed.name = '聚落与堤上行道树'
  root.add(developed)
  buildVillage(developed, buildings, ground)
  const plants = Array.from({ length: 5 }, () => new Instances())
  const stones = new Instances()
  const shades = grid && groundShading(grid)
  for (const b of buildings) {
    const [w, d] = footprint[b.kind]
    shades?.mark(b.x + .32 * w, b.z - .41 * d, w * b.scale * 1.83, d * b.scale * 2.11)
  }

  // Nearby grove colours are correlated, while species, age and sun exposure
  // vary per tree. The non-linear grid preserves detail along the river.
  const tones = [
    new THREE.Color(.64, .85, 1.06), new THREE.Color(.93, 1, .9),
    new THREE.Color(1.18, 1.07, .84), new THREE.Color(1.65, 1.19, .75),
  ]
  const coordinate = (i: number) => i * (1.32 + Math.abs(i) * .011)
  for (let row = -58; row <= 58; row++) {
    for (let col = -58; col <= 58; col++) {
      const x = coordinate(col + rand() - .5), z = coordinate(row + rand() - .5)
      if (reserved(x, z) || occupied(x, z, .72)) continue
      const bank = clearance(x, z)
      if (bank < .66) continue
      const grove = .41 * Math.sin(x * .26 + Math.sin(z * .19) * 2)
        + .32 * Math.sin(z * .32 - x * .14) + .27 * Math.sin(z * .84 + x * .48)
      const y = ground(x, z)
      if (y < .38) continue
      const hill = THREE.MathUtils.smoothstep(y, 1.4, 5)
      const density = .36 + .46 * hill + .56 * grove - (bank < 2 ? .11 : 0)
      if (rand() > density) continue
      const sx = ground(x + .5, z) - ground(x - .5, z)
      const sz = ground(x, z + .5) - ground(x, z - .5)
      const slope = Math.hypot(sx, sz)
      if (slope > 1.29) continue
      const light = Math.max(.22, (.755 + .42 * sx - .50 * sz) / Math.sqrt(1 + slope * slope))
      const variety = Math.sin(.21 * x - .12 * z) + rand() * 1.6 - .9 * hill
      const choice = variety < .12 ? 0 : variety < .98 ? 1 : variety < 1.88 ? 2 : 3
      const color = tones[choice]!.clone().multiplyScalar((.47 + light * .69) * (.76 + rand() * .45))
      const distance = Math.hypot(x, z)
      const size = (1.1 + rand() * 1.74) * (1 + .41 * THREE.MathUtils.smoothstep(distance, 35, 95))
        * (bank < 1.95 ? .57 : 1) * (1 + .1 * hill)
      const width = Math.min(bank * 1.47, size * (.67 + rand() * .39))
      const height = size * (.83 + rand() * .39)
      plants[Math.floor(rand() * 3)]!.add(matrix(x, y, z, rand() * tau, width, height, width), color)
      shades?.mark(x + height * .18, z - height * .22, width * .83, width * .87)
      shades?.mark(x, z, width * .47, width * .47)
    }
  }

  // Find the outer banks from crossings, then scatter patches of gravel and
  // grass along the dry side only. The intake, divider and spillway stay clear.
  for (let z = -72; z < 69; z += .48 + rand() * .79) {
    let left = clearance(-48, z)
    for (let x = -45; x <= 48; x += 3) {
      const right = clearance(x, z)
      if ((left < 0) !== (right < 0)) {
        const edge = x - 3 * right / (right - left)
        const side = Math.sign(right - left)
        const count = 2 + Math.floor(rand() * 5)
        for (let i = 0; i < count; i++) {
          const px = edge + side * (.05 + rand() ** 2 * 1.48), pz = z + rand() * 1.5 - .75
          if (reserved(px, pz) || clearance(px, pz) < .02 || occupied(px, pz, .3)) continue
          const y = ground(px, pz)
          if (y < .03) continue
          if (i === 0 && y > .53) {
            const h = .27 + rand() * .59
            plants[3]!.add(matrix(px, y, pz, rand() * tau, h, h, h), new THREE.Color(.91, .97, .84))
          } else {
            const r = .074 + rand() ** 2 * .31
            const tint = new THREE.Color(0xa79d89).lerp(new THREE.Color(0x6e8482), rand())
            stones.add(matrix(px, y - r * .09, pz, rand() * tau, r, .7 * r, r * 1.31), tint)
            shades?.mark(px, pz, r * 1.7, r * 1.7)
          }
        }
      }
      left = right
    }
  }

  // 无工程情景仍使用两岸的自然林。堤上新增实例排在每一批的最后，切换时仅改变绘制数量。
  const naturalShade = oldGrid && groundShading(oldGrid)
  plants.forEach((batch, i) => batch.markNaturalEnd(ground, natural, i < 3, naturalShade))
  stones.markNaturalEnd(ground, natural, false, naturalShade)
  dressLevee(developed, ground, clearance, plants, stones, shades)
  // 外江与沙黑总河之间的狭长堤地。只在有工程时出现，桥台和房屋周围留空。
  for (let z = bridgeZ + 3; z < 32; z += .95 + rand() * .65) {
    const west = canalX(z) + canalHalfWidth(z), east = riverEdge(z)
    for (const t of [.32, .68]) {
      const x = THREE.MathUtils.lerp(west, east, t) + rand() * .64 - .32
      const y = ground(x, z)
      if (clearance(x,z) < 1.2 || y < 1 || occupied(x,z,.9) || rand() < .13) continue
      const height = 1.55 + rand() * 1.45, width = height * (.76 + .27 * rand())
      plants[Math.floor(rand() * 3)]!.add(matrix(x, y, z, rand() * tau, width, height, width),
        tones[Math.floor(rand() * 3)]!.clone().multiplyScalar(.65 + rand() * .38))
      shades?.mark(x + .31, z - .37, width * .9, width)
    }
  }
  // 口门边的岩壁参与宽度变形，树丛只放在形变区外的缓坡。
  for (let i = 0; i < 108; i++) {
    const x = 6.5 + rand() * 7.3, z = 16.6 + rand() * 10.2
    if (occupied(x, z, .32) || clearance(x,z) < 1.6) continue
    const y = ground(x,z)
    if (y < 2 || Math.abs(ground(x-.4,z)-ground(x+.4,z)) > 1.15) continue
    const h = .65 + 1.3 * rand(), w = h * (.61 + .32 * rand())
    plants[i % 3]!.add(matrix(x, y-.12, z, rand()*tau, w, h, w), tones[i % 3]!)
    shades?.mark(x, z, w*.61, w*.66)
  }
  const leaf = new THREE.MeshBasicMaterial({
    map: foliageMap(), vertexColors: true, side: THREE.DoubleSide, alphaTest: .32, alphaToCoverage: true,
  })
  const naturalDetails = new THREE.Group()
  naturalDetails.visible = false
  root.add(naturalDetails)
  if (naturalShade) dressNaturalBank(naturalDetails, natural, leaf, naturalShade)
  const switchBatches = plants.map((batch, i) =>
    batch.draw(root, i === 3 ? '岸草' : i === 4 ? '金刚堤树冠' : '山林', vegetation(i), leaf))
  switchBatches.push(stones.draw(root, '岸边卵石', roundedStone(), new THREE.MeshLambertMaterial({ vertexColors: true })))
  shades?.apply()
  naturalShade?.apply()
  return (built: boolean) => {
    developed.visible = built
    naturalDetails.visible = !built
    for (const toggle of switchBatches) toggle(built)
  }
}
