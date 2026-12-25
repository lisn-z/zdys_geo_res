import type { Conditions } from './model'
import type { BayTerrain } from './terrain'

interface Point {
  x: number
  y: number
}
interface ArrowColor {
  rgb: string
  light: string
  edge: string
}
interface OverlayOptions {
  arrows: boolean
  reducedMotion: boolean
}
type Path = ReturnType<typeof measure>

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const offset = (p: Point, x: number, y: number) => ({ x: p.x + x, y: p.y + y })
const mix = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const WARM = { rgb: '255,164,91', light: '255,225,176', edge: '155,76,34' }
const COLD = { rgb: '71,164,255', light: '219,244,255', edge: '25,83,147' }
const COOL = { rgb: '53,225,224', light: '211,255,251', edge: '8,115,137' }

// Interpolate through the projected anchors, so a river arrow follows the
// actual upstream, mouth and seaward points while the camera moves.
function curve(anchors: Point[]) {
  const result: Point[] = []
  for (let segment = 0; segment < anchors.length - 1; segment++) {
    const a = anchors[Math.max(0, segment - 1)]!
    const b = anchors[segment]!
    const c = anchors[segment + 1]!
    const d = anchors[Math.min(anchors.length - 1, segment + 2)]!
    for (let step = 0; step < 24; step++) {
      const t = step / 24,
        t2 = t * t,
        t3 = t2 * t
      result.push({
        x:
          0.5 *
          (2 * b.x +
            (c.x - a.x) * t +
            (2 * a.x - 5 * b.x + 4 * c.x - d.x) * t2 +
            (-a.x + 3 * b.x - 3 * c.x + d.x) * t3),
        y:
          0.5 *
          (2 * b.y +
            (c.y - a.y) * t +
            (2 * a.y - 5 * b.y + 4 * c.y - d.y) * t2 +
            (-a.y + 3 * b.y - 3 * c.y + d.y) * t3),
      })
    }
  }
  result.push(anchors[anchors.length - 1]!)
  return result
}

function measure(points: Point[]) {
  const lengths = [0]
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1]! + distance(points[i - 1]!, points[i]!))
  return { points, lengths, total: lengths[lengths.length - 1]! }
}

function pointAt(path: Path, length: number) {
  length = clamp(length, 0, path.total)
  let index = 1
  while (index < path.lengths.length - 1 && path.lengths[index]! < length) index++
  const span = path.lengths[index]! - path.lengths[index - 1]!
  return mix(
    path.points[index - 1]!,
    path.points[index]!,
    span > 0.001 ? (length - path.lengths[index - 1]!) / span : 0,
  )
}

