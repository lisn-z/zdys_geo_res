import type { SurveyQuestion } from '@/components/common/landform-lab/water-types'

export const sources=['枯水','平水','丰水']
export const conditions=['缩窄','原状','加宽']
// 水面、平面轨迹和观察提示共用来水档位，单位为相对高程和示意距离。
// 上游浅滩枯水出露，丰水淹没。自然对照保留同一来水和上游水位。
export const headwater=[.58,.86,1.12] as const
export const naturalLevel=[-.38,.18,1.10] as const
export const fieldTop=-.64
export const channelLevel=(x:number,z:number)=>
  -.338-.005*Math.max(0,z-30.1)-.0025*Math.max(0,x-29.48)
// 以平水来流为 100。各情景是为了观察守恒和相对变化而设定的教学值。
// 简化为稳定分流：先给定鱼嘴分流比，再按口门和水头的情景值分配内江来水。
// 为隔离口门效应，不对上游分流做反向耦合。份数表示相同时间内的相对水量。
export function flow(source:number,condition:number){
  const total=[50,100,180][source]!
  const share=[60,50,40][source]!
  const inner=total*share/100
  const outer=total-inner
  const capacity=[26,42,58][condition]!+(source===2?4:0)
  const intake=Math.min(inner,capacity)
  const spill=inner-intake
  // 沙黑总河从外江一侧取水，示意分量归入外江，不重复计入鱼嘴分水。
  const canal=[4,7,10][source]!
  const mainOuter=outer-canal
  return {total,share,inner,outer,intake,spill,canal,mainOuter,downstream:mainOuter+spill}
}
export const stages=[
 {name:'岷江来水',short:'来水',title:'岷江出山，水往哪里走？',body:'岷江出山后流向较低的成都平原。切换枯水与丰水，观察鱼嘴上游的浅滩和水流路径。'},
 {name:'鱼嘴',short:'分水',title:'枯水、丰水怎样分流？',body:'上游弯道、浅滩和两江河槽的形状共同影响分水。比较枯水和丰水时内江分到的比例和水量。'},
 {name:'飞沙堰',short:'排沙',title:'低堰给洪水和泥沙留出路',body:'内江水位超过堰顶时，余水从侧面越堰回到外江。弯道水流有助于把部分泥沙带走。观察金色颗粒越过堰顶后的去向。'},
 {name:'宝瓶口',short:'限流',title:'窄口既引水，又限制进水',body:'离堆和玉垒山之间的窄口通向灌区。来水增多时，窄口上游水位抬高，更多水可以越过飞沙堰。'},
 {name:'成都平原',short:'灌溉',title:'借地势让水流进田间',body:'引入平原的水经过干渠、支渠，流向较低的农田。图中点亮的田块表示可供水范围，实际灌溉还受用水需求等因素影响。'}
]
export const natural=[
  {name:'岷江来水',short:'来水',title:'江水出山后流向哪里？',body:'移去渠首工程，江水主要沿天然河道向下游流。切换枯水和丰水，比较河滩露出的范围。'},
  {name:'天然河滩',short:'河滩',title:'少了鱼嘴，水往哪里去？',body:'没有鱼嘴和金刚堤，江水少了稳定分入内江的通道。观察裸露的沙洲和主流的位置。'},
  {name:'低滩',short:'漫滩',title:'水位涨高时，哪里先被淹？',body:'切换枯水和丰水，比较哪些低滩被淹没。这里没有飞沙堰，泥沙主要随主流下移。'},
  {name:'山体阻隔',short:'山体',title:'少了宝瓶口，水能过山吗？',body:'玉垒山伸向江边，山体阻隔了这条东引水路。切回有工程，看看山体在哪里被凿开。'},
  {name:'山前平原',short:'平原',title:'江边有水，田里也有水吗？',body:'这片平原失去来自渠首的稳定引水，少雨时缺水风险增加。实际耕种还可利用降水、其他水源和灌溉设施。'}
]
export const tasks:SurveyQuestion[]=[
 {title:'枯水时怎样分？',ask:'在图示的枯水情景中，两江哪一支分到的水更多？',options:['内江','外江','一样多'],answer:0,before:[1,1,1],after:[0,1,1],explain:'枯水时浅滩出露，主流沿弯道偏向河床较低的内江。模型里 50 份来水中有 30 份流入内江，20 份流入外江。'},
 {title:'比例小，水量就少吗？',ask:'从枯水变为丰水，内江分到的比例从 60% 降到 40%。内江的水量会怎样？',options:['减少','增加','不变'],answer:1,before:[0,1,1],after:[2,1,1],explain:'总来水从 50 份增至 180 份，内江分到的水从 30 份增至 72 份。判断水量还要看总来水。'},
 {title:'溢流去了哪里？',ask:'丰水时，内江里来不及通过宝瓶口的余水，越过飞沙堰后流向哪里？',options:['灌区','外江','岷江上游'],answer:1,before:[0,1,2],after:[2,1,2],explain:'在这组示意中，内江的 72 份水有 46 份进入灌区，26 份越堰回到外江，部分泥沙也被带走。'},
 {title:'窄口有什么用？',ask:'保持丰水来流，假设把宝瓶口加宽，模型中的灌区进水量会怎样？',options:['增加','不变','减少'],answer:0,before:[2,1,3],after:[2,2,3],explain:'窄口通过能力增大，灌区进水由 46 份升至 62 份，越堰回流减少。引水过多也可能增加灌区的防洪压力。'}
]
