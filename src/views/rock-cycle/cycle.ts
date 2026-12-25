// 位置与岩性分开记录。出露只改变位置，风化搬运后的松散颗粒仍需成岩。
export const samples = {
  magma: ['岩浆', '熔融物质', '岩浆含有高温熔体，也可能含有晶体和挥发分。观察不同成分的岩浆在哪里冷却。'],
  granite: ['花岗岩', '岩浆岩 · 侵入岩', '石英和长石等浅色矿物中夹杂深色矿物，晶粒通常较粗。'],
  basalt: ['玄武岩', '岩浆岩 · 喷出岩', '暗色、细粒，气体逸出可留下气孔。'],
  sand: ['富石英砂', '松散沉积物', '这层砂以石英颗粒为主。砂粒之间有空隙，还没有胶结成岩。'],
  sandstone: ['石英砂岩', '沉积岩', '以石英为主的砂粒被胶结在一起，有时可以看到层理。'],
  quartzite: ['石英岩', '变质岩', '石英重新结晶，颗粒紧密镶嵌，通常没有明显的片理。'],
  gneiss: ['片麻岩', '变质岩', '深浅色矿物相间排列，常形成条带。'],
  amphibolite: ['角闪岩', '变质岩', '以角闪石和斜长石为主，整体颜色较深。'],
} as const
export type Kind = keyof typeof samples
export const places = {
  magma: ['岩浆', -13, -14],
  granite: ['侵入岩', -6, -4],
  basalt: ['喷出岩', -11.2, 11.14],
  surface: ['地表出露', -2, 6],
  sand: ['沉积物', 13, 0],
  sandstone: ['沉积岩', 15, -5],
  deep: ['变质岩', 4, -12],
} as const
export type Place = keyof typeof places
export type Material = { kind: Kind, place: Place }
export function sample(kind:Kind):Material {
  return { kind, place:kind==='gneiss'||kind==='quartzite'||kind==='amphibolite'?'deep':kind }
}

export const processes = {
  intrude: ['侵入冷却', '富硅岩浆侵入', '#ffbc54', '岩浆进入围岩裂隙', '这里选取花岗质岩浆。它在地下缓慢冷却，矿物有较长时间结晶，可形成粗粒的花岗岩。'],
  erupt: ['喷出冷却', '玄武质岩浆喷出', '#ffbc54', '熔岩在地表迅速冷却', '玄武质岩浆喷出地表，熔岩迅速冷却，形成细粒的玄武岩。岩浆的成分也影响岩石种类。'],
  expose: ['出露地表', '抬升剥蚀', '#6ee8ff', '埋在地下的岩石露出来', '地壳抬升，上覆岩层逐渐被剥蚀。追踪同一块岩石，它出露时仍保留原来的岩性。'],
  weather: ['风化至沉积', '风化到沉积', '#bcf273', '碎屑顺流进入河口', '岩石在原地风化破碎。流水侵蚀、搬运碎屑，到水流减缓处，颗粒逐渐沉积。'],
  bury: ['固结成岩', '压实胶结', '#bcf273', '松散的砂粒如何变成岩石？', '新沉积物不断覆盖，砂粒间的孔隙变小。水中析出的矿物把颗粒胶结起来，砂层逐渐成岩。'],
  metamorph: ['变质作用', '升温加压', '#ffa16a', '岩石在固态下改变', '埋藏加深，温度、压力改变，矿物重新结晶或定向排列。此时岩石仍以固态为主。'],
  melt: ['重熔再生', '升温至初熔', '#ff97af', '岩石的一部分熔化了', '部分矿物熔化，熔体沿裂隙汇集成岩浆。观察熔融区，仍有固体矿物留在原处。'],
} as const
export type Action = keyof typeof processes
export const actions = Object.keys(processes) as Action[]
export type Step = { from: Material, to: Material, action: Action }
export function transform(from:Material, action:Action):Step|string {
  const {kind,place}=from
  const molten=kind==='magma', loose=kind==='sand'
  const exposed=place==='surface'||place==='basalt'
  function step(to:Material):Step {return {from,action,to}}
  switch(action) {
    case 'erupt':
    case 'intrude':
      if(loose)return '砂粒已经是固体。试试“压实胶结”，观察砂粒间的空隙。'
      if(!molten)return '侵入和喷出都需要岩浆。试试让岩石在深处发生部分熔融。'
      return step(sample(action==='erupt'?'basalt':'granite'))
    case 'expose':
      if(exposed)return '岩石已在地表，可以直接经历风化、侵蚀和搬运。'
      if(molten||loose)return '这里演示地下岩层的出露，请先形成岩石。'
      return step({kind,place:'surface'})
    case 'weather':
      if(molten)return '这里追踪岩石的风化。先让岩浆冷却结晶，形成岩浆岩。'
      if(loose)return '这些颗粒已经沉积。想把它们变成砂岩，还需要压实和胶结。'
      if(!exposed)return '这块岩石还埋在地下，先通过抬升和剥蚀让它出露地表。'
      return step(sample('sand'))
    case 'bury':
      if(molten)return '岩浆中没有可供压实的砂层。先选择一种岩浆，观察它冷却后形成的岩石。'
      if(!loose)return '压实胶结需要松散的沉积物。先让地表岩石风化，再将碎屑搬运到低处沉积。'
      return step(sample('sandstone'))
    case 'metamorph':
      if(molten||loose)return '本实验从已有岩石开始变质。请先让岩浆冷凝，或让沉积物固结成岩。'
      if(kind==='sandstone')return step(sample('quartzite'))
      if(kind==='granite')return step(sample('gneiss'))
      if(kind==='basalt')return step(sample('amphibolite'))
      return '变质岩也能继续变质。本实验只展示第一次变质，试试重熔或重新出露。'
    case 'melt':
      if(molten)return '当前已经是岩浆，试试让它在地下或地表冷却。'
      if(loose)return '本实验追踪已成岩的物质在深处重熔。先让砂层压实胶结。'
      return step(sample('magma'))
  }
}
export function buildPath(start:Kind, sequence:Action[]):Step[] {
  let state=sample(start)
  return sequence.map(action=>{
    const next=transform(state,action)
    if(typeof next==='string')throw new Error(next)
    state=next.to
    return next
  })
}
export const tours = [
  {title:'从岩浆出发的一次循环', note:'从岩浆到岩浆，经过三大类岩石',steps:buildPath('magma',['intrude','expose','weather','bury','metamorph','melt'])},
  {title:'火山口的另一条路',note:'喷出岩可以跳过沉积阶段吗？', steps:buildPath('magma',['erupt','metamorph','melt'])},
  {title:'花岗岩先变质再成砂岩',note:'花岗岩变质后，怎样成为沉积岩？', steps:buildPath('granite',['metamorph','expose','weather','bury'])},
]
export const missions: {ask:string, start:Kind, goal:Kind, hint:string, why:string}[] = [
  {ask:'从花岗岩到石英砂岩',start:'granite',goal:'sandstone',hint:'花岗岩埋在地下，怎么让它接触地表的水和空气？砂粒沉积后，还缺哪一步？',why:'地表岩石风化后，碎屑被侵蚀、搬运和沉积。富含石英的砂层经压实、胶结，形成石英砂岩。'},
  {ask:'从岩浆经喷出岩到角闪岩',start:'magma',goal:'amphibolite',hint:'选择玄武质岩浆喷出。再想想，怎样让玄武岩在固态下发生变化？',why:'玄武岩在合适的温压条件下可以变成角闪岩，岩石也能跳过沉积阶段。'},
  {ask:'从石英砂岩到石英岩',start:'sandstone',goal:'quartzite',hint:'怎样让砂岩里的石英在固态下重新结晶？',why:'石英砂岩中的石英在固态下重新结晶，形成紧密镶嵌的石英岩。这一变质过程不需要先熔化岩石。'},
]
// 下沉、初熔和熔体汇集共用地质剖面中的位置及进度，快进和回拖时也保持一致。
export type Point2 = [number,number]
export function melting(place:Place):{source:Point2,bend:Point2,arrival:number,release:number}{
  switch(place){
    case 'deep':return {source:[3.4,-16.8],bend:[-1.2,-15.2],arrival:.2,release:.44}
    case 'sandstone':return {source:[9,-17.4],bend:[0,-15.7],arrival:.34,release:.57}
    case 'basalt':return {source:[-18.8,-17],bend:[-16.7,-15.3],arrival:.42,release:.64}
    case 'surface':return {source:[-5.6,-16.4],bend:[-9,-15.8],arrival:.4,release:.62}
    default:return {source:[-6.6,-16.7],bend:[-9,-15.9],arrival:.3,release:.55}
  }
}

