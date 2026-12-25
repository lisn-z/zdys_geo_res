import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {frontSky} from './sky'
import {createLandscape} from './landscape'
import {createAir} from './airflow'
import {createAtmosphere} from './atmosphere'
import {duration,center,frontX,warmX,weatherAt,vortex,stations,stationX,type Experiment} from './model'

export type Pin={text:string,x:number,y:number,kind:string,site?:number}
const V=T.Vector3
const stationNames=['西站','河谷站','东站']
function release(root:T.Object3D){
  const textures=new Set<T.Texture>(),materials=new Set<T.Material>(),geometries=new Set<T.BufferGeometry>()
  root.traverse(obj=>{
    if(obj instanceof T.InstancedMesh)obj.dispose()
    const p=obj as T.Mesh
    if(p.geometry)geometries.add(p.geometry)
    if(p.material)for(const m of Array.isArray(p.material)?p.material:[p.material])materials.add(m)
  })
  for(const m of materials){
    for(const v of Object.values(m))if(v instanceof T.Texture)textures.add(v)
    if(m instanceof T.ShaderMaterial)for(const u of Object.values(m.uniforms))if(u.value instanceof T.Texture)textures.add(u.value)
    m.dispose()
  }
  geometries.forEach(g=>g.dispose())
  textures.forEach(t=>t.dispose())
}
export function makeWorld(canvas:HTMLCanvasElement,s:Experiment,advance:(dt:number)=>boolean,publish:(p:Pin[])=>void,visit:(i:number)=>void){
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'high-performance'})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(44,1,.85,1230)
  const light=new T.DirectionalLight(0xffefcf,2.2)
  light.position.set(-103,139,48)
  const horizon=new T.Color(0xc1e7fb),sky=frontSky(light.position,horizon)
  const hemi=new T.HemisphereLight(0xe0f3ff,0xafb7a3,1.85)
  const fog=new T.Fog(horizon,165,530)
  const atmos=createAtmosphere(),land=createLandscape(atmos.shadowMap),air=createAir(land.ground)
  scene.background=horizon;scene.fog=fog
  scene.add(light,hemi,land.root,sky.object,atmos.root,air.root)
  const controls=new OrbitControls(camera,canvas)
  controls.enableDamping=false;controls.enablePan=false;controls.rotateSpeed=.53;controls.zoomSpeed=.83
  const target=new V(),eye=new V(),from=new V(),oldTarget=new V(),projected=new V()
  const clear=new T.Color(0xb7e8fb),overcast=new T.Color(0x506681)
  const state={width:0,height:0}
  const marker=new T.Mesh(new T.RingGeometry(2.2,2.52,64).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0xffdb6b,transparent:true,opacity:.95,side:T.DoubleSide,depthWrite:false}))
  marker.renderOrder=14
  scene.add(marker)
  let frame=0,last=0,dirty=true,lost=false,fly=1,fromFov=44,fov=44
  let previous:Pin[]=[]
  function pins(){
    camera.updateMatrixWorld()
    const {width:w,height:h}=state
    const list:Pin[]=[]
    function add(text:string,x:number,y:number,z:number,kind='plain',site?:number){
      projected.set(x,y,z).project(camera)
      const px=Math.round((1+projected.x)*w/2),py=Math.round((1-projected.y)*h/2)
      const pad=previous.some(item=>item.text===text)?0:6
      const margin=14+text.length*6+pad
      if(Math.abs(projected.z)>1||px<margin||px>w-margin||py<66||py>h-83)return
      if(list.some(o=>Math.abs(o.x-px)<(text.length+o.text.length)*6+24+pad&&Math.abs(o.y-py)<42+pad))return
      list.push({text,x:px,y:py,kind,site})
    }
    if(s.labels){
      const f=frontX(s),warm=warmX(s),c=center(s)
      const top=s.view==='top'
      for(const i of [s.station,...stations.keys()]){
        if(i===s.station&&list.length)continue
        const x=stations[i]!
        add(stationNames[i]!,x,land.ground(x,0)+3.7,0,'station',i)
      }
      if(s.view!=='station'&&vortex(s.mode)){
        const out=s.mode==='high'
        add(out?'高压中心':'低压中心',c.x,top?2:9,c.z,out?'cold':'warm')
        if(s.flow){
          add(out?'近地面辐散':'近地面辐合',c.x+29,6,13)
          if(!top)add(out?'中心下沉':'风眼下沉',c.x,26,c.z,'cold')
          if(!out&&s.clouds)add('眼墙',c.x-16,31,0)
        }
      }else if(s.air&&s.view!=='station'){
        const pair=s.mode==='frontal',cold=s.mode!=='warm'
        const height=top?2:13
        if(pair){
          add('冷锋',f,3,0,'cold');add('暖锋',warm,3,0,'warm')
          add('低压中心',c.x,Math.max(0,land.ground(c.x,c.z))+.65,c.z)
          add('暖区',(f+warm)*.5,height,2,'warm')
        }else{
          add('锋线',f,land.ground(f,0)+2.7,0)
          if(!top)add('冷气团',f+(cold?-26:36),height,0,'cold')
          if(!top)add('暖气团',f+(cold?27:-25),height,0,'warm')
          if(s.flow&&!top)add(s.mode==='warm'?'沿坡爬升':'暖空气抬升',f+(cold?-12:28),26,0,'warm')
        }
      }
    }
    if(previous.length===list.length&&list.every((p,i)=>p.x===previous[i]!.x&&p.y===previous[i]!.y&&p.text===previous[i]!.text&&p.kind===previous[i]!.kind))return
    previous=list;publish(list)
  }
  function pose(instant=false){
    const {width:w,height:h}=state
    from.copy(camera.position);oldTarget.copy(controls.target);fromFov=camera.fov
    const narrow=w<855&&h>540
    const aspect=w/h
    const pair=s.mode==='frontal'
    const top=s.view==='top',section=s.view==='section'
    const near=s.view==='station'
    const outlook=!near&&!top&&!section&&!s.air&&!s.flow&&!s.labels
    const single=!pair&&!vortex(s.mode)
    const angled=single&&!section&&!top
    const landscape=w<=940&&h<=540
    const cramped=!narrow&&w<1230
    const preset=narrow?1.04:cramped?1.89:aspect<1.48?1.68:1.53
    let fit=Math.max(1,(vortex(s.mode)&&!narrow?Math.max(preset,w<975?2.13:1.87):preset)/aspect)
    target.set(pair&&section?8:0,top?3:section?17:16,0)
    eye.set(section?0:top?0:8,top?139:section?2:21,top?3:section?(pair?119:105):118)
    const zoom=pair&&!outlook?1.14:1
    if(narrow&&top&&pair){
      // 竖屏上下都有面板。只在取景时读取空隙，让锋线交点和三站同时入画。
      const root=canvas.parentElement,origin=canvas.getBoundingClientRect().top
      const upper=root?.querySelector('.fr-story')?.getBoundingClientRect()
      const lower=root?.querySelector('.fr-guide')?.getBoundingClientRect()
      const start=upper?.height?upper.bottom-origin:65
      const end=lower?.height?lower.top-origin:h-150
      const gap=end-start
      if(gap>80){
        const z=center(s).z
        const span=2*eye.length()*zoom*Math.tan(T.MathUtils.degToRad(22))
        // 留出标注和引线的高度。面板被拉得很大时限制拉远幅度。
        fit=Math.max(fit,Math.min(h/1.65,Math.abs(z)*h/(gap-55))/span)
        const mid=(start+end)/2+20
        target.z=z/2+(h/2-(camera.view?.offsetY??0)-mid)*span*fit/h
      }
    }
    // 剖面向两侧扩展视野，避免相机后退进入近处山坡。
    if(pair&&section&&cramped)fit*=1.15
    const dolly=angled||section?1:Math.min(1.28,fit)
    if(angled){
      target.set(cramped?10:7,17,0)
      if(landscape)eye.set(25,-.5,108)
      else eye.set(72,-.5,85)
    }
    if(!angled&&!near&&!narrow&&!(pair&&section))target.x+=cramped?4:vortex(s.mode)?3:0
    if(landscape&&!near&&!outlook){
      // 两侧面板之间为三站各留出完整的可点区域。
      const left=.26*w+10,right=w-Math.min(.35*w,243)-10
      const scale=Math.max(1.8,(right-left-74)/76)
      fit=Math.max(fit,h/(scale*2*eye.length()*zoom*Math.tan(T.MathUtils.degToRad(22))))
      target.x=(w-right-left)/(2*scale)+(angled?3:0)
    }
    if(outlook){
      // 从河谷东南侧望向上游，锋区由远及近经过观测线。
      target.set(0,18,0)
      eye.set(single?54:0,-9,single?43:85)
    }
    eye.multiplyScalar(dolly*zoom).add(target)
    fov=2*T.MathUtils.radToDeg(Math.atan(Math.tan(T.MathUtils.degToRad(outlook?26:22))*fit/dolly))
    if(near){
      const x=stationX(s),y=land.ground(x,0)
      target.set(x,y+(narrow?(h<665?2.65:2.36):4.1),0)
      eye.set(x+(narrow?10:8.4),y+3.1,narrow?10:8.45)
      fov=narrow?72:58
    }
    const distance=target.distanceTo(eye)
    controls.minDistance=distance*.48;controls.maxDistance=near?87:distance*1.43
    controls.maxPolarAngle=near?1.99:outlook?1.8:section?1.558:1.56;controls.minPolarAngle=.012
    controls.minAzimuthAngle=near?-Math.PI:section?-.64:-1.32;controls.maxAzimuthAngle=-controls.minAzimuthAngle
    fly=instant?1:0
    auto=true;refresh()
  }
  function reframeHalf(){
    if(auto&&s.mode==='frontal'&&s.view==='top'&&state.width<855&&state.height>540)pose()
  }
  let auto=true
  function draw(dt:number){
    // 一帧一份参数快照，网格采样不反复读取 Vue 响应式代理。
    const weather={...s}
    const local=weatherAt(weather,0,0)
    const shade=local.cloud
    light.intensity=2.56-1.87*shade
    hemi.intensity=1.87-.75*shade
    horizon.copy(clear).lerp(overcast,shade*.92)
    const elapsed=s.t*duration
    sky.update(weather,elapsed)
    fog.color.copy(horizon)
    land.update(elapsed,local.rain,weather)
    air.update(weather,elapsed);atmos.update(weather,elapsed)
    marker.visible=s.labels&&s.view!=='station'
    marker.position.set(stationX(s),land.ground(stationX(s),0)+.18,0)
    if(auto){
      fly=Math.min(1,fly+dt*(s.view==='station'?.84:1.2))
      const easing=fly*fly*(3-2*fly)
      camera.position.lerpVectors(from,eye,easing);controls.target.lerpVectors(oldTarget,target,easing)
      const arc=Math.min(10,from.distanceTo(eye)*.19)*Math.sin(Math.PI*easing)
      camera.position.y+=arc;controls.target.y+=arc*.45
      camera.fov=T.MathUtils.lerp(fromFov,fov,easing)
    }
    const p=camera.position
    p.y=Math.max(p.y,land.ground(p.x,p.z)+2.1+6*T.MathUtils.smoothstep(p.distanceTo(controls.target),32,93))
    const nearby=weatherAt(s,p.x,p.z)
    const veil=nearby.rain*(1-T.MathUtils.smoothstep(p.y,10,44))
    fog.near=155-135*veil;fog.far=520-340*veil
    camera.lookAt(controls.target)
    camera.near=T.MathUtils.clamp(p.distanceTo(controls.target)*.01,.35,3)
    camera.updateProjectionMatrix()
    renderer.render(scene,camera)
    pins()
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(w===state.width&&h===state.height||!w||!h||lost)return
    state.width=w;state.height=h
    renderer.setDrawingBufferSize(w,h,Math.min(window.devicePixelRatio||1,1.6,Math.sqrt(1950000/(w*h))))
    camera.aspect=w/h
    camera.setViewOffset(w,h,0,h>540&&w<855?Math.round(h*(h<665?.117:.073)):Math.round(h*.018),w,h)
    pose(true);draw(0);dirty=false
  }
  // 只有播放、飞行或输入事件才需要下一帧。高刷屏不重复提交静态场景。
  function requestFrame(){
    if(!frame&&!lost&&!document.hidden)frame=requestAnimationFrame(loop)
  }
  function refresh(){dirty=true;requestFrame()}
  function rest(){
    cancelAnimationFrame(frame)
    frame=0;last=0
  }
  function visibility(){if(document.hidden)rest();else refresh()}
  function loop(ms:number){
    frame=0
    if(lost||document.hidden){last=0;return}
    if(last&&ms-last<(dirty||fly<1?15:32)){requestFrame();return}
    const dt=last?Math.min(.12,(ms-last)/1000):0
    last=ms
    const running=advance(dt)
    if(dirty||running||fly<1){dirty=false;draw(dt)}
    if(running||fly<1)requestFrame()
    else last=0
  }
  const orbit=new T.Spherical()
  controls.addEventListener('start',()=>{
    orbit.setFromVector3(projected.copy(camera.position).sub(controls.target))
    if(fly<1){controls.minDistance=orbit.radius*.48;controls.maxDistance=orbit.radius*1.43}
    controls.maxPolarAngle=Math.max(controls.maxPolarAngle,orbit.phi)
    controls.minPolarAngle=Math.min(controls.minPolarAngle,orbit.phi)
    controls.minAzimuthAngle=Math.min(controls.minAzimuthAngle,orbit.theta)
    controls.maxAzimuthAngle=Math.max(controls.maxAzimuthAngle,orbit.theta)
    auto=false;fly=1;refresh()
  })
  controls.addEventListener('change',refresh)
  // 点中百叶箱或风向杆同样可以进站。双指或拖动只交给轨道控制器。
  const down=new T.Vector2(),point=new T.Vector2()
  let pointer=-1
  function press(e:PointerEvent){
    pointer=e.isPrimary&&e.button===0?e.pointerId:-1
    down.set(e.clientX,e.clientY)
  }
  function moved(e:PointerEvent){
    if(pointer===e.pointerId&&down.distanceTo(point.set(e.clientX,e.clientY))>6)pointer=-1
  }
  function pick(e:PointerEvent){
    if(pointer!==e.pointerId)return
    pointer=-1
    const box=canvas.getBoundingClientRect()
    point.set(e.clientX-box.left,e.clientY-box.top)
    let best=e.pointerType==='touch'?24:16,choice=-1
    for(const [i,x] of stations.entries())for(const h of [0,1.4,2.5,3.5]){
      projected.set(x,land.ground(x,0)+h,0).project(camera)
      if(Math.abs(projected.z)>1)continue
      const d=Math.hypot((projected.x+1)*box.width/2-point.x,(1-projected.y)*box.height/2-point.y)
      if(d<best){best=d;choice=i}
    }
    if(choice>=0)visit(choice)
  }
  canvas.addEventListener('pointerdown',press)
  canvas.addEventListener('pointermove',moved)
  canvas.addEventListener('pointerup',pick)
  const observer=new ResizeObserver(resize)
  function onLoss(e:Event){e.preventDefault();lost=true;rest()}
  function onRestore(){lost=false;resize();refresh()}
  canvas.addEventListener('webglcontextlost',onLoss);canvas.addEventListener('webglcontextrestored',onRestore)
  document.addEventListener('visibilitychange',visibility)
  resize();observer.observe(canvas)
  return {pose,reframeHalf,refresh,dispose(){
    document.removeEventListener('visibilitychange',visibility)
    rest();observer.disconnect();controls.dispose()
    canvas.removeEventListener('webglcontextlost',onLoss);canvas.removeEventListener('webglcontextrestored',onRestore)
    canvas.removeEventListener('pointerdown',press)
    canvas.removeEventListener('pointermove',moved)
    canvas.removeEventListener('pointerup',pick)
    scene.remove(sky.object);sky.dispose();release(scene);renderer.dispose()
  }}
}
