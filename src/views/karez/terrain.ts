import * as T from 'three'
import { surface } from './surfaces'
import type { XYZ } from '@/components/common/landform-lab/water-types'
import { clamp, Drawing, ease, generator, lerp, mix, noise, shade } from './drawing'
import { inlet, outlet } from './hydraulics'

export const left = -68, right = 68, back = -44, front = 12, bottom = -15
export const wells = [inlet, -28, -20, -12, -4, 4, 12]
export const radius = .98, rim = 3
export const streamX = (z: number) => -44 + .5 * z + Math.sin(z * .95) * .74 + .23 * Math.sin(2.1 * z)
export const meltSurface = (z: number) => 20.57 - .062 * z + .039 * z * z
export const canalZ = (x: number) => -6 * ease(29, 39, x)
export const openBed = (x: number) => -.065 * clamp((x - outlet) / 13) * 13 - .048 * Math.max(0, x - 47)
const pond = (x: number, z: number) => Math.hypot((x - 42) * .89, (z + 6) * 1.13) -
  5.14 + .18 * Math.sin(x * 1.33 + z * .76) + .17 * Math.sin(z * 1.74)
export function bank(x: number, z: number) {
  const r = 1.35 - .83 * ease(38, 47, x)
  let d = Math.min(pond(x, z), Math.abs(z - canalZ(x)) - r)
  // 支渠只接在涝坝下游
  if (z < -6) d = Math.min(d, Math.hypot(x - 57.75, Math.max(0,-22-z)) - .38)
  return d
}

const peaks = [
  [-65, -30, 20, 1.1, 1.18], [-55, -23, 24, 1.32, 1.1], [-61, -11, 17, 1.42, 1.42],
  [-48, -31, 23, 1.44, 1.39], [-41, -34, 17, 1.24, 1.41], [-33, -40, 16, .96, 1.23],
  [-44, -18, 12, 1.24, 1.11], [-59, -40, 17, 1.1, 1.26], [-34, -27, 9, 1.21, .92],
] as const

function mountain(x: number, z: number) {
  if (x > -12 || z > -2) return 0
  let h = 0
  const xx = x + 2.35 * noise(x / 4, z / 5) - 1.2, zz = z + noise(x / 2, z / 4) * 1.7 - .8
  for (const [a, b, y, w, d] of peaks) h = Math.max(h, y - Math.hypot((xx - a) * w, (zz - b) * d))
  const ridge = 2 * Math.abs(noise(x / 3, z / 5) - .5) + 1.1 * Math.abs(noise(x, z / 2) - .5)
  return (h * (.88 + ridge * .15) + (ridge - .5) * 1.34 * ease(0, 6, h)) * ease(-2, -7, z)
}
export function grade(x: number) {
  return 1.23 + .293 * Math.max(0, outlet - x) - .041 * Math.max(0, x - outlet)
}
function hill(x: number, z: number) {
  const scarps = ease(-24, -44, z) * (1 - ease(2, 15, z)) * (3 + noise(x / 7, z / 6) * 7 + noise(x / 2.5, z / 3.5) * 2)
  const v = noise(x * .21, z * .21)
  const knolls = (noise(x / 7, z / 6) * 2.5 - .84 + (v - .5) * .7 + (noise(x * .73, z * .8) - .5) * .22)
  return scarps + knolls * ease(2.75, 11, Math.abs(z)) * (1 - ease(15, 26, x))
}
// 龙口两侧的地表网格分辨率不同，共用边上的细网格顶点落在粗网格线段上。
export function ground(x: number, z: number) {
  if (x===outlet && Math.abs(z)>3.5) {
    const a = Math.floor(2*z)/2
    return lerp(surfaceHeight(x,a),surfaceHeight(x,a+.5),2*(z-a))
  }
  return surfaceHeight(x,z)
}
function surfaceHeight(x: number, z: number) {
  const portal = 2.06 * ease(17, 24, x) * ease(29, 24, x) * ease(7.5, 3.5, Math.abs(z))
  const level = grade(x) + portal + hill(x, z)
  if (x < outlet) {
    const natural = level + mountain(x,z)
    if (x > -37 || z < -22 || z >= 5) return natural
    const dist = Math.abs(x - streamX(z))
    const channel = meltSurface(z) - .13 + .6 * ease(.46, 1.65, dist)
    const outer = Math.max(channel, natural)
    const trench = lerp(channel, outer, ease(1, 3.8, dist))
    return lerp(natural, trench, ease(-22,-19,z) * ease(5,3,dist) * ease(5,.01,z))
  }
  const d = bank(x, z)
  if (d > 2) return level
  const bed = openBed(x) - .62 * ease(.25, -1.4, pond(x, z)) - .034 * Math.max(0, -6 - z)
  const edge = .17 * ease(2, .85, d) * ease(.08, 1, d)
  const channel = x > 55 && x < 60 && z < -6
  return lerp(bed, level + edge, ease(0, channel ? .57 : 1.24, d))
}

