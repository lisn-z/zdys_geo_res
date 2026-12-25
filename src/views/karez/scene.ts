import * as T from 'three'
import type { WaterPin, WaterScene, WaterState, XYZ } from '@/components/common/landform-lab/water-types'
import { type Sides, terrain, ground, wildGround, streamX, meltSurface } from './terrain'
import { journeyLayer, journeyPins, journeyPoint, tracing } from './journey'
import { excavation, worksPins, worksPose } from './excavation'
import { landmarks } from './landmarks'
import { section } from './section'
import { waterways } from './water'
import { ease } from './drawing'
import { bed, flow, waterTable, collectionLength, seepageX, seepageY } from './hydraulics'

type Camera = { eye: XYZ; target: XYZ }
const closeUps: Camera[] = [
  {eye:[-34,34,58], target:[-46,19,-6]},
  {eye:[-15,24,31], target:[-20,9,0]},
  {eye:[-15,6.9,28], target:[-20,3.1,0]},
  {eye:[41,10.6,24], target:[25,1,-1]},
  {eye:[51,29,24], target:[44,1,-9]},
]
function pose(s: WaterState): Camera {
  if (s.excavation!==undefined) return worksPose(s.stage)
  if (tracing(s)) return { eye:[-3,28,154], target:[-3,8,-2] }
  if (s.view === 2) return closeUps[s.stage]!
  if (s.view === 1) return { eye:[7,144,39], target:[0,9,-13] }
  return { eye:[2,58,153], target:[-1,11,-6] }
}

function naturalPins(s: WaterState): WaterPin[] {
  const x = s.view === 2 && s.stage === 3 ? 22 : s.view === 2 && s.stage === 0 ? -43 : -20
  const seep: WaterPin = { name:'山前入渗',stage:0,at:[-44,ground(-44,0),0],dx:34,dy:-42 }
  const level: WaterPin = { name:'天然地下水位',stage:2,at:[x,waterTable(x,s.source),.03],dy:40 }
  const sand: WaterPin = { name:'干旱地表',stage:4,at:[41,wildGround(41,-6),-6],dx:-12,dy:-35 }
  if (s.view === 1) return [seep,sand]
  const water = s.detail ? [level] : []
  if (s.view === 0) return [seep,...water,sand]
  if (s.stage === 0) return [seep,...water]
  if (s.stage === 4) return [sand]
  if (s.stage === 1 || s.stage === 3) return [{...sand,at:[x,wildGround(x,0),0]},...water]
  return water
}

function pins(s: WaterState): WaterPin[] {
  if (s.excavation!==undefined) return worksPins(s.excavation)
  if (tracing(s)) return journeyPins(s)
  if (!s.built) return naturalPins(s)
  const shaft: WaterPin = { name:'竖井', at:[-20,ground(-20,0)+.85,0], stage:1, dy:-44 }
  const snow: WaterPin = { name:'冰雪融水',at:[streamX(-13),meltSurface(-13),-13], stage:0, dx:48, dy:-43 }
  const canal: WaterPin = { name:'明渠',at:[30.3,.5,-.5], stage:3, dx:-8, dy:-47 }
  const pond: WaterPin = { name:'涝坝',at:[42,.2,-6], stage:4, dx:-14, dy:-49 }
  const outlet: WaterPin = { name:'出水口',at:[24,1,0], stage:3, dx:12, dy:38 }
  const drain: WaterPin = { name:'暗渠',at:[-8,bed(-8,s.condition)+.45,.03],stage:2,dy:38 }
  const field: WaterPin = { name:'葡萄园',at:[53,1,-16],stage:4,dy:-39 }
  const gw: WaterPin = { name:'地下水位线',at:[-39,waterTable(-39,s.source),.03],stage:0,dy:42 }
  if (s.view === 1) return [snow,shaft,canal,pond,field]
  if (s.view === 0) return [snow,shaft,drain,outlet,pond,...(s.detail ? [gw] : [])]
  switch (s.stage) {
    case 0: return [snow,{name:'山前下渗',at:[-43,16,.03],stage:0,dx:42,dy:-15},
      ...(s.detail ? [{ ...gw,at:[-44,waterTable(-44,s.source),.03] as XYZ,dy:30 }] : [])]
    case 1: return [shaft,
      {name:'井口土圈',at:[-27,ground(-27,0)+.7,0],stage:1,dx:-6,dy:-37},
      {name:'井底接暗渠',at:[-20,bed(-20,s.condition)+1,.02],stage:2,dx:45,dy:30}]
    case 2: {
      const length = collectionLength(flow(s.source,s.condition).head)
      const wet = length > 0
      // 跟随镜头中央附近的一条实际入流轨迹，固定引线在该轨迹上。
      const x = wet ? seepageX(length,2,.73) : -26.5
      const y = wet ? seepageY(x,s.condition,.73) : waterTable(x,s.source)
      return [
        { ...drain,name:wet ? '暗渠水流' : '暗渠断流',at:[-17,bed(-17,s.condition)+.45,.03] },
        { ...shaft,at:[-20,8.4,0],dx:38,dy:-20 },
        ...(s.detail ? [{ ...gw, stage:wet ? 2 : 0, name: wet ? '地下水渗入' : '地下水位线',
            at:[x,y,.036] as XYZ,dx:10,dy:35 }] : []),
      ]
    }
    case 3: return [outlet,canal,{...drain,at:[18,bed(18,s.condition)+.4,0]}]
    default: return [pond,field,canal]
  }
}

