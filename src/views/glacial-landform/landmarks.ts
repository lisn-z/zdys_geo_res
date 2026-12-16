import {bedPair,bedHeight,iceHeight,center,cirques,SOURCE,TARN,MORAINE_LAKE,moraineLakeFill,moraineLakeLevel,ROCHE,HANGING,tarnFill,tarnLevel,front,SECTION_Z,type State} from './model'
import {medialMoraine,medialX} from './moraine'
export type LandmarkId='cirque'|'horn'|'arete'|'valley'|'hanging'|'tarn'|'moraineLake'|'roche'|'striations'|'lateral'|'terminal'|'medial'|'front'
export interface Landmark {id:LandmarkId;name:string;cue?:string;point:[number,number,number];description:string}
// Track the actual surviving summit as erosion changes it, rather than pinning
// a label to a coordinate which may become a cliff face in a later stage.
const summitCandidates:Array<{x:number;z:number;bed:[number,number,number]}>=[]
for(let x=280;x<=930;x+=15)for(let z=-4400;z<=-3810;z+=15)summitCandidates.push({x,z,bed:bedPair(x,z)})
function summit(s:State):[number,number,number]{
  let highest:[number,number,number]=[0,-Infinity,0]
  for(const c of summitCandidates){const y=c.bed[0]+(c.bed[1]-c.bed[0])*s.erosion+c.bed[2]*s.deposit;if(y>highest[1])highest=[c.x,y,c.z]}
  highest[1]+=7;return highest
}
export function ridgePoint(z:number,s:State):[number,number,number]{
  let x=300,y=-Infinity
  for(let a=300;a<=850;a+=10){const h=bedHeight(a,z,s);if(h>y){x=a;y=h}}
  return [x,y+8,z]
}
export const isErosionLandmark=(id:LandmarkId)=>['cirque','horn','arete','valley','hanging','tarn','roche','striations'].includes(id)
/** Outline the landform as an area, not a point on one arbitrary rock wall. */
export function cirqueOutline(s:State,index=0):Array<[number,number,number]>{
  const c=cirques[index]!,points:Array<[number,number,number]>=[]
  for(let j=0;j<=90;j++){
    const a=(-.18+1.36*j/90)*Math.PI,x=c.x+Math.cos(a)*c.rx*.92,z=c.z-Math.sin(a)*c.rz*.92
    points.push([x,iceHeight(x,z,s)+10,z])
  }
  if(index===0){
    const left=points[points.length-1]!,right=points[0]!
    for(let j=1;j<=36;j++){
      const t=j/36,x=left[0]+(right[0]-left[0])*t,z=left[2]+Math.sin(Math.PI*t)*205
      points.push([x,iceHeight(x,z,s)+10,z])
    }
  }
  return points
}
export function surfaceFront(s:State) {
  let z=-3400
  for(let at=-3400;at<=front(s.ice);at+=20)if(iceHeight(center(at),at,s)-bedHeight(center(at),at,s)>3)z=at
  return z
}
export function landmarksAt(s:State,physical:State=s):Landmark[] {
  function point(x:number,z:number):[number,number,number]{return [x,iceHeight(x,z,s)+7,z]}
  const tip=surfaceFront(s),items:Landmark[]=[
    {id:'cirque',name:s.erosion<.18?'积雪洼地':'冰斗',cue:'看凹盆、岩坎',point:s.erosion<.18?point(SOURCE.x,SOURCE.z):[TARN.x,Math.max(iceHeight(TARN.x,TARN.z,s),tarnFill(physical)>0?tarnLevel(physical):0)+30,TARN.z],description:s.erosion<.18?'雪先在山谷源头的洼地积聚，逐渐压实。注意积雪有平缓的上表面，陡壁仍露出岩石。':'轮廓标示整片围椅状凹地：包括陡峭后壁、两侧斗壁和低凹斗底，出口常有岩坎。冰斗不是某一块岩壁，也不等同于湖泊；斗底退冰后可以积水，上方仍可保留冰雪。'},
  ]
  if(s.erosion>.28)items.push(
    {id:'arete',name:'刃脊',cue:'看窄脊',point:ridgePoint(-3500,s),description:'沿着标出的脊线看，两侧各有一个冰斗。两侧侵蚀使分隔它们的山脊变窄，留下刀刃状的长脊。'},
    {id:'horn',name:'角峰',cue:'看尖峰',point:summit(s),description:'从高处看三个冰斗的分布：它们从不同方向侵蚀山体，中间残留一个有陡峭侧面的尖峰。与刃脊相比，角峰是一个峰顶。'},
    {id:'hanging',name:'悬谷',cue:'比主、支谷高差',point:point(HANGING.x,HANGING.z),description:'支冰川较小，侵蚀较浅；主冰川把主谷挖得更深。冰退后，支谷谷底悬在主谷之上，谷口留下陡坎。这里比较的是谷底高差，不是冰面高差。'},
    {id:'roche',name:'羊背石',cue:'迎冰缓、背冰陡',point:point(ROCHE.x,ROCHE.z-70),description:'这是与谷底相连的基岩凸起。冰流从上游的缓坡越过：迎冰面受磨蚀而圆滑，背冰面受拔蚀而陡峭。观察两个坡面的不对称形状。'},
    {id:'striations',name:'冰川擦痕',cue:'近看基岩刻痕',point:point(ROCHE.x,ROCHE.z-145),description:'冰底夹带的岩屑在基岩上刮擦，留下近于平行的细沟。这里的擦痕沿原冰流方向延伸，属于岩面痕迹，与冰面上的裂隙不同。'},
  )
  if(tarnFill(physical)>.05&&iceHeight(TARN.x,TARN.z+170,physical)<tarnLevel(physical)-1)items.push({id:'tarn',name:'冰斗湖',cue:'看岩坎内积水',point:[TARN.x,tarnLevel(physical)+8,TARN.z+170],description:'冰川退缩，露出的冰斗凹盆开始蓄水，湖面逐渐扩展；上游残冰和坡面积雪可以与湖泊同时存在，并不需要雪全部融化。这里由基岩岩坎蓄水，不是终碛垄堵成的冰碛湖。'})
  if(moraineLakeFill(physical)>.03){const z=1370,x=center(z),level=moraineLakeLevel(physical);if(iceHeight(x,z,physical)<level-1)items.push({id:'moraineLake',name:'冰碛湖',cue:'终碛垄内侧积水',point:[x,level+7,z],description:'冰川退缩后，原末端与终碛垄之间露出洼地。融水被有阻水能力的终碛垄拦蓄，逐渐积水成湖；冰舌尚未完全消失时也可成湖。这里与上游由基岩岩坎蓄水的冰斗湖分开观察。'})}
  if(s.ice>.15)items.push({id:'front',name:'冰川末端',point:point(center(tip-35),tip-35),description:'末端位置取决于冰体流入与消融的共同影响；后退并不表示冰体倒着流。'})
  if(s.erosion>.2)items.push({id:'valley',name:'U 形谷',cue:'看宽底、陡壁',point:point(center(650),650),description:'看横剖面：原先狭窄的 V 形谷底被拓宽、加深，两侧谷壁变陡。虚线是侵蚀前的谷底，实线是现在的谷底。'})
  if(s.deposit>.45)items.push(
    {id:'lateral',name:'侧碛',cue:'沿谷侧的碎屑垄',point:point(center(500)+345,500),description:'冰川两侧留下的长条状碎屑堆积垄，泥沙与大小岩块混杂。它沿原冰川边缘延伸，与坚硬的基岩山脊不同。'},
    {id:'terminal',name:'终碛',cue:'末端弧形堆积',point:point(center(1590)-105,1561),description:'冰川曾到达或停留的末端附近，岩屑堆成弧形垄。观察它横跨谷底的方向，并与两侧纵向延伸的侧碛比较。'},
  )
  const medial=medialMoraine(s)
  if(medial.labelZ!==null)items.push({id:'medial',name:'中碛',point:point(medialX(medial.labelZ),medial.labelZ),description:'两支冰川汇合后，相邻的侧碛连成冰面上的碎屑带，并随冰体向下游搬运。它是岩屑，不是刻在冰面上的痕迹。'})
  return items
}
export function landmarkView(l:Landmark,s:State) {
  const [x,y,z]=l.point
  const offsets:Record<LandmarkId,[number,number,number]>={cirque:[150,1900,2350],horn:[1850,4400,2300],arete:[1050,2850,2150],valley:[650,620,1000],hanging:[1300,1150,1100],tarn:[400,1020,1250],moraineLake:[510,570,950],roche:[650,330,320],striations:[210,190,215],lateral:[380,230,480],terminal:[430,340,700],medial:[360,390,640],front:[350,220,570]}
  const o=offsets[l.id],position:[number,number,number]=[x+o[0],y+o[1],z+o[2]]
  position[1]=Math.max(position[1],iceHeight(position[0],position[2],s)+110)
  const target:[number,number,number]=[...l.point]
  if(l.id==='cirque'){
    const floor=bedHeight(TARN.x,TARN.z,s)
    target.splice(0,3,TARN.x,floor+460,TARN.z-130)
    position.splice(0,3,TARN.x+150,floor+2100,TARN.z+2350)
  }
  if(l.id==='arete'){target[1]+=200;target[2]-=200}
  if(l.id==='horn'){target[1]-=600;target[2]+=100}
  if(l.id==='hanging'){
    target[0]=(x+center(HANGING.mainZ))/2
    target[1]=(y+bedHeight(center(HANGING.mainZ),HANGING.mainZ,s))/2+35
    target[2]=(z+HANGING.mainZ)/2
  }
  return {position,target}
}
export function guideMarkers(s:State,id:LandmarkId|null,section=false,physical:State=s):Array<{id:string;name:string;point:[number,number,number]}> {
  const p=(x:number,z:number):[number,number,number]=>[x,bedHeight(x,z,s)+10,z]
  if(section)return [{id:'guide-0',name:'宽阔谷底',point:p(center(SECTION_Z),SECTION_Z)},{id:'guide-1',name:'陡峭谷壁',point:p(center(SECTION_Z)+670,SECTION_Z)}]
  if(id==='cirque'){
    const open=tarnFill(physical)>.05&&iceHeight(TARN.x,TARN.z+170,physical)<tarnLevel(physical)-1
    const covered=iceHeight(TARN.x,TARN.z,s)>bedHeight(TARN.x,TARN.z,s)+2
    return [{id:'guide-0',name:'陡峭后壁',point:p(SOURCE.x,SOURCE.z-SOURCE.rz*.88)},{id:'guide-1',name:open?'凹盆积水':covered?'斗底（冰下）':'低凹斗底',point:open?[TARN.x,tarnLevel(physical)+10,TARN.z+170]:[TARN.x,iceHeight(TARN.x,TARN.z,s)+10,TARN.z]},{id:'guide-2',name:'出口岩坎',point:p(center(-2740),-2740)}]
  }
  if(id==='arete')return [0,1].map((n)=>({id:`guide-${n}`,name:n===0?'一侧冰斗':'另一侧冰斗',point:p(cirques[n]!.x,cirques[n]!.z)}))
  if(id==='horn')return [0,1,3].map((n,i)=>({id:`guide-${i}`,name:`冰斗${['①','②','③'][i]}`,point:p(cirques[n]!.x,cirques[n]!.z)}))
  if(id==='hanging')return [{id:'guide-0',name:'支谷谷底较高',point:p(HANGING.x-90,HANGING.z-85)},{id:'guide-1',name:'谷口陡坎',point:p(HANGING.x+140,HANGING.z+140)},{id:'guide-2',name:'主谷谷底较低',point:p(center(HANGING.mainZ),HANGING.mainZ)}]
  if(id==='roche'||id==='striations')return [{id:'guide-0',name:'迎冰面 · 磨蚀',point:p(ROCHE.x,ROCHE.z-175)},{id:'guide-1',name:'背冰面 · 拔蚀',point:p(ROCHE.x,ROCHE.z+48)},{id:'guide-2',name:'原冰流向下游',point:p(ROCHE.x+135,ROCHE.z+145)}]
  if(id==='moraineLake')return [{id:'guide-0',name:'终碛垄 · 拦蓄融水',point:p(center(1590),1590)},{id:'guide-1',name:'垄内低洼谷底',point:[MORAINE_LAKE.x,moraineLakeLevel(physical)+8,1260]},{id:'guide-2',name:'冰川退缩方向',point:p(center(900),900)}]
  if(id==='tarn'){
    const parts=[{id:'guide-0',name:'凹盆岸缘',point:p(center(-3020)-290,-3020)},{id:'guide-1',name:'基岩岩坎',point:p(center(-2740),-2740)}]
    const z=-3600,x=TARN.x,y=iceHeight(x,z,s)
    if(y>bedHeight(x,z,s)+5)parts.push({id:'guide-2',name:'上游残冰',point:[x,y+8,z]})
    return parts
  }
  return []
}
export function flightArc(from:[number,number,number],to:[number,number,number],s:State,section=false) {
  let arc=80
  for(let i=1;i<60;i++) {const t=i/60,x=from[0]+(to[0]-from[0])*t,z=from[2]+(to[2]-from[2])*t;if(section&&z>SECTION_Z)continue
    const y=from[1]+(to[1]-from[1])*t,ground=iceHeight(x,z,s)+80
    arc=Math.max(arc,(ground-y)/Math.sin(Math.PI*t))
  }
  return Math.max(0,arc)
}
export function clearSightline(position:[number,number,number],anchor:[number,number,number],s:State,section=false):[number,number,number] {
  const result:[number,number,number]=[...position]
  for(let i=1;i<96;i++){
    const t=i/96,x=position[0]+(anchor[0]-position[0])*t,z=position[2]+(anchor[2]-position[2])*t
    if(section&&z>SECTION_Z)continue
    const ground=iceHeight(x,z,s)+5+120*(1-t),y=position[1]+(anchor[1]-position[1])*t
    result[1]=Math.max(result[1],position[1]+(ground-y)/(1-t))
  }
  return result
}
