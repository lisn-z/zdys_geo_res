import { at, routes, branchRoutes, type Point, type Project } from './projection'
import { compact, type State } from './lesson'
import { drawWinds, windArrows } from './winds'
import { createGraticule } from './graticule'

import type {Band, FlowPoint} from './flow'
type Hit = { line:FlowPoint[]; id:string; radius:number }
type Label = { id:string; x:number; y:number; text:string; color:string; w:number; h:number; active:boolean; pin: Point }
const fishing: [number,number,string,string][] = [
  [-79,-12,'秘鲁渔场','peru'],[146,42,'北海道渔场','oyashio'],[-52,47,'纽芬兰渔场','labrador'],[2,57,'北海渔场','north-atlantic'],
]

export function ink(ctx: CanvasRenderingContext2D, text:string, x:number, y:number, color:string, size:number, dark = false) {
  ctx.font = '600 '+size+'px "Microsoft YaHei",sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = dark ? 'rgba(0,20,34,.82)' : '#0a2340'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

// 与盐度课件同色的渐变箭带叠在涡纹上，末端保留实心箭头。
// 相机不动时只更新虚线位移，避免每帧为上百条分支重新计算弧长和箭头。
type Arrow = {
  band:Path2D; tip:Path2D; color:CanvasGradient; rgb:string; alpha:number; w:number
  warm:boolean; branch:boolean; polar:boolean; end:{x:number;y:number}
}
function arrows(ctx:CanvasRenderingContext2D, line:FlowPoint[], style:Band, result:Arrow[], origin?:Point) {
  const {warm,active,polar,size,branch}=style
  const rgb=warm?'255,178,112':polar?'38,118,205':branch?'119,203,255':'101,185,255'
  const length=[0]
  for(let i=1;i<line.length;i++)length.push(length[i-1]!+Math.hypot(line[i]!.x-line[i-1]!.x,line[i]!.y-line[i-1]!.y))
  // 汇入追踪起点的分支把箭尖稍前移，保留水纹直至汇合，防止起点白圈遮住箭尖。
  const last=line[line.length-1]!, full=length[length.length-1]!
  const underMarker=branch && origin?.visible && Math.hypot(last.x-origin.x,last.y-origin.y)<9
  const total=full-(underMarker?Math.min(12,full*.36):0)
  if(total<3.5)return
  const n=Math.max(1, Math.round(total/(branch?101:polar?94:147)))
  const alpha=polar ? .98 : active ? .93 : branch ? .89 : .78
  for(let k=0;k<n;k++){
    const start=total*(k+(branch ? .005 : .035))/n, end=total*(k+(branch ? .98 : .94))/n
    const w=Math.min(size*.88,total/n*(branch ? .16 : .105))
    const head=Math.min(w*2.7+(branch?2.4:3),(end-start)*(branch ? .4 : .27))
    function point(t:number){
      const j=Math.max(1,length.findIndex(x=>x>=t)),a=line[j-1]!,b=line[j]!
      const q=(t-length[j-1]!)/Math.max(.0001,length[j]!-length[j-1]!)
      return {x:a.x+(b.x-a.x)*q,y:a.y+(b.y-a.y)*q}
    }
    const a=point(start), b=point(end-head), c=point(end)
    const band=new Path2D()
    band.moveTo(a.x,a.y)
    for(let j=1;j<line.length;j++)if(length[j]!>start&&length[j]!<end-head)band.lineTo(line[j]!.x,line[j]!.y)
    band.lineTo(b.x,b.y)
    const fill=ctx.createLinearGradient(a.x,a.y,c.x,c.y)
    fill.addColorStop(0,'rgba('+rgb+',.28)');fill.addColorStop(.32,'rgba('+rgb+',.74)');fill.addColorStop(1,'rgba('+rgb+',.96)')
    const spread=Math.min(w*(branch ? 1.86 : 1.52),head*.61)
    const r=Math.max(.01,Math.hypot(c.x-b.x,c.y-b.y)),x=(c.y-b.y)/r*spread,y=(b.x-c.x)/r*spread
    const tip=new Path2D()
    tip.moveTo(b.x+x,b.y+y);tip.lineTo(c.x,c.y);tip.lineTo(b.x-x,b.y-y);tip.closePath()
    result.push({band,tip,color:fill,rgb,alpha,w,warm,branch,polar,end:c})
  }
}

function drawArrows(ctx:CanvasRenderingContext2D, marks:Arrow[], clock:number){
  ctx.save()
  for(const {band,tip,color,rgb,alpha,w,warm,branch,polar} of marks){
    ctx.globalAlpha=alpha
    if(branch && polar){
      ctx.lineWidth=w+1.35;ctx.strokeStyle='rgba(210,241,255,.68)';ctx.stroke(band)
    }
    ctx.lineWidth=w;ctx.strokeStyle=color;ctx.stroke(band)
    if(branch){
      ctx.lineWidth=polar?1.5:1
      ctx.strokeStyle=polar?'rgba(212,243,255,.85)':'rgba(10,33,51,.7)';ctx.stroke(tip)
    }
    ctx.fillStyle='rgb('+rgb+')';ctx.fill(tip)
    ctx.strokeStyle=warm?'rgba(255,225,176,.84)':'rgba(219,244,255,.88)'
    ctx.lineWidth=branch?Math.min(w*.32,.85):Math.max(.85,w*.27)
    ctx.setLineDash(branch?[4,15]:[Math.max(7,w*2.1),Math.max(19,w*4.4)])
    ctx.lineDashOffset=-clock*(branch?25:40);ctx.stroke(band);ctx.setLineDash([])
  }
  ctx.restore()
}

export function atlas(ctx:CanvasRenderingContext2D, s: State) {
  let marks:Arrow[] = [], hits:Hit[] = [], labels:Label[] = []
  let traceDot:Point|undefined
  const drawnLabels:Label[]=[]
  let project:Project, split=false, small=false
  let grounds:Point[]=[], activeRoute:FlowPoint[]=[]
  let windMarks: ReturnType<typeof windArrows> = []
  let guides:ReturnType<typeof createGraticule>|undefined
  let width=0, height=0, font=13, labelTop=0, labelBottom=0
  let legend:DOMRect|undefined
  function overLegend(x:number,y:number,w:number,h:number) {
    return legend && x-w/2<legend.right+7 && x+w/2>legend.left-7 &&
      y-h/2<legend.bottom+7 && y+h/2>legend.top-7
  }
  function parts<T extends Point>(points:T[]) {
    const segments:T[][]=[]
    let prev:Point|undefined
    for (const p of points) {
      if(p.visible) {
        if (!prev?.visible || (split && Math.abs(p.angle-prev.angle)>180)) segments.push([])
        segments[segments.length-1]!.push(p)
      }
      prev=p
    }
    return segments.filter(line=>line.length>1)
  }
  function nearWind(x:number,y:number,w:number,h:number,tipOnly=false) {
    return windMarks.some(({samples,size})=>samples.some((p,i)=>
      (i===samples.length-1 || (!tipOnly && i%4===0)) && Math.abs(p.x-x)<w/2+size*.6 && Math.abs(p.y-y)<h/2+size*.6))
  }
  function place(pin:Point, text:string, color:string, id:string, active=false) {
    if(!pin.visible) return
    const w=text.length*font+10, h=font+7
    const offsets:[number,number][]=[[0,-16],[0,16],[w/2+10,0],[-w/2-10,0],[0,-33],[0,33]]
    // 留出沿海分布带和斯里兰卡以南的箭头，避免用名称遮住要观察的现象。
    if(id==='monsoon')offsets.unshift(s.winds?[-w*.64,-45]:[0,-55])
    if(s.upwelling && ['peru','california','canary','benguela'].includes(id))offsets.unshift([w/2+20,0])
    if(s.upwelling && s.season==='summer' && id==='somali')offsets.unshift([-w/2-16,-8])
    // 横屏时南极海岸紧邻进度栏，正下方放不下名称就向侧面错开追踪点。
    if(id==='antarctic-coastal')offsets.unshift([0,28],[0,h/2+11],[w/2+12,16],[-w/2-12,16])
    const ground=text.endsWith('渔场')
    if(ground){
      const side=id==='peru'||id==='labrador'?-1:1
      const gap=small?13:31
      offsets.unshift([side*(w/2+gap),-10],[-side*(w/2+gap),-10],[0,35],[0,-35])
      // 名称优先远离追踪路径，保证在小屏上切换到千岛寒流时仍能读出北海道渔场。
      const covered=([dx,dy]:[number,number])=>activeRoute.some(p=>Math.abs(p.x-pin.x-dx)<w/2+9 && Math.abs(p.y-pin.y-dy)<h/2+9)
      const clear=offsets.filter(offset=>!covered(offset))
      if(clear.length)offsets.unshift(...clear)
    }
    // 渔场是独立图例，其余名称可沿着洋流换锚点，优先给分叉和细箭尖留位置。
    const side=w/2+7
    offsets.push([-side,-19],[side,-19],[-side,19],[side,19],[0,-46],[0,46])
    if(active)for(const d of [-34,34,-50,50])offsets.push([-side,d],[side,d])
    let best:Label|undefined, cost=Infinity
    for (const [dx,dy] of offsets) {
      const x=pin.x+dx, y=pin.y+dy
      if(x-w/2<3 || x+w/2>width-3 || y<labelTop || y>labelBottom) continue
      // 为四片渔场保留斜线可见空间，尤其是北海道与千岛寒流标签相邻处。
      if(grounds.some(p=>p.visible && Math.abs(p.x-x)<w/2+(small?6:13) && Math.abs(p.y-y)<h/2+(small?6:13)))continue
      if(overLegend(x,y,w,h))continue
      const wind=nearWind(x,y,w,h)
      if(wind && !active)continue
      if(labels.some(b=>Math.abs(b.x-x)<(w+b.w)/2+3 && Math.abs(b.y-y)<(h+b.h)/2+2))continue
      // 图层密集时优先避开风箭的尖端，保留渔场和当前洋流名称。
      let covered=wind ? nearWind(x,y,w,h,true) ? 12 : 3 : 0
      for (const {end,branch} of marks) {
        if(Math.abs(end.x-x)<w/2+4 && Math.abs(end.y-y)<h/2+4) {
          covered+=branch?2:1
          if(!active)break
        }
      }
      if(!active && (covered || hits.some(b=>b.id!==id && b.line.some(p=>Math.abs(p.x-x)<w/2-1 && Math.abs(p.y-y)<h/2-2))))continue
      if(covered<cost) {
        cost=covered
        best={id,x,y,text,color,w,h,active,pin}
        if(!cost)break
      }
    }
    if(best)labels.push(best)
  }
  function layout(fn: Project, flat:number, w:number, h:number, span:number, availableWidth:number, key?:DOMRect) {
    legend=key
    const lines:Band[] = [], branchHits:Hit[] = []
    let monsoonTurn:FlowPoint|undefined
    hits=[]; labels=[]; marks=[]
    project=fn; split=flat>.0001; width=availableWidth; height=h; small=w<720
    // 放大球体或俯视极区时，名称避开页眉、图例和控制栏。
    labelTop=h<=540?70:w<=800?132:100
    labelBottom=w<=800 && h>540 ? h-12 : h-94
    font=small?10:flat>.5 ? Math.min(13,Math.max(10,Math.floor(span/88))) : 13
    const scale=Math.min(1.1, Math.max(.5,span/(flat>.5 ? 1150:700)))
    grounds=s.fishing?fishing.map(([lon,lat])=>fn(lon,lat)):[]
    windMarks=s.winds?windArrows(ctx,fn,s.season,scale):[]
    const paths=routes[s.season].slice().sort((a,b)=>Number(b.current.id===s.id)-Number(a.current.id===s.id))
    for(const {current:c,points} of [...paths, ...branchRoutes[s.season]]) {
      const branch='parent' in c
      // 独立近岸流仅作方向提示，避免点击南海沿岸流却选中千岛寒流。
      const id=branch ? (c.local ? '' : c.parent) : c.id
      const active=id===s.id, polar=c.id==='antarctic-coastal' || (branch && points.some(p=>Math.abs(p.lat)>63))
      const byGround=s.fishing && fishing.some(([, , , key])=>key===id)
      const size=branch ? (polar?3.25:active?3.55:2.32)*scale :
        (active?9:5.8)*scale*(polar ? .79 : byGround || c.basin==='indian' ? .78 : 1)
      const projected=points.map((p,i)=>({...fn(p.lon,p.lat),u:i/(points.length-1)}))
      const segments=parts(projected)
      if(!segments.length) continue
      const targets=branch ? branchHits : hits, radius=branch?5:8
      if(id) for(const line of segments) targets.push({line,id,radius})
      // 分开安排斯里兰卡以南和孟加拉湾的箭头，水纹和追踪仍共用一条连续流线。
      if (c.id==='monsoon') {
        const i=points.findIndex((p,j)=>j>0 && (p.lon-80)*(points[j-1]!.lon-80)<=0)
        monsoonTurn=projected[i]
      }
      lines.push({segments,active,polar,branch,warm:c.kind==='warm',size})
    }
    lines.reverse()
    const first=paths[0]!.points[0]!, origin=fn(first.lon,first.lat)
    for(const band of lines) for(const line of band.segments) {
      const i=monsoonTurn && !band.branch ? line.indexOf(monsoonTurn) : -1
      if(i>0 && i<line.length-1){
        arrows(ctx,line.slice(0,i+1),band,marks)
        arrows(ctx,line.slice(i),band,marks)
      } else arrows(ctx,line,band,marks,origin)
    }
    activeRoute=s.fishing?hits.filter(b=>b.id===s.id).flatMap(b=>b.line):[]
    grounds.forEach((pin,i)=>place(pin,fishing[i]![2],'#ffbfd9',fishing[i]![3],true))
    if(s.names) for(const {current:c,points} of paths) {
      const active=c.id===s.id
      if(!active && (small || split) && c.basin!==s.basin && span<800) continue
      for(const t of [.5,.3,.7,.15,.85]) {
        const p=at(points,t), mark=fn(p.lon,p.lat)
        const count=labels.length
        place(mark,compact(c),c.kind==='cold'?'#a0eaff':'#ffd3a4',c.id,active)
        if(labels.length!==count)break
      }
    }
    guides=s.parallels ? createGraticule(fn,width,h,(x,y,gw,gh,compact)=>
      !!overLegend(x,y,gw,gh) || labels.some(b=>Math.abs(b.x-x)<(gw+b.w)/2+3 && Math.abs(b.y-y)<(gh+b.h)/2+3) ||
      marks.some(({end})=>Math.abs(end.x-x)<gw/2+(small?1:5) && Math.abs(end.y-y)<gh/2+(small?1:5)) ||
      nearWind(x,y,gw,gh,compact)) : undefined
    for (const b of branchHits) hits.push(b)
    return lines
  }

  function draw(seconds:number) {
    ctx.save()
    guides?.(ctx)
    ctx.lineCap=ctx.lineJoin='round'
    drawArrows(ctx,marks,seconds)
    if(s.winds)drawWinds(ctx,windMarks,seconds,s.moving)
    const selected=routes[s.season].find(r=>r.current.id===s.id)!
    const p=at(selected.points,s.progress), dot=project(p.lon,p.lat)
    traceDot=dot
    drawnLabels.length=0
    for(const label of labels) {
      const {x,y,text,color,w,h,active,pin}=label
      if(dot.visible && Math.abs(dot.x-x)<w/2+8 && Math.abs(dot.y-y)<h/2+8) continue
      drawnLabels.push(label)
      ctx.strokeStyle=color; ctx.lineWidth=.9
      ctx.beginPath();ctx.moveTo(pin.x,pin.y);ctx.lineTo(x,y);ctx.stroke()
      ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,5)
      ctx.fillStyle=active?'#09243b':'#09243ba6'
      ctx.fill()
      if(active)ctx.stroke()
      ink(ctx,text,x,y+.5,color,font)
    }
    if(dot.visible){
      ctx.fillStyle='#ffe9a4';ctx.strokeStyle='#61432a';ctx.lineWidth=1.2
      ctx.beginPath();ctx.arc(dot.x,dot.y,5,0,Math.PI*2);ctx.fill();ctx.stroke()
      ctx.beginPath();ctx.arc(dot.x,dot.y,8.5,0,Math.PI*2);ctx.strokeStyle='#ffffff';ctx.stroke()
    }
    ctx.restore()
  }
  function hit(x:number,y:number) {
    // 追踪白圈会临时遮去名称。隐藏的文字没有点击区域，点白圈也不重置进度。
    if(traceDot?.visible && Math.hypot(x-traceDot.x,y-traceDot.y)<=9.1)return ''
    for(const b of drawnLabels)if(Math.abs(b.x-x)<=b.w/2 && Math.abs(b.y-y)<=b.h/2)return b.id
    // 放大后相邻顶点可相距十几像素。按可见折线取最近点，不跨越球背或展开图的切口。
    let best='', distanceSq=Infinity
    for (const {line,id,radius} of hits) {
      for(let i=1;i<line.length;i++){
        const a=line[i-1]!, b=line[i]!
        if(x<Math.min(a.x,b.x)-radius || x>Math.max(a.x,b.x)+radius ||
           y<Math.min(a.y,b.y)-radius || y>Math.max(a.y,b.y)+radius)continue
        const dx=b.x-a.x, dy=b.y-a.y, px=x-a.x, py=y-a.y
        const lengthSq=dx*dx+dy*dy
        const t=lengthSq ? Math.max(0,Math.min(1,(px*dx+py*dy)/lengthSq)) : 0
        const d=(px-t*dx)**2+(py-t*dy)**2
        if(d<=radius*radius && d<distanceSq){distanceSq=d;best=id}
      }
    }
    return best
  }
  return {layout,draw,hit}
}