import {rotationSign,initial,center,frontX,stationX,warmX,vortex,weatherAt,type Experiment,type Mode} from './model'
export const milestones:Record<Mode,string[]>={
  cold:['移入','冷锋临近','冷锋过站','锋后冷区','东移'],
  warm:['移入','暖锋临近','暖锋过站','锋后回暖','东移'],
  stationary:['相持','最东位置','最西位置','再到东侧','回到中部'],
  cyclone:['移入','前侧眼墙','风眼过站','后侧眼墙','远离'],
  high:['移入','高压靠近','中心过站','中心东移','远离'],
  frontal:['移入','暖锋过站','暖区控制','冷锋过站','冷区控制'],
}
// 使用当前站点和模型的真实位置反求事件时刻，拖动水汽、切换半球不改变时间轴。
export function passageTicks(mode:Mode,station:number,strength:number){
  if(mode==='stationary')return [0,167,500,833,1000]
  const start={...initial(mode),station,strength,t:0},end={...start,t:1}
  const x=stationX(start)
  const at=(locate:(s:Experiment)=>number,offset=0)=>{
    const a=locate(start),b=locate(end)
    return Math.round(1000*(x+offset-a)/(b-a))
  }
  const core=(s:Experiment)=>center(s).x
  if(mode==='frontal')return [0,at(warmX),at(core),at(frontX),1000]
  if(vortex(mode)){
    const distance=mode==='cyclone'?16:21
    return [0,at(core,-distance),at(core),at(core,distance),1000]
  }
  return [0,at(frontX,-10),at(frontX),at(frontX,10),1000]
}
export const tasks:Record<Mode,[string,string[],number,string]>={
  cold:['锋面经过河谷站后，气温和气压总体怎样变？',['降温、升压','升温、降压','两者都降低'],0,'看蓝色冷空气从哪边推进。冷气团过境后占据近地面，本例气温下降、气压回升。'],
  warm:['水汽充足时，河谷站何时先出现明显降水？',['暖锋远离后','地面锋线到站前','暖空气完全控制后'],1,'暖空气沿冷空气的缓坡爬升，锋前冷区上空先有云雨。'],
  stationary:['冷暖空气相持时，怎样让雨势明显减弱？',['增加水汽','减少水汽','只把镜头拉远'],1,'锋面提供抬升条件，水汽也很重要。试着把水汽调低，比较同一位置的雨带。'],
  cyclone:['水汽充足时，气旋中心经过河谷站，哪里风雨更强？',['中心风眼','最远的外围','风眼周围的眼墙'],2,'成熟热带气旋的风眼内风较弱，强风雨集中在眼墙等区域。'],
  high:['为什么高压中心附近常见晴朗天气？',['下沉气流增温，相对湿度降低','空气持续上升冷却','空气向中心辐合'],0,'反气旋内空气下沉，近地面气流向外辐散，通常不利于形成深厚云层。'],
  frontal:['低压中心在三站北侧向东移动，河谷站依次经历什么？',['先冷锋，再暖锋','只经历冷锋','暖锋、暖区、冷锋'],2,'暖锋移过后，河谷站短暂进入暖区。后面的冷锋再带来较冷空气。']
}
// 对照时仅翻转南北方位，保留向东的移动路径和三站的东西顺序。
export function taskFor(mode:Mode,south:boolean):typeof tasks[Mode]{
  if(mode!=='frontal'||!south)return tasks[mode]
  const [,choices,index,reason]=tasks.frontal
  return ['低压中心在三站南侧向东移动，河谷站依次经历什么？',choices,index,reason]
}
// 特点页讲常见规律，左侧讲解随所选站点、时刻和条件变化。
export function features(mode:Mode,south:boolean):{summary:string,notes:[string,string][]}{
  const side=south?'南半球':'北半球'
  const spin=rotationSign(mode,south)>0?'逆时针':'顺时针'
  switch(mode){
    case 'cold':return {
      summary:'冷空气主动推进，暖空气被迫抬升。过境后常降温、气压回升。',
      notes:[
        ['看剖面','冷空气楔入暖空气下方，锋面较陡，暖空气上升较快。'],
        ['看云雨','雨带常在锋线附近或锋后，范围较窄。暖湿空气不稳定时，可能出现雷阵雨和大风。'],
        ['看过境','本站由暖气团转入冷气团，气温下降、气压回升，雨带移走后逐渐转晴。']
      ]}
    case 'warm':return {
      summary:'暖空气主动推进，沿冷空气缓坡爬升。云雨常先到，过境后回暖。',
      notes:[
        ['看剖面','暖空气滑升到退却的冷空气上方，锋面坡度较小，抬升范围较广。'],
        ['看云雨','锋前常先见高云，云层逐渐变厚、云底降低。水汽充足时，常有范围较广的连续性降水。'],
        ['看过境','地面锋线移过，本站转入暖区，气温升高。气压在锋前常下降，过境后趋稳。']
      ]}
    case 'stationary':return {
      summary:'冷暖气团势力相当，锋面移动缓慢。水汽充足时，锋区易持续阴雨。',
      notes:[
        ['看位置','冷暖空气在低层相持，锋面可在小范围内来回摆动。“准静止”说的是锋面的位置，空气仍在流动。'],
        ['看云雨','暖湿空气沿锋面持续上升、冷却，水汽凝结成云。雨带滞留时，同一地区会经历较长时间的降水。'],
        ['对比三站','本例锋区在河谷站附近摆动。对照西站和东站的降水曲线，再调低水汽，看看雨带怎样变。']
      ]}
    case 'cyclone':return {
      summary:'中心气压低。'+side+'近地面气流呈'+spin+'向内辐合，空气总体上升，常有云雨。',
      notes:[
        ['看俯视','近地面风斜穿等压线，旋转着吹向低压中心。北半球逆时针，南半球顺时针。'],
        ['看剖面','低层气流汇聚，空气总体上升、冷却。水汽充足时，容易成云致雨。'],
        ['辨认风眼','本例是成熟的热带气旋。风眼里空气下沉，风雨较弱，周围眼墙风雨强烈。只有部分气旋有清晰的风眼。']
      ]}
    case 'high':return {
      summary:'中心气压高。'+side+'近地面气流呈'+spin+'向外辐散，空气总体下沉，常较晴朗。',
      notes:[
        ['看俯视','近地面风斜穿等压线，从高压中心向四周旋转着吹出。北半球顺时针，南半球逆时针。'],
        ['看剖面','空气下沉时受压增温，相对湿度降低，云层较难发展，天气通常比较稳定。'],
        ['看过境','本例高压中心过站时气压较高，风力较弱。冬季地面湿冷、风弱时，高压控制下也可能出现雾。']
      ]}
    case 'frontal':return {
      summary:'冷、暖锋与低压相连。近地面气流呈'+spin+'向内辐合，暖区位于低压中心'+(south?'北侧':'南侧')+'。',
      notes:[
        ['找暖区','本例在'+side+'，冷锋伸向'+(south?'西北':'西南')+'，暖锋伸向'+(south?'东北':'东南')+'。两锋之间的暖区朝向赤道一侧。'],
        ['比雨带','暖锋前的云雨区通常较宽，冷锋附近的雨带常较窄。充足的水汽和较强的抬升更有利于降水。'],
        ['看过境','本例低压中心在三站'+(south?'南侧':'北侧')+'向东移动。河谷站先遇暖锋，进入暖区后再遇冷锋，气温先升后降。经过顺序取决于站点与路径的相对位置。']
      ]}
  }
}
export function briefing(s:Experiment):[string,string]{
  const x=stationX(s),d=x-frontX(s),w=x-warmX(s)
  const dry=s.humidity<=.15
  if(vortex(s.mode)){
    const r=x-center(s).x
    const text=s.south?'南半球':'北半球'
    if(s.mode==='high')return [
      Math.abs(r)<10?'高压中心经过这里':r>0?'高压从西侧靠近':'高压中心已经东移',
      text+'近地面气流呈'+(s.south?'逆时针':'顺时针')+'向外辐散。高空空气下沉增温，通常不利于成云致雨。'
    ]
    if(Math.abs(r)<8)return ['进入较平静的风眼','本例为成熟热带气旋。风眼内气压很低，风雨却暂时减弱。继续播放，另一侧眼墙还会经过。']
    if(Math.abs(Math.abs(r)-16)<6)return ['眼墙移过观测站',dry?'水汽不足的假设对照仅用于观察降水响应，不代表热带气旋可以在干燥环境中维持。':'气流在眼墙处强烈上升，云层高耸。对比风眼，注意最低气压和最强风雨的位置不同。']
    return [r>0?'热带气旋正在靠近':'热带气旋向东远离',text+'近地面气流呈'+(s.south?'顺时针':'逆时针')+'向中心辐合。观察外围螺旋雨带与中心眼墙。']
  }
  if(s.mode==='stationary')return [
    Math.abs(d)<15?'冷暖气团在附近相持':'锋区在河谷中部徘徊',
    dry?'抬升仍在继续，水汽却很少。这个例子里，出现锋面也可以几乎不下雨。':'锋面移动缓慢，在狭窄区域来回摆动。水汽充足时，锋区附近容易出现持续阴雨。'
  ]
  if(s.mode==='frontal')return [
    w>7?'暖锋从西侧靠近':w>=-7?'暖锋经过观测站':d>7?'观测站进入暖区':d>=-7?'冷锋紧随其后':'冷气团重新控制',
    '低压中心在本站'+(s.south?'南侧':'北侧')+'向东移动，暖锋在前，冷锋在后。'+(dry?'水汽不足，虽有抬升，两条锋附近都没有明显降水。':'俯视看近地环流，剖面看暖空气沿两锋上升。')
  ]
  const cold=s.mode==='cold'
  const title=cold?d>6?'冷空气正贴地推进':d>=-6?'冷锋经过观测站':d>-26?'锋后冷空气占据低层':'冷锋已移向东侧'
    :d>38?'暖空气沿缓坡爬升':d>6?'暖锋还没有到站':d>=-6?'暖锋经过观测站':'暖空气接替了冷空气'
  if(dry)return [title,'水汽不足，暖空气虽被抬升，降水仍很弱。保持进度不变，增加水汽再观察。']
  if(cold)return [title,d>6?'冷空气密度较大，楔入暖空气下方，迫使暖空气沿较陡的锋面上升。':d>=-26?'暖空气被抬升、冷却，水汽凝结成云。本例雨带较窄，靠近锋线，主要在锋后。':'冷空气控制观测站，气温降低、气压回升。雨带继续向东移动，本站逐渐转晴。']
  return [title,d>6?'暖空气沿缓坡爬到冷空气上方。先看到高而薄的云，随后云底降低、云层增厚，锋前可出现持续降水。':d>=-6?'地面锋线正在移过，暖空气逐渐取代原来的冷空气。对照曲线，找出雨量最大时锋线的位置。':'本站进入暖区，气温上升、气压总体下降。本例主要雨带已经随暖锋移向东侧。']
}
export function series(mode:Mode,station:number,humidity:number,strength:number,south:boolean){
  const state={...initial(mode),station,humidity,strength,south}
  const data=Array.from({length:101},(_,i)=>weatherAt({...state,t:i/100},stationX(state)))
  function points(key:'temp'|'pressure'|'rain'){
    const values=data.map(d=>d[key])
    const min=key==='rain'?0:Math.floor(Math.min(...values))-1
    const max=key==='rain'?1:Math.ceil(Math.max(...values))+1
    return values.map((v,i)=>i*2.8+','+(55-49*(v-min)/(max-min)).toFixed(2)).join(' ')
  }
  return {temp:points('temp'),pressure:points('pressure'),rain:points('rain')}
}
