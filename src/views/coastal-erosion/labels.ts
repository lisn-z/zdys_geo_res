import * as THREE from 'three'
import {COLLAPSE,cliffFace,landHeight,rockField,type ReferenceView} from './model'
import {landmarksAt,placeLabel,type LabelRect,type LandmarkId} from './landmarks'
import {coastalProcessLabels} from './process-labels'
import {outcropField,stackAnchor} from './outcrops'

/** A small DOM layer; anchors stay in world space and labels avoid the UI. */
export function createCoastalLabels(host:HTMLElement,terrain:{debrisPoint:THREE.Vector3;cliffPoint:THREE.Vector3;stackPoint:THREE.Vector3},onFocus:(id:LandmarkId)=>void){
  const {debrisPoint,cliffPoint,stackPoint}=terrain
  const layer=document.createElement('div');layer.className='coastal-annotation-layer';layer.setAttribute('role','group');layer.setAttribute('aria-label','场景地貌标注');host.appendChild(layer)
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('aria-hidden','true');layer.appendChild(svg)
  const entries=new Map<string,{label:HTMLElement;group:SVGGElement;line:SVGPathElement;dot:SVGCircleElement;offset?:[number,number]}>()
  const point=new THREE.Vector3(),projected=new THREE.Vector3(),sample=new THREE.Vector3()
  let lastLayout=-Infinity,lastOcclusion=-Infinity,width=0,height=0,cachedObstacles:LabelRect[]=[]
  const blocked=new Map<string,boolean>()
  function entry(id:string,text:string){
    const existing=entries.get(id);if(existing){if(existing.label.textContent!==text){existing.label.textContent=text;existing.label.title=`飞近观察${text}`;existing.label.setAttribute('aria-label',`飞近观察${text}`)}return existing}
    const process=id.startsWith('process-'),label=document.createElement(process?'span':'button');if(!process)(label as HTMLButtonElement).type='button';label.className='coastal-landmark'+(process?' coastal-process-label':'');label.dataset.landmark=id;label.textContent=text;label.title=process?text:`飞近观察${text}`;label.setAttribute('aria-label',process?text:`飞近观察${text}`);layer.appendChild(label)
    label.addEventListener('pointerdown',event=>event.stopPropagation())
    if(!process)label.addEventListener('click',event=>{event.stopPropagation();for(const item of entries.values())item.label.classList.toggle('is-target',item.label===label);onFocus(id==='secondStack'?'twinStacks':id as LandmarkId)})
    const group=document.createElementNS(svg.namespaceURI,'g') as SVGGElement
    const line=document.createElementNS(svg.namespaceURI,'path') as SVGPathElement,dot=document.createElementNS(svg.namespaceURI,'circle') as SVGCircleElement
    dot.setAttribute('r','3');group.append(line,dot);svg.appendChild(group)
    const result={label,group,line,dot,offset:undefined as [number,number]|undefined};entries.set(id,result);return result
  }
  function occluded(camera:THREE.Camera,target:THREE.Vector3,e:number){
    const distance=camera.position.distanceTo(target),steps=Math.min(100,Math.ceil(distance/8)),end=1-7/Math.max(8,distance)
    for(let i=1;i<steps;i++){
      const t=i/steps;if(t>end)break;sample.lerpVectors(camera.position,target,t)
      if(sample.x<cliffFace(sample.y,sample.z,e)-2&&sample.y<landHeight(sample.x,sample.z,e)-1)return true
      if(rockField(sample.x,sample.y,sample.z,e)>1.2||outcropField(sample.x,sample.y,sample.z)>1.2)return true
    }
    return false
  }
  function update(camera:THREE.Camera,e:number,enabled:boolean,time:number,force=false,seaLevel=0,waves=2,reference?:ReferenceView){
    layer.hidden=!enabled
    if(!enabled){lastLayout=-Infinity;return}
    if(force||time-lastLayout>80){
      lastLayout=time;width=host.clientWidth;height=host.clientHeight
      const hostRect=host.getBoundingClientRect(),page=host.parentElement!;cachedObstacles=[]
      for(const element of page.querySelectorAll<HTMLElement>('.coastal-header,.coastal-stage,.floating-feature-card,.coastal-views,.coastal-roam,.coastal-timeline,.coastal-notice')){
        if(!element.getClientRects().length)continue
        const rect=element.getBoundingClientRect();cachedObstacles.push({x:rect.left-hostRect.left,y:rect.top-hostRect.top,width:rect.width,height:rect.height})
      }
      svg.setAttribute('viewBox',`0 0 ${width} ${height}`)
    }
    const occupied=[...cachedObstacles],checkOcclusion=force||time-lastOcclusion>100
    if(checkOcclusion)lastOcclusion=time
    const shown=new Set<string>(),side=camera.position.z>=0?1:-1
    const landmarks:Array<{id:string;text:string;point:[number,number,number];priority:number}>=landmarksAt(e,side,seaLevel,waves).filter(item=>!reference||item.id===reference)
    if(reference==='twinStacks'){
      landmarks[0]!.text='海蚀柱 ①'
      landmarks.push({id:'secondStack',text:'海蚀柱 ②',point:stackAnchor(1),priority:103})
    }else if(!reference){
      if(e>=COLLAPSE+.025)landmarks.splice(1,0,{id:'debris',text:'崩塌岩块',point:[debrisPoint.x,debrisPoint.y,debrisPoint.z],priority:85})
      landmarks.push(...coastalProcessLabels(e,side,seaLevel,waves,debrisPoint.toArray(),cliffPoint.toArray(),stackPoint.toArray()))
    }
    // In the wide shot reserve space for the five different forms. A close
    // view prioritises the active mechanism and the moving rock instead.
    const wide=camera.position.y>185
    if(wide)for(const item of landmarks){
      if(item.id==='cliff'||item.id==='platform')item.priority=116
      if(item.id==='cliffCave'||item.id==='archRock'||item.id==='twinStacks')item.priority+=17
    }
    landmarks.sort((a,b)=>b.priority-a.priority)
    camera.updateMatrixWorld()
    for(const landmark of landmarks){
      if(shown.size>=(width<760?4:6))break
      point.fromArray(landmark.point);projected.copy(point).project(camera)
      if(projected.z< -1||projected.z>1||Math.abs(projected.x)>.98||Math.abs(projected.y)>.97||camera.position.distanceTo(point)>1800)continue
      if(checkOcclusion||!blocked.has(landmark.id))blocked.set(landmark.id,occluded(camera,point,e))
      if(blocked.get(landmark.id))continue
      const font=landmark.id.startsWith('process-')?13:width<760?13:14
      const anchor={x:(projected.x*.5+.5)*width,y:(.5-projected.y*.5)*height},labelWidth=landmark.text.length*font+22,labelHeight=30
      const box=placeLabel(anchor,labelWidth,labelHeight,{width,height},occupied,entries.get(landmark.id)?.offset);if(!box)continue
      occupied.push(box)
      const item=entry(landmark.id,landmark.text),{label,group,line,dot}=item
      shown.add(landmark.id)
      item.offset=box.offset
      label.hidden=false;group.style.display='';label.style.width=`${labelWidth}px`;label.style.transform=`translate3d(${box.x}px,${box.y}px,0)`
      const endX=Math.max(box.x+7,Math.min(box.x+box.width-7,anchor.x)),endY=anchor.y>box.y+box.height?box.y+box.height:anchor.y<box.y?box.y:box.y+box.height/2
      line.setAttribute('d',`M${anchor.x.toFixed(1)},${anchor.y.toFixed(1)}L${endX},${endY}`)
      dot.setAttribute('cx',anchor.x.toFixed(1));dot.setAttribute('cy',anchor.y.toFixed(1))
    }
    // Do not briefly hide every button on every frame: that drops keyboard
    // focus and can interrupt a touch between pointerdown and pointerup.
    for(const [id,{label,group}] of entries)if(!shown.has(id)){label.hidden=true;group.style.display='none'}
  }
  return{update,dispose(){layer.remove()}}
}
