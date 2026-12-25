import type {P} from './draw'
import type {Conditions,Feature,Hydro,Plan} from './hydrology'

export type Frame={conditions:Conditions;currentRain:number;plan:Plan;rain:number;minute:number;water:Hydro;paths:boolean;speed:number}
export type Upgrade='estate'|'park'|'vault'|'pump'|'board'|'filter'|'strip'
type Stop={key:Feature|'outlet'|'pass'|'network'|Exclude<Upgrade,'strip'>;name:string;old:string;tag:string;point:P;eye:P;title:string;after:string;before:string}
export const stops:Stop[]=[
  {key:'roof',name:'绿色屋顶',old:'普通屋顶',tag:'滞 · 蓄',point:[-29,8.4,-16],eye:[-14,21,10],
    title:'雨落在屋顶，能留多久？',after:'种植层先吸水，排水层让多余的水缓慢流向落水管。下方的防水层保护建筑。',before:'普通屋面蓄水空间小，雨水很快汇入落水管。试着在这里增加一层种植基质。'},
  {key:'garden',name:'雨水花园',old:'街边硬地',tag:'渗 · 滞',point:[0,.1,-6.2],eye:[5,10,11],
    title:'路缘为什么留有缺口？',after:'路面雨水从缺口流入下凹绿地。植草沟减慢水流，土壤吸收部分水，蓄满后仍需排水。',before:'硬地阻碍入渗，雨水集中到道路的雨水口。改造后，观察街边凹地的高差。'},
  {key:'bridge',name:'高架绿廊',old:'高架桥',tag:'滞 · 净',point:[31,1,-12],eye:[44,8,-8],
    title:'桥面的雨水去了哪里？',after:'落水管把桥面径流送入桥下绿带。植被和基质截留部分泥沙，余水下渗或缓排。',before:'桥面雨水经管道直接排走，桥下硬地很难分担这股径流。'},
  {key:'wetland',name:'滨河湿地',old:'硬地公园',tag:'蓄 · 净',point:[-28,.05,13],eye:[-18,15,37],
    title:'为什么湿地里一直有水？',after:'常水位以上留出调蓄空间。水位上升时缓坡逐渐被淹，浅水植物减缓水流，利于泥沙沉降。',before:'临江公园以硬质铺装为主，缺少可以临时接纳径流的浅水岸坡。'},
  {key:'paving',name:'透水步道',old:'石板步道',tag:'渗 · 滞',point:[-6.4,.15,14],eye:[-12,10,26],
    title:'砖缝下面藏着什么？',after:'水穿过砖缝进入碎石层，在孔隙里暂存，再向下渗入原土。切到地下剖面看看。',before:'普通密实铺装的缝隙少，雨水容易在表面汇流，进入道路排水系统。'},
  {key:'plaza',name:'下沉广场',old:'平地广场',tag:'滞 · 蓄',point:[5,.1,13.6],eye:[13,13,32],
    title:'广场积水也是内涝吗？',after:'这里按可淹没空间设计，强降雨时封闭蓄水，随后限流排空。它和道路上的意外积水分开计算。',before:'普通广场与周围地面基本齐平，无法主动腾出储水空间，径流更快汇入管网。'},
  {key:'storage',name:'雨水回用',old:'图书馆',tag:'蓄 · 用',point:[21.1,1,12.84],eye:[12,12,33],
    title:'雨停以后，水还能用在哪？',after:'屋面雨水经过预处理存入地下蓄水池。雨后，处理达标的水可用于浇灌草坪。',before:'屋面雨水直接进入管网，没有收集池可供雨后浇灌。'},
  {key:'outlet',name:'沿江排口',old:'沿江排口',tag:'排',point:[14,-.7,30.55],eye:[19,5,43],
    title:'改造后还需要排水管吗？',after:'管网把径流和设施缓排的水送到江里。短时来水超过排水能力时，低洼道路仍会积水。',before:'当汇入管网的雨水多于同时能排走的水，低处会积水。雨停后，管网继续排水。'},
]
export const visits:Stop[]=[...stops,
  {key:'pass',name:'下穿立交',old:'下穿立交',tag:'易涝点',point:[-56.7,-.6,-11.9],eye:[-48,9,4],
    title:'桥下为什么容易断路？',after:'两侧坡道把雨水汇到低点。滞留带接走一部分径流，超过调蓄和排水能力后仍会积水。',before:'坡道汇水集中，低点积水深于一般道路。试试短时暴雨，观察积水、封路与车辆。'},
  {key:'board',name:'地铁入口',old:'地铁入口',tag:'挡水',point:[-56.7,0,14.8],eye:[-50,7.6,25],
    title:'挡水板能把水排走吗？',after:'挡板提高了进水门槛，街道上的水还在。水深超过挡板顶，雨水仍会进入站口。',before:'入口只靠台阶挡水。试着装上挡水板，对照门外水深和是否进水。'},
  {key:'estate',name:'老旧小区',old:'老旧小区',tag:'改造',point:[58,1,-13],eye:[49,15.5,5],
    title:'老小区能在哪里留水？',after:'拆除部分硬地，雨水沿院内坡面进入下凹绿地和透水铺装，减小集中外排。',before:'院内硬地把径流送到雨水口。改造庭院，比较相同时刻的下渗量和路面积水。'},
  {key:'park',name:'可淹公园',old:'普通公园',tag:'调蓄',point:[58,0,13.5],eye:[48,15,32],
    title:'公园也能暂时让水吗？',after:'晴天在低地休闲，雨天让出空间调蓄。水退后经检查再恢复使用，高处仍有通道。',before:'平地公园的草地能下渗，缺少专门存水的低地。开启公园调蓄，比较暴雨前后。'},
  {key:'pump',name:'滨江泵闸',old:'滨江水闸',tag:'强排',point:[12.2,0,31.5],eye:[16.8,4.4,43.5],
    title:'暴雨遇上高潮位怎么办？',after:'优先利用内外水位差自排。江面升高，自排能力下降，泵站可提升雨水排入江中。',before:'江水低时开闸自排，高潮位时关闸防倒灌。此时若无泵排，径流只能暂留城内。'},
  {key:'filter',name:'生态岸线',old:'硬质江岸',tag:'净化',point:[22,-1.35,32.9],eye:[15,7.6,46],
    title:'排入江里的水变清了吗？',after:'缓流区让较重颗粒下沉，植物与基质拦截细颗粒。比较排口和浮岛下游的泥沙。含沙量降低也不代表可以饮用。',before:'初期径流容易冲起路面泥沙。切换生态岸线，对照相同外排量下的含沙程度。'},
  {key:'network',name:'地下管网',old:'地下管网',tag:'汇流',point:[14,-1.05,13.4],eye:[14,1.64,25],
    title:'为什么有雨水口还会积水？',after:'雨水通过篦子流入管道。来水太急、雨水口堵塞或下游顶托，都可能让低处积水。',before:'雨水通过篦子流入管道。管道排不及，水位可能顶到检查井口。'},
  {key:'vault',name:'地下调蓄池',old:'地下土层',tag:'错峰',point:[1,-4,13.4],eye:[1,1.3,48],
    title:'调蓄池何时进水、何时排水？',after:'高峰时来水分流入池，管网有余力时再限流送回。它与右侧收集雨水用于浇灌的水池用途不同。',before:'没有调蓄池，径流集中进入管网。增设大池，观察暴雨时蓄水、雨后缓排。'},
]
export const costs={roof:16,garden:12,bridge:14,wetland:22,paving:14,plaza:18,storage:14,
  estate:16,park:24,vault:36,pump:30,board:6,filter:10,strip:10} satisfies Record<Feature|Upgrade,number>
