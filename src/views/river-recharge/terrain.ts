// All water, rocks and observation paths share this valley, in model units.
type Plan = [number,number]
const {abs,cos,sin,floor,max,min,hypot}=Math
export const mix=(a:number,b:number,t:number)=>a+(b-a)*t
// The last snow remains in sheltered high hollows after the lower slope
// has thawed. Terrain and canopy share the same seasonal elevation band.
export const snowLine=(cover:number)=>41-30.2*Math.pow(max(0,cover),.3)
export function smooth(a:number,b:number,x:number){
  const t=min(1,max(0,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
export function rand(i:number,k:number){
  let v=Math.imul(i,198491317)^Math.imul(k,6542989)
  v=Math.imul(v^(v>>>13),1597334677)
  return ((v^(v>>>16))>>>0)/4294967296
}
export function noise(x:number,z:number){
  const i=floor(x),k=floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-k)
  return mix(mix(rand(i,k),rand(i+1,k),u),mix(rand(i,k+1),rand(i+1,k+1),u),v)
}
const ridge=(x:number,z:number)=>1-abs(2*noise(x,z)-1)
const meander=[[-52,-8],[-40,-3],[-30,-7],[-17,3],[-7,6],[8,-4],[13,-4],[25,5],[36,2],[50,-4],[69,8],[90,-6]] as const
export function riverX(z:number){
  if(z< -52)return -8+4*sin((z+52)*.14)
  for(let i=1;i<meander.length;i++){
    const [u,a]=meander[i-1]!,[v,b]=meander[i]!
    if(z<=v)return mix(a,b,smooth(u,v,z))
  }
  return -6+12*sin((z-90)*.056)
}

export const riverStart=-39
export const riverBed=(z:number)=>4.17+.09*max(0,8-z)-.09*max(0,z-16)
    +.0028*max(0,-z)**2+.00098*max(-z-15,0)**2
export const width=(z:number)=>2.65+2.81*smooth(-39,-7,z)+2.32*smooth(14,55,z)
    +.47*sin(z*.242)+.32*sin(z*.56+.3)
export const waterY=(z:number,discharge:number)=>riverBed(z)+(discharge>0?(.11+2*discharge**.55)*(.16+.84*smooth(-39,-30,z)):-.14)
export function lakeY(storage:number,discharge:number,lake:number){
  // 湖泊蓄量增加时湖面应上升，不能跟随退水中的河面下降。
  // 由蓄量结转公式可得：0.62 × 月末蓄量 − 下游流量 = (1/0.37 − 1.62) × 湖泊出流。
  // 右侧系数为正，故同一水位曲线能保证湖面与河面的高差方向符号正确。
  if(discharge===0)return 1.71
  return waterY(12,lake===0?discharge:storage)
}
export function lakeSurfaceY(t:number,storage:number,discharge:number,lake:number){
  return mix(lakeY(storage,discharge,lake),waterY(12,discharge),smooth(.59,.95,t))
}
export const lakePath=(t:number):Plan=>[-33+t*29,12+1.72*sin(t*Math.PI*2)]
// 让融水起点落在冰舌边缘以内，避免冰面和水带的渐隐段之间露出干土。
const iceOutlet=-53.4
const iceFraction=(z:number)=>(z-iceOutlet)/(riverStart-iceOutlet)
export const icePath=(t:number):Plan=>{
  const z=mix(iceOutlet,riverStart,t)
  return [riverX(z)+.95*sin(2*Math.PI*t),z]
}
export const snowPath=(t:number):Plan=>[22-19*t+2.11*sin(2*Math.PI*t),-36+19*t]
export const rainPath=(t:number):Plan=>[-26+(riverX(-5)+26)*t-2.8*sin(2*Math.PI*t),-23+18*t]
export function glacier(x:number,z:number){
  const up=-52-z
  if(up<-.6||up>43)return 0
  const w=4.68+.24*up+.72*cos(.56*up)
  const d=abs(x-iceX(z))/w
  return (1-smooth(.81,1.07,d))*smooth(-.6,2.35,up-1.6*d*d)*(1-smooth(29,43,up))
}
export const iceX=(z:number)=>-8+3.57*sin((z+52)*.185)+.108*(z+52)
export function lakeDist(x:number,z:number){
  const a=x+33+2.53*sin(.17*(z-12)),b=z-12
  return hypot(a/12.5,b/14.95) + .053*sin(x*.58+z*.2)+.026*sin(z*.88-x*.22)
}
export function tribDist(x:number,z:number){
  let gap=100
  if(z>=iceOutlet-1&&z<=riverStart+1)gap=abs(x-icePath(iceFraction(z))[0])
  if(z>=-37&&z<=-16)gap=min(gap,abs(x-snowPath((z+36)/19)[0]))
  if(z>=-24&&z<=-4)gap=min(gap,abs(x-rainPath((z+23)/18)[0]))
  return gap
}
export function lakeGap(x:number,z:number){
  if(x< -34||x> -3)return 100
  return abs(z-lakePath((x+33)/29)[1])
}

function bedrock(x:number,z:number){
  const raw=x-riverX(z),dx=abs(raw),r=width(z),datum=riverBed(z)
  const foot=smooth(5,38,dx),alpine=smooth(-11,-84,z)
  const warp=13*noise(x*.035,z*.021)+2.7*noise(x*.102,z*.094)
  const a=x-.61*z+warp,b=z+.37*x-.63*warp
  const folds=ridge(.028*a,.016*b)
  const spurs=ridge(.061*a,.035*b)
  const gully=ridge(.136*a,.071*b)
  const fine=noise(x*.241,z*.218)-.5
  const ridges=10.3*folds+5.6*spurs+3.2*gully
  const far=smooth(44,123,abs(x))
  const peak=alpine*(1+smooth(-54,-86,z))
  const side=foot*(.5+peak*.64+far*.9)
  const mountain=side*(ridges+3.2*fine-3.2)+far*16
  const near=mix(datum,15,smooth(-52,-88,z))
  let h=near+2.93+mountain+fine*.78
  // A saw-tooth headwall with a continuous ice tongue at the head of the valley.
  const north=smooth(-49,-91,z)
  const summit=11*ridge(x*.038+8,z*.023)+6.1*spurs+4*gully
  h+=north*(12.3+summit+6*cos(x*.20+z*.057))
  // Spur beneath each accumulation area, keeping the tributary thalwegs
  // below the adjacent shoulders, including close to the source.
  h+=(10+2.4*spurs)*(1-smooth(.32,1.36,hypot((x-23)/15,(z+36)/18)))
  h+=(7.4+1.8*folds)*(1-smooth(.33,1.45,hypot((x+25)/18,(z+23)/14)))
  h+=north*(1-smooth(1,20,hypot(x+16,z+88)))*(12+4*ridge(x*.21,z*.154))
  const bowl=abs(x-iceX(z))/(5.9+.24*(-52-z))
  const iceUp=-52-z
  if(iceUp>=-2&&iceUp<=49){
    const y=riverBed(-52)+1.89+.655*iceUp+1.7*ridge(.22*x,z*.17)+.42*fine+bowl*bowl
    h=mix(h,y,(1-smooth(.52,1.48,bowl))*smooth(-2,0,iceUp)*(1-smooth(34,49,iceUp)))
  }
  // The cultivated plain and town stand above the largest illustrated flood.
  if(x>9&&z>-5){
    const land=7.84-.063*z+.14*sin(x*.12+z*.09)
    const clear=smooth(9,15,x)*(1-smooth(33,47,x))*smooth(-5,6,z)*(1-smooth(42,58,z))
    h=mix(h,land,clear)
  }
  if(z>=-4&&z<58&&x< -11){
    const land=6.92-.056*z+.15*sin(x*.2)
    h=mix(h,land,smooth(29,35,z)*(1-smooth(47,57,z))*smooth(11,18,-x)*(1-smooth(27,42,-x)))
  }
  // Use a shallow cobble bed, with a fine inset thalweg. This is also
  // the floor that appears when supply is cut off.
  if(z>=-41){
    const scale=dx/(r+.51*fine+.32*sin(x*.46+z*.36))
    const bed=datum+2.32*scale**1.61+.18*fine
    h=mix(bed,max(h,datum+2.65),smooth(1.02,1.78,scale))
  }
  if(x< -3&&z>-10&&z<34){
    const d=lakeDist(x,z)
    const lakeFloor=1.36+3.97*d**2.44+.28*fine
    h=mix(lakeFloor,h,smooth(1.1,1.39,d))
    const seam=lakeGap(x,z)
    if(seam<4){
      const bed=3.08+.77*seam**1.5
      h=mix(min(h,bed),h,smooth(2.0,4,seam))
    }
  }
  function tributary(path:(t:number)=>Plan,t:number,source:number,reach:number,radius:number){
    if(t<-.14||t>1.055)return
    const [cx]=path(t)
    const gap=abs(x-cx)/radius
    if(gap>3.3)return
    const f=min(1,max(0,t))
    const y=mix(source,riverBed(reach),f)+.52*gap**1.75
    const w=(1-smooth(.52,3.3,gap))*smooth(-.14,0,t)*(1-smooth(1,1.055,t))
    h=mix(h,t>.88?min(h,y):y,w)
  }
  tributary(icePath,iceFraction(z),riverBed(iceOutlet),riverStart,1.59)
  tributary(snowPath,(z+36)/19,25.2,-17,2.25)
  tributary(rainPath,(z+23)/18,18.8,-5,3.01)
  if(z>=riverStart&&dx<r*1.55){
    // Keep the main thalweg open at both tributary junctions.
    // The inset channel stays wet at very low flow, even where successive
    // samples along a tight bend fall on opposite sides of a grid diagonal.
    const inset=(.64+.53*smooth(38,104,z))*(1-smooth(1,2.35,dx))
    h=min(h,datum+2.38*(max(0,dx-inset)/r)**1.57+.12*fine-.058*inset)
  }
  return h
}

// The same piecewise-linear surface is queried for streams, trees, roads
// and the ground mesh. Sampling the analytic noise directly would leave gaps.
function grid(isX:boolean){
  const values=[0]
  for(const side of [-1,1]){
    let t=.5
    while(t<=360){
      values.push(side*t)
      t+=t<(isX?34:38)?.5:t<(isX?59:91)?1:t<125?2:t<180?4:9
    }
  }
  return values.sort((a,b)=>a-b)
}
export const xs=grid(true),zs=grid(false)
export const levels=new Float32Array(xs.length*zs.length)
zs.forEach((z,j)=>xs.forEach((x,i)=>{levels[j*xs.length+i]=bedrock(x,z)}))
function index(a:number[],v:number){
  let l=0,r=a.length-1
  while(r-l>1){
    const m=(l+r)>>1
    if(a[m]!<=v)l=m
    else r=m
  }
  return l
}
export function groundY(x:number,z:number){
  const i=index(xs,x),j=index(zs,z),n=xs.length,k=j*n+i
  const u=(x-xs[i]!)/(xs[i+1]!-xs[i]!),v=(z-zs[j]!)/(zs[j+1]!-zs[j]!)
  return levels[k]!*(1-max(u,v))+levels[k+n+1]!*min(u,v)+levels[v>u?k+n:k+1]!*abs(v-u)
}

// 标注要落在看得见的地物上。用渲染网格的高度沿视线采样，容忍岸线的亚网格起伏。
export function visibleInValley([x,y,z]:[number,number,number],eye:{x:number,y:number,z:number}){
  const dx=eye.x-x,dy=eye.y-y,dz=eye.z-z
  const count=Math.ceil(Math.hypot(dx,dz))
  for(let i=1;i<count;i++){
    const t=i/count
    if(groundY(x+t*dx,z+t*dz)>y+t*dy+.45)return false
  }
  return true
}
