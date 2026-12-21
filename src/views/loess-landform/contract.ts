export type Conditions={ rain:number; cover:number; resistance:number; terrace:boolean; dam:boolean }
export const defaults:Conditions={rain:1,cover:0,resistance:1,terrace:true,dam:true}
export type Model=Conditions & {p:number; labels:boolean; effects:boolean; human:boolean}
export type Topic='yuan'|'liang'|'mao'|'valley'|'pillar'|'cliff'|'caves'|'terrace'|'dam'|'woods'
export type View=Topic|'wide'|'top'|'along'|'dust'|'rain'|'head'|'collapse'
export type Surface=(x:number,z:number)=>number
export type XZ=[number,number]
export type Stream={path:XZ[];width:number}
export const clamp=(t:number)=>Math.min(1,Math.max(t,0))
export function ramp(a:number,b:number,t:number){
  const u=clamp((t-a)/(b-a))
  return u*u*(3-2*u)
}
// 沟头沿已有汇流线向分水岭方向后退，水与泥沙始终向沟口运动。
export const headFront=(p:number)=>1-.92*ramp(.35,.665,p)

// 教学相对量。同一侵蚀进度下比较同一坡面，工程措施只干预最后的治理阶段。
export function processes(m:Model){
  const growth=ramp(0,.21,m.p)
  const storm=ramp(.2,.33,m.p)*(1-ramp(.64,.81,m.p))
  const cut=ramp(.22,.78,m.p)
  const fall=ramp(.673,.77,m.p)
  const manage=ramp(.84,.96,m.p)
  // 抗蚀性作用于土体剥离；保持入渗条件不变，不用它改变雨量或径流量。
  const strength=[.79,1,1.12][m.rain]!*[1.08,1,.84][m.cover]!*[1.1,1,.9][m.resistance]!
  const runoff=[.52,.81,1][m.rain]!*[1,.83,.57][m.cover]!
  return {growth,storm,cut,fall,manage,strength,runoff}
}
