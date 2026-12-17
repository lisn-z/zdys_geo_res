import * as THREE from 'three'
import {Reflector} from 'three/examples/jsm/objects/Reflector.js'
import {makeWash} from './coastal-paint'
import {CAVE_Z,CLIFF_FAILURE, STACK_FAILURE,hash} from './model'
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
float coastPhase(vec2 p){return p.x*.057+p.y*.041+coastTime*1.35+.66*sin(p.y*.023)+.28*sin(p.x*.034+p.y*.026);}
float coastWave(vec2 p){float phase=coastPhase(p);float peak=pow(.5+.5*sin(phase),3.);float amp=min(coastAmp,max(.08,coastSea-coastBed(p))*.6);return amp*(1.75*peak-.5+.18*sin(p.x*.11-p.y*.063+coastTime*1.8)+.065*sin(p.y*.32+p.x*.17+coastTime*2.7));}
float stackRetreat(float x,float y){
  float crown=smoothstep(24.,62.,y)*(8.+2.1*sin(x*.6+y*.24)+1.3*sin(x*.13-y*.6));
  return smoothstep(184.,203.,x)*smoothstep(1.18,${STACK_FAILURE},coastDose)*(1.6+5.2*(1.-smoothstep(3.,15.,abs(y-4.)))+crown);
}
float coastDistance(vec2 p){
  float d=p.x-coastShore(p.y);
  if(p.x>-440.&&p.x<347.){
    float u=(coastSea-2.3)/4.8, notch=(1.+min(coastDose,1.)*4.)*exp(-u*u);
    float retreat=stackRetreat(p.x,coastSea);
    float tip=224.-retreat;
    float along=min(p.x,tip);
    float halfWidth=min(coastWidth(along)-notch-retreat,((224.-along)*.8+5.-retreat)/.45);
    vec2 coastal=vec2(p.x-tip,abs(p.y-coastCenter(along))-halfWidth);
    float side=length(max(coastal,vec2(0.)))+min(max(coastal.x,coastal.y),0.);
    float growth=min(coastDose,1.08);
    float rx=12.+growth*47.,ry=3.+growth*43.;
    float hole=rx*sqrt(max(0.,1.-pow(abs(coastSea-3.)/ry,2.)))-abs(p.x-128.-3.*sin(p.y*.05));
    float reach=coastWidth(128.)*(1.-growth/.69);
    if(coastDose>.035)side=max(side,min(hole,abs(p.y-coastCenter(p.x))-reach));
    d=min(d,max(side,-p.x-310.));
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
  const root=new THREE.Group(),abrasion=createCoastalAbrasion(),wash=makeWash()
  root.add(abrasion.root)
  // Preserve small cells in the breaker zone. The offshore mesh gradually
  // coarsens after the displacement has faded to the horizon.
  function axis(lo:number,hi:number,step:number){
    const line:number[]=[]
    for(let p=-12200;p<12200;){
      line.push(p)
      const dist=Math.max(lo-p,p-hi)
      p+=dist<=0?step:dist<450?20:dist<1150?59:dist<3000?175:520
    }
    return line
  }
  const xs=axis(-565,570,7),zs=axis(-585,630,7.5),nx=xs.length
  const vertices=new Float32Array(nx*zs.length*3),indices=new Uint32Array((nx-1)*(zs.length-1)*6)
  for(let j=0;j<zs.length;j++)for(let i=0;i<nx;i++){
    const a=j*nx+i
    vertices[a*3]=xs[i]!;vertices[a*3+1]=-zs[j]!
    if(i===nx-1||j===zs.length-1)continue
    indices.set([a,a+nx,a+1,a+1,a+nx,a+nx+1],(a-j)*6)
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3));geometry.setIndex(new THREE.BufferAttribute(indices,1))
  const size=renderer.capabilities.maxTextureSize>=2048?512:320
  const water=new Reflector(geometry,{
    textureWidth:size,textureHeight:size,multisample:0,clipBias:.0003,
    shader:{name:'Tidal sea',uniforms:{
      tDiffuse:{value:null},color:{value:new THREE.Color()},textureMatrix:{value:new THREE.Matrix4()},
    },vertexShader:waves+/* glsl */`
      uniform mat4 textureMatrix;
      varying vec4 mirror;
      varying vec3 world;
      varying float depth;
      void main(){
        vec2 p=vec2(position.x,-position.y);
        depth=max(0.,coastSea-coastBed(p));
        float amplitude=1.-smoothstep(520.,1540.,max(abs(p.x),abs(p.y)));
        vec3 displaced=vec3(position.xy,coastWave(p)*amplitude);
        world=(modelMatrix*vec4(displaced,1.)).xyz;
        mirror=textureMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(displaced,1.);
      }
    `,fragmentShader:waves+/* glsl */`
      varying vec4 mirror;
      varying vec3 world;
      varying float depth;
      uniform sampler2D wash,tDiffuse;
      uniform vec3 sun;
      void main(){
        vec2 p=world.xz;
        float r=distance(cameraPosition,world);
        float phase=coastPhase(p);
        float wave=min(1.,coastAmp*.77);
        float t=coastTime*wave;
        float nearView=1.-smoothstep(1100.,2750.,r);
        vec2 drift=vec2(t*.035,t*.02);
        vec4 swell=texture2D(wash,p*.0037+drift*.28);
        vec4 lines=texture2D(wash,vec2(p.x*.004-p.y*.004,p.x*.012+p.y*.013)+drift+swell.gb*.067);
        vec4 grain=texture2D(wash,vec2(p.x*.025,p.y*.037)+lines.rg*.12-drift*.92);
        float crest=pow(max(0.,sin(phase)),7.);
        float peak=.5+.5*sin(phase);
        vec2 slope=(swell.gb-.5)*.18+(lines.gb-.5)*.27+(grain.gb-.5)*.079;
        slope+=min(coastAmp,depth*.6)*2.625*peak*peak*cos(phase)*vec2(.057,.041);
        vec3 n=normalize(vec3(-slope.x*wave,1.,-slope.y*wave));
        vec3 eye=normalize(cameraPosition-world);
        float grazing=pow(1.-clamp(dot(n,eye),.0,1.),3.);
        float lit=clamp(dot(sun,n),.0,1.);
        float glints=pow(max(0.,dot(n,normalize(eye+sun))),82.);
        float d=coastDistance(p);
        float close=1.-smoothstep(1.,62.,max(0.,d));
        float tone=clamp(.89+.30*(swell.r-.5)+.22*(lines.g-.5)*wave+.31*(lit-.6),.61,1.24);
        vec3 shallow=mix(vec3(.217,.794,.624),vec3(.02,.565,.527),smoothstep(.2,6.,depth));
        vec3 body=mix(shallow,vec3(.007,.339,.511),smoothstep(4.,23.,depth+2.*(swell.r-.5)));
        body=mix(body,vec3(.004,.137,.381),smoothstep(22.,91.,depth));
        body*=tone*(1.-.16*close);
        vec2 uv=mirror.xy/mirror.w+wave*(slope*.1+vec2(0.,.006*(lines.b-.5)));
        vec3 reflected=texture2D(tDiffuse,clamp(uv,vec2(.001),vec2(.999))).rgb;
        float fresnel=.052+.29*grazing+.211*close;
        vec3 water=mix(body,reflected,fresnel);
        float flash=smoothstep(.72,.85,lines.g+.35*(swell.g-.5)+.11*grain.g);
        water+=vec3(1.,.961,.75)*wave*(glints*.61+.132*flash*nearView);
        // Fingers of foam around each rock, then a broken band at the next
        // crest. At low tide use the same bed as the exposed platform.
        float distanceToRim=max(.0,min(max(.0,d),depth*13.));
        float turbulence=.67*lines.g+.33*grain.b;
        float lengthScale=clamp(.76+.14*coastAmp,.7,1.5);
        float curl=distanceToRim/lengthScale+8.*(swell.r-.5)+4.*(turbulence-.5);
        float rim=(1.-smoothstep(.8,4.7,curl+2.*sin(phase)))*(.25+.73*smoothstep(.20,.52,turbulence));
        float edge=smoothstep(.29,.61,turbulence)*(1.-smoothstep(4.,18.,curl-6.*sin(phase-.35)));
        float impact=smoothstep(.71,.985,peak)*smoothstep(.32,.60,turbulence)*close;
        float broken=(1.-smoothstep(.25,1.45,abs(curl-13.-7.5*sin(phase))))*smoothstep(.26,.57,swell.g);
        float froth=max(max(rim*.92,edge*.88),max(impact,broken*.88));
        float caps=crest*smoothstep(1.8,4.6,coastAmp)*smoothstep(.55,.76,turbulence);
        float foam=clamp(max(froth,caps*.91)*wave*nearView,0.,.975);
        water=mix(water,vec3(.91,.996,.978),foam);
        float mist=1.-exp(-r*r*.000000225);
        water=mix(water,vec3(.438,.699,.809),mist);
        gl_FragColor=vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `},
  })
  const uniforms={coastTime:{value:0},coastAmp:{value:2.4},coastDose:{value:0},coastSea:{value:0}}
  Object.assign((water.material as THREE.ShaderMaterial).uniforms,uniforms,{wash:{value:wash},sun:{value:sun}})
  water.rotation.x=-Math.PI/2;water.frustumCulled=false;root.add(water)
  // Waves only distort the captured image. Keep the real planar reflection
  // until the camera, tide or cliff actually changes.
  const reflect=water.onBeforeRender,view=new THREE.Matrix4(),projection=new THREE.Matrix4()
  let previousDose=-1,previousSea=Infinity,lastCapture=-Infinity
  water.onBeforeRender=function(gl,scene,camera,geometry,material,group){
    const now=performance.now()
    if(view.equals(camera.matrixWorld)&&projection.equals(camera.projectionMatrix)
      &&previousSea===uniforms.coastSea.value&&previousDose===uniforms.coastDose.value)return
    if(now-lastCapture<56)return
    view.copy(camera.matrixWorld);projection.copy(camera.projectionMatrix);lastCapture=now
    previousSea=uniforms.coastSea.value;previousDose=uniforms.coastDose.value
    reflect.call(this,gl,scene,camera,geometry,material,group)
  }

  // A finite sheet rises against the actual cliff surface after crest impact,
  // then drains back. The cave opening is cut out of this sheet as well.
  const sheetPositions:number[]=[],kinds:number[]=[],sheetIndices:number[]=[]
  function addSheet(from:number,to:number,step:number,kind:number){const offset=sheetPositions.length/3,rows=Math.floor((to-from)/step)+1;for(let j=0;j<rows;j++)for(let i=0;i<=14;i++){sheetPositions.push(from+j*step,i/14,0);kinds.push(kind);if(j<rows-1&&i<14){const a=offset+j*15+i;sheetIndices.push(a,a+15,a+1,a+1,a+15,a+16)}}}
  addSheet(-100,222,2,1);addSheet(-100,222,2,-1);addSheet(-1200,CAVE_Z-42,6,0);addSheet(CAVE_Z-42,CAVE_Z+42,1.5,0);addSheet(CAVE_Z+42,1200,6,0)
  const sheetGeometry=new THREE.BufferGeometry();sheetGeometry.setAttribute('position',new THREE.Float32BufferAttribute(sheetPositions,3));sheetGeometry.setAttribute('aKind',new THREE.Float32BufferAttribute(kinds,1));sheetGeometry.setIndex(sheetIndices)
  const sheetMaterial=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:THREE.DoubleSide,vertexShader: waves+`
    attribute float aKind;varying vec3 vWorld;varying float vUp;varying float vPulse;varying float vKind;
    void main(){vec3 contact=aKind==2.?vec3(position.x,coastSea+1.,position.z):aKind==0.?cliffSurface(position.x,coastSea+1.):vec3(position.x,coastSea+1.,headSurface(position.x,coastSea+1.,aKind));float phase=coastPhase(contact.xz);float surge=pow(max(0.,sin(phase-.42)),1.6);float wet=smoothstep(-.3,1.2,coastSea-coastBed(contact.xz));float height=coastAmp*(.5+surge*5.6)*(aKind<0.?.52:1.)*wet;float y=coastSea-.6+position.y*height;
      vec3 p=aKind==0.?cliffSurface(position.x,y):vec3(position.x,y,headSurface(position.x,y,aKind));if(aKind==0.)p.x+=.39;else p.z+=aKind*.24;
      vWorld=p;vUp=position.y;vPulse=surge;vKind=aKind;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,fragmentShader:waves+`
    varying vec3 vWorld;varying float vUp;varying float vPulse;varying float vKind;
    void main(){if(vWorld.y<coastBed(vWorld.xz)||vKind!=0.&&missingHead(vWorld))discard;float grain=coastNoise(vWorld.xz*.43+vec2(vWorld.y*.31,coastTime*1.5));float streams=coastNoise(vWorld.xz*1.6+vec2(vWorld.y*.7,coastTime*2.));float alpha=(1.-smoothstep(.72,1.,vUp))*smoothstep(.18,.64,grain*.7+streams*.3)*(.13+vPulse*.68)*min(1.,coastAmp);if(vKind==0.)alpha*=.19+.81*smoothstep(22.,41.,abs(vWorld.z-${CAVE_Z}.));if(alpha<.015)discard;gl_FragColor=vec4(.84,.968,.98,alpha);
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
      vAlpha=smoothstep(0.,.09,age)*(1.-smoothstep(1.2,3.4,age))*.64*min(1.,coastAmp)*smoothstep(-.3,1.2,coastSea-coastBed(contact.xz));
      if(aKind==0.)vAlpha*=.33+.67*smoothstep(22.,42.,abs(p.z-${CAVE_Z}.));
      if(p.y<coastSea-.4||p.y<coastBed(p.xz)||abs(aKind)==1.&&missingHead(contact))vAlpha=0.;
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp((.84+aSeed.z*1.61)*487./max(1.,-mv.z),1.,8.);
    }`,fragmentShader:`varying float vAlpha;void main(){float r=length(gl_PointCoord-.5);float a=(1.-smoothstep(.13,.50,r))*vAlpha;if(a<.008)discard;gl_FragColor=vec4(.93,.986,.99,a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`})
  const spray=new THREE.Points(sprayGeometry,sprayMaterial);spray.frustumCulled=false;root.add(spray)
  return{root,update(time:number,waveLevel:number,e:number,seaLevel=0){uniforms.coastTime.value=time;uniforms.coastAmp.value=[0,.9,2.4,4.8][waveLevel]!;uniforms.coastDose.value=e;uniforms.coastSea.value=seaLevel;water.position.y=seaLevel;abrasion.update(time,e,waveLevel,seaLevel)},dispose(){abrasion.dispose();geometry.dispose();water.dispose();wash.dispose();sheetGeometry.dispose();sheetMaterial.dispose();sprayGeometry.dispose();sprayMaterial.dispose()}}
}
