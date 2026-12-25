import * as THREE from 'three'
import { offshoreZ } from './model'

// 周期噪声只生成一次。RG 为小尺度水面坡度，BA 分别控制浪花团块与泡沫细节。
// 两个方向的纹理错开移动，利用 mipmap 滤掉远处小于一个像素的水纹。
function seaDetail() {
  const n=256
  const field=new Float32Array(n*n)
  const grain=new Float32Array(n*n)
  let seed=93287
  function random() {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/4294967296-.5
  }
  const ease=(x:number)=>x*x*(3-2*x)
  for(const [cells,weight] of [[8,1],[16,.63],[32,.39],[64,.24],[128,.14]] as const){
    const tile=Float32Array.from({length:cells*cells},random)
    for(let j=0;j<n;j++){
      const v=j*cells/n, b=Math.floor(v), y=ease(v-b)
      const row=b*cells, next=((b+1)%cells)*cells
      for(let i=0;i<n;i++){
        const u=i*cells/n, a=Math.floor(u), x=ease(u-a), c=(a+1)%cells
        const low=tile[row+a]!*(1-x)+tile[row+c]!*x
        const high=tile[next+a]!*(1-x)+tile[next+c]!*x
        const noise=low+(high-low)*y
        const k=i+j*n
        field[k]=field[k]!+noise*weight
        if(cells>=32)grain[k]=grain[k]!+noise*weight*2
      }
    }
  }
  const data=new Uint8Array(4*n*n)
  const byte=(v:number)=>Math.round(255*Math.max(0,Math.min(1,.5+v)))
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i
    data[4*k]=byte(1.36*(field[j*n+(i+1)%n]!-field[j*n+(i+n-1)%n]!))
    data[4*k+1]=byte(1.36*(field[(j+1)%n*n+i]!-field[(j+n-1)%n*n+i]!))
    data[4*k+2]=byte(.72*field[k]!)
    data[4*k+3]=byte(grain[k]!+.18*random())
  }
  const texture=new THREE.DataTexture(data,n,n)
  texture.magFilter=THREE.LinearFilter
  texture.minFilter=THREE.LinearMipmapLinearFilter
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}

