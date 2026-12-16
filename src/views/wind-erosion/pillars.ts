import {clamp,smooth} from './model'

// Intersections of oblique joint faces, not radii of revolution. Each patch
// describes a resistant part of the bed, including splintered lower shoulders.
//               x    z   half widths   top    skew   crown tilt
const blocks=[
  [-9, -6, 12.1,11.8,57.4,.36, -.31],
  [-17,-14, 5.9, 6.5,37,  .51, -.43],
  [  1,-11, 5.2, 6.8,32,  .33,  .57],
  [-39,-16, 8.8,10.6,36, -.31,  .45],
  [-42,-10, 7.5, 6.9,26, -.21,  .28],
  [  6, 23, 6.6, 8.2,24,  .10, -.46],
  [ 26, 18,10.6, 8.4,47,  .54,  .36],
  [ 36, 19, 5.9, 6.1,30,  .31,  .52],
  [ 35,-20, 7.6, 8.2,16, -.28, -.54],
] as const

function resistantBed(x:number,z:number,rough:number,fold:number){
  let high=0,foot=0
  for(const [cx,cz,rx,rz,h,slope,tilt] of blocks){
    const dx=x-cx,dz=z-cz
    if(Math.abs(dx)>34||Math.abs(dz)>34)continue
    const u=dx+slope*dz,v=dz-.24*dx
    const a=Math.abs(u),b=Math.abs(v)
    const d=Math.min(rx-a-.13*v,rz-b+.09*u,
      .82*(rx+rz)-.96*a-.86*b+.14*u-.06*v,
      .98*rx+.38*rz+.82*u-.93*v)
    // Broken, low aprons grade into the exposed pavement. Along the wall,
    // narrow ribs alternate with shelves of more resistant beds.
    foot=Math.max(foot,(2.9+h*.093+1.35*rough+fold)*smooth(-14,-1,d+fold*2.3+rough))
    if(d< -4.5)continue
    const notch=smooth(-1.3,1.4,u-.28*v-rx*.23+rough)
    const crown=h+tilt*u+.15*v+rough+fold-(tilt<0?4.3:1.7)*notch
    const ledge=.72*fold-.44*rough
    const relief=.22*smooth(-4.5,-1.8,d)+.32*smooth(-2.1,.37,d+.54*ledge)
      +.27*smooth(.07,1.96,d-.38*ledge)+.19*smooth(1.65,4.72,d+.48*fold)
    high=Math.max(high,crown*relief)
  }
  return Math.max(foot,high)
}

const empty=()=>0

/** Cache the outcrop and joint locations once per mesh vertex. t is already
 * eased by the lesson clock. All the time-dependent terms remove material.
 * The surviving bed limits erosion, but can never exceed the original rock. */
export function preparePillar(x:number,z:number){
  if(Math.abs(x)>74||Math.abs(z)>62)return empty
  const fold=.68*Math.sin(.21*x+.09*z)+.34*Math.cos(.27*z-.06*x)
  const rough=.47*Math.sin(.69*x+.34*z+fold*1.9)+.35*Math.cos(.78*z-.38*x-fold)+.18*Math.sin(1.31*x-.66*z)
  const u=x+1.28*fold+.4*rough,v=z+.87*Math.sin(.15*x-.17*z)+.33*rough
  const flank=Math.min(55-u-.19*v,55+u-.08*v,39-v+.13*u,39+v-.08*u,
    75-.86*Math.abs(u)-Math.abs(v),62+.74*u+v)
    +2.7*Math.cos(.14*x+.08*z)+1.8*fold
  if(flank< -9)return empty
  const top=65-.14*Math.abs(u+9)-.13*Math.abs(v+5)+1.95*fold+.43*rough
  // Two intersecting sets of irregular fractures. The first winds through
  // (5.3,-29) near the exposed front edge of the outcrop.
  const along=Math.min(
    Math.abs(x-8-.16*(z+10)-1.37*Math.sin(.19*(z+10))-.33*Math.sin(.72*(z+10))),
    Math.abs(u+26+.16*z+.85*fold),
    Math.abs(u-42+.12*z)*1.3)
  const across=Math.min(Math.abs(v-8-.1*x-1.4*fold),Math.abs(v+24+.17*x))
  const joint=Math.min(along,across*1.22)
  const edge=flank-3.6*(1-smooth(0,4.1,joint))
  const scarp=top*(.19*smooth(-9,2,flank)+.81*smooth(-2,7,edge))
  const wear=1.01+.14*Math.cos(x*.081-z*.064)+.10*fold
  const notch=5.6*(1-smooth(.30,2.1,joint))
  const initial=Math.max(0,scarp-notch)
  const remnant=Math.min(initial,resistantBed(u,v,rough,fold))
  return (t:number)=>{
    const opening=1-smooth(.4+4.6*t,2.1+9.5*t,joint)
    const lowered=initial*(1-t*(wear+.25*t))-opening*36*t
    return Math.max(remnant,lowered)
  }
}

export function pillarHeight(x:number,z:number,t:number){
  return preparePillar(x,z)(t)
}

export function pillarLabels(p:number){
  if(p<.16)return [
    {id:'parent',title:'出露的层状岩体',note:'受节理分割的岩层中，不同部位抵抗侵蚀的能力有差异。',x:-10,z:-7},
    {id:'joint',title:'初始节理',note:'岩体原来就有裂隙，风化和侵蚀沿薄弱处发展。',x:5.3,z:-29},
    {id:'removal',title:'细颗粒移出',note:'风将松动的细颗粒带走。',x:35,z:-20},
  ]
  const late=p>=.72
  return [
    {id:'column',title:late?'风蚀柱':'抗蚀较强的岩体',note:'对比柱顶和周围地面的高度变化，岩柱是原岩残留下来的部分。',x:-9,z:-6},
    {id:'foot',title:late?'基岩相连':'柱体逐渐显露',note:'岩体下部仍与基岩相连，坡脚有较粗的岩屑。',x:1,z:-18},
    {id:'cut',title:late?'周围侵蚀面':'节理拓宽',note:'裂隙附近的岩石更易破碎，碎屑被移走，周围地面逐渐降低。',x:-19.9,z:-33},
  ]
}
