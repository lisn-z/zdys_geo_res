import { clamp, smooth } from '@/components/common/landform-lab/math'

export type Mode = 'fold' | 'normal' | 'reverse' | 'strike' | 'horst' | 'graben'
export type View = 'cut' | 'straight' | 'land' | 'top'
export interface State {
  mode: Mode
  c: number
  e: number
  slip: number
  dip: number
  p: number
  labels: boolean
  force: boolean
  spin: boolean
  playing: boolean
  highlight: number
  trace: boolean
  quiz: boolean
}
export const views = [
  ['cut','立体剖面','section'],['straight','正视岩层','eye'],['land','山地全景','walk'],['top','俯视地表','top'],
] as const
export const modes = {
  fold:   ['褶皱','水平挤压','在持续挤压下，具有一定塑性的岩层弯曲变形。沿着同一条浅色岩层看，可以一直追踪到另一侧。'],
  normal: ['正断层','水平拉张','右侧岩块位于倾斜断层面上方，称为上盘。追踪同一标志层，上盘沿断层面相对下移。'],
  reverse:['逆断层','水平挤压','右侧仍是上盘。受挤压后，上盘沿断层面相对上移，向左推覆到下盘上方。'],
  strike: ['平移断层','水平剪切','俯视横穿断层的道路。两侧岩块沿断层走向水平错动，原本相连的路段分开了。'],
  horst:  ['地垒','水平拉张','两侧岩块沿向外倾斜的正断层相对下降。中间岩块相对隆起，形成地垒。'],
  graben: ['地堑','水平拉张','两条正断层向中间倾斜。中间岩块相对下降，形成地堑。注意比较同一岩层的高度。'],
} as const
export const layers = [
  {name:'细砂岩', color:'#edba74', base:4, text:'这一组沉积岩中最年轻的一层。强烈侵蚀后，只在部分地段保留。'},
  {name:'泥岩', color:'#ae6351', base:0, text:'上覆细砂岩，下伏灰岩。地表出露的岩层随侵蚀深度而变。'},
  {name:'灰岩', color:'#81a6ae', base:-5, text:'灰岩上覆泥岩，下伏砂岩。观察差异侵蚀后，灰岩在背斜核部是否还保留。'},
  {name:'砂岩', color:'#e6a765', base:-12, text:'紧贴浅色标志层之上的砂岩，适合比较褶皱两翼的倾向。'},
  {name:'石英砂岩', color:'#ffe6ae', base:-14.2, text:'浅色标志层。沿着它追踪，判断岩层是连续弯曲，还是发生了错断。'},
  {name:'页岩',color:'#736078',base:-20,text:'紧邻标志层下方，比标志层形成得早，仍会随构造运动变形。'},
  {name:'砾岩',color:'#865746',base:-Infinity,text:'本模型最老的岩层，位于剖面深部。颜色只用于区分岩层。'},
] as const
export const chapters = [
  ['水平岩层','沉积岩层近水平','本例岩层没有倒转，下部较老、上部较新。点击剖面，找一找夹在两层岩石之间的浅色标志层。'],
  ['平缓褶皱','两侧相向挤压','受力后，岩层逐渐弯曲，水平距离缩短。追踪浅色标志层，寻找向上拱起和向下弯曲的部位。'],
  ['褶皱成形','背斜成山，向斜成谷','在这组未倒转的岩层中，左侧上拱形成背斜，右侧下弯形成向斜。此时地表和岩层的起伏大致一致。'],
  ['差异侵蚀','背斜顶部剥蚀较快','本例背斜顶部裂隙较多，更易受风化和侵蚀。向斜处地层保留较多。观察两处地表削低的程度。'],
  ['地形倒置','背斜成谷，向斜成山','长期差异侵蚀使左侧背斜成为河谷，右侧向斜反而成为山岭。岩层弯曲方向保持不变。地形倒置只在部分地区发生。'],
] as const
export const faultSteps = ['完整岩层','受力破裂','相对错动','观察结果']
export const foldStops = [0,.26,.56,.76,1]
export const faultStops = [0,.205,.55,1]
export const questions = [
  {mode:'fold',p:1,view:'straight',ask:'A 处现在是谷地，地下是什么构造？',answers:['背斜','向斜','地堑'],correct:0,why:'A 下方浅色标志层连续上拱。这里的背斜顶部受侵蚀，形成谷地。'},
  {mode:'fold',p:1,view:'cut',ask:'B 处山岭为什么能保留下来？',answers:['岩层在这里上拱','这里被断层抬高','此处侵蚀较弱'],correct:2,why:'B 下方岩层连续下弯，构造上属于向斜。这里地表被削低得较少，相对成为山岭。'},
  {mode:'normal',p:1,view:'straight',ask:'沿浅色标志层对比，右侧上盘如何移动？',answers:['相对上移','相对下移','仅水平移动'],correct:1,why:'右侧岩块位于倾斜断层面上方，同一标志层在右侧更低，符合正断层的特征。'},
  {mode:'reverse',p:1,view:'straight',ask:'右侧岩块沿断层面上移，对应哪种构造？',answers:['正断层','平移断层','逆断层'],correct:2,why:'右侧上盘的浅色标志层比左侧高，是逆断层。应比较同一岩层，不能只凭坡面陡缓。'},
  {mode:'graben',p:1,view:'cut',ask:'两条断层之间的岩块形成了什么构造？',answers:['地堑','地垒','向斜'],correct:0,why:'两边都是正断层。中间的标志层相对较低，并且与两侧错开，表明这里是地堑。'},
  {mode:'strike',p:1,view:'top',ask:'哪条证据最能说明发生了平移错动？',answers:['山坡上长有树木','道路沿断层横向错开','地表有高低变化'],correct:1,why:'原本相连的道路沿断层走向水平错开，本例两侧没有明显的垂直位移。'},
  {mode:'horst',p:1,view:'straight',ask:'中间岩块较高，怎样判断它是地垒？',answers:['山顶覆盖植被','岩层连续向上拱起','两侧错断，中央标志层较高'],correct:2,why:'两侧都是正断层。中央岩块的标志层相对两侧更高，属于地垒。背斜的标志层则连续弯曲。'},
  {mode:'fold',p:1,view:'straight',ask:'A、B 正上方的地表，哪处出露的岩层更老？',answers:['A 处','B 处','两处一样老'],correct:0,why:'从浅色标志层向上数，A 处剥蚀到紧邻标志层的砂岩，B 处还保留更上方的细砂岩。本例地层未倒转，A 处出露的岩层更老。'},
] as const

