// 教材图 5-20 给出长白山北坡的区间。天山与理想山的界限只作课堂示意。
export type Kind='tian'|'bai'|'lab'
export type Side=1|-1 // 北在 +Z，南在 -Z
export type Cover='desert'|'steppe'|'mixed'|'conifer'|'birch'|'meadow'|'tundra'|'rock'|'snow'
export type Setting={kind:Kind,side:Side,latitude:number,peak:number}
export type Belt={low:number,high:number,cover:Cover,name:string,color:string}
export type Profile={bands:Belt[],foot:number,top:number,side:Side,name:string,snow:number|null}
export const initial=():Setting=>({kind:'tian',side:1,latitude:40,peak:5100})
export const mountains=['天山','长白山','理想山地']
export const kinds:Kind[]=['tian','bai','lab']
export const latitudes=[25,40,55]
export const peaks=[2400,3600,5100]
// 吉林省地方志《游遍吉林·白山市》给出天池水面海拔 2189.1 m。
export const tianchiAltitude=2189.1
export const paint:Record<Cover,string>={
  desert:'#d3a064',steppe:'#aeb85d',mixed:'#59964d',conifer:'#25715f',
  birch:'#8caa4a',meadow:'#99c873',tundra:'#af925d',rock:'#8a94a4',snow:'#daeffc'
}
export const fieldNotes:Record<Cover,string>={
  desert:'降水少，蒸发强，耐旱的矮灌木零星分布。观察山坡上绿色逐渐连成片的位置。',
  steppe:'草本植物成片出现，水分仍限制高大乔木生长。沿坡向上寻找森林下界。',
  mixed:'水热条件适合乔木生长。观察树冠的形状、颜色和疏密怎样随海拔改变。',
  conifer:'较冷凉的山坡上，针叶树占优势。尖塔形树冠连成深绿色的林带。',
  birch:'接近林线，气温低、风力强。岳桦树干低矮弯曲。再往上，低矮灌木和草本植物逐渐占优势。',
  meadow:'温度较低，生长季短，低矮草本植物占优势。向下看看森林能长到多高。',
  tundra:'山顶寒冷多风，生长季很短。矮灌木、苔藓和地衣能在林线以上生长。',
  rock:'低温和短暂的生长季限制植被，岩屑裸露。局地雪斑不能直接用来确定雪线。',
  snow:'多年积雪和冰川分布在高处，陡崖仍会露出岩石。比较两坡常年积雪下界的高度。'
}
type Start=[number,Cover,string]
export function profile(s:Setting):Profile{
  const north=s.side===1
  let steps:Start[], top:number, name:string
  if(s.kind==='bai'){
    name='长白山北坡'
    top=2700
    steps=[
      [300,'mixed','温带落叶阔叶林带'],[500,'mixed','寒温带针阔混交林带'],
      [1100,'conifer','亚寒带针叶林带'],[1700,'birch','高山岳桦矮曲林带'],[2100,'tundra','山地苔原带']
    ]
  }else if(s.kind==='tian'){
    top=5100
    name=north?'天山北坡':'天山南坡'
    steps=north?[
      [800,'desert','温带荒漠带'],[1200,'steppe','山地草原带'],[1700,'conifer','山地针叶林带'],
      [2800,'meadow','高山草甸带'],[3400,'rock','高山寒漠带'],[3900,'snow','积雪冰川带']
    ]:[
      [800,'desert','温带荒漠带'],[2200,'steppe','山地草原带'],[3100,'meadow','高山草甸带'],
      [3700,'rock','高山寒漠带'],[4400,'snow','积雪冰川带']
    ]
  }else{
    top=s.peak
    name='北纬 '+s.latitude+'° · '+(north?'阴坡':'阳坡')
    // 控制其他因素：北半球中低纬至中高纬、两坡水分充足。这里的阈值不是实测线性定律。
    const offset=(40-s.latitude)*70+(north?0:200)
    steps=[
      [-2100,'mixed','常绿阔叶林带'],[offset+200,'mixed','落叶阔叶林带'],
      [offset+1450,'conifer','山地针叶林带'],[offset+2450,'meadow','高山草甸带'],
      [offset+3050,'rock','高山寒漠带'],[offset+3800,'snow','积雪冰川带']
    ]
    steps=steps.filter((_,i)=>!steps[i+1]||steps[i+1]![0]>500)
    steps[0]![0]=500
  }
  const bands=steps.filter(([low])=>low<top).map(([low,cover,title],i)=>({
    low,high:Math.min(steps[i+1]?.[0]??top,top),cover,name:title,
    color:title.includes('常绿')?'#217c4f':title.includes('落叶')?'#81ac49':paint[cover]
  }))
  return {top,foot:bands[0]!.low,bands,name,side:s.kind==='bai'?1:s.side,
    snow:bands.find(b=>b.cover==='snow')?.low??null}
}
export const locate=(p:Profile,alt:number)=>p.bands.find(b=>alt<b.high)??p.bands[p.bands.length-1]!
export const middle=(b:Belt)=>Math.round((b.low+b.high)/2)
export const fraction=(p:Profile,a:number)=>(a-p.foot)/(p.top-p.foot)
export const otherSide=(s:Setting):Setting=>s.kind==='bai'?{...s,kind:'tian',side:1}:{...s,side:s.side===1?-1:1}
export const spanText=(b:Belt)=>b.low+'–'+b.high+' m'
export function note(s:Setting,b:Belt){
  if(s.kind==='bai'&&b.low===300)return '长白山山麓较湿润，落叶阔叶林占优势。与纬度相近的天山相比，山麓景观为什么不同？'
  if(s.kind==='bai'&&b.low===500)return '阔叶树和针叶树在这里混生。继续上行，留意树冠由圆阔变为尖塔形的变化。'
  if(s.kind==='tian'&&s.side===-1&&b.cover==='steppe')return '这条南坡剖面较干，山地草原直接过渡到高山草甸。与北坡同海拔的景观比较。'
  if(s.kind==='lab'&&b.cover==='mixed')return b.name.startsWith('常绿')?
    '这里温暖湿润，常绿阔叶树占优势。提高纬度，观察山麓的植被有什么变化。':
    '冬季较冷，许多阔叶树在秋冬季落叶。图中展示的是生长季的景观。'
  if(s.kind==='lab'&&b.cover==='snow')return '模型中两坡水分均充足。阳坡得到的太阳辐射较多，积雪更易消融。比较两坡的雪线高度。'
  if(s.kind==='lab'&&b.cover==='conifer'&&s.peak===b.high)return '这里以针叶树为主。山顶还不够高，看不到完整的林带上界。试试增加山高。'
  if(s.kind==='lab'&&b.cover==='meadow'&&s.peak===b.high)return '山顶气温较低，低矮草本植物占优势。这座山没有达到雪线。增加山高，观察山顶的变化。'
  if(s.kind==='tian'&&b.cover==='conifer')return '西风带来的水汽在北坡抬升，山地降水增多，蒸发也较弱。这里能看到成片的雪岭云杉。'
  if(s.kind==='tian'&&s.side===-1&&b.cover==='snow')return '南坡较干，日照较强。比较这条剖面和北坡的雪线，思考积雪补给与消融的差异。'
  if(s.kind==='tian'&&s.side===-1&&b.cover==='meadow')return '这里比山麓凉，蒸发较弱，草本植物生长较密。向下可见较干旱的山地草原。'
  if(s.kind==='tian'&&b.cover==='snow')return '这条北坡剖面积雪补给较多，日照较弱，雪线较低。冰川会向山下流动，冰舌可伸到雪线以下。'
  return fieldNotes[b.cover]
}
export const investigations=[
  {title:'同高，景观相同吗？',question:'图中天山北坡海拔 2400 m 处有大片云杉。南坡同一海拔更可能见到什么？',
    setting:{...initial()},alt:2400,answers:['针叶林','山地草原','常年积雪'],correct:1,
    why:'这段北坡降水较多，蒸发较弱，适合云杉成林。南坡同高处较干，草原占优势。'},
  {title:'同高处为何不同？',question:'图中天山北坡海拔 900 m 处是荒漠。纬度相近的长白山北坡同高处呢？',
    setting:{...initial()},alt:900,answers:['针阔混交林','温带荒漠','高山草甸'],correct:0,
    why:'长白山比深居内陆的天山湿润。长白山北坡 900 m 处是针阔混交林，其下方的落叶阔叶林才是基带。'},
  {title:'山顶一定有积雪冰川带吗？',question:'在北纬 40° 的阴坡，把山顶海拔从 5100 m 降到 3600 m。积雪冰川带会怎样？',
    setting:{...initial(),kind:'lab' as const},alt:4500,answers:['向下扩展','位置不变','不再出现'],correct:2,
    why:'这组条件下，模拟雪线约为 3800 m。山顶低于雪线，冬季仍可能有季节性积雪。'},
  {title:'纬度升高，林线怎样变？',question:'保持山高、坡向和水分条件不变，从北纬 25° 移到 55°，针叶林带的上界怎样变？',
    setting:{...initial(),kind:'lab' as const,latitude:25},alt:2400,answers:['升高','降低','不变'],correct:1,
    why:'在这个模型中，纬度升高，同一海拔的气温降低。针叶林带的上界也随之降低。'}
]
