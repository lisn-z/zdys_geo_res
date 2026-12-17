import { creekX, crossing, barZ, bed, height, linkX, offshoreZ, ramp, shore, spit, survey, type CoastState } from './coast'

export const topics = [
  {id:'beach', title:'沙滩', caption:'近岸的沙从哪里来', body:'近岸波浪推动砂粒上滩，回流水又把一部分带回海中。补给多于流失时，沙滩会逐渐加宽。'},
  {id:'spit', title:'沙嘴', caption:'一头连岸，一头伸向海中', body:'波浪斜向入射，砂粒随上冲和回流曲折前移。岸线转折处，沿岸输送的沙逐渐堆向湾口，远端仍与对岸分开。'},
  {id:'bar', title:'湾口沙坝', caption:'横在湾口的沙脊', body:'沙脊从岬角向对岸延伸，足够的泥沙可以使它横贯较窄的湾口。调小波浪入射角，观察沙脊的长度。'},
  {id:'lagoon', title:'潟湖', caption:'沙坝内侧留下浅水', body:'沙坝把原来的海湾与外海大部分隔开。潟湖也可以通过潮汐通道与外海交换水体。'},
  {id:'link', title:'连岛沙洲', caption:'岛后为什么会积沙', body:'波浪绕过小岛，背浪侧波能减弱，来自两侧的泥沙在岛与岸之间聚积。沙脊出水后把两者连接起来。'},
  {id:'flat', title:'泥滩与潮沟', caption:'退潮后，潮沟显露', body:'湾内水动力较弱，细泥容易沉降。潮水沿沟槽进出，低潮时露出宽阔的泥滩。试着切换潮位。'},
  {id:'gravel', title:'砾滩与滩肩', caption:'上冲的浪把砾石留在高滩', body:'这里有砾石补给。波浪把砂砾推上滩，水渗入砾石间，回流减弱。砾石在上冲末端堆积，形成微微隆起的滩肩。'},
  {id:'offshore', title:'离岸沙坝', caption:'沙滩外还有一道沙脊', body:'碎波带附近的砂粒堆成与岸线大致平行的沙坝。坝与滩之间水色较深，那里是沿岸槽。试着降低潮位找出坝顶。'},
] as const
export type Topic=typeof topics[number]['id']
export type View=Topic|'overview'|'top'|'waves'
// 每处选固定断面，整个重演过程中不移动剖面或改变纵向比例。
const cuts:Record<Topic,[number,number,number,number,string,string]>={
  beach:[-61,-6,-61,6,'陆侧','海侧'],
  gravel:[-72,-3,-72,5,'高滩','低滩'],
  offshore:[-61,-5,-61,18,'沙滩','外海'],
  spit:[-33,10,-33,26,'湾内','外海'],
  bar:[10,-5,10,18,'湾内','外海'],
  lagoon:[10,-5,10,18,'湾内','外海'],
  link:[35,10,51,10,'沙洲西侧','东侧'],
  flat:[-31,-4,-17,-4,'滩面西侧','东侧'],
}
export function cutAt(id:Topic,initial:CoastState){
  const [x,z,endX,endZ,left,right]=cuts[id]
  const samples=Array.from({length:101},(_,i)=>survey(x+(endX-x)*i/100,z+(endZ-z)*i/100))
  const floor=samples.map(a=>height(a,initial))
  const low=Math.min(-1.1,...floor)-.33, high=Math.max(1.6,...floor)+.25
  const y=(v:number)=>(62*(high-v)/(high-low)).toFixed(2)
  const area=(ys:number[])=>'M0 63 '+ys.map((v,i)=>'L'+i*2.8+' '+y(v)).join(' ')+'L280 63Z'
  const base=area(floor)
  return (s:CoastState)=>({
    left,right,base,water:y(s.tide),
    sediment:area(samples.map(a=>height(a,s))),
  })
}
export const steps = [
  {at:0, name:'来沙', title:'近岸有了泥沙补给', text:'沿岸有砂粒补给，外海的波浪向岸边推进。留意左侧开放海滩和右侧仍与陆地分离的小岛。', view:'overview'},
  {at:.12, name:'搬运', title:'砂粒怎样沿岸移动', text:'看金色砂粒的轨迹。波浪斜向上冲，回流水沿滩坡向下，反复运动让砂粒沿岸移动。', view:'waves'},
  {at:.32, name:'沙嘴', title:'沙嘴从岬角向海中伸展', text:'岸线在这里转向湾内，沿岸输来的沙继续在转折处堆积。注意沙嘴前端与对岸之间仍有水道。', view:'spit'},
  {at:.52, name:'沙坝', title:'另一处海湾逐渐收窄', text:'在中间较窄的湾口，沉积的沙脊逐渐延伸。可以对比左右两个海湾的宽度和出口。', view:'bar'},
  {at:.74, name:'潟湖', title:'观察沙坝内外的水面', text:'中间湾口的沙坝围出潟湖，左侧沙嘴仍只连着一端。两种地貌在不同位置同时发育。', view:'lagoon'},
  {at:.86, name:'连岛', title:'岛后的沙脊连起岛岸', text:'右侧岛屿遮挡波浪，泥沙在背浪侧沉积成连岛沙洲。再看左侧湾内，那里还在积累细泥。', view:'link'},
  {at:.975, name:'潮滩', title:'同一海岸，沉积各异', text:'从迎浪的沙滩到避浪的泥滩，沿岸各处的水动力不同。切换潮位，观察滩面和水道怎样变化。', view:'flat'},
] as const

