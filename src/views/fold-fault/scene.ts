import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createDesertSky } from '@/components/common/landform-lab/sky'
import { clamp, smooth } from '@/components/common/landform-lab/math'
import { foldEvidence, layers, offsets, type State, type View } from './lesson'
import { createRelief, foldY, stretch, surfaceY } from './relief'

type Point = [number,number,number]
export type Marker={text:string;x:number;y:number;dx:number;dy:number;note:string}
export type Arrow={x:number;y:number;angle:number;length:number;motion:boolean}
export type Guide={pins:Marker[];arrows:Arrow[]}
const views:Record<View,[Point,Point]>={
  cut:[[9,21,86],[0,-4,-4]],
  straight:[[0,-5,78],[0,-5,0]],
  land:[[34,39,60],[0,7,0]],
  top:[[0,87,1],[0,5,0]],
}
export function createScene(host:HTMLDivElement, read:()=>State, step:(dt:number)=>void,
  show:(items:Guide)=>void, pick:(i:number)=>void, stopSpin:()=>void){
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'default'})
  host.appendChild(renderer.domElement)
  const scene=new THREE.Scene()
  scene.fog=new THREE.Fog(0xbee6ec,84,214)
  const camera=new THREE.PerspectiveCamera(42,1,.24,720)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.enableDamping=true
  controls.dampingFactor=.17
  controls.zoomSpeed=.8
  controls.autoRotateSpeed=1.03
  controls.enablePan=false
  const light=new THREE.DirectionalLight(0xffefd2,2.35)
  light.position.set(-.55,.76,.36)
  const sky=createDesertSky(light.position,true,true)
  const terrain=new THREE.Group()
  scene.add(terrain,sky.root,light,new THREE.HemisphereLight(0xfff8dd,0xccc9ff,1.78))
  const model=createRelief(terrain)
  let width=0,height=0,raf=0,previous=0,dirty=true,disposed=false,resizePending=true
  let view:View='cut',flight=1
  const start=new THREE.Vector3(),end=new THREE.Vector3(),focus=new THREE.Vector3(),target=new THREE.Vector3()
  const isCut=()=>view==='cut'||view==='straight'
  function invalidate(){
    dirty=true
    if(!raf&&!disposed&&!document.hidden)raf=requestAnimationFrame(draw)
  }
  function direct(){flight=1;stopSpin();invalidate()}
  controls.addEventListener('start',direct)
  controls.addEventListener('change',invalidate)
  function go(next:View,immediate=false){
    const before=isCut()
    view=next
    const [to,at]=views[view]
    start.copy(camera.position);focus.copy(controls.target)
    target.fromArray(at)
    end.fromArray(to).sub(target).multiplyScalar(clamp(.95/camera.aspect,1,1.72)).add(target)
    const cut=isCut()
    controls.minDistance=cut?26:46
    controls.maxDistance=cut?134:156
    controls.minPolarAngle=cut?1.15:.009
    controls.maxPolarAngle=cut?Math.PI/2:1.15
    const side=cut?Math.min(.62,Math.atan(.68/camera.aspect)):Infinity
    controls.minAzimuthAngle=-side
    controls.maxAzimuthAngle=side
    flight=immediate||before!==cut||start.z<0?1:0
    if(flight===1){camera.position.copy(end);controls.target.copy(target)}
    controls.update()
    invalidate()
  }
  // 设置缓冲区大小会清空上一帧。合并观察器通知，只在即将绘制时调整一次。
  function resize(){
    resizePending=false
    const w=host.clientWidth,h=host.clientHeight
    if(!w||!h)return
    const pixelRatio=Math.min(1.6,window.devicePixelRatio,Math.sqrt(2210000/(w*h)))
    if(w===width&&h===height&&pixelRatio===renderer.getPixelRatio())return
    const first=!width
    width=w;height=h
    camera.aspect=w/h
    // 竖屏时把剖面和标志层一起放进说明与操作卡之间，避免只移标签而挡住岩层。
    // 预留上方引线的高度。拖放和收起卡片均不改变已经选好的机位。
    if(w<=570&&h>=630){
      const top=68+clamp(.4*h-110,62,116)
      const bottom=h-144-clamp(.22*h,115,204)
      const center=(top+bottom)/2+21
      const half=Math.max(65,(bottom-top)/2-48)
      camera.fov=clamp(2*Math.atan(.065*h/half)*180/Math.PI,42,65)
      camera.setViewOffset(w,h,0,h/2-center,w,h)
    }else{
      camera.fov=42
      camera.clearViewOffset()
    }
    camera.updateProjectionMatrix()
    renderer.setDrawingBufferSize(w,h,pixelRatio)
    if(first)go(view,true)
  }

  function guides(s:State) {
    const pins:Marker[]=[],arrows:Arrow[]=[]
    const cut=isCut()
    function screen(p:Point){
      const v=new THREE.Vector3(...p).project(camera)
      return [Math.round((v.x+1)*width*.5),Math.round((1-v.y)*height*.5)] as const
    }
    function pin(text:string,pt:Point,dx:number,dy:number,note:string){
      if(!s.labels&&!s.quiz)return
      const [x,y]=screen(pt)
      dx=Math.round(dx*Math.min(1,width/900))
      if(x+dx<34||x+dx>width-34||y+dy<35||y+dy>height-102)return
      if(pins.some(item=>Math.abs(item.x+item.dx-x-dx)<74&&Math.abs(item.y+item.dy-y-dy)<31))return
      pins.push({text,x,y,dx,dy,note})
    }
    function arrow(a:Point,b:Point,motion=false){
      if(!s.force||s.quiz)return
      const [x,y]=screen(a),[u,v]=screen(b)
      const length=Math.hypot(u-x,v-y)
      if(length>13)arrows.push({x,y,length,motion,angle:Math.atan2(v-y,u-x)})
    }
    const fold=s.mode==='fold',strike=s.mode==='strike',pair=s.mode==='horst'||s.mode==='graben'
    const compress=fold||s.mode==='reverse'
    if(fold){
      const evidence=foldEvidence(s)
      for(const side of [-1,1]){
        const raw=side*12,x=stretch(s)*raw
        const y=surfaceY(raw,s)
        const anti=side<0
        if(s.c>.085||evidence.inverted){
          const name=anti?'背斜':'向斜'
          const explanation=anti?'在本例未倒转的岩层中，岩层向上拱起。背斜核部岩层较老，两翼较新。':'岩层向下弯曲，向斜核部岩层较新，两翼较老。山岭也可能是向斜。'
          const pt:Point=[x,cut?foldY(raw,s)-13:y,.08]
          pin(s.quiz?(anti?'A':'B'):name,pt,side*38,-35,explanation)
          if(!s.quiz&&cut&&(evidence.inverted||evidence.relief>2.5)){
            const land=(evidence.relief>0)===anti?'山岭':'谷地'
            // 倒置后谷底贴近背斜标志层，矮竖屏多留一点引线，保留两处名称。
            const lift=width<=570&&anti&&evidence.inverted?64:53
            pin(land,[x,y+.04,0],side*24,-lift,'山岭和谷地描述的是地表起伏。下方剖面记录了岩层弯曲方向，两种信息要分开判断。')
          }
        }else if(anti&&cut)pin('浅色标志层',[0,-13,0],42,-38,layers[4].text)
        if(evidence.trace&&cut){
          const old=surfaceY(raw,s,true)
          arrow([x,old,.1],[x,y+.18,.1],true)
        }
      }
    } else if(!s.quiz&&s.slip===0&&s.p>.12){
      for(const x of pair?[-12,12]:[0]){
        pin('破裂迹线',[x,8,0],x>0?34:-34,-43,'此处已经破裂，两侧还没有相对错动。继续演示，比较两侧标志层或道路的位置。')
      }
    } else if(!s.quiz&&s.slip>0&&strike&&!cut){
      pin('道路西段',[-3,8,-8],-51,-45,'在断层两侧寻找原本相连的道路，比较它们沿断层走向的位置。')
      pin('道路东段',[3,8,-4+12*s.slip],50,38,'东侧岩块相对向南平移，原本相连的道路发生水平错动。')
    }else if(!s.quiz&&s.slip>0&&!strike){
      const moves=offsets(s)
      const tilt=1/Math.tan(s.dip*Math.PI/180)
      const high=s.mode==='horst'
      // 从运动岩块的实际顶面向下留出空间，箭头始终在岩块内部并与断层面平行。
      function slipArrow(side:number,dy:number){
        const top=8+dy
        const along=(y:number):Point=>[side*((pair?12:0)+(s.mode==='graben'?-1:1)*(8-y)*tilt+3.6),y,.1]
        const upper=along(top-1.6),lower=along(top-6.1)
        if(dy<0)arrow(upper,lower,true)
        else arrow(lower,upper,true)
      }
      if(pair){
        pin(high?'地垒':'地堑',[0,8,0],0,-43,high?'两侧相对下落，中间岩块相对升高。三块岩石受到的是拉张作用。':'中间块体相对于两侧下落。与向斜相比，这里的岩层发生了明显错断。')
        for(const side of [-1,1]){
          const dy=moves[0]!.dy
          const y=Math.min(-2,8+dy-1)
          const x=side*(12+(high?1:-1)*(8-y)*tilt)
          if(cut){
            pin('正断层',[x,y,.1],(high?-1:1)*side*50,13,'两条断层均为正断层。判断地垒或地堑，需要比较中间岩块和两侧同一岩层的位置。')
            slipArrow(side,dy)
          }
        }
      }else{
        const move=moves[1]!
        pin('下盘',[-12,cut?6:8,0],-38,-46,'位于倾斜断层面下方的岩块称为下盘。上下盘的名称由位置决定。')
        pin('上盘',[10+move.dx,(cut?6:8)+move.dy,0],44,-42,'位于倾斜断层面上方的岩块称为上盘。即使相对下降，它仍然是上盘。')
        if(cut)pin('断层面',[16*tilt,-8,.1],-49,19,'岩块沿这里发生相对位移。倾角是断层面与水平面所成的锐角。')
        if(cut)slipArrow(1,move.dy)
      }
    }
    if(strike&&!cut){
      // 两侧相反的水平剪切力。尚未错动时也能观察受力方向。
      arrow([-5,9,5],[-5,9,-4])
      arrow([5,9,-5],[5,9,4])
    }else if(!strike&&(!fold||s.e===0)){
      for(const side of [-1,1]){
        const a=compress?22:15,b=compress?15:22
        const level=cut?(fold?-7:-12):13
        arrow([side*a,level,.1],[side*b,level,.1])
      }
    }
    show({pins,arrows})
  }
  function draw(now:number){
    raf=0
    if(disposed||document.hidden)return
    const dt=previous?Math.min(.1,(now-previous)/1000):0
    if(dt>0&&dt<.03&&!dirty&&!resizePending){raf=requestAnimationFrame(draw);return}
    if(resizePending)resize()
    if(!width)return
    previous=now
    if(read().playing)step(dt)
    const s=read()
    if(flight<1){
      flight=Math.min(1,flight+dt*1.52)
      const t=smooth(0,1,flight)
      controls.target.lerpVectors(focus,target,t)
      camera.position.lerpVectors(start,end,t)
    }
    dirty=false
    controls.autoRotate=s.spin&&!isCut()&&flight===1
    controls.update(dt)
    model.update(s,isCut())
    renderer.render(scene,camera)
    guides(s)
    if(!raf&&(dirty||flight<1||s.playing||controls.autoRotate))raf=requestAnimationFrame(draw)
    if(!raf)previous=0
  }
  const pointer=new THREE.Vector2(),ray=new THREE.Raycaster()
  function down(e:PointerEvent){pointer.set(e.clientX,e.clientY)}
  function up(e:PointerEvent){
    if(!isCut()||Math.hypot(pointer.x-e.clientX,pointer.y-e.clientY)>4)return
    const r=renderer.domElement.getBoundingClientRect()
    pointer.set((e.clientX-r.left)/width*2-1,1-(e.clientY-r.top)/height*2)
    ray.setFromCamera(pointer,camera)
    const bed=model.pick(ray)
    if(bed!==undefined)pick(layers.findIndex(layer=>bed>=layer.base))
  }
  const visibility=()=>{previous=0;invalidate()}
  renderer.domElement.addEventListener('pointerdown',down)
  renderer.domElement.addEventListener('pointerup',up)
  document.addEventListener('visibilitychange',visibility)
  const observer=new ResizeObserver(()=>{resizePending=true;invalidate()})
  observer.observe(host);invalidate()
  return {go,invalidate,dispose(){
    disposed=true
    cancelAnimationFrame(raf)
    observer.disconnect();controls.dispose();sky.dispose()
    renderer.domElement.removeEventListener('pointerdown',down)
    renderer.domElement.removeEventListener('pointerup',up)
    document.removeEventListener('visibilitychange',visibility)
    const resources=new Set<THREE.BufferGeometry|THREE.Material|THREE.Texture>()
    terrain.traverse(obj=>{
      if(obj instanceof THREE.InstancedMesh)obj.dispose()
      if(obj instanceof THREE.Mesh||obj instanceof THREE.Line){
        resources.add(obj.geometry)
        for(const material of Array.isArray(obj.material)?obj.material:[obj.material]){
          resources.add(material)
          if(material.map)resources.add(material.map)
        }
      }
    })
    resources.forEach(obj=>obj.dispose())
    renderer.dispose();renderer.domElement.remove()
  }}
}
