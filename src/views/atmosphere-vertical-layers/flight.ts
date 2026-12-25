import * as THREE from 'three'
import { clamp, hash, mix, smooth } from '@/components/common/landform-lab/math'
import { createSky } from './sky'
import { createClouds } from './clouds'
import { createTravelers } from './travelers'
import { createOrbitView, overviewFrame, relayAltitude } from './orbit'
import { createValley } from './valley'
import { layers, layerAt } from './science'

// 右侧每段代表一层。按层分配行程，让较薄的对流层也能精细控制。
export function toDial(km:number) {
  const i=layerAt(km), layer=layers[i]!
  return clamp(i+(km-layer.bottom)/(layer.top-layer.bottom),0,5)
}
export function toHeight(value:number) {
  const u=clamp(value,0,5)
  const i=Math.min(4,Math.floor(u)),l=layers[i]!
  // 消除刻度换算的浮点尾差，避免 4.2 映成 1000.0000000000005 km 而提前隐藏读数。
  return Math.round(mix(l.bottom,l.top,u-i)*1e9)/1e9
}
type Flight={km:number, inversion:boolean, phenomena:boolean, moving:boolean, mixing:boolean, polar:boolean}
function tracer(scene:THREE.Scene){
  const dots=new THREE.BufferGeometry()
  const count=1080
  const pos=new THREE.BufferAttribute(new Float32Array(count*3),3)
  dots.setAttribute('position',pos)
  const dust=new THREE.Points(dots,new THREE.PointsMaterial({
    color:0xffdb8a,size:.014,transparent:true,opacity:.88,depthWrite:false,
  }))
  dust.material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      'diffuseColor.a*=1.-smoothstep(.075,.5,length(gl_PointCoord-.5));\n#include <opaque_fragment>')
  }
  dust.frustumCulled=false
  scene.add(dust)
  return (state:Flight,time:number)=>{
    dust.visible=state.mixing&&state.km<2
    if(!dust.visible)return
    for(let i=0;i<count;i++){
      const age=(hash(i)+time*.088)%1
      const spread=hash(i+1)*.74-.37
      const x=spread*(.12+age)+.11*age*Math.sin(8*age+i)
      const y=.065+(state.inversion?.19:1.18)*age*(.51+.48*hash(i+2))
      pos.setXYZ(i,x+.24*age,y,-.79-hash(i+3)*.4)
    }
    pos.needsUpdate=true
  }
}

