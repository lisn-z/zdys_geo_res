export type WindForm='castle'|'basin'|'pillar'|'remnant'
export type Feature='cap'|'neck'|'foot'|'abrasion'|'niche'|'honeycomb'|WindForm|`${WindForm}:${string}`
export type View='overview'|'mushroom'|'side'|'abrasion'|'top'|'wall'
export type Motion='forward'|'back'|'left'|'right'|'up'|'down'
export interface Conditions{wind:number;sand:number;rock:number}
export const DEFAULTS:Conditions={wind:2,sand:1,rock:1}
export const WIND=['静风','弱风','中风','强风'],SAND=['无沙','少沙','多沙'],ROCK=['均一岩体','下部较易蚀']
export const HEIGHT=6.4
export const clamp=(x:number,a=0,b=1)=>Math.max(a,Math.min(b,x))
export const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
export function hash(n:number){const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v)}
export function valid(c:unknown):c is Conditions{if(!c||typeof c!=='object')return false;const q=c as Conditions;return Number.isInteger(q.wind)&&q.wind>=0&&q.wind<4&&Number.isInteger(q.sand)&&q.sand>=0&&q.sand<3&&Number.isInteger(q.rock)&&q.rock>=0&&q.rock<2}
export function doseAt(p:number,c:Conditions){return 1-Math.exp(-clamp(p)*[0,.65,1.5,2.5][c.wind]!* [0,1,1.65][c.sand]!)}
// A qualitative abrasion envelope; not a measured sand-flux profile or erosion law.
export function abrasion(y:number){return Math.exp(-Math.pow((y-1.35)/1.9,2))*(.64+.36*smooth(0,.4,y))}
// Inherited joint faces clip the original outcrop. The broken edge of the
// dipping, resistant bed varies around its perimeter, including at dose zero.
export function initialRadius(y:number,angle=0,seed=0){
  const h=clamp(y/HEIGHT),a=angle-.42+.51*seed
  const u=Math.cos(a),v=Math.sin(a),slant=y-.52*u
  const face=Math.max(.92*u,-1.12*u,1.11*v,-.96*v,.74*u+.61*v,.89*u-.51*v,-.54*u+.91*v,-.66*u-.67*v)
  const angular=.25+.75/face
  const ledge=smooth(3.55,4.94,slant),shoulder=3.82+.29*h+.17*ledge+.32*u*ledge
  const flutes=.15*Math.sin(a*4+.69*y)+.11*Math.cos(a*7-.58*y)+.066*Math.sin(a*15+.91*y)
  const crack=Math.abs(Math.sin(a*2.5+.71-.14*y+.56*Math.sin(a*4+.61*y)))
  const chip=(1-smooth(.02,.34,crack))*(.14+.26*ledge)*(1-smooth(5.52,6.32,y))
  const parting=slant+.105*Math.sin(4*a)+.32*flutes
  const shelf=.19*(1-smooth(.03,.28,Math.abs(parting-4.82)))*smooth(-.8,.6,-v)
  const bevel=smooth(5.11,5.97,parting+.16*Math.sin(3*a))
  const roll=clamp((h-.86)/.14)
  const roof=(1-.32*bevel)*Math.sqrt(1-roll*roll)
  return Math.max(0,(angular*shoulder+flutes-chip-shelf)*roof)
}
// The less exposed foot flares into the ground. Sand erodes a deeper recess
// on the incoming (-Z) face, below the irregular lip of the hard layer.
function erodedFraction(y:number,angle:number,rock:number,seed:number){
  const a=angle-.42+.51*seed
  const windward=-Math.sin(angle),u=Math.cos(a)
  const edge=4.35+.43*u-.15*windward+.14*Math.sin(3*a+.5)+.105*Math.cos(8*a)
  const split=.2*Math.abs(Math.sin(2.5*a+.19*y))+.14*Math.cos(5*a-.38*y)
  const base=(.38+.09*Math.sin(5*a+.68)+.09*Math.cos(a*2-.75))*Math.exp(-Math.max(y,0)*(1.72+.55*Math.sin(a*3)))
  const neck=.814-base-.16*smooth(1.91,edge-.34,y)+.073*windward+.09*u+.053*Math.sin(3*a+.97*y)+.016*Math.sin(8*a-1.7*y)
  const shoulder=1-smooth(edge-.61+split,edge+.19+split,y)
  const wear=.025+(neck-.025)*shoulder
  return Math.min(.865,wear)*(rock===1?1:.79)
}
export function loss(y:number,angle:number,rock:number,seed=0){
  return initialRadius(y,angle,seed)*erodedFraction(y,angle,rock,seed)
}
export function rockPoint(y:number,angle:number,dose:number,rock:number,seed=0):[number,number,number]{
  const r=initialRadius(y,angle,seed)*(1-clamp(dose)*erodedFraction(y,angle,rock,seed)),h=y/HEIGHT
  // Keep this transform invertible by mushroomWindClearance at every dose.
  const yy=y+(.26*Math.sin(angle*3+seed)+.11*Math.sin(angle*7+h*8))*Math.sin(h*Math.PI)
  return [r*Math.cos(angle)+.38*h*h,yy-.06,r*Math.sin(angle)*.88+.17*Math.sin(h*3)]
}
export function groundHeight(x:number,z:number){return .09*Math.sin(x*.08)*Math.sin(z*.065)+.05*Math.sin(x*.21+z*.13)}
export const FEATURES=[
  {id:'niche' as Feature,name:'岩壁壁龛',body:'较大的凹穴向岩壁内部凹进。风沙沿较易蚀部位磨蚀可形成壁龛，但外形相似的凹穴也可能涉及差异风化；判断成因还需现场证据。'},
  {id:'honeycomb' as Feature,name:'蜂窝状风化',body:'密集的小孔洞间保留薄壁，形似蜂窝。盐结晶造成的风化常参与形成，风可以带走松散颗粒。不能把所有蜂窝状孔洞都称为风蚀壁龛。'},
  {id:'cap' as Feature,name:'宽大的上部',body:'相对较少受到近地面风沙的磨蚀，保留较宽的轮廓。上部并不是后来堆上去的一块石头。'},
  {id:'neck' as Feature,name:'岩体下部',body:'含沙气流反复冲击、摩擦岩面，下部逐渐后退，形成窄颈。岩层抗蚀差异会进一步影响这一过程。'},
  {id:'abrasion' as Feature,name:'风沙磨蚀',body:'贴近地面的沙粒比较集中，撞击后反弹，磨下的细小碎屑随风搬走。示意中的沙粒和碰撞点经过放大。'},
  {id:'foot' as Feature,name:'基部与地面',body:'岩体仍由连续的基部支撑。被磨蚀的物质离开原岩体；风蚀蘑菇属于侵蚀地貌，不是沙粒堆积形成的。'},
]
export const STAGES=[
  {p:0,title:'孤立岩体',short:'原岩',body:'从同一块完整岩体开始，观察近地面的含沙气流。岩体形状、粒径与干湿条件保持一致。',view:'mushroom' as View},
  {p:.28,title:'沙粒反复磨蚀',short:'磨蚀',body:'运动的沙粒冲击和摩擦岩面。近地面含沙量较大，下部的磨蚀更明显。',view:'abrasion' as View},
  {p:.62,title:'下部逐渐内凹',short:'内凹',body:'下部岩面持续后退，上部相对保留，窄颈逐渐显露。可切换侧视，与原始轮廓比较。',view:'side' as View},
  {p:1,title:'留下蘑菇状岩体',short:'成形',body:'岩体逐渐呈现上宽下窄的轮廓。它是风沙磨蚀留下的残余岩体，成形不代表自然侵蚀停止。',view:'mushroom' as View},
]
export function featureAnchor(id:Feature,dose:number,rock:number):[number,number,number]{
  if(id==='niche')return [-25.2,2.35,.05];if(id==='honeycomb')return [-20.9,2.4,.8]
  const y=id==='cap'?5.1:id==='foot'?.2:id==='neck'?2.05:1.15;return rockPoint(y,id==='abrasion'?-Math.PI/2:Math.PI*.18,dose,rock)
}
export function neckLoss(p:number,c:Conditions){return doseAt(p,c)*loss(2.05,0,c.rock)/initialRadius(2.05)*100}
export const SOURCES=[
  {title:'美国地质调查局 · 风力侵蚀、搬运与沉积',url:'https://pubs.usgs.gov/gip/deserts/eolian/',note:'区分松散细颗粒被吹走的吹蚀与沙粒磨蚀；洼地是物质移出形成的负地形，粗砾残留可抑制吹蚀。'},
  {title:'美国国家公园管理局 · Tafoni',url:'https://www.nps.gov/articles/tafoni.htm',note:'岩壁凹穴、蜂窝状风化及局部胶结差异。此处为配套形态对照，不是风蚀蘑菇演变的下一阶段。'},
  {title:'广东黑排角岩滩蜂窝状洞穴形态特征及成因分析',url:'https://geology.nju.edu.cn/CN/10.16108/j.issn1006-7493.2024062',note:'盐风化等作用参与蜂窝状洞穴形成，不能只依据外形统一归因于风蚀。'},
  {title:'上海《选择性必修1·自然地理基础》',url:'https://basic.smartedu.cn/tchMaterial',note:'主题4“地表形态的变化” · 印刷页42的侵蚀作用，列举风蚀柱、风蚀蘑菇。'},
  {title:'Environmental Geology · Wind and its geological impacts',url:'https://ebooks.inflibnet.ac.in/esp04/chapter/08-wind-and-its-geological-impacts/',note:'风沙磨蚀、近地面沙粒运动、岩体抗蚀差异与蘑菇状岩体。'},
  {title:'美国国家公园管理局 · Mushroom Rock',url:'https://home.nps.gov/deva/power-of-the-earth.htm',note:'形似蘑菇的岩体还可能受盐风化等影响，不能仅凭外形判断成因。'},
]
