import * as THREE from 'three'
import { harbor } from './fishNorth'
import {coast,elevation} from './fishPeru'

const noise = /* glsl */`
  float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float noise(vec2 v){
    vec2 i=floor(v),f=fract(v);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
  }
  float fractal(vec2 p){
    float t=.54*noise(p);
    mat2 m=mat2(1.53,1.31,-1.31,1.53);
    p=m*p; t+=.26*noise(p);
    p=m*p; t+=.13*noise(p);
    p=m*p; t+=.07*noise(p);
    return t;
  }
`
const chop = /* glsl */`
  float level(vec2 p){
    return .015*sin(p.x*3.+p.y*4.-clock*1.24)+.009*cos(10.*p.x+sin(7.*p.y-clock)+clock*1.4)
      +.005*sin(19.*p.y-2.*p.x-clock*1.84);
  }
`
export function pacific(clock:{value:number},bloom:{value:number},wakes:{value:THREE.Vector4[]},north:boolean,front:{value:number}){
  const group=new THREE.Group()
  function oceanMesh(across:number,along:number,section:boolean){
    const g=new THREE.PlaneGeometry(1,1,across,along)
    const pos=g.getAttribute('position'),uv=g.getAttribute('uv')
    // 对近岸与水线加密，海面和正面的剖面共用同一条波动边界。
    for(let i=0;i<pos.count;i++){
      const u=uv.getX(i), v=uv.getY(i)
      const z=section?2.65:2.65-12*v-146*v**5
      const distance=17*(1-u)+130*(1-u)**8
      const x=north ? (u-.5)*40+Math.pow(u*2-1,7)*160 : coast(z)-distance
      pos.setXYZ(i,x,section?(north?-65:Math.min(-.004,elevation(x,z)))*(1-v):0,z)
      uv.setXY(i,north?Math.max(0,z-harbor(x)):distance,section?v:1)
    }
    const mat=new THREE.ShaderMaterial({
      uniforms:{clock,bloom,wakes,front,northern:{value:north?1:0}},transparent:section,depthWrite:!section,side:THREE.DoubleSide,
      vertexShader:`uniform float clock;varying vec3 p;varying vec2 st;
        ${chop}
        void main(){
          st=uv; p=position;
          p.y+=.003+level(p.xz)*smoothstep(.0,.45,st.x)*st.y;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`varying vec3 p;varying vec2 st;
        uniform float clock,bloom,front,northern; uniform vec4 wakes[3];
        ${noise}
        void main(){
        ${section?sectionColor:surfaceColor}
        }`,
    })
    mat.forceSinglePass=true
    const mesh=new THREE.Mesh(g,mat)
    mesh.renderOrder=section?4:0
    group.add(mesh)
  }
  oceanMesh(196,178,false)
  oceanMesh(196,1,true)
  return group
}

const surfaceColor=/* glsl */`
  float shore=st.x;
  float t=clock*.49;
  float farSea=smoothstep(5.,75.,-p.z);
  vec2 q=vec2(p.x*.88,p.z*4.2);
  float chop=fractal(q+vec2(-.16*t,.35*t));
  float footprint=length(fwidth(q));
  float fine=mix(noise(q*vec2(9.,13.)+vec2(t,1.2*t)+chop*3.),.5,smoothstep(.042,.132,footprint));
  float swell=noise(q*.64+vec2(t*.14,.45*t));
  float froth=chop+.24*(fine-.5)+.17*(swell-.5);
  vec3 c=mix(vec3(.016,.425,.639),vec3(.028,.245,.515),smoothstep(.5,10.,shore));
  c=mix(c,vec3(.055,.726,.753),.91*exp(-shore*.45));
  c=mix(c,vec3(.534,.93,.838),.86*exp(-shore*1.76));
  c=mix(c,vec3(.16,.654,.605),.54*bloom*exp(-.55*abs(shore-2.55)));

  if(northern>.5) {
    float boundary=p.x+.95*sin(p.z+sin(p.x+.26*t))+.42*cos(3.*p.z+t*.23)+.68*(chop-.5);
    float warm=1.-smoothstep(-1.3,1.3,boundary);
    vec3 water=mix(vec3(.017,.26,.55),vec3(.07,.62,.66),warm);
    water+=vec3(.11,.21,.035)*exp(-abs(boundary*.93))*front;
    c=mix(c,water,.85*smoothstep(.18,2.3,shore));
  }
  c*=.76+.52*chop;
  float shine=smoothstep(.57,.84,froth);
  float phase=88.*q.y+18.*chop+t*3.;
  float glints=mix(pow(max(.0,sin(phase)),6.),.15625,smoothstep(.8,3.12,fwidth(phase)));
  c+=vec3(.32,.48,.56)*shine*(.28+.48*glints+.45*noise(q*3.5));
  c+=smoothstep(.805,.91,froth)*.65;
  c+=vec3(.9,.78,.54)*exp(-1.7*abs(p.x+3.6-.17*p.z))*smoothstep(.63,.83,froth);
  float surf=sin(31.*shore-1.8*t+9.*chop+3.*swell);
  float edge=exp(-shore*6.)*(1.19+.56*surf)+exp(-shore*2.6)*smoothstep(.16,.79,surf+.6*fine);
  c=mix(c,vec3(.88,.987,.96),clamp(edge,0.,1.));
  for(int i=0;i<3;i++){
    vec4 wake=wakes[i];
    if(wake.w<=.01) continue;
    vec2 delta=(p.xz-wake.xy)/wake.w;
    float cs=cos(wake.z), sn=sin(wake.z);
    vec2 uv=mat2(cs,sn,-sn,cs)*delta;
    float arc=length(uv*vec2(1.16,2.54))+.18*(fine-.5);
    c*=1.-.58*(1.-smoothstep(.55,1.37,arc));
    float rings=smoothstep(.25,1.,sin(27.*arc-clock*2.7))*(1.-smoothstep(.98,1.63,arc));
    c=mix(c,vec3(.87,.97,1.),.53*rings*(.45+fine));
    float tail=abs(abs(uv.y)-.23-.205*uv.x);
    c+=exp(-tail*23.)*smoothstep(.05,.68,uv.x)*(1.-smoothstep(.6,2.7,uv.x))*.63*fine;
  }
  c=mix(c,vec3(.49,.746,.829),farSea*.94);
  c=mix(c,vec3(.73,.873,.91),smoothstep(67.,155.,-p.z));
  gl_FragColor=vec4(c,1.);
`

const sectionColor=/* glsl */`
  float depth=max(0.,-p.y);
  float dist=max(.0,st.x);
  float t=clock*.19;
  vec2 uv=vec2(p.x-.365*depth,p.y);
  float shaft=fractal(vec2(uv.x*2.6+t*.37,depth*.2+t));
  float thin=noise(vec2(uv.x*24.,depth*.45+.8*t));
  float drift=.4*noise(vec2(uv.x*6.+t,depth*.5-t));
  vec3 c=mix(vec3(.014,.69,.785),vec3(.01,.266,.466),1.-exp(-depth*.93));
  c=mix(c,vec3(.004,.073,.197),smoothstep(.24,3.78,depth));
  c+=vec3(.035,.18,.077)*exp(-.72*abs(p.x-.54))*exp(-depth*.55);

  c*=.71+.32*smoothstep(-3.4,.9,p.x);
  if(northern>.5){
    float boundary=p.x+.34*sin(depth*4.+t)+.41*cos(depth*6.-t);
    c+=mix(vec3(.03,.085,.20),vec3(.26,.135,.024),1.-smoothstep(-.74,.74,boundary))*exp(-.86*depth);
    c+=vec3(.04,.24,.15)*exp(-abs(boundary))*front*exp(-1.12*depth);
  }
  c+=vec3(.25,.58,.49)*(pow(shaft,3.)*(1.+thin)+.18*drift)*exp(-depth*.51);
  float caustic=abs(noise(vec2(p.x*4.3-t,depth*14.+t)+shaft*2.)-.5);
  c+=vec3(.6,.84,.82)*exp(-caustic*12.)*exp(-depth*8.)*.53;
  c+=vec3(.05,.235,.003)*bloom*exp(-depth*2.)*mix(smoothstep(-4.1,-1.4,p.x),exp(-abs(p.x)*.44),northern);
  for(int i=0;i<2;i++){
    vec2 loc=uv*(12.+float(i)*7.)+vec2(.1*t,-t*(.38+float(i)*.31));
    vec2 id=floor(loc);
    vec2 r=vec2(hash(id),hash(id+173.));
    float dust=1.-smoothstep(.0,.12,length(fract(loc)-(.17+.66*r)));
    c+=vec3(.37,.7,.71)*dust*smoothstep(.76,1.,r.x)*exp(-depth*.37);
  }
  c+=vec3(.4,.64,.64)*exp(-depth*54.);
  gl_FragColor=vec4(c,.939+.055*exp(-depth*26.));
`
