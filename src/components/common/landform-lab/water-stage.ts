import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {clamp} from './math'
import {waterCamera} from './water-camera'
import {createMountainSky} from './sky-dome'
import type {WaterScene,WaterState} from './water-types'

export const stackedWaterLayout='(max-width:640px) and (min-height:480px), (max-width:480px)'
export type Label={tracing:boolean;name:string;stage:number;x:number;y:number;dx:number;dy:number}
export function mountWater(host:HTMLElement,model:WaterScene,read:()=>WaterState,
  playing:()=>boolean,step:(dt:number)=>void,publish:(pins:Label[])=>void){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.09,1600)
  const canvas=new T.WebGLRenderer({antialias:true,alpha:false})
  if(model.clippingPlanes)canvas.clippingPlanes=model.clippingPlanes
  host.appendChild(canvas.domElement)
  const winter=model.daylight==='snow'
  const light=new T.DirectionalLight(model.daylight?'#ffedc5':'#fff0cd',model.daylight?2.38:2.1)
  if(model.daylight)light.position.set(-74,winter?56:84,47)
  else light.position.set(-50,90,60)
  const shadows=model.staticShadows
  let shadowKey:string|undefined
  if(shadows){
    const r=shadows.radius
    canvas.shadowMap.enabled=true
    canvas.shadowMap.type=T.PCFShadowMap
    canvas.shadowMap.autoUpdate=false
    light.target.position.fromArray(shadows.target)
    light.position.setLength(2*r).add(light.target.position)
    scene.add(light.target)
    light.castShadow=true
    light.shadow.mapSize.set(2048,2048)
    Object.assign(light.shadow.camera,{left:-r,right:r,bottom:-r,top:r,near:1,far:r*4})
    light.shadow.camera.updateProjectionMatrix()
    light.shadow.bias=-.00013
    light.shadow.normalBias=.067
  }
  const sky=new T.Color(model.sky??'#b4deeb')
  scene.background=sky
  scene.fog=new T.Fog(sky,...(model.fog??[134,300]))
  const dome=model.daylight?createMountainSky(light.position.clone().sub(light.target.position),sky,winter):undefined
  if(dome)scene.add(dome.object)
  const ambient=model.daylight?new T.HemisphereLight('#c7ebff',winter?'#9eadd2':'#a4b8b0',1.94):
    new T.HemisphereLight('#ecf8ff','#b0b7be',1.8)
  scene.add(light,ambient,model.root)
  const orbit=new OrbitControls(camera,canvas.domElement)
  const visibleCamera=waterCamera(camera)
  let lens=camera
  orbit.enablePan=false;orbit.minDistance=2;orbit.maxDistance=340
  orbit.minPolarAngle=.018;orbit.maxPolarAngle=model.polar??1.51;orbit.rotateSpeed=.55
  const eye=new T.Vector3(),aim=new T.Vector3(),tmp=new T.Vector3()
  const arc=new T.Spherical(),destination=new T.Spherical()
  let w=0,h=0,disposed=false,raf=0,clock=0,last=0,moving=false,dirty=true,poseKey='',revision=0
  let followingWater=false,building=false,manualView=false,poseStage=-1
  const lastTarget=new T.Vector3(),shiftBy=new T.Vector3()
  let centerShift=0,trackLimit=Infinity,baseX=0,lastFocusX=0
  const portrait=window.matchMedia(stackedWaterLayout)
  const overlays=host.parentElement!.querySelectorAll<HTMLElement>('.ws-story,.ws-guide,.ws-tools,.ws-brand,.ws-views,.ws-deck')
  let lastLabels='',lastLayout='',bounds:DOMRect[]=[],layoutDirty=true
  function invalidateLayout(){layoutDirty=true;refresh()}
  function frameLabels(s:WaterState){
    // 标注只随视角、地形或控件位置更新，流动的水面不触发 DOM 布局。
    const layout=[s.built,s.view,s.stage,s.source,s.condition,s.labels,s.detail,s.journey,s.excavation].join('/')
    if(!layoutDirty&&!dirty&&!moving&&lastLayout===layout)return
    lastLayout=layout
    if(layoutDirty){
      bounds=Array.from(overlays,e=>e.getBoundingClientRect()).filter(b=>b.width&&b.height)
      layoutDirty=false
    }
    const blocked=(x:number,y:number,hw:number,hh:number)=>bounds.some(r=>
      x+hw>r.left&&x-hw<r.right&&y+hh>r.top&&y-hh<r.bottom)
    const placed:Label[]=[]
    if(s.labels){
      const narrow=portrait.matches
      const path=s.journey===undefined?[]:model.tracePath?.(s).map(point=>{
        tmp.fromArray(point).project(lens)
        return {x:(1+tmp.x)*w/2,y:(1-tmp.y)*h/2}
      })??[]
      const radius=narrow?12:20
      const items=model.pins(s).sort((a,b)=>Number(b.stage===s.stage)-Number(a.stage===s.stage))
      for(const p of items){
        tmp.fromArray(p.at).project(lens)
        const x=Math.round((1+tmp.x)*w/2),y=Math.round((1-tmp.y)*h/2)
        if(Math.abs(tmp.z)>1||x<5||x>w-5||y<45||y>h-88)continue
        if(blocked(x,y,3,3)||model.pinVisible?.(p.at,lens.position)===false)continue
        const pad=12+p.name.length*6.7
        const preferred=p.dx??0
        let placedPin=false
        for(const off of [preferred,-preferred,pad+22,-pad-22]){
          const a=clamp(x+off,pad+6,w-pad-6)
          const b=[p.dy??-34,-34,34,-67,67,0].map(offset=>y+offset).find(v=>
            v>=25&&v<=h-24&&Math.hypot(a-x,v-y)>24&&!blocked(a,v,pad+3,19)&&
            !path.some(q=>Math.abs(a-q.x)<pad+radius&&Math.abs(v-q.y)<14+radius)&&
            !placed.some(q=>Math.abs(a-q.x-q.dx)<pad+14+q.name.length*6.7&&Math.abs(v-q.y-q.dy)<34))
          if(b===undefined)continue
          placed.push({tracing:s.journey!==undefined||s.excavation!==undefined,name:p.name,stage:p.stage,x,y,dx:a-x,dy:b-y})
          placedPin=true
          break
        }
        if(!placedPin)continue
        if(narrow&&placed.length===3)break
      }
    }
    const key=JSON.stringify(placed)
    if(lastLabels!==key){publish(placed);lastLabels=key}
  }
  function schedule(){if(!disposed&&!raf&&!document.hidden)raf=requestAnimationFrame(render)}
  function refresh(){dirty=true;schedule()}
  function refocus(){revision++;refresh()}
  function render(now:number){
    raf=0
    if(disposed||document.hidden)return
    const width=host.clientWidth,height=host.clientHeight
    if(!width||!height){last=0;return}
    const resized=w!==width||h!==height
    if(!dirty&&!resized&&last&&now-last<32){schedule();return}
    const dt=last?Math.min((now-last)/1000,.085):1/60
    last=now
    if(playing())step(dt)
    const s=read()
    if(resized){
      w=width;h=height
      // 在同一帧更新缓冲区与投影并绘制，面板操作不改画布尺寸。
      canvas.setDrawingBufferSize(w,h,Math.min(devicePixelRatio,1.65,Math.sqrt(2400000/(w*h))))
    }
    const tracing=s.journey!==undefined||s.excavation!==undefined
    const excavating=s.excavation!==undefined
    // 窄屏中间留出固定观察区。手动收起面板不触发相机重新构图。
    const cardHeight=Math.min(219,h*.26,Math.max(92,(h-337)/2))
    const clearHeight=portrait.matches?h-211-2*cardHeight:h-212
    if(resized||tracing!==followingWater||excavating!==building){
      building=excavating
      followingWater=tracing
      const phone=portrait.matches
      camera.aspect=w/h
      // 矮屏剖面给说明卡和底部时间轴留出空间，保证水滴起点可见。
      const halfWidth=tracing ? .47*Math.max(1,camera.aspect/.8,.32*w/Math.max(88,clearHeight)):.47
      camera.fov=phone?Math.min(110,2*Math.atan(halfWidth/camera.aspect)*180/Math.PI):
        Math.min(77,2*Math.atan(.384*Math.max(1,1.54/camera.aspect))*180/Math.PI)
      if(phone){
        const offset=tracing||h<700?44.5:h*.051
        camera.setViewOffset(w,h,0,offset,w,h)
      }else if(tracing&&h<460)camera.setViewOffset(w,h,0,33,w,h)
      else camera.clearViewOffset()
      camera.updateProjectionMatrix()
    }
    // 近看提土时仍须看清上下两端，保留转动和缩放能力。
    const lift=excavating&&s.stage===2
    const compact=portrait.matches&&h<700
    // 连续跟随同一个移动目标时，章节切换不应重设镜头或打断拖动。
    const target=model.follow?.(s)
    const stagePose=excavating||(s.view===2&&!target)
    // 播放越过章节不应抢回手动镜头。切换模式、点选站点或视角时由 refocus 恢复导览。
    const key=[compact,s.view,s.journey!==undefined,excavating,tracing?w:0,tracing?h:0,revision].join('/')
    if(key!==poseKey||(stagePose&&!manualView&&s.stage!==poseStage)){
      manualView=false
      poseStage=s.stage
      const pose=model.pose(s,compact,poseKey?{eye:lens.position.toArray(),target:orbit.target.toArray()}:undefined)
      aim.fromArray(pose.target);eye.fromArray(pose.eye)
      lastTarget.fromArray(target??pose.target)
      if(lift){
        const minDistance=19*h/(2*Math.tan(camera.fov*Math.PI/360)*Math.max(85,clearHeight))
        if(eye.distanceTo(aim)<minDistance)eye.sub(aim).setLength(minDistance).add(aim)
      }
      trackLimit=Infinity
      if(tracing&&!portrait.matches){
        // 只在进入演示、切换施工步骤或窗口尺寸改变时测量。小屏保持水滴和掘进面可见。
        const left=host.parentElement!.querySelector('.ws-story')!.getBoundingClientRect().right
        const card=host.parentElement!.querySelector('.ws-guide')!.getBoundingClientRect()
        const right=card.width&&card.left>w/2?card.left:w
        const units=2*eye.distanceTo(aim)*Math.tan(camera.fov*Math.PI/360)/h
        centerShift=Math.max(-w*.2,Math.min(w*.2,(w-right-left)/2))*units
        if(excavating&&s.stage===3){
          // 取景包含相邻两口井。按中间可用宽度计算距离，工匠在两井之间横掘。
          const span=Math.max(118,right-left-16)
          const factor=Math.max(1,11/(span*units))
          eye.sub(aim).multiplyScalar(factor).add(aim)
          centerShift*=factor
        }
        trackLimit=Math.max(0,(right-left)/2-32)*units*.94
        baseX=aim.x
        aim.x+=centerShift
        eye.x+=centerShift
      }
      lastFocusX=0
      // 目标必须是轨道控制器能到达的位置，否则低角度剖面会在终点持续重绘。
      destination.setFromVector3(tmp.subVectors(eye,aim))
      destination.phi=clamp(destination.phi,orbit.minPolarAngle,orbit.maxPolarAngle)
      // 长距离调水线路的俯瞰位置需要更大的轨道上限。
      orbit.maxDistance=Math.max(orbit.maxDistance,model.cameraBounds?.(s)?.maxDistance??0)
      destination.radius=clamp(destination.radius,orbit.minDistance,orbit.maxDistance)
      eye.setFromSpherical(destination).add(aim)
      if(!poseKey||pose.cut){camera.position.copy(eye);orbit.target.copy(aim)}
      moving=true;poseKey=key
    }
    if(target){
      shiftBy.fromArray(target).sub(lastTarget)
      if(shiftBy.lengthSq()>0){
        camera.position.add(shiftBy);orbit.target.add(shiftBy)
        eye.add(shiftBy);aim.add(shiftBy)
        lastTarget.fromArray(target)
        orbit.update()
      }
    }
    if(Number.isFinite(trackLimit)){
      const x=model.trackX?.(s)
      if(x!==undefined){
        const dx=x-baseX
        const shift=dx-clamp(dx,-trackLimit,trackLimit)
        if(shift!==lastFocusX){
          const delta=shift-lastFocusX
          aim.x+=delta
          eye.x+=delta
          lastFocusX=shift
          if(manualView){
            // 跟随坎儿井水滴横移时保留用户的俯仰、方位和缩放。
            camera.position.x+=delta
            orbit.target.x+=delta
            orbit.update()
          }else moving=true
        }
      }
    }
    if(moving){
      const u=1-Math.exp(-dt*6)
      // 正反面切换时沿最短圆弧绕行，直线插值会在中途穿过观察目标。
      arc.setFromVector3(tmp.subVectors(camera.position,orbit.target))
      const turn=destination.theta-arc.theta
      arc.theta+=Math.atan2(Math.sin(turn),Math.cos(turn))*u
      arc.phi+=(destination.phi-arc.phi)*u
      arc.radius+=(destination.radius-arc.radius)*u
      orbit.target.lerp(aim,u)
      camera.position.setFromSpherical(arc).add(orbit.target)
      if(camera.position.distanceToSquared(eye)+orbit.target.distanceToSquared(aim)<.002){
        camera.position.copy(eye);orbit.target.copy(aim);moving=false
      }
      orbit.update()
    }
    if(s.motion)clock+=dt
    const transitioning=model.frame(s,clock,dt)
    if(shadows){
      const next=shadows.key()
      if(next!==shadowKey){shadowKey=next;canvas.shadowMap.needsUpdate=true}
    }
    lens=visibleCamera(orbit.target,eye,aim,model.cameraBounds?.(s),moving)
    canvas.render(scene,lens)
    frameLabels(s)
    dirty=false
    // 施工中的动态完全由进度驱动，暂停后不必持续刷新静止的剖面。
    const flowing=s.motion&&(s.excavation===undefined||s.excavation===1)
    if(moving||transitioning||flowing||playing())schedule()
    else last=0
  }
  // 接管相机只中断自动运镜，课程时间仍由播放键和进度条控制。
  function interrupt(){moving=false;manualView=true}
  function visible(){last=0;if(!document.hidden)refresh()}
  orbit.addEventListener('start',interrupt);orbit.addEventListener('change',refresh)
  const ro=new ResizeObserver(invalidateLayout)
  const changes=new MutationObserver(invalidateLayout)
  ro.observe(host)
  overlays.forEach(el=>{
    ro.observe(el)
    if(el.classList.contains('ws-guide'))changes.observe(el,{attributes:true,attributeFilter:['class','style']})
  })
  document.addEventListener('visibilitychange',visible)
  refresh()
  return {refresh,refocus,dispose(){
    disposed=true;cancelAnimationFrame(raf)
    ro.disconnect();changes.disconnect();document.removeEventListener('visibilitychange',visible)
    orbit.removeEventListener('change',refresh);orbit.removeEventListener('start',interrupt);orbit.dispose()
    model.dispose?.()
    dome?.dispose()
    const assets=new Set<T.BufferGeometry|T.Material|T.Texture>()
    model.root.traverse(o=>{
      if(o instanceof T.InstancedMesh)o.dispose()
      if(o instanceof T.Mesh||o instanceof T.Line||o instanceof T.Points||o instanceof T.Sprite){
        assets.add(o.geometry)
        for(const mat of [o.material].flat()){
          assets.add(mat)
          for(const value of Object.values(mat))if(value instanceof T.Texture)assets.add(value)
        }
      }
    })
    assets.forEach(r=>r.dispose())
    if(shadows)light.shadow.dispose()
    canvas.dispose();canvas.domElement.remove()
  }}
}
