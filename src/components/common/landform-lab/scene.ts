import * as THREE from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {createDesertSky} from './sky'
import {clamp} from './math'
import {createStillFrame} from './still-frame'
import {createRenderLoop,scenePixelRatio,sceneRenderRate} from './render-loop'
import type {Lesson,State,Vec3} from './types'
export function createScene(host:HTMLElement,lesson:Lesson,select:(id:string)=>void,manual:()=>void,failure:(s:string)=>void,status?:(s:string)=>void){
 const danxia=lesson.id==='danxia-landform',balanced=danxia||lesson.id==='karst-evolution';let loop:ReturnType<typeof createRenderLoop>|undefined
 const budget=balanced?{rainAndWater:12,evolution:20,interaction:30,pixels:1_850_000,shadowMs:360}:{rainAndWater:20,evolution:30,interaction:60,pixels:3_000_000,shadowMs:180}
 const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:balanced?'default':'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.25));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;renderer.localClippingEnabled=true
 const canvas=renderer.domElement;
 canvas.tabIndex=0;canvas.setAttribute('aria-label',lesson.title+'三维场景，拖动旋转、滚轮缩放');host.appendChild(canvas)
 if(import.meta.env.DEV)canvas.dataset.renderPolicy=JSON.stringify({scheduler:balanced?'on-demand':'continuous',fps:balanced?{still:0,rainAndWater:budget.rainAndWater,evolution:budget.evolution,interaction:budget.interaction,hiddenOrModal:0}:null,maxDrawingPixels:balanced?budget.pixels:null,maxPixelRatio:1.25,shadows:'on geometry changes, minimum interval '+budget.shadowMs+'ms during motion'})
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(49,1,.5,18000),controls=new OrbitControls(camera,canvas);controls.enableDamping=true;controls.dampingFactor=.08;controls.enablePan=false;controls.minDistance=8;controls.maxDistance=lesson.id==='karst-evolution'?7600:5600;controls.maxPolarAngle=Math.PI*.496
 const sunDirection=new THREE.Vector3(-.65,.65,.36).normalize(),sun=new THREE.DirectionalLight('#fff0d9',3.1);sun.position.copy(sunDirection).multiplyScalar(650);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-650,right:650,top:650,bottom:-650,near:1,far:1600});sun.shadow.normalBias=.22;sun.shadow.bias=-.00008;sun.shadow.radius=2
 if(balanced)sun.shadow.mapSize.set(1536,1536)
 if(danxia){
  // Include the full valley. The small close-up frustum cut a rectangular
  // shadow across the middle of the river, even on the overview.
  sun.position.copy(sunDirection).multiplyScalar(4750)
  Object.assign(sun.shadow.camera,{left:-3550,right:3550,top:3550,bottom:-3550,far:9500})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias=1.45
  camera.near=1.4
 }
 const fill=new THREE.DirectionalLight('#b4cbd8',.6);fill.position.set(300,250,-100);const hemi=new THREE.HemisphereLight('#c4d8e1','#797455',1.5);scene.add(sun,sun.target,fill,hemi)
 const landscape=lesson.create(renderer,invalidateLandscape),sky=createDesertSky(sunDirection,lesson.id==='karst-evolution',balanced);scene.add(landscape.root,sky.root)
 const stillFrame=balanced&&landscape.stillFrame?createStillFrame(renderer,scene,camera,sky.root,landscape.stillFrame):undefined;if(balanced)renderer.info.autoReset=false
 // With automatic shadow updates disabled, the first draw must allocate the
 // PCF map even if the first animation timestamp falls inside the throttle interval.
 let state:State={progress:0,conditions:{...lesson.defaults},labels:true,rain:false,section:false,active:true},raf=0,last=0,time=0,dead=false,dirty=true,lastLabels=0,lastShadow=-Infinity,lastProgress=-1,lastSection=false,roaming=false,yaw=0,pitch=0,drag:{id:number;x:number;y:number}|null=null
 let interactiveUntil=0,interacting=false,effectsUntil=0,suspended=false,suspendedAt=0,labelsDirty=true,settingsSection:boolean|undefined,shadowDirty=true,lastEvent:number|undefined,totalFrames=0,totalShadows=0
 function invalidateLandscape(){if(!loop)return;shadowDirty=true;stillFrame?.invalidate();requestRender()}
 function requestRender(){labelsDirty=true;loop?.invalidate()}
 // The water clock continues while geological time is paused. An inactive
 // lesson still suspends the entire loop, including this low-rate pass.
 function ambient(t:number){return state.rain||t<effectsUntil||Boolean(landscape.hasFlow?.(state))}
 function frameRate(t:number){return sceneRenderRate({active:state.active,hidden:document.hidden,interacting:Boolean(flight||interacting||t<interactiveUntil||roaming&&(keys.size>0||motions.size>0||drag)),playing:Boolean(state.playing),ambient:ambient(t)},budget)}
 function interactionEnd(){interacting=false;interactiveUntil=performance.now()+1200;requestRender()}
 let modelStatus='';let trackId='',trackAnchor=new THREE.Vector3();const keys=new Set<string>(),motions=new Set<string>(),world=new THREE.Vector3(),projected=new THREE.Vector3(),ray=new THREE.Raycaster(),direction=new THREE.Vector3(),size=new THREE.Vector2();let flight:{from:THREE.Vector3;to:THREE.Vector3;fromTarget:THREE.Vector3;toTarget:THREE.Vector3;start:number;arc:number}|null=null
 const overlay=document.createElement('div');overlay.className='lab-labels';host.appendChild(overlay)
 const svgNS='http://www.w3.org/2000/svg',leaders=document.createElementNS(svgNS,'svg');leaders.classList.add('lab-marker-leaders');leaders.setAttribute('aria-hidden','true');overlay.appendChild(leaders)
 const markers=lesson.features.map(f=>{const el=document.createElement(f.labelOnly?'div':'button');el.className='lab-marker'+(f.labelOnly?' lab-process-marker':'');el.textContent=f.name;if(!f.labelOnly){el.setAttribute('aria-label','飞近观察'+f.name);el.onclick=()=>select(f.id)}const line=document.createElementNS(svgNS,'path'),dot=document.createElementNS(svgNS,'circle');line.setAttribute('class',f.labelOnly?'process-leader':'');dot.setAttribute('r',f.labelOnly?'3':'2.5');leaders.append(line,dot);overlay.appendChild(el);return {f,el,line,dot}})
 function clear(){keys.clear();motions.clear();drag=null;interacting=false}
 function safe(p:THREE.Vector3){const extent=lesson.id==='karst-evolution'?6900:5000;p.x=clamp(p.x,-extent,extent);p.z=clamp(p.z,state.section?20:-extent,extent);p.y=clamp(p.y,state.section?-90:landscape.ground(p.x,p.z)+10,6500)}
 function clearOrbitMomentum(){const damping=controls.enableDamping;controls.enableDamping=false;controls.update();controls.enableDamping=damping}
 function lookAngles(){camera.getWorldDirection(direction);yaw=Math.atan2(-direction.x,-direction.z);pitch=Math.asin(clamp(direction.y,-.99,.99))}
 function fly(id:string){landscape.update(state,time,0);if(roaming){camera.getWorldDirection(direction);controls.target.copy(camera.position).addScaledVector(direction,180)}clearOrbitMomentum();roaming=false;clear();controls.enabled=state.active;trackId=id;trackAnchor.set(...landscape.anchor(id));const shot=landscape.shot(id),target=new THREE.Vector3(...shot.target),p=new THREE.Vector3(...shot.position),scale=id==='section'?Math.max(1,Math.min(1.55,1.30/camera.aspect)):Math.max(1,Math.min(1.45,1.05/camera.aspect));p.sub(target).multiplyScalar(scale).add(target);safe(p);let arc=0
  if(!state.section)for(let i=1;i<25;i++){const q=camera.position.clone().lerp(p,i/25);arc=Math.max(arc,(landscape.ground(q.x,q.z)+18-q.y)/Math.sin(Math.PI*i/25))}
  flight={from:camera.position.clone(),to:p,fromTarget:controls.target.clone(),toTarget:target,start:performance.now(),arc:Math.max(0,arc)};requestRender()
 }
 function stop(){flight=null;trackId='';interacting=true;requestRender();manual()}
 function down(e:KeyboardEvent){if(!roaming||!state.active||e.ctrlKey||e.metaKey||e.altKey||e.target instanceof Element&&e.target.closest('input,select,textarea,dialog'))return;if(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space','ShiftLeft','ShiftRight'].includes(e.code)){e.preventDefault();if(flight)lookAngles();flight=null;keys.add(e.code);requestRender()}}
 function up(e:KeyboardEvent){keys.delete(e.code);requestRender()}
 function pointerDown(e:PointerEvent){if(!roaming||!state.active)return;lookAngles();flight=null;drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);requestRender()}
 function pointerMove(e:PointerEvent){if(!drag||drag.id!==e.pointerId)return;yaw-=(e.clientX-drag.x)*.003;pitch=clamp(pitch-(e.clientY-drag.y)*.003,-1.45,1.45);drag.x=e.clientX;drag.y=e.clientY;requestRender()}
 function pointerEnd(){drag=null;interactionEnd()}
 function move(dt:number){const f=Number(keys.has('KeyW')||motions.has('forward'))-Number(keys.has('KeyS')||motions.has('back')),s=Number(keys.has('KeyD')||motions.has('right'))-Number(keys.has('KeyA')||motions.has('left')),u=Number(keys.has('KeyE')||keys.has('Space')||motions.has('up'))-Number(keys.has('KeyQ')||motions.has('down')),step=new THREE.Vector3(-Math.sin(yaw)*f+Math.cos(yaw)*s,u,-Math.cos(yaw)*f-Math.sin(yaw)*s)
  if(step.lengthSq()){step.normalize().multiplyScalar(dt*(keys.has('ShiftLeft')||keys.has('ShiftRight')?150:45));const next=camera.position.clone().add(step);if(next.y>=landscape.ground(next.x,next.z)+2||state.section){camera.position.copy(next);safe(camera.position)}}camera.lookAt(camera.position.x-Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z-Math.cos(yaw)*Math.cos(pitch))
 }
 function resize(){const w=Math.round(host.clientWidth),h=Math.round(host.clientHeight);if(!w||!h)return;if(balanced){const ratio=scenePixelRatio(w,h,devicePixelRatio,budget.pixels);if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio)}renderer.getSize(size);if(size.x!==w||size.y!==h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}dirty=false}
 const observer=new ResizeObserver(()=>{dirty=true;requestRender()})
 function labels(){
  overlay.hidden=!state.labels||roaming;if(overlay.hidden)return
  const bounds=host.getBoundingClientRect(),width=host.clientWidth,height=host.clientHeight
  const blockers=Array.from(host.parentElement!.querySelectorAll('.floating-feature-card,.lab-story,.lab-header,.lab-footer')).map(e=>e.getBoundingClientRect()),used:DOMRect[]=[]
  leaders.setAttribute('viewBox',`0 0 ${width} ${height}`)
  const priority=(f:Lesson['features'][number])=>Number(f.id===state.focus)*10+Number(Boolean(f.labelOnly))*2
  for(const {f,el,line,dot} of [...markers].sort((a,b)=>priority(b.f)-priority(a.f))){
   line.style.display=dot.style.display='none';el.hidden=true
   el.classList.toggle('is-focused',f.id===state.focus)
   if(!landscape.available(f.id,state)||f.section&&!state.section||state.section&&['cluster','tower','karren','stone-forest','village','farmland','spring','limestone'].includes(f.id))continue
   if(trackId==='pit'&&f.id==='pit-rim'&&landscape.available('pit',state))continue
   // At regional scale the tiny calcite forms project into the same few
   // pixels. Keep the drainage path visible, reveal detail as we approach.
   if(lesson.id==='karst-evolution'&&f.id!==state.focus&&!f.labelOnly){
    if(trackId==='natural-bridge'&&f.id!=='natural-bridge')continue
    if(['stalagmite','stalactite','column','flowstone'].includes(trackId)&&['doline','shaft','pit','infiltration','soil'].includes(f.id))continue
   }
   if(state.section&&lesson.id==='karst-evolution'&&!f.labelOnly&&f.id!==state.focus){
    const range=camera.position.distanceTo(controls.target)
    if(range>415&&['stalactite','stalagmite','column','flowstone','water-table'].includes(f.id))continue
    if(range>415&&state.progress>.32&&['soil','infiltration'].includes(f.id))continue
    if(range<=415&&range>235&&['soil','infiltration','flowstone'].includes(f.id))continue
   }
   world.set(...landscape.anchor(f.id));projected.copy(world).project(camera)
   const x=(projected.x*.5+.5)*width,y=(-projected.y*.5+.5)*height
   if(projected.z>1||projected.z< -1||x<12||x>width-12||y<85||y>height-30)continue
   let blocked=false
   if(!state.section&&!f.id.startsWith('pit-'))for(let i=1;i<36;i++){const q=i/36,px=camera.position.x+(world.x-camera.position.x)*q,pz=camera.position.z+(world.z-camera.position.z)*q,py=camera.position.y+(world.y-camera.position.y)*q;if(landscape.isOccluding?landscape.isOccluding(px,py+3,pz):landscape.ground(px,pz)>py+3){blocked=true;break}}
   if(blocked)continue
   el.hidden=false;const w=el.offsetWidth,h=el.offsetHeight
   const placements=[[18,-h-24],[-w-18,-h-24],[20,22],[-w-20,22],[-w/2,-h-64],[-w/2,64],[48,-h/2],[-w-48,-h/2]]
   if(state.section&&f.id==='river')placements.unshift(...placements.splice(2,2))
   if(danxia&&['process-detach','process-fall','process-roll','process-rest'].includes(f.id))placements.unshift([86,-h-53],[-w-86,-h-53])
   let placed:DOMRect|undefined
   for(const [dx,dy] of placements){const left=x+dx!,top=y+dy!,box=new DOMRect(bounds.left+left,bounds.top+top,w,h);if(left<12||left+w>width-12||top<84||top+h>height-24||[...blockers,...used].some(a=>box.left<a.right+8&&box.right>a.left-8&&box.top<a.bottom+8&&box.bottom>a.top-8))continue;el.style.transform=`translate(${Math.round(left)}px,${Math.round(top)}px)`;placed=box;break}
   if(!placed){el.hidden=true;continue}used.push(placed)
   const left=placed.left-bounds.left,top=placed.top-bounds.top,endX=clamp(x,left,left+placed.width),endY=clamp(y,top,top+placed.height)
   line.setAttribute('d',`M ${x} ${y} L ${endX} ${endY}`);dot.setAttribute('cx',String(x));dot.setAttribute('cy',String(y));line.style.display=dot.style.display=''
  }
 }
 function suspension(){if(!balanced)return;const pause=document.hidden||!state.active;if(suspended===pause)return;suspended=pause;const now=performance.now();if(pause){suspendedAt=now;idleStats('suspended')}else{if(flight)flight.start+=now-suspendedAt;effectsUntil+=now-suspendedAt;measureStart=now;measureFrames=measureCpu=measureMax=0}loop?.suspend(pause)}
 function visibility(){last=0;clear();suspension()}
 function idleStats(mode:string){if(import.meta.env.DEV)canvas.dataset.renderStats=JSON.stringify({...JSON.parse(canvas.dataset.renderStats||'{}'),fps:0,cpuMs:0,maxCpuMs:0,totalFrames,totalShadows,mode,targetFps:0,view:trackId,section:state.section,position:camera.position.toArray(),target:controls.target.toArray(),flying:Boolean(flight),triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,pixelRatio:renderer.getPixelRatio()})}
 function lost(e:Event){e.preventDefault();failure('图形上下文已中断，请刷新重新加载。')}
 let measureStart=0,measureFrames=0,measureCpu=0,measureMax=0;
 function frame(t:number,elapsed?:number){const frameStart=performance.now();if(dead)return;if(!balanced)raf=requestAnimationFrame(frame);const dt=elapsed??Math.min(.25,(t-(last||t))/1000);last=t;if(document.hidden)return;if(dirty)resize();if(state.active&&(!balanced||state.playing||ambient(t)))time+=dt;if(settingsSection!==state.section){settingsSection=state.section;const karst=lesson.id==='karst-evolution';sky.setCutaway(karst&&state.section);renderer.toneMappingExposure=karst?1.10:1.08;sun.color.set(karst?'#fff0d2':'#fff0d9');hemi.color.set(karst?'#e0e6cc':'#c4d8e1');hemi.groundColor.set(karst?'#a89e72':'#797455');sun.intensity=state.section?.82:(karst?4.25:3.65);hemi.intensity=state.section?.72:(karst?1.42:1.51);fill.intensity=state.section?.32:(karst?.65:.62);controls.minDistance=state.section?36:8;controls.minAzimuthAngle=state.section?-.58:-Infinity;controls.maxAzimuthAngle=state.section?.58:Infinity;controls.minPolarAngle=state.section?.65:0;controls.maxPolarAngle=state.section?Math.PI*.58:Math.PI*.496;}const followOverview=danxia&&['overview','genesis','sediment','redbeds','uplift','basin','runoff','river','gorge'].includes(trackId)&&!state.section&&!roaming,previousOverview=followOverview?landscape.shot(trackId):null,followGround=lesson.id==='danxia-landform'&&!followOverview&&!state.section&&!flight&&!roaming&&(!state.tracking||['collapse','weathering'].includes(trackId)),oldTargetGround=followGround?landscape.ground(controls.target.x,controls.target.z):0;landscape.update(state,time,dt);if(previousOverview){const next=landscape.shot(trackId),targetShift=new THREE.Vector3(...next.target).sub(new THREE.Vector3(...previousOverview.target)),positionShift=new THREE.Vector3(...next.position).sub(new THREE.Vector3(...previousOverview.position)),scale=Math.max(1,Math.min(1.45,1.05/camera.aspect));positionShift.sub(targetShift).multiplyScalar(scale).add(targetShift);camera.position.add(positionShift);controls.target.add(targetShift);if(flight){flight.from.add(positionShift);flight.to.add(positionShift);flight.fromTarget.add(targetShift);flight.toTarget.add(targetShift)}}else if(followGround){const lift=landscape.ground(controls.target.x,controls.target.z)-oldTargetGround;camera.position.y+=lift;controls.target.y+=lift}const message=landscape.status?.()||'';if(message!==modelStatus){modelStatus=message;status?.(message)}
  if(!followOverview&&!followGround&&state.tracking&&trackId&&!['overview','top','surface','section'].includes(trackId)){const next=new THREE.Vector3(...landscape.anchor(trackId)),delta=next.clone().sub(trackAnchor).multiplyScalar(1-Math.exp(-dt*8));if(flight){flight.to.add(delta);flight.toTarget.add(delta)}else{camera.position.add(delta);controls.target.add(delta)}trackAnchor.add(delta)}
  if(state.active){if(flight){labelsDirty=true;const p=clamp((t-flight.start)/1800),q=p*p*(3-2*p);camera.position.lerpVectors(flight.from,flight.to,q);camera.position.y+=Math.sin(q*Math.PI)*flight.arc;controls.target.lerpVectors(flight.fromTarget,flight.toTarget,q);camera.lookAt(controls.target);if(p>=1){flight=null;lookAngles()}}else if(roaming){move(Math.min(.06,dt));labelsDirty=true;}else{controls.update();const oldY=camera.position.y;safe(camera.position);controls.target.y+=camera.position.y-oldY;camera.lookAt(controls.target)}}
  if((t-lastShadow>budget.shadowMs||balanced&&frameRate(t)===0)&&(shadowDirty||state.progress!==lastProgress||state.section!==lastSection||state.focus==='collapse'&&(balanced?state.eventProgress!==lastEvent:state.eventActive))){renderer.shadowMap.needsUpdate=true;stillFrame?.invalidate();lastShadow=t;lastProgress=state.progress;lastSection=state.section;lastEvent=state.eventProgress;shadowDirty=false;totalShadows++}if(balanced)renderer.info.reset();if(stillFrame)stillFrame.render(ambient(t)&&!state.playing&&!state.section&&frameRate(t)===budget.rainAndWater);else renderer.render(scene,camera);totalFrames++;if((!balanced||labelsDirty)&&(t-lastLabels>180||balanced&&frameRate(t)===0)){labels();lastLabels=t;labelsDirty=false}if(import.meta.env.DEV){const cpu=performance.now()-frameStart;measureFrames++;measureCpu+=cpu;measureMax=Math.max(measureMax,cpu);if(t-measureStart>2000){canvas.dataset.renderStats=JSON.stringify({fps:Math.round(measureFrames*1000/(t-measureStart)),cpuMs:Math.round(measureCpu/measureFrames*10)/10,maxCpuMs:Math.round(measureMax),triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,view:trackId,section:state.section,position:camera.position.toArray(),target:controls.target.toArray(),flying:Boolean(flight),totalFrames,totalShadows,cache:stillFrame?.stats(),pixelRatio:renderer.getPixelRatio(),targetFps:balanced?frameRate(t):null,mode:balanced?(frameRate(t)===budget.interaction?'interaction':state.playing?'evolution':'ambient'):'continuous'});measureStart=t;measureFrames=0;measureCpu=0;measureMax=0}if(balanced&&frameRate(t)===0)idleStats('still')}
 }
 const initial=landscape.shot('overview');camera.position.set(...initial.position);controls.target.set(...initial.target);camera.lookAt(controls.target);resize();observer.observe(host);controls.addEventListener('start',stop);if(balanced){controls.addEventListener('end',interactionEnd);controls.addEventListener('change',requestRender)}window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',clear);document.addEventListener('visibilitychange',visibility);canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerEnd);canvas.addEventListener('pointercancel',pointerEnd);canvas.addEventListener('lostpointercapture',pointerEnd);canvas.addEventListener('webglcontextlost',lost);if(balanced){loop=createRenderLoop(frame,frameRate,requestAnimationFrame,cancelAnimationFrame,()=>idleStats('still'));suspension();requestRender()}else raf=requestAnimationFrame(frame)
 return {update(next:State){if(balanced){if(lesson.id==='danxia-landform'&&state.rain&&!next.rain)effectsUntil=performance.now()+2400;if(JSON.stringify(state.conditions)!==JSON.stringify(next.conditions)||state.focus!==next.focus){shadowDirty=true;stillFrame?.invalidate()}if(state.progress!==next.progress||state.section!==next.section||state.eventProgress!==next.eventProgress)stillFrame?.invalidate()}state={...next,conditions:{...next.conditions}};controls.enabled=state.active&&!roaming;if(!state.active)clear();suspension();requestRender()},fly,isFlying:()=>!!flight,available(id:string){return landscape.available(id,state)},demonstrate(){landscape.demonstrate?.();requestRender()},roam(){if(camera.position.y<landscape.ground(camera.position.x,camera.position.z)+4)fly("overview");else flight=null;roaming=true;controls.enabled=false;clear();lookAngles();canvas.focus({preventScroll:true});requestRender()},move(id:string,on:boolean){if(on)motions.add(id);else motions.delete(id);requestRender()},dispose(){dead=true;cancelAnimationFrame(raf);loop?.dispose();observer.disconnect();controls.dispose();window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',clear);document.removeEventListener('visibilitychange',visibility);canvas.removeEventListener('pointerdown',pointerDown);canvas.removeEventListener('pointermove',pointerMove);canvas.removeEventListener('pointerup',pointerEnd);canvas.removeEventListener('pointercancel',pointerEnd);canvas.removeEventListener('lostpointercapture',pointerEnd);canvas.removeEventListener('webglcontextlost',lost);stillFrame?.dispose();landscape.dispose();sky.dispose();overlay.remove();renderer.dispose();renderer.forceContextLoss();canvas.remove()}}
}
