import { WALL_X } from './cavity-model'
import * as THREE from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {createLandscape} from './terrain'
import {createWindEffects} from './effects'
import {createWindRibbons} from './wind-ribbons'
import { createSandSky } from '@/components/common/landform-lab/sky-dome'
import {createMushroomLabels} from './labels'
import {COMPLETE_FORMS,FORM_LAYOUT,type FormProgress} from './landforms'
import type {WindForm} from './model'
import {DEFAULTS,HEIGHT,clamp,featureAnchor,groundHeight,initialRadius,loss,type Conditions,type Feature,type Motion,type View} from './model'
export interface SceneState{dose:number;conditions:Conditions;active:boolean;labels:boolean;wind:boolean;sand:boolean;outline:boolean;detail:boolean;micro:number;microActive?:boolean;wallMode?:boolean;formFocus?:WindForm|null;formsProgress?:FormProgress;overview?:boolean}
/** Fit the whole outcrop between the header and timeline, including its ground contact. */
export function fitWindFormShot(points:THREE.Vector3[],aspect:number){
  const box=new THREE.Box3().setFromPoints(points),center=box.getCenter(new THREE.Vector3()),radius=box.getBoundingSphere(new THREE.Sphere()).radius
  const direction=new THREE.Vector3(.62,.82,-1).normalize(),right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize(),up=new THREE.Vector3().crossVectors(direction,right).normalize(),tan=Math.tan(THREE.MathUtils.degToRad(25))
  const local=points.map(point=>{const q=point.clone().sub(center);return {x:q.dot(right),y:q.dot(up),z:q.dot(direction)}})
  function frame(distance:number){let shift=0,minY=0,maxY=0,maxX=0
    for(let i=0;i<6;i++){minY=Infinity;maxY=-Infinity;maxX=0;for(const p of local){const depth=Math.max(.01,distance-p.z),y=(p.y-shift)/(depth*tan);minY=Math.min(minY,y);maxY=Math.max(maxY,y);maxX=Math.max(maxX,Math.abs(p.x/(depth*tan*aspect)))}if(i<5)shift+=((minY+maxY)/2-.1)*distance*tan}
    return {shift,fits:minY>=-.48&&maxY<=.68&&maxX<=.61}
  }
  let near=Math.max(4,radius+1),far=Math.max(30,radius*12)
  for(let i=0;i<26;i++){const mid=(near+far)/2;if(frame(mid).fits)far=mid;else near=mid}
  const target=center.addScaledVector(up,frame(far).shift)
  // Keep the orbit pivot in the lower body of the landform, never below its floor.
  target.y=Math.max(target.y,box.min.y+(box.max.y-box.min.y)*.22)
  for(const point of points){const q=point.clone().sub(target),x=q.dot(right),y=q.dot(up),z=q.dot(direction);far=Math.max(far,z+Math.max(Math.abs(x)/(tan*aspect*.61),Math.max(0,y)/(tan*.68),Math.max(0,-y)/(tan*.48)))}
  const position=target.clone().addScaledVector(direction,far)
  return {position,target}
}
export function createMushroomScene(host:HTMLElement,select:(id:Feature)=>void,manual:()=>void,failure:(s:string)=>void){
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.07;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false
  const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label','风蚀地貌三维场景，拖动旋转，滚轮缩放');host.appendChild(canvas)
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,1,.08,12000),controls=new OrbitControls(camera,canvas)
  controls.enableDamping=true;controls.dampingFactor=.08;controls.enablePan=false;controls.minDistance=2.8;controls.maxDistance=1500;controls.maxPolarAngle=Math.PI*.494
  camera.position.set(30,164,-208);controls.target.set(0,2,10)
  const direction=new THREE.Vector3(-.86,.72,-.65).normalize(),sun=new THREE.DirectionalLight('#ffedcc',3.4);sun.position.copy(direction).multiplyScalar(150);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-55,right:55,top:55,bottom:-55,near:10,far:380});sun.shadow.normalBias=.045;sun.shadow.bias=-.00012;sun.shadow.radius=2
  const fill=new THREE.DirectionalLight('#bdd4df',.72);fill.position.set(20,9,-20);scene.add(sun,sun.target,fill,new THREE.HemisphereLight('#d3e0e5','#927657',1.3))
  const land=createLandscape(renderer),effects=createWindEffects(),sky=createSandSky(direction),windRibbons=createWindRibbons(land.surfaceHeight);scene.add(land.root,effects.root,sky.root,windRibbons.root)
  let state:SceneState={dose:.72,conditions:{...DEFAULTS},active:true,labels:true,wind:true,sand:true,outline:false,detail:false,micro:1},disposed=false,raf=0,last=0,clock=0,dirty=true,roaming=false,yaw=0,pitch=0,lastLabels=0,lastShadow=0,lastDose=-1,lastRock=-1,lastMicro=-1,wallClock=0
  let flight:{from:THREE.Vector3;to:THREE.Vector3;targetFrom:THREE.Vector3;targetTo:THREE.Vector3;start:number;arc:number}|null=null,looking:{id:number;x:number;y:number}|null=null
  const size=new THREE.Vector2(),look=new THREE.Vector3(),keys=new Set<string>(),motions=new Set<Motion>()
  const ray=new THREE.Raycaster(),labelWorld=new THREE.Vector3(),rayDirection=new THREE.Vector3()
  const annotations=createMushroomLabels(host,select,point=>{labelWorld.set(...point);const distance=camera.position.distanceTo(labelWorld);rayDirection.subVectors(labelWorld,camera.position).normalize();ray.set(camera.position,rayDirection);const hit=ray.intersectObjects([land.hero,...land.landforms.meshes],false)[0];return Boolean(hit&&hit.distance<distance-.24)})
  function collides(p:THREE.Vector3){if(p.y<land.surfaceHeight(p.x,p.z)+.55)return true;if(p.y>HEIGHT+.7)return false;const a=Math.atan2(p.z/.88,p.x),r=initialRadius(clamp(p.y,0,HEIGHT),a)-state.dose*loss(clamp(p.y,0,HEIGHT),a,state.conditions.rock);return Math.hypot(p.x,p.z/.88)<r+.65}
  function safe(p:THREE.Vector3){p.x=clamp(p.x,-1600,1600);p.z=clamp(p.z,-1600,1600);p.y=clamp(p.y,land.surfaceHeight(p.x,p.z)+.8,1700);if(collides(p)){const a=Math.atan2(p.z,p.x);const clearance=Math.max(7.2,initialRadius(clamp(p.y,0,HEIGHT),a)+1.2);p.x=Math.cos(a)*clearance;p.z=Math.sin(a)*clearance}}
  function shadows(target:THREE.Vector3,extent=55){sun.target.position.set(target.x,0,target.z);sun.position.copy(sun.target.position).addScaledVector(direction,280);Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:5,far:700});sun.shadow.camera.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true}
  function clearInput(){keys.clear();motions.clear();looking=null}
  function syncLook(){camera.getWorldDirection(look);yaw=Math.atan2(-look.x,-look.z);pitch=Math.asin(clamp(look.y,-.99,.99))}
  function flightTo(position:THREE.Vector3,target:THREE.Vector3){safe(position);let arc=0;for(let j=1;j<40;j++){const p=camera.position.clone().lerp(position,j/40);if(collides(p))arc=Math.max(arc,(Math.max(HEIGHT+2,land.surfaceHeight(p.x,p.z)+4)-p.y)/Math.sin(Math.PI*j/40))}camera.getWorldDirection(look);flight={from:camera.position.clone(),to:position,targetFrom:camera.position.clone().addScaledVector(look,Math.min(25,camera.position.distanceTo(controls.target))),targetTo:target,start:performance.now(),arc:Math.max(0,arc)}}
  let framedForm:WindForm|null=null
  function fly(view:View){framedForm=null;roaming=false;clearInput();controls.enabled=state.active
    const shots:Record<View,{p:[number,number,number];t:[number,number,number]}>= {overview:{p:[27,164,-208],t:[-5,2,10]},mushroom:{p:[12,8,-20],t:[0,3.2,0]},side:{p:[22,4.6,0],t:[0,3.1,0]},abrasion:{p:[9.5,3.2,-14],t:[0,2,-1.2]},top:{p:[0,267,16],t:[0,0,14]},wall:{p:[-22,3.7,17],t:[-23,2.4,0]}}
    const shot=shots[view],target=new THREE.Vector3(...shot.t),scale=Math.max(1,Math.min(1.7,1.2/camera.aspect)),position=new THREE.Vector3(...shot.p).sub(target).multiplyScalar(scale).add(target);shadows(target,view==='overview'||view==='top'?155:55);flightTo(position,target)
  }
  // Follow the shrinking outcrop until the visitor takes control. A fixed fit
  // to the starting plateau leaves the isolated pillars tiny at the last step.
  function formShot(id:WindForm){
    const f=FORM_LAYOUT.find(item=>item.id===id)!
    const p=state.formsProgress?.[id]??1
    const eroded=THREE.MathUtils.smoothstep(p,.08,.92)
    const shots={
      castle:   {elevation:.68-.22*eroded,distance:126-18*eroded,aim:9-1.8*eroded},
      pillar:   {elevation:.68-.32*eroded,distance:42-11*eroded,aim:4.7-.75*eroded},
      basin:    {elevation:.96,distance:94,aim:-1.7*eroded},
      remnant:  {elevation:.58-.24*eroded,distance:94-49*eroded,aim:5.1-2.0*eroded},
    }[id]
    const target=new THREE.Vector3(f.x,shots.aim,f.z)
    const offset=new THREE.Vector3(.6,shots.elevation,-1).normalize()
    const position=target.clone().addScaledVector(offset,shots.distance*Math.max(1,1.3/camera.aspect))
    return {position,target}
  }
  function focus(id:Feature){
    roaming=false;clearInput();controls.enabled=state.active;framedForm=null
    const form=FORM_LAYOUT.find(f=>f.id===id.split(':')[0])
    if(form){
      land.landforms.update(state.formsProgress??COMPLETE_FORMS,clock,state.conditions,state.wind,state.sand)
      const shot=formShot(form.id)
      if(id.includes(':')){
        shot.target.set(...land.landforms.anchor(id))
        const distance=(form.id==='pillar'?13:30)*Math.max(1,1.1/camera.aspect)
        shot.position.copy(shot.target).addScaledVector(new THREE.Vector3(.6,.85,-1).normalize(),distance)
      }else framedForm=form.id
      shadows(new THREE.Vector3(form.x,0,form.z),Math.max(28,form.scale*185))
      flightTo(shot.position,shot.target)
      return
    }
    const target=new THREE.Vector3(...featureAnchor(id,state.dose,state.conditions.rock)),delta=id==='niche'||id==='honeycomb'?new THREE.Vector3(0,1,7):id==='abrasion'?new THREE.Vector3(7,2,-9):id==='cap'?new THREE.Vector3(10,2,12):new THREE.Vector3(8,2,10);delta.multiplyScalar(Math.max(1,Math.min(1.5,1.15/camera.aspect)));shadows(target);flightTo(target.clone().add(delta),target)}
  function manualOrbit(){framedForm=null;flight=null;manual()}
  controls.addEventListener('start',manualOrbit)
  function keyDown(e:KeyboardEvent){if(!roaming||!state.active||e.ctrlKey||e.metaKey||e.altKey||e.target instanceof Element&&e.target.closest('input,select,textarea,dialog'))return;if(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space','ShiftLeft','ShiftRight'].includes(e.code)){e.preventDefault();if(flight)syncLook();flight=null;keys.add(e.code)}}
  function keyUp(e:KeyboardEvent){keys.delete(e.code)}
  function pointerDown(e:PointerEvent){if(!roaming||!state.active)return;syncLook();flight=null;looking={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)}
  function pointerMove(e:PointerEvent){if(!looking||looking.id!==e.pointerId)return;yaw-=(e.clientX-looking.x)*.003;pitch=clamp(pitch-(e.clientY-looking.y)*.003,-1.45,1.45);looking.x=e.clientX;looking.y=e.clientY}
  function pointerEnd(){looking=null}
  let pickStart:{x:number;y:number}|null=null
  function pickDown(e:PointerEvent){if(!roaming&&state.active)pickStart={x:e.clientX,y:e.clientY}}
  function pickUp(e:PointerEvent){if(!pickStart||roaming||!state.active)return;const start=pickStart;pickStart=null;if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>5)return;const rect=canvas.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera);const hit=ray.intersectObjects([land.hero,land.wall,...land.landforms.meshes],false)[0];if(hit){const id=hit.object.userData.windForm as WindForm|undefined;if(id)select(id)
    else if(hit.object===land.wall)select(hit.point.x<WALL_X?'niche':'honeycomb')
    else select(hit.point.y<.8?'foot':hit.point.y<3.65?'neck':'cap')}}
  function move(dt:number){const f=Number(keys.has('KeyW')||motions.has('forward'))-Number(keys.has('KeyS')||motions.has('back')),s=Number(keys.has('KeyD')||motions.has('right'))-Number(keys.has('KeyA')||motions.has('left')),u=Number(keys.has('KeyE')||keys.has('Space')||motions.has('up'))-Number(keys.has('KeyQ')||motions.has('down')),step=new THREE.Vector3(-Math.sin(yaw)*f+Math.cos(yaw)*s,u,-Math.cos(yaw)*f-Math.sin(yaw)*s)
    if(step.lengthSq()){step.normalize().multiplyScalar(dt*(keys.has('ShiftLeft')||keys.has('ShiftRight')?18:5));const next=camera.position.clone().add(step);if(!collides(next)){camera.position.copy(next);safe(camera.position)}}camera.lookAt(camera.position.x-Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z-Math.cos(yaw)*Math.cos(pitch))
  }
  const observer=new ResizeObserver(()=>dirty=true)
  function resize(){const w=Math.round(host.clientWidth),h=Math.round(host.clientHeight);if(!w||!h)return;renderer.getSize(size);if(size.x!==w||size.y!==h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}dirty=false}
  function labels(){const extra=state.formFocus?land.landforms.annotations(state.formFocus):state.overview?[{id:'mushroom',target:'cap' as Feature,title:'风蚀蘑菇',detail:'近地风沙磨蚀使岩体下部后退',point:[0,HEIGHT,0] as [number,number,number],surface:false},...land.landforms.annotations(null),{id:'wall',target:'niche' as Feature,title:'岩壁凹穴',detail:'壁龛与蜂窝作为差异风化拓展',point:[-23,3,0] as [number,number,number],surface:false}]:undefined;annotations.update(camera,{...state,extra,bounds:state.formFocus?land.landforms.bounds(state.formFocus):undefined},state.labels&&!roaming)}
  let stoppedAt=0
  function schedule(){
    if(disposed)return
    if(!state.active||document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;if(!stoppedAt)stoppedAt=performance.now();last=0;return}
    if(stoppedAt){if(flight)flight.start+=performance.now()-stoppedAt;stoppedAt=0}
    if(!raf)raf=requestAnimationFrame(frame)
  }
  function visibility(){last=0;clearInput();schedule()}
  function contextLost(e:Event){e.preventDefault();failure('图形上下文中断，请刷新页面重新加载。')}
  function frame(t:number){raf=0;if(disposed||!state.active||document.hidden)return;raf=requestAnimationFrame(frame);const dt=Math.min(.06,(t-(last||t))/1000);last=t;if(dirty)resize()
    if(state.active){clock+=dt;if(flight){const p=clamp((t-flight.start)/1700),q=p*p*(3-2*p);camera.position.lerpVectors(flight.from,flight.to,q);camera.position.y+=Math.sin(Math.PI*q)*flight.arc;controls.target.lerpVectors(flight.targetFrom,flight.targetTo,q);camera.lookAt(controls.target);if(p>=1){flight=null;syncLook()}}else if(roaming)move(dt);else{
      if(framedForm&&framedForm===state.formFocus){
        const shot=formShot(framedForm),t=1-Math.exp(-dt*7)
        camera.position.lerp(shot.position,t);controls.target.lerp(shot.target,t)
      }
      controls.update();safe(camera.position)
    }}
    if(state.active&&state.wallMode&&state.conditions.wind>0)wallClock+=dt*[0,.65,1,1.45][state.conditions.wind]!;land.update(state.dose,state.conditions.rock,state.outline,state.micro,wallClock,Boolean(state.wallMode)&&state.sand&&state.conditions.wind>0&&state.conditions.sand>0);if((Math.abs(state.dose-lastDose)>.001||state.conditions.rock!==lastRock||Math.abs(state.micro-lastMicro)>.005)&&t-lastShadow>90){renderer.shadowMap.needsUpdate=true;lastShadow=t;lastDose=state.dose;lastRock=state.conditions.rock;lastMicro=state.micro}
    if(land.landforms.update(state.formsProgress??COMPLETE_FORMS,clock,state.conditions,state.wind,state.sand)){
      const p=state.formFocus&&state.formsProgress?.[state.formFocus]
      if(t-lastShadow>90||p===0||p===1){renderer.shadowMap.needsUpdate=true;lastShadow=t}
    }
    windRibbons.update(dt,state.conditions,state.dose,camera,state.wind,Boolean(state.wallMode));effects.update(clock,state.dose,state.conditions,state.sand,state.wind,state.detail);renderer.render(scene,camera);if(t-lastLabels>250){labels();lastLabels=t}
  }
  window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',clearInput);document.addEventListener('visibilitychange',visibility);canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerEnd);canvas.addEventListener('pointercancel',pointerEnd);canvas.addEventListener('lostpointercapture',pointerEnd);canvas.addEventListener('webglcontextlost',contextLost)
  canvas.addEventListener('pointerdown',pickDown);canvas.addEventListener('pointerup',pickUp)
  resize();camera.lookAt(controls.target);observer.observe(host);renderer.shadowMap.needsUpdate=true;raf=requestAnimationFrame(frame)
  return {update(next:SceneState){state={...next,conditions:{...next.conditions}};controls.enabled=state.active&&!roaming;if(!state.active)clearInput();schedule()},fly,focus,roam(){roaming=true;clearInput();controls.enabled=false;flightTo(new THREE.Vector3(10,1.7,12),new THREE.Vector3(0,2,0));canvas.focus({preventScroll:true})},move(m:Motion,down:boolean){if(down){if(flight)syncLook();flight=null;motions.add(m)}else motions.delete(m)},dispose(){disposed=true;canvas.removeEventListener('pointerdown',pickDown);canvas.removeEventListener('pointerup',pickUp);cancelAnimationFrame(raf);observer.disconnect();window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',clearInput);document.removeEventListener('visibilitychange',visibility);canvas.removeEventListener('pointerdown',pointerDown);canvas.removeEventListener('pointermove',pointerMove);canvas.removeEventListener('pointerup',pointerEnd);canvas.removeEventListener('pointercancel',pointerEnd);canvas.removeEventListener('lostpointercapture',pointerEnd);canvas.removeEventListener('webglcontextlost',contextLost);controls.removeEventListener('start',manualOrbit);controls.dispose();land.dispose();effects.dispose();windRibbons.dispose();sky.dispose();annotations.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove()}}
}
