import { captureProgress, type Channel, type Point, type ProcessId, type Scenario } from './contract'
import { clamp, fade, mix } from './basin-relief'

// The channel centre has a prescribed hydraulic gradient. Smooth only the
// plan-view line to keep each reach downhill, even at the lip of the falls.
type Node = [x: number, z: number, stage: number, radius: number]

function line(nodes: Node[]) {
  const points: Node[] = []
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1]!
    const b = nodes[i]!
    const p = nodes[i - 2] ?? a
    const q = nodes[i + 1] ?? b
    const d = Math.hypot(b[0] - a[0], b[1] - a[1])
    const ka = d / (d + Math.hypot(a[0] - p[0], a[1] - p[1]))
    const kb = d / (d + Math.hypot(q[0] - b[0], q[1] - b[1]))
    const count = Math.ceil(d / .68)
    for (let j = 0; j < count; j++) {
      const t = j / count
      const u = t * t * (3 - 2 * t)
      const left = t * (1 - t) ** 2 * ka
      const right = -t * t * (1 - t) * kb
      points.push([
        mix(a[0], b[0], u) + (b[0] - p[0]) * left + (q[0] - a[0]) * right,
        mix(a[1], b[1], u) + (b[1] - p[1]) * left + (q[1] - a[1]) * right,
        mix(a[2], b[2], t), mix(a[3], b[3], t),
      ])
    }
  }
  points.push(nodes[nodes.length - 1]!)
  return points
}

export function conditions(s: Scenario) {
  const p = clamp(s.p)
  const factor = s.level === 0 ? .58 : s.level === 2 ? 1.2 : 1
  const progress = (id: ProcessId) => s.id === id ? factor * p : 1
  const terrace = s.id === 'terrace' ? p : 1
  const incision = s.id === 'terrace' ? [1, 1.6, 1.8][s.level] ?? 1.6 : 1.6
  const valley = s.id === 'valley' ? p * (s.level === 0 ? .55 : factor) : 1
  const fall = s.id === 'falls' ? p * ([2.5, 4, 5.6][s.level] ?? 4) : 4
  const flood = s.id === 'flood' ? Math.sin(Math.PI * p) ** 2 * ([.17, .42, .68][s.level] ?? .42) : 0
  const plain = clamp(progress('plain'))
  const overbank = fade(.048, .151, plain) * fade(.246, .151, plain)
    + fade(.381, .475, plain) * fade(.594, .475, plain)
    + .76 * fade(.669, .765, plain) * fade(.874, .765, plain)
  return {
    valley, lip: -23.65 - fall, fan: progress('fan'), bend: progress('bend'), plain, overbank,
    delta: progress('delta'), capture: s.id === 'capture' ? captureProgress(s) : 1,
    valleySlope: s.id === 'capture' ? [.57, 1, 1.16][s.slope ?? 1] ?? 1 : 1,
    braid: progress('braid'), flood,
    silt: s.id === 'flood' ? fade(.51, .98, p) * (s.level === 0 ? .09 : factor) : 0,
    highCut: .5 * incision * fade(0, .42, terrace),
    lowCut: .5 * incision * fade(.56, 1, terrace),
  }
}

export type Conditions = ReturnType<typeof conditions>

/** Six headcut failures. q is the effective process time after the selected
 * erosion rate has been applied. The pulses also drive the falling debris. */
export function captureBeat(q: number) {
  const elapsed = 6 * clamp((q - .05) / .6)
  const index = Math.min(5, Math.floor(elapsed))
  const phase = elapsed - index
  const scour = fade(0, .26, phase) * fade(.65, .32, phase)
  const collapse = fade(.36, .58, phase) * fade(.85, .58, phase)
  const retreat = fade(.46, .67, phase) * fade(1, .76, phase)
  const advance = (index + .11 * fade(.07, .5, phase) + .89 * fade(.48, 1, phase)) / 6
  return { index, phase, scour, collapse, retreat, advance }
}

export function terraceWindow(z: number) {
  return fade(-13.8, -5, z) * fade(7.6, 2.1, z)
}

export function floodWindow(z: number) {
  return fade(-11.1, -6.1, z) * fade(7.6, 2, z)
}

export function grade(z: number) {
  return .96 - .054 * z + Math.max(0, -z - 5) * .17
}

