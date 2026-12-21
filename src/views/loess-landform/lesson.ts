import type { Conditions, Model, Topic, View } from './contract'

export const views = [
  { id: 'wide', title: '高原全景', icon: 'eye' },
  { id: 'top', title: '俯视沟网', icon: 'top' },
  { id: 'along', title: '沿沟观察', icon: 'walk' },
] as const

export const stages = [
  { at: 0, name: '风积', view: 'dust', title: '风把粉尘送到高原',
    text: '风扬起亚洲内陆干旱、半干旱地区的粉尘。细颗粒随风远行，逐渐沉降。反复堆积，厚厚的黄土覆盖了原有的起伏地面。' },
  { at: .21, name: '汇流', view: 'rain', title: '雨水在坡面汇集',
    text: '夏季暴雨时，雨滴打散裸露的表土。雨下得比土壤吸收得快，水就沿坡面流向低处。看分散的细流怎样汇到一起。' },
  { at: .33, name: '下切', view: 'valley', title: '水流下切，冲沟加深',
    text: '黄土疏松、多孔，遇水容易被冲散。水流沿陡坡汇入沟槽，冲刷沟底，携带泥沙向下游流动。反复冲刷使沟谷加深。' },
  { at: .49, name: '溯源', view: 'head', title: '水往下游流，沟向上游长',
    text: '坡面来水跌下沟头陡坎，冲刷坎脚。上方土体失去支撑后坍落，陡坎向上游后退。比较沟头移动和泥沙运动的方向。' },
  { at: .65, name: '崩塌', view: 'collapse', title: '土块从陡崖上崩落',
    text: '雨水沿近乎竖直的裂隙下渗，土体湿软。坡脚受冲刷，失稳的土块在重力作用下崩落。崖壁后退，沟谷也随之变宽。' },
  { at: .77, name: '辨形', view: 'top', title: '从高处辨认塬、梁、峁',
    text: '看沟谷之间保留下来的高地。顶面宽平的是塬，狭长的是梁，浑圆的是峁。原有地势和侵蚀程度都会影响它们的形态。' },
  { at: .84, name: '治理', view: 'wide', title: '留住坡上的土，拦下沟里的沙',
    text: '沿等高线修梯田可以减缓坡面径流。在沟中修淤地坝，可以拦住部分泥沙。观察两种措施分别改变了哪里。' },
] as const satisfies readonly { at:number; name:string; title:string; text:string; view:View }[]

export type Stage = typeof stages[number]
export const intro={
  title:'黄土高原为何沟壑纵横？',
  text:'风带来粉尘，流水切开黄土层。先俯视沟谷间的塬、梁、峁，再到沟头和陡崖旁，看看水和重力怎样改变地表。',
}
export const sources = [
  ['中科院地球环境所 · 亚洲风尘的来源与沉降','https://ieexa.cas.cn/kp/kpwz/202203/t20220301_6379517.html'],
  ['中科院水保所 · 暴雨、坡度与土地利用','https://iswc.cas.cn/xwdt/kyjz/202410/t20241012_7397895.html'],
  ['中科院地球环境所 · 黄土塬沟道侵蚀与固沟保塬','https://www.ieexa.cas.cn/news/kydt/202308/t20230829_6868239.html'],
  ['中科院地理资源所 · 黄土高原', 'https://www.igsnrr.cas.cn/cbkx/kpyd/zgdl/cndm/202009/t20200910_5692372.html'],
  ['中科院地理资源所 · 什么是塬、墚、峁？', 'https://www.igsnrr.cas.cn/cbkx/kpyd/dlzs/land/202009/t20200910_5692578.html'],
  ['交通运输部 · 公路工程地质勘察规范（黄土地貌）','https://xxgk.mot.gov.cn/jigou/glj/202006/P020240607581654576393.pdf#page=138'],
  ['国家林草局 · 黄土高原生态治理的一个样板', 'https://www.forestry.gov.cn/c/www/lhgzdt/28827.jhtml'],
] as const