// 水面和示踪粒子共用世界坐标下的波高。粒子着色器只取高度，其余输出由编译器消去。
export const seaSurface=/* glsl */ `
  uniform float seconds, direction, energy, shelter;
  const float wallZ=${offshoreZ.toFixed(3)};

  vec2 cycle(float phase){ return vec2(cos(phase),sin(phase)); }
  float waveHeight(vec2 p,float shoreZ,out vec4 swell,out vec4 coast,out vec2 slope,out vec2 curl){
    float z=p.y;
    float d=z-shoreZ;
    float oblique=.38*direction;
    float offshore=smoothstep(1.,25.,d);
    float refracted=z-.29*shoreZ*(1.-offshore);
    float bend=.54*sin(.167*p.x+.06*z)+.37*cos(.074*p.x-.15*z);
    float t=seconds;
    // 波峰沿 -Z 传播；direction>0 时波峰在沙滩上的交点向 +X 移动。
    float a=.778*(refracted-oblique*p.x)+1.87*t+bend;
    float b=1.16*(z-(.21*direction+.115)*p.x)+2.36*t+.46*sin(.28*p.x+.11*z);
    vec2 longWave=cycle(a);
    vec2 shortWave=cycle(b);
    float lee=0., wall=0.;
    curl=vec2(0.);
    if(shelter>.0){
      float behind=wallZ-z;
      float travel=max(0.,behind);
      float hit=p.x-oblique*travel;
      float penumbra=1.1+.235*travel;
      float shadow=1.-smoothstep(shelter-penumbra,shelter+penumbra,abs(hit));
      lee=shadow*smoothstep(-.3,1.2,behind);
      // 从堤端入射相位连续地向湾内发出弧形波。两侧相交处用矢量叠加，避免相位跳变。
      float l=length(p-vec2(-shelter,wallZ));
      float r=length(p-vec2( shelter,wallZ));
      vec2 arcL=cycle(.778*(wallZ+oblique*shelter-l*length(vec2(1.,oblique)))+1.87*t);
      vec2 arcR=cycle(.778*(wallZ-oblique*shelter-r*length(vec2(1.,oblique)))+1.87*t);
      vec2 diffracted=mix(arcR,arcL,smoothstep(-3.,3.,r-l));
      curl=vec2(diffracted.x,smoothstep(.25,3.,behind)*(1.-smoothstep(4.,15.,min(l,r)))*
                smoothstep(-2.,1.,shelter-abs(p.x)));
      longWave=mix(longWave,diffracted,lee*.88);
      shortWave=mix(shortWave,diffracted.yx,lee*.36);
      wall=(1.-smoothstep(shelter-.45,shelter+.85,abs(p.x)))*
           (1.-smoothstep(.0,2.35,abs(behind+.48)));
      longWave+=.23*wall*cycle(.94*behind+a);
    }
    float strength=energy*(1.-.76*lee);
    float packet=.78+.14*sin(.118*p.x+.142*z+.31*t)+.08*cos(.23*p.x-.068*z-.23*t);
    float chop=sin(1.54*z+.44*p.x+2.61*t);
    float lift=.22*longWave.x+.065*longWave.x*longWave.x+.097*shortWave.x+.032*chop;
    float y=strength*packet*lift*(.45+.55*smoothstep(-.4,3.7,d));
    // 上冲在水陆交界处逐渐铺薄，网格的陆侧余量始终埋在沙面内。
    y+=.067*strength*(1.-smoothstep(.0,2.5,d));
    y*=1.-smoothstep(62.,154.,z);
    swell=vec4(longWave,shortWave);
    coast=vec4(d,strength,lee,wall);
    slope=(vec2(-oblique,1.)*(.17+.10*longWave.x)*longWave.y+
           vec2(-.21*direction-.115,1.)*.108*shortWave.y)*strength*packet;
    return y;
  }
`

const vertex=/* glsl */ `
  ${seaSurface}
  attribute float shoreZ;
  varying vec3 world;
  varying vec4 swell;
  varying vec4 coast;
  varying vec2 slope;
  varying vec2 curl;
  void main(){
    // 近岸各行跟随沙滩移动，外海各行固定，过渡区保留正的网格间距。
    float z=position.z+shoreZ*(1.-smoothstep(wallZ,68.,position.z));
    float y=waveHeight(vec2(position.x,z),shoreZ,swell,coast,slope,curl);
    world=vec3(position.x,y,z);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
  }
`

