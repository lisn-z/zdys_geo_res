import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {createMountainSky} from '@/components/common/landform-lab/sky-dome'
import {climate} from './climate'
import {voyage} from './voyage'
import {fish} from './fish'
import {spill} from './spill'
import type {Mode,State,World} from './types'

export type Label={name:string;x:number;y:number;color:string}
const build={climate,voyage,fish,spill}
const vec=()=>new T.Vector3()
function water(){
  const material=new T.ShaderMaterial({
    uniforms:{clock:{value:0}},
    vertexShader:`varying vec3 point;
      void main(){point=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    varying vec3 point;uniform float clock;
    float hash(vec2 p){
      vec3 p3=fract(p.xyx*.1031);
      p3+=dot(p3,p3.yzx+33.33);
      return fract((p3.x+p3.y)*p3.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
      return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
    }
    void main(){
      vec2 uv=point.xz;
      float dist=distance(cameraPosition,point);
      float t=clock*.29;
      float broad=noise(uv*.036);
      float shade=.7*broad+.3*noise(uv*.109+1.5*broad);
      float shallows=1.-smoothstep(-21.,58.,uv.y+shade*20.);
      vec2 v=uv*vec2(.38,1.65);
      v.y+=.18*v.x+1.5*noise(v*.13+vec2(t*.16,0.));
      // 当一像素覆盖多道细浪时逐级衰减高频反光，避免转动视角时闪点。
      float footprint=length(fwidth(v));
      float wave=mix(noise(v+vec2(.06*t,.79*t)),.5,smoothstep(.55,1.45,footprint))
        +.47*mix(noise(v*2.13-vec2(.12*t,t)),.5,smoothstep(.25,.69,footprint));
      float ripple=wave+.27*mix(noise(v*vec2(4.15,3.35)+t*.7),.5,smoothstep(.12,.4,footprint));
      float edge=smoothstep(1.15,1.45,ripple)*(1.-smoothstep(134.,310.,dist));
      vec3 col=mix(vec3(.005,.105,.28),vec3(.008,.54,.57),.42*shade+.56*shallows);
      col=mix(col,vec3(.047,.63,.55),smoothstep(.45,.84,shade)*shallows*.59);
      col*=.8+.24*wave;
      float sun=exp(-pow(abs((uv.x+19.-uv.y*.27)*.046),2.));
      col=mix(col,vec3(.87,1.,1.),edge*(.16+.35*sun+.43*smoothstep(1.36,1.54,ripple)));
      col=mix(col,vec3(.49,.81,.92),smoothstep(240.,710.,dist));
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`
  })
  return new T.Mesh(new T.PlaneGeometry(2600,2600).rotateX(-Math.PI/2),material)
}
function release(root:T.Object3D){
  const textures=new Set<T.Texture>(),materials=new Set<T.Material>(),geometries=new Set<T.BufferGeometry>()
  root.traverse(obj=>{
    const mesh=obj as T.Mesh
    if(mesh.geometry)geometries.add(mesh.geometry)
    if(mesh.material)for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(m)
    if(obj instanceof T.InstancedMesh)obj.dispose()
  })
  for(const m of materials){
    for(const prop of Object.values(m))if(prop instanceof T.Texture)textures.add(prop)
    if(m instanceof T.ShaderMaterial)for(const u of Object.values(m.uniforms))if(u.value instanceof T.Texture)textures.add(u.value)
    m.dispose()
  }
  geometries.forEach(g=>g.dispose())
  textures.forEach(t=>t.dispose())
}
export function mount(canvas:HTMLCanvasElement,read:()=>State,advance:(dt:number)=>void,
    publish:(pins:Label[])=>void,manual:()=>void,animate:()=>boolean){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.25,1700)
  const light=new T.DirectionalLight(0xffefd3,2.27)
  light.position.set(-75,95,55)
  const horizon=new T.Color(0xbbe5f6)
  const sky=createMountainSky(light.position,horizon)
  const ocean=water()
  scene.background=horizon
  const fog=new T.Fog(horizon,215,562)
  scene.fog=fog
  scene.add(light,new T.HemisphereLight(0xd8f3ff,0x9ab1b3,1.86),sky.object,ocean)
  const controls=new OrbitControls(camera,canvas)
  controls.enablePan=false;controls.enableDamping=false;controls.rotateSpeed=.56
  const worlds=new Map<Mode,World>()
  const orbit=new T.Spherical()
  let world:World,mode:Mode,view=0,custom=false,dirty=true,width=0,height=0,frame=0,last=0
  const destination=vec(),look=vec(),from=vec(),pivot=vec(),probe=vec()
  let tween=1,fromField=camera.fov,field=camera.fov
  let previousPins:Label[]=[]
  function allowZoom(distance:number){
    controls.minDistance=distance*.48
    controls.maxDistance=distance*1.75
  }
  function framePose(s:State){
    const p=world.pose(view,s)
    look.fromArray(p.target)
    const compact=width<=850&&height>540
    const wide=view!==2
    const ports=mode==='voyage'&&wide
    const ratio=ports?(width<=1100?2.46:2.08):mode==='spill'&&wide?1.87:1.58
    let fit=Math.max(1,ratio*height/width)
    if(width>=510&&width<=940&&height<=540&&wide){
      const span=ports?(height<380?3.14:2.62):2.12
      fit=Math.max(1.14,span*height/width)
    }else if(compact)fit=Math.min(3.6,(ports?1.3:1.12)*height/width)
    // 狭长屏用更大的垂直视野容纳全景，避免相机后退到远雾和地形之外。
    const dolly=Math.min(1.38,fit)
    field=2*T.MathUtils.radToDeg(Math.atan(Math.tan(T.MathUtils.degToRad(21))*fit/dolly))
    destination.fromArray(p.eye).sub(look).multiplyScalar(dolly).add(look)
    allowZoom(destination.distanceTo(look))
    controls.maxPolarAngle=world.polar??1.35
    controls.minPolarAngle=.008
    controls.minAzimuthAngle=world.azimuth?-world.azimuth:-Infinity
    controls.maxAzimuthAngle=world.azimuth??Infinity
  }
  function select(n:number,instant=false){
    custom=false;view=n
    const s=read()
    if(mode!==s.mode){
      mode=s.mode
      if(world)scene.remove(world.root)
      const previous=worlds.get(mode)
      world=previous??build[mode]()
      worlds.set(mode,world);scene.add(world.root)
      ocean.visible=mode!=='fish'
      // 港区相距最远，随镜头距离调整雾起点，避免全景被冲成灰白。
      fog.near=mode==='voyage'?369:215
      fog.far=mode==='voyage'?592:562
      instant=true
    }
    from.copy(camera.position);pivot.copy(controls.target);fromField=camera.fov
    tween=instant?1:0
    framePose(s);dirty=true
  }
  function size(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h||w===width&&h===height)return
    width=w;height=h
    renderer.setDrawingBufferSize(w,h,Math.min(window.devicePixelRatio||1,1.65,Math.sqrt(2350000/(width*height))))
    camera.aspect=w/h
    if(w<=850&&h>540)camera.setViewOffset(w,h,0,Math.round(h*(h<760?.053:.07)),w,h)
    else if(w>=510&&w<=940&&h<=540)camera.setViewOffset(w,h,Math.round(w*.024),Math.round(h*(h<380?-.008:.023)),w,h)
    else if(w>=851&&w<=1100)camera.setViewOffset(w,h,Math.round(w*.018),0,w,h)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
    if(world&&!custom)framePose(read())
    // 调整画布尺寸会清空颜色缓冲，在本次布局绘制前补齐同一时刻的画面。
    if(world)draw(0)
    dirty=true
  }
  function pins(s:State){
    camera.updateMatrixWorld()
    const out:Label[]=[]
    for(const p of world.pins(s)){
      const retained=previousPins.some(o=>o.name===p.name)
      if(mode==='fish'){
        // 玻璃剖面的前缘在 z=26.5，视线穿过不透明海面时不在水面上显示水下标注。
        const eye=camera.position
        if(!custom&&view===2&&tween===1&&p.at[1]>0)continue
        if(p.at[1]*eye.y<0){
          const z=eye.z+(p.at[2]-eye.z)*eye.y/(eye.y-p.at[1])
          if(z<(retained?26.4:26.6))continue
        }
      }
      probe.fromArray(p.at).project(camera)
      const x=(1+probe.x)*width/2,y=(1-probe.y)*height/2
      const pad=retained?0:6,edge=12+6*p.name.length+pad
      if(Math.abs(probe.z)>1||x<edge||x>width-edge||y<64+pad||y>height-80-pad)continue
      if(out.some(o=>Math.abs(o.x-x)<24+6*(o.name.length+p.name.length)+pad&&Math.abs(o.y-y)<42+pad))continue
      out.push({name:p.name,x:Math.round(x),y:Math.round(y),color:p.color??'#ffdb8c'})
    }
    if(out.length===previousPins.length&&out.every((p,i)=>{
      const q=previousPins[i]!
      return p.name===q.name&&p.x===q.x&&p.y===q.y&&p.color===q.color
    }))return
    previousPins=out
    publish(out)
  }
  function tick(ms:number){
    frame=requestAnimationFrame(tick)
    if(document.hidden){last=0;return}
    if(!dirty&&tween===1&&(!animate()||ms-last<32))return
    const dt=last?Math.min(.12,(ms-last)*.001):0
    last=ms;dirty=false
    advance(dt)
    draw(dt)
  }
  function draw(dt:number){
    const s=read()
    if(mode!==s.mode)select(0,true)
    world.update(s)
    ocean.material.uniforms.clock!.value=s.time
    if(!custom){
      if(view===2&&(mode==='voyage'||mode==='spill'))framePose(s)
      tween=Math.min(1,tween+dt*1.18)
      const u=tween*tween*(3-2*tween)
      camera.fov=T.MathUtils.lerp(fromField,field,u)
      camera.position.lerpVectors(from,destination,u)
      controls.target.lerpVectors(pivot,look,u)
      camera.lookAt(controls.target)
    }
    if(mode==='fish'&&camera.position.z<29){
      camera.position.z=29;camera.lookAt(controls.target)
    }
    // 全景与近景距离相差很大，保持浪花、尾迹和水面之间的深度精度。
    camera.near=T.MathUtils.clamp(camera.position.distanceTo(controls.target)*.015,.25,12)
    camera.updateProjectionMatrix()
    renderer.render(scene,camera)
    pins(s)
  }
  controls.addEventListener('start',()=>{
    // 低角度特写和过渡中的镜头也应处于手势允许的范围内，否则首个移动事件会强制跳位。
    if(!custom){
      orbit.setFromVector3(probe.copy(camera.position).sub(controls.target))
      if(tween<1)allowZoom(orbit.radius)
      controls.maxPolarAngle=Math.max(controls.maxPolarAngle,orbit.phi)
      controls.minPolarAngle=Math.min(controls.minPolarAngle,orbit.phi)
    }
    custom=true;tween=1;manual();dirty=true
  })
  controls.addEventListener('change',()=>{dirty=true})
  const observer=new ResizeObserver(size)
  observer.observe(canvas)
  size();select(0,true)
  frame=requestAnimationFrame(tick)
  return {select,refresh(){dirty=true},dispose(){
    cancelAnimationFrame(frame);observer.disconnect();controls.dispose()
    sky.dispose()
    for(const w of worlds.values()){w.dispose?.();release(w.root)}
    release(ocean);renderer.dispose()
  }}
}
