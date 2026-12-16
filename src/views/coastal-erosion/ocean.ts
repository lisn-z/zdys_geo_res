import * as THREE from 'three'
import {Water} from 'three/examples/jsm/objects/Water.js'
import {CLIFF_FAILURE, STACK_FAILURE,hash} from './model'
import {PLATFORM_GLSL} from './tide'
import {createCoastalAbrasion} from './abrasion'
import {outcropContacts,stacks} from './outcrops'

const waves=/* glsl */`
uniform float coastTime;uniform float coastAmp;uniform float coastDose;uniform float coastSea;
float cliffDepth(float z){
  return (16.+1.8*sin(z*.14)+1.3*sin(z*.31))*(1.-smoothstep(22.,40.,abs(z+270.)))*smoothstep(.13,${CLIFF_FAILURE},coastDose);
}
float coastEdge(float z){float r=(z+270.)/215.;return -220.+170.*sin(z*.0025)+70.*sin(z*.007+.2)+32.*sin(z*.018)-min(coastDose,2.5)*26.*exp(-r*r)-cliffDepth(z);}
${PLATFORM_GLSL}
float coastWidth(float x){return (44.+7.*sin(x*.031)+3.*sin(x*.084))*(1.-.68*smoothstep(135.,235.,x));}
float coastCenter(float x){return 5.*sin(x*.013);}
float coastNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453),fract(sin(dot(i+vec2(1.,0.),vec2(127.1,311.7)))*43758.5453),f.x),mix(fract(sin(dot(i+vec2(0.,1.),vec2(127.1,311.7)))*43758.5453),fract(sin(dot(i+vec2(1.),vec2(127.1,311.7)))*43758.5453),f.x),f.y);}
float coastPhase(vec2 p){return p.x*.057+p.y*.041+coastTime*1.35+.18*sin(p.y*.013);}
float coastWave(vec2 p){float phase=coastPhase(p);float peak=pow(.5+.5*sin(phase),3.);float amp=min(coastAmp,max(.08,coastSea-coastBed(p))*.6);return amp*(1.75*peak-.5+.18*sin(p.x*.11-p.y*.063+coastTime*1.8)+.065*sin(p.y*.32+p.x*.17+coastTime*2.7));}
float stackRetreat(float x,float y){
  float crown=smoothstep(24.,62.,y)*(8.+2.1*sin(x*.6+y*.24)+1.3*sin(x*.13-y*.6));
  return smoothstep(184.,203.,x)*smoothstep(1.18,${STACK_FAILURE},coastDose)*(1.6+5.2*(1.-smoothstep(3.,15.,abs(y-4.)))+crown);
}
float coastDistance(vec2 p){
  float d=p.x-coastShore(p.y);
  if(p.x>-300.&&p.x<224.){
    float u=(coastSea-2.3)/4.8, notch=(1.+min(coastDose,1.)*4.)*exp(-u*u);
    float retreat=stackRetreat(p.x,coastSea);
    float halfWidth=min(coastWidth(p.x)-notch-retreat,((224.-p.x)*.8+5.-retreat)/.45);
    float side=max(p.x+retreat-224.,abs(p.y-coastCenter(p.x))-halfWidth);
    float rx=12.+min(coastDose,1.08)*47.;
    bool gap=coastDose>=.69&&abs(p.x-128.)<rx;
    if(coastDose>=1.08)gap=gap||(p.x>66.&&p.x<190.);
    if(!gap)d=min(d,side);
  }
  // The neighbouring headland has two feet. Keep breaking foam on the
  // rock margins without painting a solid stripe across the arch opening.
  vec2 local=p-vec2(65.,350.);
  float u=dot(local,vec2(.88,-.475)),v=dot(local,vec2(.475,.88));
  float across=abs(v-5.*sin(u*.064)-2.4*sin(u*.12))-23.-5.*cos(u*.078);
  float archFoot=max(max(across,47.-abs(u)),max(-206.-u,u-98.));
  d=min(d,archFoot);
  ${stacks.map(s=>`d=min(d,length((p-vec2(${s.x}.,${s.z}.))/vec2(1.,${s.aspect}))-${s.base-4}.);`).join('\n  ')}
  return d;
}
float headSurface(float x,float y,float signSide){
  float u=(y-2.3)/4.8, notch=(1.+min(coastDose,1.)*4.)*exp(-u*u);
  float retreat=stackRetreat(x,y);
  float z=coastCenter(x)+signSide*(coastWidth(x)-notch-retreat);
  for(int i=0;i<3;i++){float rough=1.25*sin(x*.21+y*.29)*sin(z*.19)+.65*sin(z*.63+y*.52);float w=min(coastWidth(x)-notch+rough-retreat,((224.-x)*.8+5.-retreat)/.45);z=coastCenter(x)+signSide*w;}return z;
}
bool missingHead(vec3 p){
  if(p.x>224.-stackRetreat(p.x,p.y))return true;
  if(coastDose>=${STACK_FAILURE}&&p.x>170.&&p.y>9.6+1.65*sin(p.x*.23+p.z*.13)+1.1*sin(p.z*.51-p.x*.12)+.1*(p.x-207.))return true;
  if(coastDose>.035){float growth=min(coastDose,1.08),rx=12.+growth*47.,ry=3.+growth*43.;vec2 uv=vec2((p.x-128.-3.*sin(p.z*.05))/rx,(p.y-3.)/ry);float ellipse=1.+.045*sin(p.y*.22+p.z*.11)+.03*sin(p.x*.19)-dot(uv,uv);float inner=coastWidth(128.)*(1.-growth/.69);if(ellipse>0.&&abs(p.z-coastCenter(p.x))>inner)return true;}
  float q=p.x+3.*sin(p.z*.07)+.06*(p.y-35.);return coastDose>=1.08&&q>66.&&q<190.&&p.y>7.;
}
vec3 cliffSurface(float z,float y){
  float u=(y-3.2)/5.4, notch=(2.+min(coastDose,1.)*6.)*exp(-u*u);
  float lip=coastDose<${CLIFF_FAILURE}?cliffDepth(z)*smoothstep(4.,18.,y):0.;
  return vec3(coastEdge(z)+lip-notch+2.1*sin(z*.11+y*.027)+.8*sin(z*.4+y*.7)-cliffCaveDepth(y,z),y,z);
}
`

