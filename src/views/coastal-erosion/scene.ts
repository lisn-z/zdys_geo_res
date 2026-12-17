import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createCoastalSky } from './sky'
import { createCoastalTerrain } from './terrain'
import {outcropField} from './outcrops'
import { createCoastalOcean } from './ocean'
import { createCoastalLabels } from './labels'
import {tideLevel,TIDE_SECONDS} from './tide'
import {landmarksAt,landmarkView,landmarkFlightArc,type LandmarkId,type Landmark} from './landmarks'
import { DEFAULTS,failures,clamp,coastX,cliffFace,landHeight,headTop,rockField,dose,type Conditions,type View,type Motion,type ReferenceView } from './model'

export interface SceneState {progress:number;conditions:Conditions;active:boolean;original:boolean;wavesMoving:boolean;labelsVisible:boolean;lowTide:boolean;reference?:ReferenceView}

// Projected bounds at the two fixed 52° shots, in viewport-height units:
// the arch and two stacks span -0.573..+0.390 in the overview, and the
// stacks span -0.330..+0.335 at close range. Keep these inside the default
// control rail without zooming the scene whenever a floating card moves.
function framing(view:View|undefined,w:number,h:number){
  const margin=Math.min(22,w*.022),panel=w<800?0:w<=1100?326:354
  const right=w-panel-margin
  if(view==='overview'){
    const zoom=Math.min(1,(right-margin)/(.98*h))
    const x=Math.min(w*.5-.575*h*zoom-margin,Math.max(0,w*.5+.395*h*zoom-right))
    return {zoom,x,y:0}
  }
  if(view==='twinStacks'){
    const left=panel?Math.min(382+margin,right*.48):margin
    const zoom=Math.min(1,(right-left)/(.68*h))
    const x=Math.max(0,w*.5+.34*h*zoom-right)
    // On a tablet the first pillar may sit below the left caption.
    // Lower both peaks together, reserving the timeline and view buttons.
    const crest=(.525-.229*zoom)*h,base=(.525+.18*zoom)*h
    const y=w*.5-x-.33*h*zoom<382?clamp(428-crest,0,Math.max(0,h-182-base)):0
    return {zoom,x,y}
  }
  return {zoom:1,x:0,y:0}
}