export function explain(s:Step,p:number) {
  const [,,,title,body]=processes[s.action]
  if(s.action==='intrude'&&p>.58)return ['冷却 · 矿物逐渐结晶','岩浆在地下缓慢冷却。观察侵入体边缘向内部逐渐凝固，富硅岩浆可形成粗粒的花岗岩。']
  if(s.action==='erupt'&&p<.46)return ['岩浆沿通道上升','玄武质岩浆沿裂隙向上运移。寻找火山口，比较这条通道和地下侵入的路径。']
  if(s.action==='melt'){
    const {arrival,release}=melting(s.from.place)
    if(p<arrival)return ['岩石进入深部','随地壳运动，岩石被带到深处。此时温度还没有达到初熔条件，岩石保持固态。']
    if(p<release)return ['开始部分熔融','在一定的压力和含水条件下，岩石升温到开始熔化的温度。部分矿物熔化，部分仍是固体。']
    if(s.from.kind==='quartzite'||s.from.kind==='sandstone')return ['深部熔体汇集','富石英岩石很难熔化。这里假设含水、温度足够高，含长石等矿物的部分先熔融。熔体汇集，仍有固体矿物残留。']
  }
  if(s.action==='metamorph'){
    const source=samples[s.from.kind][0]
    if(p<.44)return ['埋藏加深，温压升高',source+'进入深处。温度升高，压力增大，岩石仍保持固态。']
    const change=s.to.kind==='quartzite'?'石英晶粒重新结晶，相互镶嵌':s.to.kind==='gneiss'?'深浅色矿物逐渐分带排列':'形成以角闪石和斜长石为主的矿物组合'
    return [title,source+'在适宜的温压条件下发生变质。'+change+'，可形成'+samples[s.to.kind][0]+'。']
  }
  if(s.action==='weather'){
    if(p<.32)return ['风化 · 岩石在原地改变','温度变化、水和生物活动等可使岩石破碎，矿物也可能发生化学变化。观察裂隙处的碎屑何时开始移动。']
    if(p<.84)return ['侵蚀搬运 · 碎屑顺流而下','流水冲刷坡面，把松动的颗粒带入河道，和其他岩石的碎屑一起向下游搬运。']
    if(s.from.kind==='basalt'||s.from.kind==='amphibolite')return ['沉积 · 不同物源汇合',samples[s.from.kind][0]+'通常贫石英。河口还有花岗岩等提供的石英砂。下一步改取混合沉积物中富石英的砂层。']
    return ['沉积 · 砂粒在河口堆积','不同来源的碎屑随水流汇集。流速减缓，砂粒沉降。接下来选取其中富含石英的砂层，观察它怎样成岩。']
  }
  return [title,body]
}
