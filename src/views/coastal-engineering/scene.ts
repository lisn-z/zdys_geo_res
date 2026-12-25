import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createDesertSky } from '@/components/common/landform-lab/sky'
import { createHinterland } from './hinterland'
import { createSea } from './sea'
import { beach, structures, sandDrift, height } from './beach'
import { model, baseline, power, centreName, sideStations, groinTip, offshoreZ, type Options } from './model'

export type State={s:Options,p:number,play:boolean,grains:boolean,animate:boolean,original:boolean,saved?:Options}
export type Pin={label:string,x:number,y:number,dx:number,dy:number}
export type Overlay={pins:Pin[],original:string,other:string,waves:string[],drift:string}
export const views=['海岸全景','俯瞰岸线','近看沙滩'] as const
const poses=[[0,65,90,0,0,-6],[0,99,2,0,0,0],[18,25,43,0,1,3]] as const
export function createScene(host:HTMLElement,read:()=>State,advance:(dt:number)=>void,project:(o:Overlay)=>void,manual:()=>void){
  const renderer=new THREE.WebGLRenderer({antialias:true})
  host.append(renderer.domElement)
  const scene=new THREE.Scene()
  scene.fog=new THREE.Fog('#c5e7ed',140,360)
  const sun=new THREE.DirectionalLight('#fff0d7',2.1)
  sun.position.set(70,110,65)
  const sky=createDesertSky(sun.position,true,true)
  const root=new THREE.Group()
  scene.add(root,sky.root,sun,new THREE.HemisphereLight('#fffaff','#c7a788',1.6))
  const camera=new THREE.PerspectiveCamera(42,1,.28,950)
  const orbit=new OrbitControls(camera,renderer.domElement)
  orbit.minDistance=27;orbit.maxDistance=158;orbit.minPolarAngle=.02;orbit.maxPolarAngle=1.36
  orbit.maxAzimuthAngle=1.28;orbit.minAzimuthAngle=-1.28
  orbit.enablePan=false;orbit.rotateSpeed=.54
  createHinterland(root)
  const sand=beach(root),wall=structures(root),grains=sandDrift(root),sea=createSea(root)
  let last=0,raf=0,w=0,h=0,time=0,flight=1,dirty=true,resizePending=true,disposed=false
  let previous='',previousWall='',coast=model(read().s,read().p)
  const start=new THREE.Vector3(),end=start.clone(),look=start.clone(),at=start.clone()
  function go(i:number,instant=false){
    const [x,y,z,tx,ty,tz]=poses[i]!
    start.copy(camera.position);look.copy(orbit.target)
    end.set(x,y,z);at.set(tx,ty,tz)
    flight=instant?1:0
    if(instant){camera.position.copy(end);orbit.target.copy(at);orbit.update()}
    invalidate()
  }
  function mark(state:State){
    const {s,p}=state
    const pins:Pin[]=[]
    const pos=(x:number,y:number,z:number)=>{
      const pt=new THREE.Vector3(x,y,z).project(camera)
      // 不连接越过近裁面或落到相机背后的点，否则虚线会斜穿天空。
      if(!Number.isFinite(pt.x+pt.y+pt.z)||pt.z< -1||pt.z>1)return
      return {x:Math.round((pt.x+1)*w*5)/10,y:Math.round((1-pt.y)*h*5)/10}
    }
    function pin(label:string,x:number,y:number,z:number,dx:number,dy:number){
      const a=pos(x,y,z)
      if(!a)return
      if(w<740){dx*=.62;dy*=.72}
      if(a.x+dx<38||a.x+dx>w-38)return
      // 优先沿原引线错开标签，狭窄屏幕也能找到题目指定的 C 点。
      const step=Math.sign(dy)*34
      for(const offset of [dy,dy+step,dy+2*step,-dy]){
        if(a.y+offset<75||a.y+offset>h-108)continue
        if(pins.some(b=>Math.abs(b.x+b.dx-a.x-dx)<(w<740?81:92)&&Math.abs(b.y+b.dy-a.y-offset)<34))continue
        pins.push({...a,label,dx,dy:offset})
        break
      }
    }
    const off=s.scheme==='offshore'
    if(s.scheme==='groin'&&groinTip(coast)>0)pin('丁坝',0,2,groinTip(coast),35,37)
    if(off&&coast.build>.25)pin('离岸堤',0,1.6,offshoreZ,0,39)
    for(const x of sideStations){
      const d=coast.displacement(x)
      const label=Math.abs(d)<.05?'观测点':s.scheme==='feed'?(d>0?'向海':'向陆'):(d>0?'淤积':'侵蚀')
      pin((x<0?'A':'B')+' · '+label,x,.2,coast.shore(x),Math.sign(x)*45,-42)
    }
    const centre=centreName(s.scheme)
    if(centre&&p>.14)pin('C · '+centre,0,.18,coast.shore(0),0,w<740?-106:-54)
    if(off&&p>.31&&offshoreZ-coast.shore(0)>9)pin('背浪区',0,.3,(coast.shore(0)+offshoreZ)/2,52,8)
    const trace=(f:(x:number)=>number)=>{
      const list:string[]=[]
      let connect=false
      for(let i=-150;i<=150;i++){
        const x=i*.45,z=f(x),pt=pos(x,Math.max(.16,height(z,coast.shore(x))+.09),z)
        if(!pt){connect=false;continue}
        list.push((connect?'L':'M')+pt.x+','+pt.y)
        connect=true
      }
      return list.join(' ')
    }
    const direction=s.direction, waves:string[]=[]
    function arrow(x:number,z:number,ex:number,ez:number){
      const a=pos(x,.62,z),b=pos(ex,.62,ez)
      if(!a||!b)return ''
      return 'M'+a.x+','+a.y+' L'+b.x+','+b.y
    }
    // 俯视时让入射波落在时间轴上方。离岸堤两侧的波箭头避开堤身。
    const detached=off&&coast.build>0
    const span=detached?Math.max(23,coast.reach+6):19
    const tip=detached?offshoreZ:s.scheme==='groin'?groinTip(coast):0
    for(const x of [-span,0,span]){
      const z=x===0?Math.max(13,tip+5,coast.shore(0)+5):Math.max(11,coast.shore(x)+7)
      const shaft=arrow(x-direction*4.5,z+8,x,z)
      if(shaft)waves.push(shaft)
    }
    const driftZ=Math.max(coast.shore(-direction*29),coast.shore(-direction*14))+4
    const drift=direction?arrow(-direction*29,driftZ,-direction*14,driftZ):''
    project({pins,waves,drift,original:state.original?trace(baseline):'',other:state.saved?trace(model(state.saved,p).shore):''})
  }
  function resize(){
    resizePending=false
    const width=host.clientWidth,ht=host.clientHeight
    if(width===w&&ht===h)return
    w=width;h=ht
    if(!w||!h)return
    camera.aspect=w/h
    camera.fov=THREE.MathUtils.clamp(42*Math.pow(1.38/camera.aspect,.36),42,70)
    // 竖屏给底部实验台留出观察空间，手动开合面板不移动相机。
    if(w<=640&&h>=540)camera.setViewOffset(w,h,0,Math.min(118,h*.125),w,h)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
    renderer.setDrawingBufferSize(w,h,Math.min(window.devicePixelRatio,1.6,Math.sqrt(2450000/(w*h))))
    dirty=true
  }
  function request(){if(!raf&&!disposed&&!document.hidden)raf=requestAnimationFrame(draw)}
  function invalidate(){dirty=true;request()}
  function draw(now:number){
    raf=0
    if(document.hidden||disposed)return
    if(resizePending)resize()
    if(!w||!h){last=0;return}
    if(!dirty&&last&&now-last<32){request();return}
    const dt=last?Math.min(.1,(now-last)/1000):0
    last=now
    if(flight<1){
      flight=Math.min(1,flight+dt*1.52)
      const k=flight*flight*(3-2*flight)
      camera.position.lerpVectors(start,end,k)
      orbit.target.lerpVectors(look,at,k)
      orbit.update()
      dirty=true
    }
    if(read().play)advance(dt)
    const state=read(),{p,s}=state
    const key=[s.scheme,s.direction,s.energy,s.supply,s.size,p].join('/')
    const changed=previous!==key
    if(changed){
      coast=model(s,p);sand(coast);previous=key
      // 工程完工后堤身不再变化，播放和回拖都只更新变化的网格。
      const wallKey=[s.scheme,coast.build,coast.reach].join('/')
      if(previousWall!==wallKey){wall(s,coast);previousWall=wallKey}
    }
    if(state.animate)time+=dt
    grains(s,coast,time,state.grains)
    sea.update(coast.shore,time,s.direction,power(s),changed,s.scheme==='offshore'?coast.reach:0)
    renderer.render(scene,camera)
    if(dirty||changed)mark(state)
    dirty=false
    if(state.animate||state.play||flight<1)request()
    else last=0
  }
  function adjust(){resizePending=true;invalidate()}
  function visibility(){last=0;if(!document.hidden)adjust()}
  function drag(){flight=1;manual()}
  const observer=new ResizeObserver(adjust)
  observer.observe(host)
  orbit.addEventListener('change',invalidate)
  orbit.addEventListener('start',drag)
  document.addEventListener('visibilitychange',visibility)
  go(0,true)
  return {go,invalidate,dispose(){
    disposed=true;cancelAnimationFrame(raf);observer.disconnect()
    document.removeEventListener('visibilitychange',visibility)
    orbit.removeEventListener('change',invalidate);orbit.removeEventListener('start',drag)
    orbit.dispose();sky.dispose()
    const assets=new Set<THREE.BufferGeometry|THREE.Material|THREE.Texture>()
    root.traverse(obj=>{
      if(obj instanceof THREE.InstancedMesh)obj.dispose()
      if(obj instanceof THREE.Mesh||obj instanceof THREE.Line||obj instanceof THREE.Points){
        assets.add(obj.geometry)
        for(const m of [obj.material].flat()){assets.add(m);if(m.map)assets.add(m.map)}
      }
    })
    assets.forEach(v=>v.dispose())
    renderer.dispose();renderer.domElement.remove()
  }}
}
