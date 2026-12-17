import * as THREE from 'three'

// Three seamless scales of brush marks, also used for foam and swell.
// All material detail remains available when resource images are offline.
export function makeWash(){
  const n=256,pixels=new Uint8Array(n*n*4)
  let seed=618643
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const cells=Float32Array.from({length:n*n},random)
  function sample(x:number,z:number,size:number){
    const u=x*size/n,v=z*size/n,i=Math.floor(u),j=Math.floor(v)
    const tx=u-i,tz=v-j,a=tx*tx*(3-2*tx),b=tz*tz*(3-2*tz)
    const x0=i%size,x1=(i+1)%size,z0=j%size*n,z1=(j+1)%size*n
    return (cells[z0+x0]!*(1-a)+cells[z0+x1]!*a)*(1-b)+(cells[z1+x0]!*(1-a)+cells[z1+x1]!*a)*b
  }
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const i=(z*n+x)*4
    const a=sample(x,z,5),b=sample(z,x,11),c=sample(x,z,24),d=sample(z,x,56)
    pixels[i]=255*(.66*a+.23*b+.11*c)
    pixels[i+1]=255*(.46*b+.32*c+.22*d)
    pixels[i+2]=255*(.51*c+.29*d+.20*sample(x,z,97))
    pixels[i+3]=255*random()
  }
  const texture=new THREE.DataTexture(pixels,n,n)
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter
  texture.generateMipmaps=true;texture.needsUpdate=true
  return texture
}

const cliffs=/* glsl */`
  vec3 p=coastWorld;
  vec3 faceNormal=normalize(cross(dFdx(p),dFdy(p)));
  vec3 smoothNormal=inverseTransformDirection(normal,viewMatrix);
  vec3 n=normalize(mix(smoothNormal,faceNormal,.36));
  float up=clamp(n.y,0.,1.);
  vec3 w=n*n;w*=w;w/=max(.001,w.x+w.y+w.z);
  vec2 q=p.xz*.0045+p.y*vec2(.0011,.0027);
  vec4 stroke=texture2D(wash,q), flecks=texture2D(wash,q*3.21);
  vec3 t=p/42.+.33*(stroke.rgb-.5);
  t.y+=.16*t.z+.07*t.x;
  float grit=dot(w,vec3(texture2D(rockDetail,t.yz).g,texture2D(rockDetail,t.zx).g,texture2D(rockDetail,t.xy).g))-.54;
  float dab=(stroke.g-.5)*.61+(flecks.b-.5)*.29+grit*.57;
  // The bedding tilts very slightly. The long washes follow the strata,
  // short strokes follow vertical joints. Both run uninterrupted round a cave.
  float band=p.y*.085+.0027*p.x+.004*p.z+.19*sin(.023*p.z+.016*p.x)+.23*(stroke.r-.5);
  float lip=fract(band+.13*dab);
  float seam=1.-smoothstep(.03,.11,min(lip,1.-lip)+fwidth(band)*.13);
  float bedTone=.54+.21*sin(floor(band)*13.79)+.24*sin(floor(band)*2.32);
  float vein=smoothstep(.24,.29,lip)*(1.-smoothstep(.42,.51,lip));
  float grain=clamp(.84+dab*1.12+bedTone*.22+vein*.097-seam*.20,.52,1.39);
  float incidence=dot(n,normalize(vec3(550.,495.,290.)))+dab*.26;
  float shade=.1+.9*getShadowMask();
  float sun=(.56*smoothstep(.05,.28,incidence)+.44*smoothstep(.35,.82,incidence))*shade;
  float sky=clamp(.61+.42*n.y-dab*.24,0.,1.);
  float clay=smoothstep(.08,.96,stroke.r+.41*dab+.57*(bedTone-.5));
  vec3 shadeStone=mix(vec3(.048,.087,.137),vec3(.196,.212,.241),sky);
  vec3 chalk=mix(vec3(.889,.672,.397),vec3(.627,.341,.174),clay);
  vec3 pigment=mix(shadeStone,chalk,sun)*grain;
  // A dark tide mark stays on the cliff as water retreats from the shelf.
  float damp=1.-smoothstep(1.2,8.4,p.y-1.9*dab-1.4*stroke.g);
  vec3 tide=mix(vec3(.026,.055,.077),vec3(.228,.168,.117),sun);
  pigment=mix(pigment,tide*grain,damp*(.84-.33*up));
  float algae=(1.-smoothstep(-2.,1.3,p.y-2.*dab))*smoothstep(.46,.73,stroke.g)*up;
  pigment=mix(pigment,vec3(.11,.158,.066)*grain,algae*.44);
  float turf=smoothstep(.54,.82,up+dab*.28)*smoothstep(29.,59.,p.y+dab*16.);
  float lightGrass=smoothstep(.25,.71,stroke.r+.38*(flecks.r-.5)+dab*.4);
  vec3 grass=mix(vec3(.085,.292,.077),vec3(.576,.65,.139),lightGrass);
  grass=mix(vec3(.038,.143,.118),grass,sun)*(.87+dab*.36+.21*flecks.b);
  pigment=mix(pigment,grass,turf);
  // The joint is visible before erosion. Its cavity is cut by the model.
  float fracture=abs(p.x-128.-2.2*sin(p.y*.16)-.9*sin(p.y*.55));
  float joint=1.-smoothstep(.39,.39+max(.18,fwidth(fracture)),fracture);
  joint*=smoothstep(2.,7.,p.y)*(1.-smoothstep(38.,48.,p.y))*(1.-smoothstep(58.,75.,abs(p.z)))*(1.-smoothstep(.45,.85,abs(n.y)));
  float hollow=1.-smoothstep(7.,32.,p.y);
  pigment*=1.-.66*joint;
  pigment*=1.-hollow*.45*(1.-shade);
  // Light falls off rapidly inside the mainland's blind cave.
  float recess=length((p.yz-vec2(8.,144.))/vec2(27.,32.));
  float inland=smoothstep(78.,116.,-p.x);
  pigment*=1.-(1.-smoothstep(.57,1.1,recess))*inland*.82;
  outgoingLight=pigment;
`

export function createCoastalPaint(renderer:THREE.WebGLRenderer) {
  const brush=makeWash(),rock={value:brush as THREE.Texture}
  let disposed=false
  new THREE.TextureLoader().load('/geo-resources-folder/images/alpine-rock-albedo.png',texture=>{
    if(disposed){texture.dispose();return}
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping
    texture.anisotropy=Math.min(2,renderer.capabilities.getMaxAnisotropy())
    rock.value=texture
  },undefined,()=>{})
  const material=new THREE.MeshLambertMaterial({side:THREE.DoubleSide})
  material.onBeforeCompile=shader=>{
    shader.uniforms.rockDetail=rock;shader.uniforms.wash={value:brush}
    shader.vertexShader='varying vec3 coastWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      vec4 local=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        local=instanceMatrix*local;
      #endif
      coastWorld=(modelMatrix*local).xyz;
      #include <project_vertex>
    `)
    shader.fragmentShader='uniform sampler2D rockDetail,wash;varying vec3 coastWorld;\n'+shader.fragmentShader
      .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
      .replace('#include <opaque_fragment>',cliffs+'\n#include <opaque_fragment>')
  }
  return {material,dispose(){disposed=true;material.dispose();if(rock.value!==brush)rock.value.dispose();brush.dispose()}}
}
