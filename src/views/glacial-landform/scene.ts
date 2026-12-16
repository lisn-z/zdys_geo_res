import * as THREE from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {createGlacialSky} from './sky'
import {createGlacialTerrain} from './terrain'
import {createLabels} from './labels'
import {createLandformGuide} from './guide'
import {createSnowfall} from './snowfall'
import {createTarn} from './tarn'
import {createMovingDebris} from './debris'
import {evolution,iceHeight,center,clamp,SECTION_Z,type State,type View,type Motion} from './model'
import {landmarksAt,landmarkView,flightArc,clearSightline,surfaceFront,type LandmarkId} from './landmarks'
import type {ProcessContext} from './process-labels'
export interface SceneState { terrain:State; physical:State; active:boolean; labels:boolean; flow:boolean; section:boolean; focus:LandmarkId|null; snowfall:number; process?:ProcessContext }

export function createGlacialScene(host:HTMLElement,onFocus:(id:LandmarkId)=>void,onManualView:()=>void) {
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.96
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false
  renderer.domElement.tabIndex=0;renderer.domElement.setAttribute('aria-label','冰川山地三维场景，拖动旋转，滚轮缩放');renderer.domElement.style.touchAction='none';host.appendChild(renderer.domElement)
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(52,1,1,27000)
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.09;controls.enablePan=false;controls.rotateSpeed=.65;controls.minDistance=65;controls.maxDistance=7800;controls.maxPolarAngle=Math.PI*.485
  camera.position.set(1800,3800,5000);controls.target.set(0,750,-700)
  const sunOffset=new THREE.Vector3(-3300,2400,2400),sun=new THREE.DirectionalLight('#fff1dc',2.9);sun.target.position.set(0,800,-1700);sun.position.copy(sun.target.position).add(sunOffset)
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-4500;sun.shadow.camera.right=4500;sun.shadow.camera.top=4700;sun.shadow.camera.bottom=-4000;sun.shadow.camera.near=200;sun.shadow.camera.far=13500;sun.shadow.normalBias=18;sun.shadow.bias=-.0013;sun.shadow.radius=2
  const fill=new THREE.DirectionalLight('#94bfdf',.42);fill.position.set(3000,1300,-1800)
  scene.add(sun,sun.target,fill,new THREE.HemisphereLight('#a6c9e9','#374653',.90))
  const sky=createGlacialSky(renderer,sunOffset.clone().normalize());scene.add(sky.object);scene.environment=sky.environment;scene.environmentIntensity=.42
  const terrain=createGlacialTerrain(renderer),guides=createLandformGuide(),lakeExclusions:THREE.Object3D[]=[guides.root],tarn=createTarn(lakeExclusions),moraineLake=createTarn(lakeExclusions,true);lakeExclusions.push(tarn.root,moraineLake.root);scene.add(terrain.root,tarn.root,moraineLake.root,guides.root)
  const labels=createLabels(host,onFocus),snow=createSnowfall(),debris=createMovingDebris();scene.add(snow.root,debris.root)
  let state:SceneState={terrain:evolution(.68),physical:evolution(.68),active:true,labels:true,flow:true,section:false,focus:null,snowfall:.38},disposed=false,roaming=false,raf=0,last=0,clock=0,yaw=0,pitch=0
  let flight:{from:THREE.Vector3;to:THREE.Vector3;targetFrom:THREE.Vector3;targetTo:THREE.Vector3;arc:number;startedAt:number}|null=null
  let looking:{id:number;x:number;y:number}|null=null
  const keys=new Set<string>(),motions=new Set<Motion>(),direction=new THREE.Vector3(),size=new THREE.Vector2()
  function clearInput(){keys.clear();motions.clear();looking=null}
  function ground(x:number,z:number){return state.section&&z>SECTION_Z?-180:iceHeight(x,z,state.terrain)}
  function safe(v:THREE.Vector3){v.x=clamp(v.x,-6300,6300);v.z=clamp(v.z,-7500,5300);v.y=clamp(v.y,ground(v.x,v.z)+14,8000)}
  function syncLook(){camera.getWorldDirection(direction);yaw=Math.atan2(-direction.x,-direction.z);pitch=Math.asin(clamp(direction.y,-.96,.96))}
  function resize(){if(disposed)return;const w=Math.round(host.clientWidth),h=Math.round(host.clientHeight);if(!w||!h)return;renderer.getSize(size);if(size.x===w&&size.y===h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);renderer.render(scene,camera);labels.update(camera,state.terrain,state.labels,state.section,performance.now(),true,state.focus,state.physical,state.process)}
  const observer=new ResizeObserver(resize)
  function startFlight(to:THREE.Vector3,target:THREE.Vector3){
    safe(to);camera.getWorldDirection(direction)
    flight={from:camera.position.clone(),to,targetFrom:camera.position.clone().addScaledVector(direction,Math.min(2300,camera.position.distanceTo(controls.target))),targetTo:target,arc:flightArc(camera.position.toArray(),to.toArray(),state.terrain,state.section),startedAt:performance.now()}
  }
  function fly(view:View){
    roaming=false;clearInput();controls.enabled=state.active
    const end=surfaceFront(state.terrain),x=center(end),y=iceHeight(x,end,state.terrain)
    const shots:Record<View,{p:[number,number,number];t:[number,number,number]}>= {
      overview:{p:[1800,3800,5000],t:[0,750,-700]},
      head:{p:[420,2250,-1680],t:[center(-3300),iceHeight(center(-3300),-3300,state.terrain)+10,-3300]},
      valley:{p:[850,970,1810],t:[center(0),550,-400]},
      terminus:{p:[x+620,y+470,end+920],t:[x,y+70,end-140]},
      moraineLake:{p:[center(1300)+580,800,2350],t:[center(1300),190,1250]},
      top:{p:[100,7500,-900],t:[80,700,-1100]},
      section:{p:[center(SECTION_Z)+80,1460,SECTION_Z+2550],t:[center(SECTION_Z),1080,SECTION_Z]},
    }
    const shot=shots[view];if(view!=='section')shot.t[1]=Math.max(shot.t[1],iceHeight(shot.t[0],shot.t[2],state.terrain)+10)
    const position=clearSightline(shot.p,shot.t,state.terrain,state.section);startFlight(new THREE.Vector3(...position),new THREE.Vector3(...shot.t))
  }
  function focus(id:LandmarkId){
    if(!state.active)return
    const l=landmarksAt(state.terrain,state.physical).find(a=>a.id===id);if(!l)return
    roaming=false;clearInput();controls.enabled=true
    const shot=landmarkView(l,state.terrain)
    // Close observations must also fit in a tall/narrow viewport. Reframe on
    // an explicit visit, not during resize (which would make the view jump).
    if(['hanging','tarn','moraineLake','roche','striations'].includes(id)){
      const scale=Math.max(1,Math.min(1.65,1.5/camera.aspect))
      for(let i=0;i<3;i++)shot.position[i]=shot.target[i]!+(shot.position[i]!-shot.target[i]!)*scale
    }
    const position=clearSightline(shot.position,l.point,state.terrain)
    startFlight(new THREE.Vector3(...position),new THREE.Vector3(...shot.target))
  }
  function stopFlight(){flight=null;onManualView()}
  controls.addEventListener('start',stopFlight)
  function keyDown(e:KeyboardEvent){if(!roaming||!state.active||e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented)return;if(e.target instanceof Element&&e.target.closest('input,select,textarea,dialog'))return;if(['KeyW','KeyA','KeyS','KeyD','KeyE','KeyQ','Space','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){e.preventDefault();keys.add(e.code);flight=null}}
  function keyUp(e:KeyboardEvent){keys.delete(e.code)}
  function lookStart(e:PointerEvent){if(!roaming||!state.active)return;e.preventDefault();flight=null;syncLook();looking={id:e.pointerId,x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId)}
  function lookMove(e:PointerEvent){if(!looking||looking.id!==e.pointerId)return;yaw-=(e.clientX-looking.x)*.0035;pitch=clamp(pitch-(e.clientY-looking.y)*.0035,-1.4,1.4);looking.x=e.clientX;looking.y=e.clientY}
  function lookEnd(e:PointerEvent){if(looking?.id===e.pointerId)looking=null}
  function move(dt:number){
    const f=Number(keys.has('KeyW')||keys.has('ArrowUp')||motions.has('forward'))-Number(keys.has('KeyS')||keys.has('ArrowDown')||motions.has('back'))
    const side=Number(keys.has('KeyD')||keys.has('ArrowRight')||motions.has('right'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')||motions.has('left'))
    const up=Number(keys.has('KeyE')||keys.has('Space')||motions.has('up'))-Number(keys.has('KeyQ')||motions.has('down'))
    const speed=(keys.has('ShiftLeft')||keys.has('ShiftRight')?520:190)*dt,step=new THREE.Vector3(-Math.sin(yaw)*f+Math.cos(yaw)*side,up,-Math.cos(yaw)*f-Math.sin(yaw)*side)
    if(step.lengthSq()>0){step.normalize().multiplyScalar(speed);const next=camera.position.clone().add(step);if(next.y>=ground(next.x,next.z)+13){camera.position.copy(next);safe(camera.position)}else if(up>0){camera.position.y+=speed}}
    camera.lookAt(camera.position.x-Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z-Math.cos(yaw)*Math.cos(pitch))
  }
  function visibility(){last=0;clearInput()}
  function frame(t:number){
    if(disposed)return;raf=requestAnimationFrame(frame);const dt=Math.min(.06,(t-(last||t))/1000);last=t;if(!state.active||document.hidden)return
    clock+=dt;terrain.update(state.terrain,state.section,clock,state.flow,state.physical);debris.update(state.terrain,clock,state.flow,state.section);tarn.update(state.terrain,state.physical,clock);moraineLake.update(state.terrain,state.physical,clock);moraineLake.root.visible&&=!state.section;guides.update(state.terrain,state.focus,state.section,state.labels)
    // Camera travel has a wall-clock duration. Capping simulation delta must
    // not turn a 2.2-second visit into a very slow flight on a throttled tab.
    if(flight){const p=clamp((t-flight.startedAt)/2200),v=p*p*(3-2*p);camera.position.lerpVectors(flight.from,flight.to,v);camera.position.y+=Math.sin(Math.PI*v)*flight.arc;controls.target.lerpVectors(flight.targetFrom,flight.targetTo,v);camera.lookAt(controls.target);if(p>=1){flight=null;syncLook()}}
    else if(roaming)move(dt)
    else{controls.update();safe(camera.position)}
    snow.update(state.terrain,state.snowfall,clock,dt,host.clientHeight*renderer.getPixelRatio()/(2*Math.tan(camera.fov*Math.PI/360)),state.section)
    renderer.render(scene,camera);labels.update(camera,state.terrain,state.labels,state.section,t,false,state.focus,state.physical,state.process)
  }
  window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',clearInput);document.addEventListener('visibilitychange',visibility)
  renderer.domElement.addEventListener('pointerdown',lookStart);renderer.domElement.addEventListener('pointermove',lookMove);renderer.domElement.addEventListener('pointerup',lookEnd);renderer.domElement.addEventListener('pointercancel',lookEnd);renderer.domElement.addEventListener('lostpointercapture',lookEnd)
  terrain.update(state.terrain,false,0,true);camera.lookAt(controls.target);resize();observer.observe(host);raf=requestAnimationFrame(frame)
  return {
    update(next:SceneState){state={...next,terrain:{...next.terrain},physical:{...next.physical}};controls.enabled=next.active&&!roaming;if(!next.active)clearInput()},fly,focus,
    roam(){roaming=true;clearInput();controls.enabled=false;const z=surfaceFront(state.terrain)+220,x=center(z),y=iceHeight(x,z,state.terrain)+80;startFlight(new THREE.Vector3(x,y,z),new THREE.Vector3(center(z-700),iceHeight(center(z-700),z-700,state.terrain)+40,z-700));renderer.domElement.focus({preventScroll:true})},
    move(m:Motion,down:boolean){if(down){motions.add(m);flight=null;syncLook()}else motions.delete(m)},
    dispose(){disposed=true;cancelAnimationFrame(raf);observer.disconnect();window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',clearInput);document.removeEventListener('visibilitychange',visibility);renderer.domElement.removeEventListener('pointerdown',lookStart);renderer.domElement.removeEventListener('pointermove',lookMove);renderer.domElement.removeEventListener('pointerup',lookEnd);renderer.domElement.removeEventListener('pointercancel',lookEnd);renderer.domElement.removeEventListener('lostpointercapture',lookEnd);controls.removeEventListener('start',stopFlight);controls.dispose();labels.dispose();guides.dispose();snow.dispose();debris.dispose();terrain.dispose();tarn.dispose();moraineLake.dispose();sky.dispose();renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()},
  }
}