// 剖面中部两处轴线的地形高差。山谷、河道、原地表线和讲解共用模型的剥蚀量。
export const foldAmplitude=5.55
export function stripping(bed:number,river:number){
  return 9.48+1.49*bed+.59*(1-smooth(.8,2.2,Math.abs(river)))
}
const removalDifference=stripping(foldAmplitude,0)-stripping(-foldAmplitude,24)
export function foldEvidence(s:State){
  // 正值为背斜处更高，负值为向斜处更高。接近等高时不标山谷。
  const relief=s.c*(2*foldAmplitude-s.e*removalDifference)
  const river=smooth(.14,.65,-relief)*smooth(.67,.75,s.e)
  const trace=s.mode==='fold'&&s.c*s.e>.035&&s.trace&&!s.quiz
  return {relief,river,trace,inverted:river>=.5}
}

// Slip is measured along the plane, not vertically. All lengths are in model units.
export function offsets(s:State) {
  const slip = 12 * s.slip
  const angle = s.dip * Math.PI / 180
  const sign = s.mode==='reverse' ? -1 : 1
  const dx = slip * Math.cos(angle) * sign
  const dy = -slip * Math.sin(angle) * sign
  if (s.mode==='horst'||s.mode==='graben') {
    const y = s.mode==='horst'?dy:-dy
    return [{dx:-dx,dy:y,dz:0},{dx:0,dy:0,dz:0},{dx,dy:y,dz:0}]
  }
  if (s.mode==='fold') return [{dx:0,dy:0,dz:0}]
  return [{dx:0,dy:0,dz:0},s.mode==='strike'?{dx:0,dy:0,dz:slip}:{dx,dy,dz:0}]
}
export function track(p:number) {
  return {p:clamp(p),c:clamp(p/.56),e:clamp((p-.56)/.44),slip:clamp((p-.22)/.78)}
}
export function rupture(s:State) {
  return s.mode==='fold'?0:smooth(.06,.21,s.p)
}
