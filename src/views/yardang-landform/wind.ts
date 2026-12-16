import * as THREE from 'three'
import type { SceneState } from './types'
import { createGroundDust } from './dust'

export function createWind(surface: (x:number,z:number)=>number) {
  const root = new THREE.Group(), count = 140, steps = 12
  const groundDust = createGroundDust(surface); root.add(groundDust.mesh)
  const positions = new Float32Array(count * steps * 2 * 3), alpha = new Float32Array(count * steps * 2), across = new Float32Array(alpha.length)
  const indices:number[]=[]
  for(let i=0;i<count;i++) for(let j=0;j<steps;j++) {
    const k=(i*steps+j)*2; across[k]=-1; across[k+1]=1
    if(j<steps-1)indices.push(k,k+1,k+2,k+1,k+3,k+2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('aAlpha',new THREE.BufferAttribute(alpha,1));geometry.setAttribute('aAcross',new THREE.BufferAttribute(across,1));geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:'attribute float aAlpha; attribute float aAcross; varying float vAlpha; varying float vAcross; void main(){vAlpha=aAlpha;vAcross=aAcross;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying float vAlpha; varying float vAcross; void main(){float feather=pow(max(0.0,1.0-abs(vAcross)),1.5); gl_FragColor=vec4(vec3(.9,.82,.65),vAlpha*feather); #include <tonemapping_fragment>\n#include <colorspace_fragment>}',
  })
  // Put preprocessor includes at the start of a line for all WebGL drivers.
  material.fragmentShader=material.fragmentShader.replace('; #include',';\n#include')
  const ribbons = new THREE.Mesh(geometry,material); ribbons.frustumCulled=false;root.add(ribbons)
  const dustPositions = new Float32Array(700*3), dustGeo=new THREE.BufferGeometry();dustGeo.setAttribute('position',new THREE.BufferAttribute(dustPositions,3))
  const dustMat = new THREE.PointsMaterial({color:'#ddbf86',size:.07,transparent:true,opacity:.44,depthWrite:false})
  dustMat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_particle_fragment>',`#include <map_particle_fragment>
    float radius=length(gl_PointCoord-vec2(.5));if(radius>.5)discard;diffuseColor.a*=smoothstep(.5,.06,radius);`)}
  const dust=new THREE.Points(dustGeo,dustMat);dust.frustumCulled=false;root.add(dust)
  let time=0
  const ribbonHeights=new Float32Array(count).fill(NaN)
  let previousLayout=''
  const hash=(i:number)=>{const v=Math.sin(i*12.9898+78.233)*43758.5453;return v-Math.floor(v)}
  function update(dt:number,state:SceneState,camera:THREE.PerspectiveCamera,exploring:boolean){
    root.visible=state.windVisible&&state.conditions.wind>0;if(!root.visible)return
    groundDust.update(dt,state,camera,exploring)
    time+=dt*(9+state.conditions.wind*7)
    const angle=state.conditions.direction*Math.PI/180,si=Math.sin(angle),co=Math.cos(angle)
    const span=exploring?260:1800,width=exploring?120:850
    const ox=exploring?Math.floor(camera.position.x/80)*80:0,oz=exploring?Math.floor(camera.position.z/80)*80:0
    const layout=`${state.conditions.direction},${exploring}`
    if(layout!==previousLayout){ribbonHeights.fill(NaN);previousLayout=layout}
    for(let i=0;i<count;i++){
      const u=(hash(i+10)-.5)*width,v=((hash(i+200)*span+time*(.8+hash(i+80)*.4))%span)-span/2
      const broad=i>=100,length=exploring?(broad?25:10)+(hash(i+5)*15):(broad?100:60)+hash(i)*70
      const envelope=Math.min(1,Math.max(0,(span/2-Math.abs(v))/(length+25)))
      const hx=u*co+v*si+ox,hz=-u*si+v*co+oz
      const lowGround=Math.min(surface(hx,hz),surface(hx-si*length,hz-co*length),surface(hx+co*15,hz-si*15),surface(hx-co*15,hz+si*15))
      const desiredHeight=lowGround+2.5+hash(i+65)*(exploring?5:13)
      ribbonHeights[i]=Number.isFinite(ribbonHeights[i])?ribbonHeights[i]!+(desiredHeight-ribbonHeights[i]!)*(1-Math.exp(-dt*2.8)):desiredHeight
      for(let j=0;j<steps;j++){
        const t=j/(steps-1),along=v-length*(1-t),cross=u+Math.sin(along*.018+i)*2
        const x=cross*co+along*si+ox,z=-cross*si+along*co+oz
        // Airborne paths stay smooth. A cliff depth-occludes a low trail instead
        // of forcing every sample to jump onto its roof like an ECG waveform.
        const y=ribbonHeights[i]!+Math.sin(along*.011+i)*.7
        const vx=camera.position.x-x,vy=camera.position.y-y,vz=camera.position.z-z
        let sx=-co*vy,sy=co*vx-si*vz,sz=si*vy;const l=Math.hypot(sx,sy,sz)||1
        const w=broad?(exploring?2.3:6):(exploring?.12:.6);sx=sx/l*w;sy=sy/l*w;sz=sz/l*w
        const k=(i*steps+j)*2;positions.set([x-sx,y-sy,z-sz,x+sx,y+sy,z+sz],k*3)
        const fade=Math.sin(Math.PI*t)**.6;alpha[k]=alpha[k+1]=fade*envelope*(broad?.045:.32)
      }
    }
    geometry.getAttribute('position').needsUpdate=true;geometry.getAttribute('aAlpha').needsUpdate=true
    dustGeo.setDrawRange(0,[180,400,700][state.conditions.sand]??400)
    for(let i=0;i<700;i++){
      const v=((hash(i+600)*span+time*1.3)%span)-span/2,u=(hash(i+900)-.5)*width
      const x=u*co+v*si+ox,z=-u*si+v*co+oz
      dustPositions.set([x,surface(x,z)+.12+Math.abs(Math.sin(time*.9+i))*1.1,z],i*3)
    }
    dustGeo.getAttribute('position').needsUpdate=true
  }
  return{root,update,dispose(){geometry.dispose();material.dispose();dustGeo.dispose();dustMat.dispose();groundDust.dispose()}}
}
