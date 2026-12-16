import * as THREE from 'three'
import { clamp, mix, smooth } from '@/components/common/landform-lab/math'
import { PIT, caveBounds, caveFloor, pitRadius, waterLevel } from './model'

const half = 72, step = 1.5, n = half * 2 / step + 1
const positions = new Float32Array(n * n * 3), ix: number[] = []

/** Keep the floor elevation on the section line and retain the original
 * cave mouths. Between them the two banks alternate between low bars and
 * steep cut banks, all within the drainage corridor left by the collapse. */
function channelBank(x: number, z: number, original: number) {
  const reach = smooth(25, 39, x) * (1 - smooth(119, 134, x))
  if (reach === 0 || Math.abs(z) > 16) return original
  const side = z < 0 ? -1 : 1
  const bend = 1.75 * Math.sin(.105 * x + .4) + .56 * Math.sin(.209 * x - .35)
  const bar = .75 * Math.sin(.137 * x + side) + .36 * Math.cos(.36 * x + side * 1.4) + .19 * Math.cos(.94 * x)
  const halfWidth = clamp(6.75 + bar + side * bend, 4.1, 9.35)
  const r = Math.abs(z) / halfWidth, d = waterLevel(x) - caveFloor(x)
  const bank = caveFloor(x) + d * Math.pow(r, 1.74 + .34 * side * Math.sin(.11 * x))
  const edge = clamp(bank, caveFloor(x), caveFloor(x) + 2.78)
  return mix(original, edge, reach * (1 - smooth(10.5, 16, Math.abs(z))))
}

function prepareBed() {
  if (ix.length) return
  for (let j = 0; j < n; j++)for (let i = 0; i < n; i++) {
    const k = j * n + i, dx = i * step - half, z = j * step - half, x = PIT.x + dx
    const distance = pitRadius(Math.atan2(z, dx)) - Math.hypot(dx, z)
    const bed = caveBounds(x, -Math.abs(z), 1).floor
    const bank = caveFloor(x) + 2.8 + smooth(11, 54, Math.abs(z)) * (4 + .8 * Math.sin(x * .26 + z * .09))
    const y = channelBank(x, z, mix(bed, bank, smooth(9, 16, Math.abs(z)) * smooth(2, 15, distance)))
    positions.set([x, y, z], 3 * k)
    if (distance > -3 && i + 1 < n && j + 1 < n) ix.push(k, k + n, k + 1, k + 1, k + n, k + n + 1)
  }
}

/** Exact shared triangle heights for rubble contacts and waterline clipping. */
export function samplePitBed(x: number, z: number) {
  prepareBed()
  const u = clamp((x - PIT.x + half) / step, 0, n - 1), v = clamp((z + half) / step, 0, n - 1)
  const i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v)), a = u - i, b = v - j
  const k = (i + j * n) * 3 + 1, h00 = positions[k]!, h10 = positions[k + 3]!, h01 = positions[k + 3 * n]!, h11 = positions[k + 3 * n + 3]!
  return a + b <= 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b)
}

export function pitBankWidth(x: number, side: number) {
  const y = waterLevel(x)
  let lo = 0, hi = 11
  for (let j = 0; j < 14; j++) {
    const r = (lo + hi) / 2
    if (samplePitBed(x, side * r) > y) hi = r
    else lo = r
  }
  return (lo + hi) / 2
}

export function createPitBed() {
  prepareBed()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(ix); geometry.computeVertexNormals()
  return { geometry, sample: samplePitBed }
}
