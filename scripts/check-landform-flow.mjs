// node scripts/check-landform-flow.mjs
// Exercise production channel geometry and animation clocks without a WebGL context.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const source = fileURLToPath(new URL('../src/', import.meta.url))
const bundle = buildSync({
  stdin: { resolveDir: source, contents: `
    export * as THREE from 'three'
    export { createBasin } from './views/river-landforms/basin'
    export { createTransport } from './views/river-landforms/river-water-transport'
    export { waterways, conditions } from './views/river-landforms/basin-channels'
    export { movingHead } from './views/river-landforms/contract'
    export { createHeadcut } from './views/river-landforms/headcut'
    export { createMelt } from './views/river-landforms/melt'
    export { createRiverNetwork } from './views/danxia-landform/river-network'
    export { createSedimentTransport } from './views/danxia-landform/sediment-transport'
    export { DEFAULTS as danxia } from './views/danxia-landform/model'
    export { addEffects } from './views/loess-landform/effects'
    export { damFlood } from './views/loess-landform/dam'
    export { streams } from './views/loess-landform/drainage'
    export { defaults } from './views/loess-landform/contract'
    export { createGenesisEffects } from './views/yardang-landform/genesis-effects'
    export { formationTimeline } from './views/yardang-landform/timeline'
    export { infiltrationPaths, dissolvedTransportPoint } from './views/karst-evolution/hydrology'
    export { waterLevel, groundwaterLevel, RIVER_END } from './views/karst-evolution/model'
    export { center, evolution } from './views/glacial-landform/model'
    export { createAlpinePaint } from './views/glacial-landform/alpine-paint'
    export { transportedDebris } from './views/glacial-landform/debris'
    export { createSedimentParticles } from './views/yellow-river-perched-channel/sediment-particles'
    export { createOverflowWater } from './views/yellow-river-perched-channel/overflow-water'
  ` },
  alias: { '@': source }, platform: 'node', format: 'esm', bundle: true, write: false,
})
const { THREE, waterways, conditions, movingHead, createBasin, createTransport,
  createHeadcut, createMelt, createRiverNetwork, addEffects, damFlood, streams,
  defaults, createGenesisEffects, formationTimeline, createSedimentTransport, danxia,
  infiltrationPaths, dissolvedTransportPoint, waterLevel, groundwaterLevel, RIVER_END,
  center, evolution, createAlpinePaint, transportedDebris, createSedimentParticles, createOverflowWater,
} = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

// All arms including the disappearing upper reach and the meander cutoff.
const cases = ['overview','valley','falls','capture','fan','terrace','bend','flood','delta','braid','plain']
let scenarios = 0
const worst = {}
for (const id of cases) for (const level of [0,1,2]) {
  for (const slope of id === 'capture' ? [0,1,2] : [1]) {
    for (let i = 0; i <= 100; i++) {
      const network = waterways(conditions({ id, level, slope, p: i / 100 }), {})
      for (const ch of network) {
        let length = 0
        for (let j = 1; j < ch.points.length; j++) {
          const a = ch.points[j-1], b = ch.points[j]
          assert.ok(b.flow >= 0 && Number.isFinite(b.y))
          if (b.y-a.y > (worst[ch.id]?.rise ?? 1e-6)) {
            worst[ch.id]={rise:b.y-a.y,id,level,slope,i,j,x:a.x,z:a.z,y:a.y}
          }
          length += Math.hypot(b.x-a.x, b.z-a.z)
        }
        if (movingHead(ch.id)) assert.ok(length < 51, 'Capture reach exceeds the transport window')
      }
      scenarios++
    }
  }
}
assert.deepEqual(worst, {}, 'Water must not climb along a channel')
console.log('Downstream profiles passed across '+scenarios+' scenarios')

