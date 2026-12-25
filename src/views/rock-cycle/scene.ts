import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createSection } from './section'
import { createSurface, weatherApproach, weatherDelivery, lavaPoint } from './surface'
import { actions, places, processes, sample, samples, melting, transform, type Action, type Kind, type Place, type Step } from './cycle'

export type View = 'range'|'front'|'river'
// 取一条路径的三维轨迹，再投影到当前相机。不能把二维弧长直接当作地质时间。
type Coord = [number,number,number?]
function anchor(place:Place):Coord {
  if(place==='basalt')return lavaPoint(1)
  if(place==='surface')return weatherApproach(false,0)
  const [,x,y]=places[place]
  return [x,y]
}
const routeId=(s:Step)=>s.from.place+'-'+s.action
function trajectory(step:Step){
  const from=step.from.place, to=step.to.place
  const vec=([x,y,z=.12]:Coord)=>new THREE.Vector3(x,y,z)
  const start=vec(anchor(from)),end=vec(anchor(to))
  const curve=(...via:Coord[])=>new THREE.CatmullRomCurve3([start,...via.map(vec),end])
  const smooth=THREE.MathUtils.smoothstep
  switch(step.action){
    case 'weather':{
      const volcano=from==='basalt'
      return (p:number)=>p<.32?start:p<.48?vec(weatherApproach(volcano,(p-.32)/.16))
        :p<.84?vec(weatherDelivery(volcano,(p-.48)/.36))
        :vec(weatherDelivery(volcano,1)).lerp(end,smooth(p,.84,1))
    }
    case 'intrude':{
      const line=curve([-10,-10.1],[-7,-5.8])
      return (p:number)=>line.getPointAt(smooth(p,0,.39))
    }
    case 'erupt':return (p:number)=>{
      if(p>=.46)return vec(lavaPoint(Math.min(1,(p-.46)/.28)))
      const y=-14+26*smooth(p,0,.46)
      const x=-14+(.32*Math.sin(.57*y)+.155*Math.sin(1.6*y))*(1-smooth(y,8,12))
      const pipe=new THREE.Vector3(THREE.MathUtils.lerp(-13,x,smooth(p,0,.15)),y,.12)
      return pipe.lerp(vec(lavaPoint(0)),smooth(p,.41,.46))
    }
    case 'melt':{
      const {source,bend,arrival,release}=melting(from)
      const origin=vec(source),turn=vec(bend)
      const descent=new THREE.CatmullRomCurve3([start,from==='basalt'?vec([-20.3,-5]):start.clone().lerp(origin,.45),origin])
      const f=origin.distanceTo(turn)/(origin.distanceTo(turn)+turn.distanceTo(end))
      return (p:number)=>{
        if(p<arrival)return descent.getPointAt(smooth(p,0,arrival))
        const u=smooth(p,release,1)
        return u<f?origin.clone().lerp(turn,u/f):turn.clone().lerp(end,(u-f)/(1-f))
      }
    }
    case 'bury':return (p:number)=>start.clone().lerp(end,smooth(p,.08,.96))
    case 'expose':{
      const line=curve(...(from==='deep'?[[.5,-7],[0,-1]]:from==='sandstone'?[[9,-1],[4,2]]:[[-3,0]]) as Coord[])
      return (p:number)=>line.getPointAt(smooth(p,0,.96))
    }
    case 'metamorph':{
      const line=curve(...(from==='sandstone'?[[11,-10]]:from==='basalt'?[[-10,0],[-4,-8]]:from==='surface'?[[1,-3]]:[[-2,-8]]) as Coord[])
      return (p:number)=>line.getPointAt(smooth(p,0,.79))
    }
  }
}