export function wildGround(x: number, z: number) {
  if (x <= 17) return ground(x,z)
  const dunes = 1.73 * noise(x*.104+1.9,z*.136)+.38*noise(x*.52,z*.44)-.53
  return grade(x)+hill(x,z)+dunes*ease(17,34,x)
}

// 依据 patch 的同一条对角线做重心插值，碎石和植被落在实际网格上。
export function support(x: number,z: number, wild = false) {
  const scale = !wild && x >= outlet ? 4 : 2, step = 1/scale
  const a = Math.floor(x*scale)*step, b = Math.floor(z*scale)*step
  const u = (x-a)*scale, v = (z-b)*scale
  const h = wild ? wildGround : x >= outlet ? ground : roofGround
  if (u+v <= 1) return (1-u-v)*h(a,b) + u*h(a+step,b) + v*h(a,b+step)
  return (u+v-1)*h(a+step,b+step)+(1-v)*h(a+step,b)+(1-u)*h(a,b+step)
}

// 埋入岩体的洞口在 x = outlet 处形成出露面，地表保持自然纵坡。
export function roofGround(x: number, z: number) {
  return x === outlet ? ground(x - 1e-6, z) : ground(x, z)
}
// 纵剖面边缘沿地表网格的折线取值，避免重新采样曲面导致细裂缝。
export function profileTop(x:number,natural=false) {
  const sample = natural ? wildGround : roofGround
  const a = Math.floor(2*x)/2
  return lerp(sample(a,0),sample(a+.5,0),2*(x-a))
}
function landTint(x: number, z: number, y: number, rnd: number, wild = false) {
  const mottling = noise(x * .29, z * .35) * .51 + noise(x * 1.7, z * 1.4) * .18 +
    noise(x * .11, z * .11) * .31
  const high = ease(22, 32, y + 4 * mottling)
  const snowline = 31 + noise(x * .51, .4 * z) * 4 + noise(x * .16, z * .2) * 3.8
  const sand = mix('#d6aa79', '#ffdfa0', mottling * 1.28)
  sand.lerp(mix('#ba7459', '#df9466', mottling), ease(-26, -42, z) * .85)
  const green = wild ? 0 : ease(22, 38, x - Math.abs(z + 10) * .27 + 9 * (mottling - .5)) * ease(-33, -23, z)
  sand.lerp(mix('#94af56', '#e0cc77', mottling), green)
  if (!wild && x >= outlet && bank(x, z) < 1.8) {
    sand.lerp(mix('#936039', '#e1b270', mottling), ease(1.8, .46, bank(x, z)))
  }
  const rock = mix('#a67d64', '#748aa2', ease(22, 33, y + mottling * 6))
  rock.lerp(mix('#e0edfb', '#fffef6', mottling), ease(snowline - .65, snowline + .4, y))
  return sand.lerp(rock, high).multiplyScalar(.942 + rnd * .125)
}

