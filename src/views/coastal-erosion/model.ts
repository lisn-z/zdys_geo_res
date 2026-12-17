export interface Conditions { waves: number; resistance: number; joints: number }
export type Focus = 'headland' | 'cliff'
export type ReferenceView='cliffCave'|'archRock'|'twinStacks'
export type View = 'overview' | 'headland' | 'cliff' | 'platform' | 'top' | 'stack' | ReferenceView
export type Motion = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down'
export const DEFAULTS: Conditions = { waves: 2, resistance: 1, joints: 1 }
export const WAVE_NAMES = ['静水', '小浪', '中浪', '大浪']
export const ROCK_NAMES = ['较弱', '一般', '较强']
export const JOINT_NAMES = ['较少', '中等', '较多']
export const clamp = (n:number,a=0,b=1) => Math.max(a,Math.min(b,n))
export function smooth(a:number,b:number,n:number) { const t=clamp((n-a)/(b-a));return t*t*(3-2*t) }
export function hash(n:number){const a=Math.sin(n*127.17+19.3)*43758.5453;return a-Math.floor(a)}
export function validConditions(c:unknown):c is Conditions {const n=c as Conditions;return Boolean(n&&Number.isInteger(n.waves)&&n.waves>=0&&n.waves<=3&&Number.isInteger(n.resistance)&&n.resistance>=0&&n.resistance<=2&&Number.isInteger(n.joints)&&n.joints>=0&&n.joints<=2)}
export function rate(c:Conditions){return [0,.56,1,1.48][c.waves]!* [1.36,1,.72][c.resistance]!* [.76,1,1.2][c.joints]!}
export function dose(progress:number,c:Conditions){return clamp(progress)*1.48*rate(c)}
export const COLLAPSE = 1.08
export const CLIFF_FAILURE=.58, CLIFF_SETTLED=.70, ARCH_SETTLED=1.27, STACK_FAILURE=1.36, STACK_SETTLED=1.46
// The dose describes geological change, not elapsed seconds. Each brief
// mechanical failure gets a visible time window even at high playback speed.
export const failures=[[CLIFF_FAILURE,CLIFF_SETTLED],[COLLAPSE,ARCH_SETTLED],[STACK_FAILURE,STACK_SETTLED]] as const
export function advanceProgress(p:number,c:Conditions,dt:number,speed:number){
  const total=dose(1,c),e=dose(p,c)
  if(!total)return clamp(p+dt*speed/52)
  let next=e+dt*speed*total/52
  for(const [start,end] of failures){
    if(e<start-1e-9&&next>=start)return start/total
    if(e>=start-1e-9&&e<end)next=Math.min(next,e+dt*(end-start)/(start===COLLAPSE?9:5))
  }
  return clamp(next/total)
}
export function scarDepth(z:number){
  return (16+1.8*Math.sin(z*.14)+1.3*Math.sin(z*.31))*(1-smooth(22,40,Math.abs(z+270)))
}
export function coastX(z:number,e=0){
  return -220+170*Math.sin(z*.0025)+70*Math.sin(z*.007+.2)+32*Math.sin(z*.018)
    -Math.min(e,2.5)*26*Math.exp(-(((z+270)/215)**2))-(e>=CLIFF_FAILURE?scarDepth(z):0)
}
// The foot recedes before the overhang breaks away. The shelf and surf
// therefore do not jump inland on the frame when the cliff top retreats.
export function footX(z:number,e:number){
  return coastX(z,e)-(e<CLIFF_FAILURE?scarDepth(z)*smooth(.13,CLIFF_FAILURE,e):0)
}
export function cliffTop(z:number){
  const ridge=92+24*Math.sin(z*.003+1.6)+12*Math.sin(z*.012)+4*Math.sin(z*.075)
  return ridge+2.6*Math.sin(z*.108+Math.sin(z*.019))+1.25*Math.sin(z*.263)
}
// Inland hills share the same height function with camera collision and trees.
// Finer clifftop undulations fade out inland, where the terrain grid is coarser.
export function landHeight(x:number,z:number,e=0){
  const d=Math.max(0,coastX(z,e)-x)
  const folds=13*Math.sin(x*.008)*Math.sin(z*.005)+8*Math.sin(z*.019+x*.011)
  const spine=1-Math.abs(.62*Math.sin(z*.0043+x*.0038)+.38*Math.sin(z*.0084-x*.005))
  const crest=cliffTop(z)*(1-smooth(95,360,d))+(94+21*Math.cos(z*.003))*smooth(95,360,d)
  return crest+folds*smooth(0,180,d)+Math.min(90,d*.095)
    +smooth(75,660,d)*(38+103*spine*spine+38*Math.cos(z*.0057-x*.0071))
    +smooth(640,2240,d)*(92+190*Math.sin(z*.0023+x*.0016)+42*Math.sin(z*.0084))
}
// A second weak zone in the mainland is backed by continuous rock. Its blind
// cave can be compared with a through-arch on the narrow headland.
export const CAVE_Z=144
export function cliffCaveDepth(y:number,z:number){
  if(Math.abs(z-CAVE_Z)>34||y>36||y< -22)return 0
  const v=(z-CAVE_Z+2*Math.sin(y*.19))/31
  const h=(y-6+1.5*Math.sin(z*.4))/26
  return 44*Math.sqrt(Math.max(0,1-v*v-h*h))
}
export function cliffFace(y:number,z:number,e:number){
  const top=cliffTop(z),notch=(2+Math.min(e,1)*6)*Math.exp(-(((y-3.2)/5.4)**2))
  const overhang=e<CLIFF_FAILURE ? scarDepth(z)*smooth(.13,CLIFF_FAILURE,e)*smooth(4,18,y) : 0
  // Vertical joints divide the upper wall into irregular projecting ribs.
  // The wave notch and cave mouth stay on the analytical contact profile.
  const rib=2.7*Math.sin(z*.069+y*.021)+2.1*Math.sin(z*.17-y*.024)
    -4.1*Math.pow(Math.abs(Math.sin(z*.104+.31*Math.sin(y*.04))),11)
  return footX(z,e)+overhang-notch+rib*smooth(15,52,y)+2.1*Math.sin(z*.11+y*.027)+.8*Math.sin(z*.4+y*.7)-4*smooth(top-9,top,y)-cliffCaveDepth(y,z)
}
export function headWidth(x:number){return (44+7*Math.sin(x*.031)+3*Math.sin(x*.084))*(1-.68*smooth(135,235,x))}
export function headTop(x:number,z:number){const edge=coastX(z),local=65+6*Math.sin(x*.014+.4)+3*Math.sin(z*.075+x*.017)+1.5*Math.sin(x*.13+z*.15),join=smooth(edge-12,edge+165,x);return landHeight(x,z)*(1-join)+local*join-1.2*(1-smooth(edge-18,edge+3,x))}
export function headCenter(x:number){return 5*Math.sin(x*.013)}
export function roofWear(x:number){return 8*Math.exp(-(((x-128)/72)**4))}
export function roofCut(x:number,y:number,z:number){const q=x+3*Math.sin(z*.07)+.06*(y-35);return Math.min(q-66,190-q,y-7)}
export function caveShape(x:number,y:number,z:number){return 1+.045*Math.sin(y*.22+z*.11)+.03*Math.sin(x*.19)}
export function stumpTop(x:number,z:number){
  return 9.6+1.65*Math.sin(x*.23+z*.13)+1.1*Math.sin(z*.51-x*.12)+.1*(x-207)
}
export function stackWear(x:number,y:number,e:number){
  const base=1-smooth(3,15,Math.abs(y-4))
  // The exposed edges of the crown weather unevenly while wave attack
  // concentrates near water level. Leave a shoulder above the basal notch.
  const crown=smooth(24,62,y)*(8+2.1*Math.sin(x*.6+y*.24)+1.3*Math.sin(x*.13-y*.6))
  return smooth(184,203,x)*smooth(1.18,STACK_FAILURE,e)*(1.6+base*5.2+crown)
}
export function stackCut(x:number,y:number,z:number){return Math.min(x-170,y-stumpTop(x,z))}