const dt = 1/30
const basin = createBasin(135,152)
const scenario = { id:'capture', level:1, p:.22 }
basin.update(scenario)
// Watch the same downstream reach while the head retreats or the slider seeks.
const transport = createTransport(basin)
function captureSamples(p, t) {
  scenario.p = p
  basin.update(scenario)
  transport.refresh(scenario)
  transport.update(t,true,true)
  const samples = []
  for (const {geometry} of transport.group.children) {
    const pos = geometry.attributes.position
    const end = geometry.index ? geometry.drawRange.count / 48 * 18 : geometry.drawRange.count
    const selected = []
    for (let i = 0; i < end; i+=geometry.index ? 18 : 1) {
      const x = pos.getX(i), z = pos.getZ(i)
      if (x>-21 && x<-9 && z>-22 && z<-17) selected.push(x)
    }
    samples.push(selected.sort((a,b)=>a-b))
  }
  const iz=Math.round((-20.38+58)*basin.nz/114), ix=Math.round((-14.13+56)*basin.nx/112)
  return [...samples,[basin.gridTime[iz*(basin.nx+1)+ix]]]
}
const reference = captureSamples(0,0)
for (const p of [.11,.44,.59,.24,0]) {
  const samples = captureSamples(p,0)
  samples.forEach((xs,j)=>{
    assert.ok(xs.length)
    assert.equal(xs.length,reference[j].length)
    xs.forEach((x,k)=>assert.ok(Math.abs(x-reference[j][k])<1e-4))
  })
}
const forward = captureSamples(.23,dt)
for (let j=0;j<2;j++) {
  forward[j].forEach((x,k)=>assert.ok(x > reference[j][k], 'Expected positive x motion at the capture outlet'))
}
transport.dispose()
const melt = createMelt(basin)
const runoff = new THREE.Vector4()
const head = createHeadcut(basin,new THREE.Vector4(),runoff)
const network = createRiverNetwork(new THREE.BufferGeometry(),new THREE.Plane())
const shader = {uniforms:{},vertexShader:'',fragmentShader:''}
network.mesh.material.onBeforeCompile(shader)
const loess = new THREE.Scene()
const effects = addEffects(loess,()=>0,streams)
const flood = damFlood(loess,()=>0)
const loessTime = loess.children.map(o=>o.material?.uniforms?.time).filter(Boolean)
assert.ok(loessTime.length >= 3)
const clocks = [melt.group.children[0].material.uniforms.clock, shader.uniforms.waterClock, ...loessTime]
let prev = clocks.map(()=>0), prevRun = 0
for (let i=1;i<=180;i++) {
  const level = i%3
  melt.update(dt, [1,.62,.16][level])
  head.update(.22,dt,level,1,level)
  network.update({progress:.83,conditions:{rain:level}},i*dt)
  const m = {...defaults, effects:true, human:true, rain:level, cover:2-level, p:.34}
  effects(m,i*dt,dt)
  flood({...m,p:[.93,.92,.91][level]},dt)
  assert.ok(runoff.z > prevRun && runoff.z-prevRun < .12)
  prevRun = runoff.z
  clocks.forEach(({value},j)=>{
    assert.ok(value > prev[j] && value-prev[j] < .24, 'clock '+j+' jumped from '+prev[j]+' to '+value)
    prev[j] = value
  })
}
melt.dispose()
head.dispose()
network.dispose()

const load = createSedimentTransport()
const [moving,bed] = load.root.children
const sand = (progress,time)=>{
  load.update({progress,conditions:danxia},()=>0,time)
  return Array.from({length:moving.count},(_,i)=>moving.instanceMatrix.array[16*i+14])
}
const deposited = sand(.16,4)
const count = bed.count
assert.deepEqual(sand(.07,4),deposited)
assert.ok(bed.count<count)
const moved = sand(.07,4+dt)
assert.ok(moved.filter((z,i)=>z>deposited[i]).length>300)
load.dispose()