// Anchor points derived from the same nodes as the stream and the terrain.
export function waterways(c: Conditions, anchors: Record<string, Point>) {
  const network: Channel[] = []
  const add = (id: string, path: Node[], speed: number) => {
    const points = line(path).map(([x, z, y, width]) => ({ x, z, y, width, flow: speed }))
    network.push({ id, points })
    return points
  }
  const mark = (id: string, node: Node) => {
    anchors[id] = [node[0], node[2], node[1]]
    return node
  }
  const v = 5 * (1 - c.valley)
  const f = c.lip
  const top: Node = [-2, f, 8.85 - (f + 27.65) * .11 + .25 * v, 1.25]
  const pool: Node = [-2, f + 1.75, 4.83 - (f + 27.65) * .085, 1.83]
  const upper: Node = [-4.9, -33, 9.7 + v * .8, 1.23]
  const lower: Node = [-4.8, -18.6, 4.05, 1.3]
  const terraceOffset = 1.6 - c.highCut - c.lowCut
  const plain = (x: number, z: number, r: number): Node => [
    x, z, Math.max(.644 + .012 * (7.8 - z), grade(z) + terraceOffset * terraceWindow(z)), r,
  ]
  const fan: Node = [-4, -14, 3.06 + .34 * c.fan, 1.4]
  const bendStart: Node = [1.1, 7.8, .644, 1.74]
  const bendEnd: Node = [.5, 16.8, .513, 1.82]
  const main = add('main', [
    [-8, -59, 16.95 + v * .42, .9], mark('source', [-8.6, -54, 15.7 + v * .6, 1.04]),
    [-5, -49.6, 14.5 + v * .76, 1.18], [-5.4, -46, 13.16 + v * .92, 1.06],
    [-1.1, -42, 11.78 + v, 1.12], mark('valley', [-.85, -39.8, 11.24 + v, 1.06]),
    [-3.25, -37.4, 10.74 + v * .97, 1.21], [-5.3, -35.4, 10.2 + v * .9, 1.18], upper,
    [-2.3, -31.25, 9.33 + v * .53, 1.28], [-2, f - .95, top[2] + .15, 1.25],
    mark('falls', top), [-2, f + 1.08, pool[2] + .09, 1.17], mark('pool', pool),
    [-2.6, f + 2.98, pool[2] - .11, 1.51], lower, [-5.05, -16.1, 3.77, 1.3],
    mark('fanHead', fan), [-4.48, -11.8, 2.77 + .1 * c.fan + terraceOffset * .2, 1.12],
    plain(-4.32, -9, 1.04), plain(-3.2, -6.1, 1.25), plain(-2.9, -3.8, 1.55),
    plain(-3, 0, 1.53), plain(-3.08, 2, 1.62), plain(-2.5, 4.6, 1.69),
    [-1.5, 6.32, .69 + terraceOffset * terraceWindow(6.32), 1.71], bendStart,
  ], 1)
  for (const pt of main) {
    pt.flow = .94 + .45 * fade(-12, -26, pt.z) + .61 * fade(2, 0, Math.abs(pt.z - f - .52))
  }
  braidedReach(c.braid, lower, mark, add)
  add('west', [
    [-54, -6, 8.15, .49], [-47.3, -3.45, 7.04, .65], [-42.1, -.16, 5.77, .72],
    [-36, -1.23, 4.43, .84], [-32, -.28, 3.77, .73], [-28.1, 3.83, 2.78, .85],
    [-23.6, 5.43, 2.29, .89], [-19.15, 4.91, 1.95, .76], [-15.46, 7.12, 1.4, .92],
    [-12.74, 6.83, 1.12, .83], [-9.65, 7.42, .95 + terraceOffset * .02, .88],
    [-5.25, 6.66, .78 + terraceOffset * .091, .93], [-1.5, 6.32, .69 + terraceOffset * terraceWindow(6.32), .96],
  ], 1.04)
  piracy(c.capture, c.valleySlope, upper, lower, mark, add)
  alluvialFan(c, fan, mark, add)
  meander(c.bend, bendStart, bendEnd, mark, add)
  estuary(c, bendEnd, mark, add)
  return network
}

type Mark = (id: string, node: Node) => Node
type Add = (id: string, path: Node[], speed: number) => Channel['points']

export function braidLevel(x: number) {
  return 7.62 + (x - 27) * .126
}

