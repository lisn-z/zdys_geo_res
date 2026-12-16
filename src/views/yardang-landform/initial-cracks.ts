// A small inherited joint exposure, not a repeating grid or a surface decal.
// Geometry and the rock shader use the same finite, branching distance field.
type Point = [number, number]
const paths: { points: Point[]; width: number }[] = [
  { points: [[-77,-126],[-72,-118],[-73,-109],[-66,-105],[-67,-97],[-58,-93],[-56,-85],[-48,-80],[-50,-71],[-42,-64],[-43,-56]], width: .27 },
  { points: [[-66,-105],[-78,-103],[-86,-97],[-98,-92]], width: .17 },
  { points: [[-56,-85],[-45,-89],[-36,-91],[-29,-88],[-21,-82]], width: .19 },
  { points: [[-50,-71],[-61,-69],[-65,-64],[-72,-57]], width: .15 },
]
export const CRACK_PATCH = { minX: -108, minZ: -138, width: 98, depth: 96 }
export const CRACK_ANCHOR = { x: -56, z: -85 }
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const segments = paths.flatMap((path, branch) => {
  const points: Point[] = []
  for (let i = 0; i < path.points.length - 1; i++) {
    const a = path.points[i]!, b = path.points[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz), steps = Math.ceil(length / 3)
    for (let j = 0; j < steps; j++) {
      const t = j / steps, rough = Math.sin(Math.PI * t) * (Math.sin(i * 8.13 + j * 2.77 + branch * 4.2) * .36 + Math.cos(j * 5.31 + i) * .13)
      points.push([a[0] + dx * t - dz / length * rough, a[1] + dz * t + dx / length * rough])
    }
  }
  points.push(path.points[path.points.length - 1]!)
  return points.slice(1).map((b, i) => {
    const a = points[i]!, t = (i + .5) / (points.length - 1), endTaper = branch === 0 ? smooth(0,.12,t) : 1
    return { a, b, width: path.width * (.72 + .28 * Math.sin(i * 2.13 + branch) ** 2) * (.12 + .88 * endTaper * (1 - smooth(.76,1,t))) }
  })
})
export function inCrackPatch(x: number, z: number) {
  return x >= CRACK_PATCH.minX && x <= CRACK_PATCH.minX + CRACK_PATCH.width && z >= CRACK_PATCH.minZ && z <= CRACK_PATCH.minZ + CRACK_PATCH.depth
}
export function initialCrackSample(x: number, z: number) {
  let distance = 4, width = 0
  if (!inCrackPatch(x,z)) return { distance, width }
  for (const segment of segments) {
    const dx = segment.b[0] - segment.a[0], dz = segment.b[1] - segment.a[1], t = clamp(((x-segment.a[0])*dx + (z-segment.a[1])*dz) / (dx*dx+dz*dz))
    const d = Math.hypot(x-segment.a[0]-t*dx,z-segment.a[1]-t*dz)
    if (d < distance) { distance = d; width = segment.width }
  }
  return { distance, width }
}
export function initialCrackDepth(x: number, z: number) {
  const sample = initialCrackSample(x,z)
  // Mesh spacing is 2.4; the shallow depression supports a much finer dark
  // seam in the material without cutting a deep, metre-wide artificial slot.
  return .18 * (1-smooth(.18,1.65,sample.distance)) * Math.min(1,sample.width/.16)
}
export const initialCrackVisibility = (removed: number) => 1-smooth(.8,4.5,removed)
export function initialCrackTextureData(size = 512) {
  const data = new Uint8Array(size*size*4)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++) {
    const sample=initialCrackSample(CRACK_PATCH.minX+(i+.5)/size*CRACK_PATCH.width,CRACK_PATCH.minZ+(j+.5)/size*CRACK_PATCH.depth),k=(j*size+i)*4
    data[k]=Math.round(sample.distance/4*255);data[k+1]=Math.round(sample.width*255);data[k+2]=0;data[k+3]=255
  }
  return data
}