const genesis = createGenesisEffects(()=>0)
const particles = genesis.root.children.find(o=>o.isPoints).geometry.attributes.position.array
const riverClock = genesis.root.getObjectByName('river-delivering-sediment-to-lake').material.uniforms.uTime
const stage = p=>formationTimeline(p)
const config = {runoff:1}
genesis.update(stage(.12),12,12,config,true)
const start = particles.slice()
genesis.update(stage(.26),0,.05,config,true)
genesis.update(stage(.14),0,.05,config,true)
for (let k=0;k<1200;k++) {
  assert.equal(particles[k*3],start[k*3])
  assert.equal(particles[k*3+2],start[k*3+2])
}
assert.equal(riverClock.value,12)
genesis.dispose()
console.log('Flow clocks, moving outlets and paused seeking passed')

for (const water of [0,1,2]) for (const co2 of [0,1]) for (const rock of [0,1]) {
  const c = {water, co2, rock}
  for (let i=0; i<=20; i++) {
    const p=i/20
    const s={conditions:c, progress:p}
    for (const route of infiltrationPaths(s)) {
      for (let k=1;k<route.length;k++) assert.ok(route[k][1]<=route[k-1][1], 'Uphill infiltration')
      const from=dissolvedTransportPoint(s,route,.74), to=dissolvedTransportPoint(s,route,.98)
      assert.ok(to[0]>from[0] && to[1]<from[1])
    }
    assert.ok(groundwaterLevel(-100,p,c)>groundwaterLevel(100,p,c))
  }
}
for (let x=225; x<RIVER_END; x+=25) assert.ok(waterLevel(x)>waterLevel(x+25))

const {rock,ice}=createAlpinePaint({},'','')
assert.match(ice.fragmentShader,/mouth\+dot\(p-outlet,v\)/)
const smooth=(a,b,x)=>THREE.MathUtils.smoothstep(x,a,b)
for (const [x,z,mouth] of [[-1160,-2380,-1360],[1130,-3320,-2090]]) {
  const dx=center(mouth)-x, dz=mouth-z, length=Math.hypot(dx,dz)
  let previous=-Infinity
  for(let i=0;i<=200;i++){
    const f=i/200, px=x+f*dx, pz=z+f*dz
    const w=smooth(260,530,Math.abs(px-center(pz)))*(1-smooth(-1850,-1270,pz-Math.min(0,mouth+1360)))
    const along=THREE.MathUtils.lerp(pz,mouth+(f-1)*length,w)
    assert.ok(along>previous,'Reversed ice texture at confluence')
    previous=along
  }
}
rock.dispose(); ice.dispose()
let visible=0
for(let j=0;j<60;j++) for(let i=0;i<84;i++){
  const a=transportedDebris(i,j*dt,evolution(.7+j*.005))
  const b=transportedDebris(i,(j+1)*dt,evolution(.705+j*.005))
  if(a?.scale>0 && b?.scale>0) {assert.ok(b.z>a.z); visible++}
}
assert.ok(visible>100)

const yellow=createSedimentParticles()
const carried=yellow.root.children[0].instanceMatrix.array
const startZ=Array.from({length:72},(_,i)=>carried[i*16+14])
yellow.update(dt,.9,true,true)
yellow.update(2*dt,.1,true,true)
for(let i=0;i<72;i++) {
  const delta=carried[i*16+14]-startZ[i]
  assert.ok(delta>0 || delta < -30)
}
yellow.dispose()
const sourceMaterial={water:new THREE.MeshPhysicalMaterial(),waterEdge:new THREE.MeshStandardMaterial()}
const floodplain=createOverflowWater(sourceMaterial)
const compiled={uniforms:{},fragmentShader:'#include <normal_fragment_maps>',vertexShader:''}
floodplain.root.children[0].material.onBeforeCompile(compiled)
assert.match(compiled.fragmentShader,/vec2\(0\.,\.036\)/)
assert.match(compiled.fragmentShader,/floodUv-flow\*\(phase/)
floodplain.dispose()
sourceMaterial.water.dispose(); sourceMaterial.waterEdge.dispose()
console.log('Karst water, glacial transport and Yellow River sediment passed')
