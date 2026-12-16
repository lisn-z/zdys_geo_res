import {CAVE_Z,cliffCaveDepth,coastX,footX,clamp,smooth} from './model'

// A short observation of tidal exposure, independent of geological progress.
// The vertical range is illustrative, not a measured tide at a named coast.
export const LOW_TIDE_LEVEL=-8
export const TIDE_SECONDS=6
export function tideLevel(fraction:number){return LOW_TIDE_LEVEL*smooth(0,1,fraction)}
export function platformStart(z:number,e:number){return footX(z,e)-10-cliffCaveDepth(6,z)}
export function platformEnd(z:number){return coastX(z,0)+230}
export function platformHeight(x:number,z:number,e:number){
  const start=platformStart(z,e),t=clamp((x-start)/(platformEnd(z)-start))
  return -1.9-t*18+.5*Math.sin(z*.13+x*.071)
}
export function platformShoreX(z:number,e:number,seaLevel:number){
  return platformStart(z,e)+(platformEnd(z)-platformStart(z,e))*clamp((-1.9-seaLevel)/18)
}

/** A broad submerged rock apron, smoothly joining the shelf and offshore bed.
 * The inner -14 m support is retained for the baked roof-collapse motion. */
export function seaBedHeight(x:number,z:number,e:number){
  const end=platformEnd(z),offshore=Math.max(0,x-end)
  const shelf=platformHeight(Math.min(x,end),z,e)-offshore*.06
  const r=Math.hypot((x-110)/250,(z-5*Math.sin(x*.013))/195)+.04*Math.sin(x*.018)*Math.sin(z*.021)
  const apron=1-smooth(1.04,1.65,r)
  return shelf+Math.max(0,-14-shelf)*apron
}

// Same shelf profile as the terrain mesh. Foam and breakers follow its
// intersection with the water, so the dry platform has no floating surf.
export const PLATFORM_GLSL=/* glsl */`
float coastOriginalEdge(float z){return -220.+170.*sin(z*.0025)+70.*sin(z*.007+.2)+32.*sin(z*.018);}
float cliffCaveDepth(float y,float z){
  if(abs(z-${CAVE_Z}.)>34.||y>36.||y< -22.)return 0.;
  vec2 uv=vec2((z-${CAVE_Z}.+2.*sin(y*.19))/31.,(y-6.+1.5*sin(z*.4))/26.);
  return 44.*sqrt(max(0.,1.-dot(uv,uv)));
}
float coastShelf(vec2 p){float start=coastEdge(p.y)-10.-cliffCaveDepth(6.,p.y),end=coastOriginalEdge(p.y)+230.;float t=clamp((p.x-start)/(end-start),0.,1.);return -1.9-t*18.+.5*sin(p.y*.13+p.x*.071);}
float coastBed(vec2 p){
  float end=coastOriginalEdge(p.y)+230.;
  float h=coastShelf(vec2(min(p.x,end),p.y))-max(0.,p.x-end)*.06;
  float r=length(vec2((p.x-110.)/250.,(p.y-5.*sin(p.x*.013))/195.))+.04*sin(p.x*.018)*sin(p.y*.021);
  return h+max(0.,-14.-h)*(1.-smoothstep(1.04,1.65,r));
}
float coastShore(float z){float start=coastEdge(z)-10.-cliffCaveDepth(6.,z),end=coastOriginalEdge(z)+230.;return max(coastEdge(z)-cliffCaveDepth(coastSea,z)-3.,mix(start,end,clamp((-1.9-coastSea)/18.,0.,1.)));}
`
