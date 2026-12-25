import * as T from 'three'
import type { WaterState, WaterPin, XYZ } from '@/components/common/landform-lab/water-types'
import { clamp, ease, lerp } from './drawing'
import { bed, flow, inlet, outlet, waterTable, streamDepth } from './hydraulics'
import { canalZ, ground, meltSurface, openBed, streamX } from './terrain'

type JourneyState = WaterState & { journey: number }
export const tracing = (s: WaterState): s is JourneyState =>
  s.built && s.view === 0 && s.journey !== undefined

const recharge = -41, capture = -32, pond = 42
const reference = (s: WaterState) => bed(inlet,s.condition)
const limit = (s: WaterState) => flow(s.source,s.condition).water > 0 ? 1 : .4

// 按折线弧长通过山涧转弯处，沿实际水面均匀推进。
const waters = Array.from({length:29},(_,i) => {
  const z = -14+.5*i
  return { x:streamX(z), y:meltSurface(z), z, distance:0 }
})
for (let i=1;i<waters.length;i++) {
  const a = waters[i-1]!, b = waters[i]!
  b.distance = a.distance + Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)
}
const runoffLength = waters[waters.length-1]!.distance

// 进度是沿途的位置，只有主水珠及它经过的短尾迹，切换、拖动与回放均可逆。
// 纵剖面上的点落在切面，雪山和绿洲上的点沿各自的实际水路转弯。
export function journeyPoint(s: WaterState, progress: number): XYZ {
  const p = Math.min(limit(s),clamp(progress))
  if (p < .1) {
    const distance = runoffLength*p/.1
    let i = 1
    while (i<waters.length-1 && waters[i]!.distance < distance) i++
    const a = waters[i-1]!, b = waters[i]!
    const u = (distance-a.distance)/(b.distance-a.distance)
    return [lerp(a.x,b.x,u),lerp(a.y,b.y,u),lerp(a.z,b.z,u)]
  }
  if (p < .2) {
    const t = (p-.1)/.1
    return [lerp(streamX(0),recharge,t),lerp(meltSurface(0),waterTable(recharge,s.source),t),0]
  }
  if (p <= .4) {
    const t = (p-.2)/.2, x = lerp(recharge,capture,t)
    const level = waterTable(x,s.source)
    if (limit(s) === .4) return [x,level-1.25*ease(0,.64,t),0]
    // 抵达母井断面前已潜入渠底以下，从饱水砂砾层向上渗入集水处。
    const channel = bed(capture,s.condition)
    const y = lerp(level,channel-1.25,ease(0,.53,t))+1.25*ease(.58,1,t)
    return [x,y,0]
  }
  if (p <= .8) {
    const x = lerp(capture,outlet,(p-.4)/.4)
    return [x,bed(x,s.condition),0]
  }
  const x = lerp(outlet,pond,(p-.8)/.2)
  // 沿渠底逐渐移入明渠水体，始终低于水面，到达池内后与池水等高。
  const depth = streamDepth(flow(s.source,s.condition).water)
  return [x,openBed(x)*(1+.7*depth/openBed(pond)),canalZ(x)]
}

export function journeyPins(s: JourneyState): WaterPin[] {
  const head = reference(s)
  const intake: WaterPin = {name:'山前入渗',stage:0,at:[-44,meltSurface(0),0],dx:37,dy:-29}
  const start: WaterPin = {name:`渠底 ${head*2}m`,stage:2,at:[inlet,head,.02],dy:-48}
  const end: WaterPin = {name:'出口 0m',stage:3,at:[outlet,0,.02],dx:13,dy:45}
  const level: WaterPin = {name:'水平参照',stage:2,at:[9,head,.02],dx:8,dy:-40}
  if (s.journey < .1) return [
    {name:'山涧融水',stage:0,at:journeyPoint(s,0),dx:62,dy:-38},intake,
  ]
  if (s.journey < .2) return [
    intake,{name:'地下水面',stage:0,at:[recharge,waterTable(recharge,s.source),0],dx:12,dy:37},
  ]
  if (limit(s) === .4) return [
    start,end,level,{name:'水位低于渠底',stage:2,at:[-27,waterTable(-27,s.source),0],dx:24,dy:44},
  ]
  if (s.journey < .4) return [
    start,end,level,{name:'集水点',stage:2,at:journeyPoint(s,.4),dx:41,dy:45},
  ]
  if (s.journey < .8) return [
    start,end,level,{name:'地面降得快',stage:2,at:[-12,ground(-12,0),0],dy:-43},
    {name:'渠底缓降',stage:2,at:[-3,bed(-3,s.condition),0],dy:46},
  ]
  return [
    end,{name:'明渠',stage:3,at:journeyPoint(s,.87),dy:-40},
    {name:'涝坝',stage:4,at:journeyPoint(s,1),dx:-10,dy:-48},
  ]
}

