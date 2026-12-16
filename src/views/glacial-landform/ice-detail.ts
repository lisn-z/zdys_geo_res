import * as THREE from 'three'
import {center,hash,mix} from './model'

/** Irregular, discontinuous fractures across the main flow and its tributaries.
 * A depth mask drives both the visible material and shallow surface relief. */
export function createCrevasseTexture(){
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=2048
  const ctx=canvas.getContext('2d')!;ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height)
  const uv=(p:[number,number])=>[(p[0]+1750)/3500*canvas.width,(p[1]+3850)/5850*canvas.height]
  function fracture(points:Array<[number,number]>,width:number,depth:number){
    const p=points.map(uv)
    for(const [spread,value] of [[3,.08],[1.8,.24],[1,depth]]){
      ctx.fillStyle=`rgb(${Math.round(value!*255)},${Math.round(value!*255)},${Math.round(value!*255)})`
      const edges:Array<[number,number]>=[]
      for(const side of [1,-1])for(let k=0;k<p.length;k++){
        const i=side>0?k:p.length-1-k,a=p[Math.max(0,i-1)]!,b=p[Math.min(p.length-1,i+1)]!,here=p[i]!
        const dx=b[0]!-a[0]!,dy=b[1]!-a[1]!,len=Math.hypot(dx,dy)||1
        const taper=Math.pow(Math.sin(Math.PI*i/(p.length-1)),.6),edge=.65+hash(i+Math.round(points[0]![1]),side)*.65
        const half=width*canvas.width/3500*spread!*.5*taper*edge
        edges.push([here[0]!-dy/len*half*side,here[1]!+dx/len*half*side])
      }
      ctx.beginPath();edges.forEach((point,i)=>i?ctx.lineTo(...point):ctx.moveTo(...point));ctx.closePath();ctx.fill()
    }
  }
  // Curved, discontinuous fractures also cross the remnant cirque ice.
  for(let i=0;i<9;i++){
    const z=-3680+i*56,span=170+hash(i,127)*270,offset=(hash(i,139)-.5)*100,points:Array<[number,number]>=[]
    for(let j=0;j<=10;j++){
      const x=offset+span*(j/10-.5)
      points.push([center(z)+x,z+x*x*.0007+Math.sin(j*.55+i)*7])
    }
    fracture(points,3+hash(i,151)*4,.45+hash(i,157)*.35)
  }
  for(let i=0;i<64;i++){
    const z=-2920+i*65+hash(i,43)*78,start=-365+hash(i,23)*430,span=90+hash(i,36)*350
    const points:Array<[number,number]>=[]
    for(let j=0;j<=10;j++){
      const a=start+span*j/10,dz=a*a*.0007+Math.sin(j*.34+hash(i,83)*6)*18+(hash(i*11+j,14)-.5)*5
      points.push([center(z)+a,z+dz])
    }
    fracture(points,4+hash(i,72)*9,.50+hash(i,51)*.48)
    if(i%3===0){const origin=points[5]!;fracture([origin,[origin[0]+35,origin[1]+22],[origin[0]+65,origin[1]+30]],3,.45)}
  }
  for(const side of [-1,1])for(let i=0;i<16;i++){
    const ax=side<0?-1160:1130,az=side<0?-2380:-3320,bz=side<0?-1360:-2090,bx=center(bz),dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz)
    const t=.16+i*.047,x=mix(ax,bx,t),z=mix(az,bz,t),span=70+hash(i,47)*140,offset=(hash(i,53)-.5)*130
    const points:Array<[number,number]>=[]
    for(let j=0;j<=8;j++){const a=offset+span*(j/8-.5),bend=a*a*.0015;points.push([x+a*dz/len+bend*dx/len,z-a*dx/len+bend*dz/len])}
    fracture(points,4+hash(i,81)*6,.55+hash(i,91)*.4)
  }
  const texture=new THREE.CanvasTexture(canvas);texture.flipY=false;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=true
  return texture
}

export const crevasseFunctions=`
  uniform sampler2D gCrevasses;
  float fractureAt(vec2 p){return texture2D(gCrevasses,(p-vec2(-1750.,-3850.))/vec2(3500.,5850.)).r;}
  float detailedIce(vec2 p,float q,float erosion,float bed){
    float top=surface(p,q,erosion,bed);
    float exposed=(1.-sm(1080.,1380.,top))*sm(5.,28.,top-bed);
    // Relief is cut into sufficiently thick ice; it cannot punch through the
    // bed or lift the ice above its continuous downhill envelope.
    return top-min(max(0.,top-bed-2.),fractureAt(p)*8.*exposed);
  }
`
