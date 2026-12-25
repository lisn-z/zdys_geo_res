import type { Current, Season } from './currents'
import { at as onRoute, sample, type Project } from './projection'

type Style = keyof typeof colors
const colors = {
  trade:['#65d9f5','#deffff'], westerly:['#ff843f','#ffe3b7'], polar:['#113fa8','#bddeff'],
  southWinter:['#ac91ff','#ebddff'], southSummer:['#ff6939','#ffe3ba'],
  eastWinter:['#d6ff61','#f6ffb5'], eastSummer:['#ff4f9a','#ffe2e9'], australia:['#c166ff','#f1dbff'],
} as const
const rows = [
  ['trade',28,10,-28], ['westerly',32,58,28], ['polar',86,62,-26],
] as const

function route(style:Style,path:Current['path']) {
  const points=sample({path})
  const equator=path.find(([,lat])=>lat===0)
  return {style,points,equator:equator && {lon:equator[0], sign:Math.sign(path[path.length-1]![1])}}
}

// 经纬顺序。南亚保留图 4-18 的三支风箭，7 月两侧的风路从南半球开始。
// 月份按北半球标注，1 月澳大利亚北部处于当地夏季。
const monsoons = {
  winter:[
    route('southWinter',[[71,32],[67,25],[59,18]]),
    route('southWinter',[[83,32],[80.5,22.5],[73.5,14.5]]),
    route('southWinter',[[99,32],[94,25],[86,20.5]]),
    route('eastWinter',[[98,50],[104,42],[111,34],[120,26],[130,19]]),
    route('australia',[[138,18],[130,12],[124,6],[120,0],[123,-5],[131,-12],[135,-16]]),
  ],
  summer:[
    route('southSummer',[[68,-18],[60,-12],[54,-6],[50,0],[53,6],[60,13],[65,23],[72,32]]),
    route('southSummer',[[73.5,11.5],[76,22],[84,31]]),
    route('southSummer',[[94,-18],[86,-12],[80,-6],[77,0],[79,5],[86,12],[92,23],[100,31]]),
    route('eastSummer',[[150,16],[143,20],[135,24],[126,29],[116,34]]),
  ],
}

type Sample = {x:number; y:number; t:number; dx:number; dy:number}
type Wind = {
  samples:Sample[]; color:string; tail:string; phase:number; half:number
  size:number; length:number; crossing?:CanvasGradient
}

// 以过赤道点的切线为基准，向目的半球渐变。色标跟着纬度，箭身、箭头共用。
type Crossing={lon:number;sign:number}
function crossGradient(ctx:CanvasRenderingContext2D, project:Project, {lon,sign}:Crossing, color:string) {
  const eq=project(lon,0), dest=project(lon,5*sign)
  const side=project(lon+(eq.angle>0 ? -.1 : .1),0)
  const nx=eq.y-side.y, ny=side.x-eq.x
  const factor=((dest.x-eq.x)*nx+(dest.y-eq.y)*ny)/Math.max(1e-10,nx*nx+ny*ny)
  const dx=nx*factor,dy=ny*factor
  const gradient=ctx.createLinearGradient(eq.x-3*dx,eq.y-3*dy,eq.x+dx,eq.y+dy)
  const trade=colors.trade[0]
  gradient.addColorStop(0,trade+'85')
  gradient.addColorStop(.75,trade)
  // 与大气环流的风箭一样，在越过赤道后的 0～5° 平滑换色。
  for (const t of [.25,.5,.75]) {
    const weight=t*t*(3-2*t)
    const rgb=[1,3,5].map(i=>Math.round(parseInt(trade.slice(i,i+2),16)*(1-weight)+parseInt(color.slice(i,i+2),16)*weight))
    gradient.addColorStop(.75+.25*t,'rgb('+rgb.join(',')+')')
  }
  gradient.addColorStop(1,color)
  return gradient
}

export function windArrows(ctx:CanvasRenderingContext2D, project:Project, season:Season, scale:number) {
  const winds:Wind[]=[]
  function add(kind:Style, phase:number, position:(t:number)=>{lon:number;lat:number}, seasonal=false, equator?:Crossing) {
    const [color,tail]=colors[kind]
    // 球背和经度切口只裁掉不可见的部分，每一段保留在整条风路上的相位。
    const runs:Sample[][]=[]
    let last:ReturnType<Project>|undefined, length=0
    for(let i=0;i<=40;i++){
      const t=i/40, {lon,lat}=position(t)
      const p=project(lon,lat)
      if(p.visible) {
        if(!last?.visible || Math.abs(p.angle-last.angle)>180)runs.push([])
        else length+=Math.hypot(p.x-last.x,p.y-last.y)
        runs[runs.length-1]!.push({x:p.x,y:p.y,t,dx:0,dy:0})
      }
      last=p
    }
    if(length<8)return
    const half=Math.min((seasonal?4.6:3.45)*scale,length*(seasonal ? .084 : .064))
    for (const samples of runs) {
      if(samples.length<3)continue
      for(let i=0;i<samples.length;i++){
        const a=samples[Math.max(i-1,0)]!, b=samples[Math.min(i+1,samples.length-1)]!
        const d=Math.max(.001,Math.hypot(b.x-a.x,b.y-a.y))
        samples[i]!.dx=(b.x-a.x)/d
        samples[i]!.dy=(b.y-a.y)/d
      }
      const wind:Wind={samples,color,tail,phase,half,size:half*4.3,length}
      if(equator) {
        const start=position(samples[0]!.t).lat*equator.sign
        const end=position(samples[samples.length-1]!.t).lat*equator.sign
        if(end<=0) {
          wind.color=colors.trade[0]
          wind.tail=colors.trade[1]
        } else if(start<5)wind.crossing=crossGradient(ctx,project,equator,color)
      }
      winds.push(wind)
    }
  }
  for(const [kind,from,to,delta] of rows) for(const sign of [1,-1]) {
    for(let i=0;i<9;i++){
      const center=-170+40*i
      // 季风区用当月的实际主导风向，避免两套箭头在同一海区对吹。
      if(sign>0 && kind==='trade' && (center===70 || center===110))continue
      if(sign>0 && kind==='westerly' && center===110)continue
      if(sign<0 && kind==='trade' && (season==='winter' ? center===150 : center===70))continue
      add(kind, i*.13, t=>({
        lon:center+delta*(t**1.6-.5),
        lat:sign*(from+(to-from)*(1-(1-t)**1.6)),
      }))
    }
  }
  monsoons[season].forEach(({style,points,equator},i)=>add(style,i*.13,t=>onRoute(points,t),true,equator))
  return winds
}

