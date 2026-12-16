import type { Conditions } from './types'
import { createDrainage } from './drainage'
import { initialCrackDepth } from './initial-cracks'
import {basinShape,earlyChannelSample,nearestRiverSample,formationTimeline,FORMATION_STAGES} from './timeline'

export const WORLD_SCALE = 5
export const HEIGHT_SCALE = 3
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const noise = (x: number, z: number) => Math.sin(x * .47 + Math.cos(z * .31)) * .5 + Math.sin(z * .83 + x * .21) * .28 + Math.cos(x * 1.61 - z * .73) * .16
const random = (x: number, z: number) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v) }

// Qualitative multi-process model informed by Dunhuang and Pelletier et al.
// (2018), not a surveyed reconstruction or an age model.
export function exposure(p: number, c: Conditions) {
  return formationTimeline(p).wind * ([0, .47, .86, 1.2][c.wind] ?? .86) * ([.72, 1, 1.26][c.sand] ?? 1)
}
export function substrate(x: number, z: number) {
  const margin = 1 - smooth(3000, 3900, Math.max(Math.abs(x), Math.abs(z)))
  const ground = Math.max(0, 3.5 + 1.8 * noise(x * .009, z * .009) + .3 * noise(x * .18, z * .18)) * margin
  const thickness = (51 + 18 * noise(x * .0045, z * .0045) + 5 * noise(x * .018, z * .013) + .6 * noise(x * .18, z * .18)) * margin
  return { ground, thickness: Math.max(0, thickness) }
}
const drainage = createDrainage((x, z) => { const s = substrate(x, z); return s.ground + s.thickness })
type RidgeSample = { cross: number; width: number; nose: number; taper: number; height: number; fracture: number; roughness: number; breakage: number }
export type ErosionSite = { ground: number; thickness: number; erodibility: number; water: number; joint: number; initialCrack: number; ridges: RidgeSample[];depositedTop:number;basin:number;channelDistance:number;channelBed:number;riverCut:number;riverBed:number }
export function jointAt(x: number, z: number) {
  const a = Math.abs(Math.sin(x * .12 + z * .035 + .8 * Math.sin(z * .02)))
  const b = Math.abs(Math.sin(z * .085 - x * .027 + .6 * Math.sin(x * .018)))
  return 1 - smooth(.025, .17, Math.min(a, b))
}
export function prepareSite(x: number, z: number, direction: number): ErosionSite {
  const original=substrate(x,z),basin=basinShape(x,z),channel=earlyChannelSample(x,z),river=nearestRiverSample(x,z)
  const plateau=62-.0035*(z+110)+.35*noise(x*.045,z*.045)
  let depositedTop=(original.ground+original.thickness)*(1-basin.inside)+plateau*basin.inside+basin.rim
  // A broad floodplain supports the elevated upstream water. The channel is
  // cut into this same surface; no separate slab holds up the stream.
  const riverShoulder=(1-smooth(.68,.76,river.t))*(1-smooth(river.halfWidth*1.35,river.halfWidth+320,river.distance))
  depositedTop+=Math.max(0,river.level+8-depositedTop)*riverShoulder
  const base={...original,depositedTop,basin:basin.inside*(1-riverShoulder),channelDistance:channel.distance,channelBed:channel.bed,riverCut:1-smooth(river.halfWidth*.9,river.halfWidth*1.7,river.distance),riverBed:river.bed},ridges:RidgeSample[]=[]
  const water = drainage(x, z), joint = jointAt(x, z), initialCrack = initialCrackDepth(x,z)
  if (base.thickness < .01) return { ...base, erodibility: 1, water, joint, initialCrack, ridges }
  const a = direction * Math.PI / 180, u = x * Math.cos(a) - z * Math.sin(a), v = x * Math.sin(a) + z * Math.cos(a)
  const nearestRow = Math.round(u / 108), nearestCell = Math.floor(v / 460)
  for (let row = nearestRow - 1; row <= nearestRow + 1; row++) {
    const center = row * 108 + (random(row, 2) - .5) * 48
    const across = u - center - 15 * Math.sin(v * .003 + row) - 3 * noise(v * .085, row * 7)
    if (Math.abs(across) > 82) continue
    for (let cell = nearestCell - 1; cell <= nearestCell + 1; cell++) {
      const kind = random(row + 13, cell + 2)
      if (kind > .91) continue
      const head = cell * 460 + random(row, 5) * 260 + (random(row, cell) - .5) * 170
      const length = kind < .2 ? 115 + random(row + 7, cell + 3) * 120 : 260 + random(row + 7, cell + 3) * 220
      const t = (v - head) / length
      if (t < -.14 || t > 1.05) continue
      const width = kind < .2 ? 25 + random(row - 5, cell + 9) * 25 : 16 + random(row - 5, cell + 9) * 23
      const fracture1 = 1 - smooth(1.5, 12, Math.abs(v - head - length * (.25 + random(row, cell + 1) * .4)))
      const fracture2 = (1 - smooth(1, 7, Math.abs(v - head - length * .79))) * (kind < .5 ? 1 : 0)
      ridges.push({ cross: Math.abs(across), width,
        nose: smooth(-.08, .025, t), taper: 1 - (kind < .2 ? .43 : .78) * smooth(.1, 1.03, t),
        height: (1 - .74 * smooth(.14, 1.07, t)) * (.54 + .39 * random(row + 4, cell) + .07 * noise(v * .075,row * 7)),
        fracture: Math.max(fracture1, fracture2) * (random(row + 11, cell) < .68 ? 1 : .3),
        roughness: noise(u * .19, v * .23) * .075 + noise(u * .7, v * .5) * .018,
        breakage: smooth(.15, .55, noise(v * .085, row * 13)) * smooth(.28, .62, Math.abs(across) / width),
      })
    }
  }
  return { ...base, erodibility: .96 + .07 * noise(x * .08, z * .08), water, joint, initialCrack, ridges }
}
function ridgeAt(site: ErosionSite, e: number, sand: number) {
  let ridge = 0
  for (const s of site.ridges) {
    const width = Math.max(3, s.width - e * (2.8 + sand * .6)) * s.taper
    const q = s.cross / width + s.roughness
    // Broad foot slope and lowering tail join the trough continuously.
    const core = 1 - smooth(.48, .95, q)
    const apron = .14 * (1 - smooth(.6, 1.85, q))
    const body = Math.max(core, apron) * s.nose * s.height
    ridge = Math.max(ridge, body * (1 - .96 * s.fracture * smooth(.3, 1.4, e)))
  }
  return ridge
}
export function ridgeField(x: number, z: number, c: Conditions, e: number) { return ridgeAt(prepareSite(x, z, c.direction), e, c.sand) }
// Use one of the actual long ridges in prepareSite, including its meandering
// centreline. Annotation anchors must rotate with the same wind coordinates.
export function teachingRidgePoint(t: number, direction: number, across = 0) {
  const row = -1, cell = -1
  const head = cell * 460 + random(row, 5) * 260 + (random(row, cell) - .5) * 170
  const length = 260 + random(row + 7, cell + 3) * 220
  const v = head + length * t
  const u = row * 108 + (random(row, 2) - .5) * 48 + 15 * Math.sin(v * .003 + row) + 3 * noise(v * .085, row * 7) + across
  const a = direction * Math.PI / 180
  return { x: u * Math.cos(a) + v * Math.sin(a), z: -u * Math.sin(a) + v * Math.cos(a) }
}
function depthFromWork(work: number, thickness: number, layered: boolean) {
  if (!layered) return Math.min(thickness * .99, work)
  let depth = 0, y = thickness, remaining = work
  for (let k = 0; k < 90 && remaining > 0 && y > .02; k++) {
    const bed = Math.floor((y - .00001) / 2.3), bottom = Math.max(0, bed * 2.3), portion = y - bottom
    const resistance = bed % 4 === 0 ? 1.65 : .76
    const removed = Math.min(portion, remaining / resistance)
    depth += removed; remaining -= removed * resistance; y -= removed
    if (removed < portion) break
  }
  return Math.min(thickness * .99, depth)
}
export function erodeSite(site: ErosionSite, e: number, c: Conditions, p = 0) {
  const time=formationTimeline(p),lakeBed=site.depositedTop-36*site.basin*(1-time.deposition)
  const deposited=lakeBed-site.riverCut*Math.max(0,lakeBed-site.riverBed)
  const drySurface=smooth(time.waterLevel+.2,time.waterLevel+3,deposited)
  const opening=time.cracks*drySurface*(site.initialCrack+.48*(1-smooth(.18,1.8,site.channelDistance)))
  if(p<=.34)return deposited-opening
  // Continue from the exposed lake bed. A former reference surface above it
  // represents material already absent, not rock that later erosion can add.
  // Only the extra lake-bank relief is removed as the broad landscape lowers.
  const originalTop=site.ground+site.thickness,denudation=time.wind*Number(c.wind>0||c.runoff>0)
  const top=deposited-Math.max(0,deposited-originalTop)*denudation
  const ridge = ridgeAt(site, e, c.sand)
  const windWork = e * 1.28 * (1 - ridge) + e * e * (.045 + .055 * ridge)
  const waterWork = c.runoff * time.wind * .62 * site.water
  // Weathering weakens material in place; it cannot transport it by itself.
  // Resolve bulk weakening at this terrain resolution. Narrow cracks are a
  // material detail; carving them into a metre-spaced mesh makes false zigzags.
  const weakness = 1 + c.weathering * (.35*time.drying+.65*time.thermal) * .075
  let breakage = 0
  for (const s of site.ridges) breakage = Math.max(breakage, s.breakage * s.nose * s.height)
  // Gravitational retreat requires erosional relief, not merely gravity being on.
  const retreat = c.collapse * time.collapse * Math.min(1, (windWork + waterWork) * 3) * (breakage * smooth(.05,.45,e) + site.water * .2) * .16
  const work = site.thickness * ((windWork + waterWork) * weakness + retreat) * site.erodibility
  const incision=c.runoff*smooth(.34,.50,p)*(1-smooth(2.2,9.5,site.channelDistance))*Math.max(0,site.depositedTop-site.channelBed)
  const alreadyAbsent=Math.max(0,originalTop-deposited)
  const windCut=Math.max(0,depthFromWork(work,site.thickness,c.layers===1)-alreadyAbsent)
  // Incision and initial joints are cuts in this same surface. Deeper erosion
  // overtakes them instead of fading a separate negative offset back upward.
  const removed=Math.max(incision,windCut,opening)
  return Math.max(site.ground,top-removed)
}
export function heightAt(x: number, z: number, p: number, c: Conditions) { return erodeSite(prepareSite(x, z, c.direction), exposure(p, c), c, p) }
export function crossSection(p: number, c: Conditions) {
  return Array.from({ length: 145 }, (_, i) => { const x = (-43 + i * 86 / 144) * WORLD_SCALE; return { x, y: heightAt(x, 0, p, c) } })
}
export function stageAt(p: number, c: Conditions) {
  const i=formationTimeline(p).stage,s=FORMATION_STAGES[i]!
  const note=i===2&&!c.runoff?' 当前关闭径流：初沟不再因降雨切深。':i>=3&&c.wind===0?' 当前无风：风沙吹蚀与磨蚀停止，其他已开启作用仍可发生。':i===4&&!c.weathering?' 当前关闭风化：不展示热风化松动。':''
  return {number:`0${i+1}`,title:s.title,text:s.text+note}
}
export function validConditions(v: unknown): v is Conditions {
  if (!v || typeof v !== 'object') return false
  const c = v as Conditions
  return Number.isInteger(c.wind) && c.wind >= 0 && c.wind <= 3 && Number.isInteger(c.sand) && c.sand >= 0 && c.sand <= 2 && [0, 1].includes(c.layers) && [0, 45, 90].includes(c.direction) && [0, 1].includes(c.runoff) && [0, 1].includes(c.weathering) && [0, 1].includes(c.collapse)
}
