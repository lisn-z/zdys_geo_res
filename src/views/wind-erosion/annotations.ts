import {featureAnchor,type Conditions,type Feature} from './model'
import {HONEYCOMB_ANCHOR,WALL_X,wallPoint} from './cavity-model'

export interface AnnotationState{dose:number;conditions:Conditions;micro:number;wallMode?:boolean;wind:boolean;extra?:MushroomAnnotation[];bounds?:Point3[];overview?:boolean}
export type Point3=[number,number,number]
export interface MushroomAnnotation{id:string;target:Feature;title:string;detail:string;point:Point3;surface:boolean}

/** The wall example has its own progress and is not a later stage of the main rock. */
export function mushroomAnnotations(s:AnnotationState):MushroomAnnotation[]{
  const anchor=(id:Feature)=>featureAnchor(id,s.dose,s.conditions.rock)
  if(s.wallMode){
    const wall=(x:number,y:number):Point3=>{const p=wallPoint(x,y,s.micro);return [p[0]+WALL_X,p[1],p[2]+.035]}
    return [
      {id:'niche',target:'niche',title:s.micro<.12?'完整岩壁':s.micro<.85?'磨蚀剥落':'岩壁壁龛',detail:'风沙磨蚀较易蚀部位，壁龛逐渐加深',point:wall(-2.2,2.35),surface:false},
      {id:'honeycomb',target:'honeycomb',title:s.micro<.12?'岩壁孔隙':s.micro<.42?'盐风化':s.micro<.85?'岩粒剥落':'蜂窝状孔洞',detail:s.micro<.2?'孔隙湿润，水分蒸发后盐分结晶':s.micro<.42?'盐结晶参与，不等同纯风蚀':'风搬走已松动的岩粒',point:wall(HONEYCOMB_ANCHOR.x,HONEYCOMB_ANCHOR.y),surface:false},
    ]
  }
  const moving=s.conditions.wind>0,abrasive=moving&&s.conditions.sand>0,developed=s.dose>=.28
  const entries:MushroomAnnotation[]=[]
  if(s.wind||!abrasive)entries.push({id:'incoming',target:'abrasion',title:!moving?'静风 · 磨蚀暂停':!abrasive?'有风无沙 · 不发生磨蚀':'主导风 · 含沙气流',detail:abrasive?'近地沙粒随风冲击岩面':!moving?'没有起沙风，岩体保持当前形态':'缺少沙粒这一磨蚀介质',point:[-3,.85,-9.5],surface:false})
  if(s.dose<.06){
    entries.push({id:'intact',target:'cap',title:'完整的孤立岩体',detail:'上、下部仍保持初始轮廓',point:anchor('cap'),surface:true})
    if(abrasive)entries.push({id:'abrasion',target:'abrasion',title:'近地面磨蚀部位',detail:'沙粒在这里撞击、摩擦岩面',point:anchor('abrasion'),surface:true})
  }else{
    entries.push({id:'neck',target:developed?'neck':'abrasion',title:developed?'下部后退 · 逐渐内凹':'近地面风沙磨蚀',detail:abrasive?'沙粒较集中，岩面磨蚀较强':'已形成的轮廓保留，磨蚀暂停',point:anchor(developed?'neck':'abrasion'),surface:true})
    entries.push({id:'cap',target:'cap',title:developed?'上部相对保留':'上部磨蚀较弱',detail:'上部未另行堆积成岩块',point:anchor('cap'),surface:true})
    if(abrasive)entries.push({id:'debris',target:'foot',title:'碎屑脱离 · 随风搬走',detail:'磨下的物质离开原岩体',point:[5.8,.3,2.2],surface:false})
  }
  return entries
}
