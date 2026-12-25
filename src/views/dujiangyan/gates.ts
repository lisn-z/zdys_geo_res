import * as T from 'three'

// 闸孔中心在相邻两条墩轴线的中点。场景沿 +Z 顺流，鱼嘴以东的内江保持敞开。
export const gateZ = -44
export const gateLeft = -24.4
export const gateRight = -6
export const gateCount = 8
export const branchEndX = -31.4
export const branchEndZ = -42

type Part = { matrix: T.Matrix4, color: number }

// 平面上迎水端圆尖、背水端倒圆。沿 Y 从墩底向上挤出，便于分段铺砌。
function pierGeometry() {
  const plan = new T.Shape()
  plan.moveTo(-.5, -.88)
  plan.lineTo(-.5, .88)
  plan.quadraticCurveTo(-.5, 1.14, 0, 1.43)
  plan.quadraticCurveTo(.5, 1.14, .5, .88)
  plan.lineTo(.5, -.88)
  plan.quadraticCurveTo(.5, -1.14, 0, -1.14)
  plan.quadraticCurveTo(-.5, -1.14, -.5, -.88)
  return new T.ExtrudeGeometry(plan, { depth: 1, bevelEnabled: false, curveSegments: 3 })
    .rotateX(-Math.PI / 2)
}

export function buildGates(root: T.Group): void {
  const cube = new T.BoxGeometry()
  const stone = pierGeometry()
  const material = new T.MeshLambertMaterial()
  const frame = new T.Object3D()
  const tint = new T.Color()
  const deck = 2.87
  const bed = -2.65

  function batch(name: string, geometry: T.BufferGeometry, parts: Part[]) {
    const mesh = new T.InstancedMesh(geometry, material, parts.length)
    mesh.name = name
    parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, tint.setHex(color))
    })
    root.add(mesh)
  }

  function span(name: string, x: number, z: number, endX: number, endZ: number, count: number) {
    const length = Math.hypot(endX - x, endZ - z)
    const pitch = length / count
    const yaw = Math.atan2(z - endZ, endX - x)
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const masonry: Part[] = [], bridge: Part[] = []
    const main = count === gateCount
    // u 沿闸线，v 沿闸孔指向下游。支闸的桥面、闸门、桥台共用同一局部坐标系。
    function place(parts: Part[], u: number, y: number, v: number,
      w: number, h: number, d: number, color: number) {
      frame.position.set(x + c * u + s * v, y, z - s * u + c * v)
      frame.rotation.y = yaw
      frame.scale.set(w, h, d)
      frame.updateMatrix()
      parts.push({ matrix: frame.matrix.clone(), color })
    }
    const box = (u: number, y: number, v: number, w: number, h: number, d: number, color: number) =>
      place(bridge, u, y, v, w, h, d, color)

    for (let i = 1; i < count; i++) {
      const u = i * pitch
      place(masonry, u, bed, 0, .44, .28 - bed, 1.04, 0x656d68)
      for (let j = 0; j < 6; j++) {
        place(masonry, u, .28 + .35 * j, 0, j % 2 ? .41 : .42, .35, 1, j % 2 ? 0xaba99a : 0xb9b9ac)
      }
      place(masonry, u, 2.38, 0, .46, .22, 1.03, 0xd2cfbf)
    }

    // 两闸交会处只建一座共用桥台。外侧台阶分别落到鱼嘴顶和西岸。
    function footing(u: number, side: number) {
      const w = side ? 1 : 1.26
      box(u, (bed + 2.61) / 2, 0, w, 2.61 - bed, 2.46, 0x898f87)
      box(u, 2.735, 0, w + .09, .29, 2.56, 0xd0c8b7)
      if (!side) return
      const landing = main ? 1.76 : 1.47
      for (let j = 0; j < 8; j++) {
        const top = deck - (deck - landing) * (j + 1) / 8
        box(u + side * (.62 + j * .165), (top + .35) / 2, 0, .166, top - .35, 1.22, j % 2 ? 0xbaae99 : 0xc7bfad)
      }
    }
    footing(0, main ? 0 : -1)
    if (main) footing(length, 1)

    box(length / 2, 2.73, .07, length, .28, 1.64, 0xcfcbbb)
    box(length / 2, deck + .015, .04, length, .03, 1.27, 0x737e7e)
    for (const side of [-1, 1]) {
      const v = .07 + side * .76
      box(length / 2, 2.54, v, length, .16, .16, 0x655e56)
      box(length / 2, 2.94, v, length, .14, .16, 0xc5b8a1)
      box(length / 2, 3.16, v, length, .046, .048, 0x964932)
      box(length / 2, 3.34, v, length, .058, .064, 0x77382b)
      for (let i = 0; i <= 4 * count; i++) {
        box(i * pitch / 4, 3.17, v, .055, .35, .055, 0x85503e)
      }
    }

    // 固定在提闸状态。最低门缘高 2.45，丰水位 1.12 以上仍留有过流净空。
    for (let i = 0; i < count; i++) {
      const mid = pitch * (i + .5)
      const width = pitch - .34
      box(mid, 2.84, -.88, width, .78, .11, 0x426667)
      for (const y of [2.51, 2.84, 3.18]) {
        box(mid, y, -.952, width, .09, .058, 0x749393)
      }
      for (const side of [-1, 1]) {
        const lift = mid + side * width * .32
        box(lift, 2.86, -.99, .08, .81, .05, 0x354d53)
        box(lift, 3.43, -.89, .05, .45, .055, 0x394a52)
        box(lift, 3.54, -.81, .32, .20, .35, 0xc58b47)
        box(lift, 3.66, -.81, .37, .055, .40, 0xe6c994)
      }
    }
    for (let i = 0; i <= count; i++) {
      box(i * pitch, 3.04, -.9, .19, .87, .26, 0x7c8682)
    }
    box(length / 2, 3.44, -.86, length, .10, .28, 0x485e67)
    batch(name, cube, bridge)
    batch(name + '砌石墩', stone, masonry)
  }

  span('外江闸', gateLeft, gateZ, gateRight, gateZ, gateCount)
  span('沙黑总河闸', branchEndX, branchEndZ, gateLeft, gateZ, 2)
}