// 仅前半块与镜头同步淡入淡出。井壁、明渠两侧共用坐标，始终保持同高。
function sectionReveal(cover: T.Group) {
  const reveal = { value: 0 }
  const materials = new Map<T.Material,T.Material>()
  cover.traverse(o => {
    if (!(o instanceof T.Mesh)) return
    const original: T.Material = o.material
    let mat = materials.get(original)
    if (!mat) {
      mat = original.clone()
      mat.transparent = true
      mat.forceSinglePass = true
      if (mat instanceof T.ShaderMaterial && original instanceof T.ShaderMaterial) {
        // 保留水纹时间等共享参数，只分离近侧的显示比例。
        mat.uniforms = { ...original.uniforms, reveal }
      }
      materials.set(original,mat)
    }
    o.material = mat
  })
  let closing = -1
  return (view: number,dt: number,excavating: boolean) => {
    const to = Number(view === 1)
    const delta = Math.min(Math.abs(to-closing),dt/.37)
    closing = closing < 0 || excavating ? to : closing + Math.sign(to-closing) * delta
    const amount = ease(0,1,closing)
    cover.visible = amount > .0001
    reveal.value = amount
    materials.forEach((mat,original) => { mat.opacity = original.opacity * amount })
    return 1-amount
  }
}

export function createScene(): WaterScene {
  const root = new T.Group(), cover = new T.Group()
  const common: Sides = [root,cover]
  const built: Sides = [new T.Group(),new T.Group()]
  const wild: Sides = [new T.Group(),new T.Group()]
  root.add(cover,built[0],wild[0])
  cover.add(built[1],wild[1])
  const downstream:Sides=[new T.Group(),new T.Group()]
  root.add(...downstream)
  terrain(common,built,wild,downstream)
  landmarks(common,built,wild)
  const changeGrade = section(built[0],built[1],wild[0])
  const run = waterways(root,cover)
  const journey = journeyLayer(root)
  const works=excavation(root,built[0],downstream)
  const reveal = sectionReveal(cover)
  return {
    root, pose, pins, sky:'#cbe6ee', fog:[185,315], polar:1.51,
    cameraBounds(s){
      // 纵剖面只从开口一侧观察，施工与示踪时保留横向跟随所需的视野。
      if(tracing(s)||s.excavation!==undefined)
        return {minDistance:6,maxDistance:190,minElevation:.07,maxElevation:.64,maxAzimuth:.74}
      if(s.view===1)return {minDistance:34,maxDistance:185,minElevation:.7}
      return {minDistance:10,maxDistance:s.view===2?102:185,minElevation:.12,maxElevation:1.24,maxAzimuth:.94}
    },
    trackX(s){
      if(tracing(s))return journeyPoint(s,s.journey)[0]
      return undefined
    },
    tracePath(s) {
      if (s.excavation!==undefined) return []
      // 每个步骤固定取样，避免标签追着水滴来回跳动。
      return Array.from({length:9},(_,i)=>journeyPoint(s,(s.stage+i/8)/5))
    },
    frame(s,time,dt) {
      const exposed = reveal(s.view,dt,s.excavation!==undefined)
      built[0].visible = built[1].visible = s.built
      wild[0].visible = wild[1].visible = !s.built
      works(s)
      changeGrade(s)
      run(s,time,exposed,dt)
      journey(s)
      // 即使动画暂停时用户打断飞行，也要等近侧地层完全打开或合上。
      return exposed>0&&exposed<1
    },
  }
}
