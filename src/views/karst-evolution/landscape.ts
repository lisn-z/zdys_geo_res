import * as THREE from 'three'
import { createMaterials } from '@/components/common/landform-lab/materials'
import { smooth } from '@/components/common/landform-lab/math'
import type { Landscape, State, Vec3, Shot } from '@/components/common/landform-lab/types'
import { DEFAULTS, SPRING_X, RIVER_END, PIT, DOLINE, pitRadius, KARREN, STONE_FOREST, pitCollapse, caveSize, dissolution, field, surfaceAt, height, outletZ, waterLevel, caveCeiling } from './model'
import { cliffTextures } from '@/components/common/landform-lab/asset-sources'
import { createCave } from './cave'
import { springClip } from './spring'
import { caveBounds } from './model'
import { createPit } from './pit'
import { createSectionBlock } from './section-block'
import { createRegionalTerrain } from './terrain'
import { createStreamSurface } from '@/components/common/landform-lab/stream-surface'
import { createKarren } from './karren'
import { createSurfaceWater } from './surface-water'
import { createSurfaceGeology } from './surface-geology'
import { createRain } from './rain'
import { featureAvailable, reliefPoint } from './appearance'
import { surfaceShot } from './surface-views'
import { hillsideForest } from './hillside-forest'
import { createLandUse } from './land-use'
import { createHydrology } from './hydrology'
import { createNaturalBridge } from './natural-bridge'
import { NATURAL_BRIDGE, bridgeSoffit } from './natural-bridge-shape'
import { mechanismAnchor } from './process-labels'
export function createLandscape(renderer: THREE.WebGLRenderer, invalidate?: () => void): Landscape {
  const root = new THREE.Group(), world = new THREE.Group(), mats = createMaterials(renderer, 'karst', '/geo-resources-folder/images/karst-evolution/forest.png', cliffTextures, invalidate), surfaceGeology = createSurfaceGeology(mats.terrain), terrain = createRegionalTerrain(mats.terrain, mats.stone), rain = createRain(), cave = createCave(mats.stone, mats.water), pit = createPit(mats.terrain, mats.stone), hydrology = createHydrology(); world.add(terrain.root, rain.root, cave.root, cave.passage, pit.root, hydrology.root); root.add(world)
  let state: State = { progress: 0, conditions: { ...DEFAULTS }, labels: true, rain: false, section: false, active: true }
  const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), p = terrain.mesh.geometry.getAttribute('position'), fields = Array.from({ length: p.count }, (_, i) => field(p.getX(i), p.getZ(i)))
  const pitOpen = { value: 0 }, holeRadius = { value: 0 }, terrainCompile = mats.terrain.onBeforeCompile;
  mats.terrain.userData.baseCompile = terrainCompile;
  mats.terrain.onBeforeCompile = (shader, render) => { terrainCompile(shader, render); shader.uniforms.springOpen = cave.springOpen; shader.uniforms.holeRadius = holeRadius; shader.uniforms.pitOpen = pitOpen; shader.fragmentShader = 'uniform float springOpen;uniform float pitOpen;uniform float holeRadius;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nvec2 pitP=labWorld.xz-vec2(80.,0.);float pitA=atan(pitP.y,pitP.x);float pitR=58.*(1.+.10*sin(2.*pitA)+.035*sin(5.*pitA)+.02*sin(9.*pitA));if(length(labWorld.xz-vec2(-270.,370.))<68.||length(labWorld.xz-vec2(-145.,145.))<46.||length(labWorld.xz-vec2(-60.,0.))<holeRadius||(pitOpen>.5&&length(pitP)<pitR))discard;' + springClip) }
  const shaftG = new THREE.CylinderGeometry(1, 1, 1, 48, 12, true), shaftM = mats.stone.clone(); shaftM.side = THREE.BackSide; shaftM.color.set('#59645a'); shaftM.onBeforeCompile = mats.stone.onBeforeCompile; const shaft = new THREE.Mesh(shaftG, shaftM), shaftOriginal = Float32Array.from(shaftG.getAttribute('position').array); world.add(shaft)
  const karren = createKarren(mats.terrain), stoneForest = createKarren(mats.terrain, STONE_FOREST), sectionBlock = createSectionBlock(mats.terrain, mats.stone); world.add(karren.root, stoneForest.root, sectionBlock.root); sectionBlock.root.visible = false;
  const surfaceWater = createSurfaceWater(); world.add(surfaceWater.root)
  const naturalBridge = createNaturalBridge(mats.terrain); world.add(naturalBridge.root)
  const finalDose = dissolution(1, DEFAULTS), finalHeights = Float32Array.from(fields, f => surfaceAt(f, finalDose))
  const landUse = createLandUse((x, z) => terrain.sample(x, z, finalHeights), mats.terrain); world.add(landUse.root)
  const forest = hillsideForest(landUse.cover.sample, (x, z) => terrain.sample(x, z, finalHeights), naturalBridge.rim)
  terrain.root.add(forest.root)
  const stream = createStreamSurface(640); world.add(stream.mesh)
  let lastDose = -1, lastRefresh = -Infinity, geometryTimer: ReturnType<typeof setTimeout> | undefined
  let rainDirty = true, runoffDirty = true
  function ground(x: number, z: number) { return terrain.sample(x, z) }
  function detailedGround(x: number, z: number) {
    if (Math.hypot(x - STONE_FOREST.x, z - STONE_FOREST.z) < STONE_FOREST.radius) return stoneForest.sample(x, z)
    if (Math.hypot(x - KARREN.x, z - KARREN.z) < KARREN.radius) return karren.sample(x, z)
    return ground(x, z)
  }
  function refreshShaft(size: number) {
    const shaftP = shaftG.getAttribute('position'), stride = shaftG.parameters.radialSegments + 1
    // The 13 vertical samples in each column share the same two contacts.
    for (let i = 0; i < stride; i++) {
      const x = shaftOriginal[i * 3]! * holeRadius.value, z = shaftOriginal[i * 3 + 2]! * holeRadius.value
      const shaftBottom = caveBounds(-60 + x, -Math.abs(z), size).ceiling - .12
      const top = state.section ? height(-60 + x, z, state.progress, state.conditions) : ground(-60 + x, z)
      for (let k = i; k < shaftP.count; k += stride) {
        const v = shaftOriginal[k * 3 + 1]! + .5
        shaftP.setXYZ(k, x, shaftBottom + (top + .1 - shaftBottom) * v, z)
      }
    }
    shaftP.needsUpdate = true; shaftG.computeVertexNormals(); shaftG.computeBoundingSphere(); shaft.position.set(-60, 0, 0)
  }
  function refresh(dose: number) {
    const size = caveSize(state.progress, state.conditions)
    pitOpen.value = Number(pitCollapse(state.progress, state.conditions) > 0)
    holeRadius.value = 2.6 * size; shaft.visible = holeRadius.value > .05
    // Section walls still sample these heights. Normals, foliage and runoff
    // only need rebuilding for a rendered surface, not a hidden regional mesh.
    if (lastDose !== dose) for (let i = 0; i < p.count; i++)p.setY(i, dose === finalDose ? finalHeights[i]! : surfaceAt(fields[i]!, dose))
    if (shaft.visible) refreshShaft(size)
    pit.update(state, ground)
    landUse.update(state)
    mats.setGeology(dose); surfaceGeology.update(dose)
    if (state.section) {
      naturalBridge.root.visible = false
      sectionBlock.update(state)
      return
    }
    terrain.finish()
    forest.refresh(dose, ground)
    karren.refresh(state, ground); stoneForest.refresh(state, ground)
    rainDirty = runoffDirty = true
    if (landUse.root.visible) landUse.refresh(ground)
    naturalBridge.update(state, ground)
    if (dose > .56) stream.refresh(q => {
      const x = SPRING_X + q * (RIVER_END - SPRING_X)
      return { x, z: outletZ(x), y: waterLevel(x) + .35, width: 23 + 3 * Math.sin(x * .009) + 1.5 * Math.sin(x * .029) }
    }, ground)
  }
  function update(next: State, t: number, dt: number) {
    const section = next.section, changedSection = section !== state.section, dose = dissolution(next.progress, next.conditions)
    const now = performance.now(), wait = (section ? 180 : 100) - (now - lastRefresh)
    const immediate = !invalidate || changedSection || next.focus !== state.focus || next.playing !== state.playing || next.progress === 0 || next.progress === 1
    const pending = dose !== lastDose || changedSection
    const rebuild = pending && (immediate || wait <= 0)
    if (changedSection) { shaftM.clippingPlanes = section ? [clip] : []; shaftM.needsUpdate = true }
    // Keep water, rock openings, houses and anchors at the same geological
    // instant while scrubbing. The last change must wake a sleeping renderer.
    if (pending && !rebuild) {
      state = { ...next, progress: state.progress, conditions: state.conditions }
      if (geometryTimer === undefined) geometryTimer = setTimeout(() => { geometryTimer = undefined; invalidate?.() }, Math.ceil(wait))
    } else {
      state = next
      if (geometryTimer !== undefined) { clearTimeout(geometryTimer); geometryTimer = undefined }
      if (rebuild) { refresh(dose); lastRefresh = now; lastDose = dose }
    }
    terrain.root.visible = karren.root.visible = stoneForest.root.visible = !section
    sectionBlock.root.visible = cave.root.visible = hydrology.root.visible = section
    if (!section) {
      if (runoffDirty && (state.rain || lastDose < .78)) { surfaceWater.refresh(ground); runoffDirty = false }
      if (rainDirty && state.rain) { rain.refresh(detailedGround); rainDirty = false }
      karren.update(state, t); stoneForest.update(state, t)
    }
    surfaceWater.update(state, t)
    rain.update(t, state.rain && !section)
    const reveal = state.focus === 'natural-bridge' ? smooth(.56, .64, lastDose) : smooth(.60, .82, lastDose)
    stream.update(t, section ? 0 : reveal, state.conditions.water! * .2 + .7)
    const force = rebuild || dt === 0 || !state.playing
    if (section || pitOpen.value || state.focus === 'shaft' || lastDose > .60) cave.update(state, t, force, ground)
    else { cave.passage.visible = false; cave.springOpen.value = 0 }
    if (section) hydrology.update(state, t, force)
  }
  function isOccluding(x: number, y: number, z: number) {
    const dx = x - PIT.x, dz = z - PIT.z
    if (pitOpen.value && Math.hypot(dx, dz) < pitRadius(Math.atan2(dz, dx))) return false
    if (Math.hypot(x - DOLINE.x, z - DOLINE.z) < holeRadius.value) return false
    if (naturalBridge.upperSurface(x, z) > y && y > waterLevel(x) + bridgeSoffit(x - NATURAL_BRIDGE.x, z - outletZ(x), dissolution(state.progress, state.conditions))) return true
    if (Math.hypot(x - KARREN.x, z - KARREN.z) < KARREN.radius) return karren.sample(x, z) > y
    if (Math.hypot(x - STONE_FOREST.x, z - STONE_FOREST.z) < STONE_FOREST.radius) return stoneForest.sample(x, z) > y
    return ground(x, z) > y
  }
  function featureAnchor(id: string): Vec3 {
    if (id === 'natural-bridge') return naturalBridge.anchor()
    if (id === 'doline') return [-82, ground(-82, 30) + 1, 30]
    if (id === 'shaft') {
      const x = DOLINE.x + holeRadius.value
      return [x, ground(x, DOLINE.z) + .45, DOLINE.z]
    }
    if (id === 'limestone') return [-110, ground(-110, -2.5) + 1, -2.5]
    if (id === 'village' || id === 'farmland') { const [x, z] = landUse.points[id]; return [x, terrain.sample(x, z) + (id === 'village' ? 7 : 1), z] }
    if (id === 'pit-collapse') {
      const top = ground(PIT.x, PIT.z), floor = pit.anchor('pit')[1]
      return [PIT.x, top + (floor - top) * pitCollapse(state.progress, state.conditions), PIT.z]
    }
    if (id === 'pit' || id.startsWith('pit-')) {
      const point = pit.anchor(id === 'pit' ? 'pit-rim' : id)
      // Track the same edge of the future opening before the first block falls.
      if (!pitOpen.value) point[1] = ground(point[0], point[2]) + .22
      return point
    }
    if (id === 'spring') return [SPRING_X, waterLevel(SPRING_X) + 1, outletZ(SPRING_X)]
    // Label a visible gully beside a pinnacle. The deepest slot in the field
    // is hidden behind the foreground rock even from the default close-up.
    if (id === 'groove') {
      const [x, z] = state.focus === 'karren' ? [KARREN.x - 5, KARREN.z + 14] as const : [STONE_FOREST.x + 10, STONE_FOREST.z + 5] as const
      return [x, detailedGround(x, z) + 1, z]
    }
    const point = reliefPoint(id)
    if (point) {
      const { x, z } = point
      return [x, detailedGround(x, z) + 1, z]
    }
    if (id === 'co2-water') return [-110, height(-110, 0, state.progress, state.conditions) + 4, 3]; if (id === 'solute-flow') return [-64, (height(-60, 0, state.progress, state.conditions) + caveCeiling(-60, caveSize(state.progress, state.conditions))) * .45, 3];
    if (id === 'soil') return [-105, height(-105, 0, state.progress, state.conditions) - 1, .2]; if (['cave', 'river', 'infiltration', 'stalactite', 'stalagmite', 'column', 'water-table', 'flowstone'].includes(id)) return cave.anchor(id);
    return [DOLINE.x, ground(DOLINE.x, DOLINE.z) + 1, DOLINE.z]
  }
  const anchor = (id: string): Vec3 => mechanismAnchor(id, featureAnchor) ?? featureAnchor(id)
  function shot(id: string): Shot {
    if (id === 'overview') return { position: [1670, 760, 857], target: [-40, 44, -310] }; if (id === 'surface') return { position: [380, 540, 590], target: [-15, 130, 20] }; if (id === 'top') return { position: [30, 850, 130], target: [0, 70, 0] }; if (id === 'section') return { position: [0, 148, 603], target: [0, 61, -12] };
    const a = anchor(id), surface = surfaceShot(id, state, id === 'pit' || id.startsWith('pit-') ? featureAnchor('pit-rim') : a)
    if (surface) return surface
    if (id === 'soil') return { position: [-90, a[1] + 18, 165], target: [-90, a[1] - 8, 0] }; if (id === 'infiltration') { const hi = height(-60, 0, state.progress, state.conditions), mid = (hi - 42) / 2; return { position: [-60, mid + 15, Math.max(380, (hi + 92) * 1.8)], target: [-60, mid, 0] } } if (id === 'cave' || id === 'water-table') return { position: [0, 25, 340], target: [0, -16, 0] }; if (['river', 'stalactite', 'stalagmite', 'column', 'flowstone'].includes(id)) return { position: [a[0], a[1] + (id === 'stalactite' ? -8 : 10), id === 'river' ? 210 : 105], target: a };
    return { position: [a[0] + 105, a[1] + 65, a[2] + 135], target: a }
  }
  return { root, isOccluding, pick: [terrain.mesh, naturalBridge.mesh], ground: (x, z) => Math.max(naturalBridge.upperSurface(x, z), detailedGround(x, z)), anchor, shot, available: featureAvailable, update, dispose() { clearTimeout(geometryTimer); naturalBridge.dispose(); surfaceGeology.dispose(); surfaceWater.dispose(); forest.dispose(); landUse.dispose(); sectionBlock.dispose(); stream.dispose(); terrain.dispose(); karren.dispose(); stoneForest.dispose(); rain.dispose(); cave.dispose(); pit.dispose(); hydrology.dispose(); shaftG.dispose(); shaftM.dispose(); mats.dispose() } }
}
