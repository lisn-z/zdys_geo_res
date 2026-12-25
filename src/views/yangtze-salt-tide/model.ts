// 长江口北港正面入侵的定性实验。x 向海为正，z 向南为正。
// 用同一道等值线驱动水色、监测点、剖面和取水，数值均为无量纲教学量。
export interface Options { runoff:number; tide:number; wind:number }
export type Plan='auto'|'closed'|'open'|'manual'
export const stages=['低潮','涨潮','高潮','落潮','再低潮']
export const intake=-14
export const stations=[-36,intake,30]
export const defaults=():Options=>({runoff:0,tide:1,wind:0})
export function tideAt(o:Options,p:number){
  const a=2*Math.PI*p
  const lift=(1-Math.cos(a))/2
  const range=.26+.1*o.tide
  // 弱混合时底层盐水比表层更深入。这里只比较下游正面入侵，未模拟北支倒灌。
  // 选取小潮时滞留较强的情景，增大潮差会增加往复振幅，同时增强混合、改变背景锋位。
  const wedge=19-6*o.tide
  const front=16+23*o.runoff-13*o.wind+14*(o.tide-1)-(29+10*o.tide)*lift
  const current=.21+.14*o.runoff-(.78+.16*o.tide)*Math.sin(a)
  return {front,wedge,current,y:range*(2*lift-1)}
}
export function indexAt(v:ReturnType<typeof tideAt>,x:number,depth=0){
  return 100/(1+Math.exp((v.front-depth*v.wedge-x)/8))
}
export const indexLabel=(n:number)=>n<50?Math.floor(n):Math.ceil(n)
export function sample(o:Options,p:number,plan:Plan,schedule:readonly boolean[]){
  const v=tideAt(o,p)
  const salt=indexAt(v,intake)
  const request=(t:number,clean:boolean)=>plan==='manual'?!!schedule[Math.min(3,Math.floor(4*t))]:
    plan==='auto'?clean:plan==='open'
  // 逐格回算已过去的时间，同进度正拖、倒拖和自动播放保持一致。闸前超线时停止补入可用淡水。
  let stock=56,unsafe=0,taken=0,short=0
  const ticks=Math.round(1000*p)
  for(let i=0;i<ticks;i++){
    const q=(i+.5)/1000,clean=indexAt(tideAt(o,q),intake)<50
    const take=request(q,clean)
    if(take&&!clean)unsafe++
    const inflow=take&&clean?Math.min(.136,100-stock+.078):0
    taken+=inflow
    const remain=stock+inflow-.078
    if(remain<0)short-=remain
    stock=Math.min(100,Math.max(0,remain))
  }
  const asked=request(Math.min(.999,p),salt<50)
  const open=asked&&salt<50
  return {...v,p,salt,open,blocked:asked&&!open,unsafe,stock,taken,short,clean:salt<50}
}
export type Estuary=ReturnType<typeof sample>
