import { createCliffFailure } from './cliff-failure'
import { mechanismAnchor, mechanismAvailable } from './process-labels'
import { createStreamSurface } from '@/components/common/landform-lab/stream-surface'
import { createRiverNetwork } from './river-network'
import { dryLand, branchZ, branches } from './drainage'
import { createRainRunoff } from './rain-runoff'
import * as THREE from 'three'
import { createMaterials } from '@/components/common/landform-lab/materials'
import { createDanxiaTerrain } from './terrain'
import { createDanxiaForest } from './river-forest'
import { createGenesis, createRiverLoad } from './genesis'
import { cliffTextures } from '@/components/common/landform-lab/asset-sources'
import { smooth } from '@/components/common/landform-lab/math'
import type { Landscape, State, Vec3, Shot } from '@/components/common/landform-lab/types'
import { amount, cutPosition, DEFAULTS, field, fromField, height, riverX, riverHeight, riverWidth, overviewShot } from './model'

export function createLandscape(renderer: THREE.WebGLRenderer, invalidate?: () => void): Landscape {
  const root = new THREE.Group(), mats = createMaterials(renderer, 'danxia', '/geo-resources-folder/images/karst-evolution/forest.png', cliffTextures, invalidate), terrain = createDanxiaTerrain(mats.terrain, mats.stone), rain = createRainRunoff(), forest = createDanxiaForest(); root.add(terrain.root, rain.root, forest.root)
  const genesis = createGenesis(mats.stone), load = createRiverLoad(), cut = new THREE.Plane(new THREE.Vector3(0, 0, -1), 180); root.add(genesis.root, load.mesh); for (const m of [mats.terrain, mats.stone]) { m.clippingPlanes = [cut]; m.clipShadows = true }
  let state: State = { progress: 0, conditions: { ...DEFAULTS }, labels: true, rain: false, section: false, active: true }, lastKey = '', fields: ReturnType<typeof field>[] = [], joint = -1, lastTerrain = -1, rainDirty = true, lastGenesisKey = '', geometryTimer: ReturnType<typeof setTimeout> | undefined
  const river = createStreamSurface(terrain.rows, true); river.mesh.material.clippingPlanes = [cut]; river.mesh.material.clipShadows = true; load.mesh.material.clippingPlanes = [cut]; root.add(river.mesh)
  const network = createRiverNetwork(terrain.mesh.geometry, cut); root.add(network.mesh)
  const ground = terrain.sample
  function refresh() {
    const p = terrain.position; if (joint !== state.conditions.joints) {
      fields = Array.from({ length: p.count }, (_, i) => field(p.getX(i), p.getZ(i), state.conditions.joints!)); joint = state.conditions.joints!
      if (!terrain.mesh.geometry.hasAttribute('bankDistance')) terrain.mesh.geometry.setAttribute('bankDistance', new THREE.Float32BufferAttribute(fields.map(f => f.bank), 1))
    }
    for (let i = 0; i < p.count; i++)p.setY(i, fromField(fields[i]!, state.progress, state.conditions)); terrain.finish()
    network.refresh(state, fields)
    if (state.progress < .38) river.refresh(q => { const { x, z } = terrain.channel(q); return { x, z, y: riverHeight(z, state.progress, state.conditions), width: riverWidth(z, state.progress) } }, ground)
    rainDirty = true
    forest.update(state.progress, ground, z => ({ x: riverX(z), width: riverWidth(z, state.progress), y: riverHeight(z, state.progress, state.conditions) }), cutPosition(state.progress), dryLand)
  }
  const failure = createCliffFailure(mats.stone, ground, mats.terrain)
  root.add(failure.root)
  function update(next: State, t: number, dt: number) {
    state = next; mats.setGeology(next.progress); load.update(next, t); cut.constant = cutPosition(next.progress)
    const sedimentWater = 1 - smooth(.19, .30, next.progress)
    river.update(t * .46, sedimentWater, .6 + next.conditions.rain! * .25); river.mesh.material.opacity = .62 + .22 * smooth(.18, .32, next.progress)
    const key = JSON.stringify([next.progress, next.conditions])
    // Coalesce rapid slider updates, then flush the final requested surface even while paused.
    if (key !== lastKey) {
      const now = performance.now()
      if (dt === 0 || now - lastTerrain >= 150 || !lastKey) {
        clearTimeout(geometryTimer); geometryTimer = undefined; refresh(); lastKey = key; lastTerrain = now
      } else if (geometryTimer === undefined) {
        geometryTimer = setTimeout(() => { geometryTimer = undefined; invalidate?.() }, Math.max(1, 150 - (now - lastTerrain)))
      }
    }
    network.update(next, t)
    if (rainDirty && (next.rain && next.progress > .32 || rain.root.visible)) { rain.refresh(next, ground); rainDirty = false }
    if (key !== lastGenesisKey) { genesis.update(next, t, ground); lastGenesisKey = key }
    else if (next.progress < .25) genesis.moveSediment(next, ground, t)
    rain.update(next, t, dt)
    failure.update(next, lastKey)
  }
  const transportLabels: Record<string, number> = { 'sediment-load': -360, 'sediment-slow': -110, 'sediment-settle': 90 }
  const featureAnchor = (id: string): Vec3 => { if (id === 'basin') return [-160, ground(-160, -20) + 3, -20]; if (id === 'genesis' || id in transportLabels) { const z = transportLabels[id] ?? -100; return [riverX(z), riverHeight(z, state.progress, state.conditions) + 3, z] } if (id === 'redbeds') { const z = cutPosition(state.progress); return [0, height(0, z, state.progress, state.conditions) - 72, z + 28] } if (id === 'sediment' || id === 'uplift') return [0, height(0, 180, state.progress, state.conditions) - 30, 185]; if (id === 'runoff') { const x = riverX(0) + riverWidth(0, state.progress) + 100; return [x, ground(x, 0) + 2, 0] }; if (id === 'tributary') { const r = 395, z = branchZ(branches[0]!, r), x = riverX(z) - r; return [x, ground(x, z) + 3, z] } if (id === 'river' || id === 'gorge') return [riverX(0), riverHeight(0, state.progress, state.conditions), 0]; if (id === 'weathering' || id === 'collapse') return failure.source(); const xy: Record<string, [number, number]> = { bed: [-440, 80], mesa: [-900, -400], pillar: [710, 50], foot: [-390, 70] }; const [x, z] = xy[id] || [-126, 45]; return [x, ground(x, z) + (id === 'mesa' ? 32 : 3), z] }
  const anchor = (id: string): Vec3 => mechanismAnchor(id, state, featureAnchor, failure.anchor()) ?? featureAnchor(id)
  // Process views look down onto the whole drainage sequence, instead of placing
  // the eye beside a growing cliff. Test the rendered triangles, including the
  // real early cutaway, rather than only testing the analytical target height.
  function surfacePoint(x: number, z: number, lift = 4): Vec3 { return [x, ground(x, z) + lift, z] }
  function clearProcessShot(position: Vec3, target: Vec3, subjects: Vec3[] = []): Shot {
    const cutZ = cutPosition(state.progress); let lift = Math.max(0, ground(position[0], position[2]) + 90 - position[1])
    for (const point of [target, ...subjects]) for (let i = 0; i < 96; i++) {
      const q = i / 96, x = position[0] + (point[0] - position[0]) * q, z = position[2] + (point[2] - position[2]) * q
      if (z > cutZ) continue
      const y = position[1] + (point[1] - position[1]) * q, clearance = .8 + 8 * (1 - q)
      lift = Math.max(lift, (ground(x, z) + clearance - y) / (1 - q))
    }
    return { position: [position[0], position[1] + lift, position[2]], target }
  }
  let cameraKey = '', cameraShots = new Map<string, Shot>()
  function processShot(kind: 'drainage' | 'genesis'): Shot {
    const key = lastKey + ':' + cutPosition(state.progress)
    if (key !== cameraKey) { cameraKey = key; cameraShots.clear() }
    const cached = cameraShots.get(kind); if (cached) return cached
    const basin = kind === 'genesis', z = basin ? -130 : -70, x = riverX(z)
    const subjects: Vec3[] = [-270, -70, 150].map(z => surfacePoint(riverX(z), z, 5))
    for (const z of [-180, 60]) for (const side of [-1, 1]) subjects.push(surfacePoint(riverX(z) + side * (riverWidth(z, state.progress) + 140), z, 5))
    const target: Vec3 = [x + (basin ? -15 : 0), ground(x, z) + (basin ? 45 : 75), z]
    let shoulder = -Infinity
    for (let z = -320; z <= 480; z += 80)for (const side of [-1, 0, 1]) shoulder = Math.max(shoulder, ground(riverX(z) + side * (riverWidth(z, state.progress) + 220), z))
    const position: Vec3 = [x + (basin ? 290 : 55), Math.max(shoulder + (basin ? 330 : 420), target[1] + 480), basin ? 760 : 560]
    const result = clearProcessShot(position, target, subjects); cameraShots.set(kind, result); return result
  }
  function shot(id: string): Shot {
    if (id === 'redbeds') { const z = cutPosition(state.progress), y = height(0, z, state.progress, state.conditions) - 72; return { position: [130, y + 80, z + 270], target: [0, y, z + 22] } } if (['genesis', 'sediment', 'uplift', 'basin'].includes(id)) return processShot('genesis')
    if (id in transportLabels) { const a = anchor(id); return clearProcessShot([a[0] + 85, a[1] + 140, a[2] + 120], a) }
    if (id === 'overview') return overviewShot(state.progress, state.conditions)
    if (id === 'tributary') { const a = anchor(id); return clearProcessShot([a[0] + 490, a[1] + 485, a[2] + 465], a) }
    if (id === 'top') return { position: [40, 3100, 355], target: [0, 200, -320] }; if (['runoff', 'river', 'gorge'].includes(id)) return processShot('drainage'); if (id === 'collapse' || id === 'weathering') return failure.shot(id === 'weathering'); const a = anchor(id); return clearProcessShot([a[0] + 150, a[1] + 160, a[2] + 170], a)
  }
  refresh(); return {
    root,
    hasFlow: s => s.progress < .30 || s.progress > .38,
    stillFrame: { depthPlanes: [cut], solids: [terrain.root, genesis.root, failure.root, forest.root], effects: [rain.root, river.mesh, network.mesh, load.mesh] }, pick: [terrain.mesh, ...failure.blocks], ground, isOccluding: (x, y, z) => z <= cutPosition(state.progress) && ground(x, z) > y, anchor, shot, available: (id, s) => { const mechanism = mechanismAvailable(id, s, failure.settled(), failure.impacted()); if (mechanism !== undefined) return mechanism; if (s.progress >= .12 && s.progress <= .25 && (['basin', 'sediment', 'uplift'].includes(id) || id in transportLabels)) return false; if (id === 'basin' || id in transportLabels) return s.progress < .20; if (id === 'sediment') return s.progress > .015 && s.progress < .12; if (id === 'redbeds') return s.progress >= .12 && s.progress <= .25; if (id === 'uplift') return s.progress >= .25 && s.progress < .38; if (s.progress < .38) return false; if (id === 'tributary') return s.progress > .47; const d = amount(s.progress, s.conditions); if (id === 'collapse') return s.progress >= .83 && !s.focus; if (id === 'weathering') return s.progress >= .70 && s.progress < .83 && !s.focus; return id === 'pillar' ? d > .65 : id === 'mesa' ? d > .35 : id === 'gorge' ? d > .08 : true }, update, dispose() { clearTimeout(geometryTimer); genesis.dispose(); load.dispose(); terrain.dispose(); rain.dispose(); river.dispose(); network.dispose(); forest.dispose(); failure.dispose(); mats.dispose() }
  }
}
