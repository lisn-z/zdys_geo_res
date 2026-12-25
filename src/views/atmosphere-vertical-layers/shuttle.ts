import * as THREE from 'three'

type Point = [number, number, number]
// 机身站位、半宽、腹面、舱顶
type Section = [number, number, number, number]
const white = 0xf2f4f3, pearl = 0xd6dce0, tile = 0x202634, carbon = 0x444d59
const glass = 0x103353, metal = 0x738597, shadow = 0x080f18

// 在轨飞行的轨道器，已经分离外贮箱和助推器。机头朝 +X，翼展沿 Z。
export function createShuttle(material?: THREE.ShaderMaterial): THREE.Group {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const paint = new THREE.Color()
  function quad(color: number, a: Point, b: Point, c: Point, d: Point) {
    const i = positions.length / 3
    positions.push(...a, ...b, ...c, ...d)
    paint.setHex(color)
    for (let j = 0; j < 4; j++) colors.push(paint.r, paint.g, paint.b)
    indices.push(i, i+1, i+2, i, i+2, i+3)
  }

  // 圆拱形货舱，截面往下收成较平的黑色隔热瓦腹面。
  const body: Section[] = [
    [-3.47,.64,-.57,.58],[-3.24,.69,-.59,.63],[-2.54,.65,-.59,.64],
    [-2.32,.64,-.59,.62],[1.39,.64,-.59,.62],[1.75,.645,-.59,.72],
    [2.22,.63,-.585,.74],[2.53,.599,-.574,.69],[2.86,.55,-.55,.41],
    [3.08,.505,-.53,.287],[3.5,.405,-.451,.208],[3.77,.305,-.362,.14],
    [3.92,.195,-.265,.051],[3.986,.08,-.179,-.037],[4,.003,-.115,-.109],
  ]
  function shell([x,w,base,roof]: Section, a: number, side: number, offset = 0): Point {
    const s = Math.sin(a), c = Math.cos(a)
    const k = c < 0 ? .59 : .91
    return [x, (base + roof)/2 + ((roof-base)/2 + offset)*Math.sign(c)*Math.abs(c)**k,
      side * (w+offset)*s**k]
  }
  for (const side of [-1, 1]) {
    for (let i = 1; i < body.length; i++) {
      const a = body[i-1]!, b = body[i]!
      for (let j = 0; j < 24; j++) {
        const u = j * Math.PI/24, v = (j+1) * Math.PI/24
        const color = a[0]>=3.5 || j>=14 || (a[0]>=3.08 && j>=11) ? tile : white
        const p = shell(a,u,side), q = shell(a,v,side)
        quad(color,p,q,shell(b,v,side),shell(b,u,side))
        if (i===1) quad(carbon,p,q,[-3.47,0,0],[-3.47,0,0])
      }
    }
    // 按机身曲率铺设驾驶舱前窗、侧窗与窗框。
    for (const [i,from,to] of [[7,.027,.61],[7,.68,1.04],[6,.76,1.29]] as const) {
      for (let j = 0; j < 6; j++) {
        const u = from + (to-from)*j/6, v = from + (to-from)*(j+1)/6
        const at = (t: number, a: number): Point => {
          const a0 = shell(body[i]!,a,side,.026), a1 = shell(body[i+1]!,a+.04,side,.026)
          return [THREE.MathUtils.lerp(a0[0],a1[0],t),THREE.MathUtils.lerp(a0[1],a1[1],t),
            THREE.MathUtils.lerp(a0[2],a1[2],t)]
        }
        quad(glass,at(.11,u),at(.11,v),at(.97,v),at(.97,u))
        quad(metal,at(.018,u),at(.018,v),at(.11,v),at(.11,u))
      }
    }
    const door = (x: number, a: number): Point => shell([x,.64,-.59,.62],a,side,.008)
    for (const u of [0,1.43])
      quad(carbon,door(-2.32,u),door(-2.32,u+.027),door(1.39,u+.027),door(1.39,u))
    for (const x of [-2.32,-1.59,-.86,-.12,.61,1.36]) {
      for (let j = 0; j < 12; j++) {
        const a = j*.12
        quad(metal,door(x,a),door(x,a+.12),door(x+.013,a+.12),door(x+.013,a))
      }
    }
    // 双后掠三角翼，深色前缘和分段升降副翼。
    const span: Point[] = [[.47,2.08,-3.29],[1.16,-.25,-3.17],[1.87,-1.38,-3.04],[2.56,-2.37,-2.91]]
    const chord = (i: number, t: number, top = true): Point => {
      const [z,front,back] = span[i]!
      return [THREE.MathUtils.lerp(front,back,t),-.42 + (top ? (.27-.062*z)*Math.sin(Math.PI*t)**.6 : -.073),z*side]
    }
    for (let i = 1; i < span.length; i++) {
      const band = (u: number, v: number, color: number) =>
        quad(color,chord(i-1,u),chord(i,u),chord(i,v),chord(i-1,v))
      band(0,.05,carbon)
      band(.05,.42,white)
      band(.42,.79,white)
      band(.79,.807,carbon)
      band(.807,.95,pearl)
      band(.95,1,tile)
      quad(tile,chord(i-1,1,false),chord(i,1,false),chord(i,0,false),chord(i-1,0,false))
      for (const t of [0,1]) quad(tile,chord(i-1,t),chord(i,t),chord(i,t,false),chord(i-1,t,false))
    }
    for (const [u,v] of [[0,.42],[.42,.79],[.79,1]] as const)
      quad(tile,chord(3,u),chord(3,v),chord(3,v,false),chord(3,u,false))
    // 垂尾与方向舵，顶端为黑色隔热区。
    const fin = (t: number, f: number): Point =>
      [-1.87-1.5*t-(1.44-.91*t)*f,.45+1.53*t,side*(.084-.056*t)]
    for (const [a,b,color] of [[0,.06,carbon],[.06,.68,white],[.68,.71,tile],[.71,1,pearl]] as const) {
      quad(color,fin(0,a),fin(0,b),fin(.91,b),fin(.91,a))
      quad(tile,fin(.91,a),fin(.91,b),fin(1,b),fin(1,a))
    }
    const mirror = ([x,y,z]: Point): Point => [x,y,-z]
    if (side===1) {
      for (const f of [0,1]) quad(carbon,fin(0,f),fin(1,f),mirror(fin(1,f)),mirror(fin(0,f)))
      quad(tile,fin(1,0),fin(1,1),mirror(fin(1,1)),mirror(fin(1,0)))
    }
  }
  // 两侧轨道机动发动机舱，尾部三台主发动机呈三角形排列。在轨不显示推进火焰。
  function tube(y: number,z: number,profile: [number,number,number][]) {
    for (let i = 1; i < profile.length; i++) {
      const point = (j: number, k: number): Point => {
        const [x,r] = profile[j]!, a = Math.PI*k/12
        return [x, y+r*Math.cos(a), z+r*Math.sin(a)]
      }
      for (let k = 0; k < 24; k++)
        quad(profile[i]![2],point(i-1,k),point(i-1,k+1),point(i,k+1),point(i,k))
    }
  }
  for (const side of [-1,1]) tube(.49,.485*side,[
    [-1.72,.014,white],[-2.24,.204,white],[-2.64,.271,white],[-3.41,.269,white],
    [-3.52,.232,carbon],[-3.52,.063,tile],[-3.77,.121,metal],[-3.77,0,shadow],
  ])
  for (const [y,z] of [[.236,0],[-.236,.29],[-.236,-.29]] as const)
    tube(y,z,[[-3.42,.146,tile],[-3.68,.183,carbon],[-3.93,.252,metal],[-3.97,.254,carbon],
      [-3.97,.226,pearl],[-3.57,.091,shadow],[-3.57,0,shadow]])

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const group = new THREE.Group()
  group.name = '航天飞机（在轨示意）'
  const mesh = new THREE.Mesh(geo, material ?? new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}))
  mesh.renderOrder = 12
  group.add(mesh)
  return group
}
