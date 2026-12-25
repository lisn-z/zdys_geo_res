// 横坐标表示沿程位置。0 是东侧外海，1 是一线潮典型河段上游，非等时刻。
export interface Options {mouth:number; depth:number; tide:number}
export interface Bore extends Options {
  progress:number
  stage:number
  strength:number
  formed:boolean
  level:number
}
export const stages=['外海涨潮','潮波入湾','沙坎浅段','辨认潮头','继续上溯']
export const gauges=[.25,.5,.75] as const
export const clamp=(q:number)=>Math.min(1,Math.max(0,q))
export function smooth(a:number,b:number,x:number){
  const t=clamp((x-a)/(b-a))
  return t*t*(3-2*t)
}

// 海宁上塘河流域水系综合治理规划中关于喇叭状河口、水下沙坎的描述。
// 横向、纵向均有夸张。等宽、改变水深均为假设实验，数值不用于潮情预报。
export function halfWidth(o:Options,x:number){
  const contraction=[0,.48,.785][o.mouth]!
  return 99*(1-contraction*smooth(.02,.76,x))
}
export function bed(o:Options,x:number){
  const shoal=smooth(.24,.68,x)*(1-.18*smooth(.83,1.19,x))
  return -6.55+[5.32,4.76,2.05][o.depth]!*shoal
}
export function profile(o:Options,x:number){
  // 浅水长波近似中，波速随水深的平方根增加，波后较深的水体扰动追上波前。
  // 借用长波能流收束的宽度、深度因子，以有限增益和沿程耗散近似这一趋势。
  const incoming=[.56,1.05,1.66][o.tide]!
  const depth=-bed(o,x)
  const gain=Math.sqrt(99/halfWidth(o,x))*Math.pow(6.55/depth,.25)
  const loss=1-.09*smooth(0,.72,x)-.34*smooth(.78,1.22,x)
  const range=incoming*gain*loss
  const steep=range/depth*smooth(.18,.61,x)
  const spread=.008+.232/(1+Math.pow(steep/.61,3.2))
  return {base:.28+.21*clamp(x),range,spread}
}
// 纵剖面与 3D 水面共用同一沿程剖面。固定站点的水位只随涨潮上升。
export function surface(v:Bore,x:number){
  const {base,range,spread}=profile(v,x)
  return base+range*smooth(-spread,spread,v.progress-x)
}
// 在同一条连续涨潮波面上跟踪两个相位。分开求各自的位置，避免在沙坎上
// 直接用中心位置的波宽外推，造成前面的标记突然反向移动。
export function waveMarks(v:Bore){
  const at=(sign:number)=>{
    let lo=v.progress-.081,hi=v.progress+.081
    for(let i=0;i<22;i++){
      const x=(lo+hi)/2
      if(x+sign*profile(v,x).spread/3<v.progress)lo=x
      else hi=x
    }
    return (lo+hi)/2
  }
  return {rear:at(1),lead:at(-1)}
}
export function sample(o:Options,p:number):Bore{
  const progress=clamp(p)
  const v:Bore={mouth:o.mouth,depth:o.depth,tide:o.tide,progress,stage:Math.round(progress*4),level:0,strength:0,formed:false}
  // 用前缘两侧等距点的水面落差作相对指标，避免把整次潮差当成潮头高度。
  v.level=Math.max(0,surface(v,progress-.014)-surface(v,progress+.014))
  v.strength=100*clamp(v.level/5.03)
  // 与面板的一位小数同精度，避免学生读到 26.0 却仍然显示未达到辨识线。
  v.formed=Number(v.strength.toFixed(1))>=26
  return v
}