function ribbonPath(
  ctx: CanvasRenderingContext2D,
  body: Point[],
  tip: Point,
  halfWidth: number,
  headWidth: number,
) {
  const sides: [Point[], Point[]] = [[], []]
  for (let i = 0; i < body.length; i++) {
    const p = body[i]!,
      before = body[Math.max(0, i - 1)]!,
      after = i === body.length - 1 ? tip : body[i + 1]!
    const length = Math.max(0.01, distance(before, after))
    const nx = -(after.y - before.y) / length,
      ny = (after.x - before.x) / length
    const width = halfWidth * (0.45 + 0.55 * Math.min(1, i / 6))
    sides[0].push(offset(p, nx * width, ny * width))
    sides[1].push(offset(p, -nx * width, -ny * width))
  }
  const end = body[body.length - 1]!,
    length = Math.max(0.01, distance(end, tip))
  const nx = -(tip.y - end.y) / length,
    ny = (tip.x - end.x) / length
  ctx.beginPath()
  ctx.moveTo(sides[0][0]!.x, sides[0][0]!.y)
  for (let i = 1; i < sides[0].length; i++) ctx.lineTo(sides[0][i]!.x, sides[0][i]!.y)
  ctx.lineTo(end.x + nx * headWidth, end.y + ny * headWidth)
  ctx.lineTo(tip.x, tip.y)
  ctx.lineTo(end.x - nx * headWidth, end.y - ny * headWidth)
  for (let i = sides[1].length - 1; i >= 0; i--) ctx.lineTo(sides[1][i]!.x, sides[1][i]!.y)
  ctx.closePath()
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  anchors: Point[],
  width: number,
  color: ArrowColor,
  phase: number,
  strength: number,
  highlights = true,
) {
  if (anchors.length < 2) return
  const path = measure(curve(anchors))
  // At a grazing camera angle, collapsed arrows are less legible than none.
  if (
    path.total < (highlights ? 33 : 18) ||
    distance(anchors[0]!, anchors[anchors.length - 1]!) < (highlights ? 23 : 14)
  )
    return
  const headLength = Math.min(path.total * 0.27, width * 2.7 + 3)
  const bodyLength = path.total - headLength
  const count = Math.max(12, Math.ceil(bodyLength / 5))
  const body = Array.from({ length: count + 1 }, (_, i) => pointAt(path, (bodyLength * i) / count))
  const tip = path.points[path.points.length - 1]!
  const headWidth = Math.min(width * 1.6, path.total * 0.14)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.globalAlpha = strength
  const fill = ctx.createLinearGradient(body[0]!.x, body[0]!.y, tip.x, tip.y)
  fill.addColorStop(0, 'rgba(' + color.rgb + ',.42)')
  fill.addColorStop(0.32, 'rgba(' + color.rgb + ',.82)')
  fill.addColorStop(1, 'rgba(' + color.rgb + ',.98)')
  ribbonPath(ctx, body, tip, width * 0.5, headWidth)
  ctx.shadowColor = 'rgba(' + color.rgb + ',.32)'
  ctx.shadowBlur = 7
  ctx.fillStyle = fill
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.strokeStyle = 'rgba(' + color.edge + ',.38)'
  ctx.lineWidth = 0.7
  ctx.stroke()

  // Short highlights move along a continuous flat ribbon. The large solid
  // triangle remains visible at every phase, including reduced-motion mode.
  ctx.clip()
  if (!highlights) {
    ctx.restore()
    return
  }
  ctx.beginPath()
  body.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgba(' + color.light + ',.75)'
  ctx.lineWidth = Math.max(1.1, width * 0.27)
  ctx.setLineDash([Math.max(9, width * 2.1), Math.max(23, width * 4.4)])
  ctx.lineDashOffset = -phase
  ctx.stroke()
  ctx.restore()
}

