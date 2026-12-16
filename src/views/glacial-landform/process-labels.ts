import {SOURCE,SECTION_Z,bedHeight,center,iceHeight,type Mode,type State} from './model'
import {releaseSites} from './debris'
import {surfaceFront} from './landmarks'

export interface ProcessContext {progress:number;mode:Mode;showIce:boolean;flow:boolean;snowfall:number;climateTitle?:string}
export interface ProcessMarker {id:string;name:string;point:[number,number,number]}
export function glacialProcessMarkers(s:State,physical:State,section:boolean,context?:ProcessContext):ProcessMarker[]{
  if(!context)return []
  const {progress:p,mode,showIce,flow}=context,tip=surfaceFront(physical),items:ProcessMarker[]=[]
  const surface=(x:number,z:number):[number,number,number]=>[x,iceHeight(x,z,s)+12,z]
  if(mode==='landform'&&p>=1)return items
  if(mode==='landform'&&p<.14){
    if(showIce)items.push({id:'process-main',name:p<.025?'多年积雪开始积累':'积雪增厚 · 压实成冰示意',point:surface(SOURCE.x,SOURCE.z)})
    if(showIce&&context.snowfall>0)items.push({id:'process-flow',name:'高处降雪补给 ↓',point:[SOURCE.x-280,iceHeight(SOURCE.x-280,SOURCE.z-140,s)+95,SOURCE.z-140]})
    return items
  }
  if(mode==='climate'){
    if(showIce&&physical.ice>.08)items.push({id:'process-main',name:context.climateTitle==='积累超过消融'?'积累较多 · 末端向下游推进':context.climateTitle==='消融超过积累'?'消融较多 · 末端向上游退缩':'积累消融平衡 · 末端较稳定',point:surface(center(tip-35),tip-35)})
  }else if(p<.73){
    const z=section?SECTION_Z:Math.min(-1500,tip-120),x=center(z)
    if(section&&tip>SECTION_Z||!section&&showIce&&iceHeight(x,z,physical)>bedHeight(x,z,physical)+5)items.push({id:'process-main',name:physical.erosion<.005?'冰体形成 · 沿谷向下游延伸':section?'冰底岩屑 · 磨蚀与拔蚀':'冰川侵蚀 · 谷底逐渐拓宽',point:section?[x,bedHeight(x,z,s)+12,z]:surface(x,z)})
  }else{
    if(showIce&&physical.ice>.08)items.push({id:'process-main',name:'末端后退 · 冰体仍向下游',point:surface(center(tip-35),tip-35)})
    const z=Math.min(1500,tip+240),x=center(z)
    if(!section&&(!showIce||!flow||p>=.96)&&iceHeight(x,z,physical)<bedHeight(x,z,physical)+4)items.push({id:'process-retreat',name:'冰退后 · 岩谷与堆积物显露',point:[x,bedHeight(x,z,s)+12,z]})
  }
  if(flow&&showIce&&!section&&mode==='landform'&&p>=.55&&p<.96&&physical.deposit>.05&&items.length<2){const sites=releaseSites(physical),site=sites[Math.floor(sites.length/2)];if(site)items.push({id:'process-deposit',name:'边缘消融 · 岩屑释放落定',point:[site.endX,site.endY+12,site.endZ]})}
  if(flow&&showIce&&physical.ice>.12&&items.length<2){
    const z=Math.min(-2200,tip-320),x=center(z)
    if(iceHeight(x,z,physical)>bedHeight(x,z,physical)+5)items.push({id:'process-flow',name:physical.erosion>.04?'岩屑随冰体向下游搬运':'冰体持续沿坡流向下游',point:surface(x,z)})
  }
  return items.slice(0,2)
}