const fragment=/* glsl */ `
  uniform sampler2D detailMap;
  uniform float seconds,direction;
  varying vec3 world;
  varying vec4 swell;
  varying vec4 coast;
  varying vec2 slope;
  varying vec2 curl;
  void main(){
    vec2 p=world.xz;
    float t=seconds;
    float depth=max(.0,.22*coast.x+world.y);
    // 岸边按实时滩坡着色；向海过渡到开阔海床，避免丁坝两侧的色差延伸到深水。
    depth=mix(depth,.22*world.z+world.y,smoothstep(8.,22.,world.z)*smoothstep(.35,2.35,depth));
    float strength=coast.y;
    float lee=coast.z;
    vec2 flow=vec2(-direction*.36,1.);
    mat2 turn=mat2(.82,.572,-.572,.82);
    vec4 sand=texture2D(detailMap,turn*p*.0068);
    vec4 patchwork=texture2D(detailMap,p*vec2(.012,.017)+flow*.005*t);
    vec4 ripples=texture2D(detailMap,(p+flow*.94*t)*vec2(.031,.072));
    vec4 specks=texture2D(detailMap,turn*(p+flow*.57*t)*vec2(.091,.132));
    float body=.70*patchwork.b+.30*ripples.b;
    float grain=.46*ripples.a+.31*specks.b+.23*specks.a;
    float heightNoise=(body-.5)*.65+(grain-.5)*.35;

    // 浅滩透出的沙色随深度衰减。底纹固定在海床上，水纹独立平移。
    float waterPath=depth*(1.+.40*(sand.b-.5)+.18*(sand.a-.5));
    vec3 water=mix(vec3(.48,.83,.66),vec3(.055,.61,.49),smoothstep(.04,1.46,waterPath));
    water=mix(water,vec3(.013,.39,.435),smoothstep(.95,4.6,waterPath));
    water=mix(water,vec3(.008,.202,.335),smoothstep(3.1,10.7,waterPath));
    water=mix(water,vec3(.009,.104,.235),smoothstep(8.,23.,waterPath));
    water*=.93+.13*sand.b+.15*heightNoise+.055*swell.x+.033*swell.z;
    water+=vec3(.01,.045,.027)*lee;
    float submerged=1.-smoothstep(1.,4.4,depth);
    float caustic=1.-smoothstep(.009,.115,abs(ripples.b+.25*specks.b-.64));
    water+=vec3(.069,.085,.046)*caustic*submerged*(.28+.72*sand.a);

    // 波面朝向决定天空反射。两级法线与波光使用同一套距离过滤。
    vec3 eye=normalize(cameraPosition-world);
    vec2 rough=(ripples.rg-.5)*vec2(.40,.60)+turn*(specks.rg-.5)*.26;
    vec2 gradient=slope+rough*(.35+.65*strength);
    vec3 normal=normalize(vec3(gradient.x,1.,gradient.y));
    vec3 skyRay=reflect(-eye,normal);
    float edge=1.-clamp(dot(normal,eye),0.,1.);
    float fresnel=.028+.68*edge*edge*edge*edge;
    vec3 sky=mix(vec3(.78,.904,.95),vec3(.19,.54,.82),smoothstep(-.04,.88,skyRay.y));
    water=mix(water,sky,fresnel);
    float sun=clamp(dot(skyRay,vec3(-.42,.71,-.565)),0.,1.);
    float screenStep=length(fwidth(p));
    float resolve=1.-smoothstep(.11,.48,screenStep);
    float gleam=.055*pow(sun,21.)+resolve*(.157*pow(sun,118.)+.47*pow(sun,460.));
    water+=vec3(1.,.946,.797)*gleam*(.25+.75*specks.b);
    water+=vec3(.045,.068,.064)*rough.y;

    // 向岸推进的碎浪。各段独立破碎，浪峰后留下不连续的薄沫与卷边。
    float noisyFront=.25*(ripples.b-.5)+.26*(patchwork.a-.5)+.16*(specks.b-.5);
    float roller=swell.x-.17*swell.y+.19*swell.z+noisyFront;
    float trail=swell.x+.56*swell.y+.38*noisyFront;
    float breakingPart=smoothstep(.16,.62,body+.23*(grain-.5));
    float aa=min(.18,.021+.52*fwidth(roller));
    float breaker=smoothstep(.81-aa,1.045+aa,roller);
    float lace=1.-smoothstep(.016,.086+.16*screenStep,abs(grain+.25*ripples.b-.63));
    float froth=breaker*(.63+.37*lace)*(.38+.62*breakingPart);
    froth+=.44*smoothstep(.59,1.12,trail)*smoothstep(.38,.68,body)*lace;
    float shoal=1.-smoothstep(1.26,4.45,depth/max(.26,strength)+heightNoise*1.75);
    float foam=froth*shoal*smoothstep(.08,.67,depth)*smoothstep(.095,.76,strength);

    // 薄水层的物理水深包含局部浪高，因此潮湿边沿随上冲和回落一起移动。
    float wash=depth+.27*heightNoise;
    float trim=1.-smoothstep(.025,.185,wash);
    float backwash=(1.-smoothstep(.14,.82,wash))*(.34*lace+.56*smoothstep(.22,.62,grain));
    foam=max(foam,(.94*trim+backwash)*(.37+.63*smoothstep(.1,.8,strength)));
    float wall=coast.w*(.19+.62*smoothstep(.0,.95,swell.x+noisyFront)+.29*lace);
    foam=max(foam,wall);
    float offshoreCaps=smoothstep(.97,1.15,roller)*smoothstep(.61,.8,body)*resolve;
    float arc=curl.y*smoothstep(.76,1.07,curl.x+noisyFront)*(.23+.24*lace)*resolve;
    foam=max(foam,arc);
    foam=max(foam,(.09+.25*lace)*offshoreCaps*smoothstep(.78,1.31,strength));
    vec3 foamColor=mix(vec3(.64,.852,.837),vec3(1.,1.,.987),.53*lace+.47*grain);
    water=mix(water,foamColor,clamp(foam,.0,.985));
    float haze=smoothstep(118.,285.,length(cameraPosition-world));
    water=mix(water,vec3(.58,.788,.87),haze*.86);
    gl_FragColor=vec4(water,1.);
    #include <colorspace_fragment>
  }
`