export function createCoastalScene(host:HTMLElement,onLandmarkFocus?:(id:LandmarkId,focus?:'headland'|'cliff')=>void){
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false})
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false
  renderer.domElement.setAttribute('aria-label','海蚀地貌三维场景，可旋转、缩放和自由漫游');renderer.domElement.style.touchAction='none';renderer.domElement.tabIndex=0;host.appendChild(renderer.domElement)
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(52,1,.2,20000)
  scene.fog=new THREE.FogExp2(0xb3d9e8,.00051)
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.085;controls.enablePan=false;controls.minDistance=20;controls.maxDistance=2300;controls.maxPolarAngle=Math.PI*.49;controls.rotateSpeed=.65
  camera.position.set(440,193,590);controls.target.set(27,17,82)
  // The exposed coast faces +X. Light it from the sea, keeping cooler fill in the caves.
  const sun=new THREE.DirectionalLight('#fff1d8',3.65),sunOffset=new THREE.Vector3(550,495,290);sun.position.copy(sunOffset);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536)
  Object.assign(sun.shadow.camera,{left:-620,right:620,top:620,bottom:-620,near:1,far:1900});sun.shadow.bias=-.00007;sun.shadow.normalBias=1.05;scene.add(sun,sun.target,new THREE.HemisphereLight('#c8e7fa','#c1b79e',1.6))
  const fill=new THREE.DirectionalLight('#d3e8f6',.85);fill.position.set(150,250,-450);scene.add(fill)
  const sky=createCoastalSky(sunOffset.clone().normalize());sky.object.renderOrder=99;scene.add(sky.object)
  const terrain=createCoastalTerrain(renderer);scene.add(terrain.root)
  const ocean=createCoastalOcean(renderer,sunOffset.clone().normalize());scene.add(ocean.root)
  const labels=createCoastalLabels(host,terrain,focusLandmark)
  const linePoints:THREE.Vector3[]=[];for(let z=-700;z<=700;z+=5)linePoints.push(new THREE.Vector3(coastX(z),2.8,z))
  const lineG=new THREE.BufferGeometry().setFromPoints(linePoints),lineM=new THREE.LineDashedMaterial({color:'#f0c887',dashSize:7,gapSize:5,transparent:true,opacity:.85})
  const originalLine=new THREE.Line(lineG,lineM);originalLine.computeLineDistances();originalLine.visible=false;scene.add(originalLine)
  let state:SceneState={progress:.57,conditions:{...DEFAULTS},active:true,original:false,wavesMoving:true,labelsVisible:true,lowTide:false}
  let tideFraction=0,seaLevel=0
  let disposed=false,raf=0,last=0,clock=0,lastGeoTime=0,lastMotion=-1,roaming=false,yaw=0,pitch=0
  let framingView:View|undefined='overview'
  let flight:{elapsed:number;from:THREE.Vector3;to:THREE.Vector3;targetFrom:THREE.Vector3;targetTo:THREE.Vector3;arc:number;zoom:number;offset:number;lower:number}|null=null
  let looking:{id:number;x:number;y:number}|null=null
  const keys=new Set<string>(),motions=new Set<Motion>(),direction=new THREE.Vector3(),size=new THREE.Vector2()
  function clearInput(){keys.clear();motions.clear();looking=null}
  function syncLook(){camera.getWorldDirection(direction);yaw=Math.atan2(-direction.x,-direction.z);pitch=Math.asin(clamp(direction.y,-.95,.95))}
  function safePosition(p:THREE.Vector3){const e=dose(state.progress,state.conditions);p.y=Math.max(2.8,p.y);if(p.x<cliffFace(p.y,p.z,e)+.9)p.y=Math.max(p.y,landHeight(p.x,p.z,e)+3);while(outcropField(p.x,p.y,p.z)>-.6)p.y+=2;if(rockField(p.x,p.y,p.z,e)>-.6)p.y=Math.max(p.y,headTop(p.x,p.z)+3)}
  function projectShot(t:number){
    const {x:w,y:h}=size
    if(!w||!h)return
    const goal=framing(framingView,w,h)
    camera.zoom=flight?THREE.MathUtils.lerp(flight.zoom,goal.zoom,t):goal.zoom
    const offset=flight?THREE.MathUtils.lerp(flight.offset,goal.x,t):goal.x
    const lower=flight?THREE.MathUtils.lerp(flight.lower,goal.y,t):goal.y
    if(roaming)camera.clearViewOffset();else camera.setViewOffset(w,h,offset,-h*.025-lower,w,h)
  }
  function resize(force=false){
    if(disposed)return
    const w=Math.round(host.clientWidth),h=Math.round(host.clientHeight);if(!w||!h)return
    renderer.getSize(size);const changed=size.x!==w||size.y!==h
    if(!changed&&!force)return
    if(changed){renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.45,Math.sqrt(1910000/(w*h))));renderer.setSize(w,h,false);size.set(w,h)}
    camera.aspect=w/h
    const p=flight?clamp(flight.elapsed/1.7):1
    projectShot(p*p*(3-2*p))
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
    // setSize clears the canvas immediately. Repaint in this same observer
    // delivery, including while a dialog pauses the animation loop.
    renderer.render(scene,camera)
    labels.update(camera,dose(state.progress,state.conditions),state.labelsVisible,performance.now(),true,seaLevel,state.conditions.waves,roaming?undefined:state.reference)
  }
  const observer=new ResizeObserver(()=>resize())
  function startFlight(to:THREE.Vector3,target:THREE.Vector3,arc=36,view?:View){
    framingView=view
    camera.getWorldDirection(direction)
    const fromTarget=camera.position.clone().addScaledVector(direction,Math.max(40,Math.min(500,camera.position.distanceTo(controls.target))))
    const viewOffset=camera.view?.enabled?camera.view:undefined
    flight={elapsed:0,from:camera.position.clone(),to,targetFrom:fromTarget,targetTo:target,arc,zoom:camera.zoom,offset:viewOffset?.offsetX??0,lower:viewOffset?-viewOffset.offsetY-size.y*.025:0}
  }
  const views:Record<View,{position:THREE.Vector3;target:THREE.Vector3}>= {
    overview:{position:new THREE.Vector3(440,193,590),target:new THREE.Vector3(27,17,82)},
    cliffCave:{position:new THREE.Vector3(52,41,187),target:new THREE.Vector3(-93,14,144)},
    archRock:{position:new THREE.Vector3(186,68,581),target:new THREE.Vector3(65,33,350)},
    twinStacks:{position:new THREE.Vector3(413,85,325),target:new THREE.Vector3(263,28,192)},
    headland:{position:new THREE.Vector3(176,49,181),target:new THREE.Vector3(132,29,0)},
    cliff:{position:new THREE.Vector3(-216,129,-147),target:new THREE.Vector3(-375,45,-270)},
    stack:{position:new THREE.Vector3(363,63,71),target:new THREE.Vector3(205,22,0)},
    platform:{position:new THREE.Vector3(-170,80,-85),target:new THREE.Vector3(-355,-2,-300)},
    top:{position:new THREE.Vector3(130,700,15),target:new THREE.Vector3(-80,0,0)},
  }
  function fly(view:View){roaming=false;clearInput();controls.enabled=state.active;sun.position.copy(sunOffset);sun.target.position.set(0,0,0);renderer.shadowMap.needsUpdate=true;const v=views[view];startFlight(v.position.clone(),v.target.clone(),landmarkFlightArc(camera.position.toArray(),v.position.toArray(),dose(state.progress,state.conditions)),view);resize(true)}
  function focusLandmark(id:LandmarkId){
    if(!state.active)return
    const e=dose(state.progress,state.conditions),side=camera.position.z>=0?1:-1
    const landmark:Landmark|undefined=id==='debris'?{id,text:'崩塌岩块',point:[terrain.debrisPoint.x,terrain.debrisPoint.y,terrain.debrisPoint.z],priority:85}:landmarksAt(e,side,seaLevel,state.conditions.waves).find(item=>item.id===id)
    if(!landmark)return
    const shot=landmarkView(landmark,side),to=new THREE.Vector3(...shot.position),target=new THREE.Vector3(...shot.target)
    roaming=false;clearInput();controls.enabled=true;sun.position.copy(sunOffset);sun.target.position.set(0,0,0);renderer.shadowMap.needsUpdate=true
    safePosition(to)
    const arc=landmarkFlightArc([camera.position.x,camera.position.y,camera.position.z],[to.x,to.y,to.z],e)
    startFlight(to,target,arc,id==='twinStacks'?id:undefined);onLandmarkFocus?.(id,shot.focus);resize(true)
  }
  function keyDown(e:KeyboardEvent){
    if(!roaming||!state.active||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return
    const target=e.target instanceof Element?e.target:null
    if(target?.closest('input,textarea,select,[contenteditable="true"]'))return
    if(target?.closest('button,a,[role="switch"]')&&(e.code==='Space'||e.code.startsWith('Arrow')))return
    if(['KeyW','KeyA','KeyS','KeyD','KeyE','KeyQ','Space','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){e.preventDefault();keys.add(e.code)}
  }
  const keyUp=(e:KeyboardEvent)=>keys.delete(e.code)
  const visibility=()=>{last=0;clearInput()}
  function lookStart(e:PointerEvent){if(!roaming||!state.active||e.button!==0)return;renderer.domElement.focus({preventScroll:true});if(flight){flight=null;syncLook()}looking={id:e.pointerId,x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId)}
  function lookMove(e:PointerEvent){if(!looking||looking.id!==e.pointerId)return;yaw-=(e.clientX-looking.x)*.0035;pitch=clamp(pitch-(e.clientY-looking.y)*.003,-1.3,1.2);looking.x=e.clientX;looking.y=e.clientY}
  const lookEnd=(e:PointerEvent)=>{if(looking?.id===e.pointerId)looking=null}
  const stopFlight=()=>{flight=null;syncLook()}
  window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',clearInput);document.addEventListener('visibilitychange',visibility)
  renderer.domElement.addEventListener('pointerdown',lookStart);renderer.domElement.addEventListener('pointermove',lookMove);renderer.domElement.addEventListener('pointerup',lookEnd);renderer.domElement.addEventListener('pointercancel',lookEnd);renderer.domElement.addEventListener('lostpointercapture',lookEnd);controls.addEventListener('start',stopFlight)
  function move(dt:number){
    const f=Number(keys.has('KeyW')||keys.has('ArrowUp')||motions.has('forward'))-Number(keys.has('KeyS')||keys.has('ArrowDown')||motions.has('back'))
    const s=Number(keys.has('KeyD')||keys.has('ArrowRight')||motions.has('right'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')||motions.has('left'))
    const v=Number(keys.has('Space')||keys.has('KeyE')||motions.has('up'))-Number(keys.has('KeyQ')||motions.has('down'))
    const speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?115:34,n=Math.max(1,Math.hypot(f,s,v)),p=camera.position.clone()
    p.x+=(-Math.sin(yaw)*f*Math.cos(pitch)+Math.cos(yaw)*s)*speed*dt/n;p.z+=(-Math.cos(yaw)*f*Math.cos(pitch)-Math.sin(yaw)*s)*speed*dt/n;p.y+=(v+f*Math.sin(pitch))*speed*dt/n
    p.x=clamp(p.x,-1800,2500);p.z=clamp(p.z,-2600,2600);p.y=clamp(p.y,2.8,1200)
    const e=dose(state.progress,state.conditions),solid=outcropField(p.x,p.y,p.z)>-.9||rockField(p.x,p.y,p.z,e)>-.9||(p.x<cliffFace(p.y,p.z,e)+.9&&p.y<landHeight(p.x,p.z,e)+2)
    if(!solid)camera.position.copy(p)
    camera.lookAt(camera.position.x-Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z-Math.cos(yaw)*Math.cos(pitch))
  }
  function frame(time:number){
    if(disposed)return
    raf=requestAnimationFrame(frame)
    if(!state.active||document.hidden){last=0;return}
    if(!flight&&!roaming&&time-last<32)return
    const dt=Math.min(.08,(time-(last||time))/1000)
    last=time
    const e=dose(state.progress,state.conditions)
    const crossing=failures.some(([a,b])=>(e>=a)!==(lastMotion>=a)||(e>=b)!==(lastMotion>=b))
    const falling=failures.some(([a,b])=>e>=a&&e<b)
    if(e!==lastMotion&&(crossing||falling||time-lastGeoTime>70||e===0)){
      terrain.update(e);lastGeoTime=time;lastMotion=e;renderer.shadowMap.needsUpdate=true
    }
    tideFraction=clamp(tideFraction+(state.lowTide?1:-1)*dt/TIDE_SECONDS)
    seaLevel=tideLevel(tideFraction)
    if(state.wavesMoving)clock+=dt;ocean.update(clock,state.conditions.waves,e,seaLevel)
    if(flight){flight.elapsed+=dt;const p=clamp(flight.elapsed/1.7),t=p*p*(3-2*p);projectShot(t);camera.position.lerpVectors(flight.from,flight.to,t);camera.position.y+=Math.sin(Math.PI*t)*flight.arc;controls.target.lerpVectors(flight.targetFrom,flight.targetTo,t);safePosition(camera.position);camera.lookAt(controls.target);if(p>=1){flight=null;syncLook()}}
    else if(roaming)move(dt)
    else{controls.update();safePosition(camera.position)}
    if(roaming&&Math.hypot(camera.position.x-sun.target.position.x,camera.position.z-sun.target.position.z)>250){sun.target.position.set(camera.position.x,0,camera.position.z);sun.position.copy(sun.target.position).add(sunOffset);renderer.shadowMap.needsUpdate=true}
    originalLine.visible=state.original
    renderer.render(scene,camera)
    labels.update(camera,e,state.labelsVisible,time,false,seaLevel,state.conditions.waves,roaming?undefined:state.reference)
  }
  terrain.update(dose(state.progress,state.conditions));renderer.shadowMap.needsUpdate=true;camera.lookAt(controls.target);resize(true);observer.observe(host);raf=requestAnimationFrame(frame)
  return{
    update(next:SceneState){state={...next,conditions:{...next.conditions}};controls.enabled=state.active&&!roaming;if(!state.active)clearInput()},
    get flying(){return flight!==null},
    fly,
    roam(enabled:boolean){if(!enabled){fly('overview');return}clearInput();roaming=true;controls.enabled=false;startFlight(new THREE.Vector3(353,34,100),new THREE.Vector3(119,25,0),40);resize(true)},
    move(m:Motion,down:boolean){if(down)motions.add(m);else motions.delete(m)},
    dispose(){disposed=true;cancelAnimationFrame(raf);observer.disconnect();clearInput();window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',clearInput);document.removeEventListener('visibilitychange',visibility);renderer.domElement.removeEventListener('pointerdown',lookStart);renderer.domElement.removeEventListener('pointermove',lookMove);renderer.domElement.removeEventListener('pointerup',lookEnd);renderer.domElement.removeEventListener('pointercancel',lookEnd);renderer.domElement.removeEventListener('lostpointercapture',lookEnd);controls.removeEventListener('start',stopFlight);controls.dispose();labels.dispose();terrain.dispose();ocean.dispose();sky.dispose();lineG.dispose();lineM.dispose();sun.shadow.dispose();renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()},
  }
}
