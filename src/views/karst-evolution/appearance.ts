import type { State } from '@/components/common/landform-lab/types'
import { DOLINE, DEFAULTS, KARREN, STONE_FOREST, caveCeiling, caveSize, deposition, dissolution, dolineRadius, field, fromField, groundwaterLevel, pitCollapse } from './model'
import { bridgeOpening } from './natural-bridge-shape'
import { mechanismAvailable } from './process-labels'

// Visibility thresholds describe what is legible in this model, not geological ages.
// Sample each actual landform so changing water/CO2 moves its timing with the geometry.
const sites = { karren: [KARREN.x, KARREN.z, 10], 'stone-forest': [STONE_FOREST.x, STONE_FOREST.z, 24], cluster: [-220, -170, 110], tower: [405, -340, 90] } as const
const reliefPairs = Object.fromEntries(Object.entries(sites).map(([id, [x, z, r]]) => {
  const samples = []
  for (let dx = -r; dx <= r; dx += r / 5)for (let dz = -r; dz <= r; dz += r / 5)samples.push(field(x + dx, z + dz))
  samples.sort((a, b) => fromField(a, 1, DEFAULTS) - fromField(b, 1, DEFAULTS))
  return [id, [samples[0]!, samples[samples.length - 1]!]]
}))
const basinFloor = field(DOLINE.x, DOLINE.z)
const basinRim = Array.from({ length: 24 }, (_, i) => { const a = i * Math.PI / 12, r = dolineRadius(a); return field(DOLINE.x + Math.cos(a) * DOLINE.rx * r, DOLINE.z + Math.sin(a) * DOLINE.rz * r) })

export function reliefPoint(id: string) {
  return reliefPairs[id]?.[1]
}

export function featureRelief(id: string, s: State) {
  const pair = reliefPairs[id]
  return pair ? fromField(pair[1]!, s.progress, s.conditions) - fromField(pair[0]!, s.progress, s.conditions) : 0
}
export function dolineDepth(s: State) {
  return Math.min(...basinRim.map(f => fromField(f, s.progress, s.conditions))) - fromField(basinFloor, s.progress, s.conditions)
}
export function caveAirGap(s: State, x = 0) {
  return caveCeiling(x, caveSize(s.progress, s.conditions)) - groundwaterLevel(x, s.progress, s.conditions)
}
export function featureAvailable(id: string, s: State) {
  const mechanism = mechanismAvailable(id, s); if (mechanism !== undefined) return mechanism
  const d = dissolution(s.progress, s.conditions), size = caveSize(s.progress, s.conditions), growth = deposition(s.progress, s.conditions)
  if (id === 'limestone') return s.conditions.rock === 0 && d < .52
  if (id === 'soil' || id === 'infiltration') return true
  if (id === 'co2-water') return s.section && s.focus === 'soil' && s.rain
  if (id === 'solute-flow') return s.section && s.focus === 'infiltration' && s.rain && d > .005
  if (id === 'doline') return dolineDepth(s) > 10
  if (id === 'karren') return featureRelief(id, s) > 3.5
  if (id === 'stone-forest') return featureRelief(id, s) > 16
  if (id === 'cluster') return featureRelief(id, s) > 65
  if (id === 'tower') return featureRelief(id, s) > 125
  if (id === 'shaft') return size > .38 && dolineDepth(s) > 10
  if (id === 'cave') return size > .18
  if (id === 'water-table') return size > .18 && caveAirGap(s) > 1
  if (id === 'river') return size > .45 && caveAirGap(s, -60) > 4
  if (id === 'spring') return d > .72
  if (id === 'pit') return pitCollapse(s.progress, s.conditions) > .72
  if (id.startsWith('pit-')) return Boolean(s.focus?.startsWith('pit')) && pitCollapse(s.progress, s.conditions) > (id === 'pit-rim' ? .1 : id === 'pit-wall' ? .50 : .87)
  if (id === 'natural-bridge') return !s.section && bridgeOpening(d) >= .98
  if (id === 'flowstone') return growth > .05 && caveAirGap(s, -83) > 4
  if (id === 'stalactite' || id === 'stalagmite') return growth > .05 && caveAirGap(s) > 4
  // Both halves have to meet; .98 previously labelled a column across a visible gap.
  if (id === 'column') return growth === 1 && caveAirGap(s, 38) > 4
  if (id === 'village' || id === 'farmland') return !s.section && d > .82
  return false
}