export function createSea(root:THREE.Group) {
  // 岸线每列只采样一次；外海逐步降低密度，无需每帧重建网格。
  const side:number[]=[]
  // 丁坝两侧的岸线会在很窄的范围内急转，局部加密以免波峰跨过整段滩面。
  for(let x=.125;x<=2;x+=.125)side.push(x)
  for(let x=2.5;x<=72;x+=.5)side.push(x)
  for(let x=73;x<=88;x++)side.push(x)
  for(let x=90;x<=150;x+=2)side.push(x)
  for(let x=155;x<=300;x+=5)side.push(x)
  const xs=[...side.slice().reverse().map(x=>-x),0,...side]
  const zs:number[]=[]
  for(let z=-5;z<=28;z+=.5)zs.push(z)
  for(let z=29;z<=64;z++)zs.push(z)
  for(let z=66;z<=100;z+=2)zs.push(z)
  for(let z=110;z<=280;z+=10)zs.push(z)
  const nx=xs.length,nz=zs.length
  const vertices=new Float32Array(3*nx*nz)
  const shores=new Float32Array(nx*nz)
  const faces=new Uint32Array((nx-1)*(nz-1)*6)
  let cursor=0
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=i+j*nx
    vertices[k*3]=xs[i]!
    vertices[k*3+2]=zs[j]!
    if(!i||!j)continue
    faces[cursor++]=k-nx-1;faces[cursor++]=k-1;faces[cursor++]=k-nx
    faces[cursor++]=k-nx;faces[cursor++]=k-1;faces[cursor++]=k
  }
  const geometry=new THREE.BufferGeometry()
  const shoreline=new THREE.BufferAttribute(shores,1).setUsage(THREE.DynamicDrawUsage)
  geometry.setIndex(new THREE.BufferAttribute(faces,1))
  geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3))
  geometry.setAttribute('shoreZ',shoreline)
  const uniforms={
    detailMap:{value:seaDetail()},seconds:{value:0},direction:{value:0},energy:{value:1},shelter:{value:0},
  }
  const material=new THREE.ShaderMaterial({
    uniforms,vertexShader:vertex,fragmentShader:fragment,toneMapped:false,
  })
  material.addEventListener('dispose',()=>uniforms.detailMap.value.dispose())
  const water=new THREE.Mesh(geometry,material)
  water.name='海水与近岸碎浪'
  water.frustumCulled=false
  root.add(water)
  let ready=false
  return {
    update(shore:(x:number)=>number,time:number,direction:number,energy:number,changed:boolean,shelter:number){
      uniforms.seconds.value=time
      uniforms.direction.value=direction
      uniforms.energy.value=energy
      uniforms.shelter.value=shelter
      if(!changed&&ready)return
      for(let i=0;i<nx;i++){
        const location=shore(xs[i]!)
        for(let k=i;k<shores.length;k+=nx)shores[k]=location
      }
      shoreline.needsUpdate=true
      ready=true
    },
  }
}
