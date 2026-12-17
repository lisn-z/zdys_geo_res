import type { Basin, Point, Scenario } from './contract'
import { EXTENT } from './contract'
import { lessonFor, phase, type Topic } from './lesson'
import { uses, type UseId } from './riverside'

export type Mark = [key:string, title:string, kind?:'cut'|'fill'|'use'|'water', link?:Topic|UseId]
export function landmarks(s:Scenario, human:boolean, place?:UseId):Mark[] {
  const p=phase(s)
  switch(s.id) {
    case 'overview':
      if(place==='dam')return [['turbine','水轮发电机','use'],['reservoir','水库','water'],['tailrace','尾水','water'],['pylon','输电线路','use'],['dam','拦河坝','use']]
      if(place) return uses.filter(u=>u.key===place||place==='bridge'&&u.key==='village'||place==='village'&&u.key==='bridge').map(u=>[u.key,u.name,'use',u.key])
      return [
        ['valley','V 形谷','cut','valley'],['elbow','袭夺湾','water','capture'],
        ['falls','瀑布','water','falls'],['braid','辫状河','water','braid'],
        ['fan','冲积扇','fill','fan'],['terrace','河流阶地','cut','terrace'],
        ['oxbow','牛轭湖','water','bend'],['alluvialPlain','冲积平原','fill','plain'],['delta','三角洲','fill','delta'],
        ...(human ? [['dam','水电站','use','dam'],['village','阶地聚落','use','village'],['farm','引水灌溉','use','farm'],['port','河港','use','port']] as Mark[]:[]),
      ]
    case 'valley': return [['valley',p<.1?'山间河床':'河床下切','cut'],['source','冰雪融水','water'],['flank','谷坡']]
    case 'falls': return [['falls','瀑布陡坎','cut'],['pool','跌水潭','water'],...(p>.36?[['oldLip','原陡坎位置']] as Mark[]:[])]
    case 'capture':
      if(p<.62) return [['scarp',p<.05?'低位河沟头':'沟头后退','cut'],['current','水往下游流','water'],['beheaded','高位河','water'],['divide','分水岭']]
      return [['elbow',p<.75?'河水转向':'袭夺湾','cut'],['lowRiver','袭夺河','water'],...(p>.74?[['gap','干谷'],['beheaded','断头河','water']] as Mark[]:[])]
    case 'braid': return [['braid',p<.54?'宽浅河床':'河道分汊','water'],['island',p<.68?'河床淤积':'心滩','fill'],['rejoin','支汊汇合','water']].slice(0,p>.67?3:2) as Mark[]
    case 'fan':return [['fanHead','出山口','water'],...(p>.18?[['fanToe','扇缘推进','fill']] as Mark[]:[]),...(p>.61?[['fan','冲积扇','fill']] as Mark[]:[])]
    case 'terrace':return [['terrace',p<.32?'旧河漫滩':p<.7?'高处旧滩面':'二级阶地'],...(p>.58?[['terraceLow',p<.71?'新滩面':'一级阶地']] as Mark[]:[]),['flood',p>.98?'现代河床':'河床下切','cut'],['plain','河漫滩','fill']]
    case 'flood':return [['flood',p>=.3&&p<.67?'洪水位':'河槽','water'],['plain','河漫滩','fill'],['levee','天然堤','fill'],...(human?[['bridge','跨河桥梁','use','bridge'],['village','阶地聚落','use','village']] as Mark[]:[])]
    case 'bend':return p<.7?[['outer','凹岸侵蚀','cut'],['inner','凸岸边滩','fill'],['neck',p<.54?'曲流颈':'新河道','cut']]:
      [['oxbow',p<.93?'旧河弯':'牛轭湖','water'],['neck','新河道','water'],['plug','旧道淤闭','fill']]
    case 'plain':return [
      ['plainRiver','主河槽','water'],
      ...(p>.22?[['oldSlot',p<.42?'旧河槽':'旧槽淤填','fill']] as Mark[]:[]),
      ...(p>.42?[['fineSilt','漫滩沉积','fill']] as Mark[]:[]),
      ...(p>=.84?[['alluvialPlain','冲积平原','fill']] as Mark[]:[]),
    ]
    case 'delta':return [['mouth','入海口','water'],...(p>.2?[['bar',p<.4?'河口淤积':'三角洲平原','fill']] as Mark[]:[]),...(p>.42?[['delta','分汊水道','water']] as Mark[]:[]),['sea','浅海','water']]
  }
}

