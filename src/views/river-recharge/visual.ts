export type Source = 'rain'|'snow'|'ice'|'lake'|'ground'
export type Focus = 'all'|Source
// 同一时刻的教学状态。除温度、月份与有方向的河湖交换外，强度均为 0～1。
export interface VisualState {
  month:number
  temperature:number
  precipitation:number
  snowfall:number
  infiltration:number
  rain:number
  snow:number
  melt:number
  ice:number
  ground:number
  discharge:number
  lake:number // 正值从湖流向河，负值由河入湖
  storage:number
  focus:Focus
  motion:boolean
}

// 断面流量在汇流点下游测得，不能用它给没有来水的上游河段铺水。
// 三条支流的入河位置与 terrain.ts 中的路径终点一致，地下水按沿河补给处理。
export function reachSupply(s:VisualState,z:number){
  const supply=s.ground+s.ice+(z>=-17?s.melt:0)+(z>=-5?s.rain:0)
  return z>=12?s.discharge:supply
}

// 时间轴只决定本帧的流量。用当前速度乘总时长会在退水时把整条水纹拉回上游。
export function flowTravel(){
  const d={rain:0,snow:0,ice:0,river:0,lake:0,infiltration:0,ground:0}
  const speed=(amount:number)=>amount>0?1.58+3.05*amount:0
  return (s:VisualState,dt:number)=>{
    if(!s.motion||dt<=0)return d
    if(s.focus==='ground'){
      if(s.infiltration>.002)d.infiltration+=dt*(1.13+1.15*s.infiltration)
      if(s.ground>.002)d.ground+=dt*(1.8+1.15*s.ground)
    }else{
      d.rain+=dt*speed(s.rain)
      d.snow+=dt*speed(s.melt)
      d.ice+=dt*speed(s.ice)
      if(s.discharge>0)d.river+=dt*(1.2+2.3*s.discharge)
      // 只有河湖交换可以反向，正值出湖、负值入湖，过零时停止。
      d.lake+=dt*(1.41*Math.sign(s.lake)+2.15*s.lake)
    }
    return d
  }
}
export type FlowTravel=ReturnType<ReturnType<typeof flowTravel>>
