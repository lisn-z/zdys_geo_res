import * as THREE from 'three'
import {roches,SECTION_Z} from './model'

// Hand-painted palette in linear light. The rock study contributes only dry-brush
// contrast. The colour blocks, glints, snow and occlusion are all world-space.
const vertexInputs=/* glsl */`
  attribute vec3 aBed;
  attribute vec4 aLight;
  uniform float gErosion,gDeposit,gIce;
  varying vec3 world;
  varying vec2 shade;
`
const vertexFinish=/* glsl */`
  shade=mix(aLight.xz,aLight.yw,gErosion);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
`
const fragmentInputs=/* glsl */`
  uniform sampler2D gRock,gSnowPatches;
  uniform float gErosion,gDeposit,gCut;
  varying vec3 world;
  varying vec2 shade;
  const vec3 sun=vec3(-.626,.73,.269);
  // The wash is thinnest on high crests. Ground mist stays below the horns.
  vec3 atmosphere(vec3 pigment,float cloud){
    float r=length((cameraPosition-world)*vec3(1.,.52,1.));
    float haze=1.-exp(-r*r*4.95e-9);
    float mist=(1.-smoothstep(770.,1850.,world.y+cloud*340.))*smoothstep(800.,7400.,r)*.171;
    vec3 tint=mix(vec3(.317,.588,.82),vec3(.69,.855,.93),smoothstep(5500.,14600.,r));
    return mix(pigment,tint,clamp(haze+mist,0.,.985));
  }
  float valleyAxis(float z){return 145.*sin((z+180.)/830.)+60.*sin(z/470.);}
  float sunRamp(float dotSun){
    return .55*smoothstep(.04,.18,dotSun)+.29*smoothstep(.38,.56,dotSun)+.16*smoothstep(.61,.94,dotSun);
  }
  vec3 facets(){
    vec3 n=normalize(cross(dFdx(world),dFdy(world)));
    return n.y<0.?-n:n;
  }
`
const rockVertex=/* glsl */`
  attribute vec3 aOldNormal;
  varying vec3 bedNormal;
  varying float deposition;
  ${vertexInputs}
  void main(){
    deposition=aBed.z*gDeposit;
    world=vec3(position.x,mix(aBed.x,aBed.y,gErosion)+deposition,position.z);
    bedNormal=mix(aOldNormal,normal,gErosion);
    ${vertexFinish}
  }
`
const rockFragment=/* glsl */`
  ${fragmentInputs}
  varying vec3 bedNormal;
  varying float deposition;
  uniform float gRetreat;
  uniform sampler2D gWood;
  void main(){
    if(gCut>.5&&world.z>${SECTION_Z.toFixed(1)})discard;
    vec3 n=normalize(mix(bedNormal,facets(),.32));
    vec3 weights=n*n; weights*=weights; weights/=dot(weights,vec3(1.));
    vec2 q=world.xz/2020.;
    vec4 skyWash=texture2D(gSnowPatches,q+world.y*vec2(.00014,.00006));
    vec3 p=world/398.+vec3(.13*skyWash.g,.28*skyWash.r,.12*skyWash.b);
    p.y+=.25*p.x-.21*p.z;
    vec3 scan=vec3(texture2D(gRock,p.yz).g,texture2D(gRock,p.xz).g,texture2D(gRock,p.xy).g);
    float tooth=dot(weights,scan)-.54;
    vec4 brush=texture2D(gSnowPatches,p.xz*.65+vec2(p.y*.13,p.y*.07));
    float stroke=(brush.r-.5)*.47+(brush.b-.5)*.15+tooth*.64;
    float shelf=fract(1.64*p.y+skyWash.g*.8+brush.r*.19);
    float band=smoothstep(.09,.13,shelf)*(1.-smoothstep(.62,.83,shelf));
    float up=clamp(n.y,0.,1.);
    float dotSun=dot(sun,n)+stroke*.62+(.12*band-.06)*(1.-up);
    float sunlight=sunRamp(dotSun)*shade.x;
    float y=world.y+340.*(skyWash.g-.5)+stroke*182.;
    // Warm sunlit rock alternates with cool slate beds and broken ledges.
    vec3 slate=mix(vec3(.032,.061,.118),vec3(.108,.19,.257),clamp(up+stroke,.0,1.));
    vec3 granite=mix(vec3(.263,.186,.147),vec3(.514,.398,.244),clamp(up+stroke,.0,1.));
    vec3 stone=mix(slate,granite,sunlight);
    stone*=clamp(.92+stroke*.81+(.32*band-.07)*(1.-up),.55,1.46);

    float axis=valleyAxis(world.z);
    float across=abs(world.x-axis);
    float valleyFloor=(1.-smoothstep(300.,470.,across))*(1.-smoothstep(1670.,1970.,world.z));
    float field=smoothstep(.49,.73,up+stroke*.4)*(1.-smoothstep(645.,1140.,y));
    field*=1.-valleyFloor*.88;
    vec3 grass=mix(vec3(.073,.303,.074),vec3(.563,.659,.107),smoothstep(.26,.83,skyWash.r+stroke*.74));
    grass=mix(vec3(.024,.146,.123),grass,sunlight)*(.93+.21*brush.b);
    stone=mix(stone,grass,field);
    float canopy=texture2D(gWood,(world.xz+vec2(3078.,1670.))/6144.).r;
    stone=mix(stone,stone*vec3(.12,.26,.25),canopy);
    float till=smoothstep(.65,23.,deposition+stroke*10.);
    float grit=texture2D(gRock,world.xz*.032).r;
    vec3 gravel=mix(vec3(.103,.113,.145),vec3(.41,.311,.205),sunlight)*(.48+grit);
    stone=mix(stone,gravel,till);

    float snowHeight=smoothstep(1010.,1820.,y+skyWash.r*130.);
    float hold=up+stroke*.45+.22*(skyWash.r-.5)+.062*band;
    float snow=smoothstep(.47,.62,hold+(snowHeight-.58)*.52)*smoothstep(.16,.53,snowHeight);
    snow=max(snow,smoothstep(2230.,3300.,y)*smoothstep(.18,.51,hold));
    float broken=texture2D(gSnowPatches,(world.xz+vec2(3100.,4000.))/6200.).r;
    float corridor=(1.-smoothstep(240.,510.,across))*smoothstep(-3060.,-2700.,world.z)*(1.-smoothstep(850.,1240.,world.z));
    snow=max(snow,gRetreat*corridor*smoothstep(.18,.68,up)*smoothstep(.47,.61,broken+stroke*.29)*.87);
    float polished=0.;
    if(world.z>-165.&&world.z<930.&&across<280.){
      ${roches.map(r=>`{vec2 rp=world.xz-vec2(${r.x.toFixed(3)},${r.z.toFixed(1)});
      float mask=(1.-smoothstep(${(r.width*.63).toFixed(1)},${r.width.toFixed(1)},abs(rp.x)))
        *smoothstep(${-r.stoss}.,${(-r.stoss*.7).toFixed(1)},rp.y)*(1.-smoothstep(-25.,8.,rp.y));
      polished=max(polished,mask);}`).join('\n')}
      polished*=smoothstep(.28,.85,gErosion);
      float stripes=world.x*.93+sin(world.x*.24)*1.6+sin(world.z*.004)*.09;
      float scratches=pow(.5+.5*sin(stripes),24.)*(.28+texture2D(gRock,vec2(world.x*.019,world.z*.003)).r*.65);
      scratches+=pow(.5+.5*sin(world.x*2.71+sin(world.x*.76)),32.)*.26;
      stone=mix(stone,mix(vec3(.091,.15,.195),vec3(.409,.46,.431),sunlight)*(1.-scratches*.58),polished*.93);
      snow*=1.-polished*.95;
    }
    vec3 blue=mix(vec3(.087,.204,.446),vec3(.442,.66,.855),up);
    float sunset=smoothstep(1510.,2140.,y)*smoothstep(.36,.77,dotSun);
    vec3 snowLit=mix(vec3(.979,.995,.972),vec3(1.,.69,.305),sunset*.83);
    vec3 cap=mix(blue,snowLit,sunlight)*clamp(.978+stroke*.28,.89,1.06);
    vec3 pigment=mix(stone,cap,snow)*(1.-shade.y*.255);
    gl_FragColor=vec4(atmosphere(pigment,skyWash.r),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const iceFragment=/* glsl */`
  ${fragmentInputs}
  uniform vec3 gMedial;
  uniform sampler2D gCrevasses;
  uniform float gTime;
  varying float thickness;
  // Carry the tributary brush marks around the confluences.
  vec2 grain(vec2 p){
    float across=p.x-valleyAxis(p.y), d=abs(across);
    vec2 a=across<0.?vec2(-1160.,-2380.):vec2(1130.,-3320.);
    float mouth=across<0.?-1360.:-2090.;
    vec2 outlet=vec2(valleyAxis(mouth),mouth);
    vec2 v=normalize(outlet-a);
    float t=smoothstep(260.,530.,d)*(1.-smoothstep(-1850.,-1270.,p.y-min(0.,mouth+1360.)));
    // Anchor both distance fields at the confluence. Interpolating a positive
    // branch distance into negative valley Z reverses the streaks near the join.
    return mix(vec2(across,p.y),vec2(dot(p-a,vec2(v.y,-v.x)),mouth+dot(p-outlet,v)),t);
  }
  void main(){
    if(thickness<.08||(gCut>.5&&world.z>${SECTION_Z.toFixed(1)}))discard;
    vec3 n=facets();
    vec2 p=world.xz;
    vec2 path=grain(p);
    vec4 dust=texture2D(gSnowPatches,p*.00174);
    path.x+=sin(path.y*.003+path.x*.002)*17.+dust.g*12.;
    float along=path.y-gTime*1.2;
    float flute=texture2D(gSnowPatches,vec2(path.x*.002,along*.00052)).g;
    float fibre=texture2D(gSnowPatches,vec2(path.x*.006,along*.0015)).b;
    float cut=texture2D(gCrevasses,(p-vec2(-1750.,-3850.))/vec2(3500.,5850.)).r;
    float white=smoothstep(955.,1350.,world.y+170.*(dust.r-.5));
    float zone=(1.-white*.94)*smoothstep(5.,27.,thickness);
    float fissure=smoothstep(.053,.67,cut)*zone;
    float rim=smoothstep(.012,.13,cut)*zone;
    float edge=(1.-smoothstep(3.,64.,thickness))*(1.-white);
    float stripes=clamp(.62*flute+.38*fibre+.16*(dust.g-.5),0.,1.);
    float sunlit=sunRamp(dot(sun,n))*mix(shade.x,1.,smoothstep(2.,130.,thickness)*.52);
    vec3 blue=mix(vec3(.009,.166,.401),vec3(.077,.532,.734),sunlit);
    vec3 firn=mix(vec3(.44,.677,.822),vec3(.96,.991,1.),sunlit);
    float opacity=clamp(.21+.32*smoothstep(.32,.66,stripes)-.35*edge+.31*dust.r,0.,1.);
    vec3 pigment=mix(blue,firn,mix(opacity,1.,white));
    pigment*=.903+.137*fibre+.12*dust.b+.30*(n.y-1.);
    pigment=mix(pigment,vec3(.89,.982,1.),rim*.81);
    pigment=mix(pigment,vec3(.008,.164,.337),fissure*.96);

    float across=p.x-valleyAxis(p.y);
    float offset=(68.+sin(p.y*.003)*19.+sin(p.y*.018)*4.)*smoothstep(gMedial.y,gMedial.y+480.,p.y);
    float medial=1.-smoothstep(1.+dust.r*8.,8.+dust.g*18.,abs(across+offset+(fibre-.5)*14.));
    medial*=gMedial.x*smoothstep(gMedial.y,gMedial.y+45.,p.y)*(1.-smoothstep(gMedial.z-45.,gMedial.z,p.y))*smoothstep(4.,12.,thickness);
    float grit=texture2D(gRock,p*.072).g;
    pigment=mix(pigment,vec3(.137,.118,.094)*(.45+grit),medial*(.24+smoothstep(.29,.57,grit)*.71));
    gl_FragColor=vec4(atmosphere(pigment,dust.r),smoothstep(.08,1.36,thickness));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createAlpinePaint(uniforms:Record<string,THREE.IUniform>,iceFunctions:string,crevasseFunctions:string){
  const iceVertex=/* glsl */`
    ${vertexInputs}
    ${iceFunctions}
    ${crevasseFunctions}
    varying float thickness;
    void main(){
      float bed=mix(aBed.x,aBed.y,gErosion)+aBed.z*gDeposit;
      float top=detailedIce(position.xz,gIce,gErosion,bed);
      // Continue the ice envelope a short distance beneath the bed at steep
      // contact lines. Clamping exterior vertices to the rock would draw
      // sawteeth up a headwall wherever a triangle crosses the ice margin.
      if(top<bed&&position.z< -1790.){
        float apron=surface(position.xz,gIce,gErosion,bed-320.);
        if(apron>bed-320.)top=min(top,apron);
      }
      thickness=top-bed;
      world=vec3(position.x,top,position.z);
      ${vertexFinish}
    }
  `
  const rock=new THREE.ShaderMaterial({name:'Alpine rock',uniforms,vertexShader:rockVertex,fragmentShader:rockFragment})
  const ice=new THREE.ShaderMaterial({name:'Foliated ice',uniforms,vertexShader:iceVertex,fragmentShader:iceFragment,alphaToCoverage:true})
  return {rock,ice}
}