function at(points:Sample[], t:number) {
  const f=(t-points[0]!.t)*40, i=Math.max(0,Math.min(points.length-2,Math.floor(f)))
  const a=points[i]!, b=points[i+1]!, v=Math.max(0,Math.min(1,f-i))
  return { x:a.x+(b.x-a.x)*v,y:a.y+(b.y-a.y)*v,dx:a.dx+(b.dx-a.dx)*v,dy:a.dy+(b.dy-a.dy)*v }
}

// 箭尾沿弧线逐渐变宽、变实。出入边界时裁去超出的部分，避免在原地伸缩或倒退。
function ribbon(ctx:CanvasRenderingContext2D, wind:Wind, tip:number, span:number) {
  const {samples,half,color,tail,length}=wind
  const start=tip-span, lo=samples[0]!.t, hi=samples[samples.length-1]!.t
  if(tip<=lo || start>=hi)return
  const shoulder=tip-Math.min(span*.30,half*5.5/length)
  const a=Math.max(start,lo), b=Math.min(shoulder,hi)
  const outline=color==='#113fa8'?'rgba(210,235,255,.82)':'rgba(22,31,58,.58)'
  if(b>a){
    const count=Math.max(2,Math.ceil((b-a)*40))
    const first=at(samples,a),last=at(samples,b)
    // 进入或离开球面、地图切口时，保留整支箭原有的色标位置。
    let fill=wind.crossing
    if(!fill) {
      fill=ctx.createLinearGradient(
        first.x+first.dx*(start-a)*length,first.y+first.dy*(start-a)*length,
        last.x+last.dx*(shoulder-b)*length,last.y+last.dy*(shoulder-b)*length,
      )
      fill.addColorStop(0,tail+'60')
      fill.addColorStop(.68,color+'d8')
      fill.addColorStop(1,color)
    }
    ctx.beginPath()
    for(const side of [1,-1]) for(let i=0;i<=count;i++){
      const t=a+(b-a)*(side===1?i:count-i)/count
      const p=at(samples,t), w=half*((t-start)/(shoulder-start))**.8*side
      const x=p.x-p.dy*w, y=p.y+p.dx*w
      if(!i && side===1)ctx.moveTo(x,y)
      else ctx.lineTo(x,y)
    }
    ctx.closePath()
    ctx.lineWidth=.8;ctx.strokeStyle=outline;ctx.stroke()
    ctx.fillStyle=fill;ctx.fill()
  }
  const back=Math.max(lo,shoulder), front=Math.min(hi,tip)
  if(front<=back)return
  const left=at(samples,back), right=at(samples,front)
  const width=half*2.65/(tip-shoulder)
  const rearWidth=width*(tip-back), tipWidth=width*(tip-front)
  ctx.beginPath()
  if(tipWidth===0){
    ctx.moveTo(right.x,right.y)
    ctx.lineTo(left.x-left.dy*rearWidth,left.y+left.dx*rearWidth)
    ctx.lineTo(left.x+(right.x-left.x)*.02,left.y+(right.y-left.y)*.02)
    ctx.lineTo(left.x+left.dy*rearWidth,left.y-left.dx*rearWidth)
  }else{
    ctx.moveTo(right.x-right.dy*tipWidth,right.y+right.dx*tipWidth)
    ctx.lineTo(left.x-left.dy*rearWidth,left.y+left.dx*rearWidth)
    ctx.lineTo(left.x+left.dy*rearWidth,left.y-left.dx*rearWidth)
    ctx.lineTo(right.x+right.dy*tipWidth,right.y-right.dx*tipWidth)
  }
  ctx.closePath()
  ctx.lineWidth=1.3;ctx.strokeStyle=outline;ctx.stroke()
  ctx.fillStyle=wind.crossing??color;ctx.fill()
}

export function drawWinds(ctx:CanvasRenderingContext2D, winds:Wind[], seconds:number, moving:boolean) {
  ctx.save()
  ctx.lineJoin='round'
  for(const wind of winds) {
    if(!moving){
      ribbon(ctx,wind,1,1)
      continue
    }
    const span=.66
    for(const offset of [0,.5]){
      const phase=(seconds*.32+wind.phase+offset)%1
      ribbon(ctx,wind,phase*(1+span),span)
    }
  }
  ctx.restore()
}