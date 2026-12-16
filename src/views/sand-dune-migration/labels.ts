import * as THREE from 'three'
import {duneHeight,heroHeight,ridgeAt,type DuneState} from './model'
import {duneAnnotations,transportGuide,depositionGuide,type AnnotationTarget,type Point3} from './annotations'
import {formFeatures,formHeight,formPoint,formSurface,type DuneKind} from './dune-forms'
type Box={x:number;y:number;w:number;h:number}
export interface LabelContext{kind:DuneKind;progress:number;windIndex:number;detail:boolean;sand:boolean;selected:AnnotationTarget|null}
const overlap=(a:Box,b:Box,pad=7)=>a.x<b.x+b.w+pad&&a.x+a.w+pad>b.x&&a.y<b.y+b.h+pad&&a.y+a.h+pad>b.y
export function createDuneLabels(host:HTMLElement,choose:(id:AnnotationTarget)=>void){
  const layer=document.createElement('div');layer.className='dune-labels';host.appendChild(layer)
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('aria-hidden','true');layer.appendChild(svg)
  const makePath=(name:string)=>{const p=document.createElementNS(ns,'path');p.setAttribute('class',name);svg.appendChild(p);return p}
  const flow=makePath('dune-route dune-route-flow'),lee=makePath('dune-route dune-route-lee'),nodes=new Map<string,{button:HTMLButtonElement;title:HTMLElement;detail:HTMLElement;path:SVGPathElement;dot:SVGCircleElement}>(),v=new THREE.Vector3();let last=0
  const project=(p:Point3,camera:THREE.Camera,w:number,h:number)=>{v.set(...p).project(camera);return {x:(v.x*.5+.5)*w,y:(-v.y*.5+.5)*h,z:v.z}}
  return {update(camera:THREE.Camera,s:DuneState,visible:boolean,section:boolean,trace:boolean,t:number,context:LabelContext){
    if(t-last<100)return;last=t;layer.hidden=!visible&&!trace;if(layer.hidden)return
    const w=host.clientWidth,h=host.clientHeight,hostBox=host.getBoundingClientRect(),used:Box[]=[],details=context.detail||trace
    const blocks=Array.from(host.parentElement!.querySelectorAll<HTMLElement>('.dune-header,.dune-story,.floating-feature-card,.dune-footer,.dune-views,.dune-roam,.dune-notice,.dune-form-wind')).filter(e=>e.offsetWidth&&e.offsetHeight).map(e=>{const r=e.getBoundingClientRect();return {x:r.x-hostBox.x,y:r.y-hostBox.y,w:r.width,h:r.height}})
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
    const include=(p:Point3)=>{const q=project(p,camera,w,h);if(q.z<-1||q.z>1)return;left=Math.min(left,q.x);right=Math.max(right,q.x);top=Math.min(top,q.y);bottom=Math.max(bottom,q.y)}
    if(context.kind==='barchan'){for(let i=0;i<=24;i++){const x=(i/24*2-1)*s.width,r=ridgeAt(x,s);for(let j=0;j<=24;j++){const z=r.z-r.up+(r.up+r.down)*j/24;if(duneHeight(x,z,s)>.5)include([x,heroHeight(x,z,s),z])}}}
    else for(let i=0;i<=26;i++)for(let j=0;j<=26;j++){const x=-550+i/26*1100,z=-550+j/26*1100;if(formHeight(context.kind,x,z,context.progress)>.8)include([x,formSurface(context.kind,x,z,context.progress),z])}
    const subject=Number.isFinite(left)?{x:left-12,y:top-12,w:right-left+24,h:bottom-top+24}:null,avoid=subject?[...blocks,subject]:blocks
    for(const n of nodes.values()){n.button.hidden=true;n.path.style.display=n.dot.style.display='none'}
    let entries=context.kind==='barchan'?duneAnnotations(s,trace):formFeatures(context.kind,context.progress,context.windIndex).map(f=>({id:f.id,title:f.name,detail:f.detail,target:f.id as AnnotationTarget,point:formPoint(context.kind as Exclude<DuneKind,'barchan'>,f.id,context.progress,context.windIndex),side:0,secondPoint:undefined as Point3|undefined}))
    if(context.kind==='barchan'){
      const preferred=s.shape<.5?['source','transport','pile']:trace?['transport','crest','lee']:['transport','lee',s.shape>=.82?'horns':'crest']
      entries.sort((a,b)=>Number(b.target===context.selected)-Number(a.target===context.selected)+(preferred.includes(a.id)?0:10)-(preferred.includes(b.id)?0:10))
    }
    if(context.kind!=='barchan'&&context.selected)entries.sort((a,b)=>Number(b.target===context.selected)-Number(a.target===context.selected))
    entries=entries.slice(0,details?4:3)
    for(const a of entries){
      const p=project(a.point,camera,w,h);if(p.z<-1||p.z>1||p.x<0||p.x>w||p.y<65||p.y>h-100)continue
      const expanded=details&&(context.selected===null||context.selected===a.target||trace),names:Record<string,string>={transport:s.shape>=.5?'迎风坡':'含沙气流',lee:'背风坡',pile:s.shape>.05?'堆积中的沙堆':'小沙堆',horns:'顺风两翼'},title=names[a.id]||a.title
      const bw=expanded?Math.min(250,Math.max(160,a.detail.length*12+22,title.length*14+22)):Math.max(72,title.length*14+24),bh=expanded?54:32,candidates:Box[]=[]
      if(subject)for(const x of [subject.x-bw-14,subject.x+subject.w+14])for(const dy of [-bh/2,-bh-25,25,-bh-90,90])candidates.push({x,y:p.y+dy,w:bw,h:bh})
      for(let y=90;y<h-130-bh;y+=44)for(let x=14;x<w-bw-12;x+=35)candidates.push({x,y,w:bw,h:bh})
      const score=(b:Box)=>Math.hypot(b.x+b.w/2-p.x,b.y+b.h/2-p.y)+(subject&&b.x+b.w>subject.x&&b.x<subject.x+subject.w?60:0)
      const box=candidates.filter(b=>b.x>=12&&b.x+b.w<=w-12&&b.y>=75&&b.y+b.h<=h-130&&![...avoid,...used].some(o=>overlap(b,o))).sort((a,b)=>score(a)-score(b))[0];if(!box)continue;used.push(box)
      let n=nodes.get(a.id);if(!n){const button=document.createElement('button'),title=document.createElement('strong'),detail=document.createElement('small'),path=makePath('dune-leader'),dot=document.createElementNS(ns,'circle');button.type='button';button.className='dune-landmark';button.hidden=true;button.append(title,detail);dot.setAttribute('r','3.5');svg.appendChild(dot);layer.appendChild(button);n={button,title,detail,path,dot};nodes.set(a.id,n)}
      n.title.textContent=title;n.detail.textContent=a.detail;n.detail.hidden=!expanded;n.button.dataset.expanded=String(expanded);n.button.style.height=`${bh}px`;n.button.style.width=`${bw}px`;n.button.style.transform=`translate(${box.x}px,${box.y}px)`;n.button.setAttribute('aria-label',`飞近观察${title}：${a.detail}`);n.button.onclick=()=>choose(a.target);n.button.hidden=false;n.path.style.display=n.dot.style.display=''
      const ex=Math.max(box.x+5,Math.min(box.x+bw-5,p.x)),ey=p.y<box.y?box.y:p.y>box.y+bh?box.y+bh:box.y+bh/2;let path=`M${p.x},${p.y} L${ex},${ey}`
      if(a.secondPoint){const q=project(a.secondPoint,camera,w,h);if(q.z>-1&&q.z<1)path+=` M${q.x},${q.y} L${ex},${ey}`}
      n.path.setAttribute('d',path);n.dot.setAttribute('cx',String(p.x));n.dot.setAttribute('cy',String(p.y))
    }
    const route=(line:SVGPathElement,points:Point3[])=>{line.style.display=details&&context.sand&&context.kind==='barchan'&&s.flux>0&&!section?'':'none';if(line.style.display==='none')return;line.setAttribute('d',points.map((p,i)=>{const q=project(p,camera,w,h);return `${i?'L':'M'}${q.x},${q.y}`}).join(' '))}
    route(flow,transportGuide(s));route(lee,depositionGuide(s))
  },dispose(){layer.remove()}}
}
