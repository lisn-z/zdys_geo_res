import type {State} from './types'

// 横坐标向东，纵坐标向海，平面单位千米。只追踪一次释放的等质量表层示踪物。
export const beach=(x:number)=>-14+4.3*Math.cos(.105*x)+1.9*Math.sin(.23*x)+.48*Math.sin(.63*x)
export const startZ=15
export const amount=720
// 油膜画布上单份示踪物的印迹半径，单位千米。其内圈在岸线裁切后仍可追踪。
export const stampRadius=26*176/1024
function oilTarget(points:Float32Array,x:number,z:number){
  // 质心含已经触岸的份额，凹岸地形可能使它落到陆地。找最近示踪物的可见油膜，
  // 追踪其内圈中最靠近质心的海面位置，避免逐帧跳到另一颗随机游走的粒子。
  const sea=Math.max(z,beach(x)+.56)
  let distance=Infinity,px=x,pz=sea
  for(let i=0;i<points.length;i+=2){
    const u=points[i]!,v=points[i+1]!,d=(u-x)**2+(v-sea)**2
    if(d<distance){distance=d;px=u;pz=v}
  }
  const f=Math.min(1,stampRadius*.42/Math.sqrt(distance||1))
  const trackX=px+(x-px)*f
  return {trackX,trackZ:Math.max(pz+(sea-pz)*f,beach(trackX)+.56)}
}
type Params=Pick<State,'currentSpeed'|'wind'|'spread'|'t'>
function tracks(s:Params){
  let seed=931
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)+.5)/4294967296
  // 有限时间步的二维随机游走。每次回放沿同一条轨迹，改变流向不改变扩散序列。
  const paths=new Float32Array((96+1)*amount*2), hits=new Float64Array(amount).fill(Infinity)
  const sigma=s.spread?.93:.41
  const dx=s.currentSpeed*.48, dz=-s.wind*.214
  for(let i=0;i<amount;i++){
    let x=(rand()-.5)*2.1,z=startZ+(rand()-.5)*1.4
    paths[2*i]=x;paths[2*i+1]=z
    for(let j=1;j<=96;j++){
      const a=rand()*Math.PI*2,r=sigma*Math.sqrt(-2*Math.log(rand()))
      const vx=dx+Math.cos(a)*r,vz=dz+Math.sin(a)*r
      if(hits[i]===Infinity){
        // 近岸一步内可能横穿小岬角再回到海上，取线段第一次触岸的位置。
        let hit=0
        if(z-beach(x)<=1.3*Math.abs(vx)+Math.abs(vz)){
          for(let n=1;n<=32;n++){
            if(z+vz*n/32<=beach(x+vx*n/32)){hit=n;break}
          }
        }
        if(hit){
          let lo=(hit-1)/32,hi=hit/32
          for(let k=0;k<14;k++){
            const f=(lo+hi)/2
            if(z+vz*f<=beach(x+vx*f))hi=f
            else lo=f
          }
          x+=vx*hi;z=beach(x);hits[i]=j-1+hi
        }else{x+=vx;z+=vz}
      }
      const offset=(j*amount+i)*2
      paths[offset]=x;paths[offset+1]=z
    }
  }
  return {paths,hits}
}
const cache=new Map<string,ReturnType<typeof tracks>>()
// 面板、海面贴图与跟踪镜头读取同一时刻的快照，转动镜头不重复分配粒子数组。
let latest:{key:string;t:number;value:ReturnType<typeof sample>}|undefined
export function drift(s:Params){
  const key=[s.currentSpeed,s.wind,s.spread].join(':')
  if(latest?.key===key&&latest.t===s.t)return latest.value
  if(!cache.has(key)){
    if(cache.size>=4)cache.delete(cache.keys().next().value!)
    cache.set(key,tracks(s))
  }
  const value=sample(s,cache.get(key)!)
  latest={key,t:s.t,value}
  return value
}
function sample(s:Params,{paths,hits}:ReturnType<typeof tracks>){
  const p=s.t*96,j=Math.min(95,Math.floor(p)),points=new Float32Array(amount*2)
  let east=0,west=0,central=0,x=0,z=0,near=0
  for(let i=0;i<amount;i++){
    const a=(j*amount+i)*2,b=a+amount*2
    const f=hits[i]!<=p?1:(p-j)/Math.min(1,hits[i]!-j)
    const u=paths[a]!*(1-f)+paths[b]!*f,v=paths[a+1]!*(1-f)+paths[b+1]!*f
    points[i*2]=u;points[i*2+1]=v
    x+=u;z+=v
    if(u*u+(v-startZ)**2<=36)near++
    if(hits[i]!<=p){if(u<-13)west++;else if(u>13)east++;else central++}
  }
  x/=amount;z/=amount
  return {points,x,z,...oilTarget(points,x,z),west,east,central,near,landed:east+west+central}
}