// 同一位置、同一作用共用一条线，包含已出露岩石重新埋藏的两条路径。
const paths=new Map<string,{color:string,points:THREE.Vector3[]}>()
for(const kind of Object.keys(samples) as Kind[]){
  const original=sample(kind),exposed=transform(original,'expose')
  for(const m of typeof exposed==='string'?[original]:[original,exposed.to]){
    for(const a of actions){
      const step=transform(m,a)
      if(typeof step==='string'||paths.has(routeId(step)))continue
      const at=trajectory(step)
      paths.set(routeId(step),{color:processes[a][2],points:Array.from({length:101},(_,i)=>at(i/100))})
    }
  }
}
function projectPaths(project:(coord:Coord)=>number[]){
  return Array.from(paths,([id,{color,points}])=>{
    const lengths=[0]
    const vertices=points.map(({x,y,z})=>project([x,y,z]) as [number,number])
    for(let i=1;i<vertices.length;i++){
      const [x,y]=vertices[i]!,[x0,y0]=vertices[i-1]!
      lengths.push(lengths[i-1]!+Math.hypot(x-x0,y-y0))
    }
    const len=lengths[100]||1
    const i=Math.max(1,lengths.findIndex(l=>l>=len*.72))
    const [ax,ay]=vertices[i-1]!, [bx,by]=vertices[i]!
    const f=(len*.72-lengths[i-1]!)/(lengths[i]!-lengths[i-1]!||1)
    const arrowX=THREE.MathUtils.lerp(ax,bx,f), arrowY=THREE.MathUtils.lerp(ay,by,f)
    function locate(p:number){
      const time=Math.min(100,Math.max(0,p*100)), index=Math.min(99,Math.floor(time))
      const [x0,y0]=vertices[index]!,[x1,y1]=vertices[index+1]!,t=time-index
      return {x:THREE.MathUtils.lerp(x0,x1,t),y:THREE.MathUtils.lerp(y0,y1,t),
        distance:THREE.MathUtils.lerp(lengths[index]!,lengths[index+1]!,t)/len}
    }
    return {id,locate,color,d:'M'+vertices.map(v=>v.join(',')).join(' L'),
      arrow:'translate('+arrowX+' '+arrowY+') rotate('+Math.atan2(by-ay,bx-ax)*180/Math.PI+')'}
  })
}
const offsets:Record<Place,[number,number]>={
  magma:[-64,18],granite:[-68,0],basalt:[55,-32],surface:[24,-40],sand:[57,-22],sandstone:[57,14],deep:[49,26],
}
// 按初始面板占位给剖面留出空间；手动移动或折叠面板不重置镜头。
function margins(w:number,h:number){
  const stacked=w<=640&&h>=540
  if(stacked)return {left:0,right:0,top:Math.min(205,58+h*.22),bottom:158+Math.min(235,h*.26)}
  if(w<990)return {left:w<=720?.31*w+10:.303*w,right:THREE.MathUtils.clamp(.29*w,232,274)+22,top:0,bottom:0}
  return {left:THREE.MathUtils.clamp(.216*w,246,370)+.023*w,right:THREE.MathUtils.clamp(.224*w,298,395)+22,top:0,bottom:0}
}
function projectCamera(camera:THREE.Camera,w:number,h:number) {
  const {left,right}=margins(w,h)
  const project=([x,y,z=.12]:Coord)=>{
    const pt=new THREE.Vector3(x,y,z).project(camera)
    return [Math.round((pt.x+1)*w*5)/10,Math.round((1-pt.y)*h*5)/10]
  }
  const pins=(Object.keys(places) as Place[]).map(id=>{
    const [x=0,y=0]=project(anchor(id))
    let [dx,dy]=offsets[id]
    const shift=w<990?.66:1
    if(id==='basalt'&&y<100)dy=31
    // 贴近导览时向内引线，避免转动时标牌突然从岩层一侧跳到另一侧。
    if(right&&x+dx*shift>w-right-38&&dx>0){
      dy=id==='sand'?-31:29
      dx=Math.max(-54,(w-right-38-x)/shift)
    }
    if(left&&x+dx*shift<left+40&&dx<0){
      dx=Math.min(44,(left+40-x)/shift)
      dy=id==='magma'?26:-24
    }
    return {id,x,y,dx:Math.max(35-x,Math.min(w-x-35,dx*shift)),dy:dy*shift}
  })
  const routes=projectPaths(project)
  return {pins:pins.filter(pin=>pin.x>0&&pin.x<w&&pin.y>0&&pin.y<h),routes,active:(step:Step)=>routes.find(r=>r.id===routeId(step))}
}
export type Projection = ReturnType<typeof projectCamera>
export type Frame={kind:Kind,from?:Place,action:Action|'idle',p:number,elapsed:number,playing:boolean}
export function createScene(host:HTMLDivElement,get:()=>Frame,advance:(dt:number)=>void,update:(items:Projection)=>void,onDrag:()=>void) {
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true})
  const scene=new THREE.Scene(),root=new THREE.Group()
  const sun=new THREE.DirectionalLight(0xfff0d0,2)
  sun.position.set(-30,48,27)
  scene.add(root,sun,new THREE.HemisphereLight(0xfffaff,0xe1b89f,1.7))
  const surface=createSurface(root),section=createSection(root)
  const camera=new THREE.OrthographicCamera(-40,40,24,-24,.2,320)
  camera.position.set(0,11,80)
  host.appendChild(renderer.domElement)
  const control=new OrbitControls(camera,renderer.domElement)
  control.target.set(0,-3,0)
  control.enablePan=false
  control.minAzimuthAngle=-.55
  control.maxAzimuthAngle=.55
  control.minPolarAngle=.48
  control.maxPolarAngle=Math.PI/2
  control.minZoom=.85
  control.maxZoom=2.6
  control.rotateSpeed=.52
  control.update()
  let width=0,height=0,raf=0,last=0,dirty=true,disposed=false,resizePending=true
  let flight:{from:THREE.Vector3,to:THREE.Vector3,at:THREE.Vector3,target:THREE.Vector3,zoom:number,end:number,p:number}|undefined
  function go(view:View){
    const river=view==='river'
    flight={from:camera.position.clone(),to:river?new THREE.Vector3(2,62,43):new THREE.Vector3(0,view==='range'?11:-2.95,80),
      at:control.target.clone(),target:river?new THREE.Vector3(0,-2,-3):new THREE.Vector3(0,-3,0),zoom:camera.zoom,end:river?1.03:1,p:0}
    invalidate()
  }
  function frame(time:number) {
    raf=0
    if(document.hidden||disposed)return
    // 调整绘图缓冲区会清空画布，必须在同一帧完成尺寸更新、投影和绘制。
    if(resizePending)resize()
    if(!width||!height){last=0;return}
    const delta=time-last
    if(!dirty&&!flight&&delta<1000/30-1){invalidate();return}
    const dt=last?Math.min(.12,delta/1000):0
    last=time
    if(flight) {
      flight.p=Math.min(1,flight.p+dt*1.45)
      const {from,to,at,target,zoom,end,p}=flight,k=p*p*(3-2*p)
      camera.position.lerpVectors(from,to,k)
      control.target.lerpVectors(at,target,k)
      camera.zoom=THREE.MathUtils.lerp(zoom,end,k)
      camera.updateProjectionMatrix()
      control.update()
      dirty=true
      if(p>=1)flight=undefined
    }
    const playing=get().playing
    if(playing)advance(dt)
    const {action,p,from,kind,elapsed}=get()
    surface.update(elapsed,action,p,from)
    section.update(elapsed,action,p,from,kind)
    renderer.render(scene,camera)
    if(dirty){
      const edge=new THREE.Vector3(0,2,-58).project(camera)
      host.style.setProperty('--horizon',Math.max(0,(1-edge.y)*height/2-3)+'px')
      update(projectCamera(camera,width,height));dirty=false
    }
    if(get().playing||flight)invalidate()
    else last=0
  }
  function invalidate(){if(!raf&&!disposed&&!document.hidden)raf=requestAnimationFrame(frame)}
  function orbit(){dirty=true;invalidate()}
  function resize(){
    resizePending=false
    const w=host.clientWidth,h=host.clientHeight
    if(!w||!h){width=height=0;return}
    const ratio=Math.min(window.devicePixelRatio,1.7,Math.sqrt(2900000/(w*h)))
    if(width===w&&height===h&&ratio===renderer.getPixelRatio())return
    width=w;height=h
    const {left,right,top,bottom}=margins(w,h)
    const half=Math.max(23.5,19*h/Math.max(210,w-left-right),17*h/Math.max(h*.285,h-top-bottom))
    const center=(right-left)*half/h
    const shift=(top-bottom)*half/h
    camera.left=center-half*w/h;camera.right=center+half*w/h
    camera.top=half+shift;camera.bottom=shift-half
    camera.updateProjectionMatrix()
    renderer.setDrawingBufferSize(w,h,ratio)
    dirty=true
  }
  function queueResize(){resizePending=true;invalidate()}
  function visible(){last=0;if(!document.hidden)queueResize()}
  const observer=new ResizeObserver(queueResize)
  observer.observe(host)
  window.addEventListener('resize',queueResize)
  invalidate()
  document.addEventListener('visibilitychange',visible)
  control.addEventListener('start',()=>{flight=undefined;onDrag()})
  control.addEventListener('change',orbit)
  return {go,invalidate,dispose(){
    disposed=true
    cancelAnimationFrame(raf)
    observer.disconnect()
    window.removeEventListener('resize',queueResize)
    document.removeEventListener('visibilitychange',visible)
    control.dispose()
    const materials=new Set<THREE.Material>()
    scene.traverse(obj=>{
      if(obj instanceof THREE.Mesh||obj instanceof THREE.Points||obj instanceof THREE.Line){
        if(obj instanceof THREE.InstancedMesh)obj.dispose()
        obj.geometry.dispose()
        for(const m of [obj.material].flat())materials.add(m)
      }
    })
    for(const m of materials){
      for(const value of Object.values(m))if(value instanceof THREE.Texture)value.dispose()
      m.dispose()
    }
    renderer.dispose()
    renderer.domElement.remove()
  }}
}
