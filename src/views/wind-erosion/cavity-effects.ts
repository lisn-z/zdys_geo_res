import * as THREE from 'three'
import {hash,smooth} from './model'
import {POCKETS,surfaceGrain,wallPoint} from './cavity-model'

export function createCavityEffects(){
 const root=new THREE.Group(),sandCount=264,chips=132,count=sandCount+chips+POCKETS.length*2
 const positions=new Float32Array(count*3),opacity=new Float32Array(count),colors=new Float32Array(count*3),sizes=new Float32Array(count)
 const geometry=new THREE.BufferGeometry()
 geometry.setAttribute('position',new THREE.BufferAttribute(positions,3))
 geometry.setAttribute('aAlpha',new THREE.BufferAttribute(opacity,1))
 geometry.setAttribute('color',new THREE.BufferAttribute(colors,3))
 geometry.setAttribute('aSize',new THREE.BufferAttribute(sizes,1))
 const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,vertexColors:true,vertexShader:`
  attribute float aAlpha;attribute float aSize;varying float alpha;varying vec3 tint;varying float crystal;
  void main(){
   alpha=aAlpha;tint=color;crystal=step(aSize,0.);
   vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
   gl_PointSize=clamp(abs(aSize)*590./max(1.,-p.z),1.6,8.);
  }`,fragmentShader:`
  varying float alpha;varying vec3 tint;varying float crystal;
  void main(){
   vec2 uv=abs(gl_PointCoord-.5);
   float d=mix(length(uv),uv.x+uv.y,crystal);
   if(d>.5)discard;
   gl_FragColor=vec4(tint,alpha*(1.-smoothstep(.24,.5,d)));
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`})
 const particles=new THREE.Points(geometry,material);particles.frustumCulled=false;root.add(particles)
 const pale=new THREE.Color('#ffe0a6'),chip=new THREE.Color('#96582b'),salt=new THREE.Color('#fff7de'),flash=new THREE.Color('#fff6da').multiplyScalar(1.65)
 const seeds=Array.from({length:count},(_,i)=>{
  const niche=i<sandCount,c=POCKETS[i%POCKETS.length]!,a=hash(i+70)*Math.PI*2
  const r=niche?Math.sqrt(hash(i+832)):.18+hash(i+832)*.5
  const x=niche?-2.2+Math.cos(a)*1.74*r:c.x+Math.cos(a)*c.rx*r
  const y=niche?2.35+Math.sin(a)*.85*r+(x+2.2)*.09:c.y+Math.sin(a)*c.ry*r
  return {x,y,niche,phase:hash(i+492),speed:.27+hash(i+711)*.27,spread:hash(i+224),onset:c.onset}
 })
 let lastProgress=-1,lastTime=-1
 function update(progress:number,time:number,visible:boolean){
  root.visible=visible;if(!visible||progress===lastProgress&&time===lastTime)return
  lastProgress=progress;lastTime=time
  for(let i=0;i<count;i++){
   const s=seeds[i]!,phase=(time*s.speed+s.phase)%1
   if(i>=sandCount+chips){
    // Crystals form in moist pockets before the surrounding grains come loose.
    const growth=smooth(.085+s.onset*.35,.23+s.onset*.45,progress)*(1-smooth(.39+s.onset*.34,.63+s.onset*.39,progress))
    opacity[i]=growth*.96
    if(!growth)continue
    const p=wallPoint(s.x,s.y,progress);p[2]+=.037
    positions.set(p,i*3);salt.toArray(colors,i*3)
    sizes[i]=-(.053+.073*growth+Math.sin(time*3+s.phase*14)*.012)
   }else{
    const loose=s.niche?1:smooth(.19+s.onset*.65,.36+s.onset*.65,progress)
    opacity[i]=loose*smooth(0,.045,phase)*(1-smooth(.79,1,phase))*.95
    if(!loose)continue
    const point=surfaceGrain(s.x,s.y,progress,phase,s.niche,s.spread)
    positions.set(point,i*3)
    const impact=s.niche&&Math.abs(phase-.62)<.018
    const tint=impact?flash:s.niche&&phase<.62?pale:chip
    tint.toArray(colors,i*3)
    sizes[i]=impact?.14:s.niche&&phase<.62?.045+.039*s.spread:.073+.057*s.spread
   }
  }
  geometry.attributes.position!.needsUpdate=geometry.attributes.aAlpha!.needsUpdate=geometry.attributes.color!.needsUpdate=geometry.attributes.aSize!.needsUpdate=true
 }
 return {root,update,dispose(){geometry.dispose();material.dispose()}}
}