type Vertex = { p: XYZ; c: T.Color }
function patch(d: Drawing, x0: number, x1: number, z0: number, z1: number, step: number, random: () => number, wild = false) {
  const m = Math.round((x1 - x0) / step), n = Math.round((z1 - z0) / step)
  let row: Vertex[] = []
  const vertex = (i: number, j: number): Vertex => {
    const x = x0 + i * step, z = z0 + j * step
    const y = wild ? wildGround(x,z) : x1 === outlet ? roofGround(x, z) : ground(x, z)
    return { p: [x,y,z], c: landTint(x, z, y, random(),wild) }
  }
  const u = new T.Vector3(), v = new T.Vector3(), w = new T.Vector3()
  const face = (a: Vertex, b: Vertex, c: Vertex) => {
    const n = u.fromArray(b.p).sub(w.fromArray(a.p)).cross(v.fromArray(c.p).sub(w)).normalize()
    const light = .46 + .68 * Math.max(0, n.y * .775 - n.x * .43 + n.z * .46)
    const blue = .21 * ease(.83, .5, light) * ease(18, 30, a.p[1])
    const tint = (c: T.Color) => shade(c, light).lerp(new T.Color('#6c89a7'), blue)
    d.tri(a.p, b.p, c.p, tint(a.c), tint(b.c), tint(c.c))
  }
  for (let j = 0; j <= n; j++) {
    const next = Array.from({ length: m + 1 }, (_, i) => vertex(i, j))
    if (j) for (let i = 0; i < m; i++) {
      const x = x0 + i * step
      if (!wild && Math.abs(z0 + (j - .5) * step) < rim && x < outlet &&
          wells.some(w => Math.abs(x + step * .5 - w) < rim)) continue
      face(row[i]!, next[i]!, row[i+1]!)
      face(row[i+1]!, next[i]!, next[i+1]!)
    }
    row = next
  }
}
function wellLip(d: Drawing, x: number, side: number, random: () => number) {
  let prev: XYZ[] = []
  const sectors: XYZ[][] = []
  const tints = ['#533527','#975635','#fed797','#e9b371','#b77644','#cc9853','#efc886']
  for (let k = 0; k <= 24; k++) {
    const theta = Math.PI * k / 24, dx = Math.cos(theta), dz = side * Math.sin(theta)
    const borderX = Math.min(rim,Math.max(-rim,(12-k)*.5))
    const borderZ = side * Math.min(rim,.5*k,.5*(24-k))
    const bump = noise(x * .25 + dx * 2, dz * 2) - .5
    const ring: XYZ[] = [
      [radius,0], [1.06,.63 + bump * .33], [1.29,.94 + bump * .37], [1.57,.83 + bump * .47],
      [2.22 + .23 * bump,.24], [2.62 + .25 * bump,.04], [rim,0],
    ].map(([rr, h]) => {
      const u = x + dx * rr!, v = dz * rr!
      return [u,ground(u,v) + h!,v]
    })
    ring[6] = [x+borderX,ground(x+borderX,borderZ),borderZ]
    sectors.push(ring)
    if (k) for (let i = 0; i < ring.length - 1; i++) {
      const f = (1 - .19 * dx + .12 * dz) * (.89 + .2 * random())
      const a = shade(tints[i]!, f), b = shade(tints[i+1]!, f)
      const edgeTint = (p: XYZ) => shade(landTint(p[0],p[2],p[1],.5),.888)
      const edge = i === ring.length - 2
      d.quad(prev[i]!, ring[i]!, ring[i+1]!, prev[i+1]!, a, a,
        edge ? edgeTint(ring[i+1]!) : b, edge ? edgeTint(prev[i+1]!) : b)
    }
    if (k === 0 || k === 24) {
      for (let j = 0; j < ring.length - 1; j++) {
        const a = ring[j]!, b = ring[j+1]!
        if (side < 0) d.quad([a[0], grade(a[0]), 0], [b[0], grade(b[0]), 0], b, a, '#bb7a47')
      }
    }
    prev = ring
  }
  for (let i = 0; i < 64; i++) {
    const sector = 1 + Math.floor(random() * 22), j = 2 + Math.floor(random() * 3)
    const here = sectors[sector]!, next = sectors[sector+1]!
    const a = here[j]!, b = next[j+1]!, c = random() > .5 ? next[j]! : here[j+1]!
    const u = random(), v = random()*(1-u)
    const interpolate = (k: 0|1|2) => a[k]*u + b[k]*v + c[k]*(1-u-v)
    const s = .046 + .161 * random()
    d.lump(interpolate(0),interpolate(1)-s*.21,interpolate(2),s,1.12*s,.75*s,
      mix('#8b5938', '#e2ae71', random()),random,5)
  }
}
function sides(d: Drawing, x0: number, z0: number, x1: number, z1: number, step: number, h = ground) {
  const n = Math.round((Math.abs(x1 - x0) + Math.abs(z1 - z0)) / step)
  let a: XYZ = [x0, h(x0, z0), z0]
  for (let i = 1; i <= n; i++) {
    const x = lerp(x0, x1, i/n), z = lerp(z0, z1, i/n), b: XYZ = [x, h(x,z), z]
    d.quad([a[0],bottom,a[2]], [x,bottom,z], b, a, '#805d52', '#805d52', '#c88b5c', '#c88b5c')
    a = b
  }
}

export type Sides = [T.Group,T.Group]
export function terrain(common: Sides, built: Sides, wild: Sides, downstream: Sides) {
  const random = generator(315), land = surface('land')
  for (const i of [0,1] as const) {
    const side = i ? 1 : -1, z0 = i ? 0 : back, z1 = i ? front : 0
    const far = i ? front : back
    // 自然对照与建成后共用雪山、山前戈壁及底面。仅替换沿井带与下游地表。
    const mountain = new Drawing()
    patch(mountain,left,-39,z0,z1,.5,random)
    patch(mountain,-39,17,i ? rim : back,i ? front : -rim,.5,random)
    sides(mountain,left,z0,left,z1,.5)
    sides(mountain,left,far,17,far,.5)
    mountain.quad([left,bottom,z0], [right,bottom,z0], [right,bottom,z1], [left,bottom,z1], '#816152')
    mountain.mesh(common[i],land)

    const d = new Drawing()
    patch(d,-39,17,i ? 0 : -rim,i ? rim : 0,.5,random)
    const east = i ? d : new Drawing()
    patch(east,17,outlet,z0,z1,.5,random)
    patch(east,outlet,right,z0,z1,.25,random)
    for (const x of wells) wellLip(d,x,side,random)
    sides(east,right,z0,right,z1,.25)
    sides(east,17,far,outlet,far,.5)
    sides(east,outlet,far,right,far,.25)
    const belt = d.mesh(built[i],land)
    if (!i) {
      belt.name = 'well-belt'
      east.mesh(downstream[0],land)
    }

    const fan = new Drawing()
    patch(fan,-39,17,i ? 0 : -rim,i ? rim : 0,.5,random,true)
    const dry = i ? fan : new Drawing()
    patch(dry,17,right,z0,z1,.5,random,true)
    sides(dry,right,z0,right,z1,.5,wildGround)
    sides(dry,17,far,right,far,.5,wildGround)
    fan.mesh(wild[i],land)
    if (!i) dry.mesh(downstream[1],land)
  }
}