export const features = {
  yuan: { name:'黄土塬', title:'沟壑围出一片宽平高地',
    text:'塬（yuán）的顶面宽广，起伏较小，边缘常被冲沟切开。从上方看看沟头怎样一步步侵入塬面。' },
  liang: { name:'黄土梁', title:'两侧沟谷之间的长脊',
    text:'顺着梁顶看，它沿一个方向伸展，两侧坡面落向沟谷。原有的长条高地和两侧流水的切割，都可能影响梁的形态。' },
  mao: { name:'黄土峁', title:'被沟谷分隔的圆丘',
    text:'峁（mǎo）的顶部浑圆，四周坡面向外倾斜。转动视角，比较它和附近黄土梁的长度、宽度与轮廓。' },
  valley: { name:'冲沟', title:'水从哪里来，沙往哪里去？',
    text:'雨水汇入沟道，下切沟底，搬走泥沙。支沟汇入更大的沟谷。沿沟向上看，冲沟最上端叫沟头。' },
  pillar: { name:'黄土柱', title:'崖边为什么会留下土柱？',
    text:'水沿黄土的垂直节理下渗，带走细颗粒，溶解部分可溶物质。周围土体被侵蚀或崩落后，留下柱状的土体。' },
  cliff: { name:'黄土陡崖', title:'陡直的崖壁也会后退',
    text:'沟谷下切后，黄土可以维持较陡的崖面。流水掏蚀、雨水入渗等作用会削弱土体稳定性，引起局部崩塌。' },
  caves: { name:'窑洞', title:'顺着黄土崖面开凿房屋',
    text:'靠崖式窑洞利用黄土较好的直立性，顺崖开挖。厚厚的土层能减缓室内温度变化。观察洞口和院落怎样随崖壁排布。' },
  terrace: { name:'梯田', title:'把长坡改成一层层短坡',
    text:'沿等高线修整坡面，形成较平的田面和田坎。坡面径流减慢，水有更多时间下渗，土壤也不易被冲走。' },
  dam: { name:'淤地坝', title:'泥沙留在坝的哪一侧？',
    text:'坝横跨沟道，拦蓄来水。坝上游水流减缓，部分泥沙沉积下来，逐渐形成较平的坝地。' },
  woods: { name:'坡面林草', title:'雨滴先打在叶片上',
    text:'林草能截留一部分降水，减弱雨滴对地面的直接打击。根系固持土壤，地表的草丛和枯枝落叶还能减慢径流。' },
} satisfies Record<Topic,{name:string;title:string;text:string}>

export const landforms = ['yuan','liang','mao','valley','cliff','pillar'] as const
export const uses = ['caves','terrace','dam','woods'] as const
export function isUse(id:Topic){
  return uses.some(k=>k===id)
}

export const damStart=.84

// 沿用全景治理段的时间轴。切换有坝与无坝时，保持同样的来水和观察方向。
export function damStory(p:number,hasDam:boolean){
  if(p<.868)return {
    phase:'来水携沙', title:'泥沙沿沟流向哪里？',
    text:'坡面冲下来的泥沙汇入沟道，随浑水向下游移动。先认准沟底的位置，看看这次洪水过后，泥沙会留在哪里。',
  }
  if(!hasDam&&p<.9)return {
    phase:'两次洪水之间', title:'第一次退水后，沟道仍然畅通',
    text:'这条沟没有修坝。记住刚才水流经过的位置，比较下一次洪水来时，泥沙能走多远。',
  }
  if(!hasDam)return p<.975?{
    phase:'无坝下泄', title:'洪水带着泥沙流向下游',
    text:'沟道里没有坝体阻挡，含沙水流沿沟下泄。盯住同一段沟底，多次洪水经过后，这里能留下多少泥沙？',
  }:{
    phase:'无坝退水', title:'退水后，沟底仍然低窄',
    text:'大部分泥沙被洪水带向下游，沟底没有形成宽平的坝地。切换到有坝，比较同一位置的沟底高度。',
  }
  if(p<.9)return {
    phase:'横沟筑坝', title:'把坝修在沟道较窄处',
    text:'坝体从沟底升起，横跨沟道。观察来水的一侧，下一次洪水到来时，水流会发生什么变化？',
  }
  if(p<.975)return {
    phase:'缓流沉沙', title:'水流变缓，泥沙留在坝前',
    text:'坝上游水流减慢，部分泥沙沉降。对照原沟底，观察多次洪水过后，淤积层怎样增厚并向上游延伸。',
  }
  return {
    phase:'退水成地', title:'水退了，泥沙留下来',
    text:'坝上游的沟底逐渐淤高、变平，形成坝地。排水条件合适时，人们可以在这里耕种。再看同一条沟不设坝的情形。',
  }
}

export function story(stage:Stage,m:Model){
  if(stage.view!=='wide')return stage
  if(!m.human)return {title:'高低之间，沟壑纵横',text:'在沟谷之间寻找宽平的塬、狭长的梁和浑圆的峁。打开人类活动，再看人们怎样利用坡面和沟道。'}
  if(!m.dam&&!m.terrace)return {title:'坡面植被能留住多少土？',text:'目前保留原坡和自然沟道。试着改变植被覆盖程度，再比较同一进度下沟谷的深浅。'}
  if(!m.terrace)return features.dam
  if(!m.dam)return features.terrace
  return stage
}

export const rainLevels=['弱','中','强'],coverLevels=['稀疏','适中','茂密']
export function describe(c:Conditions){
  return ['降雨'+rainLevels[c.rain],'植被'+coverLevels[c.cover],'抗蚀性'+rainLevels[c.resistance],c.terrace?'梯田':'原坡',c.dam?'有坝':'无坝'].join(' · ')
}