/** Positive means intact rock. The subtraction is a real cavity entering
 * from both sides of one fractured headland, not a surface decal. */
export function rockField(x:number,y:number,z:number,e:number,removeRoof=true){
  const width=headWidth(x),center=headCenter(x)
  const notch=(1+Math.min(e,1)*4)*Math.exp(-(((y-2.3)/4.8)**2))
  const rough=1.25*Math.sin(x*.21+y*.29)*Math.sin(z*.19)+.65*Math.sin(z*.63+y*.52)
  const top=headTop(x,z)
  const wear=roofWear(x)*smooth(.45,COLLAPSE,e)
  let solid=Math.min(x+420,224-x,top-y-wear,y+23,width-Math.abs(z-center)-notch+rough)
  solid=Math.min(solid,(224-x)*.8+5-Math.abs(z-center)*.45)
  if(e>.035){
    const growth=Math.min(e,COLLAPSE),rx=12+growth*47,ry=3+growth*43
    const ellipse=(caveShape(x,y,z)-((x-128-3*Math.sin(z*.05))/rx)**2-((y-3)/ry)**2)*Math.min(rx,ry)*.5
    const inner=headWidth(128)*(1-growth/.69)
    const entrance=Math.abs(z-headCenter(x))-inner
    solid=Math.min(solid,-Math.min(ellipse,entrance))
  }
  if(removeRoof&&e>=COLLAPSE){
    const cut=roofCut(x,y,z)
    solid=Math.min(solid,-cut)
    if(x>170){
      solid-=stackWear(x,y,e)
      if(e>=STACK_FAILURE)solid=Math.min(solid,-stackCut(x,y,z))
    }
  }
  return solid
}

