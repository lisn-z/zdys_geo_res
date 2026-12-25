import * as THREE from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {createSandTerrain} from './terrain'
import { createSandSky } from '@/components/common/landform-lab/sky-dome'
import {createSandEffects} from './effects'
import {createDuneLabels} from './labels'
import {createDuneForms} from './forms-scene'
import {createDuneWind} from './forms-mechanism'
import {formSurface,formPoint,isFormFeature,type DuneKind,type FormFeature} from './dune-forms'
import type {AnnotationTarget} from './annotations'
import {clamp,featurePoint,stateAt,surfaceHeight,backgroundHeight,baseHeight,heroHeight,type DuneState,type Feature,type View,type Motion} from './model'
export interface SceneState {kind:DuneKind;formProgress:number;formWind:number;detailView:boolean;selected:AnnotationTarget|null;dune:DuneState;active:boolean;playing:boolean;preview:boolean;labels:boolean;wind:boolean;sand:boolean;trace:boolean;section:boolean;origin:boolean}
export function createDuneScene(host:HTMLElement,choose:(f:AnnotationTarget)=>void,onManual:()=>void,onFailure:(text:string)=>void){
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false
  const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label','沙海三维场景，拖动旋转，滚轮缩放');canvas.style.touchAction='none';host.appendChild(canvas)
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(52,1,.5,44000),controls=new OrbitControls(camera,canvas)
  controls.enableDamping=true;controls.dampingFactor=.09;controls.enablePan=false;controls.rotateSpeed=.6;controls.minDistance=24;controls.maxDistance=6600;controls.maxPolarAngle=Math.PI*.488
  camera.position.set(440,300,640);controls.target.set(0,35,80)
  const sunVector=new THREE.Vector3(-.65,.52,-.35).normalize(),sun=new THREE.DirectionalLight('#fff0d4',3.15);sun.position.copy(sunVector).multiplyScalar(3500);sun.target.position.set(0,0,150);sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-1500,right:1500,top:1400,bottom:-1400,near:200,far:6500});sun.shadow.bias=-.0003;sun.shadow.normalBias=2.1;sun.shadow.radius=2
  scene.add(sun,sun.target,new THREE.HemisphereLight('#b5cbe0','#8b6742',1.45));const fill=new THREE.DirectionalLight('#c9d8ea',.42);fill.position.set(1300,600,1600);scene.add(fill)
  const sky=createSandSky(sunVector),land=createSandTerrain(renderer),effects=createSandEffects(),forms=createDuneForms(land.sandMaterial),labels=createDuneLabels(host,choose),windField=createDuneWind(windSurface);scene.add(sky.root,land.root,effects.root,forms.root,windField.root)
  let state:SceneState={kind:'barchan',formProgress:1,formWind:0,detailView:false,selected:null,dune:stateAt('formation',.68),active:true,playing:false,preview:true,labels:true,wind:true,sand:true,trace:false,section:false,origin:false}
  let disposed=false,roaming=false,followDune=true,raf=0,last=0,clock=0,windClock=0,yaw=0,pitch=0,dirtySize=true
  let lastGeometryFrame=0,lastGeometryKind:DuneKind='barchan',geometryRevision=0,shadowRevision=0
  let flight:{from:THREE.Vector3;to:THREE.Vector3;targetFrom:THREE.Vector3;targetTo:THREE.Vector3;arc:number;start:number}|null=null
  const keys=new Set<string>(),motions=new Set<Motion>(),direction=new THREE.Vector3(),size=new THREE.Vector2();let looking:{id:number;x:number;y:number}|null=null
  function windSurface(x:number,z:number){
    // The model reserves this rectangle from background dunes; reuse the current form mesh heights.
    const ground=Math.abs(x)<650&&z>-850&&z<1550?baseHeight(x,z):backgroundHeight(x,z)
    return Math.max(ground,state.kind==='barchan'?(state.section&&x>0?baseHeight(x,z):heroHeight(x,z,state.dune)):forms.surfaceAt(x,z))
  }
  function floor(x:number,z:number){return state.kind==='barchan'?surfaceHeight(x,z,state.dune,state.section):Math.max(backgroundHeight(x,z),formSurface(state.kind,x,z,state.formProgress))}
  function safe(p:THREE.Vector3){p.x=clamp(p.x,-11000,11000);p.z=clamp(p.z,-11000,11000);p.y=clamp(p.y,floor(p.x,p.z)+5,7200)}
  function clearInput(){keys.clear();motions.clear();looking=null}
  function syncLook(){camera.getWorldDirection(direction);yaw=Math.atan2(-direction.x,-direction.z);pitch=Math.asin(clamp(direction.y,-.99,.99))}
  function startFlight(to:THREE.Vector3,target:THREE.Vector3,overview=false){
    safe(to)
    // Raise a shot that would look through an intervening dune.
    for(let attempt=0;!overview&&attempt<7;attempt++){let blocked=false;for(let j=1;j<30;j++){const p=target.clone().lerp(to,j/30);if(p.y<floor(p.x,p.z)+1){blocked=true;break}}if(!blocked)break;to.y+=65}
    let arc=0;for(let j=1;j<30;j++){const p=camera.position.clone().lerp(to,j/30);arc=Math.max(arc,(floor(p.x,p.z)+12-p.y)/Math.sin(Math.PI*j/30))}
    camera.getWorldDirection(direction);flight={from:camera.position.clone(),to,targetFrom:camera.position.clone().addScaledVector(direction,Math.min(800,camera.position.distanceTo(controls.target))),targetTo:target,arc:Math.max(0,arc),start:performance.now()}
  }
  function fly(view:View){roaming=false;followDune=true;clearInput();controls.enabled=state.active;const s=state.dune,scale=Math.max(1,Math.min(1.65,1.05/camera.aspect))
    if(state.kind!=='barchan'){const broad=state.kind==='reticulate'||state.kind==='transverse'||state.kind==='linear',formScale=Math.max(1,Math.min(broad?2.65:2.1,(broad?1.18:1.05)/camera.aspect)),target=new THREE.Vector3(0,35,0),p=view==='top'?new THREE.Vector3(0,broad?1450:1100,1):new THREE.Vector3(broad?780:560,state.playing?(broad?760:610):(broad?610:420),broad?1000:720);startFlight(p.sub(target).multiplyScalar(formScale).add(target),target,true);return}
    const shots:Record<View,{p:[number,number,number];t:[number,number,number]}>= {
      overview:{p:[s.width*1.9,s.height*3.6+90,s.z+s.width*2.5],t:[0,s.height*.6,s.z+20]},top:{p:[0,Math.max(300,s.width*3.5),s.z+70],t:[0,10,s.z+30]},
      close:{p:[s.width*.58,s.height+37,s.z+s.height*2.65],t:[0,s.height*.67,s.z+s.height*.42]},
      section:{p:[780,205,s.z+40],t:[0,24,s.z-65]},
      trace:{p:[s.width*2.8,s.height*4.4,s.z-s.height*.7],t:[0,s.height*.45,s.z-s.height*2.8]},
      transport:{p:[s.width*1.8,s.height*3.6,s.z-s.height*2.8],t:[0,s.height*.35,s.z-s.height*2]},
    };const shot=shots[view],target=new THREE.Vector3(...shot.t),position=new THREE.Vector3(...shot.p).sub(target).multiplyScalar(scale).add(target);startFlight(position,target,view==='overview'||view==='top'||view==='section')
  }
  function focus(id:Feature|FormFeature){if(isFormFeature(id)){if(state.kind==='barchan')return;const target=new THREE.Vector3(...formPoint(state.kind,id,state.formProgress,state.formWind));roaming=false;clearInput();controls.enabled=state.active;startFlight(target.clone().add(new THREE.Vector3(230,145,260)),target);return}roaming=false;followDune=true;clearInput();controls.enabled=state.active;const s=state.dune,t=new THREE.Vector3(...featurePoint(id,s)),scale=Math.max(1,Math.min(1.7,1.2/camera.aspect));let delta:THREE.Vector3
    if(id==='stoss')delta=new THREE.Vector3(-170,110,-220);else if(id==='crest')delta=new THREE.Vector3(150,115,105);else if(id==='lee')delta=new THREE.Vector3(150,75,180);else{t.set(0,15,s.z+90);delta=new THREE.Vector3(10,670,270)}
    startFlight(t.clone().add(delta.multiplyScalar(scale)),t)
  }
  function manual(){flight=null;followDune=false;onManual()}
  controls.addEventListener('start',manual)
  function keyDown(e:KeyboardEvent){if(!roaming||!state.active||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey)return;if(e.target instanceof Element&&e.target.closest('input,select,textarea,dialog'))return;if(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){e.preventDefault();keys.add(e.code);flight=null}}
  function keyUp(e:KeyboardEvent){keys.delete(e.code)}
  function lookStart(e:PointerEvent){if(!roaming||!state.active)return;e.preventDefault();flight=null;syncLook();looking={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)}
  function lookMove(e:PointerEvent){if(!looking||looking.id!==e.pointerId)return;yaw-=(e.clientX-looking.x)*.003;pitch=clamp(pitch-(e.clientY-looking.y)*.003,-1.42,1.42);looking.x=e.clientX;looking.y=e.clientY}
  function lookEnd(){looking=null}
  function move(dt:number){const forward=Number(keys.has('KeyW')||keys.has('ArrowUp')||motions.has('forward'))-Number(keys.has('KeyS')||keys.has('ArrowDown')||motions.has('back')),side=Number(keys.has('KeyD')||keys.has('ArrowRight')||motions.has('right'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')||motions.has('left')),up=Number(keys.has('Space')||keys.has('KeyE')||motions.has('up'))-Number(keys.has('KeyQ')||motions.has('down'))
    const speed=(keys.has('ShiftLeft')||keys.has('ShiftRight')?320:90)*dt,step=new THREE.Vector3(-Math.sin(yaw)*forward+Math.cos(yaw)*side,up,-Math.cos(yaw)*forward-Math.sin(yaw)*side)
    if(step.lengthSq()){step.normalize().multiplyScalar(speed);const next=camera.position.clone().add(step);if(next.y>=floor(next.x,next.z)+4){camera.position.copy(next);safe(camera.position)}else if(up>0)camera.position.y+=speed}
    camera.lookAt(camera.position.x-Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z-Math.cos(yaw)*Math.cos(pitch))
  }
  const observer=new ResizeObserver(()=>{dirtySize=true})
  function resize(){const w=Math.round(host.clientWidth),h=Math.round(host.clientHeight);if(!w||!h)return;renderer.getSize(size);if(w!==size.x||h!==size.y){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}dirtySize=false}
  function visibility(){last=0;clearInput()}
  function contextLost(e:Event){e.preventDefault();onFailure('图形上下文中断，请刷新页面重新加载场景。')}
  function frame(t:number){if(disposed)return;raf=requestAnimationFrame(frame);const dt=Math.min(.06,(t-(last||t))/1000);last=t;if(document.hidden)return
    if(dirtySize)resize()
    if(state.active){windClock+=dt;if(state.dune.flux>0)clock+=dt
      if(flight){const p=clamp((t-flight.start)/1900),v=p*p*(3-2*p);camera.position.lerpVectors(flight.from,flight.to,v);camera.position.y+=Math.sin(Math.PI*v)*flight.arc;controls.target.lerpVectors(flight.targetFrom,flight.targetTo,v);camera.lookAt(controls.target);if(p>=1){flight=null;syncLook()}}
      else if(roaming)move(dt);else{controls.update();safe(camera.position)}
    }
    // Coalesce playback frames, but never render a new surface with an old shadow map.
    // Manual scrubbing uses the latest input immediately; paused/final frames are never dropped.
    const applyGeometry=state.kind!==lastGeometryKind||!state.playing||t-lastGeometryFrame>=1000/30
    const changed=applyGeometry&&land.update(state.dune,state.section,state.kind==='barchan')
    const formChanged=forms.update(state.kind,state.formProgress,state.formWind,windClock,state.wind,state.sand,applyGeometry)
    if(applyGeometry){lastGeometryFrame=t;lastGeometryKind=state.kind}
    effects.root.visible=state.kind==='barchan'
    if(changed||formChanged){geometryRevision++;renderer.shadowMap.needsUpdate=true}
    if(state.kind==='barchan')effects.update(state.dune,clock,{sand:state.sand,trace:state.trace,origin:state.origin,section:state.section,scale:host.clientHeight*renderer.getPixelRatio()/(2*Math.tan(camera.fov*Math.PI/360))})
    windField.update(state.active?dt:0,{...state,detailView:state.detailView||roaming},camera,roaming?camera.position:controls.target,host.clientHeight)
    renderer.render(scene,camera);shadowRevision=geometryRevision
    if(import.meta.env.DEV)canvas.dataset.surfaceSync=JSON.stringify({kind:state.kind,progress:state.kind==='barchan'?state.dune.height:state.formProgress,geometryRevision,shadowRevision})
    labels.update(camera,state.dune,state.labels,state.section,state.trace,t,{kind:state.kind,progress:state.formProgress,windIndex:state.formWind,detail:state.detailView,sand:state.sand,selected:state.selected})
  }
  window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',clearInput);document.addEventListener('visibilitychange',visibility)
  canvas.addEventListener('pointerdown',lookStart);canvas.addEventListener('pointermove',lookMove);canvas.addEventListener('pointerup',lookEnd);canvas.addEventListener('pointercancel',lookEnd);canvas.addEventListener('lostpointercapture',lookEnd);canvas.addEventListener('webglcontextlost',contextLost)
  camera.lookAt(controls.target);land.update(state.dune,false);renderer.shadowMap.needsUpdate=true;resize();observer.observe(host);raf=requestAnimationFrame(frame)
  return {update(next:SceneState){
    const drift=next.kind==='barchan'&&state.kind==='barchan'?next.dune.z-state.dune.z:0
    state={...next,dune:{...next.dune}}
    controls.enabled=state.active&&!roaming
    if(!state.active)clearInput()
    if(!followDune||roaming||Math.abs(drift)<=.0001)return
    if(Math.abs(drift)>15){
      // Repeated seeks can arrive before the preceding flight finishes.
      // Its destination already contains the full preceding dune displacement.
      const shift=new THREE.Vector3(0,0,drift)
      startFlight((flight?.to??camera.position).clone().add(shift),(flight?.targetTo??controls.target).clone().add(shift),true)
    }else{
      camera.position.z+=drift
      controls.target.z+=drift
      if(flight){flight.from.z+=drift;flight.to.z+=drift;flight.targetFrom.z+=drift;flight.targetTo.z+=drift}
    }
  },fly,focus,
    roam(){roaming=true;clearInput();controls.enabled=false;const s=state.dune,p=new THREE.Vector3(s.width*.9,18,s.z+s.width*1.22);safe(p);startFlight(p,new THREE.Vector3(...featurePoint('lee',s)));canvas.focus({preventScroll:true})},
    move(m:Motion,down:boolean){if(down){if(flight)syncLook();flight=null;motions.add(m)}else motions.delete(m)},
    dispose(){disposed=true;cancelAnimationFrame(raf);observer.disconnect();window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',clearInput);document.removeEventListener('visibilitychange',visibility);canvas.removeEventListener('pointerdown',lookStart);canvas.removeEventListener('pointermove',lookMove);canvas.removeEventListener('pointerup',lookEnd);canvas.removeEventListener('pointercancel',lookEnd);canvas.removeEventListener('lostpointercapture',lookEnd);canvas.removeEventListener('webglcontextlost',contextLost);controls.removeEventListener('start',manual);controls.dispose();land.dispose();sky.dispose();effects.dispose();forms.dispose();labels.dispose();windField.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove()}}
}
