import * as THREE from 'three'
import {FORM_LAYOUT} from './landforms'
import {HEIGHT,clamp,hash,initialRadius,loss,smooth,type Conditions} from './model'
import {WALL_X} from './cavity-model'

type Field={id:string;x:number;z:number;width:number;span:number;length:number;height:number;thin:number;broad:number;count:number;dx:number;dz:number}
const FIELDS:Field[]=[
  {id:'mushroom',x:0,z:0,width:44,span:64,length:7,height:4.6,thin:.065,broad:.48,count:52,dx:0,dz:1},
  ...FORM_LAYOUT.map(f=>({id:f.id,x:f.x,z:f.z,width:270*f.scale,span:350*f.scale,length:40*f.scale,height:4+f.scale*4,thin:.09+f.scale*.18,broad:.65+f.scale,count:44,dx:0,dz:1})),
  // Match the wall's existing oblique incoming grains (+X, -Z).
  {id:'wall',x:WALL_X-1,z:3,width:13,span:22,length:4,height:4.6,thin:.045,broad:.30,count:32,dx:.496139,dz:-.868243},
]

/** Signed clearance from the evolving mushroom's actual radial profile. */
export function mushroomWindClearance(x:number,y:number,z:number,dose:number,rock:number){
  if(y<-.15||y>HEIGHT+.08)return 10
  let localY=clamp(y+.06,0,HEIGHT),angle=0,r=0
  for(let i=0;i<4;i++){
    const h=localY/HEIGHT,xx=x-.38*h*h,zz=(z-.17*Math.sin(h*3))/.88
    angle=Math.atan2(zz,xx);r=Math.hypot(xx,zz)
    localY=clamp(y+.06-(.26*Math.sin(angle*3)+.11*Math.sin(angle*7+h*8))*Math.sin(h*Math.PI),0,HEIGHT)
  }
  return r-(initialRadius(localY,angle)-clamp(dose)*loss(localY,angle,rock))
}

export function createWindRibbons(surface:(x:number,z:number)=>number){
  const root=new THREE.Group(),steps=12,seeds=FIELDS.flatMap((field,fi)=>Array.from({length:field.count},(_,i)=>({field,seed:i+fi*211,broad:i>=field.count*.76}))),count=seeds.length
  const positions=new Float32Array(count*steps*6),alpha=new Float32Array(count*steps*2),across=new Float32Array(alpha.length),indices:number[]=[],heights=new Float32Array(count).fill(NaN)
  for(let i=0;i<count;i++)for(let j=0;j<steps;j++){const k=(i*steps+j)*2;across[k]=-1;across[k+1]=1;if(j<steps-1)indices.push(k,k+1,k+2,k+1,k+3,k+2)}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('aAlpha',new THREE.BufferAttribute(alpha,1));geometry.setAttribute('aAcross',new THREE.BufferAttribute(across,1));geometry.setIndex(indices)
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:'attribute float aAlpha;attribute float aAcross;varying float vAlpha;varying float vAcross;void main(){vAlpha=aAlpha;vAcross=aAcross;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying float vAlpha;varying float vAcross;void main(){float feather=pow(max(0.0,1.0-abs(vAcross)),1.5);gl_FragColor=vec4(vec3(.9,.82,.65),vAlpha*feather);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  })
  const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;root.add(mesh)
  let time=0,lastWall=false
  function clearance(x:number,y:number,z:number,dose:number,rock:number){
    let clear=y-surface(x,z)
    if(Math.abs(x)<6&&Math.abs(z)<6)clear=Math.min(clear,mushroomWindClearance(x,y,z,dose,rock))
    // The cavity wall is a solid slab; fade before entering its warped front or roof.
    if(Math.abs(x-WALL_X)<6.5&&z>-3.5&&z<3&&y<6.1&&y>-1.2)clear=Math.min(clear,Math.max(Math.abs(x-WALL_X)-5.45,z-1.85,-2.4-z,y-5.05,-.15-y))
    return clear
  }
  function update(dt:number,c:Conditions,dose:number,camera:THREE.PerspectiveCamera,visible:boolean,wallMode:boolean){
    root.visible=visible&&c.wind>0
    if(c.wind>0)time+=dt*[0,.65,1,1.45][c.wind]!
    if(!root.visible)return
    if(lastWall!==wallMode){heights.fill(NaN);lastWall=wallMode}
    for(let i=0;i<count;i++){
      const item=seeds[i]!,f=item.field,s=item.seed,on=wallMode?f.id==='wall':f.id!=='wall',phase=(hash(s+80)+time*(f.id==='wall'?.17:.10)*( .8+hash(s+21)*.4))%1
      const u=(hash(s+18)-.5)*f.width,v=(phase-.5)*f.span,len=f.length*(.65+hash(s+62)*.75),halfWidth=item.broad?f.broad:f.thin,spawn=smooth(0,.10,phase)*(1-smooth(.88,1,phase))
      if(!on){alpha.fill(0,i*steps*2,(i+1)*steps*2);continue}
      const hx=f.x+u*f.dz+v*f.dx,hz=f.z-u*f.dx+v*f.dz
      const low=Math.min(surface(hx,hz),surface(hx-f.dx*len,hz-f.dz*len),surface(hx+f.dz*f.width*.2,hz-f.dx*f.width*.2),surface(hx-f.dz*f.width*.2,hz+f.dx*f.width*.2))
      const wanted=low+.75+hash(s+92)*f.height
      heights[i]=Number.isFinite(heights[i])?heights[i]!+(wanted-heights[i]!)*(1-Math.exp(-dt*2.8)):wanted
      for(let j=0;j<steps;j++){
        const t=j/(steps-1),along=v-len*(1-t)
        let cross=u+Math.sin(along*.08+s)*.22
        if(f.id==='mushroom')cross+=(u<0?-1:1)*2.7*Math.exp(-((along/6)**2))*Math.exp(-((u/6)**2))
        const x=f.x+cross*f.dz+along*f.dx,z=f.z-cross*f.dx+along*f.dz,y=heights[i]!+Math.sin(along*.10+s)*.13
        const vx=camera.position.x-x,vy=camera.position.y-y,vz=camera.position.z-z
        let sx=-f.dz*vy,sy=f.dz*vx-f.dx*vz,sz=f.dx*vy;const length=Math.hypot(sx,sy,sz)||1;sx=sx/length*halfWidth;sy=sy/length*halfWidth;sz=sz/length*halfWidth
        const k=(i*steps+j)*2;positions.set([x-sx,y-sy,z-sz,x+sx,y+sy,z+sz],k*3)
        const clear=Math.min(clearance(x,y,z,dose,c.rock),clearance(x-sx,y-sy,z-sz,dose,c.rock),clearance(x+sx,y+sy,z+sz,dose,c.rock))
        alpha[k]=alpha[k+1]=on?Math.sin(Math.PI*t)**.6*spawn*smooth(.10,.65,clear)*(item.broad?.045:.32):0
      }
    }
    geometry.attributes.position!.needsUpdate=geometry.attributes.aAlpha!.needsUpdate=true
  }
  return {root,update,dispose(){geometry.dispose();material.dispose()}}
}
