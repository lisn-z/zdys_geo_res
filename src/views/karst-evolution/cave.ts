import * as THREE from 'three'
import { createCaveWater } from './cave-water'
import { CAVE_SITES, createCaveSupport } from './cave-support'
import { calciteGeometry, calciteCurtain, depositAnchor } from './calcite'
import { infiltrationPaths, jointAperture, sectionProfile } from './hydrology'
import { cutFace, conduitX, conduitPoint, waterSection } from './conduit'
import { createSpring } from './spring'
import { hash, smooth } from '@/components/common/landform-lab/math'
import { dissolution, pitCollapse, caveCeiling, caveFloor, caveSize, cavePoint, caveBounds, deposition, height, groundwaterLevel } from './model'
import type { State, Vec3 } from '@/components/common/landform-lab/types'
export function createCave(stone: THREE.MeshStandardMaterial, waterMaterial: THREE.MeshStandardMaterial) {
   const root = new THREE.Group(), passage = new THREE.Group(), sectionMaterial = stone.clone(); sectionMaterial.onBeforeCompile = stone.onBeforeCompile; sectionMaterial.side = THREE.DoubleSide; sectionMaterial.color.set('#a5ac9d'); const innerMaterial = stone.clone(); innerMaterial.onBeforeCompile = stone.onBeforeCompile; innerMaterial.side = THREE.DoubleSide; innerMaterial.color.set('#92998b')
   const pitOpening = { value: 0 }, shaftRadius = { value: 0 }; innerMaterial.onBeforeCompile = (sh, r) => { stone.onBeforeCompile(sh, r); sh.uniforms.shaftRadius = shaftRadius; sh.uniforms.cavePitOpen = pitOpening; sh.fragmentShader = 'uniform float shaftRadius;uniform float cavePitOpen;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nvec2 pitP=labWorld.xz-vec2(80.,0.);float pitA=atan(pitP.y,pitP.x);float pitR=58.*(1.+.10*sin(2.*pitA)+.035*sin(5.*pitA)+.02*sin(9.*pitA));if(length(labWorld.xz-vec2(-60.,0.))<shaftRadius&&labWorld.y> -41.5+shaftRadius*3.)discard;if(cavePitOpen>.5&&length(pitP)<pitR)discard;') }; innerMaterial.customProgramCacheKey = () => 'karst-connected-cave-lining';
   const jointUniform = { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }
   const jointWidth = { value: .12 }, jointWet = { value: 0 }
   sectionMaterial.customProgramCacheKey = () => 'karst-cut-joints-v2'
   sectionMaterial.onBeforeCompile = (sh, r) => {
      stone.onBeforeCompile(sh, r)
      sh.uniforms.kJoints = jointUniform
      sh.uniforms.kJointWidth = jointWidth
      sh.uniforms.kJointWet = jointWet
      // Cross-section only. Colour dissolved seams on the cut rock. Avoid
      // overlay strips, which made a dry joint look like a blue pipe.
      sh.fragmentShader = 'uniform vec4 kJoints[12];uniform float kJointWidth,kJointWet;\n' +
         sh.fragmentShader.replace('#include <alphamap_fragment>', `
    vec2 xy=labWorld.xy;
    float nearest=1.e6;
    if(xy.x> -136. && xy.x< -15.){
     for(int i=0;i<12;i++){
      vec2 a=kJoints[i].xy,segment=kJoints[i].zw-a;
      float t=clamp(dot(xy-a,segment)/max(.001,dot(segment,segment)),0.,1.);
      vec2 delta=xy-a-segment*t;
      nearest=min(nearest,dot(delta,delta));
     }
    }
    float fleck=texture2D(labNoise,xy*.00165).r;
    float width=kJointWidth*(.38+.36*fleck+.26*seams)*mix(.55,1.,kJointWet);
    float dist=sqrt(nearest);
    float edge=max(.09,fwidth(xy.x)*.75);
    float dark=1.-smoothstep(.5*width,width+edge,dist);
    float flow=(1.-smoothstep(.12*width,.62*width+edge,dist))*kJointWet;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.060,.065),dark*.93);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.44,.55),flow);
    grain-=dark*.23;
    #include <alphamap_fragment>`)
   }
   const face = new THREE.Mesh(new THREE.BufferGeometry(), sectionMaterial), inside = new THREE.Mesh(new THREE.BufferGeometry(), innerMaterial); face.position.z = .06; root.add(face); const endCaps = new THREE.Mesh(new THREE.BufferGeometry(), innerMaterial), frontInside = new THREE.Mesh(inside.geometry, innerMaterial), frontCaps = new THREE.Mesh(endCaps.geometry, innerMaterial); frontInside.scale.z = frontCaps.scale.z = -1; passage.add(inside, endCaps, frontInside, frontCaps)
   const lights = [[-52, -7, 15, '#ffd298', 4800, 150], [54, -13, 9, '#ffe3ad', 3800, 140], [-100, -23, -4, '#c2a1e6', 1000, 90], [116, -29, -3, '#87cfcc', 1300, 100]] as const
   for (const [x, y, z, color, intensity, distance] of lights) { const light = new THREE.PointLight(color, intensity, distance, 2); light.position.set(x, y, z); root.add(light) }
   // Calcite deposits are a separate mineral material, never the grey host-rock shader.
   const depositMat = new THREE.MeshPhysicalMaterial({ color: '#ebe6d8', roughness: .48, metalness: 0, clearcoat: .14, clearcoatRoughness: .27 })
   depositMat.onBeforeCompile = sh => { sh.vertexShader = 'varying vec3 calciteP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncalciteP=position;'); sh.fragmentShader = 'varying vec3 calciteP;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat vein=sin(calciteP.x*18.+calciteP.z*13.+sin(calciteP.y*4.));float trace=smoothstep(.32,1.,sin(calciteP.y*24.+vein*.8));diffuseColor.rgb*=mix(vec3(1.,.99,.96),vec3(.78,.67,.5),.20*trace+.06*vein);'); }; depositMat.customProgramCacheKey = () => 'karst-fluted-calcite'
   const sites = CAVE_SITES.map((site, i) => ({
      ...site, floor: 0, ceiling: 0, landing: 0,
      down: new THREE.Mesh(calciteGeometry(false, site.column, i), depositMat),
      up: new THREE.Mesh(calciteGeometry(true, site.column, i), depositMat)
   }))
   sites.forEach(s => root.add(s.down, s.up))
   const anchors: Record<string, Vec3> = {}
   const water = createCaveWater(waterMaterial); const spring = createSpring(innerMaterial, waterMaterial), springOpen = { value: 0 }; passage.add(water.root, spring.root);
   const curtainMat = depositMat.clone()
   curtainMat.side = THREE.DoubleSide; curtainMat.onBeforeCompile = depositMat.onBeforeCompile
   curtainMat.customProgramCacheKey = () => 'karst-pleated-curtain'
   const flow = new THREE.Mesh(new THREE.BufferGeometry(), curtainMat)
   flow.name = 'Pleated calcite drapery'; root.add(flow)
   const dropPos = new Float32Array(70 * 3), dropG = new THREE.BufferGeometry(); dropG.setAttribute('position', new THREE.BufferAttribute(dropPos, 3)); const dropMat = new THREE.PointsMaterial({ color: '#bde2dc', size: .65, transparent: true, opacity: .7, depthWrite: false }), drops = new THREE.Points(dropG, dropMat); drops.frustumCulled = false; root.add(drops); dropMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat dist=length(gl_PointCoord-vec2(.5));if(dist>.5)discard;diffuseColor.a*=1.-smoothstep(.2,.5,dist);') }
   // A few enlarged CO₂ symbols disperse into the air beside active drip tips.
   // They never appear in the early flooded cavity or at joined columns.
   const gasG = new THREE.SphereGeometry(.34, 6, 4), gasM = new THREE.MeshBasicMaterial({ color: '#dda657', transparent: true, opacity: .72, depthWrite: false }), gas = new THREE.InstancedMesh(gasG, gasM, 54), gasAtom = new THREE.Object3D(); gas.name = 'calcite-drip-co2-release-symbols'; gas.frustumCulled = false; root.add(gas)
   let last = '', lastTime = -1, size = 1, growth = 1, current: State, lastSection: boolean | null = null
   function replace(mesh: THREE.Mesh, g: THREE.BufferGeometry) { mesh.geometry.dispose(); mesh.geometry = g }
   function build(s: State) {
      size = caveSize(s.progress, s.conditions); growth = deposition(s.progress, s.conditions); const routes = infiltrationPaths(s); let k = 0; routes.forEach(r => { for (let i = 0; i < r.length - 1; i++) { const a = r[i]!, b = r[i + 1]!; jointUniform.value[k++]!.set(a[0], a[1], b[0], b[1]) } }); jointWidth.value = jointAperture(s)
      // The cut face has a real opening; the back half of the cave remains visible behind it.
      shaftRadius.value = size * 2.6
      if (s.section) {
         const verts = cutFace(s, size, sectionProfile(s)), cutG = new THREE.BufferGeometry()
         cutG.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); cutG.computeVertexNormals(); replace(face, cutG)
      }
      const pos: number[] = [], ix: number[] = []
      for (let i = 0; i < conduitX.length; i++) {
         const x = conduitX[i]!
         for (let j = 0; j <= 40; j++) {
            pos.push(...conduitPoint(x, j / 40 * Math.PI, size))
            if (i + 1 < conduitX.length && j < 40) { const k = i * 41 + j; ix.push(k, k + 41, k + 1, k + 1, k + 41, k + 42) }
         }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); replace(inside, g); frontInside.geometry = g
      // Only the upstream end is blind. The downstream section continues to the spring.
      const caps: number[] = [], x = -120, mid = (caveFloor(x) + caveCeiling(x, size)) / 2
      for (let j = 0; j < 40; j++)caps.push(x, mid, 0, ...cavePoint(x, j / 40 * Math.PI, size), ...cavePoint(x, (j + 1) / 40 * Math.PI, size))
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(caps, 3)); cg.computeVertexNormals(); replace(endCaps, cg); frontCaps.geometry = cg;
      if (!s.section) return
      flow.visible = growth > .03
      if (growth <= .005) {
         for (const site of sites) site.down.visible = site.up.visible = false
         return
      }
      const support = createCaveSupport(size), opening = pitCollapse(s.progress, s.conditions) > 0
      if (flow.visible) {
         const curtain = calciteCurtain(support, growth)
         replace(flow, curtain.geometry); anchors.flowstone = curtain.anchor
      }
      for (let i = 0; i < sites.length; i++) {
         const site = sites[i]!, column = site.column
         const dr = column ? (i === 6 ? 4.6 : 3.35) : i === 3 ? 4.1 : .68 + hash(i + 37) * 1.8
         const ur = column ? dr : i === 4 ? 3.85 : 1.05 + hash(i + 55) * 2.2
         const localGrowth = column ? growth : Math.pow(growth, .68 + hash(i + 33) * .53)
         const width = Math.sqrt(localGrowth)
         const bounds = support.footprint(site.x, site.z, Math.max(dr, ur) * 1.19, opening)
         // The opening replaces both the original roof and floor. Deposits within
         // its disturbed footprint are removed with the collapse, leaving the pit
         // banks and drainage corridor free of unsupported or teleported deposits.
         site.down.visible = site.up.visible = false
         if (!bounds) continue
         const { floor, ceiling } = bounds, center = support.bounds(site.x, site.z)!
         const gap = center.ceiling - center.floor, level = groundwaterLevel(site.x, s.progress, s.conditions)
         // Growth is measured from the exposed rock, independent of how far the
         // flared root has to extend into an inclined cave roof or floor.
         const dh = localGrowth * (column ? gap * .60 : Math.min(gap * .55, i === 3 ? 17.5 : 3.4 + hash(i + 20) * 13))
         const uh = localGrowth * (column ? gap * .40 : Math.min(gap * .35, i === 4 ? 11.2 : 2.3 + hash(i + 21) * 8))
         site.floor = floor; site.ceiling = ceiling; site.landing = Math.max(center.floor, level)
         site.down.position.set(site.x, center.ceiling - dh, site.z)
         site.down.scale.set(dr * width, ceiling - site.down.position.y, dr * width)
         site.up.position.set(site.x, floor, site.z)
         site.up.scale.set(ur * width, center.floor + uh - floor, ur * width)
         site.down.visible = true; site.up.visible = center.floor > level && (column || i === 4 || hash(i + 82) > .55)
         if (i === 3) anchors.stalactite = depositAnchor(site.down, .46 * dh / site.down.scale.y)
         if (i === 4) anchors.stalagmite = depositAnchor(site.up, 1 - .34 * uh / site.up.scale.y)
         if (i === 6) anchors.column = depositAnchor(site.down, .17)
      }
   }
   function update(s: State, t: number, force = false, ground?: (x: number, z: number) => number) {
      current = s
      water.tick(t, s.rain)
      const nextOpening = Number(pitCollapse(s.progress, s.conditions) > 0)
      const outlet = !s.section && dissolution(s.progress, s.conditions) >= .67 && Boolean(ground)
      const supportChanged = nextOpening !== pitOpening.value || s.section !== lastSection || outlet !== spring.root.visible
      jointWet.value = Number(s.rain)
      root.visible = s.section; passage.visible = s.section || nextOpening > 0 || s.focus === 'shaft' || outlet
      spring.root.visible = outlet; springOpen.value = Number(outlet)
      frontInside.visible = frontCaps.visible = !s.section
      const key = JSON.stringify([s.progress, s.conditions, s.section])
      if (passage.visible && (key !== last || supportChanged) && (force || supportChanged || !s.playing || t - lastTime > .20 || !last)) {
         if (s.section || size !== caveSize(s.progress, s.conditions) || !last) build(s)
         if (outlet && ground) spring.refresh(ground)
         water.update(s); last = key; lastTime = t
      }
      pitOpening.value = nextOpening; lastSection = s.section; inside.visible = endCaps.visible = size > .001
      drops.visible = size > .04 && s.rain
      if (root.visible && drops.visible) { const dripSites = sites.filter(site => site.down.visible); for (let i = 0; i < 70; i++) { let x: number, y: number, z: number; if (i < 35) { const q = (t * .14 + i / 35) % 1; if (q < .45) { x = -60; const hi = height(-60, 0, s.progress, s.conditions); y = hi - (hi - Math.min(caveCeiling(-60, size), groundwaterLevel(-60, s.progress, s.conditions))) * Math.pow(q / .45, 1.2); z = -.5 } else { x = -60 + (q - .45) / .55 * 245; y = Math.min(conduitPoint(x, 0, size)[1] - .10, groundwaterLevel(x, s.progress, s.conditions)) - .04; z = -.8 } } else { const site = dripSites[(i - 35) % Math.max(1, dripSites.length)]; if (!site) { dropPos.set([0, -1000, 0], i * 3); continue } const q = (t * .65 + hash(i)) % 1, hi = site.down.position.y, lo = site.up.visible ? Math.max(site.landing, site.up.position.y + site.up.scale.y) : site.landing; x = site.x; z = site.z; y = hi - (hi - lo) * q * q; if (growth < .001 || hi - lo < .2) y = -1000 } dropPos.set([x, y, z], i * 3) } dropG.getAttribute('position').needsUpdate = true }
      gas.visible = root.visible && s.rain && growth > .005
      if (gas.visible) {
         const active = sites.filter(site => site.down.visible && site.down.position.y - Math.max(site.up.position.y + site.up.scale.y, groundwaterLevel(site.x, s.progress, s.conditions)) > 1.4)
         for (let i = 0; i < 18; i++) {
            const site = active[i % Math.max(1, active.length)], q = (t * .22 + hash(i + 177)) % 1; let scale = 0, x = 0, y = 0, z = 0
            if (site) { x = site.x + (i % 2 ? 1 : -1) * (.7 + q * 2.4); z = site.z + .25; y = site.down.position.y - .55 + q * .18; const roof = Math.min(...[-.95, 0, .95].map(dx => caveBounds(x + dx, z, size).ceiling)); if (y < roof - .45 && y > groundwaterLevel(x, s.progress, s.conditions) + .5) scale = smooth(0, .12, q) * (1 - smooth(.55, 1, q)) }
            for (let a = 0; a < 3; a++) { gasAtom.position.set(x + (a - 1) * .58, y, z); gasAtom.scale.setScalar(scale * (a === 1 ? .76 : 1)); gasAtom.updateMatrix(); gas.setMatrixAt(i * 3 + a, gasAtom.matrix) }
         } gas.instanceMatrix.needsUpdate = true
      }
   }
   function anchor(id: string): Vec3 {
      if (id === 'infiltration') return [-60, (height(-60, 0, current.progress, current.conditions) + caveCeiling(-60, size)) / 2, 0]
      if (id === 'water-table') return [0, Math.min(caveCeiling(0, size), groundwaterLevel(0, current.progress, current.conditions)), 0]
      if (id === 'river') return [-60, waterSection(-60, size, current).level, 0]
      const point = anchors[id]
      // Process callouts may add their own offset. Never mutate a feature anchor.
      if (point) return [...point]
      return [0, (caveFloor(0) + caveCeiling(0, size)) / 2, -2]
   }
   return { root, passage, springOpen, update, anchor, dispose() { face.geometry.dispose(); inside.geometry.dispose(); endCaps.geometry.dispose(); sectionMaterial.dispose(); innerMaterial.dispose(); depositMat.dispose(); sites.forEach(s => { s.down.geometry.dispose(); s.up.geometry.dispose() }); spring.dispose(); water.dispose(); flow.geometry.dispose(); curtainMat.dispose(); dropG.dispose(); dropMat.dispose(); gasG.dispose(); gasM.dispose() } }
}
