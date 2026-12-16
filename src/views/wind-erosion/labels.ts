import * as THREE from 'three'
import {mushroomAnnotations,type AnnotationState,type Point3} from './annotations'
import {HEIGHT,rockPoint,type Feature} from './model'

type Box={x:number;y:number;w:number;h:number}
const overlaps=(a:Box,b:Box)=>a.x<b.x+b.w+8&&a.x+a.w+8>b.x&&a.y<b.y+b.h+8&&a.y+a.h+8>b.y
/** Reserve the rendered rock silhouette for the landform itself, never for label boxes. */
export function projectedRockBounds(camera:THREE.Camera,state:AnnotationState,w:number,h:number):Box|null{
  const p=new THREE.Vector3();let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  for(let iy=0;iy<=32;iy++)for(let ia=0;ia<32;ia++){
    p.set(...rockPoint(HEIGHT*iy/32,ia/32*Math.PI*2,state.dose,state.conditions.rock)).project(camera)
    if(p.z<-1||p.z>1)continue
    const x=(p.x*.5+.5)*w,y=(-p.y*.5+.5)*h
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
  }
  if(!Number.isFinite(left))return null
  const pad=w<700?12:18
  return {x:left-pad,y:top-pad,w:right-left+pad*2,h:bottom-top+pad*2}
}
export function createMushroomLabels(host:HTMLElement,choose:(id:Feature)=>void,occluded:(point:Point3)=>boolean){
  const layer=document.createElement('div');layer.className='mushroom-labels';host.appendChild(layer)
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('aria-hidden','true');layer.appendChild(svg)
  const windPath=document.createElementNS(ns,'path');windPath.setAttribute('class','mushroom-wind-direction');svg.appendChild(windPath)
  const nodes=new Map<string,{button:HTMLButtonElement;title:HTMLElement;detail:HTMLElement;line:SVGPathElement;dot:SVGCircleElement}>(),position=new THREE.Vector3()
  let expanded:string|null=null
  return {update(camera:THREE.Camera,state:AnnotationState,enabled:boolean){
    layer.hidden=!enabled;if(!enabled)return
    const w=host.clientWidth,h=host.clientHeight,hostBox=host.getBoundingClientRect(),mobile=w<700,font=mobile?13:14,used:Box[]=[]
    const blocks=Array.from(host.parentElement!.querySelectorAll<HTMLElement>('.floating-feature-card,.mushroom-story,.mushroom-header,.mushroom-footer,.mushroom-views,.mushroom-notice')).filter(el=>el.offsetWidth&&el.offsetHeight).map(el=>{const r=el.getBoundingClientRect();return {x:r.x-hostBox.x,y:r.y-hostBox.y,w:r.width,h:r.height}})
    let subject=state.wallMode||state.overview||state.bounds?null:projectedRockBounds(camera,state,w,h)
    if(state.bounds){const ps=state.bounds.map(p=>new THREE.Vector3(...p).project(camera)).filter(p=>p.z>=-1&&p.z<=1);if(ps.length){const xs=ps.map(p=>(p.x*.5+.5)*w),ys=ps.map(p=>(-p.y*.5+.5)*h);subject={x:Math.min(...xs)-12,y:Math.min(...ys)-12,w:Math.max(...xs)-Math.min(...xs)+24,h:Math.max(...ys)-Math.min(...ys)+24}}}
    // A 3D bounding box includes a lot of empty sky above a sculpted
    // outcrop. Reserve its center, not the empty corners of the box.
    if(subject&&state.bounds) {
      const sw=Math.min(w*.32,subject.w*.68),sh=Math.min(h*.46,subject.h*.62)
      subject={x:subject.x+(subject.w-sw)/2,y:subject.y+(subject.h-sh)/2,w:sw,h:sh}
    }
    if(state.wallMode){
      // Keep both pits clear, including in the close-ups where the camera
      // is much closer than on the two-feature comparison shot.
      const pockets=mushroomAnnotations(state).map(a=>{
        position.set(...a.point)
        const scale=h/Math.max(.1,position.distanceTo(camera.position))
        position.project(camera)
        const rw=Math.min(w*.22,scale*2.36),rh=Math.min(h*.18,scale*1.73)
        return {x:(.5+.5*position.x)*w-rw,y:(.5-.5*position.y)*h-rh,w:rw*2,h:rh*2}
      })
      blocks.push(...pockets)
    }
    const exclusions=subject?[...blocks,subject]:blocks
    const project=(p:Point3)=>{position.set(...p).project(camera);return {x:(position.x*.5+.5)*w,y:(-position.y*.5+.5)*h,z:position.z}}
    for(const n of nodes.values()){n.button.hidden=true;n.line.style.display=n.dot.style.display='none'}
    windPath.style.display='none'
    for(const a of state.extra??mushroomAnnotations(state)){
      if(used.length>=(state.overview?6:subject&&subject.h<h*.3?3:4))break
      let n=nodes.get(a.id)
      if(!n){const button=document.createElement('button'),title=document.createElement('strong'),detail=document.createElement('small'),line=document.createElementNS(ns,'path'),dot=document.createElementNS(ns,'circle');button.type='button';button.hidden=true;button.className='mushroom-marker';button.append(title,detail);button.addEventListener('focus',()=>expanded=a.id);button.addEventListener('blur',()=>expanded=null);dot.setAttribute('r','3');svg.append(line,dot);layer.appendChild(button);n={button,title,detail,line,dot};nodes.set(a.id,n)}
      // Morphology labels use the visible face at the actual feature height.
      if(a.surface&&['intact','cap','neck'].includes(a.id)){const angle=Math.atan2(camera.position.z/.88,camera.position.x);a.point=rockPoint(a.point[1]+.06,angle,state.dose,state.conditions.rock)}
      const p=project(a.point)
      if(p.z<-1||p.z>1||p.x<10||p.x>w-10||p.y<80||p.y>h-125||a.surface&&occluded(a.point))continue
      const detailed=expanded===a.id
      const bw=Math.min(mobile?252:290,Math.max(50,a.title.length*font+18,detailed?a.detail.length*12+20:0)),bh=detailed?54:28,candidates:Box[]=[]
      if(state.wallMode||state.overview) {
        for(const dy of (state.overview?[28,54]:[100,140,180])){
          for(const sign of [-1,1])candidates.push({x:p.x-bw/2,y:p.y+sign*dy-(sign<0?bh:0),w:bw,h:bh})
        }
      }
      if(subject)for(const x of [subject.x-bw-16,subject.x+subject.w+16])for(const dy of [-bh/2,-bh-20,20,-bh-90,90])candidates.push({x,y:p.y+dy,w:bw,h:bh})
      for(const d of [18,62,118,188])for(const dy of [-44,16,-100,82])for(const side of [-1,1])candidates.push({x:p.x+(side<0?-bw-d:d),y:p.y+dy,w:bw,h:bh})
      candidates.push({x:p.x-bw/2,y:p.y-90,w:bw,h:bh},{x:p.x-bw/2,y:p.y+35,w:bw,h:bh})
      for(let y=95;y<h-135-bh;y+=64)for(let x=16;x<w-bw-12;x+=45)candidates.push({x,y,w:bw,h:bh})
      if(mobile){candidates.length=0;const top=Math.max(90,...blocks.filter(b=>b.y<h*.5&&b.w>w*.6).map(b=>b.y+b.h+12));for(let y=top;y<h-135-bh;y+=66)for(const x of [12,w-bw-12])candidates.push({x,y,w:bw,h:bh})}
      if(state.overview)blocks.push({x:p.x-24,y:p.y-15,w:48,h:40})
      const score=(b:Box)=>Math.hypot(b.x+b.w/2-p.x,b.y+b.h/2-p.y)+(state.overview&&b.y>=p.y?50:0)+(state.wallMode?Math.abs(b.x+b.w/2-p.x)*.8:0)+(subject&&b.x+b.w>subject.x&&b.x<subject.x+subject.w?130:0)
      const box=candidates.filter(b=>b.x>=12&&b.x+b.w<=w-12&&b.y>=80&&b.y+b.h<=h-135&&![...exclusions,...used].some(o=>overlaps(b,o))).sort((a,b)=>score(a)-score(b))[0]
      if(!box||Math.hypot(box.x+box.w/2-p.x,box.y+box.h/2-p.y)>Math.max(205,w*.225))continue;used.push(box)
      n.title.textContent=a.title;n.detail.textContent=a.detail;n.detail.hidden=!detailed;n.button.onclick=()=>choose(a.target);n.button.setAttribute('aria-label',`飞近观察：${a.title}，${a.detail}`);n.button.hidden=false;n.button.style.width=`${box.w}px`;n.button.style.height=`${box.h}px`;n.button.style.transform=`translate(${box.x}px,${box.y}px)`
      const ex=Math.max(box.x+7,Math.min(box.x+box.w-7,p.x)),ey=p.y<box.y?box.y:p.y>box.y+box.h?box.y+box.h:box.y+box.h/2
      n.line.style.display=n.dot.style.display='';n.line.setAttribute('d',`M${p.x},${p.y} L${ex},${ey}`);n.dot.setAttribute('cx',String(p.x));n.dot.setAttribute('cy',String(p.y))
      if(a.id==='incoming'&&state.conditions.wind>0&&state.wind){const next=project([a.point[0],a.point[1],a.point[2]+3]),dx=next.x-p.x,dy=next.y-p.y,len=Math.max(.001,Math.hypot(dx,dy)),ux=dx/len,uy=dy/len,tx=p.x+ux*65,ty=p.y+uy*65
        windPath.style.display='';windPath.setAttribute('d',`M${p.x},${p.y} L${tx},${ty} M${tx-ux*15-uy*8},${ty-uy*15+ux*8} L${tx},${ty} L${tx-ux*15+uy*8},${ty-uy*15-ux*8}`)
      }
    }
  },dispose(){layer.remove()}}
}
