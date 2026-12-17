import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createCloudDome } from '@/components/common/landform-lab/sky-dome'
import { createBasin } from './basin'
import { createRiverArt } from './river-art'
import { createRiverWater } from './river-water'
import { createHeadcut } from './headcut'
import { createHydro } from './hydro'
import { createMelt } from './melt'
import { createRiverside, inSettlement, uses, type UseId } from './riverside'
import { lessonFor, phase, type View } from './lesson'
import { landmarks, placeAnchors, readSection, type Mark, type Section } from './survey'
import type { Point, Scenario } from './contract'

export interface Layers {
  labels:boolean
  flow:boolean
  sediment:boolean
  change:boolean
  section:boolean
  human:boolean
}
type XY = [number,number]
export interface Label {
  mark:Mark
  x:number
  y:number
  dx:number
  dy:number
}
export interface Overlay {
  labels:Label[]
  line:string
  arrows:{path:string,fill:boolean}[]
}
export interface Frame extends Scenario {
  layers:Layers
  place?:UseId
  snow:boolean
  thaw:number
  run:boolean
}
const daylight = new THREE.Vector3(-40,60,26)
function paintedSky(){
  return createCloudDome(daylight, /* glsl */ `
    void main() {
      vec3 d = normalize(skyDirection);
      float y = max(d.y,0.);
      vec2 uv = d.xz / (y+.12);
      vec3 sky = mix(vec3(.84,.93,.91),vec3(.075,.41,.79),smoothstep(-.04,.46,y));
      float soft = texture2D(cloudMap,uv*vec2(.14,.19)).r;
      float puff = texture2D(cloudMap,uv*.39).r;
      float edge = smoothstep(.552,.585,soft*.75+puff*.25);
      sky = mix(sky, mix(vec3(.76,.865,.93),vec3(1.,.984,.892),smoothstep(.5,.74,soft)),edge*smoothstep(.015,.12,y));
      sky += vec3(.35,.28,.16)*pow(max(0.,dot(d,sunDirection)),9.);
      gl_FragColor=vec4(sky,1.);
      #include <colorspace_fragment>
    }
  `)
}

