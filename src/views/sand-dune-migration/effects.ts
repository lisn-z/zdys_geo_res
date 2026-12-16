import * as THREE from 'three'
import {duneGLSL} from './terrain'
import {H0,baseHeight,heroHeight,ridgeAt,tracePoint,seeded,type DuneState} from './model'
export function createSandEffects(){
  function fadedLine(color:string,opacity:number){return new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{lineColor:{value:new THREE.Color(color)},lineOpacity:{value:opacity}},vertexShader:`attribute vec3 color;varying float fade;void main(){fade=color.r;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform vec3 lineColor;uniform float lineOpacity;varying float fade;void main(){gl_FragColor=vec4(lineColor,fade*lineOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`})}
  const root=new THREE.Group(),state={value:new THREE.Vector4(H0,230,0,1)},time={value:0},flux={value:1},pointScale={value:700}
  const count=5600,seed=new Float32Array(count*3),positions=new Float32Array(count*3)
  for(let i=0;i<count;i++){seed.set([seeded(i+43),seeded(i+890),seeded(i+4829)],i*3)}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('aSeed',new THREE.BufferAttribute(seed,3))
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{dState:state,dTime:time,dFlux:flux,dPointScale:pointScale},vertexShader:`
    attribute vec3 aSeed;uniform vec4 dState;uniform float dTime,dFlux,dPointScale;varying float opacity;varying float grainLight;${duneGLSL}
    void main(){
      float x=(aSeed.x*2.-1.)*dState.y*.96;vec3 r=ridge(x,dState);
      float len=r.y/slip(x,dState);bool creep=aSeed.z>.80;float q=fract(aSeed.y+dTime*(.026+dFlux*.022)*(creep?.48:1.));
      float z;float lift;
      if(q<.66){float t=q/.66;z=r.x-r.z*1.6+r.z*1.6*t;lift=.06+(creep?0.:abs(sin(t*155.+aSeed.z*6.28))*(.28+aSeed.z*.8)*(1.-sm(.60,.66,q)));}
      else{float t=clamp((q-.66)/.24,0.,1.);z=r.x+len*(1.-(1.-t)*(1.-t));lift=.06+aSeed.z*.12*(1.-t);}
      vec3 p=vec3(x,base(vec2(x,z))+dune(vec2(x,z),dState)+lift,z);
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp((.20+aSeed.z*.24)*dPointScale/max(1.,-mv.z),1.0,4.0);
      opacity=sm(0.,.04,q)*(1.-sm(.95,1.,q))*min(1.,dFlux*1.6);grainLight=aSeed.z;
    }`,fragmentShader:`varying float opacity;varying float grainLight;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;gl_FragColor=vec4(mix(vec3(.20,.105,.035),vec3(.98,.83,.54),grainLight),opacity*(1.-smoothstep(.45,1.,r))*.92);}`})
  const grains=new THREE.Points(geometry,material);grains.frustumCulled=false;root.add(grains)
  // Sliding fans stay on the lee face, descending from the crest to the toe.
  const slideGeometry=new THREE.BufferGeometry(),slidePositions=new Float32Array(18*14*2*3),slideColors=new Float32Array(slidePositions.length)
  slideGeometry.setAttribute('position',new THREE.BufferAttribute(slidePositions,3));slideGeometry.setAttribute('color',new THREE.BufferAttribute(slideColors,3))
  const slideMaterial=fadedLine('#e1c08a',.34)
  const slides=new THREE.LineSegments(slideGeometry,slideMaterial);slides.frustumCulled=false;root.add(slides)
  const traceGeometry=new THREE.BufferGeometry();traceGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(61*3),3))
  const traceMaterial=new THREE.LineBasicMaterial({color:'#ffe1a0',transparent:true,opacity:.94,depthTest:false}),trail=new THREE.Line(traceGeometry,traceMaterial)
  trail.frustumCulled=false;trail.renderOrder=10;root.add(trail)
  const tracer=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),new THREE.MeshBasicMaterial({color:'#fff1b3',depthTest:false}));tracer.renderOrder=11;root.add(tracer)
  const guideGeometry=new THREE.BufferGeometry(),guideMaterial=new THREE.LineDashedMaterial({color:'#725026',dashSize:4,gapSize:3,transparent:true,opacity:.62,depthTest:false}),guide=new THREE.Line(guideGeometry,guideMaterial);guide.frustumCulled=false;guide.renderOrder=9;root.add(guide)
  const originGeometry=new THREE.BufferGeometry(),originMaterial=new THREE.LineDashedMaterial({color:'#e8dcca',dashSize:8,gapSize:6,transparent:true,opacity:.70}),origin=new THREE.Line(originGeometry,originMaterial);origin.frustumCulled=false;root.add(origin)
  let guideKey=''
  let key=''
  return {root,update(s:DuneState,t:number,options:{sand:boolean;trace:boolean;origin:boolean;section:boolean;scale:number}){
    state.value.set(s.height,s.width,s.z,s.shape);time.value=t;flux.value=s.flux;pointScale.value=options.scale
    grains.visible=options.sand&&s.flux>0&&!options.section;slides.visible=options.sand&&s.shape>.6&&s.flux>0&&!options.section
    guide.visible=trail.visible=tracer.visible=options.trace&&options.sand&&!options.section&&s.flux>0;origin.visible=options.origin
    const shapeKey=`${s.height},${s.width},${s.z},${s.shape}`
    if(slides.visible){let i=0;for(let j=0;j<18;j++){
      const lane=(seeded(j+167)*2-1)*s.width*.78,r=ridgeAt(lane,s),len=r.down
      const phase=(t*(.22+s.flux*.07)+seeded(j+900))%1,head=phase*1.15
      for(let k=0;k<14;k++)for(let edge=0;edge<2;edge++){
        const q=Math.max(0,Math.min(1,head-(k+edge)*.010)),x=lane+Math.sin(j*11)*(q*q)*s.height*.12,z=r.z+len*q
        const a=phase<.06||phase>.9||q===0||q===1?0:(1-k/14)*Math.sin(Math.PI*phase)
        slidePositions.set([x,heroHeight(x,z,s)+.12,z],i*3);slideColors.set([a*.94,a*.76,a*.48],i*3);i++
      }
    }slideGeometry.attributes.position!.needsUpdate=true;slideGeometry.attributes.color!.needsUpdate=true}
    if(trail.visible){if(guideKey!==shapeKey){guideKey=shapeKey;guideGeometry.setFromPoints(Array.from({length:361},(_,i)=>new THREE.Vector3(...tracePoint(i/360,s))));guide.computeLineDistances()}const phase=(t*.075*(.4+s.flux*.6))%1,p=traceGeometry.getAttribute('position') as THREE.BufferAttribute
      for(let i=0;i<=60;i++){const a=tracePoint(Math.max(0,phase-(60-i)*.0045),s);p.setXYZ(i,...a)}p.needsUpdate=true;tracer.position.set(...tracePoint(phase,s));tracer.scale.setScalar(Math.max(.8,s.height*.035))}
    const next=`${s.shape},${options.origin},${options.section}`
    if(key!==next&&options.origin){key=next;const initial={...s,height:H0,width:230,z:0,shape:1};const pts:THREE.Vector3[]=[];for(let i=0;i<=80;i++){const x=-230+i/80*460,r=ridgeAt(x,initial);pts.push(new THREE.Vector3(x,baseHeight(x,r.z)+.7,r.z))}originGeometry.setFromPoints(pts);origin.computeLineDistances()}
  },dispose(){geometry.dispose();material.dispose();slideGeometry.dispose();slideMaterial.dispose();traceGeometry.dispose();traceMaterial.dispose();guideGeometry.dispose();guideMaterial.dispose();tracer.geometry.dispose();(tracer.material as THREE.Material).dispose();originGeometry.dispose();originMaterial.dispose()}}
}
