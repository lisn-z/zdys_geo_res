import type { Shot, State, Vec3 } from '@/components/common/landform-lab/types'
import { dissolution, outletZ, KARREN, PIT, SPRING_X, STONE_FOREST, waterLevel } from './model'
import { bridgeOpening, NATURAL_BRIDGE } from './natural-bridge-shape'
import { featureRelief } from './appearance'

// Include the shared foot of the cone cluster and the plain around the
// towers. A close-up of one summit hides the distinction between them.
export function surfaceShot(id: string, s: State, a: Vec3): Shot | undefined {
  const [x, y, z] = a
  if (id === 'cluster' || id === 'tower') {
    const cluster = id === 'cluster', base = y - .42 * featureRelief(id, s)
    return { position: [x + (cluster ? 295 : 190), y + 170, z + (cluster ? 425 : 390)], target: [x - (cluster ? 30 : 12), base, z] }
  }
  if (id === 'limestone') return { position: [x + 62, y + 90, z + 127], target: a }
  if (id === 'doline') return { position: [65, y + 184, 202], target: [-60, y + 10, 0] }
  if (id === 'shaft') return { position: [x + 11, y + 22, z + 17], target: [-60, y - 1, 0] }
  if (id === 'karren') return { position: [KARREN.x + 14, y + 38, KARREN.z + 49], target: [KARREN.x, y - 5, KARREN.z] }
  if (id === 'stone-forest') return { position: [STONE_FOREST.x + 80, y + 51, STONE_FOREST.z + 58], target: [STONE_FOREST.x, y - 16, STONE_FOREST.z] }
  if (id === 'natural-bridge') {
    const u = NATURAL_BRIDGE.x, level = waterLevel(u), q = bridgeOpening(dissolution(s.progress, s.conditions))
    const back = 512 - 174 * q
    return { position: [u + back, level + 237 - 84 * q, outletZ(u + back) + 18], target: [u, level + 57, outletZ(u)] }
  }
  if (id === 'pit' || id.startsWith('pit-')) {
    return { position: [PIT.x + 26, y + 260, 65], target: [PIT.x, y - 55, 0] }
  }
  if (id === 'spring') return { position: [365, waterLevel(365) + 70, outletZ(365) + 25], target: [SPRING_X, waterLevel(SPRING_X) + 5, outletZ(SPRING_X)] }
  if (id === 'village') return { position: [x + 70, y + 60, z + 105], target: a }
  if (id === 'farmland') return { position: [x + 95, y + 115, z + 135], target: a }
}
