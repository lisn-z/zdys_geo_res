import * as THREE from 'three'
import {currentPass} from './flow'
import { createPlanet } from './planet'
import { createPeru } from './peru'
import { atlas, ink } from './overlay'
import { at, clamp, projection, routes, wrap } from './projection'
import { centers, type State } from './lesson'

const smooth = (t:number) => t*t*(3-2*t)
const fov = 36
const target = new THREE.Vector3(-.3,-.8,0)
type Pose = { lon:number; lat:number; flat:number; zoom:number; pan:number }
type Label = [number,number,number,number,string,string,number,number]

// 剖面标注固定在模型坐标上，随镜头投影。标注出现时间与模型中的可见对象一致。
const markers:Label[]=[
  [0,4.31,1.12,.1,'秘鲁海岸','#fff7d9',0,-44],
  [0,-1.36,1.2,-2.6,'东南信风','#e9ddff',57,-47],
  [.24,-1.17,.15,1.42,'表水离岸','#e4ffff',22,-27],
  [.44,.32,-.69,2.52,'冷水上涌','#9bfaff',58,24],
  [.49,-1.64,-1.67,2.38,'营养盐','#ffdf89',-18,40],
  [.66,-1.4,-.34,2.37,'浮游生物','#d0ff86',-27,22],
  [.84,-3.52,-1.03,2.32,'鱼群','#e6f7ff',-41,38],
  [.9,-3.54,.6,.06,'渔船','#ffefca',-20,-54],
]