// 虚线在母井渠底等高面，实线贴合渠底，末端竖尺按同一坡度旋转、缩放。
function gradeGuide(group: T.Group) {
  const base = new T.PlaneGeometry()
  const stroke = (color: string, order: number) => {
    const mesh = new T.InstancedMesh(base,new T.MeshBasicMaterial({
      color, transparent:true, depthTest:false, depthWrite:false, side:T.DoubleSide,
    }),32)
    mesh.material.forceSinglePass = true
    mesh.renderOrder = order
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  }
  const rim = stroke('#784720',10), gold = stroke('#ffda66',11)
  const point = new T.Object3D()
  let count = 0, prior = -1
  function draw(x1: number,y1: number,x2: number,y2: number,w: number) {
    point.position.set((x1+x2)/2,(y1+y2)/2,.056)
    point.rotation.z = Math.atan2(y2-y1,x2-x1)
    const length = Math.hypot(y2-y1,x2-x1)
    point.scale.set(length+.12,w+.21,1)
    point.updateMatrix()
    rim.setMatrixAt(count,point.matrix)
    point.scale.set(length,w,1)
    point.updateMatrix()
    gold.setMatrixAt(count,point.matrix)
    count++
  }
  return (s: JourneyState) => {
    rim.visible = gold.visible = s.journey >= .2
    if (prior === s.condition) return
    prior = s.condition
    count = 0
    const head = reference(s)
    draw(inlet,head,outlet,0,.25)
    for (let x = inlet+.92; x < outlet-1.46; x += 2.48) draw(x,head,x+1.34,head,.18)
    draw(outlet,0,outlet,head,.23)
    draw(outlet-.64,0,outlet+.64,0,.18)
    draw(outlet-.64,head,outlet+.64,head,.18)
    rim.count = gold.count = count
    rim.instanceMatrix.needsUpdate = gold.instanceMatrix.needsUpdate = true
  }
}

// 水珠以三维路径上的点为中心，图标在窄屏上仍保持可辨识的大小。
function marker(group: T.Group, main: boolean) {
  const mat = new T.ShaderMaterial({
    transparent:true, depthWrite:false, depthTest:false,
    vertexShader: `
      varying vec2 local;
      varying float scale;
      void main() {
        local=position.xy;
        scale=instanceMatrix[0][0];
        vec4 pos=projectionMatrix*modelViewMatrix*instanceMatrix[3];
        float ratio=projectionMatrix[0][0]/projectionMatrix[1][1];
        float radius=.073*clamp(.53+.36/ratio,.58,1.);
        pos.xy+=position.xy*pos.w*radius*scale*vec2(ratio,1.);
        gl_Position=pos;
      }`,
    fragmentShader: `
      varying vec2 local;
      varying float scale;
      void main(){
        vec2 p=local;
        float dist=length(p)-.44;
        ${main ? `
          if(p.y>.255)dist=dot(vec2(abs(p.x),p.y-.76),vec2(.815,.579));
          float aa=max(.012,fwidth(dist));
          float halo=.75*exp(-5.8*max(0.,dist));
          float alpha=mix(halo,1.,1.-smoothstep(.03,.04+aa,dist));
          vec3 c=mix(vec3(.06,.71,1.),vec3(.97,1.,1.),halo);
          c=mix(c,vec3(.016,.18,.29),1.-smoothstep(.048,.048+aa,dist));
          c=mix(c,vec3(.94,1.,1.),1.-smoothstep(-.012,-.012+aa,dist));
          vec3 water=mix(vec3(.012,.23,.72),vec3(.02,.86,1.),smoothstep(-.36,.29,p.y));
          c=mix(c,water,1.-smoothstep(-.109,-.109+aa,dist));
          c=mix(c,vec3(1.),1.-smoothstep(.049,.109,distance(p,vec2(-.108,.135))));
          alpha*=1.-smoothstep(.84,.99,length(p));
        ` : `
          float alpha=(1.-smoothstep(.18,.68,length(p)))*min(scale*3.,.9);
          vec3 c=mix(vec3(0.,.32,.68),vec3(.55,1.,1.),1.-smoothstep(.16,.47,length(p)));
        `}
        gl_FragColor=vec4(c,alpha);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(2,2),mat,main ? 1 : 32)
  mesh.frustumCulled=false
  mesh.renderOrder=main ? 14 : 13
  group.add(mesh)
  return mesh
}

export function journeyLayer(parent: T.Group) {
  const group = new T.Group()
  parent.add(group)
  const guide = gradeGuide(group)
  const water = marker(group,true), trail = marker(group,false)
  const matrix = new T.Matrix4()
  return (s: WaterState) => {
    group.visible = tracing(s)
    if (!tracing(s)) return
    guide(s)
    const t = Math.min(limit(s),clamp(s.journey))
    matrix.makeTranslation(...journeyPoint(s,t))
    water.setMatrixAt(0,matrix)
    water.instanceMatrix.needsUpdate = true
    // 沿已走过的路径按近似等距反向取样，避免慢段尾迹被水珠本身完全遮住。
    let cursor = t
    trail.count = 0
    for (let i=0;i<32 && cursor>0;i++) {
      const p = journeyPoint(s,cursor), back = journeyPoint(s,cursor-.001)
      const d = Math.hypot(p[0]-back[0],p[1]-back[1],p[2]-back[2])
      cursor = Math.max(0,cursor-.00024/Math.max(.045,d))
      const scale = .39*(1-i/38)
      matrix.makeScale(scale,scale,scale)
      matrix.setPosition(...journeyPoint(s,cursor))
      trail.setMatrixAt(i,matrix)
      trail.count++
    }
    trail.instanceMatrix.needsUpdate = true
  }
}
