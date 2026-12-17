import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { defaults, state, substrate, type CoastState } from './coast'
import { drift, lighthouse } from './drift'
import { addGrove } from './grove'
import { makeTerrain } from './terrain'
import { addSky } from './paint'
import { sites, type View, type Topic } from './lesson'

const cameras:Record<View,[number, number, number, number, number, number]>={
  overview:[-8,0,-5, -52,74,114],
  top:[-6,0,1, -6,131,1.5],
  waves:[-60,0,6,-55,20,28],
  beach:[-60,0,5,-51,12,29],
  gravel:[-71.6,.6,.3,-64,9.2,9.2],
  offshore:[-61,0,6,-56,20,26],
  spit:[-31,0,7,-21,34,43],
  bar:[10,0,3,4,27,44],
  lagoon:[11,0,-1,25,38,21],
  flat:[-23,0,-3,-30,23,22],
  link:[44,0,11,57,38,41],
}
export function createCoast(host:HTMLElement, select:(id:Topic)=>void, manual:()=>void) {
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
  const scene=new THREE.Scene()
  scene.fog=new THREE.FogExp2(0xa6d6ea,.0029)
  const camera=new THREE.PerspectiveCamera(45,1,.5,1150)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.minDistance=8
  controls.maxDistance=242
  controls.maxPolarAngle=1.32
  controls.enableDamping=true
  controls.dampingFactor=.16
  controls.panSpeed=.58
  const sun=new THREE.DirectionalLight(0xffeed7,1.88)
  sun.position.set(-55,72,34)
  scene.add(sun,new THREE.HemisphereLight(0xf2fcff,0xf5dca1,1.66))
  const sky=addSky(scene)
  addGrove(scene,substrate)
  const ground=makeTerrain(scene)
  lighthouse(scene)
  const sand=drift(scene,ground.surface)
  host.append(renderer.domElement)
  let model=state(1,defaults), view:View='overview', tags=true,flow=true,panel=true,story=true
  let w=1,h=1,last=0,raf=0,dirty=true,clock=0,hidden=false,dragging=false,disposed=false
  let resizePending=true,groundPending=true,manualView=false,movingUntil=0
  const from=new THREE.Vector3(),to=new THREE.Vector3(),look=new THREE.Vector3(),start=new THREE.Vector3()
  let flight=0
  function frameView(id:View,instant=false) {
    view=id
    manualView=false
    controls.update()
    from.copy(camera.position);start.copy(controls.target)
    const mobile=w/h<.85
    const [x,y,z,cx,cy,cz]=mobile&&id==='overview'?[0,0,6,119,117,31] as const:cameras[id]
    look.set(x,y,z);to.set(cx,cy,cz).sub(look)
    // 两侧均为悬浮控件。固定构图边距，折叠面板时只重新避让标注。
    const available=w>850?w-286:w
    const ratio=available/h
    const full=id==='overview'||id==='top'
    to.multiplyScalar(mobile&&id==='overview'?1:Math.min(full?1.95:1.45,Math.max(.93,(full?1.33:1.02)/ratio))).add(look)
    flight=instant?0:performance.now()
    if(instant){camera.position.copy(to);controls.target.copy(look);controls.update()}
    dirty=true
  }
  function compose(){
    const offset=w>850?Math.min(130,(w-850)*.34):0
    camera.setViewOffset(w,h,offset,Math.min(29,h*.04),w,h)
    dirty=true
  }
  // 改动画布尺寸会清空上一帧。只在即将绘制的帧内调整一次，避免限帧期间显示空画布。
  function resize(){
    resizePending=false
    const width=host.clientWidth,height=host.clientHeight
    if(!width||!height)return
    const ratio=Math.min(devicePixelRatio,1.5,Math.sqrt(1900000/(width*height)))
    if(width===w&&height===h&&ratio===renderer.getPixelRatio())return
    w=width;h=height
    renderer.setDrawingBufferSize(w,h,ratio)
    compose()
    if(!manualView&&!flight&&(view==='overview'||view==='top'))frameView(view,true)
  }
  function onStart(){flight=0;dragging=true;manualView=true;manual()}
  function onEnd(){dragging=false}
  function mark(){dirty=true;movingUntil=performance.now()+80}
  controls.addEventListener('start',onStart)
  controls.addEventListener('end',onEnd)
  controls.addEventListener('change',mark)
  const resizeObserver=new ResizeObserver(()=>{resizePending=true})
  resizeObserver.observe(host)
  const anchors=sites(model).map(pt=>{
    const b=document.createElement('button')
    b.className='deposition-label'
    b.type='button'
    b.onclick=()=>select(pt.id)
    host.append(b)
    return {b,pt:new THREE.Vector3(),id:pt.id,lift:0}
  })
  function update(s:CoastState,labels:boolean,grains:boolean,hasPanel:boolean,hasStory:boolean){
    panel=hasPanel
    if(model!==s)groundPending=true
    model=s;flow=grains;tags=labels;story=hasStory
    dirty=true
  }
  function updateGround(){
    groundPending=false
    ground.update(model)
    const points=sites(model)
    anchors.forEach(({b,pt},i)=>{
      const a=points[i]!
      if(b.textContent!==a.name)b.textContent=a.name
      b.dataset.detail=a.name==='潮沟'?'flat':a.name==='滩肩'?'gravel':a.name==='沿岸槽'?'offshore':''
      pt.set(a.x,Math.max(model.tide,ground.surface(a.x,a.z))+.18,a.z)
    })
    dirty=true
  }
  const screen=new THREE.Vector3(),lo=new THREE.Vector3(-94,-1,-40),hi=new THREE.Vector3(94,20,55)
  function annotate(){
    const occupied:[number,number][]=[]
    const compact=w<740
    for(const a of anchors){
      screen.copy(a.pt).project(camera)
      const x=(screen.x+1)*w/2,y=(1-screen.y)*h/2
      // 密集处延长较远点的引线，保留潟湖和沙坝这两个相邻标注。
      const detail=a.b.dataset.detail
      const visible=!detail||detail===view&&(
        detail==='flat'?model.mud>.8&&model.tide<=0:detail==='gravel'?model.gravel>.32:model.offshore>.45)
      const clear=tags&&visible&&screen.z<1&&screen.z>0&&x>46&&x<w-(panel&&w>850?354:46)&&y<h-130
      const gap=a.lift?0:7
      const lift=clear&&[a.lift,22,51,78].find(d=>d>0&&y-d>90+gap&&
        !(story&&x<Math.min(w-20,411)&&y-d<(compact?309:441))&&
        !occupied.some(([px,py])=>Math.abs(x-px)<87+gap&&Math.abs(y-d-py)<38+gap))
      if(a.b.hidden!==!lift)a.b.hidden=!lift
      a.lift=lift||0
      if(!lift)continue
      occupied.push([x,y-lift])
      a.b.style.setProperty('--stem',lift+'px')
      a.b.style.transform='translate3d('+x+'px,'+(y-lift)+'px,0) translate(-50%,-100%)'
    }
  }
  function draw(now:number){
    if(disposed||document.hidden)return
    raf=requestAnimationFrame(draw)
    if(hidden)return
    const interval=dragging||now<movingUntil?15:flight||dirty?28:48
    if(!resizePending&&now-last<interval)return
    if(resizePending)resize()
    if(groundPending)updateGround()
    clock+=Math.min(.08,(now-last)*.001);last=now
    if(flight){
      const u=THREE.MathUtils.clamp((now-flight)/930,0,1)
      const v=u*u*(3-2*u)
      camera.position.lerpVectors(from,to,v)
      camera.position.y+=Math.sin(v*Math.PI)*10
      controls.target.lerpVectors(start,look,v)
      if(u===1)flight=0
    }
    controls.update()
    controls.target.clamp(lo,hi)
    camera.position.y=Math.max(camera.position.y,substrate(camera.position.x,camera.position.z)+2,2.5)
    camera.lookAt(controls.target)
    ground.tick(clock)
    sand(model,clock,flow)
    sky.position.copy(camera.position)
    renderer.render(scene,camera)
    if(dirty)annotate()
    dirty=false
  }
  function visibility(){
    cancelAnimationFrame(raf)
    if(!document.hidden)raf=requestAnimationFrame(draw)
  }
  function lost(e:Event){e.preventDefault();hidden=true}
  function restored(){hidden=false;mark()}
  document.addEventListener('visibilitychange',visibility)
  renderer.domElement.addEventListener('webglcontextlost',lost)
  renderer.domElement.addEventListener('webglcontextrestored',restored)
  raf=requestAnimationFrame(draw)
  return {frameView,update,dispose(){
    disposed=true
    cancelAnimationFrame(raf)
    resizeObserver.disconnect()
    document.removeEventListener('visibilitychange',visibility)
    renderer.domElement.removeEventListener('webglcontextlost',lost)
    renderer.domElement.removeEventListener('webglcontextrestored',restored)
    controls.dispose()
    const seen=new Set<THREE.BufferGeometry|THREE.Material>()
    scene.traverse(obj=>{
      if(obj instanceof THREE.Mesh||obj instanceof THREE.Points){
        if(obj instanceof THREE.InstancedMesh)obj.dispose()
        seen.add(obj.geometry)
        if(Array.isArray(obj.material))obj.material.forEach(m=>seen.add(m))
        else seen.add(obj.material)
      }
    })
    seen.forEach(item=>item.dispose())
    renderer.dispose()
    host.replaceChildren()
  }}
}
