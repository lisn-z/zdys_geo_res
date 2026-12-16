/** A dimensionless teaching model. Geometry is in scene metres; elapsed time
 * is relative, not a forecast of a real dune's annual migration. */
export type Mode = 'formation' | 'experiment'
export type Feature = 'stoss' | 'crest' | 'lee' | 'horns'
export type View = 'overview' | 'top' | 'close' | 'section' | 'trace' | 'transport'
export type Motion = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down'
export interface Conditions { wind: number; supply: number }
export interface DuneState { height: number; width: number; z: number; shape: number; flux: number; volume: number; travel: number }
export interface Dune { x:number; z:number; height:number; width:number; shape:number }
export const DEFAULTS: Conditions = { wind:2, supply:1 }
export const H0 = 58, W0 = 230, REPOSE = 32 * Math.PI / 180
export const WIND_NAMES = ['静风','弱风','中风','强风']
export const SUPPLY_NAMES = ['偏少','平衡','偏多']
export const clamp = (v:number,a=0,b=1) => Math.max(a,Math.min(b,v))
export const mix = (a:number,b:number,t:number) => a+(b-a)*t
export function smooth(a:number,b:number,v:number){const t=clamp((v-a)/(b-a));return t*t*(3-2*t)}
export function validConditions(v:unknown):v is Conditions {const c=v as Conditions;return !!c&&Number.isInteger(c.wind)&&c.wind>=0&&c.wind<=3&&Number.isInteger(c.supply)&&c.supply>=0&&c.supply<=2}
export function transport(c:Conditions){return [0,.38,1,1.8][c.wind]??1}
export function stateAt(mode:Mode,p:number,c:Conditions=DEFAULTS):DuneState {
  p=clamp(p);const flux=transport(c)
  if(mode==='formation'){
    const work=clamp(p*flux),growth=smooth(0,.61,work),scale=mix(.24,1,growth),shape=smooth(.11,.52,work)
    const height=H0*scale*Math.cbrt(1+(c.supply-1)*.28*growth),width=W0*Math.pow(scale,.76)*Math.cbrt(1+(c.supply-1)*.28*growth)
    const travel=H0*5.2*smooth(.55,1,work)
    return {height,width,z:travel,shape,flux,volume:Math.pow(height/H0,3),travel}
  }
  // Incoming minus outgoing sand changes volume; length scales as V^(1/3).
  // For otherwise equal flux, a taller dune migrates more slowly (c ~ q/H).
  const k=(c.supply-1)*.30*flux,volume=1+k*p,scale=Math.cbrt(volume)
  const integral=Math.abs(k)<1e-6?p:1.5/k*(Math.pow(volume,2/3)-1)
  const travel=Math.max(0,H0*4.8*flux*integral)
  return {height:H0*scale,width:W0*scale,z:travel,shape:1,flux,volume,travel}
}
export function ridgeAt(x:number,s:Pick<DuneState,'width'|'height'|'z'|'shape'>){
  const n=clamp(x/s.width,-1,1),lat=Math.max(0,Math.cos(n*Math.PI/2))
  const bend=1.12*1.85*Math.pow(Math.abs(n),.85)*s.shape
  const slope=mix(.24,Math.tan(REPOSE)/Math.sqrt(1+bend*bend),s.shape)
  return {z:s.z+s.width*1.12*Math.pow(Math.abs(n),1.85)*s.shape,height:s.height*lat,up:s.height*5.5*(.24+.76*lat),down:s.height*lat/slope}
}
export function duneHeight(x:number,z:number,s:Pick<DuneState,'height'|'width'|'z'|'shape'>){
  if(Math.abs(x)>=s.width)return 0
  const r=ridgeAt(x,s),d=z-r.z
  if(d<=0)return r.height*Math.pow(clamp(1+d/r.up),1.35)
  if(r.down<.001||d>=r.down)return 0
  const t=1-d/r.down
  return r.height*t
}
export function baseHeight(x:number,z:number){return 3.8*Math.sin(x*.0012+z*.0009)+2.3*Math.sin(z*.0026-x*.0004)+.45*Math.sin(x*.018+z*.012)}
export function heroHeight(x:number,z:number,s:DuneState){return baseHeight(x,z)+duneHeight(x,z,s)}
export function seeded(i:number){const v=Math.sin(i*78.233+19.17)*43758.5453;return v-Math.floor(v)}
export const FIELD:Dune[]=[]
for(let row=-7;row<=7;row++)for(let col=-7;col<=7;col++){
  const i=(row+8)*31+col+8,x=col*1050+(seeded(i)-.5)*590+(row%2)*400,z=row*1120+(seeded(i+1000)-.5)*500
  const h=48+seeded(i+2000)*135
  const width=h*(3.6+seeded(i+3000)*1.1)
  if(Math.abs(x)-width<650&&z+width*1.2+h*2.5>-850&&z-h*5.6<1550)continue
  FIELD.push({x,z,height:h,width,shape:.92+seeded(i+4000)*.08})
}
export function backgroundHeight(x:number,z:number){
  let y=0
  for(const d of FIELD){if(Math.abs(x-d.x)>d.width||z<d.z-d.height*5.6||z>d.z+d.width*1.15+d.height*1.7)continue;y=Math.max(y,duneHeight(x-d.x,z,{...d,z:d.z}))}
  return baseHeight(x,z)+y
}
export function surfaceHeight(x:number,z:number,s:DuneState,section=false){return Math.max(backgroundHeight(x,z),baseHeight(x,z)+(section&&x>0?0:duneHeight(x,z,s)))}
export function featurePoint(id:Feature,s:DuneState):[number,number,number]{
  let x=0,z=s.z
  if(id==='stoss'){x=-s.width*.12;z=ridgeAt(x,s).z-ridgeAt(x,s).up*.48}
  if(id==='lee'){x=s.width*.1;const r=ridgeAt(x,s);z=r.z+r.down*.48}
  if(id==='horns'){x=s.width*.88;z=ridgeAt(x,s).z+ridgeAt(x,s).down*.32}
  return [x,heroHeight(x,z,s)+2,z]
}
export const FEATURES:{id:Feature;name:string;short:string;description:string}[]=[
  {id:'stoss',name:'迎风坡',short:'缓坡 · 沙粒爬升',description:'迎着主导风向的一侧通常较缓。近地面沙粒主要通过跃移和蠕移向丘顶输送，部分沙粒从这里被带走。'},
  {id:'crest',name:'丘脊',short:'越过丘顶',description:'沙粒沿迎风坡向上运动，越过丘脊后进入背风侧。沙丘移动来自沙粒不断重新分配，并非整个沙丘像固体一样滑行。'},
  {id:'lee',name:'背风坡',short:'陡坡 · 堆积滑落',description:'背风侧风速减弱，沙粒沉积；坡面过陡时发生局部滑落，使陡坡大致接近干沙的休止角。这里用约32°的代表性坡面示意，实际角度会变化。'},
  {id:'horns',name:'两翼',short:'尖端顺风延伸',description:'新月形沙丘的两翼向下风方向延伸。结合迎风缓坡、背风陡坡和两翼，可以判读主导风向。不能把所有弯月形沙丘都按同一规则判断。'},
]
export const STAGES=[
  {at:0,title:'风起，沙粒搬运',body:'干燥、松散的沙粒被风带动，以近地面的跃移和蠕移为主，在小沙堆附近重新分配。'},
  {at:.2,title:'堆积，形成新月轮廓',body:'在稳定主导风向、较有限沙源和稀少植被的条件下，沙丘逐渐形成迎风缓坡、背风陡坡，两翼顺风延伸。'},
  {at:.52,title:'越脊，背风坡滑落',body:'越过丘脊的沙粒在背风坡堆积。局部坡度过大时发生滑落，把沙粒输送到更低的位置。'},
  {at:.73,title:'迁移，沙丘持续前进',body:'迎风侧沙粒被搬走、背风侧得到补充，沙丘向下风方向迁移。观察起始位置与现在的丘脊。'},
]
export function stageIndex(p:number,c:Conditions){const work=clamp(p*transport(c));return work<.2?0:work<.52?1:work<.73?2:3}
export function profile(s:DuneState,samples=160){return Array.from({length:samples+1},(_,i)=>{const z=-H0*6+i/samples*(H0*6+H0*12);return {z,y:duneHeight(0,z,s)}})}
export function tracePoint(phase:number,s:DuneState):[number,number,number]{
  const x=-s.width*.12,r=ridgeAt(x,s),p=clamp(phase),slide=clamp((p-.66)/.24),z=p<.66?mix(r.z-r.up*1.45,r.z,p/.66):mix(r.z,r.z+r.down*.96,1-(1-slide)*(1-slide))
  const hop=p<.66?Math.sin(Math.PI*((p/.66*18)%1))*1.7*(1-smooth(.60,.66,p)):0
  return [x,heroHeight(x,z,s)+.45+hop,z]
}
export const SOURCES=[
  {title:'美国地质调查局 · 风力作用',url:'https://pubs.usgs.gov/gip/deserts/eolian/',note:'跃移、地表蠕移、沉积与背风坡重力滑落；沙粒重新分配使沙丘迁移。'},
  {title:'上海高中地理 · 选择性必修1',url:'https://basic.smartedu.cn/',note:'主题4“地表形态的变化”：风力搬运与沉积作用。新月形沙丘的可调参数、沙粒追踪与条件对比为配套探究。'},
  {title:'美国国家公园管理局 · 沙丘类型',url:'https://www.nps.gov/grsa/learn/nature/dune-types.htm',note:'新月形沙丘、主导风向与植被条件；不同沙丘类型不能混为一谈。'},
  {title:'美国地质调查局 · 沙丘的形成',url:'https://www.usgs.gov/geology-and-ecology-of-national-parks/geology-great-sand-dunes-national-park',note:'风沙堆积、休止角与沙粒滑落。'},
  {title:'《干旱区研究》· 塔克拉玛干沙漠南缘新月形沙丘移动特征',url:'https://www.geores.com.cn/ghqyj/CN/abstract/article/1001-4675/65738',note:'稳定风况下的沙丘迁移、沙丘高度与迁移速度关系，以及沙物质收支。'},
]
