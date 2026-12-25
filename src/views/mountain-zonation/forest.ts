import * as THREE from 'three'
import type { Cover } from './belts'

type Sample = (x: number, z: number) => { y: number, cover: Cover, slope: number, needleMix?: number }
const tau = 2 * Math.PI
const { sin, cos, min, max, floor } = Math

function randomSource(seed: number) {
  let state = seed | 0
  return () => ((state = Math.imul(state, 1664525) + 1013904223 | 0) >>> 0) / 4294967296
}

// 四种云杉侧枝占前两行。下两行从左到右为俯看的轮生枝、两种阔叶枝和草簇。
// 图谱只计算一次。色阶用线性灰，实例色控制物种和林分之间的差别。
let atlas: HTMLCanvasElement | undefined
function foliageAtlas() {
  if (atlas) return atlas
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const g = canvas.getContext('2d')!
  const rand = randomSource(791)
  const shades = Array.from({ length: 256 }, (_, i) => 'rgb(' + i + ',' + i + ',' + i + ')')
  const tone = (v: number) => shades[min(255, max(0, floor(v)))]!
  function stroke(x: number, y: number, u: number, v: number, w: number, light: number) {
    g.lineWidth = w
    g.strokeStyle = tone(light)
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(u, v)
    g.stroke()
  }
  function tile(i: number, j: number, draw: () => void, rows = 1) {
    g.save()
    g.translate(i * 256, j * 256)
    g.beginPath()
    g.rect(4, 4, 248, rows * 256 - 8)
    g.clip()
    draw()
    g.restore()
  }
  g.lineCap = 'round'

  // 长枝下垂，梢端上翘，着生的小枝与嫩芽在枝缘留出细碎缺口。
  function spray(x: number, y: number, angle: number, reach: number, sag: number, value: number) {
    const c = cos(angle), s = sin(angle)
    const n = Math.ceil(4 + reach / 7)
    let lastX = x, lastY = y
    for (let i = 1; i <= n; i++) {
      const t = i / n, bow = 4 * t * (1 - t) * sag
      const px = x + c * t * reach - s * bow, py = y + s * t * reach + c * bow
      const size = (5 + reach * .14) * (1.16 - .58 * t)
      stroke(lastX, lastY, px, py, size * .8, value * .55)
      for (let j = -2; j <= 2; j++) {
        const a = angle + .68 * j - .25 + rand() * .5
        const scale = size * (.8 + .8 * rand())
        const tx = px + cos(a) * scale, ty = py + sin(a) * scale
        const light = value * (.58 + rand() * .42 + t * .16)
        stroke(px, py, tx, ty, size * .31, light)
        stroke(tx, ty, tx + 4 * cos(a - .48), ty + 4 * sin(a - .48), 1.15, light * 1.25)
      }
      lastX = px
      lastY = py
    }
  }
  for (let i = 0; i < 4; i++) tile(i, 0, () => {
    stroke(128, 378, 128, 11, 3, 77)
    for (let n = 0; n < 23; n++) {
      const level = 1 - n / 23
      const y = 17 + 370 * level
      for (const sign of [-1, 1]) {
        const length = (5 + 105 * level ** .8) * (.7 + .34 * rand())
        const drop = .05 + .23 * rand() + level * .21
        const angle = sign > 0 ? drop : Math.PI - drop
        spray(128, y + rand() * 15, angle, length, length * .10 * sign, 161 + rand() * 88)
      }
      spray(128, y, 1.09 + .95 * rand(), 9 + 30 * level * rand(), 2, 133 + rand() * 94)
    }
    spray(128, 55, -Math.PI / 2, 42, 1, 246)
  }, 2)
  for (const row of [2, 3]) {
    tile(0, row, () => {
      for (let j = 0; j < 17; j++) {
        spray(128, 128, j * 2.4, 67 + 41 * rand(), rand() * 12 - 6, 166 + rand() * 86)
      }
    })
    for (const i of [1, 2]) tile(i, row, () => {
      for (let branch = 0; branch < 17; branch++) {
        const a = 2.40 * branch + i, r = branch < 10 ? 59 + 16 * rand() : rand() * 43
        const x = 128 + cos(a) * r, y = 128 + sin(a) * r
        const light = 194 - 24 * sin(a) + rand() * 47
        stroke(128, 157, x, y, 3, 55)
        for (let j = 0; j < 6; j++) {
          const b = j * 2.4, d = 22 * rand()
          const u = x + cos(b) * d, v = y + sin(b) * d
          const l = light * (.64 + .41 * rand())
          for (let k = 0; k < 38; k++) {
            const t = tau * rand(), radius = Math.sqrt(rand()) * 22
            const len = 2.9 + 4.4 * rand()
            g.fillStyle = tone(l * (.67 + .52 * rand() - .13 * sin(t)))
            g.beginPath()
            g.ellipse(u + cos(t) * radius, v + sin(t) * radius, len, len * .52, t + rand(), 0, tau)
            g.fill()
          }
        }
      }
    })
    tile(3, row, () => {
      for (let j = 0; j < 84; j++) {
        const dx = rand() * 2 - 1, x = 128 + dx * (56 + rand() * 59)
        const y = 12 + (dx * dx * .62 + rand() * .7) * 161
        const start = 128 + (rand() - .5) * 57
        const width = 3 + rand() * 8
        g.fillStyle = tone(112 + rand() * 143)
        g.beginPath()
        g.moveTo(start - width, 251)
        g.quadraticCurveTo(120 + dx * 63, y + 17, x, y)
        g.quadraticCurveTo(132 + dx * 63, y + 25, start + width, 251)
        g.fill()
        if (row === 3 && j % 6 === 0) stroke(x - dx * 9, y + 14, x, y, 4.5, 252)
      }
    })
  }
  atlas = canvas
  return canvas
}

