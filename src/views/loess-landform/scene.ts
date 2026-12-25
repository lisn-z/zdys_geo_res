import * as THREE from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {defaults,headFront,ramp,type Model,type Topic,type View} from './contract'
import {features,isUse} from './lesson'
import {terrain} from './terrain'
import {skyLight} from './paint'
import {branches,damZ,mainX,streams} from './drainage'
import {maoX,maoZ,pillarX,pillarZ,ridgeX,ridgeZ,terraceX,terraceZ} from './relief'
import {addVillage} from './village'
import {addEffects} from './effects'
import {damFlood} from './dam'
import './labels.css'

const sites:Record<Topic,[number,number]>={
  yuan:[-52,-26],liang:[ridgeX,ridgeZ],mao:[maoX,maoZ],
  valley:[mainX(20),20],pillar:[pillarX,pillarZ],cliff:[38,-19],
  caves:[-46,.6],terrace:[terraceX,terraceZ],dam:[-22,damZ],woods:[-65,-25],
}
// 观察点相对于实测地表。俯视、近景和局部演示共享同一相机。
const offsets:Record<Topic,[number,number,number]>={
  yuan:[35,43,54],liang:[-47,34,23],mao:[9,30,46],valley:[6,49,39],
  pillar:[16,13,26],cliff:[-10,36,22],caves:[3.6,7.4,22],
  terrace:[-17,35,43],dam:[-5,61,19],woods:[12,17,23],
}
const acts:Record<Exclude<View,Topic>,[number,number,number,number,number,number]>={
  wide:[0,31,0, 7,88,186],top:[0,12,3, 0,217,4],
  along:[0,9,-9, 1,58,68],dust:[0,20,-10, 14,59,130],
  rain:[-7,24,9, 23,81,103],head:[47,23,-43,43,106,-76],
  collapse:[38,24,-16, 26,65,12],
}
type Label={id:Topic;name:string;x:number;z:number;lift?:number}
function labels(m:Model,view:View):Label[]{
  const p=m.p
  const item=(id:Topic,name:string=features[id].name):Label=>({
    id,name,x:sites[id][0],z:sites[id][1],lift:id==='caves'?2.4:.3,
  })
  if(p<.21)return [{id:'yuan',name:'风力搬运',x:-26,z:-9,lift:13},
    {id:'yuan',name:p<.045?'起伏的基底':'粉尘沉降',x:17,z:3}]
  if(p<.33)return [{id:'valley',name:'坡面汇流',x:mainX(12),z:12}]
  const list:Label[]=[]
  if(view==='dam'&&m.human&&p>=.84){
    const point=(name:string,x:number,lift=.6):Label=>({id:'dam',name,x,z:branches[1]!.line(x),lift})
    if(!m.dam||p<.868)return m.effects&&(p<.868||p>=.9&&p<.975)
      ?[point('泥水入沟',-41,1.3),point('泥沙下泄',-15,1.3)]:[point('原沟底',-29)]
    if(p<.9)return [point('横沟筑坝',-22),point('上游',-40),point('下游',-11)]
    if(m.effects&&p<.975)return [point('淤地坝',-22),point('流缓沉沙',-34,2),point('来沙',-45,1.3),point('下泄减少',-11)]
    return [point('淤地坝',-22),point(p<.987?'淤积层':'坝地',-37),point('下游',-11)]
  }
  if(view in sites&&p>=.77){
    const id=view as Topic
    if(!isUse(id)||(m.human&&p>.925&&(id!=='terrace'||m.terrace)&&(id!=='dam'||m.dam)))list.push(item(id))
  }
  if(p<.65){
    const path=streams[1]!.path
    const f=headFront(p)*(path.length-1),i=Math.min(Math.floor(f),path.length-2)
    const a=path[i]!,b=path[i+1]!
    if(p>=.49){
      const [x,z]=path[Math.min(i+23,path.length-1)]!
      list.push({id:'valley',name:'沟头后退',x:a[0]+(b[0]-a[0])*(f-i),z:a[1]+(b[1]-a[1])*(f-i)})
      list.push({id:'valley',name:'水沙下行',x,z})
    }else{
      list.push({id:'valley',name:'径流携沙下行',x:mainX(8),z:8},{id:'valley',name:'下切加深',x:mainX(26),z:26})
    }
  }else if(p<.77){
    list.push(item('cliff',p<.675?'裂隙入渗':'崖缘后退'))
    if(p>.708)list.push({id:'cliff',name:'崖脚堆积',x:39,z:-11})
  }else{
    list.push(view==='top'?{id:'yuan',name:'黄土塬',x:-40,z:-19}:item('yuan'),item('liang'),item('mao'),
      view==='wide'?{id:'valley',name:'冲沟',x:mainX(0),z:0}:item('valley'))
    if(m.human&&p>.9){
      if(m.terrace)list.push(item('terrace'))
      if(m.dam)list.push(item('dam'))
      list.push(item('caves'))
    }
    if(view!=='wide')list.push(item('pillar'),item('cliff'))
  }
  return list
}

