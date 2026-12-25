import {duration,frontAxis,frontX,weatherAt,smooth,type Experiment} from './model'

// 时间轴中的雷暴示例。放电通道固定在起闪时的雨带内，回拖或换视角不会重新抽签。
// 时刻、沿锋位置、局部强弱。以秒计，两个脉冲之间保留云内余光。
const events=[
  [2.2,-3,.76],[5.75,9,.89],[7.55,-13,.72],[9.54,4,1],
  [11.94,-6,.96],[14.82,9,.87],[16.6,-9,1],[19.26,3,.74],
] as const
export function stormAt(s:Experiment,time:number){
  if(!s.clouds||!s.rain||s.humidity<.7||s.strength<.6||
    (s.mode!=='cold'&&s.mode!=='frontal'))return
  for(const [i,[start,localZ,intensity]] of events.entries()){
    const age=time-start
    if(age<0||age>=.68)continue
    const state={...s,t:start/duration}
    const z=localZ*frontAxis(s)
    const x=frontX(state,z)-6
    const rain=weatherAt(state,x,z).rain
    const energy=intensity*smooth(.56,.95,rain)
    if(energy<.05)return
    const envelope=smooth(0,.058,age)*(1-smooth(.17,.68,age))
    const core=1-.58*smooth(.09,.17,age)*(1-smooth(.17,.24,age))
    return {id:i,x,z,age,energy,glow:energy*envelope,power:energy*envelope*core}
  }
}

export function soundAt(x:number,z:number,listener:number){
  // 课件压缩了时空尺度，只保留距离越远听到越晚、越低沉的规律。
  const distance=Math.hypot(x-listener,z)
  return {delay:.24+.018*distance,gain:.86/(1+distance*.021),cutoff:230+2800/(1+distance*.14)}
}

