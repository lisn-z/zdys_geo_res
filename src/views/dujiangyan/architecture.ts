import * as THREE from 'three'

export type Building = {
  x: number
  z: number
  floor: number
  base: number
  angle: number
  scale: number
  kind: 'hall' | 'tower' | 'house'
}

type Point = [number, number, number]
type UV = [number, number]

// 正面朝 +Z，顺次转向右山墙、背面和左山墙。
function sidePoint(side: number, x: number, y: number, z: number): Point {
  if (side === 1) return [z, y, -x]
  if (side === 2) return [-x, y, -z]
  if (side === 3) return [-z, y, x]
  return [x, y, z]
}

// 一垄筒瓦的阴影、弧顶反光和下缘搭接。远景由 mipmap 平均，避免高频细线闪动。
function tileMap() {
  const size = 32
  const data = new Uint8Array(size * size * 4)
  for (let v = 0; v < size; v++) {
    for (let u = 0; u < size; u++) {
      const t = u / size
      const arc = 41 * Math.cos((t - .23) * Math.PI * 2)
      const seam = v < 2 ? -44 : v === 2 ? 25 : 0
      const light = Math.min(255, Math.round(201 + arc + seam))
      data.set([light, light, light, 255], (v * size + u) * 4)
    }
  }
  const map = new THREE.DataTexture(data, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

class Surfaces {
  positions: number[] = []
  colors: number[] = []
  uvs: number[] = []
  private tint = new THREE.Color()

  triangle(a: Point, b: Point, c: Point, color: number, ua?: UV, ub?: UV, uc?: UV) {
    this.tint.setHex(color)
    const { r, g, b: blue } = this.tint
    this.positions.push(...a, ...b, ...c)
    this.colors.push(r, g, blue, r, g, blue, r, g, blue)
    if (ua && ub && uc) this.uvs.push(...ua, ...ub, ...uc)
  }

  quad(a: Point, b: Point, c: Point, d: Point, color: number) {
    this.triangle(a, b, c, color)
    this.triangle(a, c, d, color)
  }

  place(from: number, b: Building) {
    const p = this.positions
    const cs = Math.cos(b.angle) * b.scale
    const sn = Math.sin(b.angle) * b.scale
    for (let i = from; i < p.length; i += 3) {
      const x = p[i]!
      const z = p[i + 2]!
      p[i] = b.x + cs * x + sn * z
      p[i + 1] = b.floor + p[i + 1]! * b.scale
      p[i + 2] = b.z - sn * x + cs * z
    }
  }

  addTo(root: THREE.Group, name: string) {
    if (!this.positions.length) return
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.computeVertexNormals()
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    if (this.uvs.length) {
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2))
      material.map = tileMap()
    }
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    root.add(mesh)
  }
}