function braidedReach(p: number, lower: Node, mark: Mark, add: Add) {
  const growth = fade(.02, 1.03, p)
  const bank: Node[] = []
  const opposite: Node[] = []
  const node = (x: number, z: number, spread: number, half: number) => {
    const r = half - spread * .68 * growth
    bank.push([x, z + spread * growth, braidLevel(x), r])
    opposite.push([x, z - spread * growth, braidLevel(x), r * .92])
  }
  node(35.1, -25.6, 0, 1.45)
  node(31.68, -24.61, 1.96, 2.19)
  node(29.41, -24.23, 1.87, 2.14)
  node(27.68, -24.31, .96, 1.73)
  node(25.68, -24.19, 1.97, 2.28)
  node(22.66, -23.67, 2.09, 2.35)
  node(20.42, -23.26, 1.32, 1.96)
  node(18.39, -22.43, 0, 1.35)
  add('east', [
    [52, -36, 14, .53], [44, -36.5, 12.1, .67], [39, -32.5, 11.3, .74],
    [37.5, -27.8, 9.1, .94], ...bank, [17, -21.8, 6.04, 1.12], [14.5, -17.45, 5.45, .98],
    [10.7, -16.8, 5.07, .89], [5.35, -19.32, 4.68, .98],
    [-.74, -19.82, 4.33, 1.04], mark('confluence', lower),
  ], 1.25)
  if (growth > .0001) {
    add('braid1', opposite, 1.04)
    add('braid2', [opposite[4]!, [24, -23.99, braidLevel(24), .61], bank[5]!], .96)
  }
  mark('braid', [27.68, -24.31, braidLevel(27.68), 0])
  mark('island', [31.16, -24.48, braidLevel(31.16), 0])
}

// Two adjacent valleys. The lower channel lengthens *upstream* until it
// breaches the divide. The former downstream reach keeps its local runoff.
function piracy(p: number, slope: number, upper: Node, lower: Node, mark: Mark, add: Add) {
  const transfer = fade(.62, .74, p)
  const abandoned = fade(.68, 1, p)
  const elbow = mark('elbow', [-31, -35, 16 - 2.05 * abandoned, .88])
  add('donor', [
    [-53, -48, 20.9, .55], [-47, -46.3, 19.67, .65], [-44.5, -42.17, 18.75, .76],
    [-41.48, -36.5, 17.92 - .61 * abandoned, .87], [-36.6, -34.2, 17.1 - 1.11 * abandoned, .89], elbow,
  ], 1.21)

  const remnant = mark('beheaded', [-22.9, -36.44, 14.48, .91 - transfer * .45])
  const old: Node[] = [
    remnant, [-18.6, -34.5, 14.14, .97 - transfer * .43],
    [-12.7, -34.9, mix(13.4, 14.14, clamp((upper[2] - 9.7) / 4)), 1 - transfer * .36],
    [-8.6, -33.43, mix(14.04, upper[2], .61), 1.04 - transfer * .34],
    [upper[0], upper[1], upper[2], 1.04 - transfer * .35],
  ]
  if (p < .74) {
    const k = fade(.62, .74, p)
    old.unshift([mix(-31, -23.06, k), -35 - k * 1.44, 16 - k * 1.52, .89 * (1 - k)])
  }
  add('old', old, 1.22 - transfer * .44)
  // Clip a single surveyed path at the moving head. Never refit the curve
  // downstream when the next stretch of channel is exposed.
  // Preserve the outlet, the original upper valley and the plan length.
  // Only the lower valley's fall changes. Taper the adjustment out as the
  // retreating head approaches the far side of the divide.
  const elevation = (y: number) => lower[2] + (y - lower[2]) * slope
  const shift = elevation(10.9) - 10.9
  const breadth = 1 + .25 * (1 - slope)
  const divide: Node = [-31.45, -30.65, 13.21 + .32 * shift, .57 + .51 * transfer]
  const approach: Node = [-29.8, -26.9, 11.93 + .62 * shift, .64 + .46 * transfer]
  const foot: Node = [-25, -21.6, elevation(10.9), .67 + .45 * transfer]
  const path = add('capture', [
    elbow, divide, approach, foot, [-22.81, -19.48, elevation(9.16), .71 + .43 * transfer],
    [-18.54, -18.96, elevation(7.84), .78 + .44 * transfer], [-14.13, -20.38, elevation(6.41), .89 + .33 * transfer],
    [-9, -20.17, elevation(5.03), .94 + .22 * transfer], [lower[0], lower[1], lower[2], 1.04 + .24 * transfer],
  ], (1.14 + .35 * transfer) * Math.sqrt(slope))
  for (const pt of path) pt.width *= mix(1, breadth, fade(-6, -13, pt.x))
  const beat = captureBeat(p)
  const footIndex = path.findIndex(pt => pt.z === foot[1])
  const span = (i: number) => Math.hypot(path[i + 1]!.x - path[i]!.x, path[i + 1]!.z - path[i]!.z)
  let length = 0
  for (let i = 0; i < footIndex; i++) length += span(i)
  let upstream = length * (1 - beat.advance)
  let i = 0
  while (i < footIndex && upstream >= span(i)) {
    upstream -= span(i)
    i++
  }
  const t = clamp(upstream / span(i))
  const a = path[i]!, b = path[i + 1]!
  const head = { ...a, x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), y: mix(a.y, b.y, t),
    width: (.51 + .5 * transfer + .057 * beat.scour) * breadth }
  const upstreamPoint = path[Math.max(0, i - 1)]!
  const downstreamPoint = path[i + 2]!
  const vx = mix(upstreamPoint.x - b.x, a.x - downstreamPoint.x, t)
  const vz = mix(upstreamPoint.z - b.z, a.z - downstreamPoint.z, t)
  const overhang = (1.27 + .12 * beat.scour) / Math.hypot(vx, vz)
  mark('capture', [head.x, head.z, head.y, head.width])
  mark('scarp', [head.x + vx * overhang, head.z + vz * overhang, 0, 0])
  const divideZ = Math.max(-33.91, Math.min(-29.58, head.z - 2.43))
  mark('divide', [mix(-31.25, -31.05, fade(-31.5, -34, divideZ)), divideZ, 0, 0])
  path.splice(0, i + (t > .985 ? 2 : 1), head)
  mark('gap', [-26.87, -35.73, 15.21 + .12 * abandoned, 0])
}