export function createLoess(host:HTMLElement,select:(id:Topic)=>void,manual:()=>void){
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false})
  const scene=new THREE.Scene(),dome=skyLight(scene)
  const land=terrain(scene),village=addVillage(scene,land.surface)
  const effects=addEffects(scene,land.surface,streams)
  const flood=damFlood(scene,land.surface)
  const camera=new THREE.PerspectiveCamera(45,1,.55,1300)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.enableDamping=true
  controls.dampingFactor=.16
  controls.panSpeed=.62
  controls.minDistance=6
  controls.maxDistance=290
  controls.maxPolarAngle=1.46
  host.append(renderer.domElement)
  let model:Model={...defaults,p:1,labels:true,effects:true,human:true}
  let view:View='wide',width=0,height=0,pendingSize=true,dirty=true,refresh=true
  let last=-100,clock=0,raf=0,flight=0,lastMotion=0,disposed=false,lost=false,drag=false,custom=false
  const from=new THREE.Vector3(),to=new THREE.Vector3(),origin=new THREE.Vector3(),aim=new THREE.Vector3()
  const low=new THREE.Vector3(-99,0,-103),high=new THREE.Vector3(99,41,98)
  function fly(id:View,instant=false){
    view=id
    custom=false
    const narrow=width<760
    if(id in sites){
      const target=id as Topic,[x,z]=sites[target]
      const altitude=land.surface(x,z)
      if(target==='dam')aim.set(-29,9,32)
      else aim.set(x,target==='cliff'?20:altitude+(target==='caves'?1.9:target==='pillar'?-7:0),z)
      to.fromArray(offsets[target]).add(aim)
    }else{
      const [x,y,z,cx,cy,cz]=acts[id as keyof typeof acts]
      aim.set(x,y,z);to.set(cx,cy,cz)
    }
    const fit=narrow?1.24:Math.min(1.23,Math.max(.94,1.52*height/width))
    to.sub(aim).multiplyScalar(fit).add(aim)
    origin.copy(controls.target)
    from.copy(camera.position)
    flight=instant?0:performance.now()
    if(instant){controls.target.copy(aim);camera.position.copy(to);controls.update()}
    dirty=true
  }
  function resize(){
    pendingSize=false
    const w=host.clientWidth,h=host.clientHeight
    if(w<1||h<1)return
    const ratio=Math.min(window.devicePixelRatio,1.55,Math.sqrt(2240000/(w*h)))
    if(w===width&&h===height&&ratio===renderer.getPixelRatio())return
    width=w;height=h
    renderer.setDrawingBufferSize(w,h,ratio)
    camera.setViewOffset(w,h,0,w<740?-Math.min(75,h*.096):15,w,h)
    if(!custom&&!flight&&(view==='wide'||view==='top'))fly(view,true)
    dirty=true
  }
  const ro=new ResizeObserver(()=>{pendingSize=true})
  ro.observe(host)
  // 面板移动时只重排标注，不重置镜头或画布。
  const root=host.parentElement!
  const uiObserver=new MutationObserver(entries=>{
    if(entries.some(({target})=>target===root||target instanceof Element&&target.matches('.lab-control,.lab-compare,.lab-story')))dirty=true
  })
  uiObserver.observe(root,{childList:true,attributes:true,attributeFilter:['style','class'],subtree:true})
  const slots=Array.from({length:9},()=>{
    const b=document.createElement('button')
    b.type='button';b.className='loess-pin';b.hidden=true
    b.onclick=()=>select(b.dataset.id as Topic)
    host.append(b)
    return b
  })
  const v=new THREE.Vector3()
  // 方向由场景坐标投影，旋转相机后仍能区分沟头移动与实际水流。
  const arrows=['wind','head','current'].map(kind=>{
    const el=document.createElement('i')
    el.className='loess-arrow '+kind
    el.hidden=true
    host.append(el)
    return el
  })
  function annotate(){
    const rects=Array.from(host.parentElement!.querySelectorAll<HTMLElement>('.lab-control,.lab-compare,.lab-story,.lab-views,.lab-footer,.lab-header'))
      .map(el=>el.getBoundingClientRect()).filter(rect=>rect.width&&rect.height)
    const box=host.getBoundingClientRect()
    const used=new Set<string>(), bounds:number[][]=[]
    let count=0
    for(const pt of model.labels?labels(model,view):[]){
      if(used.has(pt.name))continue
      const h=land.surface(pt.x,pt.z)+(pt.lift??.42)
      v.set(pt.x,h,pt.z).project(camera)
      const x=(v.x+1)*width*.5,y=(1-v.y)*height*.5
      if(v.z<=0||v.z>=1||x<44||x>width-44||y<64||y>height-99)continue
      const r=pt.name.length*6.8+13
      const lift=[23,55,84].find(d=>{
        const bottom=y-d
        return bottom>44&&x>r&&x<width-r&&
          !rects.some(a=>x+box.left+r>a.left-5&&x+box.left-r<a.right+5&&bottom+box.top>a.top-5&&bottom+box.top-29<a.bottom+4)&&
          !bounds.some(([px,py,w])=>Math.abs(x-px!)<r+w!+5&&Math.abs(bottom-py!)<34)
      })
      if(!lift)continue
      bounds.push([x,y-lift,r]);used.add(pt.name)
      const b=slots[count++]!
      b.hidden=false
      if(b.textContent!==pt.name)b.textContent=pt.name
      b.dataset.id=pt.id
      b.classList.toggle('selected',view===pt.id)
      b.style.setProperty('--line',lift+'px')
      b.style.transform='translate3d('+x+'px,'+(y-lift)+'px,0) translate(-50%,-100%)'
      if(count>=(width<740?3:7))break
    }
    while(count<slots.length)slots[count++]!.hidden=true
    for(const el of arrows)el.hidden=true
    if(!model.labels||!model.effects)return
    function arrow(index:number,x:number,z:number,u:number,w:number,h:number,lift=h){
      v.set(x,land.surface(x,z)+h,z).project(camera)
      const sx=(v.x+1)*width/2,sy=(1-v.y)*height/2
      if(v.z<0||v.z>=1)return
      v.set(u,land.surface(u,w)+lift,w).project(camera)
      const dx=(v.x+1)*width/2-sx,dy=(1-v.y)*height/2-sy
      const len=Math.min(120,Math.hypot(dx,dy))
      if(len<18||v.z<0||v.z>=1||sx<0||sx>width||sy<50||sy>height-90)return
      const el=arrows[index]!
      el.style.width=len+'px'
      el.style.transform='translate('+sx+'px,'+sy+'px) rotate('+Math.atan2(dy,dx)+'rad)'
      el.hidden=false
    }
    if(model.p<.21)arrow(0,-24,-9,-3,-7,13,10)
    if(model.p>=.49&&model.p<.65){
      const stream=branches[0]!,x=stream.end+stream.length*(1-headFront(model.p))
      arrow(1,x+1,stream.line(x+1),x+8,stream.line(x+8),.57)
      arrow(2,x-3,stream.line(x-3),x-9,stream.line(x-9),.74)
    }
  }
  let queuedView:View|undefined
  function start(){flight=0;queuedView=undefined;drag=true;custom=true;manual()}
  function end(){drag=false}
  function change(){lastMotion=performance.now();dirty=true}
  controls.addEventListener('start',start)
  controls.addEventListener('end',end)
  controls.addEventListener('change',change)
  function draw(now:number){
    if(disposed||document.hidden)return
    raf=requestAnimationFrame(draw)
    if(lost)return
    const moving=drag||flight||now-lastMotion<85
    const interval=moving?16:dirty?30:60
    if(!pendingSize&&(now-last<interval||(!moving&&!dirty&&!model.effects)))return
    if(pendingSize)resize()
    if(width===0)return
    const dt=model.effects?Math.min(.1,Math.max(0,(now-last)*.001)):0
    clock+=dt
    last=now
    if(refresh){
      land.update(model)
      village(model)
      refresh=false
    }
    if(queuedView){fly(queuedView);queuedView=undefined}
    if(flight){
      const t=ramp(0,920,now-flight)
      camera.position.lerpVectors(from,to,t)
      camera.position.y+=Math.sin(Math.PI*t)*Math.min(37,from.distanceTo(to)*.31)
      controls.target.lerpVectors(origin,aim,t)
      if(t>=1)flight=0
    }
    controls.update()
    controls.target.clamp(low,high)
    camera.position.y=Math.max(camera.position.y,land.surface(camera.position.x,camera.position.z)+2.4,2.8)
    camera.lookAt(controls.target)
    effects(model,clock,dt)
    flood(model,dt)
    renderer.render(scene,camera)
    if(dirty)annotate()
    dirty=false
  }
  const contextLost=(e:Event)=>{e.preventDefault();lost=true}
  const contextRestored=()=>{lost=false;pendingSize=true;dirty=true}
  const visibility=()=>{cancelAnimationFrame(raf);if(!document.hidden){dirty=true;raf=requestAnimationFrame(draw)}}
  document.addEventListener('visibilitychange',visibility)
  renderer.domElement.addEventListener('webglcontextlost',contextLost)
  renderer.domElement.addEventListener('webglcontextrestored',contextRestored)
  raf=requestAnimationFrame(draw)
  return {fly(id:View){queuedView=id;dirty=true},update(m:Model){model=m;refresh=dirty=true},dispose(){
    disposed=true
    cancelAnimationFrame(raf)
    controls.dispose()
    ro.disconnect()
    uiObserver.disconnect()
    document.removeEventListener('visibilitychange',visibility)
    renderer.domElement.removeEventListener('webglcontextlost',contextLost)
    renderer.domElement.removeEventListener('webglcontextrestored',contextRestored)
    scene.remove(dome.object);dome.dispose()
    const resources=new Set<THREE.Material|THREE.BufferGeometry>()
    scene.traverse(obj=>{
      if(obj instanceof THREE.Mesh||obj instanceof THREE.Line||obj instanceof THREE.Points){
        if(obj instanceof THREE.InstancedMesh)obj.dispose()
        resources.add(obj.geometry)
        if(Array.isArray(obj.material))obj.material.forEach(m=>resources.add(m))
        else resources.add(obj.material)
      }
    })
    resources.forEach(r=>r.dispose())
    renderer.dispose()
    host.replaceChildren()
  }}
}