export function placeAnchors(b:Basin) {
  const a=b.anchors
  const locate=(id:string,x:number,z:number)=>{ a[id]=[x,b.height(x,z),z] }
  locate('flank',-5,-40)
  locate('oldLip',.15,-23.65)
  locate('plug',6.9,8.23)
  const channel=(name:string, id:string, x:number)=>{
    let distance=Infinity
    for(const pt of b.channels.find(c=>c.id===id)?.points??[]){
      if(Math.abs(pt.x-x)<distance){a[name]=[pt.x,pt.y,pt.z];distance=Math.abs(pt.x-x)}
    }
  }
  channel('donor','donor',-39);channel('lowRiver','capture',-24);channel('rejoin','east',18)
  const downstream=b.channels.find(c=>c.id==='capture')?.points[4]
  if(downstream)a.current=[downstream.x,downstream.y,downstream.z]
  a.sea=[-13,0,49]
  for(const u of uses)a[u.key]=[...u.at]
}

const count = 120
export interface Section {
  terrain:string
  old:string
  water:string
  cut:string
  fill:string
  points:Point[]
  before:Point[]
  left:string
  right:string
}
export function readSection(b:Basin,s:Scenario,base:Float32Array):Section {
  const [x0,z0,x1,z1]=lessonFor(s.id).section
  const points:Point[]=[], before:Point[]=[], bed:number[]=[], original:number[]=[], surface:number[]=[]
  const {nx,nz}=b, {left,right,back,front}=EXTENT
  for(let i=0;i<=count;i++){
    const x=x0+(x1-x0)*i/count,z=z0+(z1-z0)*i/count
    const col=(x-left)*nx/(right-left),row=(z-back)*nz/(front-back)
    const ix=Math.floor(col),iz=Math.floor(row),k=iz*(nx+1)+ix
    const u=col-ix,v=row-iz
    const sample=(a:Float32Array)=>u+v<=1
      ? a[k]!*(1-u-v)+a[k+1]!*u+a[k+nx+1]!*v
      : a[k+nx+2]!*(u+v-1)+a[k+1]!*(1-v)+a[k+nx+1]!*(1-u)
    const y=sample(b.heights),old=sample(base),water=Math.max(y,sample(b.gridLevel))
    points.push([x,water+.055,z]);before.push([x,old+.055,z])
    bed.push(y);original.push(old);surface.push(water)
  }
  const ranges:Record<Topic,[number,number]>={
    terrace:[-.3,3.7],flood:[-.05,2.26],valley:[7,25],falls:[2.2,11],capture:[8,20],
    braid:[6.55,10.7],bend:[-.5,1.75],plain:[-1,1.9],delta:[-1.45,1.2],fan:[.5,4.7],
  }
  const [lo,hi]=ranges[lessonFor(s.id).id]
  const min=Math.min(lo,...bed,...original),max=Math.max(hi,...original,...surface)
  const path=(a:number[])=>a.map((y,i)=>(i*2.5)+','+(107-(y-min)*94/(max-min)).toFixed(2)).join(' ')
  const band=(top:number[],bottom:number[])=>'M'+path(top)+' L'+path(bottom).split(' ').reverse().join(' ')+'Z'
  return {
    terrain:'M'+path(bed)+' L300,112 0,112Z', old:'M'+path(original),
    water:band(surface,bed),cut:band(original,bed.map((y,i)=>Math.min(y,original[i]!))),
    fill:band(bed,bed.map((y,i)=>Math.min(y,original[i]!))),points,before,
    left:s.id==='falls'?'上游':s.id==='delta'?'陆地':'A',right:s.id==='falls'?'下游':s.id==='delta'?'海洋':'B',
  }
}
