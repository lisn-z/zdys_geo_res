import {featurePoint,heroHeight,ridgeAt,type DuneState,type Feature} from './model'
import type {FormFeature} from './dune-forms'

export type AnnotationTarget = Feature | 'transport' | FormFeature
export type Point3 = [number,number,number]
export interface DuneAnnotation {
  id:string
  title:string
  detail:string
  target:AnnotationTarget
  point:Point3
  secondPoint?:Point3
  tone:'sand'|'flow'|'deposit'
  side:-1|0|1
}
const onSand=(x:number,z:number,s:DuneState,lift=2):Point3=>[x,heroHeight(x,z,s)+lift,z]

/** Names follow the actual model shape, not the timeline percentage or wind setting. */
export function duneAnnotations(s:DuneState,trace=false):DuneAnnotation[]{
  const x=-s.width*.12,r=ridgeAt(x,s),formed=s.shape>=.5,mature=s.shape>=.82
  const entries:DuneAnnotation[]=[
    {id:'source',title:'沙源',detail:'干燥、松散的沙粒',target:'transport',point:onSand(x,r.z-r.up*1.36,s),tone:'sand',side:-1},
    {id:'transport',title:s.flux===0?'静风 · 搬运停止':formed?'迎风坡 · 跃移搬运':'含沙气流 · 跃移搬运',detail:s.flux>0?'沙粒跃移，部分较粗颗粒沿地面蠕移':'已有沙丘保持当前形态',target:formed?'stoss':'transport',point:onSand(x,r.z-r.up*.57,s,3),tone:'flow',side:-1},
  ]
  if(!formed){
    entries.push({id:'pile',title:s.flux>0&&s.shape>.05?'沙堆逐渐增大':'初始小沙堆',detail:s.flux>0?'沙粒逐渐堆积，轮廓尚未形成':'静风，原有沙堆保持不变',target:'transport',point:featurePoint('crest',s),tone:'deposit',side:1})
  }else{
    entries.push({id:'lee',title:s.flux===0?'背风坡 · 已有沉积':s.shape>=.6?'背风坡 · 沉积与滑落':'背风侧 · 沙粒沉积',detail:s.flux===0?'风沙输送停止，已形成的坡面保留':s.shape>=.6?'风速降低而沉积，过陡时滑落':'越过顶部后，风速降低',target:'lee',point:featurePoint('lee',s),tone:'deposit',side:1})
    entries.push({id:'crest',title:'丘脊',detail:s.flux>0?'沙粒越过顶部':'静风，已有丘脊保留',target:'crest',point:featurePoint('crest',s),tone:'sand',side:0})
    if(mature&&!trace){
      const right=featurePoint('horns',s),left=onSand(-right[0],right[2],s)
      entries.push({id:'horns',title:'两翼顺风延伸',detail:'尖端朝向下风方向',target:'horns',point:right,secondPoint:left,tone:'sand',side:1})
    }
  }
  return entries
}

/** Enlarged teaching trajectories remain above the shared dune surface. */
export function transportGuide(s:DuneState):Point3[]{
  const x=-s.width*.12,r=ridgeAt(x,s),points:Point3[]=[]
  for(let i=0;i<=96;i++){
    const q=i/96,z=r.z-r.up*1.36*(1-q),hop=Math.sin(Math.PI*((q*6)%1))*Math.max(2,s.height*.13)
    points.push(onSand(x,z,s,1.2+hop))
  }
  return points
}
export function depositionGuide(s:DuneState):Point3[]{
  if(s.shape<.5)return []
  const x=-s.width*.12,r=ridgeAt(x,s)
  return Array.from({length:33},(_,i)=>onSand(x,r.z+r.down*(i/32)*.9,s,1.4))
}