export function createCoastalOcean(renderer:THREE.WebGLRenderer,sun:THREE.Vector3){
  const root=new THREE.Group(),abrasion=createCoastalAbrasion();root.add(abrasion.root);let disposed=false,loadedNormals:THREE.Texture|undefined
  const fallback=new THREE.DataTexture(new Uint8Array([128,128,255,255]),1,1);fallback.needsUpdate=true
  new THREE.TextureLoader().load('/geo-resources-folder/images/waternormals.jpg',texture=>{if(disposed){texture.dispose();return}texture.wrapS=texture.wrapT=THREE.RepeatWrapping;loadedNormals=texture;water.material.uniforms.normalSampler!.value=texture},undefined,()=>{})
  const xs:number[]=[],zs:number[]=[]
  for(let x=-9000;x<=9000;){xs.push(x);x+=x>=-750&&x<1250?5:160}
  for(let z=-9000;z<=9000;){zs.push(z);z+=Math.abs(z)<1500?7:160}
  const vertices:number[]=[],indices:number[]=[]
  for(let j=0;j<zs.length;j++)for(let i=0;i<xs.length;i++){vertices.push(xs[i]!,-zs[j]!,0);if(i<xs.length-1&&j<zs.length-1){const a=j*xs.length+i;indices.push(a,a+xs.length,a+1,a+1,a+xs.length,a+xs.length+1)}}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals()
  const water=new Water(geometry,{textureWidth:768,textureHeight:768,waterNormals:fallback,sunDirection:sun,sunColor:0xfff1dc,waterColor:0x087ca0,distortionScale:3.2,fog:false})
  water.rotation.x=-Math.PI/2;water.frustumCulled=false;root.add(water)
  const uniforms={coastTime:{value:0},coastAmp:{value:2.4},coastDose:{value:0},coastSea:{value:0}}
  Object.assign(water.material.uniforms,uniforms,{
    coastShallow:{value:new THREE.Color('#2ab3b0')},
    coastShelfColor:{value:new THREE.Color('#087ca0')},
    coastDeep:{value:new THREE.Color('#075185')},
  });water.material.uniforms.size!.value=2.5
  water.material.vertexShader=waves+water.material.vertexShader.replace('mirrorCoord = modelMatrix * vec4( position, 1.0 );','vec3 coastP=position;coastP.z=coastWave(vec2(position.x,-position.y));mirrorCoord=modelMatrix*vec4(coastP,1.);').replace('modelViewMatrix * vec4( position, 1.0 )','modelViewMatrix * vec4(coastP,1.)')
  water.material.fragmentShader='uniform vec3 coastShallow,coastShelfColor,coastDeep;\n'+waves+water.material.fragmentShader.replace('vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );',`
    float gx=coastWave(worldPosition.xz+vec2(.5,0.))-coastWave(worldPosition.xz-vec2(.5,0.));
    float gz=coastWave(worldPosition.xz+vec2(0.,.5))-coastWave(worldPosition.xz-vec2(0.,.5));
    vec3 surfaceNormal=normalize(vec3(noise.x*.9-gx,1.,noise.y*.9-gz));
  `).replace('vec3 outgoingLight = albedo;',`
    // Colour follows the same bed and tide as the exposed shore platform.
    // Retain sky/rock reflection at grazing angles without greying the whole sea.
    float depth=max(0.,coastSea-coastBed(worldPosition.xz));
    vec3 body=mix(coastShallow,coastShelfColor,smoothstep(1.5,18.,depth));
    body=mix(body,coastDeep,smoothstep(25.,100.,depth));
    body*=.88+.12*max(0.,dot(surfaceNormal,sunDirection));
    body*=mix(.70,1.,getShadowMask());
    float seaReflectance=clamp(reflectance*.68,.03,.68);
    vec3 seaColor=mix(body,reflectionSample,seaReflectance);
    seaColor+=specularLight/(vec3(1.)+specularLight)*.10;
    float d=coastDistance(worldPosition.xz),phase=coastPhase(worldPosition.xz);
    float coarse=coastNoise(worldPosition.xz*.13+vec2(coastTime*.37,-coastTime*.19));
    float fine=coastNoise(worldPosition.xz*.83-vec2(coastTime*.6,coastTime*.24));
    float lace=smoothstep(.3,.69,coarse*.65+fine*.35);
    float crest=pow(max(0.,sin(phase)),7.);
    float nearShore=exp(-pow(max(0.,d)/48.,1.25));
    float washDist=(d-8.-10.*sin(phase-.7))/21.;
    float wash=exp(-washDist*washDist);
    float foam=clamp((crest*nearShore*.88+wash*(.22+.46*coarse))*lace*min(1.,coastAmp),0.,.96);
    float whitecaps=crest*smoothstep(2.8,4.8,coastAmp)*smoothstep(.58,.76,coarse)*.45;
    vec3 outgoingLight=mix(seaColor,vec3(.82,.91,.94),max(foam,whitecaps));
  `)

  // A finite sheet rises against the actual cliff surface after crest impact,
  // then drains back. The cave opening is cut out of this sheet as well.
  const sheetPositions:number[]=[],kinds:number[]=[],sheetIndices:number[]=[]
  function addSheet(from:number,to:number,step:number,kind:number){const offset=sheetPositions.length/3,rows=Math.floor((to-from)/step)+1;for(let j=0;j<rows;j++)for(let i=0;i<=14;i++){sheetPositions.push(from+j*step,i/14,0);kinds.push(kind);if(j<rows-1&&i<14){const a=offset+j*15+i;sheetIndices.push(a,a+15,a+1,a+1,a+15,a+16)}}}
  addSheet(-100,222,2,1);addSheet(-100,222,2,-1);addSheet(-1200,1200,6,0)
  const sheetGeometry=new THREE.BufferGeometry();sheetGeometry.setAttribute('position',new THREE.Float32BufferAttribute(sheetPositions,3));sheetGeometry.setAttribute('aKind',new THREE.Float32BufferAttribute(kinds,1));sheetGeometry.setIndex(sheetIndices)
  const sheetMaterial=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:THREE.DoubleSide,vertexShader: waves+`
    attribute float aKind;varying vec3 vWorld;varying float vUp;varying float vPulse;varying float vKind;
    void main(){vec3 contact=aKind==2.?vec3(position.x,coastSea+1.,position.z):aKind==0.?cliffSurface(position.x,coastSea+1.):vec3(position.x,coastSea+1.,headSurface(position.x,coastSea+1.,aKind));float phase=coastPhase(contact.xz);float surge=pow(max(0.,sin(phase-.42)),1.6);float wet=smoothstep(-.3,1.2,coastSea-coastBed(contact.xz));float height=coastAmp*(.5+surge*5.6)*(aKind<0.?.52:1.)*wet;float y=coastSea-.6+position.y*height;
      vec3 p=aKind==0.?cliffSurface(position.x,y):vec3(position.x,y,headSurface(position.x,y,aKind));if(aKind==0.)p.x+=.24;else p.z+=aKind*.24;
      vWorld=p;vUp=position.y;vPulse=surge;vKind=aKind;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,fragmentShader:waves+`
    varying vec3 vWorld;varying float vUp;varying float vPulse;varying float vKind;
    void main(){if(vWorld.y<coastBed(vWorld.xz)||vKind!=0.&&missingHead(vWorld))discard;float grain=coastNoise(vWorld.xz*.43+vec2(vWorld.y*.31,coastTime*1.5));float streams=coastNoise(vWorld.xz*1.6+vec2(vWorld.y*.7,coastTime*2.));float alpha=(1.-smoothstep(.72,1.,vUp))*smoothstep(.18,.64,grain*.7+streams*.3)*(.15+vPulse*.72)*min(1.,coastAmp);if(alpha<.015)discard;gl_FragColor=vec4(.76,.84,.82,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`})
  const sheet=new THREE.Mesh(sheetGeometry,sheetMaterial);sheet.frustumCulled=false;root.add(sheet)

  const positions:number[]=[],seeds:number[]=[],sprayKinds:number[]=[]
  for(let i=0;i<6500;i++){const head=i<4700,kind=head?(i%5===0?-1:1):0;positions.push(head?-80+hash(i+1)*302:-1000+hash(i+31)*2000,0,0);seeds.push(hash(i+8),hash(i+19),hash(i+39));sprayKinds.push(kind)}
  for(const contact of outcropContacts())for(let j=0;j<5;j++){
    const k=sprayKinds.length
    positions.push(...contact);seeds.push(hash(k+8),hash(k+19),hash(k+39));sprayKinds.push(2)
  }
  const sprayGeometry=new THREE.BufferGeometry();sprayGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));sprayGeometry.setAttribute('aSeed',new THREE.Float32BufferAttribute(seeds,3));sprayGeometry.setAttribute('aKind',new THREE.Float32BufferAttribute(sprayKinds,1))
  const sprayMaterial=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,vertexShader:waves+`
    attribute vec3 aSeed;attribute float aKind;varying float vAlpha;
    void main(){vec3 contact=aKind==2.?vec3(position.x,coastSea+1.,position.z):aKind==0.?cliffSurface(position.x,coastSea+1.):vec3(position.x,coastSea+1.,headSurface(position.x,coastSea+1.,aKind));float phase=mod(coastPhase(contact.xz)-1.5708+aSeed.x*.9+6.28318,6.28318);float age=phase/1.35;float velocity=(6.+aSeed.y*5.)*sqrt(max(.001,coastAmp))*(aKind<0.?.6:1.);vec3 p=contact;p.y=coastSea+coastAmp*.45+velocity*age-4.9*age*age;float outward=(2.+aSeed.z*6.)*age;
      if(aKind==2.)p.xz+=vec2(cos(position.y),sin(position.y))*outward;
      else if(aKind==0.)p.x+=outward;else p.z+=aKind*outward;p.x+=(aSeed.x-.5)*age*2.;
      vAlpha=smoothstep(0.,.09,age)*(1.-smoothstep(1.2,3.4,age))*.58*min(1.,coastAmp)*smoothstep(-.3,1.2,coastSea-coastBed(contact.xz));
      if(p.y<coastSea-.4||p.y<coastBed(p.xz)||abs(aKind)==1.&&missingHead(contact))vAlpha=0.;
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp((2.2+aSeed.z*3.4)*650./max(1.,-mv.z),1.,25.);
    }`,fragmentShader:`varying float vAlpha;void main(){float r=length(gl_PointCoord-.5);float a=(1.-smoothstep(.03,.5,r))*vAlpha;if(a<.008)discard;gl_FragColor=vec4(.84,.89,.88,a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`})
  const spray=new THREE.Points(sprayGeometry,sprayMaterial);spray.frustumCulled=false;root.add(spray)
  return{root,update(time:number,waveLevel:number,e:number,seaLevel=0){uniforms.coastTime.value=time;uniforms.coastAmp.value=[0,.9,2.4,4.8][waveLevel]!;uniforms.coastDose.value=e;uniforms.coastSea.value=seaLevel;water.position.y=seaLevel;water.material.uniforms.time!.value=time*.48;abrasion.update(time,e,waveLevel,seaLevel)},dispose(){disposed=true;abrasion.dispose();geometry.dispose();fallback.dispose();loadedNormals?.dispose();water.material.uniforms.mirrorSampler!.value?.dispose();water.material.dispose();sheetGeometry.dispose();sheetMaterial.dispose();sprayGeometry.dispose();sprayMaterial.dispose()}}
}
