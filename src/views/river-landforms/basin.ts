import { EXTENT, movingHead, type Basin, type Channel, type Point, type ProcessId, type Scenario } from './contract'
import { braidLevel, captureBeat, conditions, floodWindow, grade, terraceWindow, waterways, type Conditions } from './basin-channels'
import { clamp, fade, mix, noise, relief } from './basin-relief'
import { impound } from './basin-reservoir'

export { captureBeat }

const { left, right, back, front } = EXTENT

// Include the full lateral erosion radius and the flow-time tail of a reach.
// Jumping between processes always restores the complete mature landscape.
const changedRows: Partial<Record<ProcessId, [number, number]>> = {
  valley: [-58, 16], falls: [-42, 16], capture: [-58, -9], braid: [-44, -7],
  fan: [-25, 16], terrace: [-25, 16], bend: [-4, 30], flood: [-14, 10], delta: [22, 56],
  plain: [8, 56],
}

/** The wet mesh, the forest, the cross section and the terrain all sample
 * this one triangulation, including the shallow bars and the plunge pool. */
export function createBasin(nx = 350, nz = 400): Basin {
  const stride = nx + 1
  const n = stride * (nz + 1)
  const dx = (right - left) / nx
  const dz = (front - back) / nz
  const field = () => new Float32Array(n)
  const heights = field(), shore = field(), sand = field()
  const gridLevel = field(), gridFlow = field(), gridTime = field(), gridCross = field()
  const gridDirection = new Float32Array(n * 2)
  const distance2 = field(), width = field(), winner = new Uint8Array(n)
  const rock = field(), fine = field(), broad = field(), coast = field()
  const incision = field(), slope = field()
  const anchors: Record<string, Point> = {}
  const channels: Channel[] = []
  const queue = new Uint32Array((Math.ceil(24 / dx) + 3) * (Math.ceil(24 / dz) + 3))
  let previous: ProcessId | undefined
  let previousModern = false
  let top = 0, bottom = nz

  // Compute the mountain divides, valley shoulders, and coastal shelf once.
  // A narrow pre-existing saddle remains as a dry wind gap after capture.
  for (let j = 0; j <= nz; j++) {
    const z = back + j * dz
    for (let i = 0, k = j * stride; i <= nx; i++, k++) {
      const x = left + i * dx
      const b = .77 * noise(x * .184, z * .147) + .3 * noise(z * .36 + 19, x * .39)
      const a = .64 * noise(x * .77, z * .71) + .38 * noise(z * 1.75, x * 1.84)
      broad[k] = b
      fine[k] = a
      slope[k] = 1.42 + .44 * b + .23 * a
      const shoulder = fade(-9, -27, z)
      const high = fade(-23, -58, z)
      const plateau = (13.9 + 1.92 * b + .49 * a) * shoulder + high * 7.8
      const low = 1.26 - .026 * z + .17 * b + .042 * a
      const summit = relief(x, z)
      let y = .5 * (plateau + summit + Math.sqrt((plateau - summit) ** 2 + 4 * shoulder))
      y = Math.max(low, y)
      if (x < -20 && x > -34 && z < -30 && z > -41) {
        const lineZ = -35 - .178 * (x + 31)
        const rise = Math.abs(z - lineZ + .33 * b + .072 * a)
        const notch = 15.55 - .18 * (x + 31) + (1.3 + .25 * b) * rise + .15 * a
        y = mix(y, Math.min(notch, y), fade(-34, -31, x) * fade(-20, -23, x) * fade(-30, -32, z) * fade(-41, -38, z))
      }
      if (x > -39 && x < -16 && z < -16 && z > -35) {
        // A shallow pre-existing hollow drains down the slope below the
        // divide. The headcut follows this hollow rather than planing off
        // an entire mountain flank as the channel grows.
        const axis = -25 - 6.47 * fade(-20, -30.54, z)
        const offset = Math.abs(x - axis + .19 * b)
        const hollow = 13.91 + 4.96 * fade(-22, -30.56, z) + 1.09 * offset + .25 * b + .13 * a
        const swale = fade(-17.1, -21.3, z) * fade(-34, -30, z) * fade(5.64, 2.61, offset)
        y = mix(y, Math.min(y, hollow), swale)
      }
      // The foothills stop short of the alluvial plain. Avoid a raised
      // straight rim at the mountain front by blending along uneven margins.
      const apron = fade(-15, -10.5, z + b) * fade(-19, -13, x + b)
        * fade(9, 5, x + b) * fade(-2.4, -5.6, z)
      rock[k] = mix(y, low, apron)
      coast[k] = 34.6 + 2.7 * noise(.066 * x, 8.23) + 1.72 * b + .49 * a
    }
  }

  function height(x: number, z: number) {
    const u = Math.max(0, Math.min(nx, (x - left) / dx))
    const v = Math.max(0, Math.min(nz, (z - back) / dz))
    const i = Math.min(nx - 1, Math.floor(u)), j = Math.min(nz - 1, Math.floor(v))
    const k = j * stride + i
    const tx = u - i, tz = v - j
    const a = heights[k]!, b = heights[k + stride]!, c = heights[k + stride + 1]!, d = heights[k + 1]!
    return tx + tz <= 1 ? a + (d - a) * tx + (b - a) * tz : c + (b - c) * (1 - tx) + (d - c) * (1 - tz)
  }

  // Rasterise each reach only inside its expanded bounding box. Within a
  // reach project onto its centreline (essential at the lip of a waterfall),
  // at a junction select the channel with the greater wetted overlap.
  function writeChannel(channel: Channel, id: number, scour: number, c: Conditions) {
    const path = channel.points
    const head = path[0]!
    const steepness = channel.id === 'capture' ? .74 * (c.valleySlope - 1) : 0
    const spreading = channel.id === 'lower' ? fade(1, .84, c.plain) : 0
    const frontX = anchors.scarp![0] - head.x, frontZ = anchors.scarp![2] - head.z
    // Measure from the fixed outlet when the head retreats. A newly exposed
    // upstream segment must not move the existing ripples up the valley.
    const fromOutlet = movingHead(channel.id)
    let time = 0
    if (fromOutlet) for (let m = 1; m < path.length; m++) {
      const a = path[m - 1]!, b = path[m]!
      time -= Math.hypot(b.x - a.x, b.z - a.z)
    }
    for (let m = 1; m < path.length; m++) {
      const a = path[m - 1]!, b = path[m]!
      const vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z
      const d2 = vx * vx + vz * vz
      if (d2 < 1e-8) continue
      const inv = 1 / d2, unit = Math.sqrt(inv)
      const tx = vx * unit, tz = vz * unit
      // A slowing cutoff changes advective velocity, not the texture's scale.
      const dt = fromOutlet || channel.id === 'bend' ? Math.sqrt(d2)
        : Math.sqrt(d2 + vy * vy) / Math.max(.25, (b.flow + a.flow) * .5)
      const gully = channel.id === 'capture' ? fade(-19.7, -24.42, a.x) : 0
      const range = Math.max(a.width, b.width) + (a.z < -5 ? 7.35 : 4.9)
      const imin = Math.max(0, Math.ceil((Math.min(a.x, b.x) - left - range) / dx))
      const imax = Math.min(nx, Math.floor((Math.max(a.x, b.x) - left + range) / dx))
      const jmin = Math.max(top, Math.ceil((Math.min(a.z, b.z) - back - range) / dz))
      const jmax = Math.min(bottom, Math.floor((Math.max(a.z, b.z) - back + range) / dz))
      for (let j = jmin; j <= jmax; j++) {
        const pz = back + dz * j - a.z
        for (let i = imin, k = j * stride + imin; i <= imax; i++, k++) {
          const px = left + dx * i - a.x
          const t = clamp((px * vx + pz * vz) * inv)
          const ex = px - t * vx, ez = pz - t * vz
          const q = ex * ex + ez * ez
          if (q > range * range) continue
          const r = mix(a.width, b.width, t)
          const d = Math.sqrt(q) - r
          // Where meanders and tributaries share a hillside, incise the
          // lowest accessible slope, not a step at a nearest-reach boundary.
          if (a.z < 5 && d < 7.35) {
            let flank = slope[k]! + steepness
            let extent = fade(7.35, 3.6, d)
            if (gully > 0) {
              const along = (px + a.x - head.x) * frontX + (pz + a.z - head.z) * frontZ
              const face = fade(.18, 1.44, along)
              // A rounded notch cuts first at the toe, then higher up the
              // face. Keep this cut local to the channel instead of moving a
              // broad strip of hillside with the leading sample.
              const edge = 2.36 - steepness + .31 * broad[k]! + .18 * fine[k]!
              flank += gully * (.59 + face * (.72 - .42 * scour))
              const front = Math.max(0, along - .5)
              extent = mix(extent, fade(edge, .82, Math.sqrt(d * d + .19 * front * front)), gully)
            }
            const cut = (rock[k]! - (a.y + t * vy + d * flank)) * extent
            if (cut > incision[k]!) incision[k] = cut
          }
          if (winner[k] === id) {
            if (spreading === 0 ? q >= distance2[k]!
              : d + (1 - spreading) * (r - width[k]!) >= shore[k]!) continue
          } else if (d >= shore[k]!) continue
          winner[k] = id
          distance2[k] = q
          width[k] = r
          shore[k] = d
          gridLevel[k] = a.y + t * vy
          gridDirection[k * 2] = tx
          gridDirection[k * 2 + 1] = tz
          gridFlow[k] = mix(a.flow, b.flow, t)
          gridTime[k] = time + t * dt
          gridCross[k] = (px * tz - pz * tx) / Math.max(.1, r)
        }
      }
      time += dt
    }
  }

  function sculpt(c: Conditions) {
    const beat = captureBeat(c.capture)
    const head = anchors.capture!, scarp = anchors.scarp!
    // Each retreat of the floodwater leaves a layer of silt. The old
    // channel remains visible as a swale before its last infill.
    const fill = .26 * fade(.15, .314, c.plain) + .38 * fade(.474, .647, c.plain)
      + .36 * fade(.765, 1, c.plain)
    const westSlot = fade(.339, .805, c.plain)
    const eastSlot = fade(.661, .812, c.plain) * fade(1, .843, c.plain)
    for (let j = top; j <= bottom; j++) {
      const z = back + j * dz
      const highland = fade(-10, -22, z)
      const bench = fade(-8.1, -4.2, z) * fade(6.16, 2.32, z)
      const flood = c.flood * floodWindow(z)
      const plain = grade(z)
      const axis = -3 - 1.37 * fade(-4.3, -10, z) + 1.65 * fade(1.7, 6.81, z)
      const remnant = .45 * Math.sin(.77 * z) * fade(.2, 1.7, Math.abs(z + 2))
      const stage = z > 4.6 ? mix(grade(4.6), .644, (z - 4.6) / 3.2)
        : z > -6.1 && z < -3.8 ? mix(grade(-6.1), grade(-3.8), (z + 6.1) / 2.3) : plain
      const cut = terraceWindow(z)
      const estuary = fade(25, 34, z)
      const ponding = c.plain < 1 ? fade(9, 15, z) * fade(31.5, 27.3, z) : 0
      const formerWest = -10.8 + 6.7 * fade(21.52, 17.58, z) + 7.92 * fade(21.52, 27.57, z)
      const formerEast = 2.42 - 1.26 * fade(21.52, 17.87, z) - 2.12 * fade(21.52, 25.64, z)
      for (let i = 0, k = j * stride; i <= nx; i++, k++) {
        const x = left + i * dx, b = broad[k]!, a = fine[k]!
        let y = rock[k]!, sediment = 0
        const bank = shore[k]! + (.154 * b + .093 * a) * Math.min(1, width[k]!)
        let level = gridLevel[k]!
        const offset = Math.abs(x + 3 + b * .33 + a * .13)
        if (bench > 0 && offset < 15) {
          // Keep the old floodplain fixed. Channel and inner alluvium are
          // incised in two pulses separated by a period of lateral erosion.
          const old = plain + 1.6 + .208 + b * .052 + a * .027
          const bend = remnant * (x < -3 ? .71 : 1) + .17 * b
          const inset = c.highCut * fade(7.52, 6.38, offset + bend) + c.lowCut * fade(4.37, 3.31, offset - .63 * bend)
          const floor = old - inset * cut
          y = mix(y, floor, bench * fade(15, 10, offset))
        }
        if (z > -15 && z < -2 && x > -19 && x < 10) {
          const rx = x + 4, rz = z + 14
          const radius = Math.sqrt(.69 * rx * rx + rz * rz)
          const extent = 2.05 + 8.47 * Math.min(1.12, c.fan)
          const margin = Math.min(rz - .43 * Math.abs(rx), extent - radius + .43 * b + .19 * a)
          const fan = fade(-.61, 1.13, margin)
          const thickness = Math.max(0, extent - radius)
          const fanTop = 1.51 + .227 * thickness + .081 * b + .039 * a
          y = mix(y, Math.max(y, fanTop), fan)
          sediment = fan * (.77 + .17 * b + .12 * a)
        }
        let shoreline = 10
        if (z > 24) {
          // A prograding delta on the shallow shelf. Lobes preferentially
          // accrete beside distributary mouths, leaving shallow bays between.
          const progress = c.delta
          const lobe = clamp(1 - Math.abs(x + .7) / (2 + progress * 21))
          const edge = coast[k]! + progress * (11.65 * Math.sqrt(lobe) + 2.36 * b + .83 * a)
            + fade(6.67, 1.21, bank) * progress * .92
          shoreline = edge - z
          const shelf = Math.max(-3.8, Math.min(.44 + .157 * b + .069 * a, shoreline * .22))
          const beach = fade(7, 0, shoreline)
          y = mix(y, shelf, beach)
          const delta = fade(27, 35, z) * fade(22, 13, Math.abs(x)) * clamp(progress * 2)
          sediment = Math.max(fade(2.1, 0, shoreline) * .89, delta * (.62 + .24 * a + .18 * b))
        }
        if (winner[k]) {
          const r = Math.max(.1, width[k]!)
          const river = channels[winner[k]! - 1]!.id
          const braid = (river === 'east' || river.startsWith('braid')) && x >= 18.39 && x <= 35.1
          if (braid) {
            level = gridLevel[k] = braidLevel(x)
            const radial = Math.abs(z + 24 + .131 * (x - 27) + .27 * b)
            const flats = fade(6.22, 2.87, radial) * fade(35.1, 32.2, x) * fade(18.39, 22.3, x)
            y = mix(y, Math.min(y, level + .27 + .19 * c.braid + .11 * a + .083 * b), flats)
            sediment = .91 * flats * fade(2.03, .66, bank)
          }
          if (river === 'main' && z > c.lip - .71 && z < c.lip + 1.64) {
            // The fall slips over uneven rock. Vary the lip in cross section
            // while keeping the centreline and the pool at their given stages.
            const h = z - c.lip
            const lateral = x + 2
            const offset = (.125 * Math.sin(4.2 * lateral) + .086 * Math.sin(7.6 * lateral) - .096 * lateral)
              * fade(2.68, 1.27, Math.abs(lateral))
            const drop = anchors.falls![1] - anchors.pool![1] - .09
            level += (clamp(h / 1.08) - clamp((h + offset) / 1.08)) * drop
            gridLevel[k] = level
          }
          const fall = river === 'main' ? fade(2.7, .2, Math.abs(z - c.lip - 1.75)) : 0
          const alpine = Math.max(highland, fade(14, 28, Math.abs(x)) * fade(9, -3, z))
          let flank = .49 + alpine * (.93 + .31 * b + .24 * a)
          let depth = Math.min(.79, .24 + r * .265) + (.16 + .55 * fade(-23.65, -27.65, c.lip)) * fall
          if (river === 'capture') {
            flank += .74 * (c.valleySlope - 1)
            const along = (x - head[0]) * (scarp[0] - head[0]) + (z - head[2]) * (scarp[2] - head[2])
            const face = fade(.09, 1.34, along) * fade(.65, .59, c.capture)
            flank += fade(-19.7, -24.42, x) * (.58 + face * (.76 - .53 * beat.scour))
            depth += .23 * beat.scour * fade(-1.94, -.23, along)
          }
          if (river === 'bend') {
            // For the large right-bank loop, +x at the apex is the cut bank.
            const cross = clamp(gridCross[k]! * .5 + .5)
            depth *= .64 + .71 * cross
            sediment = Math.max(sediment, fade(.45, -.8, gridCross[k]!) * fade(2.91, .25, bank) * .95)
            gridFlow[k] = gridFlow[k]! * (.67 + .66 * cross)
          }
          if (bank < 0) {
            const t = clamp(-bank / r)
            const bed = level - depth * t * (1.85 - .85 * t)
            y = shoreline < 0 ? Math.min(y, bed) : bed
          } else {
            const bankTop = Math.min(Math.max(y, level + Math.min(.19, .23 * bank)), level + bank * flank)
            const wall = Math.min(y, rock[k]! - incision[k]!)
            const bankY = mix(bankTop, wall, fade(.31, 1.27, bank) * alpine)
            const fan = fade(-14.8, -12, z) * fade(-3, -6.1, z) * fade(15, 11, offset)
            const reach = mix(fade(4.6 + 2.73 * alpine, 3.4 + 1.33 * alpine, bank), fade(1.85, .44, bank), fan)
            y = mix(y, bankY, reach * fade(0, .52, shoreline))
          }
          if (river === 'main' && bench > 0 && bank > 0 && bank < 2.07) {
            // Short travel from the channel favours the coarser load on the
            // levees. Finer suspended sediment settles beyond them at ebb.
            const levee = fade(.03, .46, bank) * fade(1.11, .46, bank)
            const overbank = fade(.05, .42, bank) * fade(2, 1.41, bank)
            y += bench * (.087 * levee + (.064 * levee + .031 * overbank) * c.silt)
            sediment = Math.max(sediment, bench * overbank * (.19 + .56 * c.silt + .09 * a))
          }
          if (bank > 0 && level > y && shoreline > 0) gridLevel[k] = y - .005
          shore[k] = bank
          if (flood > 0 && Math.abs(x - axis) < 8.6) {
            // The overbank surface follows the longitudinal profile, not
            // whichever tributary happens to be nearest at this grid point.
            const lateral = Math.max(0, Math.abs(x - axis) - 2.93)
            const backwater = river === 'west' ? c.flood * floodWindow(6.32) * fade(-11, -1.5, x) : 0
            const pressure = stage + flood - .161 * lateral
            const raised = Math.max(gridLevel[k]! + backwater, Math.min(level + 1.87 * flood, pressure))
            gridLevel[k] = raised
            if (y < raised) shore[k] = Math.min(bank, (y - raised) * 2.35)
          }
          const sandBank = fade(.89, .04, bank) * (1 - .91 * alpine) * (.73 + .15 * a)
          sediment = Math.max(sediment, sandBank)
        }
        if (ponding > 0 && x > -16 && x < 9 && bank > 0) {
          // Fine alluvium accumulates most thickly in lower pockets. Limit
          // lateral spread before reaching the oxbow and the coastal shelf.
          const limit = ponding * fade(-16, -12.2, x + .46 * b) * fade(8.1, 4.3, x + .6 * b)
          const margin = limit * fade(0, .85, bank)
          const west = fade(2.71, .67, Math.abs(x - formerWest + .38 * b)) * fade(17, 20, z)
          const east = fade(2.66, .72, Math.abs(x - formerEast + .28 * b)) * fade(17.4, 20, z)
          const thickness = (.257 + .22 * b + .049 * a) * (1 - fill)
            + .36 * west * (1 - westSlot) + .32 * east * eastSlot
          y -= margin * Math.max(0, Math.min(thickness, y - .069))
          if (level > y) gridLevel[k] = y - .02
          const fresh = .49 * fade(.1, .2, c.plain) * fade(1, .765, c.plain)
          sediment = Math.max(sediment, margin * (fresh + .23 * b + .12 * a
            + .23 * west * (1 - westSlot) + .18 * east * eastSlot) * fade(1, .91, c.plain))
        }
        if (z > 24) {
          shore[k] = Math.min(shore[k]!, shoreline)
          if (shoreline < 0) {
            gridLevel[k] = 0
            gridFlow[k] = gridFlow[k]! * fade(-3, 0, shoreline)
          }
          if (estuary > 0 && y < 0) sediment = Math.max(sediment, .83 * estuary)
        }
        heights[k] = y
        sand[k] = clamp(sediment)
      }
    }
  }

  // Small depressions behind levees must remain dry until floodwater
  // overtops the bank. Trace only the affected patch of the same triangles.
  function connectFloodplain() {
    const x0 = Math.max(1, Math.floor((-14 - left) / dx)), x1 = Math.min(nx - 1, Math.ceil((8 - left) / dx))
    const z0 = Math.max(1, Math.floor((-12 - back) / dz)), z1 = Math.min(nz - 1, Math.ceil((10 - back) / dz))
    const root = Math.round(-back / dz) * stride + Math.round((-3 - left) / dx)
    const steps = [1, -1, stride, -stride, stride - 1, 1 - stride]
    let count = 1
    queue[0] = root
    winner[root] = 255
    for (let i = 0; i < count; i++) {
      const k = queue[i]!
      if (k % stride <= x0 || k % stride >= x1 || k <= z0 * stride + nx || k >= z1 * stride) continue
      for (const step of steps) {
        const adjacent = k + step
        if (winner[adjacent] === 255 || heights[adjacent]! >= gridLevel[adjacent]!) continue
        winner[adjacent] = 255
        queue[count++] = adjacent
      }
    }
    for (let j = z0; j <= z1; j++) {
      for (let i = x0, k = j * stride + i; i <= x1; i++, k++) {
        if (winner[k] === 255 || heights[k]! >= gridLevel[k]!) continue
        if (back + j * dz < -5 || back + j * dz > 4 || Math.abs(left + i * dx + 3) > 4.1) continue
        shore[k] = .3
        gridLevel[k] = heights[k]! - .04
      }
    }
  }

  function update(s: Scenario) {
    const c = conditions(s)
    channels.length = 0
    channels.push(...waterways(c, anchors))
    const modern = s.modern === true && (s.id === 'overview' || s.id === 'flood')
    const rows = previous === s.id && previousModern === modern ? changedRows[s.id] : undefined
    top = rows ? Math.floor((rows[0] - back) / dz) : 0
    bottom = rows ? Math.min(nz, Math.ceil((rows[1] - back) / dz)) : nz
    previous = s.id
    previousModern = modern
    const start = top * stride, end = (bottom + 1) * stride
    shore.fill(10, start, end)
    for (const array of [incision, winner, gridLevel, gridFlow, gridTime, gridCross, width]) {
      array.fill(0, start, end)
    }
    gridDirection.fill(0, 2 * start, 2 * end)
    const { scour } = captureBeat(c.capture)
    for (let i = 0; i < channels.length; i++) writeChannel(channels[i]!, i + 1, scour, c)
    sculpt(c)
    if (c.flood > 0) {
      connectFloodplain()
      for (const pt of channels[0]!.points) pt.y += c.flood * floodWindow(pt.z)
      for (const pt of channels.find(ch => ch.id === 'west')!.points) {
        pt.y += c.flood * floodWindow(6.32) * fade(-11, -1.5, pt.x)
      }
    }
    const place = (id: string, x: number, z: number) => { anchors[id] = [x, height(x, z), z] }
    for (const id of ['scarp', 'divide', 'gap', 'fan', 'fanToe', 'inner', 'outer', 'bar', 'neck', 'island']) {
      const [x, , z] = anchors[id]!
      place(id, x, z)
    }
    place('terrace', 5.52, 0)
    place('terraceLow', 2.33, 0)
    place('bed', -3, 0)
    place('plain', -.25, .43)
    place('oldSlot', -10.8, 21.52)
    place('fineSilt', -7.3, 25.1)
    place('alluvialPlain', -8.4, 17.3)
    place('levee', -1, 0)
    anchors.flood = [-3, .96 + 1.6 - c.highCut - c.lowCut + c.flood, 0]
    if (modern) impound(basin)
    else {
      delete anchors.dam
      delete anchors.reservoir
      delete anchors.tailwater
    }
  }
  const basin: Basin = { nx, nz, heights, gridLevel, gridFlow, gridTime, gridCross, gridDirection, shore, sand, channels,
    height, anchors, update }
  update({ id: 'overview', p: 1, level: 1 })
  return basin
}
