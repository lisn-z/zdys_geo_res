import * as THREE from 'three'
import { smooth } from '@/components/common/landform-lab/math'

// 与地球运动共用 OSS 上的日面、夜面和银河全景。只取原始资源，不依赖另一个课件的代码。
const files={world:'Material.002_diffuse.jpg',lights:'emissive.jpg',galaxy:'milky-way-6k.jpg'}
const skyFragment=/* glsl */ `
varying vec3 ray;
uniform vec3 eyeKm;
uniform float km,clock,night,globeReady,starsReady,lightReady,observations,polar;
uniform sampler2D world,lights,galaxy;
const float PI=3.14159265359;
float hash(vec2 p){
  ivec2 q=ivec2(p);
  uint v=uint(q.x)*1664525u+uint(q.y)*1013904223u;
  v=(v^(v>>16u))*2246822519u;
  v=(v^(v>>13u))*3266489917u;
  return float(v^(v>>16u))*(1./4294967296.);
}
float noise(vec2 p){
  vec2 b=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(b),hash(b+vec2(1.,0.)),f.x),mix(hash(b+vec2(0.,1.)),hash(b+1.),f.x),f.y);
}
vec2 sphere(vec3 p){
  return vec2(atan(p.x,-p.z)/6.2831853+.5, .5+asin(clamp(p.y,-1.,1.))/PI);
}
vec3 starfield(vec3 d){
  vec2 st=sphere(d)*vec2(2.,1.);
  vec2 cell=st*470.;
  float seed=hash(floor(cell));
  float star=smoothstep(.992,1.,seed)*(1.-smoothstep(.02,.45,length(fract(cell)-.5)))
    *(1.-smoothstep(.42,1.4,length(fwidth(cell))));
  vec3 nebula=texture2D(galaxy,vec2(st.x*.5,st.y)).rgb;
  float glow=.16*exp(-abs(d.y-.23+.29*d.x)*6.)*noise(st*9.);
  return vec3(.0011,.003,.009)+mix(vec3(.11,.23,.38)*glow,nebula*.36,starsReady)+star*.67;
}
vec3 terrain(vec3 n,vec3 d,float altitude){
  // 普通剖面位于东亚中纬度。进入热层后自动过渡到高纬夜侧。
  float lat=mix(.52,1.17,polar), lon=1.985;
  vec3 local=vec3(n.x,n.y*sin(lat)-n.z*cos(lat),n.y*cos(lat)+n.z*sin(lat));
  vec2 uv=vec2(.5+(atan(local.x,local.z)+lon)/6.2831853,.5+asin(local.y)/PI);
  float n1=noise(uv*41.)*.55+noise(uv*98.)*.27+noise(uv*160.)*.18;
  vec3 tex=mix(mix(vec3(.012,.096,.21),vec3(.118,.202,.109),smoothstep(.49,.52,n1)),texture2D(world,uv).rgb,globeReady);
  float close=1.-smoothstep(45.,490.,altitude);
  vec2 p=uv*650.;
  p+=vec2(noise(p*.61),noise(p*.72+8.3))*.63;
  float clouds=noise(p*.42)*.32+noise(p*1.3)*.33+noise(p*4.5)*.22+noise(p*10.2)*.13;
  float detail=noise(p*2.4)*.3+noise(p*13.2)*.7;
  tex=mix(tex,vec3(.043,.139,.168),.53*close)*(.92+detail*.17);
  tex=mix(tex,vec3(.95,.98,1.),smoothstep(.54,.82,clouds)*(.3+.62*close));
  vec3 sun=normalize(vec3(-.81,mix(.66,.34,smoothstep(220.,1900.,altitude)),-.52));
  float exposure=dot(sun,n);
  float sunlit=smoothstep(-.16,.26,exposure)*(1.-polar);
  vec3 city=texture2D(lights,uv).rgb*lightReady;
  vec3 lit=tex*(.44+1.25*max(0.,exposure));
  float ocean=smoothstep(-.02,.13,tex.b-tex.r);
  lit+=vec3(1.,.91,.72)*.43*ocean*pow(max(0.,dot(n,normalize(sun-d))),78.);
  vec3 day=mix(tex*vec3(.026,.05,.13)+city*.84,lit,sunlit);
  float angle=1.-max(0.,dot(n,-d));
  day=mix(day,vec3(.045,.265,.65),(.08+pow(angle,2.4)*.8)*(.45+.55*sunlit));
  day+=vec3(.13,.41,.66)*pow(angle,7.);
  return day;
}
vec3 curtain(vec3 d,float horizon){
  float az=atan(d.x,-d.z);
  float y=d.y+horizon;
  vec3 c=vec3(0.);
  for(int j=0;j<3;j++){
    float k=float(j);
    float x=az+.32*k;
    float arc=.075+.058*sin(3.3*x+clock*.21)+.037*sin(10.*x+clock*.28)+.033*k;
    float v=(y-arc)*(.85+.2*k);
    float curtain=exp(-max(0.,v)*11.)*smoothstep(-.025,.017,v);
    float w=x+.2*sin(x*3.+clock*.18)+.16*v;
    float threads=.23+.48*noise(vec2(w*47.,clock*.23))+.27*noise(vec2(w*155.,clock*.2));
    c+=mix(vec3(.012,.92,.47),vec3(.34,.089,.84),smoothstep(.04,.22,v))*curtain*threads;
  }
  return c;
}
vec3 meteor(vec3 d,float t,float offset){
  float age=fract(t*.21+offset);
  vec2 head=vec2(.66-1.24*age,.27-.47*age+.22*offset);
  vec2 delta=vec2(atan(d.x,-d.z),d.y)-head;
  float trail=dot(delta,vec2(.935,.355));
  float dis=abs(dot(delta,vec2(-.355,.935)));
  float intensity=exp(-length(delta)*125.)+step(0.,trail)*exp(-trail*9.)*exp(-dis*528.);
  return vec3(1.,.75,.44)*intensity*3.*smoothstep(.015,.16,age)*(1.-smoothstep(.51,.81,age));
}
void main(){
  vec3 d=normalize(ray), sun=normalize(vec3(-.63,.65,-.45));
  float solar=max(0.,dot(sun,d));
  float space=smoothstep(4.,49.,km);
  float b=length(eyeKm);
  float vertical=dot(d,eyeKm)/b;
  float limb=sqrt(max(0.,1.-pow(6371./b,2.)));
  float h=vertical+limb;
  vec3 blue=mix(vec3(.55,.812,.916),vec3(.016,.241,.632),smoothstep(-.06,.62,d.y));
  blue+=vec3(1.,.82,.53)*(.38*pow(solar,13.)+.44*pow(solar,170.)+smoothstep(.99976,.99992,solar));
  vec3 stars=starfield(d);
  blue*=mix(vec3(1.),vec3(.105,.235,.41),smoothstep(8.,38.,km)*smoothstep(.015,.46,h));
  vec3 col=mix(blue,stars,max(space,night));
  if(h<0.){
    float t=-vertical*b-sqrt(max(0.,(vertical*vertical-1.)*b*b+6371.*6371.));
    vec3 n=normalize(eyeKm+t*d);
    col=mix(vec3(.50,.742,.845),terrain(n,d,km),smoothstep(8.,48.,km));
    col=mix(col,vec3(.023,.041,.094),night);
  }
  // 切线光程较长，临边大气更亮。过渡连续，避免把各层画成实体隔板。
  float w=mix(.123,.009,smoothstep(15.,1500.,km))*min(1.,pow(9371./b,2.));
  float glow=exp(-abs(h)*1.85/w)*smoothstep(3.,40.,km);
  col+=glow*mix(vec3(.075,.338,.97),vec3(.53,.87,1.),exp(-abs(h)*8./w));
  if(observations>.5 && km>48.&& km<101.){
    col+=(meteor(d,clock,.28)+meteor(d,clock*.85,.79))*smoothstep(48.,60.,km)*(1.-smoothstep(83.,101.,km));
  }
  if(observations>.5 && polar>0.){
    col+=curtain(d,limb)*polar;
  }
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`
export function createSky(scene:THREE.Scene,redraw:()=>void,eyeKm:THREE.Vector3){
  const loader=new THREE.TextureLoader()
  const uniforms={
    eyeKm:{value:eyeKm},km:{value:0},clock:{value:0},night:{value:0},observations:{value:1},polar:{value:0},
    globeReady:{value:0},starsReady:{value:0},lightReady:{value:0},
    world:{value:null as THREE.Texture|null},lights:{value:null as THREE.Texture|null},galaxy:{value:null as THREE.Texture|null},
  }
  const sphere=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),new THREE.ShaderMaterial({
    uniforms,side:THREE.BackSide,depthTest:false,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;vec4 pos=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=pos.xyww;}`,
    fragmentShader:skyFragment,
  }))
  sphere.renderOrder=-100
  sphere.frustumCulled=false
  scene.add(sphere)
  let disposed=false
  const loaded=new Set<keyof typeof files>()
  function request(key:keyof typeof files,ready: 'starsReady'|'globeReady'|'lightReady'){
    if(loaded.has(key))return
    loaded.add(key)
    loader.load('/geo-resources-folder/images/'+files[key],map=>{
      if(disposed){map.dispose();return}
      map.colorSpace=THREE.SRGBColorSpace
      map.wrapS=THREE.RepeatWrapping
      if(key==='galaxy'){map.generateMipmaps=false;map.minFilter=THREE.LinearFilter}
      uniforms[key].value=map
      uniforms[ready].value=1
      redraw()
    },undefined,()=>{ if(!disposed)loaded.delete(key) })
  }
  let high=false
  return {
    update(km:number,time:number,night:number,features:boolean,polar:number){
      if((km>=5||night>0)&&!high){
        high=true
        request('world','globeReady')
        request('galaxy','starsReady')
        request('lights','lightReady')
      }else if(km<4&&night===0)high=false
      uniforms.km.value=km
      uniforms.night.value=night
      uniforms.polar.value=polar*smooth(75,94,km)*(1-smooth(480,530,km))
      uniforms.clock.value=time
      uniforms.observations.value=+features
    },
    dispose(){disposed=true;for(const key of loaded)uniforms[key].value?.dispose()},
  }
}
