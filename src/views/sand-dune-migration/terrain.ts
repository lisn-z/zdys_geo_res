import * as THREE from 'three'
import {baseHeight,backgroundHeight,duneHeight,seeded,H0,type DuneState} from './model'

// Shared analytic shape; CPU picking, camera clearance and GPU terrain agree.
export const duneGLSL=`
float sm(float a,float b,float v){float t=clamp((v-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
float base(vec2 p){return 3.8*sin(p.x*.0012+p.y*.0009)+2.3*sin(p.y*.0026-p.x*.0004)+.45*sin(p.x*.018+p.y*.012);}
float slip(float x,vec4 s){float n=clamp(x/s.y,-1.,1.);float bend=1.12*1.85*pow(abs(n),.85)*s.w;return mix(.24,.62486935/sqrt(1.+bend*bend),s.w);}
vec3 ridge(float x,vec4 s){float n=clamp(x/s.y,-1.,1.);float lat=max(0.,cos(n*1.570796327));return vec3(s.z+s.y*1.12*pow(abs(n),1.85)*s.w,s.x*lat,s.x*5.5*(.24+.76*lat));}
float dune(vec2 p,vec4 s){if(abs(p.x)>=s.y)return 0.;vec3 r=ridge(p.x,s);float d=p.y-r.x;if(d<=0.)return r.y*pow(clamp(1.+d/r.z,0.,1.),1.35);float len=r.y/slip(p.x,s);if(len<.001||d>=len)return 0.;return r.y*(1.-d/len);}
`
export function createSandTerrain(renderer:THREE.WebGLRenderer){
  const root=new THREE.Group(),state={value:new THREE.Vector4(H0,230,0,1)},cut={value:0}
  const uniforms={dState:state,dCut:cut},size=256,c=document.createElement('canvas');c.width=c.height=size
  const ctx=c.getContext('2d')!,data=ctx.createImageData(size,size)
  for(let i=0;i<size*size;i++){const v=90+seeded(i)*145;data.data.set([v,v,v,255],i*4)}ctx.putImageData(data,0,0)
  const noise=new THREE.CanvasTexture(c);noise.wrapS=noise.wrapT=THREE.RepeatWrapping;noise.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())
  const xs:number[]=[],zs:number[]=[]
  for(let x=-16000;x<16000;){xs.push(x);x+=Math.abs(x)<2400?15:Math.abs(x)<7000?65:170}xs.push(16000)
  for(let z=-16000;z<16000;){zs.push(z);z+=z>-3800&&z<3800?17:Math.abs(z)<8000?70:180}zs.push(16000)
  // x=0 is an exact column so the half-dune section has a closed edge.
  xs.push(0);xs.sort((a,b)=>a-b)
  const pos:number[]=[],bg:number[]=[],indices:number[]=[]
  for(const z of zs)for(const x of xs){const h=backgroundHeight(x,z);pos.push(x,h,z);bg.push(h)}
  for(let j=0;j<zs.length-1;j++)for(let i=0;i<xs.length-1;i++){const a=j*xs.length+i,b=a+1,d=a+xs.length,e=d+1;indices.push(a,d,b,b,d,e)}
  const geometry=new THREE.BufferGeometry();geometry.setIndex(indices);geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geometry.setAttribute('aHero',new THREE.Float32BufferAttribute(new Float32Array(bg.length),1));geometry.setAttribute('aParam',new THREE.Float32BufferAttribute(new Float32Array(bg.length*2),2));geometry.computeVertexNormals();geometry.computeBoundingSphere()
  const vertexHeader=`attribute float aHero;attribute vec2 aParam;uniform vec4 dState;uniform float dCut;varying vec3 dWorld;varying vec3 dNormal;${duneGLSL}
vec3 heroPosition(){float x=aParam.x*dState.y;vec3 r=ridge(x,dState);float z=r.x+aParam.y*(aParam.y<0.?r.z:r.y/slip(x,dState));return vec3(x,base(vec2(x,z))+dune(vec2(x,z),dState)-.015,z);}
`
  const displaced=`vec3 transformed=aHero>.5?heroPosition():position;`
  const material=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.96,metalness:0,envMapIntensity:.3})
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms,{dNoise:{value:noise}})
    shader.vertexShader=vertexHeader+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`vec3 objectNormal=normal;if(aHero>.5){float e=.25;vec2 p=heroPosition().xz;float dx=base(p+vec2(e,0.))+dune(p+vec2(e,0.),dState)-base(p-vec2(e,0.))-dune(p-vec2(e,0.),dState);float dz=base(p+vec2(0.,e))+dune(p+vec2(0.,e),dState)-base(p-vec2(0.,e))-dune(p-vec2(0.,e),dState);objectNormal=normalize(vec3(-dx,2.*e,-dz));}`)
      .replace('#include <begin_vertex>',displaced)
      .replace('#include <project_vertex>','dWorld=(modelMatrix*vec4(transformed,1.)).xyz;dNormal=normalize(mat3(modelMatrix)*objectNormal);\n#include <project_vertex>')
    shader.fragmentShader='uniform sampler2D dNoise;varying vec3 dWorld;varying vec3 dNormal;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 p=dWorld.xz;float broad=texture2D(dNoise,p*.0008).r*.65+texture2D(dNoise,p*.0043).r*.35;
        float grain=texture2D(dNoise,p*.11).r;
        float phase=p.y*1.8+sin(p.x*.043+p.y*.017)*1.6+sin(p.x*.12)*.35;
        float resolvable=1.-smoothstep(.35,2.7,fwidth(phase));
        float rippleMask=pow(max(0.,dNormal.y),5.)*(1.-smoothstep(.06,.28,dNormal.z));
        float ripples=sin(phase)*resolvable*rippleMask;
        vec3 sand=mix(vec3(.48,.285,.13),vec3(.72,.51,.285),broad);
        sand*=.96+grain*.085+ripples*.045;
        diffuseColor.rgb=sand;
      `)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        float relief=sin(phase)*resolvable*.018*rippleMask+(grain-.5)*.012;
        vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);vec3 r1=cross(q1,normal),r2=cross(normal,q0);float det=dot(q0,r1);
        vec3 grad=sign(det)*(dFdx(relief)*r1+dFdy(relief)*r2);normal=normalize(abs(det)*normal-grad);
      `)
      .replace('#include <fog_fragment>',`#include <fog_fragment>
        float distanceHaze=smoothstep(2800.,14500.,length(vViewPosition))*.56;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.50,.56,.57),distanceHaze);
      `)
  }
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking})
  depth.onBeforeCompile=shader=>{Object.assign(shader.uniforms,uniforms);shader.vertexShader=vertexHeader+shader.vertexShader.replace('#include <begin_vertex>',displaced)}
  const mesh=new THREE.Mesh(geometry,material);mesh.castShadow=mesh.receiveShadow=true;mesh.customDepthMaterial=depth;mesh.frustumCulled=false;root.add(mesh)
  // Parameter rows land exactly on the curved crest: no stair-step skyline.
  const heroGeometry=new THREE.BufferGeometry(),heroPositions:number[]=[],params:number[]=[],left:number[]=[],right:number[]=[]
  const nx=160,nz=96
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){heroPositions.push(0,0,0);params.push(i/nx*2-1,j/(nz/2)-1)}
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;(i<nx/2?left:right).push(a,c,b,b,c,d)}
  heroGeometry.setIndex([...left,...right]);heroGeometry.setAttribute('position',new THREE.Float32BufferAttribute(heroPositions,3));heroGeometry.setAttribute('normal',new THREE.Float32BufferAttribute(heroPositions.map((_,i)=>i%3===1?1:0),3));heroGeometry.setAttribute('aParam',new THREE.Float32BufferAttribute(params,2));heroGeometry.setAttribute('aHero',new THREE.Float32BufferAttribute(new Float32Array(params.length/2).fill(1),1))
  const hero=new THREE.Mesh(heroGeometry,material);hero.castShadow=hero.receiveShadow=true;hero.customDepthMaterial=depth;hero.frustumCulled=false;root.add(hero)
  const capGeometry=new THREE.BufferGeometry(),capPositions=new Float32Array(241*2*3),capIndices:number[]=[]
  for(let i=0;i<240;i++){const a=i*2;capIndices.push(a,a+1,a+2,a+1,a+3,a+2)}
  capGeometry.setIndex(capIndices);capGeometry.setAttribute('position',new THREE.BufferAttribute(capPositions,3))
  const capMaterial=new THREE.MeshStandardMaterial({color:'#c9ad80',roughness:1,side:THREE.DoubleSide})
  capMaterial.onBeforeCompile=shader=>{shader.uniforms.dNoise={value:noise};shader.vertexShader='varying vec3 cWorld;\n'+shader.vertexShader.replace('#include <project_vertex>','cWorld=transformed;\n#include <project_vertex>');shader.fragmentShader='uniform sampler2D dNoise;varying vec3 cWorld;\n'+shader.fragmentShader.replace('#include <map_fragment>',`float grain=texture2D(dNoise,cWorld.zy*.1).r;diffuseColor.rgb*=.93+grain*.14;`)}
  const cap=new THREE.Mesh(capGeometry,capMaterial);cap.frustumCulled=false;root.add(cap)
  let last=''
  return {root,sandMaterial:material,update(s:DuneState,section:boolean,showHero=true){
    state.value.set(s.height,s.width,s.z,s.shape);cut.value=Number(section);hero.visible=showHero;cap.visible=showHero&&section;heroGeometry.setDrawRange(0,section?left.length:left.length+right.length)
    const key=`${s.height},${s.width},${s.z},${s.shape},${section},${showHero}`;if(last===key)return false;last=key
    if(section){const p=capGeometry.getAttribute('position') as THREE.BufferAttribute;for(let i=0;i<=240;i++){const z=s.z-s.height*5.5+i/240*s.height*9.8,b=baseHeight(0,z);p.setXYZ(i*2,.02,b-.02,z);p.setXYZ(i*2+1,.02,b+duneHeight(0,z,s)-.015,z)}p.needsUpdate=true;capGeometry.computeVertexNormals()}
    return true
  },dispose(){geometry.dispose();heroGeometry.dispose();material.dispose();depth.dispose();noise.dispose();capGeometry.dispose();capMaterial.dispose()}}
}