export function createRiverScene(host:HTMLElement, get:()=>Frame, tick:(dt:number)=>void,
    annotate:(overlay:Overlay)=>void, profile:(data:Section|null)=>void, manual:()=>void) {
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'low-power',alpha:false})
  renderer.outputColorSpace=THREE.SRGBColorSpace
  renderer.domElement.setAttribute('aria-label','三维河流流域，拖动旋转，滚轮缩放，右键平移')
  host.appendChild(renderer.domElement)
  const scene=new THREE.Scene()
  scene.fog=new THREE.FogExp2(0xc2dfe6,.0031)
  const sky=paintedSky()
  const sun=new THREE.DirectionalLight(0xffebc3,2.1)
  sun.position.copy(daylight)
  scene.add(sky.object,sun,new THREE.HemisphereLight(0xfff8eb,0xaac1d4,1.7))
  const camera=new THREE.PerspectiveCamera(43,1,.28,380)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.minDistance=2.4
  controls.maxDistance=174
  controls.maxPolarAngle=Math.PI*.49
  controls.screenSpacePanning=false
  const b=createBasin(350,400)
  b.update({id:'overview',p:0,level:1,modern:true})
  let people=true,dirty=true,loaded=false
  const hydro=createHydro(b),melt=createMelt(b)
  scene.add(hydro.group,melt.group)
  const houses=createRiverside(b)
  const art=createRiverArt(b,()=>{dirty=true},(x,z)=>people && inSettlement(x,z))
  const headcut=createHeadcut(b,art.gully,art.runoff)
  const water=createRiverWater(b)
  scene.add(art.group,water.group,houses.group,headcut.group)

  const base=new Float32Array(b.heights.length),delta=new Float32Array(base.length)
  let last:Frame|undefined, survey:Section|null=null
  function refresh(s:Frame) {
    const local=s.id!=='overview'
    const baseline=!last || last.id!==s.id || last.level!==s.level || last.modern!==s.modern ||
      last.slope!==s.slope || last.resistance!==s.resistance
    const moving=baseline || last?.p!==s.p
    const human=s.layers.human && (!local || s.id==='flood')
    if(moving) {
      if(baseline && local){
        b.update({...s,p:0})
        base.set(b.heights)
      }
      if(!baseline || !local || s.p!==0)b.update(s)
      placeAnchors(b)
      water.refresh(s)
      melt.refresh(s)
    }
    if(moving || people!==human) {
      people=houses.group.visible=hydro.group.visible=human
      art.refresh(s)
    }
    if(moving || s.layers.change!==last?.layers.change) {
      if(local && s.layers.change) {
        const scale=s.id==='flood'?7:1
        for(let i=0;i<delta.length;i++) {
          const margin=s.id==='capture'?Math.max(0,1-Math.max(0,b.shore[i]!-.3)/1.6):1
          delta[i]=THREE.MathUtils.clamp((b.heights[i]!-base[i]!)*scale,-.32,.32)*margin
        }
        art.setChange(delta)
      } else art.setChange(null)
    }
    if(moving || s.layers.section!==last?.layers.section) {
      survey=s.layers.section && local ? readSection(b,s,base):null
      profile(survey)
    }
    last={...s,layers:{...s.layers}}
  }

  let w=0,h=0,ratio=0,flight:ReturnType<typeof route>|undefined,held=false,trackHead=false
  const scratch=new THREE.Vector3()
  function resize(){
    const width=host.clientWidth,height=host.clientHeight
    if(!width||!height)return
    const pixelRatio=Math.min(devicePixelRatio||1,1.65,Math.sqrt(1_980_000/(width*height)))
    if(width===w&&height===h&&pixelRatio===ratio)return
    w=width;h=height;ratio=pixelRatio
    camera.aspect=w/h
    camera.setViewOffset(w,h,0,Math.min(43,h*.038),w,h)
    renderer.setDrawingBufferSize(w,h,ratio)
    camera.updateProjectionMatrix()
    dirty=true
  }
  // Changing the drawing buffer clears it. Resize inside the render pass
  // so the compositor never receives an empty frame from ResizeObserver.
  let pendingResize=false
  const ro=new ResizeObserver(()=>{pendingResize=true;dirty=true})
  ro.observe(host);resize()
  function route(view:View,s:Frame) {
    const lesson=lessonFor(s.id), place=uses.find(u=>u.key===s.place)
    const all=view==='wide'||(s.id==='overview'&&!place&&!s.snow)
    const aim=new THREE.Vector3(...(all?[-2,3,0] as Point:place?.at??lesson.target))
    const eye=new THREE.Vector3(...(all?[21,53,100] as Point:place?.eye??lesson.eye))
    if(s.snow){eye.set(-4,36.5,-38);aim.set(-7.3,21,-64)}
    if(view==='head'){
      aim.fromArray(b.anchors.capture!);aim.y+=.84
      eye.copy(aim).add(new THREE.Vector3(-1.7,8.4,8.9))
    }
    const offset=eye.clone().sub(aim)
    if(view==='overhead')offset.set(0,all?159:offset.length()*1.1,.08)
    if(view==='bank') {
      if(all){aim.set(-3,4,-17);offset.set(10,9,42)}
      else offset.set(-.38,.56,.91).setLength(offset.length()*.83)
    }
    // Both ends of the cross-section should remain between the story
    // and the guide on laptop screens.
    const sectionFit=w<960?1.32:THREE.MathUtils.clamp(1.075*h/Math.max(1,w-740),1.29,1.65)
    const fit=s.id==='plain'?sectionFit:s.id==='terrace'?Math.max(1.58,sectionFit*1.14):
      s.id==='bend'||s.id==='flood'?1.43:s.id==='capture'?1.16:1
    offset.multiplyScalar(fit*Math.min(2.7,Math.max(1,1.11/(w/h))))
    eye.copy(aim).add(offset)
    const origin=camera.position.clone(),start=controls.target.clone()
    const arc=Math.min(20,origin.distanceTo(eye)*.23)
    return {eye,aim,origin,start,arc,elapsed:0,duration:Math.min(1.55,.55+arc*.055)}
  }
  function fly(view:View,instant=false) {
    trackHead=view==='head'
    const next=route(view,get())
    if(instant){
      flight=undefined
      camera.position.copy(next.eye);controls.target.copy(next.aim)
      controls.update()
    }else flight=next
    dirty=true
  }
  controls.addEventListener('start',()=>{flight=undefined;held=true;trackHead=false;manual()})
  controls.addEventListener('end',()=>{held=false;dirty=true})
  controls.addEventListener('change',()=>{dirty=true})
  function move(dt:number) {
    if(trackHead&&flight){
      const pose=route('head',get())
      flight.aim.copy(pose.aim);flight.eye.copy(pose.eye)
    }
    if(flight) {
      const f=flight,p=Math.min(1,(f.elapsed+=dt)/f.duration)
      const t=p*p*(3-2*p)
      camera.position.lerpVectors(f.origin,f.eye,t)
      camera.position.y+=4*t*(1-t)*f.arc
      controls.target.lerpVectors(f.start,f.aim,t)
      if(p>=1)flight=undefined
    }
    if(trackHead&&!flight){
      const pose=route('head',get())
      controls.target.copy(pose.aim);camera.position.copy(pose.eye)
    }
    const pos=camera.position
    controls.target.clamp(scratch.set(-54,0,-79),new THREE.Vector3(54,32,52))
    pos.y=Math.max(pos.y,1,b.height(pos.x,pos.z)+.85)
    controls.update()
    camera.updateMatrixWorld()
  }
  function project(point:Point):XY | undefined {
    const v=scratch.fromArray(point).project(camera)
    if(v.z<0 || v.z>1)return
    return [Math.round((1+v.x)*w*.5),Math.round((1-v.y)*h*.5)]
  }
  function changes(s:Frame) {
    const arrows:Overlay['arrows']=[]
    if(!s.layers.change || s.id==='overview')return arrows
    function add(from:Point,to:Point,fill=false) {
      const a=project(from),d=project(to)
      if(!a||!d)return
      const x=d[0]-a[0],y=d[1]-a[1],len=Math.hypot(x,y)
      if(len<13 || len>w*.5)return
      const u=x/len,v=y/len
      const tip=(side:number)=>[d[0]-10*u-side*5*v,d[1]-10*v+side*5*u].join(',')
      arrows.push({path:'M'+a+'L'+d+'M'+tip(1)+'L'+d+'L'+tip(-1),fill})
    }
    const q=phase(s),a=b.anchors
    if(s.id==='capture' && q<.62){
      const [x,,z]=a.capture!,[sx,sy,sz]=a.scarp!
      add([sx,sy+.12,sz],[sx+(sx-x)*.87,sy+.56,sz+(sz-z)*.87])
    }else if(s.id==='falls'){
      const [x,y,z]=a.falls!;add([x,y+.55,z],[x,y+.78,z-2.8])
    }else if(s.id==='valley'||s.id==='terrace'){
      const [x,y,z]=s.id==='valley'?a.valley!:a.flood!
      add([x,y+(s.id==='valley'?3.6:2.6),z],[x,y+.3,z])
    }else if(s.id==='bend' && q<.54){
      const [x,y,z]=a.bend!;add([x+1,y+.15,z],[x+3.7,1.3,z]);add([x-1.8,y+.26,z],[x-.35,y+.26,z],true)
    }else if(s.id==='fan'){
      for(const dir of [-1,1])add([-4,3.6,-13],[-4+dir*5,2.6,-9],true)
    }else if(s.id==='delta'){
      const [x,y,z]=a.mouth!;add([x,y+.42,z-3],[x,y+.42,z+1.8],true)
    }else if(s.id==='flood' && s.p>.29 && s.p<.68 && s.level>0){
      for(const side of [-1,1])add([-3+side,1.6,0],[-3+side*3,1.6,0],true)
    }
    return arrows
  }
  // Keep the leader on its current side while the anchor moves. A new
  // placement needs more clearance than one that's already visible.
  let pinned=new Map<string,XY>()
  let lastGuide=''
  function overlay(s:Frame) {
    const guide=s.snow?'snow':s.place??s.id
    if(lastGuide!==guide){pinned.clear();lastGuide=guide}
    const nextPins=new Map<string,XY>()
    const labels:Label[]=[]
    const blocked=[...host.parentElement!.querySelectorAll('.lab-header,.lab-story,.lab-control,.lab-views,.lab-footer,.rv-section,.rv-key')].map(el=>el.getBoundingClientRect())
    const marks:Mark[]=!s.layers.labels?[]:s.snow?
      [['snow','高山积雪'],['meltwater','冰雪融水','water'],['spring','汇入河源','water']]:landmarks(s,people,s.place)
    let line=''
    if(survey){
      const pts=survey.points
      const first=pts[0]!,end=pts[pts.length-1]!
      b.anchors.start=first;b.anchors.end=end
      marks.unshift(['start',survey.left],['end',survey.right])
      let pen=false
      for(let i=0;i<pts.length;i+=2) {
        const p=project(pts[i]!)
        if(p)line+=(pen?'L':'M')+p
        pen=!!p
      }
    }
    const rect=host.getBoundingClientRect()
    const boxes=blocked.map(r=>({x:r.left-rect.left,y:r.top-rect.top,w:r.width,h:r.height}))
    for(const mark of marks) {
      const anchor=b.anchors[mark[0]]
      if(!anchor)continue
      const pt=project(anchor)
      if(!pt || pt[0]<3||pt[0]>w-3||pt[1]<6||pt[1]>h-6)continue
      const [x,y]=pt,width=mark[1].length*(w<720?13:14)+27
      const side=x<w/2?-1:1
      const dis=width/2+13
      const offsets:XY[]=[[side*dis,-32],[-side*dis,-32],[side*dis,30],[-side*dis,32],[0,-52],[0,54],[side*dis,-86],[-side*dis,85],[0,-110]]
      if(mark[0]==='scarp')offsets.unshift([dis,-26])
      const previous=pinned.get(mark[0])
      if(previous)offsets.unshift(previous)
      for(const offset of offsets){
        const [dx,dy]=offset
        const gap=offset===previous?2:8
        const left=x+dx-width/2,top=y+dy-17
        if(left<gap||left+width>w-gap||top<gap||top+34>h-gap)continue
        if(boxes.some(r=>left<r.x+r.w+gap&&left+width>r.x-gap&&top<r.y+r.h+gap&&top+34>r.y-gap))continue
        nextPins.set(mark[0],offset)
        boxes.push({x:left,y:top,w:width,h:34})
        labels.push({mark,x,y,dx,dy})
        break
      }
    }
    pinned=nextPins
    annotate({labels,line,arrows:changes(s)})
  }
  let frame=0,prev=0,waterClock=0,paused=false
  function loop(now:number) {
    frame=requestAnimationFrame(loop)
    if(document.hidden || paused){prev=0;return}
    if(pendingResize){pendingResize=false;resize()}
    const elapsed=now-prev
    const busy=!!flight || held
    if(!dirty && elapsed<(busy?16:49))return
    const dt=prev>0?Math.min(.16,elapsed/1000):0
    prev=now
    if(!flight)tick(dt)
    const s=get()
    const changed=!last || s.id!==last.id || s.level!==last.level || s.p!==last.p || s.place!==last.place || last.snow!==s.snow ||
      s.slope!==last.slope || s.resistance!==last.resistance ||
      (Object.keys(s.layers) as (keyof Layers)[]).some(key=>last!.layers[key]!==s.layers[key])
    if(changed)refresh(s)
    if(changed || dirty || busy) {
      move(dt);overlay(s)
    }
    dirty=false
    water.update(waterClock+=dt,s.layers.flow,s.layers.sediment)
    headcut.update(s.id==='capture'?phase(s):-1,waterClock,s.level,s.resistance??1,s.slope??1)
    if(people)hydro.update(waterClock,s.run)
    melt.update(waterClock,s.thaw)
    renderer.render(scene,camera)
    loaded=true
  }
  fly('wide',true)
  loop(performance.now())
  function dispose(){
    cancelAnimationFrame(frame);ro.disconnect()
    controls.dispose();sky.dispose();water.dispose();houses.dispose();art.dispose();headcut.dispose();hydro.dispose();melt.dispose()
    scene.clear();renderer.dispose();renderer.domElement.remove()
  }
  return {fly,dispose,redraw:()=>{dirty=true},pause:(value:boolean)=>{paused=value;prev=0},get loaded(){return loaded}}
}
