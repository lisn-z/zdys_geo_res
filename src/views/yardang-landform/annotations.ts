import * as THREE from 'three'
import { exposure, teachingRidgePoint, prepareSite } from './formation'
import { CRACK_ANCHOR, initialCrackVisibility } from './initial-cracks'
import {formationTimeline,EARLY_CHANNELS,GENESIS_BASIN,sampleIncomingRiver} from './timeline'
import type { SceneState } from './types'

type Point = { x: number; y: number; z: number }
type Mark = { id: string; title: string; note: string; point: THREE.Vector3; color: string; local?: boolean }
type Stroke = { points: THREE.Vector3[]; color: string; arrow?: boolean }
export type AnnotationContext = {
  target: THREE.Vector3 | null
  weathering?: { point: THREE.Vector3; progress: number } | null
  runoff: { source: Point; middle: Point; outlet: Point; route: Point[]; raining: boolean; flowing: boolean } | null
  collapse: { origin: Point; foot: Point; falling: boolean; settled: boolean } | null
}
const GOLD = '#ffe2a0', ROCK = '#fff2d2', BLUE = '#a8e7ff', CORAL = '#ffc49f'
const SVG = 'http://www.w3.org/2000/svg'

// All anchors use the currently rendered triangles, including terrain tweens
// and the local erosion/collapse demos. Lines are teaching guides, not new rock.
export function annotationContent(state: SceneState, surface: (x: number, z: number) => number, context: AnnotationContext) {
  const marks: Mark[] = [], strokes: Stroke[] = []
  const point = (x: number, z: number, lift = 1) => new THREE.Vector3(x, surface(x, z) + lift, z)
  const ridge = (t: number, across = 0, lift = 1) => { const p = teachingRidgePoint(t, state.conditions.direction, across); return point(p.x, p.z, lift) }
  const add = (id: string, title: string, note: string, p: THREE.Vector3, color = ROCK) => marks.push({ id, title, note, point: p, color, local: Boolean(state.focus) })
  const a = state.conditions.direction * Math.PI / 180, wind = new THREE.Vector3(Math.sin(a), 0, Math.cos(a))
  const flow = state.conditions.direction === 0 ? '北风 · 吹向南' : state.conditions.direction === 45 ? '西北风 · 吹向东南' : '西风 · 吹向东'
  const e = exposure(state.progress, state.conditions)
  const phase=formationTimeline(state.progress)
  const riverWaterPoint=(t:number)=>{
    const r=sampleIncomingRiver(t),level=r.level-25*phase.drying*THREE.MathUtils.smoothstep(r.t,.25,.70)
    return level>surface(r.x,r.z)+.35?new THREE.Vector3(r.x,level+.4,r.z):null
  }

  if (state.focus === 'runoff') {
    const r = context.runoff
    if (!r || !state.conditions.runoff) return { marks, strokes }
    const source = point(r.source.x, r.source.z), middle = point(r.middle.x, r.middle.z), outlet = point(r.outlet.x, r.outlet.z)
    add('rain', r.raining ? '坡面汇流' : '径流消退', r.raining ? '降雨沿坡面汇流' : '雨停后径流逐渐减弱', source, BLUE)
    add('runoff', r.flowing ? '沟床冲刷' : '冲刷沟道', r.flowing ? '携带泥沙 · 沿低处流动' : '流水侵蚀留下形态', middle, BLUE)
    add('outlet', '坡脚沟道', r.flowing ? '泥沙随水向下游搬运' : '地表沟道仍然保留', outlet, BLUE)
    if (r.flowing) strokes.push({ points: r.route.filter((_, i) => i >= Math.floor(r.route.length * .48) && (i % 4 === 0 || i === r.route.length - 1)).map(p => point(p.x, p.z, .8)), color: BLUE, arrow: true })
    return { marks, strokes }
  }
  if (state.focus === 'collapse') {
    const c = context.collapse
    if (!c || !state.conditions.collapse) return { marks, strokes }
    const origin = point(c.origin.x, c.origin.z), foot = new THREE.Vector3(c.foot.x, Math.max(c.foot.y, surface(c.foot.x, c.foot.z)) + .8, c.foot.z)
    add('breakaway', c.settled ? '剥落缺口' : '陡壁失稳', '侵蚀形成临空面后才可能崩塌', origin, CORAL)
    add('talus', c.settled ? '崖脚堆积' : '岩块下落', c.settled ? '岩块受到地表支撑' : '下坠、碰撞与翻滚', foot, CORAL)
    if (!c.settled) strokes.push({ points: [origin, foot], color: CORAL, arrow: true })
    return { marks, strokes }
  }
  if (state.focus === 'weathering') {
    if (context.weathering && state.conditions.weathering) {
      const { point, progress } = context.weathering
      const title = progress < .09 ? '细裂隙' : progress < .34 ? '裂隙延伸' : progress < .7 ? '裂隙分叉' : '岩片松动'
      add('weathering', title, '反复胀缩使裂隙扩展，松动的岩片仍留在原处', point, CORAL)
    }
    return { marks, strokes }
  }
  if (state.focus === 'wind' && context.target) {
    const target = context.target, start = target.clone().addScaledVector(wind, -25), end = target.clone().addScaledVector(wind, 25)
    const height = Math.max(surface(start.x, start.z), surface(target.x, target.z), surface(end.x, end.z)) + 4
    start.y = end.y = height
    if (state.windVisible && state.conditions.wind > 0) {
      add('wind', '主导风向', flow, start, GOLD)
      add('abrasion', '含沙气流', '沙粒撞击裸露岩面，产生磨蚀', point(target.x, target.z, 1.8), GOLD)
      strokes.push({ points: [start, end], color: GOLD, arrow: true })
    }
    return { marks, strokes }
  }

  if(phase.stage===0){
    const river=riverWaterPoint(.35),mouth=sampleIncomingRiver(.82)
    if(river)add('incoming-river','入湖河流','河水把细砂和黏土带入湖盆',river,BLUE)
    if(phase.waterLevel>surface(mouth.x,mouth.z)+.6){
      const water=new THREE.Vector3(mouth.x,phase.waterLevel+.4,mouth.z),bed=point(mouth.x,mouth.z,.5)
      add('deposition','河口沉降','水流减缓，泥沙扩散并逐渐沉降',water,GOLD)
      strokes.push({points:[new THREE.Vector3(mouth.x,phase.waterLevel-.7,mouth.z),bed],color:GOLD,arrow:true})
    }
    // The lake label uses open water east of the plume, not the same sediment anchor.
    for(const [u,v] of [[.28,.10],[.36,.20],[.30,-.05],[.15,.30]]){
      const x=GENESIS_BASIN.x+GENESIS_BASIN.rx*u!,z=GENESIS_BASIN.z+GENESIS_BASIN.rz*v!
      if(surface(x,z)<phase.waterLevel-.6){add('lake','湖泊','河水汇入湖盆，细颗粒逐层累积',new THREE.Vector3(x,phase.waterLevel+.4,z),BLUE);break}
    }
    return {marks,strokes}
  }
  if(phase.stage===1){
    const river=riverWaterPoint(.35)
    if(river&&phase.drying>.04&&phase.drying<.55)add('weakening-river','来水减少','入湖水量减少，湖泊补给减弱',river,BLUE)
    const x=GENESIS_BASIN.x-GENESIS_BASIN.rx*.07,z=GENESIS_BASIN.z-GENESIS_BASIN.rz*.01,bed=surface(x,z)
    if(bed<phase.waterLevel-.35)add('falling-water','水位下降','河流补给减弱，湖底逐渐出露',new THREE.Vector3(x,phase.waterLevel+.4,z),BLUE)
    else if(bed>phase.waterLevel+.1)add('exposed-bed','地表干燥','湖水退去后，沉积物逐渐失水',new THREE.Vector3(x,bed+.4,z),ROCK)
    else add('retreating-shore','退水岸线','浅水覆盖变薄，岸边逐渐出露',new THREE.Vector3(x,Math.max(bed,phase.waterLevel)+.4,z),BLUE)
    if(phase.cracks>.03&&surface(CRACK_ANCHOR.x,CRACK_ANCHOR.z)>phase.waterLevel+.2){add('joint','干缩裂隙','沉积物失水收缩，细缝与分支扩展',point(CRACK_ANCHOR.x,CRACK_ANCHOR.z,.25),CORAL);marks[marks.length-1]!.local=true}
    return {marks,strokes}
  }
  if(phase.stage===2){
    const route=EARLY_CHANNELS[0]!
    add('initial-gully',state.conditions.runoff?'裂隙汇流':'径流关闭',state.conditions.runoff?'沿低处冲刷，初沟逐渐加深':'当前不发生降雨冲刷',point(-50,-71,.5),BLUE)
    add('initial-tableland','沟间台地','流水初步分割沉积台地',point(-100,-40),ROCK)
    if(state.conditions.runoff&&phase.runoff>.02)strokes.push({points:route.slice(8).map(p=>point(p[0],p[1],.5)),color:BLUE,arrow:true})
    return {marks,strokes}
  }
  if(phase.stage===4&&context.collapse){
    const c=context.collapse,finished=state.progress>=.999,origin=point(c.origin.x,c.origin.z),foot=new THREE.Vector3(c.foot.x,Math.max(c.foot.y,surface(c.foot.x,c.foot.z))+.5,c.foot.z)
    add('thermal',c.settled||finished?'剥落缺口':c.falling?'重力崩落':'岩块松动',finished?'局部崩塌改变陡壁形态':c.falling?'下坠、碰撞与翻滚':'温差风化可贯穿出露后过程',origin,CORAL)
    add('talus',finished?'崩落碎块':c.settled?'碎块停积':'岩块下落',finished?'局部崩塌与整体垄槽共同观察':c.settled?'碎块保留在地表':'重力使松动岩块下落',foot,CORAL)
    if(!c.settled&&!finished)strokes.push({points:[origin,foot],color:CORAL,arrow:true})
    return {marks,strokes}
  }
  if(phase.stage===4&&state.conditions.weathering){
    const day=.5+.5*Math.cos((state.progress-.8)*20*Math.PI)
    add('thermal',day>.5?'受热膨胀':'遇冷收缩',day>.5?'白昼岩体受热膨胀，反复胀缩使裂隙扩展':'夜间岩体冷却收缩，反复胀缩使裂隙扩展',ridge(.28,0,1.2),CORAL)
  }

  if (state.windVisible && state.conditions.wind > 0 && phase.stage>=3) {
    const start = ridge(.06, 76), end = start.clone().addScaledVector(wind, 125)
    const height = Math.max(start.y, surface(end.x, end.z), surface((start.x + end.x) / 2, (start.z + end.z) / 2)) + 9
    start.y = end.y = height
    add('wind', '主导风向', flow, start.clone().lerp(end, .5), GOLD)
    strokes.push({ points: [start, end], color: GOLD, arrow: true })
  }
  if (e < .14) {
    add('strata', '沉积地层', '层状岩体是地貌形成的基础', point(85, -155))
    const original = prepareSite(CRACK_ANCHOR.x,CRACK_ANCHOR.z,state.conditions.direction)
    if(initialCrackVisibility(original.depositedTop-surface(CRACK_ANCHOR.x,CRACK_ANCHOR.z))>.35){
      add('joint', '细裂隙', '近看岩面上不规则的细缝与分支', point(CRACK_ANCHOR.x,CRACK_ANCHOR.z,.25), CORAL)
      marks[marks.length-1]!.local=true
    }
  } else {
    const crest = ridge(.28), trough = ridge(.28, 48)
    // Do not name a yardang if the rendered relief has not yet developed.
    if (crest.y - trough.y > 5) {
      add('ridge', '残留垄脊', '较耐侵蚀的岩体保留下来', crest)
      add('groove', '垄间沟槽', state.conditions.runoff ? '风蚀与偶发径流共同扩大' : '风蚀带走物质，低处逐渐加深', ridge(.48, 48), GOLD)
      add('nose', '迎风端', '典型流线型雅丹的较钝一端', ridge(.06), ROCK)
      add('tail', '顺风延伸', '背风端逐渐降低、变窄', ridge(.83), ROCK)
      const tail = [.66, .71, .76, .81, .86, .91].map(t => ridge(t, 0, 2.5))
      strokes.push({ points: tail, color: ROCK, arrow: true })
    }
  }
  if (state.windVisible && state.conditions.wind > 0 && e >= .14) {
    add('abrasion', '风沙磨蚀', '近地沙粒撞击裸露岩面', ridge(.2, 20, 2), GOLD)
  }
  return { marks, strokes }
}

