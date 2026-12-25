import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createMountainSky } from '@/components/common/landform-lab/sky-dome'
import { smooth } from '@/components/common/landform-lab/math'
import { buildMountain } from './mountain'
import { profile, type Setting, type Side } from './belts'

export type Observation={s:Setting,alt:number,view:number,line:boolean,auto:boolean}
export type Pin={x:number,y:number,visible:boolean}
const release=(obj:THREE.Object3D)=>{
  const resources=new Set<THREE.BufferGeometry|THREE.Material|THREE.Texture>()
  obj.traverse(node=>{
    if(node instanceof THREE.InstancedMesh)node.dispose()
    if(node instanceof THREE.Mesh||node instanceof THREE.Points||node instanceof THREE.Line){
      resources.add(node.geometry)
      for(const mat of [node.material].flat()){
        resources.add(mat)
        if(mat.map)resources.add(mat.map)
        if(mat.alphaMap)resources.add(mat.alphaMap)
      }
    }
  })
  resources.forEach(r=>r.dispose())
  obj.removeFromParent()
}

export function createExpedition(host:HTMLElement,read:()=>Observation,tick:(seconds:number)=>void,
  onPin:(pin:Pin)=>void,onPick:(alt:number,side:Side)=>boolean){
  const canvas=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
  host.appendChild(canvas.domElement)
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(42,1,.25,1100)
  const sun=new THREE.DirectionalLight('#ffe9c0',2.36)
  // +Z 为北，光线从南面照来，与地面树影方向一致。
  sun.position.set(-89,89,-28)
  const horizon=new THREE.Color('#c5e9f5')
  const sky=createMountainSky(sun.position,horizon)
  scene.add(sky.object,sun,new THREE.HemisphereLight('#d4efff','#9db7da',1.89))
  scene.fog=new THREE.Fog(horizon,215,760)
  const orbit=new OrbitControls(camera,canvas.domElement)
  orbit.enablePan=false;orbit.rotateSpeed=.54;orbit.minDistance=19;orbit.maxDistance=242
  orbit.maxPolarAngle=1.36;orbit.minPolarAngle=.045
  const ray=new THREE.Raycaster(),cursor=new THREE.Vector2()
  let frame=0,width=0,height=0,last=0,dirty=true,disposed=false,resizing=true
  let mountedKey='',lastPose='',lastAlt=-1
  let terrain:ReturnType<typeof buildMountain>
  // 只缓存上一座山，便于两地反复交换，离开时一起释放。
  let previous:{key:string;model:typeof terrain}|undefined
  const terrainKey=(s:Setting)=>s.kind==='lab'?[s.kind,s.peak,s.latitude].join('/'):s.kind
  let spot:THREE.Vector3|undefined
  let obscured=false
  const arcStart=new THREE.Vector3(),arcOrbit=new THREE.Spherical()
  let arcTime=-1,arcTurn=0
  function clearSample(){
    if(spot){spot=undefined;lastPose='';invalidate()}
  }
  // 沿地表至相机的视线检查山脊遮挡，临界位置留少量余量，避免标签快速闪现。
  function visibleFrom(point:THREE.Vector3){
    const dx=camera.position.x-point.x,dz=camera.position.z-point.z
    const dy=camera.position.y-point.y
    const steps=Math.ceil(Math.hypot(dx,dz)/.68)
    const tolerance=obscured?.13:.36
    for(let k=1;k<steps;k++){
      const t=k/steps
      if(terrain.ground(point.x+t*dx,point.z+t*dz)>point.y+t*dy+tolerance)return false
    }
    return true
  }
  let flying=false,manualView=false
  const focus=new THREE.Vector3(),dest=new THREE.Vector3(),delta=new THREE.Vector3()
  const targetOrbit=new THREE.Spherical(),actualOrbit=new THREE.Spherical()
  const angle=(value:number)=>Math.atan2(Math.sin(value),Math.cos(value))
  function aim(v:Observation,point:THREE.Vector3,instant:boolean){
    const s=v.s.side,view=v.view
    const close=view===1
    // 低处靠近镜头，若一直绕山腰旋转，山脚会落在时间条外。
    const low=smooth(35,90,Math.abs(point.z))
    const origin=close?point:new THREE.Vector3(0,terrain.summit*(.44-.20*low),s*(view===2?.68*Math.abs(point.z):34*low))
    const sight=close?new THREE.Vector3(9,14,s*24):view===2?
      new THREE.Vector3(4,151,s*49):new THREE.Vector3(32,30+15*low,s*(150+34*low))
    if(!close&&view===0)sight.multiplyScalar(.86+terrain.summit*.0022)
    if(width<=640&&height>=540&&!close)origin.lerp(point,.62)
    sight.y=Math.max(sight.y,terrain.ground(origin.x+sight.x,origin.z+sight.z)+5-origin.y)
    if(close){
      // 手选陡坡时看向同一个点，给视线经过的突起留出净空。
      for(let i=1;i<32;i++){
        const t=i/32
        const y=terrain.ground(point.x+sight.x*t,point.z+sight.z*t)
        sight.y=Math.max(sight.y,(y-point.y-.06)/t+1.3)
      }
    }
    dest.copy(origin);targetOrbit.setFromVector3(sight)
    arcTime=-1
    if(close&&!instant&&!v.auto&&orbit.target.distanceTo(dest)>26){
      arcStart.copy(orbit.target)
      arcOrbit.setFromVector3(delta.subVectors(camera.position,orbit.target))
      arcTurn=angle(targetOrbit.theta-arcOrbit.theta)
      arcTime=0
    }
    if(instant){
      camera.position.copy(origin).add(sight)
      orbit.target.copy(origin);orbit.update();flying=false
    }else flying=true
  }
  function fly(dt:number){
    // 近景跨坡时先拉开，再绕向另一侧，避免触发贴地纠正造成瞬间跳高。
    if(arcTime>=0){
      arcTime=Math.min(1,arcTime+dt/1.48)
      const u=smooth(0,1,arcTime),lift=4*u*(1-u)
      orbit.target.lerpVectors(arcStart,dest,u)
      actualOrbit.theta=arcOrbit.theta+arcTurn*u
      actualOrbit.phi=arcOrbit.phi+(targetOrbit.phi-arcOrbit.phi)*u
      actualOrbit.radius=arcOrbit.radius+(targetOrbit.radius-arcOrbit.radius)*u
      camera.position.copy(orbit.target).add(delta.setFromSpherical(actualOrbit))
      camera.position.y+=lift*(terrain.summit+10)
      camera.position.y=Math.max(camera.position.y,terrain.ground(camera.position.x,camera.position.z)+4.6)
      orbit.update()
      flying=arcTime<1
      if(!flying)arcTime=-1
      return
    }
    actualOrbit.setFromVector3(delta.subVectors(camera.position,orbit.target))
    const d=angle(targetOrbit.theta-actualOrbit.theta)
    const blend=1-Math.exp(-dt*(Math.abs(d)>1.3?3.6:7.6))
    actualOrbit.theta+=d*blend
    actualOrbit.phi+=(targetOrbit.phi-actualOrbit.phi)*blend
    actualOrbit.radius+=(targetOrbit.radius-actualOrbit.radius)*blend
    orbit.target.lerp(dest,blend)
    camera.position.copy(orbit.target).add(delta.setFromSpherical(actualOrbit))
    // 切换坡向时绕山外侧飞行，避免直穿山体。
    camera.position.y=Math.max(camera.position.y,terrain.ground(camera.position.x,camera.position.z)+4.6)
    orbit.update()
    flying=orbit.target.distanceToSquared(dest)>.0003||Math.abs(d)>.0003||
      Math.abs(targetOrbit.phi-actualOrbit.phi)>.0003||Math.abs(targetOrbit.radius-actualOrbit.radius)>.02
    // 收尾时精确落到目标机位，避免从不同高度靠近同一测点时留下不同的构图。
    if(!flying){
      orbit.target.copy(dest)
      camera.position.copy(dest).add(delta.setFromSpherical(targetOrbit))
      orbit.update()
    }
  }
  function resize(){
    resizing=false
    const w=host.clientWidth,h=host.clientHeight
    if(w===width&&h===height)return
    if((width<=640&&height>=540)!==(w<=640&&h>=540))lastPose=''
    width=w;height=h
    if(w*h===0)return
    canvas.setDrawingBufferSize(w,h,Math.min(1.75,devicePixelRatio,Math.sqrt(2500000/(w*h))))
    camera.aspect=w/h
    const stacked=w<=640&&h>=540
    camera.fov=stacked?82:Math.min(61,42*Math.pow(Math.max(1,1.35/camera.aspect),.55))
    if(stacked)camera.setViewOffset(w,h,0,h*.11,w,h)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }
  function invalidate(){dirty=true;request()}
  function request(){if(!disposed&&!frame&&!document.hidden)frame=requestAnimationFrame(draw)}
  function draw(now:number){
    frame=0
    if(disposed||document.hidden)return
    if(resizing)resize()
    if(!width||!height){last=0;return}
    if(!dirty&&last&&now-last<31){request();return}
    const dt=last?Math.min(.105,(now-last)/1000):.016
    last=now
    if(read().auto)tick(dt)
    const state=read(),{s,alt,view}=state
    const key=terrainKey(s)
    const fresh=!mountedKey
    if(key!==mountedKey){
      const hit=previous?.key===key
      const next=hit?previous!.model:buildMountain(s)
      if(previous&&!hit)release(previous.model.root)
      if(terrain){
        terrain.root.removeFromParent()
        previous={key:mountedKey,model:terrain}
      }
      terrain=next
      scene.add(terrain.root)
      mountedKey=key;spot=undefined
    }
    const desc=profile(s),pose=key+'/'+s.side+'/'+view
    if(alt!==lastAlt)spot=undefined
    const point=spot??terrain.station(desc,alt)
    if(pose!==lastPose)manualView=false
    if(manualView&&lastAlt!==alt){
      // 运镜不打断攀登。近看时随观测点平移，保留手动选定的方向和距离。
      if(view===1){
        delta.subVectors(point,dest)
        orbit.target.add(delta);camera.position.add(delta);orbit.update()
        dest.copy(point)
      }
    }else if(pose!==lastPose||lastAlt!==alt){
      aim(state,point,fresh)
    }
    if(flying)fly(dt)
    terrain.highlight(desc,alt,state.line)
    if(!flying){
      const limit=terrain.ground(camera.position.x,camera.position.z)+4
      if(camera.position.y<limit){camera.position.y=limit;orbit.update()}
    }
    canvas.render(scene,camera)
    focus.copy(point);focus.y+=.16
    obscured=!visibleFrom(focus)
    const ndc=focus.project(camera)
    const x=(ndc.x+1)*width/2,y=(1-ndc.y)*height/2
    onPin({x,y,visible:!obscured&&ndc.z>=-1&&ndc.z<=1&&x>12&&x<width-12&&y>65&&y<height-90})
    lastAlt=alt;lastPose=pose;dirty=false
    if(flying||state.auto)request()
    else last=0
  }
  const start=new THREE.Vector2()
  let pointer:number|undefined
  function press(ev:PointerEvent){
    if(!ev.isPrimary||ev.button!==0){cancelPick();return}
    start.set(ev.clientX,ev.clientY);pointer=ev.pointerId
  }
  function cancelPick(){pointer=undefined}
  function movement(ev:PointerEvent){
    if(pointer===ev.pointerId&&Math.hypot(ev.clientX-start.x,ev.clientY-start.y)>5)cancelPick()
  }
  function pick(ev:PointerEvent){
    movement(ev)
    if(!terrain||pointer!==ev.pointerId||!ev.isPrimary)return
    cancelPick()
    if(mountedKey!==terrainKey(read().s))return
    const rect=canvas.domElement.getBoundingClientRect()
    cursor.set((ev.clientX-rect.left)/width*2-1,1-(ev.clientY-rect.top)/height*2)
    ray.setFromCamera(cursor,camera)
    const point=ray.intersectObject(terrain.surface,false)[0]?.point
    if(!point||point.y<.05)return
    if(terrain.lake>0&&point.y<terrain.lake&&Math.hypot(point.x,point.z)<14.5)return
    const s=read().s
    if(s.kind==='bai'&&point.z<0)return
    const side=point.z<0?-1:1
    const alt=Math.round(terrain.altitude(point.y))
    if(!onPick(alt,side))return
    manualView=false
    const state=read()
    if(state.alt===alt&&state.s.side===side){
      spot=point.clone();lastAlt=alt
      lastPose=mountedKey+'/'+side+'/'+state.view
      if(state.view===1||s.side!==side)aim(state,point,false)
    }
    invalidate()
  }
  function adjust(){resizing=true;invalidate()}
  function visible(){last=0;if(!document.hidden)adjust()}
  function userMove(){flying=false;manualView=true}
  const watchSize=new ResizeObserver(adjust)
  watchSize.observe(host)
  orbit.addEventListener('start',userMove)
  orbit.addEventListener('change',invalidate)
  canvas.domElement.addEventListener('pointerdown',press)
  canvas.domElement.addEventListener('pointermove',movement)
  canvas.domElement.addEventListener('pointercancel',cancelPick)
  canvas.domElement.addEventListener('pointerup',pick)
  document.addEventListener('visibilitychange',visible)
  invalidate()
  return {invalidate,clearSample,refocus(clear=false){if(clear)spot=undefined;lastPose='';invalidate()},dispose(){
    disposed=true;cancelAnimationFrame(frame);watchSize.disconnect()
    orbit.removeEventListener('change',invalidate);orbit.removeEventListener('start',userMove);orbit.dispose()
    canvas.domElement.removeEventListener('pointerdown',press);canvas.domElement.removeEventListener('pointerup',pick)
    canvas.domElement.removeEventListener('pointermove',movement)
    canvas.domElement.removeEventListener('pointercancel',cancelPick)
    document.removeEventListener('visibilitychange',visible)
    if(previous)release(previous.model.root)
    if(terrain)release(terrain.root)
    sky.dispose();canvas.dispose();canvas.domElement.remove()
  }}
}
