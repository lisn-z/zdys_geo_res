import * as THREE from 'three'
import {clamp,groundHeight,hash,rockPoint,smooth,type Conditions} from './model'

export function createWindEffects(){
  const root=new THREE.Group(),count=1900,pos=new Float32Array(count*3),alpha=new Float32Array(count),sizes=new Float32Array(count)
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('aAlpha',new THREE.BufferAttribute(alpha,1));g.setAttribute('aSize',new THREE.BufferAttribute(sizes,1))
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{color:{value:new THREE.Color('#f4dab0')}},vertexShader:'attribute float aAlpha;attribute float aSize;varying float opacity;void main(){opacity=aAlpha;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(aSize*90./max(5.,-p.z),1.,5.);}',fragmentShader:'uniform vec3 color;varying float opacity;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(color,opacity*(1.-smoothstep(.15,.5,d)));}'})
  const particles=new THREE.Points(g,mat);particles.frustumCulled=false;root.add(particles)
  const flashG=new THREE.BufferGeometry(),fp=new Float32Array(90*3),fa=new Float32Array(90),fs=new Float32Array(90).fill(1.2);flashG.setAttribute('position',new THREE.BufferAttribute(fp,3));flashG.setAttribute('aAlpha',new THREE.BufferAttribute(fa,1));flashG.setAttribute('aSize',new THREE.BufferAttribute(fs,1));const impacts=new THREE.Points(flashG,mat);impacts.frustumCulled=false;root.add(impacts)
  function update(time:number,dose:number,c:Conditions,showSand:boolean,showWind:boolean,close:boolean){
    const moving=c.wind>0,hasSand=moving&&c.sand>0;particles.visible=hasSand&&showSand;impacts.visible=particles.visible
    const speed=[0,.65,1,1.45][c.wind]!,n=c.sand===2?count:Math.floor(count*.48)
    if(particles.visible){g.setDrawRange(0,n)
      for(let i=0;i<n;i++){
        const phase=(time*speed*(.22+hash(i+41)*.13)+hash(i+1))%1,fade=smooth(0,.06,phase)*(1-smooth(.90,1,phase));let x:number,y:number,z:number
        if(i%3!==0){
          const angle=-Math.PI*.94+hash(i+711)*Math.PI*.88,h=.12+Math.pow(hash(i+323),2.6)*2.8,p=rockPoint(h,angle,dose,c.rock),q=clamp(phase/.74)
          x=p[0];z=p[2]-(1-q)*18;y=(groundHeight(x,z)+.04)*(1-q)+(p[1]+.06)*q+Math.abs(Math.sin(q*Math.PI*5))*h*.3*(1-q)
          if(phase>.74){const b=(phase-.74)/.26;x=p[0]+Math.cos(angle)*b*(.45+hash(i)*.8);z=p[2]+Math.sin(angle)*b*1.5;y=Math.max(groundHeight(x,z)+.035,p[1]+.06+b*.16-b*b*(h+.5))}
        }else{x=(i%2===0?-1:1)*(5+hash(i+813)*19);z=-32+phase*64;y=groundHeight(x,z)+.025+Math.abs(Math.sin(phase*Math.PI*14))*Math.pow(hash(i+95),2.7)*1.8}
        pos.set([x,y,z],i*3);alpha[i]=fade*(close?.9:.64);sizes[i]=.65+hash(i+9)*.65
      }
      for(let i=0;i<90;i++){const a=-Math.PI*.94+hash(i+482)*Math.PI*.88,y=.12+Math.pow(hash(i+332),2.6)*2.6,p=rockPoint(y,a,dose,c.rock),phase=(time*speed*.9+hash(i+9))%1;fp.set([p[0]+Math.cos(a)*.025,p[1],p[2]+Math.sin(a)*.025],i*3);fa[i]=(1-smooth(0,.13,phase))*.6}
      g.attributes.position!.needsUpdate=g.attributes.aAlpha!.needsUpdate=g.attributes.aSize!.needsUpdate=true;flashG.attributes.position!.needsUpdate=flashG.attributes.aAlpha!.needsUpdate=true
    }

  }
  return {root,update,dispose(){g.dispose();mat.dispose();flashG.dispose()}}
}
