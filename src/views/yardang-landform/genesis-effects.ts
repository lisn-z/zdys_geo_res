import * as THREE from 'three'
import { EARLY_CHANNELS, GENESIS_BASIN, sampleIncomingRiver, type FormationTimeline } from './timeline'
import type { Conditions } from './types'

const clamp=(x:number)=>Math.max(0,Math.min(1,x))
const hash=(i:number)=>{const x=Math.sin(i*127.13+31.7)*43758.5453;return x-Math.floor(x)}
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}

/** Lake water is clipped against the very same evolving ground as the lesson.
 * The lake never stands on an opaque plate; falling grains stop at that ground.
 * Seeking changes lake level and terrain. Only playback advances the currents.
 */
export function createGenesisEffects(surfaceHeight:(x:number,z:number)=>number){
 const root=new THREE.Group();root.name='yardang-lake-and-initial-runoff'
 const basin=GENESIS_BASIN,nx=192,nz=168,waterPositions=new Float32Array((nx+1)*(nz+1)*3),beds=new Float32Array((nx+1)*(nz+1)),waterIndices:number[]=[]
 const plumeScale=basin.rx/1100
 const mouth=sampleIncomingRiver(.78),mouthAhead=sampleIncomingRiver(.9),mouthDirection=new THREE.Vector2(mouthAhead.x-mouth.x,mouthAhead.z-mouth.z).normalize()
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
  const k=j*(nx+1)+i;waterPositions[k*3]=basin.x+(i/nx*2-1)*basin.rx*1.1;waterPositions[k*3+2]=basin.z+(j/nz*2-1)*basin.rz*1.1
  if(i<nx&&j<nz)waterIndices.push(k,k+nx+1,k+1,k+1,k+nx+1,k+nx+2)
 }
 const waterGeo=new THREE.BufferGeometry();waterGeo.setAttribute('position',new THREE.BufferAttribute(waterPositions,3));waterGeo.setAttribute('aBed',new THREE.BufferAttribute(beds,1));waterGeo.setIndex(waterIndices)
 const waterMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
  uniforms:{uLevel:{value:80},uTime:{value:0},uDrying:{value:0},uFeed:{value:1},uPlumeScale:{value:plumeScale},uMouth:{value:new THREE.Vector4(mouth.x,mouth.z,mouthDirection.x,mouthDirection.y)}},
  vertexShader:'attribute float aBed;varying float vBed;varying vec2 vXZ;uniform float uLevel;void main(){vBed=aBed;vXZ=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x,uLevel,position.z,1.);}',
  fragmentShader:`varying float vBed;varying vec2 vXZ;uniform float uLevel;uniform float uTime;uniform float uDrying;uniform float uFeed;uniform float uPlumeScale;uniform vec4 uMouth;
   void main(){float depth=uLevel-vBed;if(depth<.08)discard;
    float shore=smoothstep(.08,.75,depth);float wave=.6*sin(vXZ.x*.043+vXZ.y*.027-uTime*.8)+.4*sin(vXZ.x*.061-vXZ.y*.034-uTime*.5);
    vec3 shallow=vec3(.12,.39,.40),deep=vec3(.035,.22,.28);
    vec3 color=mix(shallow,deep,smoothstep(1.,28.,depth)) + wave*.004;
    vec2 mouthDelta=(vXZ-uMouth.xy)/uPlumeScale;float along=dot(mouthDelta,uMouth.zw),across=dot(mouthDelta,vec2(-uMouth.w,uMouth.z));
    float spread=60.+max(0.,along)*.37;
    float plume=exp(-across*across/(spread*spread))*smoothstep(-80.,30.,along)*(1.-smoothstep(180.,650.,along))*uFeed;
    color=mix(color,vec3(.34,.28,.15),plume*.7);
    color=mix(color,vec3(.43,.48,.37),uDrying*.18);
    gl_FragColor=vec4(color,shore*.94);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`})
 const water=new THREE.Mesh(waterGeo,waterMat);water.name='retreating-lake-water';water.frustumCulled=false;water.renderOrder=2;root.add(water)

 // A continuous, bank-clipped river joins the lake. Its water level comes
 // from the same longitudinal profile that cuts the actual terrain channel.
 const riverRows=768,riverColumns=10,riverCount=(riverRows+1)*(riverColumns+1)
 const riverPos=new Float32Array(riverCount*3),riverBed=new Float32Array(riverCount),riverUV=new Float32Array(riverCount*2),riverIndices:number[]=[]
 const riverSamples=Array.from({length:riverRows+1},(_,i)=>{
  const t=i/riverRows,p=sampleIncomingRiver(t),a=sampleIncomingRiver(Math.max(0,t-.001)),b=sampleIncomingRiver(Math.min(1,t+.001)),d=new THREE.Vector2(b.x-a.x,b.z-a.z).normalize()
  return {...p,normalX:-d.y,normalZ:d.x}
 })
 for(let i=0;i<=riverRows;i++)for(let j=0;j<=riverColumns;j++){
  const p=riverSamples[i]!,k=i*(riverColumns+1)+j,across=j/riverColumns*2-1,width=p.halfWidth*1.65
  riverPos.set([p.x+p.normalX*across*width,p.level,p.z+p.normalZ*across*width],k*3);riverUV.set([p.t,across],k*2)
  if(i<riverRows&&j<riverColumns)riverIndices.push(k,k+riverColumns+1,k+1,k+1,k+riverColumns+1,k+riverColumns+2)
 }
 const riverGeo=new THREE.BufferGeometry();riverGeo.setAttribute('position',new THREE.BufferAttribute(riverPos,3));riverGeo.setAttribute('aBed',new THREE.BufferAttribute(riverBed,1));riverGeo.setAttribute('uv',new THREE.BufferAttribute(riverUV,2));riverGeo.setIndex(riverIndices)
 const riverMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{uTime:{value:0},uDrying:{value:0},uLake:{value:80}},
  vertexShader:`attribute float aBed;varying float vBed;varying float vLevel;varying vec2 vFlow;uniform float uDrying;
   void main(){vBed=aBed;vFlow=uv;vec3 p=position;p.y-=25.*uDrying*smoothstep(.25,.70,uv.x);vLevel=p.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
  fragmentShader:`varying float vBed;varying float vLevel;varying vec2 vFlow;uniform float uTime;uniform float uDrying;uniform float uLake;
   void main(){float depth=vLevel-vBed;if(depth<.08||vLevel<=uLake+.12&&vBed<uLake)discard;
    float edge=smoothstep(.08,.65,depth);float ripple=sin(vFlow.x*940.-uTime*6.+sin(vFlow.y*12.))*.015;
    vec3 color=mix(vec3(.12,.34,.34),vec3(.22,.29,.17),.25+vFlow.x*.25)+ripple;
    gl_FragColor=vec4(color,edge*.94*(1.-smoothstep(.78,1.,uDrying)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`})
 const river=new THREE.Mesh(riverGeo,riverMat);river.name='river-delivering-sediment-to-lake';river.frustumCulled=false;river.renderOrder=2;root.add(river)

 function particles(count:number,color:string,size:number){
  const p=new Float32Array(count*3),a=new Float32Array(count),g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('aOpacity',new THREE.BufferAttribute(a,1))
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uColor:{value:new THREE.Color(color)},uSize:{value:size}},
   vertexShader:'attribute float aOpacity;varying float vOpacity;uniform float uSize;void main(){vOpacity=aOpacity;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(uSize*320./max(35.,-mv.z),1.5,4.);}',
   fragmentShader:'varying float vOpacity;uniform vec3 uColor;void main(){float r=length(gl_PointCoord-vec2(.5));if(r>.5)discard;gl_FragColor=vec4(uColor,vOpacity*smoothstep(.5,.18,r));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'})
  const mesh=new THREE.Points(g,m);mesh.frustumCulled=false;mesh.renderOrder=3;root.add(mesh);return {p,a,g,m,mesh}
 }
 const sedimentCount=1400,sediment=particles(sedimentCount,'#d3b781',3.7),carried=particles(340,'#dbc193',2.6)
 const rainCount=820,rainPos=new Float32Array(rainCount*6),rainGeo=new THREE.BufferGeometry();rainGeo.setAttribute('position',new THREE.BufferAttribute(rainPos,3))
 const rainMat=new THREE.LineBasicMaterial({color:'#7799a8',transparent:true,opacity:.72,depthWrite:false}),rain=new THREE.LineSegments(rainGeo,rainMat);rain.name='early-rain';rain.frustumCulled=false;root.add(rain)
 // Each runoff line follows a measured downhill portion of the changing mesh.
 // Uphill stretches are omitted rather than letting water climb a ridge.
 const routes=EARLY_CHANNELS.map(route=>{
  const points:Array<{x:number;z:number}>=[]
  for(let i=1;i<route.length;i++){const a=route[i-1]!,b=route[i]!,steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.75)
   for(let j=0;j<steps;j++){const t=j/steps;points.push({x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t})}}
  const end=route[route.length-1]!;points.push({x:end[0],z:end[1]});return points
 })
 const routeSamples=routes.map(r=>r.map(p=>({...p,y:0,downhill:false})))
 const flowGeo=new THREE.BufferGeometry(),flowCapacity=routeSamples.reduce((n,r)=>n+r.length*6,0),flowPos=new Float32Array(flowCapacity)
 flowGeo.setAttribute('position',new THREE.BufferAttribute(flowPos,3))
 const flowMat=new THREE.LineBasicMaterial({color:'#63b2bd',transparent:true,opacity:.8,depthWrite:false}),flow=new THREE.LineSegments(flowGeo,flowMat);flow.frustumCulled=false;root.add(flow)
 let previousProgress=-1,refresh=0,settling=0,previousDt=0,previousVisible=false,previousConditions='',lastSedimentKey=''
 let time=0,sedimentTime=0
 function update(stage:FormationTimeline,waterDt:number,dt:number,conditions:Conditions,visible:boolean){
  time+=waterDt
  sedimentTime+=waterDt*(1-.7*stage.drying)
  root.visible=visible;if(!visible){previousVisible=false;return}
  water.visible=stage.progress<.34;river.visible=water.visible&&stage.drying<1;sediment.mesh.visible=stage.progress<.30;rain.visible=flow.visible=carried.mesh.visible=stage.runoff>.005&&conditions.runoff>0
  const feed=1-smooth(.05,.88,stage.drying)
  waterMat.uniforms.uLevel!.value=stage.waterLevel;waterMat.uniforms.uTime!.value=time;waterMat.uniforms.uDrying!.value=stage.drying
  waterMat.uniforms.uFeed!.value=feed;riverMat.uniforms.uTime!.value=time;riverMat.uniforms.uDrying!.value=stage.drying;riverMat.uniforms.uLake!.value=stage.waterLevel
  const progressChanged=previousProgress!==stage.progress,conditionsKey=JSON.stringify(conditions),conditionsChanged=conditionsKey!==previousConditions,restored=!previousVisible
  const jumped=previousProgress<0||Math.abs(stage.progress-previousProgress)>.01
  if(progressChanged)settling=.3
  else settling=Math.max(0,settling-dt)
  refresh+=dt
  // The terrain eases after seeking, even when playback is paused. Resample
  // while it settles and once more when it stops, capped at 15 Hz in playback.
  const stopped=dt===0&&previousDt>0
  if(jumped||restored||conditionsChanged||stopped||refresh>=1/15&&(progressChanged||settling>0)){
   if(water.visible){for(let k=0;k<beds.length;k++)beds[k]=surfaceHeight(waterPositions[k*3]!,waterPositions[k*3+2]!);waterGeo.getAttribute('aBed').needsUpdate=true}
   if(river.visible){for(let k=0;k<riverBed.length;k++)riverBed[k]=surfaceHeight(riverPos[k*3]!,riverPos[k*3+2]!);riverGeo.getAttribute('aBed').needsUpdate=true}
   if(flow.visible){let offset=0
    for(const route of routeSamples){for(const p of route)p.y=surfaceHeight(p.x,p.z)
     for(let i=0;i<route.length-1;i++){const a=route[i]!,b=route[i+1]!;a.downhill=b.y<=a.y+1e-4
      if(a.downhill){
       let lift=.13
       for(const t of [.25,.5,.75])lift=Math.max(lift,surfaceHeight(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t)-(a.y+(b.y-a.y)*t)+.08)
       flowPos.set([a.x,a.y+lift,a.z,b.x,b.y+lift,b.z],offset);offset+=6}}}
    flowGeo.setDrawRange(0,offset/3);flowGeo.getAttribute('position').needsUpdate=true}
   refresh=0
  }
  previousProgress=stage.progress;previousDt=dt;previousVisible=true;previousConditions=conditionsKey
  // The scene supplies a positive dt throughout terrain easing, including a
  // paused seek; stopped refreshes the final settled frame. With time, state
  // and terrain unchanged, keep the existing sediment buffers and bed samples.
  const sedimentKey=`${time}:${stage.progress}:${stage.waterLevel}:${stage.drying}`
  if(sediment.mesh.visible&&(sedimentKey!==lastSedimentKey||dt>0||stopped||restored||conditionsChanged)){
   for(let i=0;i<sedimentCount;i++){
    const q=(hash(i+17)+sedimentTime*(i<600?.04:.025))%1
    let x:number,z:number,level:number,fall:number
    if(i<600){
     const t=q*.82,p=riverSamples[Math.round(t*riverRows)]!,across=(hash(i+42)-.5)*p.halfWidth*.9
     x=p.x+p.normalX*across;z=p.z+p.normalZ*across;level=Math.max(stage.waterLevel,p.level-25*stage.drying*smooth(.25,.70,t));fall=.02
    }else if(i<1200){
     const along=q*600*plumeScale,across=(hash(i+42)-.5)*(75*plumeScale+along*.62)
     x=mouth.x+mouthDirection.x*along-mouthDirection.y*across;z=mouth.z+mouthDirection.y*along+mouthDirection.x*across;level=stage.waterLevel;fall=smooth(.18,.96,q)
    }else{
     const angle=hash(i+42)*Math.PI*2,r=Math.sqrt(hash(i+65))*.62
     x=basin.x+Math.cos(angle)*r*basin.rx;z=basin.z+Math.sin(angle)*r*basin.rz;level=stage.waterLevel;fall=smooth(.03,.9,q)
    }
    const bed=surfaceHeight(x,z),depth=level-bed,y=bed+.2+Math.max(0,depth-.8)*(1-fall)
    sediment.p.set([x,y,z],i*3);sediment.a[i]=depth>1?smooth(0,.035,q)*(1-smooth(.94,1,q))*.9*feed:0
   }
   sediment.g.getAttribute('position').needsUpdate=true;sediment.g.getAttribute('aOpacity').needsUpdate=true
   lastSedimentKey=sedimentKey
  }
  if(rain.visible){
   rainMat.opacity=.72*stage.runoff;flowMat.opacity=.78*stage.runoff
   for(let i=0;i<rainCount;i++){
    const x=-260+hash(i+10)*440,z=-260+hash(i+250)*640,base=surfaceHeight(x,z),q=(hash(i+540)+time*(.7+hash(i+600)*.25))%1,y=base+75*(1-q)
    const endX=x+.35,endZ=z+.18,endBed=surfaceHeight(endX,endZ),endY=Math.max(endBed+.08,y-3.7)
    let lift=0
    for(const t of [.25,.5,.75])lift=Math.max(lift,surfaceHeight(x+.35*t,z+.18*t)+.08-(y+(endY-y)*t))
    rainPos.set([x,y+lift,z,endX,endY+lift,endZ],i*6)
   }rainGeo.getAttribute('position').needsUpdate=true
   for(let i=0;i<340;i++){
    const route=routeSamples[i%routeSamples.length]!,q=(hash(i+1000)+time*.035)%1,index=Math.min(route.length-2,Math.floor(q*(route.length-1))),a=route[index]!,b=route[index+1]!,t=q*(route.length-1)-index
    const x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,y=surfaceHeight(x,z)+.28
    carried.p.set([x,y,z],i*3);carried.a[i]=a.downhill?stage.runoff*.85:0
   }carried.g.getAttribute('position').needsUpdate=true;carried.g.getAttribute('aOpacity').needsUpdate=true
  }
 }
 return {root,update,dispose(){waterGeo.dispose();waterMat.dispose();riverGeo.dispose();riverMat.dispose();for(const s of [sediment,carried]){s.g.dispose();s.m.dispose()}rainGeo.dispose();rainMat.dispose();flowGeo.dispose();flowMat.dispose()}}
}
