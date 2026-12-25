import {inlet,outlet} from './hydraulics'
import {radius} from './terrain'
import {ease,lerp,phase} from './drawing'

// 主场景和剖面插图共同跟踪 x = −4、4 两口竖井。井筒内空旷，只掘两壁之间的土。
export const pairLeft=-4, pairRight=4, digStart=.64, digEnd=.77
export const shaftDepth=(i:number,p:number)=>ease(.2+(6-i)*.018,.29+(6-i)*.018,p)
export const liftFraction=(p:number)=>ease(.412,.572,p)
const cycle=(p:number)=>Math.min(10,Math.max(0,(p-digStart)/(digEnd-digStart)*10))
export const stroke=(p:number)=>phase(cycle(p))
export const progressBetweenWells=(p:number)=>(Math.floor(cycle(p))+ease(.61,.94,stroke(p)))/10

export function heading(p:number) {
  if(p<digStart)return lerp(outlet,pairRight-radius,ease(.60,digStart,p))
  if(p<digEnd)return lerp(pairRight-radius,pairLeft+radius,progressBetweenWells(p))
  if(p<.8)return lerp(pairLeft+radius,-16,ease(digEnd,.8,p))
  return lerp(-16,inlet-radius,ease(.8,.889,p))
}
// 见水后继续向含水层深处掘进，水向低处流，到达龙口后再流入明渠。
// 主渠末端里程为 68，田间支渠末端为 57.75 + 16，另给岸坡留出余量。
export const waterFront=(p:number)=>p<.93 ? -16+40*(p-.8)/.13 : outlet+44*(p-.93)/.045
