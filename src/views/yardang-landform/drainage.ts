// A fixed drainage potential on the shared initial surface. D8 receivers are
// strictly lower than their source; closed depressions remain terminal sinks.
// This is a qualitative drainage pattern, not a rainfall/runoff calibration.
export function createDrainage(height: (x: number, z: number) => number) {
  const half = 4000, step = 32, size = 251, count = size * size
  const elevations = new Float32Array(count), receivers = new Int32Array(count).fill(-1)
  const accumulation = new Float32Array(count).fill(1), incision = new Float32Array(count)
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) elevations[z * size + x] = height(x * step - half, z * step - half)
  for (let z = 1; z < size - 1; z++) for (let x = 1; x < size - 1; x++) {
    const index = z * size + x; let steepest = 0
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue
      const next = index + dz * size + dx, slope = (elevations[index]! - elevations[next]!) / Math.hypot(dx, dz)
      if (slope > steepest) { steepest = slope; receivers[index] = next }
    }
  }
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => elevations[b]! - elevations[a]!)
  for (const index of order) if (receivers[index]! >= 0) accumulation[receivers[index]!]! += accumulation[index]!
  // Only concentrated flow cuts appreciable gullies. Bilinear sampling avoids
  // introducing a second, stepped grid into the continuous terrain mesh.
  for (let i = 0; i < count; i++) incision[i] = Math.min(1, Math.max(0, Math.log2(accumulation[i]! / 7)) / 7)
  return (x: number, z: number) => {
    const gx = Math.max(0, Math.min(size - 1.001, (x + half) / step)), gz = Math.max(0, Math.min(size - 1.001, (z + half) / step))
    const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz, k = iz * size + ix
    return (incision[k]! * (1 - fx) + incision[k + 1]! * fx) * (1 - fz) + (incision[k + size]! * (1 - fx) + incision[k + size + 1]! * fx) * fz
  }
}