type Crown = 'spruce' | 'broad' | 'birch' | 'grass'

// 枝层始终固定在树干上。法线沿树冠向外展，转动镜头不会让整片枝叶忽明忽暗。
function canopy(kind: Crown) {
  const xyz: number[] = [], uv: number[] = [], rgb: number[] = [], normals: number[] = [], index: number[] = []
  const bend = kind === 'birch' ? .53 : 0
  function point(x: number, y: number, z: number, u: number, v: number, light: number) {
    xyz.push(x + bend * y, y, z)
    uv.push(u * .25, 1 - v * .25)
    const s = kind === 'spruce' ? .30 : .50
    normals.push(x * s, .46 + y * .66, z * s)
    rgb.push(light * (.82 + y * .31), light, light * (1.13 - y * .29))
  }
  function layer(tile: number, row: number, a: number, width: number, base: number, top: number,
    offset: number, tilt: number, shift = 0) {
    const start = xyz.length / 3, c = cos(a), s = sin(a)
    for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) {
      const w = (2 * u - 1) * width + shift, d = offset + (2 * v - 1) * tilt
      const y = v ? top : base
      point(c * w - s * d, y, s * w + c * d, tile + u, row + (1 - v) * (row ? 1 : 2), .47 + 1.34 * y)
    }
    index.push(start, start + 1, start + 2, start + 2, start + 1, start + 3)
  }
  if (kind === 'spruce') {
    for (let i = 0; i < 4; i++) layer(i, 0, i * .77, 1.1 - i * .04, .003, 1 - i * .019, 0, 0)
    // 三轮枝各自向下披垂，填实从高处俯看时的树冠。
    for (let j = 0; j < 3; j++) {
      const start = xyz.length / 3, a = 1.24 * j, row = 2 + j % 2
      const radius = 1.03 - .25 * j, base = .19 + .207 * j
      point(0, base + .24, 0, .5, row + .5, 1.19)
      for (let i = 0; i < 4; i++) {
        const u = i === 1 || i === 2 ? 1 : -1, v = i < 2 ? -1 : 1
        point(radius * (cos(a) * u - sin(a) * v), base + .03 * sin(i * 4.3),
          radius * (sin(a) * u + cos(a) * v), .5 + u * .5, row + .5 + v * .5, .87 + .25 * j)
        index.push(start, start + (i + 1) % 4 + 1, start + i + 1)
      }
    }
  } else if (kind === 'grass') {
    for (let i = 0; i < 3; i++) layer(3, 2 + i % 2, 1.09 * i, 1, -.19, 1 - i * .06, 0, .055)
  } else {
    for (let j = 0; j < 5; j++) {
      layer(1 + j % 2, 2 + floor(j / 2) % 2, 1.257 * j, .75 + .12 * cos(j * 8.3),
        .14 + .065 * cos(j * 3), .77 + .09 * sin(j * 4), .42, .34, .17 * cos(j * 5))
    }
    layer(1, 3, .9, .87, .40, 1, 0, -.53)
    layer(2, 2, 2.4, .79, .54, 1.03, .06, .70)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  return g
}

// 直干深入地表，岳桦与矮灌木在离地处弯曲，再分叉伸入背风侧树冠。
function stem(bent: boolean) {
  if (!bent) return new THREE.ConeGeometry(.103, 1, 4, 1, true).translate(0, .34, 0)
  const xyz: number[] = [], index: number[] = []
  for (let i = 0; i < 3; i++) {
    const x = cos(i * tau / 3), z = sin(i * tau / 3)
    xyz.push(.11 * x, -.18, .11 * z, .063 * x - .09, .24, .063 * z)
    const a = 2 * i, b = (a + 2) % 6
    index.push(a, a + 1, b, b, a + 1, b + 1, a + 1, 6, b + 1, a + 1, 7, b + 1)
  }
  xyz.push(.51, .68, .19, .02, .68, -.30)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

function scree() {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -.85, -.79, -.69, .88, -.66, -.92, 1, -.47, .61, -.59, -.62, .91,
    -.63, .73, -.61, .41, .57, -.68, .84, .22, .35, -.43, .96, .46
  ], 3))
  g.setIndex([4, 7, 5, 5, 7, 6, 0, 1, 2, 0, 2, 3,
    0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 3, 6, 7, 3, 7, 0, 0, 7, 4])
  const facets = g.toNonIndexed()
  facets.computeVertexNormals()
  return facets
}

