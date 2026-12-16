import * as THREE from 'three'
import {FORM_WINDS,renderedFormSurface,type DuneKind} from './dune-forms'
import {backgroundHeight,seeded,smooth,surfaceHeight,type DuneState} from './model'

interface WindState {kind:DuneKind;dune:DuneState;formProgress:number;formWind:number;wind:boolean;section:boolean;detailView:boolean}

/** Yardang's warm, feathered 3D wind ribbons, shared by all six dune forms. */
export function createDuneWind(surface?:(x:number,z:number)=>number){
  const root=new THREE.Group(),count=140,steps=12
  const positions=new Float32Array(count*steps*2*3),alpha=new Float32Array(count*steps*2),across=new Float32Array(alpha.length),indices:number[]=[]
  for(let i=0;i<count;i++)for(let j=0;j<steps;j++){const k=(i*steps+j)*2;across[k]=-1;across[k+1]=1;if(j<steps-1)indices.push(k,k+1,k+2,k+1,k+3,k+2)}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('aAlpha',new THREE.BufferAttribute(alpha,1));geometry.setAttribute('aAcross',new THREE.BufferAttribute(across,1));geometry.setIndex(indices)
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:'attribute float aAlpha;attribute float aAcross;varying float vAlpha;varying float vAcross;void main(){vAlpha=aAlpha;vAcross=aAcross;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying float vAlpha;varying float vAcross;void main(){float feather=pow(max(0.,1.-abs(vAcross)),1.5);gl_FragColor=vec4(vec3(.9,.82,.65),vAlpha*feather);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const ribbons=new THREE.Mesh(geometry,material);ribbons.frustumCulled=false;root.add(ribbons)
  const heights=new Float32Array(count).fill(NaN),pathX=new Float32Array(steps),pathZ=new Float32Array(steps)
  let time=0,previousLayout='',directionAge=1
  return {root,update(dt:number,state:WindState,camera:THREE.PerspectiveCamera,target:THREE.Vector3,viewportHeight:number){
    const main=state.kind==='barchan',strength=main?state.dune.flux:1
    root.visible=state.wind&&strength>0;if(!root.visible)return
    const angle=main?Math.PI/2:FORM_WINDS[state.kind as Exclude<DuneKind,'barchan'>][state.formWind%FORM_WINDS[state.kind as Exclude<DuneKind,'barchan'>].length]!.angle,dx=Math.cos(angle),dz=Math.sin(angle)
    const close=state.detailView,scale=main?Math.max(.38,state.dune.width/230):1.05
    const span=close?520:1520*scale,width=close?360:1080*scale,ox=close?target.x:0,oz=close?target.z:main?state.dune.z:0
    const layout=`${state.kind},${angle},${close}`
    if(layout!==previousLayout){heights.fill(NaN);previousLayout=layout;directionAge=0}
    time+=dt*(18+strength*24);directionAge+=dt
    const ground=surface||((x:number,z:number)=>main?surfaceHeight(x,z,state.dune,state.section):Math.max(backgroundHeight(x,z),renderedFormSurface(state.kind as Exclude<DuneKind,'barchan'>,x,z,state.formProgress)))
    const pixelScale=2*Math.tan(camera.fov*Math.PI/360)/Math.max(1,viewportHeight)
    for(let i=0;i<count;i++){
      const u=(seeded(i+10)-.5)*width,v=((seeded(i+200)*span+time*(.8+seeded(i+80)*.4))%span)-span/2,broad=i>=100
      const length=(close?(broad?43:22)+(seeded(i+5)*20):(broad?100:60)+seeded(i)*70)*scale
      const envelope=smooth(0,1,Math.min(1,(span/2-Math.abs(v))/(length+25)))*smooth(0,.32,directionAge)
      let highest=-Infinity
      for(let j=0;j<steps;j++){
        const t=j/(steps-1),along=v-length*(1-t),cross=u+Math.sin(along*.018+i)*2*scale
        const x=ox-dz*cross+dx*along,z=oz+dx*cross+dz*along;pathX[j]=x;pathZ[j]=z
        highest=Math.max(highest,ground(x,z),ground(x-dz*8,z+dx*8),ground(x+dz*8,z-dx*8))
      }
      const lift=(close?3:5)+seeded(i+65)*(close?9:24),desired=highest+lift
      heights[i]=Number.isFinite(heights[i])?heights[i]!+(desired-heights[i]!)*(1-Math.exp(-dt*3.2)):desired
      // A newly encountered high slope fades the trail while it rises; it never cuts through sand.
      const clearanceFade=smooth(.8,Math.max(3,lift*.7),heights[i]!-highest),level=Math.max(heights[i]!,highest+2)
      for(let j=0;j<steps;j++){
        const t=j/(steps-1),x=pathX[j]!,z=pathZ[j]!,y=level+Math.sin((v-length*(1-t))*.011+i)*.6
        const vx=camera.position.x-x,vy=camera.position.y-y,vz=camera.position.z-z,dist=Math.hypot(vx,vy,vz)
        let sx=-dz*vy,sy=dz*vx-dx*vz,sz=dx*vy;const norm=Math.hypot(sx,sy,sz)||1
        const halfWidth=broad?Math.max(close?1.8:3.6,dist*pixelScale*3.5):Math.max(.3,Math.min(1.5,dist*pixelScale*.78));sx=sx/norm*halfWidth;sy=sy/norm*halfWidth;sz=sz/norm*halfWidth
        const safeLift=Math.max(0,ground(x-sx,z-sz)+.8-(y-sy),ground(x+sx,z+sz)+.8-(y+sy)),k=(i*steps+j)*2
        positions.set([x-sx,y-sy+safeLift,z-sz,x+sx,y+sy+safeLift,z+sz],k*3)
        alpha[k]=alpha[k+1]=Math.sin(Math.PI*t)**.6*envelope*clearanceFade*(broad?.045:.42)
      }
    }
    geometry.attributes.position!.needsUpdate=true;geometry.attributes.aAlpha!.needsUpdate=true
  },dispose(){geometry.dispose();material.dispose()}}
}
