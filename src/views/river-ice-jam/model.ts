import {threshold} from './terrain'

export type Season='open'|'freeze'
export type Defense='none'|'store'|'divert'
export interface Conditions{
  season:Season
  direction:'north'|'south'
  delay:boolean
  winterIce:boolean
  channel:'narrow'|'wide'|'straight'
  thickness:number
  iceLoad:number
  runoff:number
  defense:Defense
}
export interface IceState extends Conditions{
  progress:number
  stage:number
  motion:boolean
  level:number
  upLat:number
  downLat:number
  upTemp:number
  downTemp:number
  upIce:number
  downIce:number
  drift:number
  jam:number
  snow:number
  inflow:number
  release:number
  storage:number
  gateOpen:number
  retained:number
  speed:number
  flooded:boolean
}
export const defaults=():Conditions=>({season:'open',direction:'north',delay:true,winterIce:true,channel:'narrow',thickness:1,iceLoad:1,runoff:1,defense:'none'})
const {min,max}=Math
function ramp(x:number,a:number,b:number){
  const t=min(1,max(0,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
// 平滑启、闭闸的累计过水量。用进度积分，往回拖动也能还原同一滞蓄范围。
function volume(p:number,a:number,b:number){
  const t=min(1,max(0,(p-a)/(b-a)))
  return (b-a)*t**3*(1-.5*t)+max(0,p-b)
}
// 北半球理想化河段，纬度与季节决定两站气温。为分离变量，地势以外的气候条件一致。
// 这里的温度梯度只给出一组课堂情景，不是按纬度推算实际气温的公式。
export const channelName={narrow:'弯窄河段',wide:'宽阔河弯',straight:'顺直河段'}
export const temperature=(v:number)=>v.toFixed(1).replace(/^-0\.0$/,'0.0')+'℃'
export function sample(c:Conditions,progress:number,motion=true):IceState{
  const p=min(1,max(progress,0)),opening=c.season==='open'
  const delta=(c.direction==='north'?1:-1)*(c.delay?2:.1)
  const upLat=40-delta,downLat=40+delta
  const mean=c.winterIce?(opening?1:-1)*(10*p-3.25):4+5*(opening?p:1-p)
  const upTemp=mean+1.45*delta,downTemp=mean-1.45*delta
  // 持续升温后冰盖才逐渐破裂。封河取降温支，开河时厚冰比薄冰消融慢。
  function cover(temp:number){
    if(!c.winterIce)return 0
    const thawDelay=(c.thickness-1)*.27
    return opening?1-ramp(temp,.08+thawDelay,3.42+thawDelay):ramp(-temp,.08,3.42)
  }
  const upIce=cover(upTemp),downIce=cover(downTemp)
  const flow=[.52,.81,1][c.runoff]!
  // 调度仅用于本例上游畅流、下游封冻的高风险情景，不会直接融冰。
  const risk=c.winterIce&&c.delay&&c.direction==='north'
  const store=c.defense==='store'&&risk
  const restricted=store?ramp(p,.10,.28)-ramp(p,.79,.98):0
  const release=flow*(1-.31*restricted)
  const storage=store?flow*(volume(p,.10,.28)-volume(p,.79,.98))/.695:0
  const divert=c.defense==='divert'&&risk
  const gateOpen=divert?ramp(p,.36,.54)-ramp(p,.76,.93):0
  const retained=divert?flow*(volume(p,.36,.54)-volume(p,.76,.93))/.395:0
  const through=release*(1-.38*gateOpen)
  // 上游能输冰、下游仍有阻挡时最易卡冰。其他流向也保留本地破冰或结冰时的短暂阻塞。
  const upstream=(1-upIce)*downIce
  const local=4*max(upIce*(1-upIce),downIce*(1-downIce))
  const moving=min(1,upstream+.58*local)
  const load=[.46,.84,1][c.iceLoad]!
  const thickness=[.68,.91,1][c.thickness]!
  const trap={narrow:1,wide:.61,straight:.32}[c.channel]
  const drift=moving*load*(.4+.6*through)
  const obstruction=min(1,upstream*ramp(p,.22,.61)+.13*local)
  const jam=obstruction*trap*thickness*load*(.21+.79*through)
  // 涨幅相对同等来水下的畅流水位，受河槽输冰能力和冰阻共同影响，最大 3.58 m。
  const level=through*(.38*moving+3.2*jam)*(opening?1:.83)
  const snow=c.winterIce?.1+.9*ramp(3.4-mean,0,8):.025
  return {...c,progress:p,motion,stage:Math.round(p*4),upLat,downLat,upTemp,downTemp,upIce,downIce,
    drift,jam,level,snow,inflow:flow,release,storage,gateOpen,retained,
    speed:through*(1-.68*jam),flooded:level>=threshold}
}

export const stages={
  open:['冰封河道','上游开河','流冰受阻','壅水与回落','畅流退水'],
  freeze:['气温下降','下游结冰','流冰聚集','壅水与回落','稳定封河']
}
export function titles(c:Conditions){
  const spring=c.season==='open'
  if(!c.winterIce)return [spring?'初春':'初冬',spring?'回暖':'降温','河道畅通','无冰阻水','持续畅流']
  if(!c.delay)return [stages[c.season][0],spring?'共同回暖':'共同降温',spring?'近同步开河':'近同步结冰','水位对比',spring?'河道畅流':'稳定封河']
  if(c.direction==='south')return spring?['冰封河道','下游开河','下游畅通','上游开河','河道畅流']:['气温下降','上游结冰','下游未封','下游结冰','稳定封河']
  return stages[c.season]
}
// 场景与剖面共用冰情分类，避免将零星堆冰标为典型冰坝或冰塞。
export function obstructionName(v:IceState){
  if(v.jam>.18&&v.delay&&v.direction==='north')return v.season==='open'?'冰坝':'冰塞'
  return v.jam>.012?'局部积冰':''
}
export function reading(v:IceState){
  const spring=v.season==='open',north=v.direction==='north'
  const reach=channelName[v.channel]
  if(!v.winterIce)return ['有流向，为什么没有凌汛？','整个冬季两地都较暖，河道没有结冰。即便水流经过'+reach+'，也没有流冰堵塞。']
  if(!v.delay)return [
    v.upIce+v.downIce===0?(spring?'两段河道均已畅流':'两段河道都尚未结冰'):
    v.upIce+v.downIce===2?(spring?'两段河面仍有完整冰盖':'两段河面都已封冻'):
    spring?'两段河面几乎同时解冻':'两段河面几乎同时封冻',
    '两站只差 0.2° 纬度，气温很接近。'+(v.drift>.01?'局部碎冰仍会短暂聚集，但上下游冰情差异小，壅水较弱。':'对比纬差较大的情景，观察冰盖变化的时间差。')]
  const early=spring?(north?'上游':'下游'):(north?'下游':'上游')
  if(v.stage===0)return [spring?'南北两端，谁先解冻？':'气温下降，哪里先结冰？',
    '北侧纬度高，本例中气温较低。河水从'+(north?'南向北流':'北向南流')+'，'+(spring?'偏暖的南段（'+early+'）先开河。冰盖下仍有水流。':'偏冷的北段（'+early+'）先出现冰盖。')]
  if(v.stage===4)return spring?
    [v.upIce+v.downIce>0?'冰盖逐渐消融':'河道恢复畅流','冰块融化或被带走，河道过水能力恢复。对比相同来水下的两种流向。']:
    ['封河渐趋稳定','河面逐渐封冻，来冰减少。本例中冰下仍能过水，壅高的水位逐渐回落。']
  if(!north)return spring?
    [v.stage===3?'北段也开始开河':'偏暖的下游先开河','上游在较冷的北侧，破冰较晚。来冰到达时下游已经畅通，'+reach+'仍可能短时卡冰。']:
    [v.stage===3?'南段也开始结冰':'较冷的上游先封冻','上游先封冻，下游仍有开阔水面。流冰较易通过，冰盖前集中堵冰的机会较少。']
  if(v.stage===1)return spring?
    ['上游冰盖先破裂','南侧先回暖，冰块随水北移。北侧下游的冰盖还在，留意冰块将在哪里停住。']:
    ['下游先出现冰盖','北侧下游先结冰。水流把细碎冰凌带到冰盖前缘，部分会进入冰盖下方。']
  if(v.stage===2)return [spring?'开河冰坝怎样形成？':'封河冰塞怎样形成？',
    (spring?'大块冰排在下游冰盖前卡住并叠起，可能形成冰坝。':'细碎冰凌在冰盖前缘和冰盖下聚集，可能形成冰塞。')+
    (v.channel==='narrow'?'弯道又窄，冰不易通过。':v.channel==='wide'?'弯道展宽，更多冰块可以通过。':'河道顺直，冰块较易通过。')]
  // 同一进度下，厚冰可能尚未破裂，少冰或顺直河段也可能从未形成冰坝。
  const change=spring?
    (v.downIce===1?'下游仍有完整冰盖，观察解冻前后的水位。':
      obstructionName(v)==='冰坝'?'下游正在解冻，冰坝仍在阻水。试着在曲线上找出最高水位。':'下游逐渐解冻，观察积冰和水位怎样变化。'):
    (v.upIce===0?'上游尚未封冻，留意下游冰盖前的积冰。':'上游逐渐封冻，观察来冰量和水位怎样变化。')
  return [v.flooded?'河水漫到低滩标杆':'水面低于标杆处地面',
    (v.defense==='store'?'水库控制下泄，减少来水。':v.defense==='divert'?'部分来水进入分凌区。':'冰阻使上游水位高于畅流时。')+
    change]
}