// 在山体自身的 UV 上画影。脚下的遮蔽大致圆形，斜射投影随地形升降收缩或拉长。
function groundShadows(size: number, sample: Sample) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')!
  const pixels = g.createImageData(size, size), data = pixels.data
  data.fill(255)
  const scale = size / 320
  function shade(x: number, z: number, radius: number, opacity: number) {
    const u = (x + 160) * scale - .5, v = (z + 160) * scale - .5
    const r = max(1.3, scale * radius), inv = 1 / (r * r)
    // 植被距离纹理边界至少 30 个世界单位。
    for (let j = Math.ceil(v - r); j <= v + r; j++) {
      const d = 1 - (j - v) * (j - v) * inv
      for (let i = Math.ceil(u - r); i <= u + r; i++) {
        const w = d - (i - u) * (i - u) * inv
        if (w <= 0) continue
        const k = 4 * (i + size * j), old = data[k]!
        const light = old - (old - 52) * opacity * w * w
        data[k] = data[k + 1] = data[k + 2] = light
      }
    }
  }
  function tree(x: number, y: number, z: number, r: number, h: number, spruce: boolean) {
    const dx = h * 65 / 108, dz = h * 42 / 108
    const rise = sample(x + dx, z + dz).y - y
    const f = 1 / max(.68, 1 + rise / h)
    shade(x, z, r * 1.16, .55)
    shade(x + .36 * f * dx, z + .36 * f * dz, 1.44 * r, .64)
    shade(x + .70 * f * dx, z + .70 * f * dz, (spruce ? .91 : 1.27) * r, .54)
  }
  function finish() {
    g.putImageData(pixels, 0, 0)
    return new THREE.CanvasTexture(canvas)
  }
  return { tree, shade, finish }
}

const tones = {
  spruce: ['#1e5a4b', '#719f57'],
  broad: ['#356d38', '#abd24e'],
  birch: ['#60823d', '#d7cd53'],
  tundra: ['#6e7237', '#cf9145'],
  desert: ['#817340', '#bcaa6b'],
  steppe: ['#83913b', '#eacf65'],
  meadow: ['#57913a', '#c5d85a'],
  stone: ['#535c64', '#b6a18a'],
  bark: ['#553d2d', '#92724b'],
  pale: ['#78624d', '#e9dbb7']
} as const
const palette = Object.fromEntries(Object.entries(tones).map(([key, [a, b]]) =>
  [key, [new THREE.Color(a), new THREE.Color(b)]])) as Record<keyof typeof tones, [THREE.Color, THREE.Color]>

