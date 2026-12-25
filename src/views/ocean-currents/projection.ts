import * as THREE from 'three'
import type { Current, Season } from './currents'
import { available } from './lesson'
import { branches } from './branches'
import { indianBranches } from './branches-indian'

const rad = Math.PI / 180
export const wrap = (deg: number) => deg - Math.floor((deg + 180) / 360) * 360
export const clamp = THREE.MathUtils.clamp
export type Geo = { lon: number; lat: number }
export type Point = { x: number; y: number; visible: boolean; angle: number }
export type Project = (lon: number, lat: number) => Point

// 流向按教材的点序。先连续化经度，避免跨过 180° 时向相反方向绕地球一周。
export function sample(current: Pick<Current, 'path'>) {
  let last = current.path[0]![0]
  const points = current.path.map(([lon, lat]) => {
    last += wrap(lon - last)
    return new THREE.Vector3(last, lat, 0)
  })
  const curve = new THREE.CatmullRomCurve3(points)
  const geo = curve.getSpacedPoints(Math.max(60, Math.ceil(curve.getLength() * 1.6)))
  return geo.map(p => ({ lon: p.x, lat: p.y }))
}
function paths(s: Season) {
  return available(s).map(current => ({ current, points: sample(current) }))
}
export const routes = { winter: paths('winter'), summer: paths('summer') }
const arms = [...branches, ...indianBranches].map(current => ({ current, points: sample(current) }))
function seasonalArms(season: Season) {
  return arms.filter(({ current }) => !current.season || current.season === season)
}
export const branchRoutes = { winter: seasonalArms('winter'), summer: seasonalArms('summer') }

export function at(points: Geo[], t: number) {
  const end = points.length - 1, f = t * end, i = Math.min(end - 1, Math.floor(f))
  const p = points[i]!, q = points[i + 1]!
  return { lon: p.lon + (f-i) * (q.lon-p.lon), lat: p.lat + (f-i) * (q.lat-p.lat) }
}

// 展开为等经纬图。网格与流线共用逐渐变大的球半径 1/k 和逐渐缩小的经纬角。
// 保留原先弧长，极限 k=0 为平面。经线切口两侧分别绘制。
export function projection(mesh: THREE.Mesh<THREE.SphereGeometry>, camera: THREE.PerspectiveCamera) {
  const geometry = mesh.geometry
  const pos = geometry.getAttribute('position'), normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  const w = geometry.parameters.widthSegments, h = geometry.parameters.heightSegments
  let pivot = 0, lastK = -1
  function roll(center: number, tilt: number, flat: number) {
    const k = 1 - flat
    if (lastK !== k || (flat > 0 && pivot !== center)) {
      pivot = center
      lastK = k
      const sines = [], cosines = []
      for (let i = 0; i <= w; i++) {
        const l = 2 * Math.PI * (i/w - .5) * k
        sines.push(Math.sin(l))
        cosines.push(Math.cos(l))
      }
      for (let j = 0; j <= h; j++) {
        const phi = Math.PI * (.5 - j/h), r = Math.cos(k * phi), y = Math.sin(k * phi)
        for (let i = 0; i <= w; i++) {
          const v = j * (w + 1) + i, x = r * sines[i]!, z = r * cosines[i]!
          pos.setXYZ(v, k ? x/k : 2*Math.PI*(i/w-.5), k ? y/k : phi, k ? (z-1)/k+k : 0)
          normal.setXYZ(v,x,y,z)
        }
      }
      pos.needsUpdate = normal.needsUpdate = true
    }
    // 改变中央经线时移动纹理的经度原点；球面旋转不必改动顶点。
    const offset = wrap(pivot)/360
    if (Math.abs(uv.getX(0)-offset) > 1e-7) {
      for (let v=0; v<uv.count; v++) uv.setX(v, v%(w+1)/w + offset)
      uv.needsUpdate = true
    }
    mesh.rotation.set(tilt * rad, wrap(pivot-center) * rad, 0, 'XYZ')
  }
  function screen(center: number, tilt: number, flat: number, cx: number, cy: number, height: number): Project {
    const k = 1-flat, ct = Math.cos(tilt*rad), st = Math.sin(tilt*rad)
    const d = camera.position.z, f = height * camera.zoom / (2*Math.tan(camera.fov*rad/2))
    return (lon, lat) => {
      const angle = wrap(lon-center), l = angle*rad, p = lat*rad
      const r = Math.cos(p*k), nx = Math.sin(l*k)*r, ny = Math.sin(p*k), nz = Math.cos(l*k)*r
      const x = k ? nx/k : l, y = k ? ny/k : p, z = k ? (nz-1)/k+k : 0
      const depth = d-(z*ct+y*st), ratio = f/depth
      const visible = depth>0 && d*(nz*ct+ny*st) > nx*x+ny*y+nz*z
      return { x: cx+x*ratio, y: cy-(y*ct-z*st)*ratio, visible, angle }
    }
  }
  return { roll, screen }
}