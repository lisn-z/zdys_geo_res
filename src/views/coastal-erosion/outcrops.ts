import * as THREE from 'three'
import {MarchingCubes} from 'three/examples/jsm/objects/MarchingCubes.js'
import {smooth} from './model'

// These neighbouring rock bodies are independent of the changing headland.
// Each is sampled all the way into the bed, including the underside of the arch.
export const stacks=[
  {x:232,z:226,base:23,height:73,lean:-8,aspect:.76},
  {x:295,z:157,base:19,height:65,lean:5,aspect:.79},
]
type Stack=typeof stacks[number]
export function stackAnchor(index:number):[number,number,number]{
  const s=stacks[index]!
  return [s.x+s.lean,s.height+1,s.z+2.3*Math.sin(4)]
}
type Solid=(x:number,y:number,z:number)=>number
export function pillar(s:Stack,x:number,y:number,z:number){
  const t=Math.max(0,y/s.height),u=x-s.x-s.lean*t,v=(z-s.z-2.3*Math.sin(t*4))/s.aspect
  const left=s.lean<0
  const edge=s.base*(1-.21*t-.24*smooth(.52,.96,t))-4.5*Math.exp(-(((y-1)/5)**2))
  // The first stack retains a broken cap. A steeper joint slices across
  // the second. Both remain continuous solids down to the seabed.
  const seam=1.35*Math.sin(u*.34+v*.15+y*.023)+1.1*Math.cos(v*.47-y*.036)
  const bedding=.9*Math.sin(y*.41+v*.04)+.56*Math.sin(y*1.13+x*.16)
  const facets=Math.max(Math.abs(u)*.97,Math.abs(v)*.94,Math.abs(.69*u+.67*v),Math.abs(.71*u-.67*v))
  const crown=left?Math.max(0,.82*u-.45*v-1.9,-.47*u-3.):Math.max(0,-1.34*u+.74*v,1.25*u-.4*v-2.)
  const joint=left?Math.abs(u+.21*v-4.-t*1.6):Math.abs(v-.18*u+3.-t*2.7)
  const rim=1-smooth(.7,2.6,joint)
  const height=s.height-y-crown+Math.min(0,seam)-rim*(left?8:4)
  return Math.min(y+40,height,edge+seam+bedding-facets-rim*3.-(left?4.6:2.8)*smooth(.82,1.02,t))
}
export function archRock(x:number,y:number,z:number){
  const u=(x-65)*.88-(z-350)*.475,v=(x-65)*.475+(z-350)*.88
  const ridge=5*Math.sin(u*.064)+2.4*Math.sin(u*.12+y*.036)
  const width=27+5*Math.cos(u*.078)+7*smooth(35,150,-u)
  const rough=1.75*Math.sin(u*.25+y*.031)+.83*Math.sin(y*.53+v*.1)+.45*Math.sin(u*.66+y*.79)
    +smooth(8,35,y)*(1.8*Math.sin(u*.11+v*.06)-4*Math.pow(Math.abs(Math.sin(u*.093+.007*y)),10))
  const top=73+7*Math.sin(.049*u+.5)+3*Math.sin(.16*v+.14*u)-.009*v*v+24*smooth(66,166,-u)-17*smooth(37,90,u)
  const tip=1-Math.pow((u-58)/41,2)-Math.pow((v-ridge)/36,2)
  const shell=Math.min(y+37,top-y+rough,206+u,width-Math.abs(v-ridge)+rough-4*Math.exp(-(((y-2)/4.8)**2)),u>58?tip*17+rough:90)
  const arch=(u+2.8*Math.sin(y*.16)+.1*v)/47,vertical=(y-4+1.5*Math.sin(v*.22)+1.5*Math.sin(u*.22))/41
  return Math.min(shell,(arch*arch+vertical*vertical-1)*20+.6*rough)
}
export function outcropField(x:number,y:number,z:number){
  if(y>111||y< -41)return -100
  if(z>255&&z<500&&x<185&&x> -160)return archRock(x,y,z)
  for(const s of stacks)if(Math.abs(x-s.x)<42&&Math.abs(z-s.z)<40)return pillar(s,x,y,z)
  return -100
}
export function makeOutcrops(material:THREE.Material){
  const n=68,mc=new MarchingCubes(n,material,false,false,70000)
  mc.isolation=0
  function surface(center:THREE.Vector3,scale:THREE.Vector3,solid:Solid){
    const {x,y,z}=center
    for(let k=0;k<n;k++)for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      mc.field[i+j*n+k*n*n]=solid(x+scale.x*(i/n*2-1),y+scale.y*(j/n*2-1),z+scale.z*(k/n*2-1))
    }
    mc.normal_cache.fill(0);mc.update()
    const geometry=new THREE.BufferGeometry()
    for(const name of ['position','normal']){
      const data=mc.geometry.getAttribute(name).array.slice(0,mc.geometry.drawRange.count*3)
      geometry.setAttribute(name,new THREE.BufferAttribute(data,3))
    }
    return geometry.scale(scale.x,scale.y,scale.z).translate(x,y,z)
  }
  const arch=surface(new THREE.Vector3(10,35,379),new THREE.Vector3(170,90,135),archRock)
  const columns=stacks.map(s=>surface(new THREE.Vector3(s.x,17,s.z),new THREE.Vector3(45,67,45),(x,y,z)=>pillar(s,x,y,z)))
  mc.geometry.dispose()
  return [arch,...columns]
}

// Find surf contacts from the same cross-section as the geometry. The long
// landward end of the arch is left out, as it is embedded in the cliff.
export function outcropContacts(){
  const contacts:number[][]=[]
  for(const {x,z} of [...stacks,{x:129,z:315},{x:-7,z:390}]){
    for(let i=0;i<80;i++){
      const angle=i*Math.PI/40,c=Math.cos(angle),s=Math.sin(angle)
      let a=0,b=0
      while(b<62&&outcropField(x+c*b,1,z+s*b)>0){a=b;b+=2}
      if(a===0||b>=62)continue
      for(let j=0;j<6;j++){
        const m=(a+b)*.5
        if(outcropField(x+c*m,1,z+s*m)>0)a=m;else b=m
      }
      contacts.push([x+c*b,angle,z+s*b])
    }
  }
  return contacts
}