/** 返回与 320 × 320 山体同向的线性灰度投影图。紧凑模式保留完整布局中的部分采样点。 */
export function plantForest(root: THREE.Group, sample: Sample, seed: number, compact = false): THREE.CanvasTexture {
  const shadows = groundShadows(compact ? 1024 : 2048, sample)
  const leaves = new THREE.MeshLambertMaterial({
    map: new THREE.CanvasTexture(foliageAtlas()), vertexColors: true,
    side: THREE.DoubleSide, alphaTest: .29, alphaToCoverage: true
  })
  leaves.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;')
  }
  const solid = new THREE.MeshLambertMaterial()
  const batches: THREE.InstancedMesh[] = []
  function create(name: string, g: THREE.BufferGeometry, material: THREE.Material, limit: number) {
    const mesh = new THREE.InstancedMesh(g, material, limit)
    mesh.name = name
    mesh.count = 0
    batches.push(mesh)
    return mesh
  }
  const treeLimit = compact ? 3250 : 13000, shrubLimit = compact ? 500 : 2000
  const spruce = create('云杉轮生枝叶', canopy('spruce'), leaves, treeLimit)
  const broad = create('阔叶林冠', canopy('broad'), leaves, treeLimit)
  const birch = create('岳桦与灌木枝叶', canopy('birch'), leaves, treeLimit + shrubLimit)
  const trunk = create('乔木树干', stem(false), solid, treeLimit)
  const curved = create('风弯树干', stem(true), solid, treeLimit + shrubLimit)
  const grass = create('草簇与穗', canopy('grass'), leaves, compact ? 3850 : 15400)
  const stones = create('山坡碎石', scree(), solid, compact ? 700 : 2800)
  const matrix = new THREE.Matrix4(), tint = new THREE.Color()
  function pose(x: number, y: number, z: number, r: number, h: number, depth: number, angle: number) {
    const u = cos(angle), v = sin(angle)
    matrix.set(r * u, 0, depth * v, x, 0, h, 0, y, -r * v, 0, depth * u, z, 0, 0, 0, 1)
  }
  function put(mesh: THREE.InstancedMesh, color: keyof typeof tones, t: number, value = 1) {
    const [a, b] = palette[color]
    tint.lerpColors(a, b, t).multiplyScalar(value)
    mesh.setMatrixAt(mesh.count, matrix)
    mesh.setColorAt(mesh.count++, tint)
  }

  // 随机打乱小区后再限量，避免密林只铺满山体的一侧。单独的定位序列在切换林带时保持不变。
  const cols = 342, rows = 280, cells = new Uint32Array(cols * rows)
  const layout = randomSource(seed), rand = randomSource(seed ^ 0x9e3779b9)
  for (let i = 0; i < cells.length; i++) {
    const j = floor(layout() * (i + 1))
    cells[i] = cells[j]!
    cells[j] = i
  }
  let trees = 0, shrubs = 0
  const count = compact ? cells.length / 4 : cells.length
  for (let i = 0; i < count; i++) {
    const cell = cells[i]!
    const x = -122 + ((cell % cols) + .08 + layout() * .84) * 244 / cols
    const z = -100 + (floor(cell / cols) + .08 + layout() * .84) * 199 / rows
    const distance = Math.sqrt(x * x + z * z)
    if (distance > 112 || rand() > (112 - distance) / 30) continue
    const { y, slope, cover, needleMix } = sample(x, z)
    if (cover === 'snow' || slope > 2.1) continue
    const grove = .5 + .22 * sin(.25 * x - .09 * z) * cos(.31 * z) + .15 * cos(.48 * x + .29 * z)
      + .12 * sin(x * .93 - z * .78)
    const tone = .4 * grove + .6 * rand()
    if (cover === 'conifer' || cover === 'mixed' || cover === 'birch') {
      if (trees >= treeLimit || rand() > (.18 + grove) * min(1, (1.49 - slope) / .64)) continue
      const fir = cover === 'conifer' || cover === 'mixed' && rand() < (needleMix ?? .26)
      const bent = cover === 'birch'
      const h = (fir ? 1.38 + 1.26 * rand() : bent ? .68 + .90 * rand() : 1.35 + 1.05 * rand())
        * (.84 + .27 * grove)
      const r = h * ((fir ? .235 : bent ? .45 : .36) + rand() * .11)
      pose(x, y, z, r, h, r * (.77 + .29 * rand()), bent ? (rand() - .5) * 1.63 : rand() * tau)
      put(bent ? curved : trunk, bent ? 'pale' : 'bark', rand())
      put(fir ? spruce : bent ? birch : broad, fir ? 'spruce' : bent ? 'birch' : 'broad', tone)
      shadows.tree(x, y, z, r, h, fir)
      trees++
    } else if (cover === 'rock') {
      if (stones.count >= stones.instanceMatrix.count || rand() > .16 + grove * .54) continue
      const r = .115 + rand() ** 2 * .55
      pose(x, y - r * .16, z, r, r * (.56 + rand() * .72), r * (.47 + .46 * rand()), rand() * tau)
      put(stones, 'stone', tone)
      shadows.shade(x + .20 * r, z + .16 * r, r * 1.72, .63)
    } else if (slope < 1.25) {
      const dry = cover === 'desert', tundra = cover === 'tundra'
      const chance = dry ? .025 : tundra ? .39 : cover === 'meadow' ? .07 : .035
      if (shrubs < shrubLimit && rand() < chance * 2 * grove) {
        const h = .24 + rand() ** 2 * (dry || tundra ? .36 : .24)
        const r = h * (.81 + .61 * rand())
        pose(x, y, z, r, h, r * .75, 2 * rand() - 1)
        put(curved, 'bark', rand())
        put(birch, cover, tone)
        shadows.shade(x + r * .33, z - h * .19, r * 1.23, .59)
        shrubs++
      } else if (grass.count < grass.instanceMatrix.count && rand() < grove * (dry ? .035 : tundra ? .41 : 1.21)) {
        const h = (.12 + .26 * rand()) * (dry || tundra ? .68 : 1)
        const r = h * (.85 + rand() * .63)
        pose(x, y, z, r, h, r * .92, rand() * tau)
        put(grass, cover, tone)
        shadows.shade(x, z, r * 1.17, .43)
      }
    }
  }
  for (const batch of batches) if (batch.count > 0) root.add(batch)
  return shadows.finish()
}
