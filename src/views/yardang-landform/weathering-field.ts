import * as THREE from 'three'

type Point = [number, number]
const extent = 22
const size = 768
const pixels = size / extent

// Distances on the tangent plane of the selected rock face. Shared edges close
// a few scales; the smaller cracks taper out without forming a regular tiling.
const a: Point = [-1.34, 3.6], b: Point = [-.45, 1.2]
const c: Point = [-.96, -.53], d: Point = [.56, -2.65], e: Point = [2.95, .73]
export const seamAnchors = [a, b, e, c] as const
export const weatheringSpan = extent

export function createFractureField() {
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < data.length; i += 4) data[i] = 255
  let seed = 5307
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296
  const toPixel = (x: number) => (x + extent * .5) * pixels

  // Recursively chipped edges keep both sides of each flake registered.
  function roughen(p: Point, q: Point, line: Point[]) {
    const dx = q[0] - p[0], dy = q[1] - p[1]
    if (dx * dx + dy * dy < .008) { line.push(q); return }
    const t = .4 + .2 * random(), k = (random() - .5) * .32
    const m: Point = [p[0] + t * dx - k * dy, p[1] + t * dy + k * dx]
    roughen(p, m, line)
    roughen(m, q, line)
  }
  // R is distance, G is the time the tip arrives, B is the mature aperture.
  // Bake once so the two heat/cool cycles need only a uniform change per frame.
  function crack(start: number, end: number, width: number, path: Point[], taper = false) {
    const line = [path[0]!]
    for (let i = 1; i < path.length; i++) roughen(path[i-1]!, path[i]!, line)
    for (let i = 1; i < line.length; i++) {
      const p = line[i-1]!, q = line[i]!, t = i / (line.length - 1)
      const x = toPixel(p[0]), y = toPixel(p[1]), dx = (q[0]-p[0])*pixels, dy = (q[1]-p[1])*pixels
      const reach = pixels * .64
      const aperture = width * (.86 + .16 * Math.sin(18*t) + .21 * random()) * (taper ? 1 - .93*t*t : 1)
      for (let iy = Math.floor(y-reach); iy <= y+reach; iy++) for (let ix = Math.floor(x-reach); ix <= x+reach; ix++) {
        const u = ix+.5-x, v = iy+.5-y
        const h = Math.min(1, Math.max(0, (u*dx+v*dy)/(dx*dx+dy*dy)))
        const distance = Math.sqrt((u-dx*h)**2 + (v-dy*h)**2) / pixels
        const j = (iy*size+ix)*4
        if (distance > .5 || 510*distance - aperture*120 >= data[j]! - data[j+2]!*120/650) continue
        data[j] = Math.round(510*distance)
        data[j+1] = Math.max(0, Math.round(255*(start+(end-start)*t)))
        data[j+2] = Math.round(650*aperture)
      }
    }
    return line
  }

  crack(-.22, .19, .16, [a, [-1.02,4.5], [-1.43,5.27], [-1.26,6.9], [-1.87,7.54]], true)
  const ab = crack(-.08, .08, .21, [a, [-1.5,2.95], [-.39,1.65], b])
  const bc = crack(.08, .18, .25, [b, [-.25,.52], [-.88,-.14], c])
  const cd = crack(.18, .30, .23, [c, [-.44,-1.5], [.31,-1.95], d])
  crack(.30, .52, .20, [d, [.3,-3.65], [.76,-4.34], [.66,-4.96], [1.62,-6.7], [1.4,-7.95]], true)
  const be = crack(.14, .32, .16, [b, [.44,1.52], [1.76,.98], e])
  const left = crack(.21, .53, .153, [c, [-2.3,-.28], [-3.63,.62], [-3.25,2.24], [-2.1,2.73], a])
  const lower = crack(.34, .64, .18, [d, [1.75,-2.81], [3.12,-1.76], [3.53,-.83], e])
  const upper = crack(.33, .69, .11, [e, [3.62,2.16], [2.35,3.66], [.87,3.48], [.18,3.94], a])
  crack(.32,.57,.14,[e,[4.86,.47],[5.88,.98],[6.44,.82],[8.37,1.47]],true)
  crack(.36,.6,.11,[[-3.63,.62],[-4.85,.34],[-5.26,-.39],[-6.94,-.52],[-8.1,-1.38]],true)
  crack(.31,.61,.13,[[-2.3,-.28],[-2.6,-1.8],[-3.65,-2.58],[-3.87,-3.79],[-5.46,-5.04]],true)
  crack(.43,.62,.085,[[.76,-4.34],[2.45,-4.53],[3.17,-4.25],[5.35,-5.63]],true)
  crack(.45,.77,.10,[[3.12,-1.76],[4.46,-2.41],[5.25,-2.22],[6.68,-3.1]],true)
  crack(.49,.8,.085,[[2.35,3.66],[2.83,4.52],[2.73,5.77],[3.39,6.34]],true)
  crack(.46,.72,.088,[[-3.25,2.24],[-4.68,3],[-4.79,4.27],[-6.17,4.99]],true)
  crack(.55,.84,.079,[[-3.87,-3.79],[-3.32,-4.82],[-3.84,-6.56]],true)
  crack(.59,.86,.064,[[4.86,.47],[5.05,-.26],[4.46,-2.41]])
  crack(.55,.78,.074,[[-3.63,.62],[-4.26,-1.41],[-3.65,-2.58]])
  crack(.59,.85,.08,[[.31,-1.95],[.9,-.58],[1.76,.98]])
  crack(.63,.83,.066,[[-1.02,4.5],[.18,3.94]])
  crack(.64,.86,.063,[[.3,-3.65],[-1.48,-3.58],[-2.6,-1.8]])
  crack(.66,.88,.05,[[3.62,2.16],[5.41,2.86],[6.8,4.66]],true)

  // Alpha encodes the lift of each attached scale, varying from hinge to lip.
  function flake(line: Point[], lift: (x: number, y: number) => number) {
    for (let row = 0; row < size; row++) {
      const y = (row+.5)/pixels - extent*.5, intersections: number[] = []
      for (let i = 1; i < line.length; i++) {
        const p = line[i-1]!, q = line[i]!
        if ((p[1] > y) === (q[1] > y)) continue
        intersections.push(toPixel(p[0] + (q[0]-p[0]) * (y-p[1]) / (q[1]-p[1])))
      }
      intersections.sort((u,v) => u-v)
      for (let j = 0; j+1 < intersections.length; j+=2) {
        for (let col = Math.round(intersections[j]!); col < Math.round(intersections[j+1]!); col++) {
          data[(row*size+col)*4+3] = Math.round(255 * THREE.MathUtils.clamp(lift((col+.5)/pixels-extent*.5,y),0,1))
        }
      }
    }
  }
  flake([...ab,...bc,...left], x => .22*(x+3.65))
  flake([...bc,...cd,...lower,...be.slice().reverse()], (x,y) => .86-.16*x+.06*y)
  flake([...ab,...be,...upper], (_,y) => .14*(4.05-y))
  const field = new THREE.DataTexture(data,size,size,THREE.RGBAFormat)
  field.minFilter = field.magFilter = THREE.LinearFilter
  field.needsUpdate = true
  return field
}