export function createProcessOverlay(canvas: HTMLCanvasElement, terrain: BayTerrain) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D is unavailable.')
  const ctx = context
  let width = 0,
    height = 0,
    pixelRatio = 0

  function project(name: string) {
    const p = terrain.project(name)
    return p.visible ? p : null
  }

  let lastTime = 0, vaporTravel = 0, riverTravel = 0, exchangeTravel = 0
  function update(timeSec: number, params: Conditions, opts: OverlayOptions) {
    const t = Number.isFinite(timeSec) ? timeSec : lastTime
    const dt = opts.reducedMotion ? 0 : Math.max(0, t - lastTime)
    lastTime = t
    const evaporation = Math.max(0, Number(params.evap) || 0)
    const river = Math.max(0, Number(params.river) || 0)
    const opening = clamp(Number(params.opening) || 0, 0, 100)
    if (evaporation > 0) vaporTravel += dt * (0.23 + evaporation * 0.019)
    if (river > 0) riverTravel += dt * (30 + river * 1.2)
    if (opening > 0) exchangeTravel += dt * (24 + opening * 0.18)
    width = canvas.clientWidth
    height = canvas.clientHeight
    pixelRatio = clamp(window.devicePixelRatio || 1, 1, 2)
    const physicalWidth = Math.round(width * pixelRatio),
      physicalHeight = Math.round(height * pixelRatio)
    if (canvas.width !== physicalWidth) canvas.width = physicalWidth
    if (canvas.height !== physicalHeight) canvas.height = physicalHeight
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    if (opts.arrows === false || width < 2 || height < 2) return

    const scale = clamp(Math.min(width / 1400, height / 850), 0.7, 1.25)
    if (evaporation > 0) {
      const base = project('evapBase'),
        top = project('evapTop')
      if (base && top && distance(base, top) > 28 * scale) {
        const span = distance(base, top),
          spread = Math.min(27 * scale, span * 0.27)
        const intensity = clamp(evaporation / 20, 0, 1),
          columns = Math.max(1, Math.ceil(evaporation / 4))
        const pulses = evaporation >= 14 ? 3 : 2
        for (let i = 0; i < columns; i++) {
          const dx = (i - (columns - 1) / 2) * spread
          const a = offset(base, dx, (i === 1 ? 8 : 0) * scale)
          const b = offset(top, dx + 5 * scale, (i === 0 ? 8 : i === 2 ? 15 : 0) * scale)
          const bend1 = offset(mix(a, b, 0.32), -7 * scale, 0)
          const bend2 = offset(mix(a, b, 0.68), 5 * scale, 0)
          if (opts.reducedMotion) {
            drawArrow(ctx, [a, bend1, bend2, b], (4 + 4 * intensity) * scale, WARM, 0, 0.9, false)
            continue
          }
          const full = measure(curve([a, bend1, bend2, b]))
          for (let pulse = 0; pulse < pulses; pulse++) {
            const phase = (vaporTravel + i * 0.19 + pulse / pulses) % 1
            const tail = Math.max(0, phase * 1.45 - (0.56 + 0.12 * intensity)),
              head = Math.min(1, phase * 1.45)
            const segment = Array.from({ length: 12 }, (_, j) =>
              pointAt(full, (tail + ((head - tail) * j) / 11) * full.total),
            )
            const opacity = Math.min(1, phase / 0.15) * Math.min(1, (1 - phase) / 0.16)
            drawArrow(
              ctx,
              segment,
              (5 + 4 * intensity) * scale,
              WARM,
              0,
              (0.88 + 0.12 * intensity) * opacity,
              false,
            )
          }
        }
      }
    }

    if (river > 0) {
      const mouth = project('river0'),
        up = project('riverUp0'),
        out = project('riverOut0')
      if (mouth && up && out && distance(up, out) >= 24 * scale)
        drawArrow(
          ctx,
          [up, mouth, out],
          (4.8 + Math.sqrt(Math.min(river, 20) / 20) * 3) * scale,
          COOL,
          riverTravel,
          0.9,
        )
    }

    const currentColor = params.current === 'warm' ? WARM : params.current === 'cold' ? COLD : COOL
    if (params.current === 'warm' || params.current === 'cold') {
      const a = project('offshoreIn'),
        m = project('offshoreMid'),
        b = project('offshoreOut')
      if (a && m && b) drawArrow(ctx, [a, m, b], 6.2 * scale, currentColor, t * 40, 0.85)
    }
    if (opening > 0) {
      const inside = project('exchangeIn'),
        outside = project('exchangeOut')
      if (inside && outside) {
        const length = distance(inside, outside)
        if (length > 36 * scale) {
          const nx = -(outside.y - inside.y) / length,
            ny = (outside.x - inside.x) / length
          const separation = Math.min(9 * scale, length * 0.1)
          for (let i = 0; i < 2; i++) {
            const sign = i === 0 ? -1 : 1
            const a = offset(i === 0 ? outside : inside, nx * separation * sign, ny * separation * sign)
            const b = offset(i === 0 ? inside : outside, nx * separation * sign, ny * separation * sign)
            const mid = offset(mix(a, b, 0.5), nx * 3 * scale * sign, ny * 3 * scale * sign)
            drawArrow(
              ctx,
              [a, mid, b],
              (5 + opening * 0.023) * scale,
              currentColor,
              exchangeTravel + i * 23,
              0.55 + opening * 0.004,
            )
          }
        }
      }
    }
  }

  return { update }
}