export function stateAt(progress:number,c:Conditions,focus:Focus='headland'){
  const e=dose(progress,c)
  if(c.waves===0)return {number:'01',title:'静水中的初始岩岸',text:'静水条件下，本模型没有海浪侵蚀。现实海岸仍可能发生风化等变化。'}
  if(focus==='cliff'){
    if(e<.12)return {number:'01',title:'海浪冲击崖脚',text:'海浪在崖脚反复冲击，挟带的砂砾磨蚀岩面。先观察海水接触岩壁的位置。'}
    if(e<CLIFF_FAILURE)return {number:'02',title:'崖脚被掏蚀',text:'海浪集中冲刷崖脚，凹槽加深。上部岩体向海突出，失去部分支撑，崖顶裂隙逐渐张开。'}
    if(e<CLIFF_SETTLED)return {number:'03',title:'崖壁失稳，岩块崩落',text:'被掏空的崖壁沿裂隙分离，向海倾倒，露出后方的新崖面。观察岩块从崖顶落到崖前岩台的过程。'}
    return {number:'04',title:'海崖后退，平台扩展',text:'崩塌后，崖线向陆地一侧退缩。海浪继续磨蚀、搬走碎屑。打开原始岸线，再退潮观察崖前缓倾的海蚀平台。'}
  }
  if(e<.12)return {number:'01',title:'海浪侵蚀岩岸',text:'先找岬角上的薄弱裂隙，再看黄褐色颗粒随浪靠近岩壁、随回流离开。波浪冲击和挟带砂砾的磨蚀逐渐扩大薄弱部位；颗粒作了放大示意。'}
  if(e<.69)return {number:'02',title:'海蚀洞向内发展',text:'岬角两侧的洞穴沿薄弱带向内扩大。洞穴仍未贯通，转到侧面观察洞口与内壁。'}
  if(e<COLLAPSE)return {number:'03',title:'洞穴贯通，形成拱桥',text:'这个岬角的两侧洞穴已经连通。拱顶仍连接两侧岩体，下方可看到穿过洞口的海面。'}
  if(e<ARCH_SETTLED)return {number:'04',title:'拱顶失稳崩塌',text:'失去支撑的拱顶沿裂隙破裂、下坠。岩块落入海中，留下与岸体分离的海蚀柱。'}
  if(e<STACK_FAILURE)return {number:'05',title:'海蚀柱的柱基被掏蚀',text:'原来岬角的外端成为独立的海蚀柱。海浪继续冲击柱基，临近海面的部分逐渐变细。'}
  if(e<STACK_SETTLED)return {number:'06',title:'柱身失稳崩落',text:'柱基受侵蚀后，岩体沿裂隙破裂，柱身向两侧倾倒。留意仍连接海床的基部。'}
  return {number:'07',title:'低矮残柱与残礁',text:'原来高耸的海蚀柱只剩低矮的基部，形成残礁。周围散落的是崩落岩块，两者来源不同。'}
}
export function metrics(progress:number,c:Conditions){
  const e=dose(progress,c),stump=e>=STACK_SETTLED,stack=e>=COLLAPSE&&e<STACK_FAILURE,arch=e>=.69&&e<COLLAPSE
  const form=stump?'低矮残礁':e>=STACK_FAILURE?'柱身崩落':e>=ARCH_SETTLED?'形成海蚀柱':stack?'拱顶崩塌':arch?'已贯通':'未贯通'
  return {retreat:coastX(-270)-coastX(-270,e),cavity:clamp(e/.69)*100,arch,stack,stump,form}
}
export function describe(c:Conditions){return `${WAVE_NAMES[c.waves]} · 抗蚀性${ROCK_NAMES[c.resistance]} · 裂隙${JOINT_NAMES[c.joints]}`}
export const SOURCES = [
  {label:'上海高中《地理·选择性必修1》 第42页：侵蚀作用',url:'https://r1-ndr.ykt.cbern.com.cn/edu_product/esp/assets/416cedfa-fac4-439e-a69c-e74404cf92f2.pkg/pdf.pdf'},
  {label:'美国国家公园管理局：岩岸地貌',url:'https://www.nps.gov/articles/rocky-coast-landforms.htm'},
  {label:'美国国家公园管理局：海蚀洞、拱桥与海蚀柱',url:'https://www.nps.gov/subjects/caves/sea-or-littoral-caves.htm'},
  {label:'英国地质学会：海崖后退与潮间带海蚀平台',url:'https://www.geolsoc.org.uk/ks3/gsl/education/resources/rockcycle/page3729.html'},
  {label:'利物浦大学 GeoHub：海蚀柱与残柱',url:'https://geohubliverpool.org.uk/rcw/coasts.htm'},
]
export const QUESTIONS = [
  {q:'残礁就是倒下来的岩块吗？',a:'这里标注的残礁是海蚀柱崩塌后仍与基岩相连的低矮残柱。它可以继续受到海浪侵蚀，部分礁体在高潮时会被淹没。'},
  {q:'退潮会形成海蚀平台吗？',a:'退潮使原先被海水覆盖的岩面显露。海蚀平台主要是海浪长期侵蚀、海崖后退后留下的缓倾岩面；一次退潮不会立即形成平台。本课件切换潮位时保持演变进度和岩岸形态不变。'},
  {q:'海蚀柱是海水堆出来的吗？',a:'不是。它是原先与陆地相连的岩体，在周围较薄弱部分被侵蚀、拱顶崩塌之后留下的残余。'},
  {q:'所有海岸都依次形成洞穴、拱桥和海蚀柱吗？',a:'不一定。这条路径需要合适的岬角形态、岩性和裂隙。本课件选取一个典型岬角；海蚀崖也可以在没有拱桥的情况下持续后退。'},
  {q:'怎样判断浪高的影响？',a:'先保留默认条件，保持岩石抗蚀性和裂隙不变，只调整浪高。比较同一演变进度下洞穴是否贯通，以及示意岸线后退的差别。'},
  {q:'崩塌和海浪侵蚀是一回事吗？',a:'不是。海浪冲击与磨蚀会削弱崖脚或洞壁，风化与裂隙也会降低稳定性；失稳岩体在重力作用下崩落。'},
]