export function createAnnotations(host: HTMLElement, surface: (x: number, z: number) => number, select: (mark: Mark) => void) {
  const overlay = document.createElement('div'); overlay.className = 'y-annotations'; overlay.setAttribute('aria-label', '可点击近看的地貌标注')
  const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('aria-hidden', 'true'); overlay.append(svg); host.append(overlay)
  const buttons = new Map<string, HTMLButtonElement>(), screen = new THREE.Vector3(), sight = new THREE.Vector3()
  let lastUpdate = -Infinity
  const element = (tag: 'path' | 'circle', attributes: Record<string, string>) => {
    const el = document.createElementNS(SVG, tag); for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value); svg.append(el)
  }
  function update(time: number, camera: THREE.PerspectiveCamera, state: SceneState, context: AnnotationContext, exploring: boolean) {
    overlay.hidden = !state.labelsVisible || !state.active || exploring
    if (overlay.hidden || time - lastUpdate < 80) return
    lastUpdate = time
    const width = host.clientWidth, height = host.clientHeight
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`); svg.replaceChildren()
    for (const b of buttons.values()) b.hidden = true
    const project = (p: THREE.Vector3) => {
      screen.copy(p).project(camera)
      return screen.z < -1 || screen.z > 1 || Math.abs(screen.x) > 1.08 || Math.abs(screen.y) > 1.08 ? null : { x: (screen.x + 1) * width / 2, y: (1 - screen.y) * height / 2 }
    }
    const visible = (p: THREE.Vector3) => {
      for (let i = 1; i < 25; i++) {
        sight.lerpVectors(p, camera.position, i / 25)
        if (sight.y < surface(sight.x, sight.z) + .25) return false
      }
      return true
    }
    const content = annotationContent(state, surface, context)
    const protectedPoints: {x:number; y:number}[] = []
    for (const stroke of content.strokes) {
      const pts = stroke.points.map(project)
      if (pts.some(p => !p) || !stroke.points.some(visible)) continue
      for (const p of pts) if (p) protectedPoints.push(p)
      const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p!.x.toFixed(1)},${p!.y.toFixed(1)}`).join(' ')
      element('path', { d: path, stroke: '#30271c', 'stroke-width': '5', fill: 'none', opacity: '.65' })
      element('path', { d: path, stroke: stroke.color, 'stroke-width': '2.5', fill: 'none', opacity: '.95' })
      if (stroke.arrow && pts.length > 1) {
        const tip = pts[pts.length - 1]!, before = pts[pts.length - 2]!, angle = Math.atan2(tip.y - before.y, tip.x - before.x), size = 11
        element('path', { d: `M${tip.x - Math.cos(angle - .5) * size},${tip.y - Math.sin(angle - .5) * size} L${tip.x},${tip.y} L${tip.x - Math.cos(angle + .5) * size},${tip.y - Math.sin(angle + .5) * size}`, stroke: stroke.color, 'stroke-width': '3', fill: 'none' })
      }
    }
    const bounds = host.getBoundingClientRect(), blockers: { left: number; right: number; top: number; bottom: number }[] = []
    host.parentElement?.querySelectorAll<HTMLElement>('.yardang-header, .yardang-stage, .floating-feature-card, .yardang-timeline, .yardang-views').forEach(el => {
      if (!el.getClientRects().length) return
      const r = el.getBoundingClientRect(); blockers.push({ left: r.left - bounds.left - 6, right: r.right - bounds.left + 6, top: r.top - bounds.top - 6, bottom: r.bottom - bounds.top + 6 })
    })
    // Lay out the actual text at the current font size. Keep the pointers,
    // wind arrows and the space between clustered anchors clear of labels.
    const pins = content.marks.flatMap(mark => {
      const p = project(mark.point)
      if (!p || !visible(mark.point)) return []
      protectedPoints.push(p)
      let button = buttons.get(mark.id)
      if (!button) {
        button = document.createElement('button')
        button.className = 'y-scene-label'
        button.type = 'button'
        button.innerHTML = '<strong></strong><small></small>'
        buttons.set(mark.id,button)
        overlay.append(button)
      }
      button.hidden = false
      const title = button.querySelector('strong')!, note = button.querySelector('small')!
      if (title.textContent !== mark.title) title.textContent = mark.title
      if (note.textContent !== mark.note) note.textContent = mark.note
      return [{mark,p,button}]
    })
    for (const p of protectedPoints) blockers.push({left:p.x-10,right:p.x+10,top:p.y-10,bottom:p.y+10})
    const center = pins.reduce((sum,pin)=>sum+pin.p.x,0)/Math.max(1,pins.length)
    const sizes = pins.map(({button})=>({labelWidth:button.offsetWidth,labelHeight:button.offsetHeight}))
    for (const [i,{mark,p,button}] of pins.entries()) {
      const {labelWidth,labelHeight} = sizes[i]!
      const offsets: [number,number][] = []
      const side = p.x < center || (mark.id==='weathering' && p.x<width/2) ? -1 : 1
      const reach = mark.id==='weathering' ? Math.min(height*.19,width*.17) : 22
      for (const dy of [-labelHeight-11,12,-labelHeight/2,-labelHeight-45,44,-labelHeight-78,77]) {
        for (const sign of [side,-side]) offsets.push([sign===1?reach:-labelWidth-reach,dy])
      }
      offsets.push([-labelWidth/2,-labelHeight-23],[-labelWidth/2,23],[68,-70],[-labelWidth-68,-70],[68,40],[-labelWidth-68,40])
      let location: { left: number; right: number; top: number; bottom: number } | undefined
      for (const [dx, dy] of offsets) {
        const left = Math.max(10, Math.min(width - labelWidth - 10, p.x + dx!)), top = Math.max(80, Math.min(height - labelHeight - 128, p.y + dy!))
        const candidate = { left, right: left + labelWidth, top, bottom: top + labelHeight }
        if (!blockers.some(b => candidate.left < b.right && candidate.right > b.left && candidate.top < b.bottom && candidate.bottom > b.top)) { location = candidate; break }
      }
      if (!location) { button.hidden = true; continue }
      blockers.push({ left: location.left - 6, right: location.right + 6, top: location.top - 5, bottom: location.bottom + 5 })
      button.style.left = `${location.left}px`
      button.style.top = `${location.top}px`
      button.style.setProperty('--label-color', mark.color)
      button.classList.toggle('align-right',location.left+210>width)
      button.setAttribute('aria-label', `近看${mark.title}，${mark.note}`)
      button.onclick = () => select(mark)
      const endX = Math.max(location.left + 8, Math.min(location.right - 8, p.x)), endY = p.y < location.top ? location.top : p.y > location.bottom ? location.bottom : Math.min(location.bottom, Math.max(location.top, p.y))
      element('path', { d: `M${p.x},${p.y} L${endX},${endY}`, stroke: mark.color, 'stroke-width': '1.3', fill: 'none', opacity: '.85' })
      element('circle', { cx: String(p.x), cy: String(p.y), r: '3.5', fill: mark.color, stroke: '#30271c', 'stroke-width': '1.5' })
    }
  }
  return { update, hide() { overlay.hidden = true }, dispose() { overlay.remove(); buttons.clear() } }
}