function alluvialFan(c: Conditions, start: Node, mark: Mark, add: Add) {
  const advance = c.fan
  const head = start[2]
  const raised = 1.6 - c.highCut - c.lowCut
  const end = 1.42 + .71 * raised
  const arm = (id: string, target: Node[], startAt: number, size: number) => {
    const growth = clamp((advance - startAt) / .47)
    if (growth <= .01) return
    const nodes: Node[] = [[start[0], start[1], head, .83]]
    for (let i = 0; i < target.length; i++) {
      const [x, z, depth, r] = target[i]!
      nodes.push([mix(start[0], x, growth), mix(start[1], z, growth),
        mix(head, end, depth * growth), r * Math.sqrt(growth) * size])
    }
    add(id, nodes, .81)
  }
  arm('fan1', [[-6.1, -11.98, .27, .71], [-9, -10.73, .53, .63], [-11.72, -8.64, .87, .58],
    [-13.58, -7.93, 1, .08]], .04, 1 - .25 * fade(.59, .93, advance))
  arm('fan2', [[-3.16, -11.4, .31, .74], [-.98, -9.76, .53, .68], [.51, -7.52, .79, .56],
    [2.9, -6.29, 1, .11]], .24, 1)
  arm('fan3', [[-5.1, -11.1, .36, .56], [-7.48, -9.21, .63, .56], [-8.66, -7.64, .8, .48],
    [-8.22, -5.1, 1, .06]], .51, 1)
  mark('fan', [-9.25, -9.5, 0, 0])
  mark('fanToe', [mix(-4, -9.35, clamp(advance * 1.2)), mix(-14, -5.57, clamp(advance * 1.2)), 0, 0])
}