export function buildVillage(root: THREE.Group, buildings: Building[], ground: (x: number, z: number) => number): void {
  const parts = new Surfaces()
  const tiles = new Surfaces()
  const gold = 0xf0ba60
  const dark = 0x422c27
  const stone = 0x938c7d

  // 所有构件先在台基顶面的局部坐标中拼出，最后按建筑旋转、缩放并合批。
  function block(x: number, z: number, w: number, d: number, bottom: number, top: number, color: number) {
    const a: Point = [x - w, bottom, z + d]
    const b: Point = [x + w, bottom, z + d]
    const c: Point = [x + w, bottom, z - d]
    const e: Point = [x - w, bottom, z - d]
    const high = ([px, , pz]: Point): Point => [px, top, pz]
    const A = high(a), B = high(b), C = high(c), E = high(e)
    parts.quad(a, b, B, A, color)
    parts.quad(b, c, C, B, color)
    parts.quad(c, e, E, C, color)
    parts.quad(e, a, A, E, color)
    parts.quad(A, B, C, E, color)
    parts.quad(e, c, b, a, color)
  }

  function beam(a: Point, b: Point, radius: number, color: number) {
    const dx = b[0] - a[0], dz = b[2] - a[2]
    const scale = radius / Math.hypot(dx, dz)
    const at = (p: Point, k: number, up: number): Point =>
      [p[0] - k * dz * scale, p[1] + up * radius, p[2] + k * dx * scale]
    const A = at(a, 1, 1), B = at(b, 1, 1), C = at(b, -1, 1), D = at(a, -1, 1)
    const e = at(a, 1, -1), f = at(b, 1, -1), g = at(b, -1, -1), h = at(a, -1, -1)
    parts.quad(A, B, C, D, color)
    parts.quad(e, f, B, A, color)
    parts.quad(g, h, D, C, color)
    parts.quad(f, g, C, B, color)
    parts.quad(h, e, A, D, color)
    parts.quad(e, h, g, f, color)
  }

  for (const building of buildings) {
    const firstPart = parts.positions.length, firstTile = tiles.positions.length
    const { kind, floor, base, scale, x, z } = building
    const house = kind === 'house'
    const tower = kind === 'tower'
    const variation = .5 + .5 * Math.sin(4.71 * x + 2.91 * z)
    const wall = !house ? 0xf7d997 : variation < .33 ? 0xeee0c2 : variation < .7 ? 0xfff6e3 : 0xf4ecd8
    const timber = house ? 0x6d4430 : 0xb33722
    const roofColor = !house ? 0x476377 : variation < .38 ? 0x5a6d74 : variation < .75 ? 0x52646f : 0x48565d
    const ridgeColor = house ? 0x8d928a : 0xd59e51
    const footW = house ? 1.12 : tower ? 1.43 : 2.08
    const footD = house ? .72 : tower ? 1.43 : 1.18
    const low = Math.min(-.05, (base - floor) / scale)
    block(0, 0, footW - .025, footD - .025, low, -.035, stone)
    block(0, 0, footW, footD, -.035, 0, 0xdacbb3)
    // 山门面向下坡。每级石阶采样外端两角和中点，直到踏面接入山坡。
    const cos = Math.cos(building.angle), sin = Math.sin(building.angle)
    const step = house ? .105 : .085
    const halfWidth = house ? .29 : .5
    for (let n = 0; n < 26; n++) {
      const v = footD + (n + 1) * step
      const at = (u: number) => (ground(x + scale * (u * cos + v * sin), z + scale * (v * cos - u * sin)) - floor) / scale
      const top = -.015 - n * .127
      const bottom = Math.min(at(-halfWidth), at(0), at(halfWidth)) - .13
      if (bottom >= top) break
      block(0, v - step * .5, halfWidth, step * .5, bottom, top, n % 2 ? 0xbdb0a1 : 0xcebeab)
      if (at(0) >= top - .04) break
    }

    function storey(w: number, d: number, bottom: number, eave: number) {
      const height = eave - bottom
      block(0, 0, w, d, bottom, eave + (house ? .04 : .074), wall)
      block(0, 0, w + .015, d + .015, bottom + .003, bottom + height * .115, house ? stone : dark)
      block(0, 0, w + .055, d + .055, eave - .118, eave + .011, timber)
      block(0, 0, w + .085, d + .085, eave - .071, eave + .02, house ? dark : 0x205151)
      for (let side = 0; side < 4; side++) {
        const span = side % 2 ? d : w
        const out = side % 2 ? w : d
        const bays = house && side % 2 ? 1 : !house && !tower && !(side % 2) ? 5 : 3
        const bay = 2 * span / bays
        function panel(center: number, width: number, start: number, end: number, color: number, offset: number) {
          const p = (i: number, y: number) => sidePoint(side, center + width * i, bottom + y * height, out + offset)
          parts.quad(p(-1, start), p(1, start), p(1, end), p(-1, end), color)
        }
        for (let j = 0; j < bays; j++) {
          const cx = -span + (j + .5) * bay
          const door = side === 0 && j === (bays - 1) / 2
          const width = Math.min(.265, bay * (door ? .39 : .31))
          panel(cx, width, door ? .006 : .30, .77, timber, .021)
          panel(cx, width * .86, door ? .01 : .345, .728, door ? dark : 0x283743, .026)
          panel(cx, .014, door ? .018 : .338, .739, timber, .031)
          if (!door) panel(cx, width * .9, .565, .60, timber, .036)
          const [px, , pz] = sidePoint(side, cx - bay * .5, 0, out)
          const post = house ? .023 : .043
          block(px, pz, post, post, bottom + .008, eave - .076, timber)
          if (!house) block(px, pz, .07, .07, eave - .20, eave - .122, gold)
        }
      }
    }

    // 两坡悬山和四坡屋面共用檐口曲线。四坡的两侧收至正脊端点，转角在同一条戗脊上。
    function roof(w: number, d: number, eave: number, rise: number, ridge: number) {
      const lift = house ? .043 : .225
      const cols = house ? 6 : 10
      const rows = house ? 3 : 4
      const corner = (s: number) => Math.pow(Math.abs(s), 5)
      const level = (s: number, t: number, end: boolean) => eave + rise * Math.pow(t, 1.65)
        + lift * (corner(s) * (1 - t) ** 2 + (ridge ? (end ? 1 : corner(s)) * .25 * t : 0))
      for (let side = 0; side < 4; side++) {
        const end = side % 2 === 1
        if (end && house) continue
        const span = (t: number) => end ? d * (1 - t) : w * (1 - t) + ridge * t
        const at = (s: number, t: number, dy = 0) => sidePoint(side, s * span(t), level(s, t, end) + dy,
          end ? w * (1 - t) + ridge * t : d * (1 - t))
        const uv = (s: number, t: number): UV => [s * span(t) * 11, t * (end ? w - ridge : d) * 8]
        for (let i = 0; i < cols; i++) {
          const a = 2 * i / cols - 1, b = 2 * (i + 1) / cols - 1
          const fascia = house ? .047 : .09
          parts.quad(at(a, 0, -fascia), at(b, 0, -fascia), at(b, 0), at(a, 0), house ? dark : timber)
          if (!house) parts.triangle(at(b, 0, -fascia), at(a, 0, -fascia), [0, eave - .11, 0], dark)
          if (!house) beam(at(a, 0), at(b, 0), .018, gold)
          for (let j = 0; j < rows; j++) {
            const t = j / rows, u = (j + 1) / rows
            tiles.triangle(at(a, t), at(b, t), at(b, u), roofColor, uv(a, t), uv(b, t), uv(b, u))
            if (span(u) > 0) tiles.triangle(at(a, t), at(b, u), at(a, u), roofColor, uv(a, t), uv(b, u), uv(a, u))
          }
        }
        if (!end) {
          for (const edge of [-1, 1]) {
            for (let j = 0; j < rows; j++) {
              const t = j / rows, u = (j + 1) / rows
              beam(at(edge, t), at(edge, u), house ? .023 : .034, ridgeColor)
              if (house) {
                const gable = (r: number, high: boolean) => sidePoint(side, edge * .997,
                  high ? level(.997 / w, r, false) : eave - .015, d * (1 - r))
                parts.quad(gable(t, false), gable(u, false), gable(u, true), gable(t, true), wall)
              }
            }
            if (!house) beam(at(edge, .10, .01), at(edge, 0, .10), .029, gold)
          }
        }
      }
      if (ridge > 0) {
        const top = (s: number): Point => [s * ridge, level(s, 1, false) + .019, 0]
        for (let i = 0; i < 4; i++) beam(top(i * .5 - 1), top(i * .5 - .5), house ? .029 : .055, ridgeColor)
        if (!house) {
          for (const sign of [-1, 1]) {
            beam(top(sign), [sign * (ridge + .12), eave + rise + .22, 0], .044, gold)
          }
        }
      }
    }

    if (house) {
      const eave = .81 + variation * .095
      const width = 1.20 + .022 * variation
      storey(.995, .565, 0, eave)
      roof(width, .795, eave, .43 + (1 - variation) * .075, width)
    } else if (!tower) {
      storey(1.85, .97, 0, 1.40)
      roof(2.24, 1.35, 1.40, .78, 1.20)
    } else {
      for (let i = 0; i < 3; i++) {
        const w = 1.105 - i * .228
        const y = i === 0 ? 0 : i * 1.365 + .19
        const eave = 1.17 + i * 1.365
        storey(w, w, y, eave)
        if (i) {
          const rail = w + .23
          block(0, 0, rail + .046, rail + .046, y - .15, y, 0x772f21)
          for (let side = 0; side < 4; side++) {
            for (let j = 0; j < 6; j++) {
              const [px, , pz] = sidePoint(side, rail * (j / 3 - 1), 0, rail)
              block(px, pz, .023, .023, y - .01, y + .23, timber)
            }
            beam(sidePoint(side, -rail, y + .20, rail), sidePoint(side, rail, y + .20, rail), .026, gold)
          }
        }
        const rim = 1.60 - .205 * i
        roof(rim, rim, eave, i === 2 ? .98 : .62, 0)
      }
      // 攒尖宝顶
      block(0, 0, .045, .045, 4.76, 5.43, gold)
      for (const [y, size] of [[4.96, .16], [5.18, .097]] as const) {
        for (let side = 0; side < 4; side++) {
          const a = sidePoint(side, -size * .7, y, size * .7)
          const b = sidePoint(side, size * .7, y, size * .7)
          parts.triangle(a, b, [0, y + size, 0], gold)
          parts.triangle(b, a, [0, y - size, 0], 0xb77a31)
        }
      }
    }
    parts.place(firstPart, building)
    tiles.place(firstTile, building)
  }
  parts.addTo(root, '台基、白墙与木构')
  tiles.addTo(root, '青瓦屋面')
}