// 标签和讲解按实测脊顶是否出水切换，低供沙时不宣称已经封湾或连岛。
const acrossMouth=crossing(-5,3,65,32,true)
const alongIsland=crossing(38,-4.5,29,77,false)
export function forms(s:CoastState){
  const bar=acrossMouth(s),link=alongIsland(s)
  const tongue=spit(Math.max(.1,s.tongue-.09))
  return {bar,link,tongue,spit:s.tongue>.29&&bed(...tongue,s)>s.tide,flat:bed(-21,-5,s)>s.tide}
}
export function interpretation(s:CoastState,view:View,flags:ReturnType<typeof forms>) {
  if(view==='gravel'&&s.gravel<.32)return ['砾石开始在高滩聚集','观察滩坡上部。波浪向岸推移砂砾，水渗进石缝，部分砾石留在上冲末端。']
  if(view==='offshore'){
    if(s.offshore<.22)return ['岸外的海床尚低','在碎波带附近，来回运动的砂粒逐渐沉降。留意剖面上海床隆起的位置。']
    if(bed(-61,offshoreZ(-61),s)>s.tide)return ['低潮露出沙坝','坝顶露出水面，岸边和沙坝之间仍留着一道水槽。涨潮后，沙坝又会隐入水下。']
    if(s.offshore<.84)return ['砂粒在水下堆积','浅色带下方的海床正在隆起。供沙较少时，即使低潮也可能见不到出露的坝顶。']
  }
  if(view==='waves'&&s.drift===0)return ['波浪正向入射','砂粒沿滩坡往返，本模型中沿岸净输沙趋近于零。改成斜向入射，再观察砂粒。']
  if(view==='spit'&&!flags.spit)return ['岬角外侧仍是浅水','目前还看不到明显伸出的沙嘴。增加来沙、让波浪斜向入射，再推动演变进度。']
  if((view==='bar'||view==='lagoon')&&!flags.bar)return ['湾口仍与外海相通','沙脊还没有连续露出水面。观察湾口的浅水带，再比较来沙量、波向和潮位。']
  if(view==='link'&&!flags.link)return ['小岛与陆地之间仍有水道','观察岛后浅水带。供沙不足、堆积时间较短或潮位较高时，沙脊可能没有完全出露。']
  if(view==='flat'&&!flags.flat&&s.tide<0)return ['低潮时这里仍有浅水','细泥尚未淤到低潮水面。增加来沙量或继续演变，观察潮沟两侧的滩面。']
  if(view==='flat'&&!flags.flat)return ['潮水覆盖了滩面','调到低潮观察细泥淤积的位置。潮位改变的是出露范围，海床形状保持不变。']
}
export const sites=(s:CoastState,f= forms(s))=>[
  {id:'beach',name:'沙滩',x:-60,z:shore(-60)+.4},
  {id:'spit',name:f.spit?'沙嘴':'岬角',x:-47+(f.tongue[0]+47)*ramp(.09,.29,s.tongue),z:9+(f.tongue[1]-9)*ramp(.09,.29,s.tongue)},
  {id:'bar',name:f.bar?'湾口沙坝':bed(10,barZ(10),s)>s.tide?'沙脊':'湾口',x:10,z:barZ(10)},
  {id:'lagoon',name:f.bar?'潟湖':'海湾',x:11,z:-6},
  {id:'link',name:f.link?'连岛沙洲':'岛后浅水',x:linkX(10),z:10},
  {id:'flat',name:f.flat?'泥滩':'避浪浅湾',x:-21,z:-5},
  {id:'flat',name:'潮沟',x:creekX(-2),z:-2},
  {id:'gravel',name:s.gravel>.32?'砾滩':'砂砾补给',x:-72,z:shore(-72)-.45},
  {id:'gravel',name:'滩肩',x:-70,z:shore(-70)-.39},
  {id:'offshore',name:s.offshore<.22?'碎波带':'离岸沙坝',x:-61,z:offshoreZ(-61)},
  {id:'offshore',name:'沿岸槽',x:-64,z:shore(-64)+7.15},
] as const
