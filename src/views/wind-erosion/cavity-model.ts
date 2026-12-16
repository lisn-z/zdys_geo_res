import {clamp,hash,smooth} from './model'

export const WALL_X=-23
export const CAVITY_STEPS=[0,.12,.28,.45,.64,.82,1]
export type Pocket={x:number;y:number;rx:number;ry:number;angle:number;depth:number;onset:number;seed:number}
export const POCKETS:Pocket[]=[]

const bandAt=(x:number)=>2.1+.34*Math.sin(x*1.5)+.19*Math.sin(x*3.8+1)
const bandWidth=(x:number)=>.86+.23*Math.sin(x*2.8)+.17*Math.cos(x*5.1)
// Weathering follows a wavy band. Do not fill a rectangular or radial mask to capacity.
for(let n=0;n<2200&&POCKETS.length<88;n++){
 const x=.16+hash(n+207)*4.25,y=.48+hash(n+911)*3.5
 if(Math.abs(y-bandAt(x))>bandWidth(x)||x<.26+.2*Math.sin(y*3.2))continue
 const rx=.122+.22*Math.pow(hash(n+78),1.55),ry=rx*(.57+.56*hash(n+119))
 if(POCKETS.some(a=>Math.hypot((x-a.x)/(rx+a.rx),(y-a.y)/(ry+a.ry))<.91))continue
 POCKETS.push({x,y,rx,ry,angle:(hash(n+60)-.5)*2.5,depth:rx*(.63+hash(n+300)*.86),onset:.04+hash(n+49)*.30,seed:n})
}
const coreCount=POCKETS.length
// Smaller, shallower pores feather the boundary instead of ending at a sharp outline.
for(let n=0;n<180&&POCKETS.length<coreCount+21;n++){
 const x=.15+hash(n+780)*4.48,y=.4+hash(n+1500)*3.6,distance=Math.abs(y-bandAt(x))
 if(distance<bandWidth(x)+.07||distance>bandWidth(x)+.6)continue
 const rx=.075+.07*hash(n+314),ry=rx*(.67+.52*hash(n+119))
 if(POCKETS.some(a=>Math.hypot((x-a.x)/(rx+a.rx),(y-a.y)/(ry+a.ry))<.9))continue
 POCKETS.push({x,y,rx,ry,angle:(hash(n+60)-.5)*1.3,depth:.025+hash(n+300)*.07,onset:.12+hash(n+49)*.26,seed:n+5000})
}

// Follow the same early, deep pore through the whole weathering sequence.
const anchorCost=(c:Pocket)=>Math.hypot(c.x-2.1,c.y-2.4)+2*c.onset-c.depth
export const HONEYCOMB_ANCHOR=POCKETS.reduce((best,c)=>anchorCost(c)<anchorCost(best)?c:best)

// Each patch contains only pores whose fully grown rim can reach it.
const bins=new Map<number,Pocket[]>()
const cell=(v:number)=>Math.floor(v*3)
for(const c of POCKETS){
 const r=Math.max(c.rx,c.ry)*1.28
 for(let j=cell(c.y-r);j<=cell(c.y+r);j++)for(let i=cell(c.x-r);i<=cell(c.x+r);i++){
  const key=i+32*j,list=bins.get(key)??[];list.push(c);bins.set(key,list)
 }
}

// Abrasion spreads along a weak bed. Several recesses coalesce before the
// deeper, undercut roof develops. Depth can only increase at a given point.
function nicheDepth(x:number,y:number,p:number){
 const dx=x+2.2,dy=y-2.35
 if(Math.abs(dx)>2.38||Math.abs(dy)>1.65)return 0
 const q=.44*p+.56*smooth(.01,.98,p)
 const u=dx+.18*dy+.055*Math.sin(y*6+x*3),v=dy-.09*dx+.12*Math.sin(x*3.1)+.05*Math.sin(7.3*x+2*y)
 const radius=.29+.71*Math.sqrt(q)
 const main=1-(u*u/3.07+v*v/(v>0?.88:1.38))/(radius*radius)
 const left=1-((u+1.25)**2/.86+(v-.21)**2/.47)/(.15+.85*q)
 const right=1-((u-1.32)**2/.57+(v+.23)**2/.31)/(.06+.94*q)
 const pocket=Math.max(0,main,.32*left,.23*right)
 return 1.38*q*Math.pow(pocket,.56)*(1+.17*v+.06*Math.sin(x*5+y))
}