export const projects:Record<Upgrade,string>={estate:'庭院改造',park:'公园调蓄',vault:'地下调蓄池',pump:'泵站强排',board:'地铁挡板',filter:'生态岸线',strip:'生物滞留带'}
export const upgrades=Object.keys(projects) as Upgrade[]
export const underGround=(stage:number)=>['network','vault'].includes(visits[stage]!.key)
export function presentAt(key:Stop['key'],plan:Plan,c:Conditions){
  if(key==='pass')return c.strip&&c.site===0
  if(key==='network'||key==='outlet')return true
  return key in plan?plan[key as Feature]:c[key as Upgrade]
}
export const questions=[
  {q:'同一场雨，怎样判断改造有没有缓解内涝？',options:['看城市楼高','比较路面积水','只看湿地大小'],answer:1,why:'保持雨强、历时一致，比较低洼道路的积水过程。'},
  {q:'广场蓄水增加，路面积水反而减少，为什么？',options:['广场暂存径流','降雨变少','河水蒸发'],answer:0,why:'广场分担了部分来水，减小管网在同一时刻的压力。'},
  {q:'加大雨强，海绵设施能保证道路不积水吗？',options:['一定能','只靠屋顶就能','超过能力仍会积水'],answer:2,why:'入渗、调蓄和排水都有上限。把单场雨量调到 120 mm，比较短时暴雨与持续降雨。'},
  {q:'总雨量一样，哪种降雨更容易让管网短时超负荷？',options:['短时集中降雨','雨量均摊三小时','两者完全相同'],answer:0,why:'短时间内汇入的水多，更容易超过排水上限。'},
  {q:'江面高、闸门关闭时，怎样继续向江里排水？',options:['增高站口挡板','开启泵站','再铺一层硬地'],answer:1,why:'水泵提供能量，把水提升排出。挡板只能局部挡水。'},
  {q:'下凹公园中计划内的暂时蓄水说明什么？',options:['公园排水一定坏了','雨水已全部下渗','低地在分担径流'],answer:2,why:'把一部分径流暂时留在可淹空间，能减轻道路和管网压力。'},
]