function aimTilt(km:number,width:number){
  // 竖屏浮卡占据上半屏，让地平线和极光带落在面板下方。
  const portrait=(1-smooth(550,730,width))*(.235*smooth(40,100,km)*(1-smooth(440,950,km))
    +.23*smooth(510,1150,km)*(1-smooth(1200,1900,km)))
  return .105-portrait+.17*smooth(.22,3.8,km)-.178*smooth(10,64,km)+.145*smooth(90,205,km)+1.325*smooth(230,1980,km)
}
export function createFlight(host:HTMLDivElement,read:()=>Flight,frame:(dt:number)=>void,step:(d:number)=>void){
  const scene=new THREE.Scene()
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false})
  const camera=new THREE.PerspectiveCamera(63,1,.005,450)
  const canvas=renderer.domElement
  host.appendChild(canvas)
  let raf=0, clock=0, last=0, disposed=false
  const valley=new THREE.Group(),clouds=new THREE.Group(),objects=new THREE.Group()
  scene.add(valley,clouds,objects)
  const view=createOrbitView()
  const sky=createSky(scene,redraw,view.eyeKm)
  const ground=createValley(valley)
  const vapour=createClouds(clouds)
  const models=createTravelers(objects,camera,view)
  const particles=tracer(scene)
  let yaw=0, pitch=0
  let width=0, height=0, orbitFov=111, orbitShift=0, pendingSize=true
  let frameBox=overviewFrame(1,1)
  let aim: {yaw:number,pitch:number,elapsed:number,duration:number}|undefined
  let evening=0, polar=0, lastKm=-1
  let pointer:number|undefined, x=0, y=0
  function redraw(){
    if(!disposed&&!raf&&!document.hidden) raf=requestAnimationFrame(render)
  }
  function resize(){
    pendingSize=false
    const w=host.clientWidth,h=host.clientHeight
    if(!w||!h)return false
    const ratio=Math.min(1.5,window.devicePixelRatio,Math.sqrt(2100000/(w*h)))
    if(w===width&&h===height&&ratio===renderer.getPixelRatio())return true
    width=w
    height=h
    frameBox=overviewFrame(w,h)
    // 竖屏按可见宽度取景，给右侧分层导航留出位置。
    orbitShift=w<h?Math.min(48,w*.13):w*.037
    const span=Math.min(1,(w-2*orbitShift)/h)
    orbitFov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(59.2))/span))
    renderer.setDrawingBufferSize(w,h,ratio)
    return true
  }
  // 改写 canvas 的宽高会清空图像，等通过限帧判断后再与重绘一起完成。
  const resizeObserver=new ResizeObserver(()=>{pendingSize=true;redraw()})
  resizeObserver.observe(host)
  function render(now:number){
    raf=0
    if(document.hidden||disposed)return
    const busy=pointer!==undefined || read().moving || aim || read().km!==lastKm
    if(!pendingSize&&last && now-last<(busy?15:49)){redraw();return}
    if(pendingSize&&!resize())return
    const dt=last?clamp((now-last)/1000,0,.12):0
    last=now
    frame(dt)
    const state=read()
    const {km,inversion,phenomena}=state
    lastKm=km
    if(aim){
      aim.elapsed+=dt
      const remain=1-smooth(0,aim.duration,aim.elapsed)
      yaw=aim.yaw*remain;pitch=aim.pitch*remain
      if(!remain)aim=undefined
    }
    // 夜景、极光情境的淡入淡出独立于测量模式，避免跨界时整帧明灭。
    const advance=(v:number,goal:number)=>v+clamp(goal-v,-dt*1.4,dt*1.4)
    evening=advance(evening,+inversion)
    polar=advance(polar,+state.polar)
    const changing=evening!==+inversion || polar!==+state.polar
    const night=smooth(0,1,evening)*(1-smooth(2,8,km))
    const animate=phenomena || state.mixing
    if(animate)clock+=dt
    camera.position.set(0,Math.max(.035,km),0)
    const orbit=smooth(230,1980,km)
    view.update(km,width,width/height)
    const {overview}=view
    const tilt=mix(aimTilt(km,width),Math.PI/2,overview)
    camera.fov=mix(63,orbitFov,orbit)
    // 镜头拉远时按地球视直径连续变焦，避免换镜头时地球突然变小。
    if(overview>0){
      const range=view.eyeKm.length()
      const limb=(distance:number)=>6371/Math.sqrt(distance*distance-6371*6371)
      const apparent=limb(6371+km)/Math.tan(THREE.MathUtils.degToRad(camera.fov/2))
      const full=limb(range)*range/(6371+relayAltitude)*frameBox.diameter/height
      camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(limb(range)/mix(apparent,full,overview)))
    }
    const offsetY=height*(width<height?.141:.071)*smooth(480,1250,km)
    camera.setViewOffset(width,height,mix(orbitShift*orbit,width/2-frameBox.x,overview),
      mix(-offsetY,height/2-frameBox.y,overview),width,height)
    camera.rotation.set(clamp(pitch-tilt,-Math.PI/2,1.56),yaw,0,'YXZ')
    camera.quaternion.premultiply(view.turn)
    objects.position.copy(camera.position)
    objects.rotation.x=-tilt
    objects.visible=phenomena&&!state.mixing
    if(objects.visible)models.update(km,clock,night)
    ground(km,clock,night)
    sky.update(km,clock,night,phenomena,smooth(0,1,polar))
    vapour.update(km,clock,night)
    particles(state,clock)
    renderer.render(scene,camera)
    // 从低空到回望地球都有可观测的动态对象。关闭现象后保留按需重绘。
    if(state.moving||aim||changing||animate||pointer!==undefined)redraw()
    else last=0
  }
  function down(e:PointerEvent){
    if(pointer!==undefined)return
    aim=undefined
    pointer=e.pointerId;x=e.clientX;y=e.clientY
    canvas.setPointerCapture(pointer)
    redraw()
  }
  function move(e:PointerEvent){
    if(pointer!==e.pointerId)return
    yaw+=(e.clientX-x)*.004
    const tilt=mix(aimTilt(lastKm,width),Math.PI/2,view.overview)
    pitch=clamp(pitch+(e.clientY-y)*.004,tilt-Math.PI/2,tilt+1.56)
    x=e.clientX;y=e.clientY
    redraw()
  }
  function up(e:PointerEvent){ if(e.pointerId===pointer)pointer=undefined }
  function wheel(e:WheelEvent){
    if(e.ctrlKey)return
    e.preventDefault()
    step(clamp(-e.deltaY*(e.deltaMode?.014:.00086),-.28,.28))
  }
  function visible(){last=0;redraw()}
  canvas.addEventListener('pointerdown',down)
  canvas.addEventListener('pointermove',move)
  canvas.addEventListener('lostpointercapture',up)
  canvas.addEventListener('wheel',wheel,{passive:false})
  document.addEventListener('visibilitychange',visible)
  redraw()
  return {
    redraw,
    center(duration=.72){
      // 跨过正北时沿短弧回正。手动环视随时接管镜头。
      yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw))
      aim={yaw,pitch,elapsed:0,duration}
      redraw()
    },
    dispose(){
      disposed=true
      cancelAnimationFrame(raf)
      resizeObserver.disconnect()
      canvas.removeEventListener('pointerdown',down)
      canvas.removeEventListener('pointermove',move)
      canvas.removeEventListener('lostpointercapture',up)
      canvas.removeEventListener('wheel',wheel)
      document.removeEventListener('visibilitychange',visible)
      sky.dispose()
      vapour.dispose()
      scene.remove(clouds)
      const resources=new Set<THREE.BufferGeometry|THREE.Material|THREE.Texture>()
      scene.traverse(o=>{
        if(o instanceof THREE.InstancedMesh)o.dispose()
        if(o instanceof THREE.Mesh||o instanceof THREE.Points||o instanceof THREE.Line||o instanceof THREE.Sprite){
          resources.add(o.geometry)
          for(const material of Array.isArray(o.material)?o.material:[o.material]){
            if(material.map) resources.add(material.map)
            resources.add(material)
          }
        }
      })
      resources.forEach(v=>v.dispose())
      renderer.dispose()
      canvas.remove()
    },
  }
}
