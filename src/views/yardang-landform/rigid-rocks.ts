import * as THREE from 'three'

const STEP = 1 / 90, GRAVITY = 9.81, SKIN = .0015
type Face = { a: number; b: number; c: number; normal: THREE.Vector3 }
type Rock = {
  mesh: THREE.Mesh; vertices: THREE.Vector3[]; world: THREE.Vector3[]; faces: Face[]; edges: [number, number][]
  velocity: THREE.Vector3; spin: THREE.Vector3; normal: THREE.Vector3; radius: number
  release: number; released: boolean; sleeping: boolean; grounded: boolean; quiet: number; aligned: boolean
  floor: number; bottom: number; top: number; hull: THREE.Vector2[]; rest?: THREE.Quaternion
}

/** Small, dissipative rockfall demonstration. No physics runtime or WASM.
 * Terrain contact uses the visible convex mesh, including faces spanning a
 * terrain ridge. Rock/rock contact separates horizontal convex footprints;
 * this deliberately models spreading rubble, not a load-bearing rubble pile.
 */
export function createRockDynamics(surface: (x: number, z: number) => number) {
  let entries: Rock[] = [], accumulator = 0, elapsed = 0
  let grid: number[] = [], heights: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined
  const direction = new THREE.Vector3(), scratch = new THREE.Vector3(), normal = new THREE.Vector3()
  const rotation = new THREE.Quaternion(), target = new THREE.Quaternion(), down = new THREE.Vector3()
  const ready = Promise.resolve()

  function clear() { entries = []; grid = []; heights = undefined; accumulator = 0; elapsed = 0 }
  function cell(value: number) {
    let lo = 0, hi = grid.length - 1
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (grid[mid]! <= value) lo = mid; else hi = mid }
    return lo
  }
  function ground(x: number, z: number, out?: THREE.Vector3) {
    const n = grid.length
    if (!heights || n < 2 || x < grid[0]! || z < grid[0]! || x > grid[n - 1]! || z > grid[n - 1]!) {
      if (out) out.set(surface(x - .1, z) - surface(x + .1, z), .2, surface(x, z - .1) - surface(x, z + .1)).normalize()
      return surface(x, z)
    }
    const ix = cell(x), iz = cell(z), dx = grid[ix + 1]! - grid[ix]!, dz = grid[iz + 1]! - grid[iz]!
    const fx = (x - grid[ix]!) / dx, fz = (z - grid[iz]!) / dz
    const a = heights.getY(iz * n + ix), b = heights.getY((iz + 1) * n + ix)
    const d = heights.getY(iz * n + ix + 1), c = heights.getY((iz + 1) * n + ix + 1)
    if (fx + fz <= 1) {
      if (out) out.set(-(d - a) / dx, 1, -(b - a) / dz).normalize()
      return a + fx * (d - a) + fz * (b - a)
    }
    if (out) out.set(-(c - b) / dx, 1, -(c - d) / dz).normalize()
    return c + (1 - fx) * (b - c) + (1 - fz) * (d - c)
  }

  function refresh(rock: Rock) {
    rock.bottom = Infinity; rock.top = -Infinity
    for (let i = 0; i < rock.vertices.length; i++) {
      const v = rock.world[i]!.copy(rock.vertices[i]!).applyQuaternion(rock.mesh.quaternion)
      rock.bottom = Math.min(rock.bottom, v.y + rock.mesh.position.y)
      rock.top = Math.max(rock.top, v.y + rock.mesh.position.y)
    }
  }

  // The maximum ground/rock height difference occurs at a vertex of the
  // overlaid triangle meshes: rock vertices, rock-edge/ground-edge crossings,
  // or terrain vertices inside a downward-facing rock triangle. Evaluating
  // those points avoids both bounding-sphere hovering and vertex-only leaks.
  function support(rock: Rock) {
    const p = rock.mesh.position, n = grid.length
    let floor = -Infinity, contactX = p.x, contactZ = p.z
    const consider = (x: number, z: number, y: number, terrainY = ground(x, z)) => {
      const h = terrainY - y
      if (h > floor) { floor = h; contactX = x; contactZ = z }
    }
    for (const v of rock.world) consider(p.x + v.x, p.z + v.z, v.y)
    if (heights && n > 1) {
      for (const [ia, ib] of rock.edges) {
        const a = rock.world[ia]!, b = rock.world[ib]!, ax = a.x + p.x, az = a.z + p.z
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
        const x0 = cell(Math.min(ax, ax + dx)), x1 = cell(Math.max(ax, ax + dx))
        const z0 = cell(Math.min(az, az + dz)), z1 = cell(Math.max(az, az + dz))
        const at = (t: number) => { if (t > 0 && t < 1) consider(ax + dx * t, az + dz * t, a.y + dy * t) }
        if (Math.abs(dx) > 1e-9) for (let ix = x0 + 1; ix <= x1; ix++) at((grid[ix]! - ax) / dx)
        if (Math.abs(dz) > 1e-9) for (let iz = z0 + 1; iz <= z1; iz++) at((grid[iz]! - az) / dz)
        for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
          const sx = grid[ix + 1]! - grid[ix]!, sz = grid[iz + 1]! - grid[iz]!
          const denominator = dx / sx + dz / sz
          if (Math.abs(denominator) < 1e-9) continue
          const t = (1 - (ax - grid[ix]!) / sx - (az - grid[iz]!) / sz) / denominator
          const x = ax + dx * t, z = az + dz * t
          if (t > 0 && t < 1 && x >= grid[ix]! - 1e-8 && x <= grid[ix + 1]! + 1e-8 && z >= grid[iz]! - 1e-8 && z <= grid[iz + 1]! + 1e-8) at(t)
        }
      }
      for (const face of rock.faces) {
        const a = rock.world[face.a]!, b = rock.world[face.b]!, c = rock.world[face.c]!
        const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z
        const determinant = bx * cz - bz * cx
        // With outward winding, positive projected area is a lower face.
        if (determinant <= 1e-9) continue
        const minX = p.x + Math.min(a.x, b.x, c.x), maxX = p.x + Math.max(a.x, b.x, c.x)
        const minZ = p.z + Math.min(a.z, b.z, c.z), maxZ = p.z + Math.max(a.z, b.z, c.z)
        for (let iz = cell(minZ) + 1; iz <= cell(maxZ); iz++) for (let ix = cell(minX) + 1; ix <= cell(maxX); ix++) {
          const x = grid[ix]!, z = grid[iz]!, rx = x - p.x - a.x, rz = z - p.z - a.z
          const u = (rx * cz - rz * cx) / determinant, v = (bx * rz - bz * rx) / determinant
          if (u >= -1e-8 && v >= -1e-8 && u + v <= 1 + 1e-8) consider(x, z, a.y + u * (b.y - a.y) + v * (c.y - a.y), heights.getY(iz * n + ix))
        }
      }
    }
    rock.floor = floor + SKIN
    ground(contactX, contactZ, rock.normal)
  }

  function prepare(terrain: THREE.BufferGeometry, axis: number[], meshes: THREE.Mesh[], _center: THREE.Vector3, downhill: THREE.Vector3) {
    clear(); grid = axis; heights = terrain.getAttribute('position'); direction.copy(downhill).setY(0).normalize()
    entries = meshes.map((mesh, index) => {
      const position = mesh.geometry.getAttribute('position'), indices = mesh.geometry.getIndex()
      const vertices: THREE.Vector3[] = [], lookup = new Map<string, number>(), remap: number[] = []
      for (let i = 0; i < position.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(position, i).multiply(mesh.scale)
        const key = `${v.x.toFixed(7)},${v.y.toFixed(7)},${v.z.toFixed(7)}`
        let id = lookup.get(key)
        if (id === undefined) { id = vertices.length; lookup.set(key, id); vertices.push(v) }
        remap.push(id)
      }
      const faces: Face[] = [], edgeKeys = new Set<string>(), edges: [number, number][] = []
      for (let i = 0; i < (indices?.count ?? position.count); i += 3) {
        const a = remap[indices ? indices.getX(i) : i]!, b = remap[indices ? indices.getX(i + 1) : i + 1]!, c = remap[indices ? indices.getX(i + 2) : i + 2]!
        const faceNormal = vertices[b]!.clone().sub(vertices[a]!).cross(scratch.copy(vertices[c]!).sub(vertices[a]!)).normalize()
        faces.push({ a, b, c, normal: faceNormal })
        for (const [u, v] of [[a, b], [b, c], [c, a]]) {
          const lo = Math.min(u!, v!), hi = Math.max(u!, v!), key = `${lo}/${hi}`
          if (!edgeKeys.has(key)) { edgeKeys.add(key); edges.push([lo, hi]) }
        }
      }
      const radius = Math.max(.2, ...vertices.map(v => v.length()))
      const rock: Rock = { mesh, vertices, world: vertices.map(v => v.clone()), faces, edges, radius,
        velocity: new THREE.Vector3(), spin: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0),
        release: index * .22, released: false, sleeping: false, grounded: false, quiet: 0, aligned: false,
        floor: 0, bottom: 0, top: 0, hull: [] }
      refresh(rock)
      return rock
    })
  }

  function footprint(rock: Rock) {
    const p = rock.mesh.position, points = rock.world.map(v => new THREE.Vector2(v.x + p.x, v.z + p.z)).sort((a, b) => a.x - b.x || a.y - b.y)
    const cross = (a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    const hull: THREE.Vector2[] = []
    for (const pt of points) { while (hull.length > 1 && cross(hull[hull.length - 2]!, hull[hull.length - 1]!, pt) <= 0) hull.pop(); hull.push(pt) }
    const lower = hull.length
    for (let i = points.length - 2; i >= 0; i--) { const pt = points[i]!; while (hull.length > lower && cross(hull[hull.length - 2]!, hull[hull.length - 1]!, pt) <= 0) hull.pop(); hull.push(pt) }
    hull.pop(); rock.hull = hull
  }
  function separate(a: Rock, b: Rock) {
    if (a.top <= b.bottom + .015 || b.top <= a.bottom + .015 || a.mesh.position.distanceToSquared(b.mesh.position) > (a.radius + b.radius) ** 2) return
    let depth = Infinity, nx = 0, nz = 0
    for (const hull of [a.hull, b.hull]) for (let i = 0; i < hull.length; i++) {
      const p = hull[i]!, q = hull[(i + 1) % hull.length]!, length = p.distanceTo(q)
      if (length < 1e-8) continue
      const x = (q.y - p.y) / length, z = (p.x - q.x) / length
      let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity
      for (const v of a.hull) { const t = v.x * x + v.y * z; amin = Math.min(amin, t); amax = Math.max(amax, t) }
      for (const v of b.hull) { const t = v.x * x + v.y * z; bmin = Math.min(bmin, t); bmax = Math.max(bmax, t) }
      const overlap = Math.min(amax, bmax) - Math.max(amin, bmin)
      if (overlap <= 0) return
      if (overlap < depth) { depth = overlap; nx = x; nz = z }
    }
    if (!Number.isFinite(depth)) return
    if ((b.mesh.position.x - a.mesh.position.x) * nx + (b.mesh.position.z - a.mesh.position.z) * nz < 0) { nx = -nx; nz = -nz }
    const wa = a.released && !a.sleeping ? 1 : 0, wb = b.released && !b.sleeping ? 1 : 0, weight = wa + wb
    if (!weight) return
    const push = Math.min(.18, depth + .002) / weight
    const relative = (b.velocity.x - a.velocity.x) * nx + (b.velocity.z - a.velocity.z) * nz
    for (const [rock, sign, movable] of [[a, -1, wa], [b, 1, wb]] as const) if (movable) {
      rock.mesh.position.x += nx * push * sign; rock.mesh.position.z += nz * push * sign
      if (relative < 0) { rock.velocity.x -= nx * relative * sign / weight; rock.velocity.z -= nz * relative * sign / weight }
      if (depth > .015) rock.quiet = 0
      // Lateral separation must never push visible vertices into the slope.
      support(rock)
      if (rock.mesh.position.y < rock.floor) rock.mesh.position.y = rock.floor
      refresh(rock); footprint(rock)
    }
  }

  function advance(rock: Rock) {
    const p = rock.mesh.position, v = rock.velocity
    v.y -= GRAVITY * STEP
    p.addScaledVector(v, STEP)
    const spin = rock.spin.length()
    if (spin > 1e-8) rock.mesh.quaternion.premultiply(rotation.setFromAxisAngle(scratch.copy(rock.spin).multiplyScalar(1 / spin), spin * STEP)).normalize()
    refresh(rock); support(rock)
    const gap = p.y - rock.floor
    const touching = gap <= 0 || (rock.grounded && gap < .025 + spin * rock.radius * STEP)
    rock.grounded = touching; rock.aligned = false
    if (!touching) { rock.spin.multiplyScalar(Math.exp(-STEP * .2)); rock.quiet = 0; rock.rest = undefined; return }
    p.y = rock.floor
    const n = rock.normal, incoming = v.dot(n)
    if (incoming < 0) v.addScaledVector(n, -incoming * (incoming < -3 ? 1.035 : 1))
    const outward = Math.max(0, v.dot(n))
    scratch.copy(v).addScaledVector(n, -outward)
    const speed = scratch.length(), friction = GRAVITY * n.y * .72 * STEP
    if (speed > 0) scratch.multiplyScalar(Math.max(0, speed - friction) / speed)
    v.copy(scratch).addScaledVector(n, outward)
    if (outward > .3) { rock.grounded = false; rock.rest = undefined; return }
    if (speed > .65 || n.y < .78) {
      // Rolling axis follows the contact plane; retain a little irregular spin.
      normal.crossVectors(n, scratch).multiplyScalar(1 / Math.max(.4, rock.radius * .72))
      rock.spin.lerp(normal, 1 - Math.exp(-STEP * 7))
      rock.quiet = 0; rock.rest = undefined
    } else {
      // Settle onto a nearby real facet, not a sphere or an arbitrary Y offset.
      // Keep this nearby resting pose while slowing: switching the target at
      // every triangle boundary would make a stationary rock rock forever.
      if (!rock.rest) {
        down.copy(n).negate(); let best = -Infinity
        for (const face of rock.faces) {
          scratch.copy(face.normal).applyQuaternion(rock.mesh.quaternion)
          const score = scratch.dot(down)
          if (score > best) { best = score; normal.copy(scratch) }
        }
        rock.rest = rock.mesh.quaternion.clone().premultiply(rotation.setFromUnitVectors(normal, down))
      }
      target.copy(rock.rest)
      rock.mesh.quaternion.slerp(target, 1 - Math.exp(-STEP * 9))
      rock.spin.multiplyScalar(Math.exp(-STEP * 14))
      rock.aligned = rock.mesh.quaternion.angleTo(target) < .008
      refresh(rock); support(rock); p.y = rock.floor
    }
    refresh(rock)
  }
  function step(dt: number) {
    if (!entries.length || !Number.isFinite(dt) || dt <= 0 || entries.every(r => r.sleeping)) return false
    accumulator += Math.min(dt, 2) * .7
    let changed = false
    while (accumulator >= STEP) {
      accumulator -= STEP; elapsed += STEP
      for (let i = 0; i < entries.length; i++) {
        const rock = entries[i]!
        if (!rock.released && elapsed >= rock.release) {
          rock.released = true
          rock.velocity.copy(direction).multiplyScalar(1.2)
          rock.spin.set(direction.z * .35, (i % 3 - 1) * .08, -direction.x * .35)
        }
        if (rock.released && !rock.sleeping) { advance(rock); changed = true }
        footprint(rock)
      }
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) separate(entries[i]!, entries[j]!)
      for (const rock of entries) if (rock.released && !rock.sleeping) {
        if (rock.grounded && rock.aligned && rock.velocity.lengthSq() < .003 && rock.spin.lengthSq() < .003) rock.quiet += STEP
        else rock.quiet = 0
        if (rock.quiet > .65) { rock.sleeping = true; rock.velocity.set(0, 0, 0); rock.spin.set(0, 0, 0) }
      }
    }
    return changed
  }
  function diagnostics() {
    return entries.map(rock => {
      refresh(rock); support(rock)
      let minimumGap = Infinity
      for (const v of rock.world) minimumGap = Math.min(minimumGap, v.y + rock.mesh.position.y - surface(v.x + rock.mesh.position.x, v.z + rock.mesh.position.z))
      const contactGap = rock.mesh.position.y - rock.floor + SKIN
      return { sleeping: rock.sleeping, supported: rock.released && Math.abs(contactGap) < .025, minimumGap,
        contactGap, released: rock.released, velocity: { x: rock.velocity.x, y: rock.velocity.y, z: rock.velocity.z }, position: rock.mesh.position.toArray() }
    })
  }
  return { ready, get isReady() { return true }, get failed() { return false },
    get settled() { return entries.length > 0 && entries.every(rock => rock.released && rock.sleeping) }, prepare, step, clear, diagnostics }
}
