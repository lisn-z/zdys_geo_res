import type { Point, Project } from './projection'

const tropic = 23 + 26 / 60
const polar = 90 - tropic
type Occupied = (x: number, y: number, w: number, h: number, compact: boolean) => boolean

// 在视点或布局改变时重建。洋流动画只需描边，不再逐帧投影经纬网。
export function createGraticule(
  project: Project, width: number, height: number, occupied: Occupied = () => false,
): (ctx: CanvasRenderingContext2D) => void {
  const grid = new Path2D(), equator = new Path2D(), tropics = new Path2D()
  const small = width < 720 || height <= 540
  const top = height <= 540 ? 70 : width <= 800 ? 132 : 100
  const bottom = width <= 800 && height > 540 ? height - 12 : height - 94
  const w = small ? 48 : 56, h = small ? 16 : 18
  const labels: { x: number; y: number; text: string }[] = []

  function trace(path: Path2D, steps: number, sample: (i: number) => Point, points?: Point[]) {
    let penDown = false
    for (let i = 0; i <= steps; i++) {
      const p = sample(i)
      if (!p.visible) { penDown = false; continue }
      if (penDown) path.lineTo(p.x, p.y)
      else path.moveTo(p.x, p.y)
      penDown = true
      if (points && p.x > w/2 + 10 && p.x < width - w/2 - 10) points.push(p)
    }
  }

  // 从当前地图切口的一侧采到另一侧，展开时不会跨整张地图连线。
  const center = -project(0, 0).angle
  function parallel(path: Path2D, lat: number, points?: Point[]) {
    trace(path, 360, i => project(center + (i - 180) * (1 - 1e-8), lat), points)
  }
  for (let lon = -180; lon < 180; lon += 30) trace(grid, 180, i => project(lon, i - 90))
  for (const lat of [-polar, -60, -30, 30, 60, polar]) parallel(grid, lat)
  parallel(equator, 0)

  for (const sign of [1, -1]) {
    const points: Point[] = []
    parallel(tropics, sign * tropic, points)
    if (!points.length) continue
    const left = points[0]!.x, right = points[points.length - 1]!.x
    const inset = (right - left) * .15
    const cost = (p: Point) => Math.min(Math.abs(p.x - left - inset), Math.abs(right - inset - p.x) + w/2)
    points.sort((a, b) => cost(a) - cost(b))
    // 小屏先避让整条风路，排不下时只避开风箭端点。始终避开洋流箭头和名称。
    search: for (const compact of small ? [false, true] : [false]) for (const p of points) {
      for (const offset of [-sign, sign]) {
        const x = p.x, y = p.y + offset * (h/2 + 3)
        if (y < top + h/2 || y > bottom - h/2 || occupied(x, y, w, h, compact)) continue
        if (labels.some(l => Math.abs(l.x-x) < w && Math.abs(l.y-y) < h)) continue
        labels.push({ x, y, text: sign > 0 ? '23°26′N' : '23°26′S' })
        break search
      }
    }
  }

  return ctx => {
    ctx.save()
    ctx.setLineDash([])
    ctx.lineCap = 'butt'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(203,225,236,.32)'
    ctx.lineWidth = small ? .75 : .85
    ctx.stroke(grid)
    ctx.strokeStyle = 'rgba(255,65,68,.92)'
    ctx.lineWidth = small ? 1.35 : 1.6
    ctx.stroke(equator)
    ctx.setLineDash(small ? [5, 4] : [7, 5])
    ctx.strokeStyle = 'rgba(255,222,67,.94)'
    ctx.lineWidth = small ? 1.15 : 1.35
    ctx.stroke(tropics)
    ctx.setLineDash([])
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `600 ${small ? 10 : 12}px "Microsoft YaHei", sans-serif`
    ctx.strokeStyle = 'rgba(7,29,50,.9)'
    ctx.lineWidth = 3
    ctx.fillStyle = '#ffeb87'
    for (const { x, y, text } of labels) {
      ctx.strokeText(text, x, y)
      ctx.fillText(text, x, y)
    }
    ctx.restore()
  }
}
