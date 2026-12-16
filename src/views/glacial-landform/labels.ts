import * as THREE from 'three'
import {iceHeight,SECTION_Z,type State} from './model'
import {landmarksAt,guideMarkers,isErosionLandmark,type LandmarkId} from './landmarks'
import {glacialProcessMarkers,type ProcessContext} from './process-labels'

export function createLabels(host:HTMLElement,onSelect:(id:LandmarkId)=>void) {
  const layer=document.createElement('div');layer.className='glacier-labels';host.appendChild(layer)
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('aria-hidden','true');layer.appendChild(svg)
  const ids=['process-main','process-flow','process-retreat','process-deposit','cirque','horn','arete','valley','hanging','tarn','moraineLake','roche','striations','lateral','terminal','medial','front','guide-0','guide-1','guide-2']
  const nodes=ids.map(id=>{const guide=id.startsWith('guide-')||id.startsWith('process-'),button=document.createElement(guide?'span':'button');button.className='g-landmark'+(guide?' g-part-label':'');button.hidden=true;if(!guide){(button as HTMLButtonElement).type='button';button.addEventListener('click',()=>onSelect(id as LandmarkId))}layer.appendChild(button);const path=document.createElementNS(ns,'path'),dot=document.createElementNS(ns,'circle');dot.setAttribute('r','2.4');svg.append(path,dot);return {id,button,path,dot}})
  const projected=new THREE.Vector3(),target=new THREE.Vector3(),dir=new THREE.Vector3()
  let last=0
  function update(camera:THREE.Camera,s:State,visible:boolean,section:boolean,now:number,force=false,focus:LandmarkId|null=null,physical:State=s,context?:ProcessContext){
    if(!force&&now-last<75)return;last=now
    layer.hidden=!visible;if(!visible)return
    const w=host.clientWidth,h=host.clientHeight
    const hostRect=host.getBoundingClientRect(),blocked=Array.from(host.parentElement!.querySelectorAll<HTMLElement>('.glacier-header,.glacier-stage,.floating-feature-card,.glacier-footer,.glacier-views,.glacier-roam')).filter(e=>e.offsetWidth&&e.offsetHeight).map(e=>{const r=e.getBoundingClientRect();return {x:r.x-hostRect.x-5,y:r.y-hostRect.y-5,w:r.width+10,h:r.height+10}})
    const used:{x:number;y:number;w:number;h:number}[]=[]
    const focused=!!focus&&isErosionLandmark(focus),features:Array<{id:string;name:string;point:[number,number,number]}>=landmarksAt(s,physical).filter(f=>(!focused||f.id===focus)&&(f.id!=='striations'||focus==='striations'))
    if(section||((s.ice<.00001||focus==='cirque'||focus==='tarn'||focus==='moraineLake')&&s.erosion>.18))features.push(...guideMarkers(s,focus,section,physical))
    if(!focus)features.unshift(...glacialProcessMarkers(s,physical,section,context))
    for(const n of nodes){
      const landmark=features.find(f=>f.id===n.id)
      let show=!!landmark&&used.length<(w<760?4:6)
      let px=0,py=0,box:{x:number;y:number;w:number;h:number}|undefined
      if(landmark){
        target.set(...landmark.point);projected.copy(target).project(camera);px=(projected.x*.5+.5)*w;py=(-projected.y*.5+.5)*h
        show=show&&projected.z>-1&&projected.z<1&&px>12&&px<w-12&&py>78&&py<h-80&&(!section||target.z<=SECTION_Z)
        if(show){dir.copy(target).sub(camera.position)
          for(let i=1;i<32;i++){const t=i/32,x=camera.position.x+dir.x*t,y=camera.position.y+dir.y*t,z=camera.position.z+dir.z*t;if((!section||z<=SECTION_Z)&&y<iceHeight(x,z,s)-5){show=false;break}}
        }
        if(show){
          const font=n.id.startsWith('process-')?13:w<760?13:14
          const width=(n.id==='cirque'&&s.erosion>=.18?6:landmark.name.length)*font+22
          const candidates=[[18,-40],[-width-18,-40],[18,12],[-width-18,12],[-width/2,-64],[-width/2,24],[45,-10],[-width-45,-10]]
          for(const [dx,dy] of candidates){const r={x:px+dx!,y:py+dy!,w:width,h:30};if(r.x<12||r.x+r.w>w-12||r.y<78||r.y+r.h>h-112)continue;if([...blocked,...used].some(b=>r.x<b.x+b.w&&r.x+r.w>b.x&&r.y<b.y+b.h&&r.y+r.h>b.y))continue;box=r;used.push(r);break}
          if(!box)show=false
        }
        if(show&&box){n.button.textContent=landmark.name;if(!n.id.startsWith('guide-')&&!n.id.startsWith('process-'))n.button.setAttribute('aria-label',`飞近观察${landmark.name}`);n.button.style.transform=`translate(${box.x.toFixed(1)}px,${box.y.toFixed(1)}px)`;n.button.style.width=`${box.w}px`;const bx=Math.max(box.x+4,Math.min(box.x+box.w-4,px)),by=py<box.y?box.y:py>box.y+box.h?box.y+box.h:box.y+box.h/2;n.path.setAttribute('d',`M${px.toFixed(1)},${py.toFixed(1)} L${bx.toFixed(1)},${by.toFixed(1)}`);n.dot.setAttribute('cx',px.toFixed(1));n.dot.setAttribute('cy',py.toFixed(1))}
      }
      const area=n.id==='cirque'&&s.erosion>=.18
      if(show&&area)n.button.textContent='冰斗（整体）'
      n.button.hidden=!show;n.path.style.display=n.dot.style.display=show&&!area?'':'none'
    }
  }
  return{update,dispose(){layer.remove()}}
}
