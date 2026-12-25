import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createDesertSky } from '@/components/common/landform-lab/sky'
import { clamp, smooth } from '@/components/common/landform-lab/math'
import { createSubduction } from './subduction'
import { surfaceHeight, channel, height, landscape, lakeX, lakeZ, lakeSurfaceY, runoffAnchor } from './landscape'
import { createEruption } from './eruption'
import { createSection } from './section'
import { evolution, front, type View, type Feature } from './lesson'

const poses:Record<View,[number,number,number,number,number,number]> = {
  overview:[8,57,132, 0,31,0],
  side:[-35,23,104, 0,16,0],
  top:[0,92,11, 0,25,0],
  section:[0,5,105, 0,1,0],
  slope:[34,39,51, 2,17,18],
  lake:[lakeX+9,49,lakeZ+36, lakeX,10,lakeZ],
}
export type Marker = { id:Feature | 'plate' | 'trench' | 'slab' | 'water' | 'melt' | 'rise' | 'land' | 'rain' | 'runoff'; x:number; y:number; dx:number; dy:number }
type State = {p:number;power:number;reach:number; lake:number; labels:boolean;spin:boolean;playing:boolean; ejecta:boolean}
export function createScene(host:HTMLDivElement, read:()=>State, tick:(dt:number)=>void,
  project:(items:Marker[])=>void, onOrbit:()=>void){
  const renderer = new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'default'})
  host.appendChild(renderer.domElement)
  const scene=new THREE.Scene()
  scene.fog=new THREE.Fog(0xc1e0ed,135,374)
  const camera=new THREE.PerspectiveCamera(43,1,.28,820)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.minDistance=15
  controls.maxDistance=192
  controls.zoomSpeed=.85
  controls.enableDamping=true
  controls.dampingFactor=.16
  controls.autoRotateSpeed=.64
  const sun=new THREE.DirectionalLight(0xffebcd,2.32)
  sun.position.set(-.65,.82,.4)
  const sky=createDesertSky(sun.position,true,true)
  const world=new THREE.Group(), slice=new THREE.Group(), fireworks=new THREE.Group()
  scene.add(world,slice,fireworks,sky.root,sun,new THREE.HemisphereLight(0xfff8ed,0xa9b8e3,1.84))
  const land=landscape(world)
  const cut=createSection(slice,height,height(0,0))
  const regionalScene=new THREE.Group()
  scene.add(regionalScene)
  const region=createSubduction(regionalScene)
  let growth=1
  const plume=createEruption(fireworks,(x,z)=>surfaceHeight(x,z,growth)-fireworks.position.y,height(0,0))
  let view:View='overview', frame=0, last=0, dirty=true, disposed=false, w=0, h=0
  const startCam=new THREE.Vector3(), startFocus=new THREE.Vector3()
  const endCam=new THREE.Vector3(), endFocus=new THREE.Vector3()
  let flight=1, resizePending=true, interacting=false
  function request(){
    if(!frame && !disposed && !document.hidden) frame=requestAnimationFrame(draw)
  }
  function invalidate(){ dirty=true; request() }
  function orbit(){ interacting=true;flight=1;onOrbit();invalidate() }
  function endOrbit(){ interacting=false;invalidate() }
  controls.addEventListener('end',endOrbit)
  controls.addEventListener('start',orbit)
  controls.addEventListener('change',invalidate)
  function go(next:View, immediate=false) {
    const section=next==='section'
    const [x,y,z,tx,ty,tz]=poses[next]
    startCam.copy(camera.position); startFocus.copy(controls.target)
    endFocus.set(tx,ty,tz)
    endCam.set(x,y,z).sub(endFocus).multiplyScalar(Math.min(1.44,Math.max(1,1.16/camera.aspect))).add(endFocus)
    // 剖面只允许在露出的岩壁前方观察，避免绕到背面。
    controls.minAzimuthAngle=section?-.31:-Infinity
    controls.maxAzimuthAngle=section?.31:Infinity
    controls.maxPolarAngle=section?1.58:1.484
    controls.minPolarAngle=section?1.28:.04
    controls.minDistance=section?38:15
    controls.maxDistance=section?143:192
    const jump=immediate || section || view==='section' || startCam.z<0
    flight=jump?1:0
    if(jump){camera.position.copy(endCam); controls.target.copy(endFocus)}
    view=next
    controls.update()
    invalidate()
  }
  // 调整缓冲区会清空画布。合并拖窗事件，在即将绘制的帧中一次完成。
  function resize(){
    resizePending=false
    const width=host.clientWidth, height=host.clientHeight
    if(!width||!height){w=h=0;return}
    const ratio=Math.min(window.devicePixelRatio,1.55,Math.sqrt(2450000/(width*height)))
    if(w===width&&h===height&&renderer.getPixelRatio()===ratio)return
    w=width; h=height
    camera.aspect=w/h
    // 竖屏的说明卡和导览卡分列上下，剖面的两块板块都要落进中间的观察区。
    if(w<=640&&h>=540){
      camera.fov=Math.max(43,Math.atan(.39*h/w)*360/Math.PI)
      camera.setViewOffset(w,h,0,h*.1,w,h)
    }else{
      camera.fov=43
      camera.clearViewOffset()
    }
    camera.updateProjectionMatrix()
    renderer.setDrawingBufferSize(w,h,ratio)
  }

  let layoutDirty=true,bounds:DOMRect[]=[]
  const overlays='.vl-story,.vl-guide,.vl-compare,.vl-mast,.vl-tools,.vl-views,.vl-deck'
  const layoutChanged=()=>{layoutDirty=true;invalidate()}
  const overlayResize=new ResizeObserver(layoutChanged)
  const overlayChanges=new MutationObserver(()=>{
    const compare=lab.querySelector('.vl-compare')
    if(compare)overlayChanges.observe(compare,{attributes:true,attributeFilter:['style','class']})
    layoutChanged()
  })
  const lab=host.parentElement!
  overlayChanges.observe(lab,{childList:true})
  for(const el of lab.querySelectorAll(overlays)){
    overlayResize.observe(el)
    overlayChanges.observe(el,{attributes:true,attributeFilter:['style','class']})
  }
  function mark(state:State){
    if(layoutDirty){
      bounds=Array.from(lab.querySelectorAll(overlays),el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height)
      layoutDirty=false
    }
    const items:Marker[]=[]
    const {p,regional}=evolution(state.p)
    const reach=state.reach
    const level=(x:number,z:number)=>surfaceHeight(x,z,growth)
    function add(id:Marker['id'],x:number,y:number,z:number,dx:number,dy:number) {
      const point=new THREE.Vector3(x,y,z).project(camera)
      const px=Math.round((point.x+1)*w*.5),py=Math.round((1-point.y)*h*.5)
      if (point.z>1||point.z< -1||px<0||py<0||px>w||py>h) return
      const sign=dx>0?1:-1
      const shift=sign*Math.min(abs(dx),w*.093)
      // 默认位置被说明卡挡住时先换侧，再沿竖向避让，不改变标注的地理锚点。
      const pad=w<=640?41:46
      for(const offset of [dy,-dy,-58,58,-85,85]){
        for(const x of [shift,-shift,sign*85,-sign*85,0]){
          const lx=clamp(px+x,pad+3,w-pad-3),ly=py+offset
          if(ly<22||ly>h-22||Math.hypot(lx-px,offset)<26)continue
          if(bounds.some(r=>lx+pad>r.left&&lx-pad<r.right&&ly+19>r.top&&ly-19<r.bottom))continue
          if(items.some(item=>abs(item.y+item.dy-ly)<35&&abs(item.x+item.dx-lx)<pad*2))continue
          items.push({id,x:px,y:py,dx:lx-px,dy:offset})
          return
        }
      }
    }
    const abs=Math.abs
    if (state.labels) {
      if(view==='section'&&regional){
        add('plate',-28,10,.3,-42,38)
        add('trench',-18,13,.3,-32,-45)
        add('land',17,17,.3,66,-40)
        if(state.p>.045)add('slab',0,-5,.3,-86,23)
        if(state.p>=.101) add('water',6,-4,.3,86,30)
        if(state.p>=.13) add('melt',8,2,.3,90,-10)
        if(state.p>=.20) add('rise',8,10,.3,-80,-29)
      }else if(view==='section'){
        add('chamber',0,-13,.3,-88,12)
        if(state.p>.295)add('vent',0,growth*16-3,.3,-85,-22)
        if(growth>.49)add('dike',11,6,.3,89,15)
        if(growth>.22)add('beds',-20,level(-20,0)*.68,.3,-64,23)
        if(growth>.03)add('rim',0,level(0,0),.3,82,-20)
      } else if (view==='lake') {
        const t=state.lake
        add('lake',lakeX,lakeSurfaceY(lakeX,lakeZ,t),lakeZ,82,43)
        if(t>=.515&&t<.97)add('rain',lakeX+6,21,lakeZ-2,65,-24)
        if(t>=.56&&t<.97)add('runoff',...runoffAnchor(t),-70,-36)
      } else {
        const active=p>.31&&p<.81
        if(view!=='slope'&&view!=='top'&&active&&state.ejecta&&state.power>.16)
          add('ash',3,level(0,0)+12+state.power*10,0,84,-21)
        if(view!=='slope'&&growth>.015) add('rim',-3,level(-3,4),4,-82,-30)
        const lavaFront=front(p,reach)*(.45+.55*growth)
        if(lavaFront>5.4) {
          const r=clamp(lavaFront*.76,5.4,35)
          const angle=.19+channel(r)
          const x=Math.sin(angle)*r,z=Math.cos(angle)*r
          add('lava',x,level(x,z)+.2,z,88,32)
        }
        if(view!=='top'&&view!=='slope'&&growth>.15)add('cone',-17,level(-17,12),12,-76,32)
      }
    }
    project(items)
  }

  function draw(now:number){
    frame=0
    if(document.hidden||disposed) return
    if(!resizePending && !interacting && flight>=1 && read().playing && last && now-last<31){request();return}
    if(resizePending)resize()
    if(!w||!h){last=0;return}
    const dt=last?Math.min(.1,(now-last)/1000):0
    last=now
    if(read().playing) tick(dt)
    const s=read()
    const cycle=evolution(s.p)
    growth=cycle.growth
    if(flight<1){
      flight=Math.min(1,flight+dt*1.05)
      const f=smooth(0,1,flight)
      controls.target.lerpVectors(startFocus,endFocus,f)
      camera.position.lerpVectors(startCam,endCam,f)
    }
    const section=view==='section'
    controls.autoRotate=s.spin&&!section&&flight>=1
    controls.target.x=clamp(controls.target.x,-71,65)
    controls.target.y=clamp(controls.target.y,section?-20:2,48)
    controls.target.z=clamp(controls.target.z,section?0:-55,section?0:55)
    dirty=false
    controls.update(dt)
    if(!section){
      const {x,z}=camera.position
      const nearLake=Math.abs(x-lakeX)<14&&Math.abs(z-lakeZ)<14
      const min=(nearLake?lakeSurfaceY(x,z,s.lake):surfaceHeight(x,z,growth))+1.7
      if(camera.position.y<min){
        camera.position.y=min
        camera.lookAt(controls.target)
      }
    }
    const regional=cycle.regional&&section
    regionalScene.visible=regional
    world.visible=!regional
    slice.visible=section&&!regional
    fireworks.visible=s.ejecta && view!=='lake'&&!regional
    const time=cycle.p*48
    if(regional)region.update(s.p/.25)
    else {
      land.update(cycle.p,time,s.power,s.reach,section,s.lake,growth,view==='lake')
      if(section) cut.update(cycle.p,time,s.power,growth)
      if(fireworks.visible) {
        fireworks.position.y=surfaceHeight(0,0,growth)-height(0,0)
        plume.update(cycle.p,time,s.power,section)
      }
    }
    renderer.render(scene,camera)
    mark(s)
    if(dirty||flight<1||s.playing||controls.autoRotate) request()
    else last=0
  }
  function visibility(){last=0; if(!document.hidden) invalidate()}
  const observer=new ResizeObserver(()=>{resizePending=true;layoutChanged()})
  observer.observe(host)
  document.addEventListener('visibilitychange',visibility)
  if(host.clientHeight)camera.aspect=host.clientWidth/host.clientHeight
  go('overview',true)
  return {
    go,invalidate,
    dispose(){
      disposed=true
      cancelAnimationFrame(frame)
      observer.disconnect();overlayResize.disconnect();overlayChanges.disconnect()
      document.removeEventListener('visibilitychange',visibility)
      controls.removeEventListener('change',invalidate)
      controls.removeEventListener('start',orbit)
      controls.removeEventListener('end',endOrbit)
      controls.dispose()
      scene.remove(sky.root)
      sky.dispose();land.dispose()
      const resources=new Set<THREE.BufferGeometry|THREE.Material|THREE.Texture>()
      scene.traverse(obj=>{
        if(obj instanceof THREE.InstancedMesh) obj.dispose()
        if(obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line){
          resources.add(obj.geometry)
          for(const m of Array.isArray(obj.material)?obj.material:[obj.material]){
            if(m.map) resources.add(m.map)
            resources.add(m)
          }
        }
      })
      resources.forEach(item=>item.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