function meander(p: number, start: Node, end: Node, mark: Mark, add: Add) {
  const grow = fade(0, .53, p)
  const bypass = fade(.54, .7, p)
  const close = fade(.7, .93, p)
  const x = mix(8, 18.5, grow)
  const outer = mark('bend', [x, 11.4, .58, 1.76 - close * .25])
  const opening = 1 - close
  const mean = .58
  const segment: Node[] = [
    [mix(4.6, 8.7, close), mix(7.72, 9.42, grow) - close * 1.45, mix(.63, mean, close), 1.61 - close * 1.34],
    [mix(5.64, 10, grow), mix(8.11, 6.74, grow), mix(.615, mean, close), 1.62 - close * .71],
    [mix(7.35, 14.6, grow), mix(9.5, 5.83, grow), mix(.6, mean, close), 1.58 - close * .26],
    [x - .54, mix(10.2, 7.45, grow), mix(.59, mean, close), 1.66 - close * .24],
    outer,
    [x - 1.24, mix(13.4, 16.89, grow), mix(.57, mean, close), 1.78 - close * .26],
    [mix(5.42, 12.16, grow), mix(15.11, 19.52, grow), mix(.554, mean, close), 1.81 - close * .43],
    [mix(4.16, 8.59, grow), mix(15.66, 16.62, grow), mix(.541, mean, close), 1.68 - close * .73],
    [mix(3.26, 7.67, close), mix(16, 14.05, grow) + close * 1.64, mix(.525, mean, close), 1.63 - close * 1.39],
  ]
  if (opening > .001) {
    segment.unshift([mix(segment[0]![0], start[0], opening), mix(segment[0]![1], start[1], opening),
      mix(mean, start[2], opening), start[3] * opening])
    segment.push([mix(segment[segment.length - 1]![0], end[0], opening),
      mix(segment[segment.length - 1]![1], end[1], opening), mix(mean, end[2], opening), end[3] * opening])
  }
  add('bend', segment, (.92 - .59 * bypass) * opening)
  if (bypass > .001) {
    add('cutoff', [start, [2.93, 10.4, .614, .15 + bypass * 1.63],
      [2.79, 13.7, .557, .15 + bypass * 1.61], end], 1.13)
  }
  mark('neck', [3.12, 11.73, .58, 0])
  mark('inner', [x - 2.16, 11.36, 0, 0])
  mark('outer', [x + 1.93, 11.68, 0, 0])
  mark('oxbow', outer)
}

function estuary(c: Conditions, start: Node, mark: Mark, add: Add) {
  const growth = Math.min(c.delta, 1.18)
  const mouth: Node = [-.8 + 3.32 * growth, 35.6 + 14 * growth, 0, 2.13]
  const fork = mark('delta', [-.8, 32.46, .08, 2.15])
  const toSea = (x: number, z: number, stage: number, r: number): Node => [
    mix(fork[0], x, growth), mix(fork[1], z, growth), stage, r,
  ]
  // Preserve each endpoint, including the outlet from the upstream bend.
  // Over successive floods the active channel sweeps east and back west.
  const east = fade(.12, .43, c.plain), west = fade(.59, .835, c.plain)
  const aggradation = -.16 * (1 - c.plain) + .14 * c.overbank
  const move = (initial: number, middle: number, modern: Node, influence: number): Node => {
    if (c.plain === 1) return modern
    const [x, z, level, r] = modern
    const offset = mix(mix(initial, middle, east), x, west)
    return [offset, z, level + influence * aggradation,
      r + influence * (1.77 * c.overbank - .34 * (1 - c.plain))]
  }
  add('lower', [
    start, move(-6.33, .96, [-3, 18.35, .46, 1.94], .54),
    mark('plainRiver', move(-10.8, 2.42, [-4.4, 21.52, .414, 1.96], 1)),
    move(-9.28, 1.46, [-2.49, 23.77, .357, 2.02], .9),
    move(-4.64, .15, [2.72, 25.72, .276, 2.05], .72),
    move(-2.24, .91, [3.41, 28.53, .19, 2.12], .42),
    move(-.91, -.33, [.14, 30.98, .12, 2.09], .09),
    fork, toSea(-1.54, 36.65, .044, 1.57), toSea(1.46, 41.06, .013, 1.52),
    toSea(.79, 45.76, 0, 1.61), mark('mouth', mouth),
  ], .82)
  const arm = (id: string, path: Node[], t: number) => {
    const strength = fade(t, t + .32, growth)
    if (strength <= .01) return
    add(id, path.map(([x, z, y, r]) => toSea(x, z, y, r * strength)), .71)
  }
  arm('delta1', [[-.8, 32.46, .08, 1.38], [-5, 35.54, .05, 1.06],
    [-7.72, 39.71, .02, .99], [-12.4, 41.55, 0, 1.03], [-16.9, 45, 0, 1.25]], .04)
  arm('delta2', [[-.8, 32.46, .08, 1.42], [4.84, 35.07, .047, 1.24],
    [8.19, 38.91, .02, 1.03], [13.69, 41.22, 0, 1.21], [17.74, 44.34, 0, 1.29]], .13)
  arm('delta3', [[-1.54, 36.65, .044, 1.21], [-3.42, 40.04, .03, .92],
    [-3.96, 44.51, 0, .81], [-7.58, 48.92, 0, .91]], .35)
  arm('delta4', [[8.19, 38.91, .02, 1.13], [8.26, 42.94, 0, .84],
    [10.34, 46.89, 0, 1.02]], .53)
  mark('bar', [mix(-.8, 4.8, growth), 34.9 + 6.85 * growth, 0, 0])
}