export function stageDepth(x:number,y:number,p:number){
 if(p<=0)return 0
 if(x<-.23)return nicheDepth(x,y,p)*smooth(.23,.47,-x)
 if(x>4.93||y<.05||y>4.32)return 0
 const cells=bins.get(cell(x)+32*cell(y))
 let depth=0
 if(cells)for(const c of cells){
  const q=smooth(.13+c.onset,1,p)
  if(!q)continue
  const s=.33+.67*Math.sqrt(q),dx=x-c.x,dy=y-c.y,ca=Math.cos(c.angle),sa=Math.sin(c.angle)
  const u=(dx*ca+dy*sa)/c.rx,v=(-dx*sa+dy*ca)/c.ry
  if(u*u+v*v>1.64*s*s)continue
  const theta=Math.atan2(v,u),lip=1+.12*Math.sin(theta*3+c.seed)+.07*Math.cos(theta*5-c.seed)+.06*Math.sin(theta+c.seed)
  const r2=(u*u+v*v)/(s*s*lip*lip)
  if(r2<1)depth=Math.max(depth,c.depth*q*(1+.19*v-.12*u)*Math.pow(1-r2,.58))
 }
 return depth
}

export function cavityBlend(p:number){
 p=clamp(p);let k=0;while(k<CAVITY_STEPS.length-2&&p>CAVITY_STEPS[k+1]!)k++
 return {k,q:clamp((p-CAVITY_STEPS[k]!)/(CAVITY_STEPS[k+1]!-CAVITY_STEPS[k]!))}
}
// Match the rendered morph, so grains start at the actual evolving rock surface.
export function cavityDepth(x:number,y:number,p=1){
 const {k,q}=cavityBlend(p),a=stageDepth(x,y,CAVITY_STEPS[k]!)
 return q===0?a:a+(stageDepth(x,y,CAVITY_STEPS[k+1]!)-a)*q
}

const notch=(d:number,width:number)=>1-smooth(0,width,Math.abs(d))
// Keep face coordinates independent of erosion so that particles, mesh and
// annotations all refer to the same folded, jointed outcrop.
export function uncutPoint(x:number,y:number):[number,number,number]{
 const h=clamp((y+.08)/4.6),edge=Math.min(1,Math.abs(x)/5)**3
 const xx=x+edge*(.065*Math.sin(y*3.2+x)+.019*Math.cos(6*y)-Math.sign(x)*(.61*h*h-.22*(1-h)))
 const joint=xx+.15-.14*(y-2)+.05*Math.sin(5*y)
 // Ease the height variation near the steep shoulders to avoid folding the grid.
 const cap=xx+.72*(x-Math.sign(x)*.61*edge-xx)*edge
 const crest=4.57+.32*Math.sin(1.4*cap-1)+.15*Math.cos(3.4*cap)+.09*Math.sin(cap*8.1)
   +.055*Math.cos(cap*17)-.55*notch(cap-.12,.36)-.31*notch(cap+3.07,.22)
   -(xx<0?1.48:1.72)*smooth(3.1,4.72,Math.abs(cap))
 const yy=-.22+h*(4.78+(crest-4.56)*(.44+.56*h))
 const seam=y+.09*x+.065*Math.sin(2.3*x)
 const ledges=.092*notch(seam-.83,.12)+.074*notch(seam-3.43,.09)
 const fracture=.31*notch(joint,.17)+.18*notch(x+3.5-.1*y+.04*Math.sin(y*9),.115)*smooth(2.5,3.7,y)
 const z=1.31+.13*Math.sin(x*1.7+y*.52)+.095*Math.cos(x*2.7-y*1.8)+.055*Math.sin(y*5.3+.58*x)
   +.025*Math.sin(x*9.2+y*3.2)+.015*Math.sin(x*16-y*9)-ledges-fracture
   -.56*smooth(4.15,5,Math.abs(x))-.44*smooth(.84,1,h)+.38*(1-smooth(0,.23,h))
 return [xx,yy,z+smooth(.84,1,h)*(.97+.06*Math.sin(x*5)-z)*.73]
}
export function wallPoint(x:number,y:number,p:number):[number,number,number]{
 const point=uncutPoint(x,y)
 point[2]-=cavityDepth(x,y,p)
 return point
}
export function surfaceGrain(x:number,y:number,p:number,phase:number,incoming:boolean,spread=.5):[number,number,number]{
 const hit=wallPoint(x,y,p)
 if(incoming&&phase<.62){
  const q=phase/.62,d=(1-q)*(3.1+spread*1.6),xx=x-d*.57,yy=y+.16*Math.sin(q*Math.PI)
  return [hit[0]-d*.57,hit[1]+.16*Math.sin(q*Math.PI),Math.max(hit[2]+d,xx< -5?0:wallPoint(xx,yy,p)[2])+.035]
 }
 const f=incoming?(phase-.62)/.38:phase
 const dx=(incoming?.48+spread:.48+2.3*spread)*f,dy=f*(incoming?.63:.19)-f*f*(2.1+1.6*(1-spread))
 const z=Math.max(hit[2]+f*(1.3+spread),wallPoint(Math.min(5,x+dx),Math.max(0,y+dy),p)[2])+.045
 return [hit[0]+dx,Math.max(.04,hit[1]+dy),z]
}
