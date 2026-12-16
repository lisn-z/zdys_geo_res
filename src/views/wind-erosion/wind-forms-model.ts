import { prepareBasin, basinLabels } from './basin'
import { castleHeight, castleLabels } from './castle'
import { pillarHeight, pillarLabels } from './pillars'
import { clamp, smooth } from './model'
const noise=(x:number,z:number)=>Math.sin(x*.47+Math.cos(z*.31))*.5+Math.sin(z*.83+x*.21)*.28+Math.cos(x*1.61-z*.73)*.16
export type WindForm = 'castle' | 'basin' | 'pillar' | 'remnant'
export const WIND_FORMS: { id: WindForm; name: string; setting: string; stages: [string,string][] }[] = [
  { id:'castle',name:'风蚀城堡',setting:'近水平岩层软硬不一，节理把岩体分成大小不同的块体。',stages:[['层状岩体出露','风化与既有裂隙提供薄弱部位。不同形态各有地质条件，并非先后阶段。'],['沟隙扩大','风带走松散碎屑，含沙气流磨蚀岩面；较软岩层退缩更明显。自然中偶发流水也可参与切割。'],['平顶与陡壁残留','层状岩体被分割，留下高低不一的平顶残丘和台阶，远看形似城堡，并非人工建筑。']] },
  { id:'basin',name:'风蚀洼地',setting:'干燥、裸露且有松散细颗粒的地表。',stages:[['松散地表','初始地表较平缓。细颗粒可被吹起，粗砾石更难被搬走。'],['吹蚀使地面降低','细颗粒不断被移出，局部地表逐渐低于周围；这里显示的是负地形，不是沙丘。'],['宽浅洼地形成','洼底较低、边缘缓和。粗颗粒残留可抑制进一步吹蚀；本示意不假定必然成湖。']] },
  { id:'pillar',name:'风蚀柱',setting:'垂直节理发育，局部岩体较耐侵蚀。自然界中暴雨切割也可参与。',stages:[['节理分割岩体','原始岩体已有薄弱带，风化使碎屑松动。柱状岩体尚未独立。'],['周围岩体被移除','风力吹蚀和含沙气流磨蚀扩大间隙，周围较弱部分降低，局部岩体显露。'],['孤立柱状岩体','残留体高而窄，基部仍与基岩相连。不是沉积物向上堆成，也不等同于上大下小的风蚀蘑菇。']] },
  { id:'remnant',name:'风蚀残丘',setting:'岩体抗蚀性不一，周围沟谷与低处先被扩大。',stages:[['不均一的岩体','较耐侵蚀部分与周围岩体相连。风化、既有沟谷等可影响侵蚀的位置。'],['四周降低、坡面退缩','风带走碎屑并磨蚀坡面，周围低地扩大，残留高地逐渐被分隔。'],['孤立残丘','形成底部较宽、相对孤立的残丘。其外形受岩性、节理及流水等共同影响，并不都呈流线型。']] },
]
export function windFormStage(id: WindForm, p: number) {
  const form=WIND_FORMS.find(f=>f.id===id)!,i=p<.16?0:p<.72?1:2,stage=form.stages[i]!
  return {number:String(i+1).padStart(2,'0'),title:`${form.name} · ${stage[0]}`,text:stage[1]}
}
export function windFormHeight(id:WindForm,x:number,z:number,p:number) {
  const edge=(1-smooth(128,150,Math.abs(x)))*(1-smooth(143,165,Math.abs(z))),base=.42*noise(x*.045,z*.045)*edge,t=smooth(0,1,clamp(p))
  if (id==='castle') return castleHeight(x,z,t)
  if (id==='pillar') return pillarHeight(x,z,t)
  if (id==='basin') return prepareBasin(x,z)(t)
  // A dissected bedrock shoulder, with short spurs separated by gullies.
  // The same joints cut the parent and the remnant. The cap survives on one side.
  const u=x+.14*z+3.5*noise(x*.16,z*.11), v=z-.16*x+2.3*noise(x*.18,z*.19)
  const relief=noise(x*.23,z*.28)+.32*noise(x*.57,z*.49)
  const joint=Math.abs(u+.39*v-8+2.7*relief)
  const slot=(1-smooth(.45,4.5,joint))*smooth(-11,14,-v)
  const broad=Math.hypot(u/112,v/105)
  const initial=(42+4*noise(x*.09,z*.065)+1.75*relief-3*slot)*(1-smooth(.28,1.03,broad))
  const a=u+6, b=v+3
  const rim=Math.max(a/33,-a/41,b/49,-b/35,(a-.84*b)/43,(-a-.56*b)/42,(a+.74*b)/42,(-a+.86*b)/49)
  const gully=(1-smooth(.2,5,Math.abs(b-.33*a+7)))*smooth(4,20,a)
  const flank=(17+2.7*relief)*(1-smooth(.23,1.29,rim+.18*gully))
  const crag=(14-.14*a+relief)*(1-smooth(.32,.63,rim+.12*relief+.05*gully))
  const ledge=(12+relief)*(1-smooth(.1,1.06,Math.hypot((u-20)/26,(v+14)/34)))
  const residual=Math.max(0,flank+crag-7*slot-3*gully,ledge)
  return base+initial+(Math.min(initial,residual)-initial)*t
}

export function windFormLabels(id:WindForm,p:number) {
  if (id==='castle') return castleLabels(p)
  if (id==='pillar') return pillarLabels(p)
  if (id==='basin') return basinLabels(p)
  if (p<.16) return [
    {id:'parent',title:'原始岩体',note:'岩体不同部位的抗蚀能力存在差异。',x:0,z:0},
    {id:'removal',title:'细粒移出',note:'风将松散物质搬离观察区',x:38,z:-12},
  ]
  return [
    {id:'hill',title:p<.72?'耐蚀岩体':'孤立残丘',note:'较耐侵蚀的部分残留为高地',x:-6,z:-3},
    {id:'slope',title:'退缩坡面',note:'外力侵蚀使坡面向内退缩',x:19,z:13},
    {id:'lowland',title:p<.72?'周围降低':'周围低地',note:'周围低地扩大，使原岩体逐渐分离',x:58,z:8},
  ]
}