export function mountOcean(root: HTMLElement, surface:HTMLCanvasElement, layer:HTMLCanvasElement,
  s: State, pick:(id:string)=>void, onLoss?:(lost:boolean)=>void) {
  const renderer = new THREE.WebGLRenderer({canvas:surface, alpha:true, antialias:true})
  const camera = new THREE.PerspectiveCamera(fov,1,.01,210)
  const earth = new THREE.Scene(), coast = new THREE.Scene()
  let dirty=true, disposed=false, frame=0, contextLost=false
  let resolutionLimit=1.65
  const planet=createPlanet(earth,()=>{dirty=true})
  const flow=currentPass(renderer)
  const globe=projection(planet.surface,camera)
  let peru: ReturnType<typeof createPeru> | undefined
  const ctx=layer.getContext('2d')!
  const overlay=atlas(ctx,s)
  let width=1, height=1, areaW=1, areaH=1, cx=0, cy=0, scale=1, stacked=false
  let stamp=0, clock=0, lastKey='', yaw=-.071, pitch=.365, localZoom=1
  let coastShot=0, shotMix=0, underMix=0
  const home:Pose={lon:-125,lat:-7,flat:0,zoom:1,pan:0}
  let pose={...home}
  let tween:{from:Pose; to:Pose; start:number; duration:number}|null=null
  function move(to:Pose, duration=780) {
    to.lon = pose.lon+wrap(to.lon-pose.lon)
    tween={from:{...pose},to,start:performance.now(),duration}
  }
  // 横跨太平洋的长路线贴近球缘，绕极流在展开图两侧接续。自动取景为白圈留边，
  // 只在选择路线和视口变化时计算，用户仍可自由放大或拖动。
  let autoZoom:number|undefined
  function fitTrace(view:Pose){
    if(autoZoom===undefined)return
    view.zoom=autoZoom
    if(view.flat && s.id==='acc'){
      view.zoom=Math.min(view.zoom,(areaW-22)/Math.max(1,Math.min(areaW*.966,areaH*1.96)))
    } else if(!view.flat && ['pacific-nec','pacific-counter','pacific-sec'].includes(s.id)){
      view.zoom=Math.min(view.zoom,(areaW-22)/Math.max(1,Math.min(areaH*.98,areaW*.97)))
    }
    view.zoom=Math.max(.75,view.zoom)
  }
  function focus(whole=false, instant=false) {
    if(s.view==='peru'){
      // 进剖面时保存飞行的目标机位，返回后不会停在半展开或上一个大洋。
      if(tween)pose=tween.to
      sceneAngle(0);tween=null;dirty=true;return
    }
    const path=routes[s.season].find(r=>r.current.id===s.id)!
    const mid=at(path.points,.5)
    let [lon,lat]=centers[s.basin]
    if(!whole && s.basin!=='southern'){lon=mid.lon;lat=mid.lat}
    if(whole && s.basin==='pacific' && s.id!=='peru'){lon=-175;lat=24}
    const map=s.view==='map'
    const flatLon=mapCenter()
    // 窄屏单独观察季风时，给季风箭头与洋流追踪点留出读图空间。
    const monsoon=map && !whole && s.id==='monsoon' && s.winds
    const magnify=monsoon?clamp(920/Math.max(1,Math.min(areaW*.966,areaH*1.96)),1,3):1
    const next={lon:map?flatLon:lon, lat:map?0:lat, zoom:map?magnify:whole||s.basin==='southern'?1:1.12,flat:map?1:0,
      pan:Math.min(.06*magnify,(magnify-1)*.5)}
    autoZoom=next.zoom
    fitTrace(next)
    if(instant){pose=next;tween=null;dirty=true}
    else move(next,Math.abs(next.flat-pose.flat)>.1?1150:720)
  }
  function frameTrace(){
    if(s.view==='globe'){focus();return}
    if(s.view!=='map')return
    // 已放大的地图能容纳剩余路线时保留用户机位，白圈会移出画面时才重新定位。
    const next=tween?.to??pose
    const size=Math.min(areaW*.966,areaH*1.96)
    const route=routes[s.season].find(r=>r.current.id===s.id)!
    const start=Math.floor((route.points.length-1)*s.progress)
    for(let i=start;i<route.points.length;i++){
      const {lon,lat}=route.points[i]!
      const x=wrap(lon-next.lon)*size*next.zoom/360
      const y=(next.pan/2-lat*next.zoom/360)*size
      if(Math.abs(x)>areaW/2-10 || Math.abs(y)>areaH/2-10){focus();break}
    }
  }
  // 太平洋居中时在大西洋中部切开，与教材图 4-16 的布局对应。
  function mapCenter(){return s.basin==='atlantic'?-31:s.basin==='indian'?82:150}
  function sceneAngle(i:number){
    coastShot=i; yaw=-.071;pitch=.365;localZoom=1;dirty=true
  }
  function changeView() {
    if (s.view==='peru') {focus();return}
    // 保留先前看向的海域；仅把多余的俯仰角在展开时收平。
    const map=s.view==='map'
    if(!map && pose.flat===0) {tween=null;dirty=true;return}
    // 两种进入路径共用相机目标，球面选中季风后再展开也保持足够的读图尺度。
    focus()
  }
  function reset() {
    autoZoom=undefined;pose={...home}; tween=null; dirty=true; yaw=-.071;pitch=.365;localZoom=1;clock=0;coastShot=shotMix=underMix=0
  }
  function zoom(factor:number) {
    if(s.view==='peru')localZoom=clamp(localZoom*factor,.78,1.65)
    else {
      autoZoom=undefined
      const next=tween?.to||pose
      next.zoom=clamp(next.zoom*factor,.75,3)
      next.pan=clamp(next.pan,-Math.max(0,next.zoom-1)*.5,Math.max(0,next.zoom-1)*.5)
    }
    dirty=true
  }
  function resize(){
    const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight)
    if(contextLost)return
    const dpr=Math.min(resolutionLimit,window.devicePixelRatio||1,Math.max(1,Math.sqrt(3400000/(w*h))))
    if(w!==width || h!==height || scale!==dpr){
      width=w;height=h;scale=dpr
      // 同时更新像素比和尺寸，避免先按旧视口分配一次中间缓冲。
      renderer.setDrawingBufferSize(width,height,scale)
      layer.width=Math.round(w*scale);layer.height=Math.round(h*scale)
      ctx.setTransform(scale,0,0,scale,0,0)
    }
    // CSS 决定预留的教学区。面板折叠、移动和缩放不重设绘图缓冲或相机。
    const region=root.querySelector('.oc-window')!.getBoundingClientRect()
    const box=root.getBoundingClientRect()
    areaW=region.width;areaH=region.height
    cx=region.left-box.left+areaW/2;cy=region.top-box.top+areaH/2
    fitTrace(tween?.to??pose)
    stacked=w<=800;dirty=true
    // ResizeObserver 在合成前触发，尺寸改变会清空 WebGL 及标注画布，必须同一帧补画。
    if(frame)paint()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(root);observer.observe(root.querySelector('.oc-window')!)
  resize()
  function cameraAt(x:number,y:number,angle:number,zoom:number) {
    camera.fov=angle;camera.zoom=zoom
    camera.setViewOffset(width,height,width/2-x,height/2-y,width,height)
  }
  function globeFrame(){
    const {flat,zoom,lat,lon,pan}=pose
    const f=height/(2*Math.tan(fov*Math.PI/360))
    const diameter=Math.max(1,Math.min(areaH*.98,areaW*.97))
    const mapW=Math.max(1,Math.min(areaW*.966,areaH*1.96))
    const d=THREE.MathUtils.lerp(Math.hypot(1,2*f/diameter),2*Math.PI*f/mapW,flat)
    const y=cy+pan*mapW/2*flat
    camera.position.set(0,0,d);camera.quaternion.identity()
    cameraAt(cx,y,fov,zoom)
    globe.roll(lon,lat,flat);planet.setFlat(flat)
    const hatchPitch=clamp(THREE.MathUtils.lerp(diameter/84,mapW/155,flat)*zoom,4.5,9)
    planet.setRegions(s.upwelling, s.season==='summer', s.fishing?hatchPitch*scale:0)
    const legend=root.querySelector('.oc-legend')?.getBoundingClientRect()
    const bands=overlay.layout(globe.screen(lon,lat,flat,cx,y,height),flat,width,height,(flat>.5?mapW:diameter)*zoom,areaW,legend)
    flow.update(earth,camera,bands,width,height)
  }
  const pin=new THREE.Vector3()
  function localFrame(){
    peru ||= createPeru(coast)
    peru.update(s.progress,s.wind,clock,underMix)
    target.set(-.3-1.73*underMix,-.8+.71*shotMix-.48*underMix,-1.13*shotMix+2.4*underMix)
    camera.position.setFromSphericalCoords(14.24+1.85*shotMix-4.9*underMix, Math.PI/2-(Math.max(pitch,underMix*.342)-.147+.79*shotMix-.155*underMix),yaw+.042).add(target)
    camera.lookAt(target)
    const span=Math.max(1,Math.min(areaH*1.09,areaW/1.43))
    cameraAt(cx,cy,30,span/height*localZoom)
    renderer.render(coast,camera)
    if(!s.names)return
    for(const [start,x,y,z,name,color,dx,dy] of markers) {
      if(s.progress<start || (shotMix>.6 && start>=.44 && start<.9)) continue
      if(underMix>.5 && (start<.4 || start>=.9)) continue
      if(name==='东南信风')pin.copy(peru.windAnchor)
      else if(name==='表水离岸')pin.copy(peru.surfaceAnchor)
      else if(name==='冷水上涌')pin.copy(peru.upwellingAnchor)
      else if(name==='鱼群')pin.copy(peru.fishAnchor)
      else if(name==='营养盐')pin.copy(peru.nutrientAnchor)
      else pin.set(x,y,z)
      pin.project(camera)
      const a=(pin.x+1)*.5*width, b=(1-pin.y)*.5*height
      const font=stacked?10:13, tw=name.length*font+14, th=font+10
      const px=clamp(a+dx*(stacked?.66:1),tw/2+3,width-tw/2-3), py=b+dy*(stacked?.72:1)
      if (a<0 || a>width || b<0 || b>height || py<th/2 || py>height-th/2)continue
      ctx.strokeStyle=color;ctx.lineWidth=1.3
      ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(px,py);ctx.stroke()
      ctx.beginPath();ctx.arc(a,b,2.8,0,2*Math.PI);ctx.fillStyle=color;ctx.fill()
      ctx.fillStyle='#06273de6';ctx.beginPath();ctx.roundRect(px-tw/2,py-th/2,tw,th,6);ctx.fill()
      ink(ctx,name,px,py+1,color,font,true)
    }
  }
  function tick(now:number) {
    if(disposed)return
    frame=requestAnimationFrame(tick)
    if(document.hidden || contextLost){stamp=0;return}
    if(!dirty && !tween && now-stamp<32)return
    const dt=stamp?Math.min(.12,(now-stamp)/1000):0
    stamp=now
    if(s.moving)clock+=dt
    if(s.playing){
      s.progress=Math.min(1,s.progress+dt*s.speed/(s.view==='peru'?24:12))
      if(s.progress>=1)s.playing=false
    }
    if(tween){
      const t=smooth(clamp((now-tween.start)/tween.duration,0,1))
      const {from,to}=tween
      for(const key of Object.keys(pose) as (keyof Pose)[])pose[key]=t===1?to[key]:THREE.MathUtils.lerp(from[key],to[key],t)
      if(t===1)tween=null
      dirty=true
    }
    const key=[s.view,s.season,s.id,s.names,s.fishing,s.parallels,s.winds,s.upwelling,s.wind,s.moving].join()
    if(key!==lastKey){dirty=true;lastKey=key}
    if(s.view==='peru'){
      const top=coastShot===1?1:0, below=coastShot===2?1:0
      if(top!==shotMix||below!==underMix) {
        const factor=1-Math.exp(-dt*7)
        shotMix=Math.abs(shotMix-top)<.001?top:THREE.MathUtils.lerp(shotMix,top,factor)
        underMix=Math.abs(underMix-below)<.001?below:THREE.MathUtils.lerp(underMix,below,factor)
        dirty=true
      }
    }
    if(!dirty&&!s.moving&&lastProgress===s.progress) return
    lastProgress=s.progress
    paint()
  }
  function paint(){
    ctx.clearRect(0,0,width,height)
    if(s.view==='peru') localFrame()
    else {
      if(dirty)globeFrame()
      flow.render(clock)
      overlay.draw(clock)
    }
    dirty=false
  }
  let lastProgress=-1
  frame=requestAnimationFrame(tick)
  const abort=new AbortController()
  const opts={signal:abort.signal}
  const touches=new Map<number,[number,number]>()
  let travelled=0
  function distance() {
    const [p,q]=[...touches.values()]
    return p&&q ? Math.hypot(q[0]-p[0],q[1]-p[1]) : 0
  }
  layer.addEventListener('pointerdown',e=>{
    if(e.button!==0)return
    layer.setPointerCapture(e.pointerId)
    touches.set(e.pointerId,[e.clientX,e.clientY])
    travelled=touches.size>1?12:0
    layer.style.cursor='grabbing'
  },opts)
  layer.addEventListener('pointermove',e=>{
    const prev=touches.get(e.pointerId)
    if(!prev) {
      layer.style.cursor = s.view!=='peru' && overlay.hit(e.offsetX,e.offsetY)?'pointer':'grab'
      return
    }
    const before=distance(), dx=e.clientX-prev[0],dy=e.clientY-prev[1]
    touches.set(e.pointerId,[e.clientX,e.clientY])
    travelled+=Math.hypot(dx,dy)
    if(before>0){zoom(distance()/before);return}
    if(s.view==='peru'){
      yaw=clamp(yaw-dx*.003,-.31,.26);pitch=clamp(pitch+dy*.002,.261,.551)
    } else {
      if(tween && pose.flat!==tween.to.flat)return
      autoZoom=undefined
      tween=null
      if(pose.flat){
        const w=Math.min(areaW*.966,areaH*1.96)
        pose.lon=wrap(pose.lon-360*dx/w/pose.zoom)
        const limit=Math.max(0,pose.zoom-1)*.5
        pose.pan=clamp(pose.pan+2*dy/w,-limit,limit)
      }else{
        const gain=110/Math.min(areaW,areaH)/pose.zoom
        pose.lon=wrap(pose.lon-dx*gain);pose.lat=clamp(pose.lat+dy*gain,-87,87)
      }
    }
    dirty=true
  },opts)
  layer.addEventListener('pointerup',e=>{
    if(touches.has(e.pointerId) && travelled<6 && s.view!=='peru'){
      const id=overlay.hit(e.offsetX,e.offsetY)
      if(id)pick(id)
    }
    touches.delete(e.pointerId);layer.style.cursor='grab'
  },opts)
  layer.addEventListener('lostpointercapture',e=>touches.delete(e.pointerId),opts)
  layer.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.001))},{...opts,passive:false})
  surface.addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    contextLost=true;stamp=0
    onLoss?.(true)
  },opts)
  surface.addEventListener('webglcontextrestored',()=>{
    // Three 已重建渲染器。按最新视口重绘底图和标注，保留播放进度及观察位置。
    contextLost=false;resolutionLimit=1
    resize()
    onLoss?.(false)
  },opts)
  return {focus,frameTrace,changeView,reset,zoom,sceneAngle,ready:planet.ready,dispose(){
    disposed=true;cancelAnimationFrame(frame);abort.abort();observer.disconnect()
    flow.dispose();planet.dispose();peru?.dispose();renderer.dispose()
  }}
}