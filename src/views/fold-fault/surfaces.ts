import * as THREE from 'three'
import { foldEvidence, layers, rupture, type State } from './lesson'

const helpers = /* glsl */ `
  float hash(vec2 v) {
    vec3 q=fract(v.xyx*vec3(.1031,.11369,.13787));
    q+=dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float grit(vec2 v) {
    vec2 a=floor(v),f=fract(v);
    f=f*f*(3.-2.*f);
    float detail=mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
    // Fade finer grains to their mean once one pixel covers a noise cell.
    return mix(detail,.5,smoothstep(.42,1.35,length(fwidth(v))));
  }
  varying vec3 point;
  varying vec2 geology;
  uniform float crack, pick, erode, strike, junction;
  uniform vec3 colours[7];
`
const vertexShader = /* glsl */ `
  varying vec3 point;
  varying vec2 geology;
  void main(){
    point=position;geology=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`
const section = /* glsl */ `
  void main(){
    // 'bed' is the height in the original, undeformed column. The picking
    // code reads the same value from the interpolated UV at the contact.
    float bed=geology.x;
    float key=bed>=4.?0.:bed>=0.?1.:bed>=-5.?2.:bed>=-12.?3.:bed>=-14.2?4.:bed>=-20.?5.:6.;
    vec2 v=vec2(point.x,bed);
    float grain=grit(v*3.7)-.5,chip=grit(v*vec2(.52,1.1))-.5;
    float warp=grit(v*.25)-.5;
    float h=bed+.19*warp+.065*chip;
    float phase=h*.84+.11*sin(h*2.37)+.11*warp;
    float gap=fract(phase);
    float light=.93+.34*warp+.21*chip+.21*grain+.03*sin(h*23.+point.x*.39)*(1.-smoothstep(1.,3.,fwidth(h)*23.));
    float band=.67+.33*smoothstep(.0,.10,gap)+.13*(1.-smoothstep(.0,.05,1.-gap));
    light*=mix(band,1.,smoothstep(.035,.23,fwidth(phase)));
    float joint=abs(fract((point.x+.17*point.y+1.56*warp+.3*chip)*.22)-.5);
    light*=1.-.51*(1.-smoothstep(0.,.028,joint))*smoothstep(-.18,.31,chip)*(1.-smoothstep(.02,.1,fwidth(joint)));
    light*=.39+.61*smoothstep(-57.,-12.,point.y);
    vec3 c=colours[int(key)]*light;
    c+=.022*vec3(1.,.7,.5);
    if(key==4.) c*=1.29;
    if(pick>=0.) c=key==pick?mix(c,vec3(1.,.79,.13),.52):c*.47;
    float edge=geology.y+1.-smoothstep(junction,junction+.52,point.y);
    c=mix(c,vec3(.047,.018,.016),crack*(1.-smoothstep(.115,.42,edge)));
    c+=vec3(.81,.26,.04)*crack*(1.-smoothstep(.012,.10,edge));
    c=mix(c,vec3(.53,.805,.94),.6*smoothstep(12.,64.,abs(point.z)));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }
`
const meadow = /* glsl */ `
  void main(){
    vec3 n=normalize(cross(dFdx(point),dFdy(point)));
    if(n.y<0.)n=-n;
    vec2 xz=point.xz;
    float patchy=grit(xz*.23),grain=grit(xz*1.56),detail=grit(xz*6.);
    float moor=grit(xz*.067)*.72+.26*patchy+.13*grain;
    vec3 grass=mix(vec3(.035,.163,.095),vec3(.345,.58,.108),smoothstep(.33,.81,moor));
    grass=mix(grass,vec3(.59,.57,.19),smoothstep(.74,.96,moor));
    vec3 stone=mix(vec3(.165,.14,.15),vec3(.55,.445,.303),.29*grain+.38*patchy+.24*detail);
    float alpine=smoothstep(15.,36.,point.y);
    grass=mix(grass,stone,1.-smoothstep(.45,.91,n.y-.28*alpine+.26*(grain-.5)));
    grass=mix(grass,vec3(.78,.87,.98),smoothstep(31.,39.,point.y+8.*patchy+8.*n.y));
    float light=dot(n,normalize(vec3(-.54,.74,.41)));
    float sun=.42+.74*smoothstep(.25,.77,light);
    vec3 c=grass*vec3(.93,.92,.84)*sun+vec3(.032,.057,.083)*(1.-light);
    c*=.74+.32*grain+.18*detail;
    float bank=abs(geology.x)+smoothstep(42.,48.,abs(point.z))*2.*(1.-strike);
    vec3 water=mix(vec3(.032,.34,.46),vec3(.25,.72,.69),smoothstep(.28,.92,bank));
    water+=.24*smoothstep(.69,.89,grit(vec2(geology.x*5.,point.z*.62)));
    c=mix(c,vec3(.75,.62,.36),erode*(1.-smoothstep(.93,1.62,bank+.33*grain)));
    c=mix(c,water,erode*(1.-smoothstep(.70,.94,bank+.09*detail)));
    if(strike>0.){
      float road=abs(geology.x);
      c=mix(c,vec3(.89,.77,.49),1.-smoothstep(1.,1.3,road));
      c=mix(c,vec3(.134,.143,.159),1.-smoothstep(.89,.98,road));
      c+=vec3(.79,.72,.47)*(1.-smoothstep(.05,.14,road))*step(.38,fract(point.x*.38));
    }
    c*=1.-.82*crack*(1.-smoothstep(.02,.48,geology.y))*(1.-smoothstep(35.,65.,abs(point.z)));
    float fog=smoothstep(89.,232.,distance(cameraPosition,point));
    gl_FragColor=vec4(mix(c,vec3(.53,.805,.94),.88*fog),1.);
    #include <colorspace_fragment>
  }
`
export function materials(){
  const uniforms={
    pick:{value:-1}, crack:{value:0}, erode:{value:0}, strike:{value:0},junction:{value:-145},
    colours:{value:layers.map(layer=>new THREE.Color(layer.color))},
  }
  const make=(text:string)=>new THREE.ShaderMaterial({
    uniforms,vertexShader,fragmentShader:helpers+text,side:THREE.DoubleSide,toneMapped:false,
  })
  return {roof:make(meadow),face:make(section),
    update(s:State){
      uniforms.pick.value=s.highlight
      uniforms.junction.value=s.mode==='graben'?8-12*Math.tan(s.dip*Math.PI/180):-145
      uniforms.crack.value=rupture(s)
      uniforms.strike.value=s.mode==='strike'?1:0
      uniforms.erode.value=s.mode==='fold'?foldEvidence(s).river:0
    },
  }
}
