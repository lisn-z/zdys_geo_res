import {bedPair,center,iceSurface,mix,smooth,SOURCE,MAX_FRONT,type State} from './model'

// This band follows the left tributary, whose junction is downstream of the
// right tributary. Test a continuous, visible corridor on both incoming arms.
export const MEDIAL_JOIN_Z=-1360
export function medialX(z:number){const downstream=smooth(MEDIAL_JOIN_Z,MEDIAL_JOIN_Z+480,z);return center(z)-(68+Math.sin(z*.003)*19+Math.sin(z*.018)*4)*downstream}
type Sample={x:number;z:number;bed:[number,number,number]}
const sample=(x:number,z:number):Sample=>({x,z,bed:bedPair(x,z)})
const incoming:Sample[]=[]
for(let i=0;i<=80;i++){
  const t=i/80,x=mix(-1160,center(MEDIAL_JOIN_Z),t),z=mix(-2380,MEDIAL_JOIN_Z,t)
  for(const offset of [-12,0,12])incoming.push(sample(x+offset,z))
  const trunkZ=mix(SOURCE.z,MEDIAL_JOIN_Z,t)
  for(const offset of [-12,0,12])incoming.push(sample(center(trunkZ)+offset,trunkZ))
}
const downstream:Sample[]=[]
for(let z=MEDIAL_JOIN_Z+20;z<=MAX_FRONT;z+=20)downstream.push(sample(medialX(z),z))
function depth(p:Sample,s:State){const bed=mix(p.bed[0],p.bed[1],s.erosion)+p.bed[2]*s.deposit;return iceSurface(p.x,p.z,s,bed)-bed}
export interface MedialMoraine {strength:number;startZ:number;endZ:number;labelZ:number|null;connected:boolean}
const absent:MedialMoraine={strength:0,startZ:MEDIAL_JOIN_Z,endZ:MEDIAL_JOIN_Z,labelZ:null,connected:false}
let lastKey='',last=absent

/** One source of truth for the ice material, observation label and its button.
 * During retreat the existing band remains on surviving ice: separation of
 * tributaries does not instantly remove debris already carried downstream. */
export function medialMoraine(s:State):MedialMoraine{
  if(s.ice<=.00001)return absent
  const key=`${s.erosion}/${s.deposit}/${s.ice}`;if(key===lastKey)return last
  let contactDepth=Infinity
  for(const p of incoming){contactDepth=Math.min(contactDepth,depth(p,s));if(contactDepth<=8)break}
  const connected=contactDepth>8,previouslyFormed=s.deposit>0
  const strength=previouslyFormed?1:smooth(8,28,contactDepth)
  const formedEnd=MEDIAL_JOIN_Z+(MAX_FRONT-MEDIAL_JOIN_Z)*(previouslyFormed?1:smooth(8,120,contactDepth))
  let endZ=MEDIAL_JOIN_Z
  if(strength>0)for(const p of downstream){if(p.z>formedEnd||depth(p,s)<8)break;endZ=p.z}
  const length=endZ-MEDIAL_JOIN_Z
  lastKey=key
  last=length>40?{strength,startZ:MEDIAL_JOIN_Z,endZ,labelZ:length>=180&&strength>.25?MEDIAL_JOIN_Z+Math.min(520,length*.55):null,connected}:{...absent,connected}
  return last
}
