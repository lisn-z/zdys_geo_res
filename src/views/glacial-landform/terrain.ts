import * as THREE from 'three'
import {bedPair,bedHeight,iceSurface,center,cirques,roches,TARN,hash,mix,noise,retreatSnow,SECTION_Z,type State} from './model'
import {medialMoraine} from './moraine'
import {createCrevasseTexture,crevasseFunctions} from './ice-detail'

// Apply the low-sun colour after direct + skylight have been combined, before
// tone mapping. Height, slope orientation and the actual sun shadow keep this
// on illuminated summits; shaded snow and the valley glacier remain blue-white.
const peakLighting=`
  float summitSun=1.;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow summitShadow=directionalLightShadows[0];
    summitSun=receiveShadow?getShadow(directionalShadowMap[0],summitShadow.shadowMapSize,summitShadow.shadowIntensity,summitShadow.shadowBias,summitShadow.shadowRadius,vDirectionalShadowCoord[0]):1.;
  #endif
  float summitGold=smoothstep(1380.,2150.,gWorld.y)*smoothstep(.02,.52,dot(normalize(gSurfaceNormal),normalize(vec3(-3300.,2400.,2400.))))*summitSun;
  outgoingLight=mix(outgoingLight,outgoingLight*vec3(1.22,.82,.38),summitGold*.84);
`

export const iceFunctions = `
float sm(float a,float b,float v){float t=clamp((v-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
float axis(float z){return 145.*sin((z+180.)/830.)+60.*sin(z/470.);}
float valley(float z){return 160.+(1800.-clamp(z,-6500.,3300.))*.175;}
float sourceMeltFactor(float z){return .42+1.42*sm(-3750.,-3200.,z);}
float sourceTop(int i,float q,float erosion){float base=i==0?1005.:(i==1?1160.:1300.);float melt=i==0?230.*(1.-sqrt(q))*(sourceMeltFactor(-3300.)-1.)*sm(.78,1.,erosion):0.;return base+190.*(1.-erosion)+230.*sqrt(q)*(i==0?1.:sm(.025,.16,q))-melt;}
float trunk(float z,float q,float erosion){float a=315.*pow(q,.36),head=valley(-3300.)-65.+a;return valley(z)-65.+a+(sourceTop(0,q,erosion)-head)*(1.-sm(-3300.,-2100.,z));}
float snowLayer(vec2 p,float q,float erosion,float bed){
 if(q<=.00001)return bed-2.;float top=bed-2.;
 ${cirques.slice(0,3).map((c,i)=>`{vec2 origin=vec2(${c.x.toFixed(3)},${c.z.toFixed(3)}),d=(p-origin)/vec2(${c.rx.toFixed(1)},${c.rz.toFixed(1)});float r2=dot(d,d),amount=${i===0?'1.':'sm(.025,.16,q)'};if(r2<1.4&&amount>0.){float along=sourceTop(${i},q,erosion);${i===0?'if(p.y>origin.y)along=trunk(p.y,q,erosion);else along+=230.*(1.-sqrt(q))*(sourceMeltFactor(origin.y)-sourceMeltFactor(p.y))*sm(.78,1.,erosion);':`float bz=${i===1?'-2090.':'-1360.'};vec2 ab=vec2(axis(bz),bz)-origin;along=mix(along,trunk(bz,q,erosion),max(0.,dot(p-origin,ab)/dot(ab,ab)));`}top=max(top,bed-2.+max(0.,along-95.*r2-bed+2.)*(1.-sm(1.02,1.4,r2)));}}`).join('\n')}
 return top;
}
float iceSheet(vec2 p,float q,float erosion,float bed){
 if(q<=.00001)return bed-2.;
 float end=-3300.+(-3500.+5090.*pow(clamp(q,0.,1.32),.48)+3300.)*sm(.06,.30,q);
 float d=abs(p.x-axis(p.y)),w=470.+50.*sin(p.y/900.),a=315.*pow(q,.36);
 float h=bed-2.,snout=end-120.*pow(d/w,2.)+26.*sin(p.x*.016+q*3.)+12.*sin(p.x*.041);
 if(d<w&&p.y<snout&&p.y>=-3300.){float envelope=trunk(p.y,q,erosion)-a*pow(d/w,2.);float contact=(1.-sm(snout-650.,snout,p.y))*(1.-sm(w-95.,w,d));h=bed-2.+max(0.,envelope-bed+2.)*contact;}
 for(int i=0;i<2;i++){
  vec2 start=i==0?vec2(-1160.,-2380.):vec2(1130.,-3320.);
  float bz=i==0?-1360.:-2090.;vec2 endPoint=vec2(axis(bz),bz),ab=endPoint-start;
  float t=dot(p-start,ab)/dot(ab,ab),dist=length(p-mix(start,endPoint,clamp(t,0.,1.)));
  float advance=1.26*sm(.12,.62,q),width=260.*(1.-.58*sm(.65,1.,t));
  if(t<0.||t>1.||t>=advance||dist>=width)continue;
  float envelope=mix(sourceTop(i==0?2:1,q,erosion),trunk(bz,q,erosion),t)-230.*sqrt(q)*pow(dist/width,2.);
  float contact=(1.-sm(advance-.22,advance,t))*(1.-sm(width*.68,width,dist));h=max(h,bed-2.+max(0.,envelope-bed+2.)*contact);
 }
 return h;
}
float surface(vec2 p,float q,float erosion,float bed){float relief=(3.+1.4*sin(p.x*.032+p.y*.009)+.9*sin(p.x*.014-p.y*.026))*(1.-sm(.12,.4,q))*sm(.8,1.,erosion);return max(iceSheet(p,q,erosion,bed),snowLayer(p,q,erosion,bed))-relief;}
`

export function createGlacialTerrain(renderer:THREE.WebGLRenderer) {
  const root=new THREE.Group(),geometries:THREE.BufferGeometry[]=[],materials:THREE.Material[]=[],textures:THREE.Texture[]=[]
  const erosion={value:0},deposit={value:0},iceAmount={value:0},cut={value:0},time={value:0},remnantSnow={value:0}
  const medialBand={value:new THREE.Vector3(0,0,0)}
  const crevasses=createCrevasseTexture();textures.push(crevasses)
  // One continuous world-space snow field, with broad connected patches and
  // irregular smaller edges. No periodic sine stripes or per-triangle masks.
  const snowPixels=new Uint8Array(256*256*4)
  for(let z=0;z<256;z++)for(let x=0;x<256;x++){
    const broad=noise(x/40+3.7,z/40+9.1),medium=noise(x/19+17.3,z/19+5.8),fine=noise(x/8+41.2,z/8+27.6)
    const v=Math.round(255*(broad*.58+medium*.28+fine*.14));snowPixels.set([v,v,v,255],(z*256+x)*4)
  }
  const snowPatches=new THREE.DataTexture(snowPixels,256,256);snowPatches.magFilter=THREE.LinearFilter;snowPatches.minFilter=THREE.LinearMipmapLinearFilter;snowPatches.generateMipmaps=true;snowPatches.needsUpdate=true;textures.push(snowPatches)
  let disposed=false,lastState:State={erosion:-1,deposit:-1,ice:-1},sectionOn=false
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256
  const ctx=canvas.getContext('2d')!,pixels=ctx.createImageData(256,256)
  for(let z=0;z<256;z++)for(let x=0;x<256;x++) {const v=120+noise(x/13,z/13)*95+hash(x,z)*22;pixels.data.set([v,v*.99,v*.97,255],(z*256+x)*4)}
  ctx.putImageData(pixels,0,0)
  const fallback=new THREE.CanvasTexture(canvas);fallback.wrapS=fallback.wrapT=THREE.RepeatWrapping;fallback.colorSpace=THREE.SRGBColorSpace;textures.push(fallback)
  const rockTexture={value:fallback as THREE.Texture}
  new THREE.TextureLoader().load('/geo-resources-folder/images/landslide-debris-flow/rock_boulder_dry_diff_1k.jpg',t=>{if(disposed){t.dispose();return}t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());textures.push(t);rockTexture.value=t},undefined,()=>{})

  function grid(xs:number[],zs:number[]) {
    const positions:number[]=[],old:number[]=[],next:number[]=[],till:number[]=[],indices:number[]=[]
    for(const z of zs)for(const x of xs){const [a,b,d]=bedPair(x,z);positions.push(x,a,z);old.push(a);next.push(b);till.push(d)}
    for(let j=0;j<zs.length-1;j++)for(let i=0;i<xs.length-1;i++){const a=j*xs.length+i,b=a+1,c=a+xs.length,d=c+1;indices.push(a,c,b,b,c,d)}
    const geometry=new THREE.BufferGeometry();geometry.setIndex(indices);geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(positions.flatMap((v,i)=>i%3===0?[v/210,positions[i+2]!/210]:[]),2));geometry.computeVertexNormals()
    const normal0=(geometry.getAttribute('normal') as THREE.BufferAttribute).clone()
    const p=geometry.getAttribute('position') as THREE.BufferAttribute
    for(let i=0;i<old.length;i++)p.setY(i,next[i]!);geometry.computeVertexNormals()
    geometry.setAttribute('aOldNormal',normal0);geometry.setAttribute('aNewNormal',(geometry.getAttribute('normal') as THREE.BufferAttribute).clone())
    for(let i=0;i<old.length;i++)p.setY(i,old[i]!)
    geometry.setAttribute('aBed',new THREE.Float32BufferAttribute(old.flatMap((v,i)=>[v,next[i]!,till[i]!]),3))
    geometry.computeBoundingSphere();geometries.push(geometry);return geometry
  }
  function coords(min:number,max:number,coreMin:number,coreMax:number,step:number){const a:number[]=[];for(let v=min;v<max;){a.push(v);v+=v<coreMin||v>coreMax?130:step}a.push(max);return a}
  const landXs=coords(-7200,7200,-1900,1900,23),landZs=Array.from(new Set([...coords(-8800,5000,-5500,2100,25),SECTION_Z])).sort((a,b)=>a-b)
  const landGeometry=grid(landXs,landZs)
  const commonUniforms={gErosion:erosion,gDeposit:deposit,gIce:iceAmount,gCut:cut,gTime:time,gRetreat:remnantSnow,gCrevasses:{value:crevasses}}
  const rock=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.94,envMapIntensity:.3})
  rock.shadowSide=THREE.FrontSide
  rock.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,commonUniforms,{gRock:rockTexture,gSnowPatches:{value:snowPatches}})
    shader.vertexShader='attribute vec3 aBed;attribute vec3 aOldNormal;attribute vec3 aNewNormal;uniform float gErosion;uniform float gDeposit;varying vec3 gWorld;varying vec3 gSurfaceNormal;\n'+shader.vertexShader
      .replace('#include <beginnormal_vertex>','vec3 objectNormal=normalize(mix(aOldNormal,aNewNormal,gErosion));')
      .replace('#include <begin_vertex>','vec3 transformed=position;transformed.y=mix(aBed.x,aBed.y,gErosion)+aBed.z*gDeposit;')
      .replace('#include <project_vertex>','gWorld=(modelMatrix*vec4(transformed,1.)).xyz;gSurfaceNormal=normalize(mat3(modelMatrix)*objectNormal);\n#include <project_vertex>')
    shader.fragmentShader='uniform sampler2D gRock,gSnowPatches;uniform float gCut,gErosion,gDeposit,gRetreat;varying vec3 gWorld;varying vec3 gSurfaceNormal;\n'+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>\nif(gCut>.5&&gWorld.z>${SECTION_Z.toFixed(1)})discard;`)
      .replace('#include <map_fragment>',`
        vec3 gn=normalize(gSurfaceNormal);vec3 weights=pow(abs(gn),vec3(5.));weights/=max(.001,dot(weights,vec3(1.)));
        vec3 p=gWorld*.009;
        p+=vec3(sin(gWorld.z*.0018),sin(gWorld.x*.0021),sin(gWorld.y*.003))*.24;
        vec3 tex=texture2D(gRock,p.yz).rgb*weights.x+texture2D(gRock,p.xz).rgb*weights.y+texture2D(gRock,p.xy).rgb*weights.z;
        vec2 rotated=mat2(.8,-.6,.6,.8)*gWorld.xz;
        vec3 large=texture2D(gRock,rotated*.0017).rgb;
        vec3 stone=mix(tex,large,.28)*vec3(.53,.61,.69);
        float detail=texture2D(gRock,gWorld.xz*.008).g;
        float up=max(0.,gn.y),height=gWorld.y+(detail-.45)*240.;
        // Snow settles on shoulders and ledges. Steep headwalls retain exposed
        // rock, so the outline of cirques, aretes and horns stays readable.
        float snowPatch=texture2D(gRock,gWorld.xz*.00085+vec2(.42,.19)).r;
        float snow=smoothstep(1000.,1780.,height)*smoothstep(.26,.74,up+(snowPatch-.5)*.25);
        snow=smoothstep(.18,.72,snow);
        // A thin, broken remnant stays on high, sheltered shoulders after the
        // valley glacier retreats. It follows the rock surface, not a new ice slab.
        float sheltered=.55+.45*max(0.,gn.z);
        float remnant=smoothstep(780.,1440.,height)*smoothstep(.30,.72,up+(snowPatch-.5)*.22)*smoothstep(.22,.58,snowPatch)*sheltered;
        snow=max(snow,remnant*.78);
        float snowAxis=145.*sin((gWorld.z+180.)/830.)+60.*sin(gWorld.z/470.);
        float valleyMask=(1.-smoothstep(240.,510.,abs(gWorld.x-snowAxis)))*smoothstep(-3060.,-2700.,gWorld.z)*(1.-smoothstep(850.,1240.,gWorld.z));
        float broken=texture2D(gSnowPatches,(gWorld.xz+vec2(3100.,4000.))/6200.).r;
        float valleySnow=gRetreat*valleyMask*smoothstep(.18,.68,up)*smoothstep(.38,.60,broken);
        snow=max(snow,valleySnow*.94);
        float fissure=texture2D(gRock,vec2(gWorld.x*.003+gWorld.y*.0005,gWorld.z*.0015)).r;
        stone*=.78+fissure*.36;
        float meadow=(1.-smoothstep(420.,740.,height))*smoothstep(.70,.94,up)*smoothstep(.3,.62,detail);
        stone=mix(stone,stone*vec3(.74,.88,.66),meadow*.42);
        vec3 snowColor=mix(vec3(.70,.82,.92),vec3(.94,.97,1.),.55+detail*.45);
        float rockRelief=dot(tex,vec3(.3,.5,.2))*1.3*(1.-snow)+detail*snow*.12;
        float polished=0.;
        ${roches.map(r=>`{vec2 rp=gWorld.xz-vec2(${r.x.toFixed(3)},${r.z.toFixed(1)});float mask=(1.-smoothstep(${(r.width*.63).toFixed(1)},${r.width.toFixed(1)},abs(rp.x)))*smoothstep(${-r.stoss}.,${(-r.stoss*.7).toFixed(1)},rp.y)*(1.-smoothstep(-25.,8.,rp.y));polished=max(polished,mask);}`).join('\n')}
        polished*=smoothstep(.28,.85,gErosion);
        snow*=1.-polished*.92;
        float stripes=gWorld.x*.93+sin(gWorld.x*.24)*1.6+sin(gWorld.z*.004)*.09;
        float scratches=pow(.5+.5*sin(stripes),24.)*(.22+texture2D(gRock,vec2(gWorld.x*.019,gWorld.z*.003)).r*.65);
        scratches+=pow(.5+.5*sin(gWorld.x*2.71+sin(gWorld.x*.76)),32.)*.22;
        stone=mix(stone,vec3(.30,.33,.34)*(.72+large*.4)*(1.-scratches*.25),polished*.65);
        rockRelief=mix(rockRelief,detail*.23-scratches*.16,polished);
        float axis=145.*sin((gWorld.z+180.)/830.)+60.*sin(gWorld.z/470.);
        float distance=abs(gWorld.x-axis);
        float sideTill=exp(-pow((distance-345.)/64.,2.))*smoothstep(-1400.,-700.,gWorld.z)*(1.-smoothstep(1250.,1600.,gWorld.z));
        float endAxis=${center(1590).toFixed(3)},endZ=1590.-.0026*pow(gWorld.x-endAxis,2.);
        float endTill=exp(-pow((gWorld.z-endZ)/85.,2.))*(1.-smoothstep(285.,390.,abs(gWorld.x-endAxis)));
        float till=clamp(sideTill+endTill,0.,1.)*gDeposit;
        float gravel=texture2D(gRock,gWorld.xz*.06).r;
        stone=mix(stone,vec3(.24,.27,.28)*(.65+gravel*.65),till*.86);
        rockRelief+=gravel*till*.6;
        diffuseColor.rgb*=mix(stone,snowColor,snow);
      `)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
        vec3 rx=cross(dy,normal),ry=cross(normal,dx);float det=dot(dx,rx);
        normal=normalize(abs(det)*normal-sign(det)*(dFdx(rockRelief)*rx+dFdy(rockRelief)*ry));
      `)
      .replace('#include <opaque_fragment>',`${peakLighting}\nfloat haze=smoothstep(6200.,17500.,length(cameraPosition-gWorld))*.40;outgoingLight=mix(outgoingLight,vec3(.18,.29,.43),haze);\n#include <opaque_fragment>`)
  }
  materials.push(rock)
  const land=new THREE.Mesh(landGeometry,rock);land.receiveShadow=true;land.castShadow=true;root.add(land)

  // Keep the ice surface smooth through the contact line. Outside the ice,
  // vertices pass beneath the bed instead of being lifted onto the rock wall.
  const iceGeometry=grid(coords(-1690,1690,-1690,1690,14),Array.from(new Set([...coords(-3790,1950,-3790,1950,16),SECTION_Z])).sort((a,b)=>a-b))
  const ice=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.7,metalness:0,envMapIntensity:.45,alphaToCoverage:true})
  ice.shadowSide=THREE.FrontSide
  ice.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,commonUniforms,{gRock:rockTexture,gMedial:medialBand})
    shader.vertexShader=`attribute vec3 aBed;attribute vec3 aOldNormal;attribute vec3 aNewNormal;uniform float gErosion;uniform float gDeposit;uniform float gIce;varying vec3 gWorld;varying vec3 gSurfaceNormal;varying float gThickness;${iceFunctions}${crevasseFunctions}\n`+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`float localBed=mix(aBed.x,aBed.y,gErosion)+aBed.z*gDeposit;vec3 bn=normalize(mix(aOldNormal,aNewNormal,gErosion));vec2 slope=-bn.xz/max(.08,bn.y);float delta=6.;float leftH=detailedIce(position.xz-vec2(delta,0.),gIce,gErosion,localBed-slope.x*delta);float rightH=detailedIce(position.xz+vec2(delta,0.),gIce,gErosion,localBed+slope.x*delta);float backH=detailedIce(position.xz-vec2(0.,delta),gIce,gErosion,localBed-slope.y*delta);float frontH=detailedIce(position.xz+vec2(0.,delta),gIce,gErosion,localBed+slope.y*delta);vec3 objectNormal=normalize(vec3(leftH-rightH,2.*delta,backH-frontH));`)
      .replace('#include <begin_vertex>',`vec3 transformed=position;float bed=mix(aBed.x,aBed.y,gErosion)+aBed.z*gDeposit;float top=detailedIce(position.xz,gIce,gErosion,bed);gThickness=top-bed;transformed.y=top;`)
      .replace('#include <project_vertex>','gWorld=(modelMatrix*vec4(transformed,1.)).xyz;gSurfaceNormal=normalize(mat3(modelMatrix)*objectNormal);\n#include <project_vertex>')
    shader.fragmentShader=`uniform float gCut;uniform float gIce;uniform vec3 gMedial;uniform sampler2D gRock;varying vec3 gWorld;varying vec3 gSurfaceNormal;varying float gThickness;${iceFunctions}${crevasseFunctions}\n`+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>\nif(gThickness<.08||(gCut>.5&&gWorld.z>${SECTION_Z.toFixed(1)}))discard;diffuseColor.a*=smoothstep(.08,1.4,gThickness);`)
      .replace('#include <map_fragment>',`
        float across=gWorld.x-axis(gWorld.z), fine=texture2D(gRock,gWorld.xz*.016).g;
        float broad=texture2D(gRock,gWorld.xz*.0019).g;
        float snow=sm(1060.,1340.,gWorld.y+(broad-.5)*100.);
        float crackZone=(1.-snow*.94)*sm(8.,35.,gThickness);
        float cutDepth=fractureAt(gWorld.xz);
        float cracks=sm(.12,.82,cutDepth)*crackZone;
        float lip=sm(.015,.16,cutDepth)*crackZone;
        float fluting=pow(.5+.5*sin(across*.22+broad*4.),3.)*(1.-snow)*.09;
        vec3 glacier=mix(vec3(.14,.36,.48),vec3(.57,.76,.85),.45+fine*.36);
        glacier=mix(glacier,vec3(.91,.96,.99),snow)*(.91+fine*.08+broad*.05);
        glacier=mix(glacier,vec3(.94,.98,1.),lip*.52);
        glacier=mix(glacier,vec3(.035,.18,.29),cracks*.86);
        glacier-=vec3(.09,.055,.025)*fluting;
        float iceRelief=fine*.72+fluting+lip*.4-cracks*2.;
        float edge=1.-smoothstep(3.,38.,gThickness);
        float medialOffset=(68.+sin(gWorld.z*.003)*19.+sin(gWorld.z*.018)*4.)*sm(gMedial.y,gMedial.y+480.,gWorld.z);
        float medial=(1.-smoothstep(5.+broad*7.,12.+broad*14.,abs(across+medialOffset)))*gMedial.x*sm(gMedial.y,gMedial.y+45.,gWorld.z)*(1.-sm(gMedial.z-45.,gMedial.z,gWorld.z))*sm(4.,12.,gThickness);
        float grit=texture2D(gRock,gWorld.xz*.07).r;
        glacier=mix(glacier,vec3(.17,.21,.23),clamp(edge*.30+medial*(.25+sm(.18,.66,grit)*.62),0.,.87)*(1.-snow));
        diffuseColor.rgb*=glacier;
      `)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.52,.94,snow);')
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
        vec3 rx=cross(dy,normal),ry=cross(normal,dx);float det=dot(dx,rx);
        normal=normalize(abs(det)*normal-sign(det)*(dFdx(iceRelief)*rx+dFdy(iceRelief)*ry));
      `)
      .replace('#include <opaque_fragment>',`${peakLighting}\n#include <opaque_fragment>`)
  }
  materials.push(ice)
  const glacier=new THREE.Mesh(iceGeometry,ice);glacier.frustumCulled=false;glacier.castShadow=true;glacier.receiveShadow=true;root.add(glacier)
  // Shadow passes must use the same evolving surface, rather than the initial
  // positions stored in the vertex buffer (which would cast floating shadows).
  for(const [mesh,isIce] of [[land,false],[glacier,true]] as const){
    const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking})
    depth.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,commonUniforms)
      shader.vertexShader=`attribute vec3 aBed;uniform float gErosion,gDeposit,gIce;varying vec3 depthWorld;varying float depthThickness;${isIce?iceFunctions+crevasseFunctions:''}\n`+shader.vertexShader
        .replace('#include <begin_vertex>',`vec3 transformed=position;float bed=mix(aBed.x,aBed.y,gErosion)+aBed.z*gDeposit;transformed.y=${isIce?'detailedIce(position.xz,gIce,gErosion,bed)':'bed'};depthThickness=transformed.y-bed;depthWorld=transformed;`)
      shader.fragmentShader='uniform float gCut;varying vec3 depthWorld;varying float depthThickness;\n'+shader.fragmentShader
        .replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>\nif(gCut>.5&&depthWorld.z>${SECTION_Z.toFixed(1)})discard;${isIce?'if(depthThickness<.08)discard;':''}`)
    }
    depth.customProgramCacheKey=()=>isIce?'glacial-ice-depth':'glacial-land-depth'
    materials.push(depth);mesh.customDepthMaterial=depth
  }

  // A solid transverse cut face sampled from the same bed and ice surface.
  const cross=new THREE.Group();cross.visible=false;root.add(cross)
  const capXs=landXs,capN=capXs.length-1,capRockG=new THREE.BufferGeometry(),capIceG=new THREE.BufferGeometry()
  for(const g of [capRockG,capIceG]){g.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(capN*18),3));geometries.push(g)}
  const capRockM=new THREE.MeshStandardMaterial({color:'#797a75',roughness:1,side:THREE.DoubleSide})
  capRockM.onBeforeCompile=s=>{s.vertexShader='varying vec3 cp;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncp=position;');s.fragmentShader='varying vec3 cp;\n'+s.fragmentShader.replace('#include <map_fragment>','diffuseColor.rgb*=.80+.14*sin(cp.y*.031+sin(cp.x*.006)*.8)+.06*sin(cp.y*.14);')}
  const capIceM=new THREE.MeshStandardMaterial({color:'#6ca7ba',roughness:.65,side:THREE.DoubleSide})
  materials.push(capRockM,capIceM);cross.add(new THREE.Mesh(capRockG,capRockM),new THREE.Mesh(capIceG,capIceM))
  const capPairs=capXs.map(x=>bedPair(x,SECTION_Z))
  function capUpdate(s:State){
    const rp=capRockG.getAttribute('position') as THREE.BufferAttribute,ip=capIceG.getAttribute('position') as THREE.BufferAttribute
    for(let i=0;i<capN;i++){
      const x=capXs[i]!,x2=capXs[i+1]!,a=capPairs[i]!,b=capPairs[i+1]!
      const y=mix(a[0],a[1],s.erosion)+a[2]*s.deposit,y2=mix(b[0],b[1],s.erosion)+b[2]*s.deposit
      const top=Math.max(y,iceSurface(x,SECTION_Z,s,y)),top2=Math.max(y2,iceSurface(x2,SECTION_Z,s,y2))
      const points=[[x,-150],[x2,-150],[x,y],[x,y],[x2,-150],[x2,y2]]
      const frozen=[[x,y],[x2,y2],[x,top],[x,top],[x2,y2],[x2,top2]]
      for(let k=0;k<6;k++){rp.setXYZ(i*6+k,points[k]![0]!,points[k]![1]!,SECTION_Z-.04);ip.setXYZ(i*6+k,frozen[k]![0]!,frozen[k]![1]!,SECTION_Z-.03)}
    }
    rp.needsUpdate=ip.needsUpdate=true;capRockG.computeVertexNormals();capIceG.computeVertexNormals();capRockG.computeBoundingSphere();capIceG.computeBoundingSphere()
  }

  const stoneG=new THREE.IcosahedronGeometry(1,0),stoneM=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.95});geometries.push(stoneG);materials.push(stoneM)
  const stoneCount=2620,stones=new THREE.InstancedMesh(stoneG,stoneM,stoneCount);stones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);stones.frustumCulled=false;stones.receiveShadow=true;root.add(stones)
  const placements=Array.from({length:stoneCount},(_,i)=>{
    if(i>=2300){
      const angle=hash(i,22)*Math.PI*2,r=.68+hash(i,45)*.22
      const x=TARN.x+Math.cos(angle)*TARN.rx*r,z=TARN.z+Math.sin(angle)*TARN.rz*r
      return {x,z,size:2+hash(i,3)**3*9,pair:bedPair(x,z),seed:hash(i,2)}
    }
    const terminal=i<900,xOffset=(hash(i,9)-.5)*720
    const z=terminal?1590-.0026*xOffset*xOffset+(hash(i,13)-.5)*130:-1150+hash(i,13)*2500
    const x=terminal?center(1590)+xOffset:center(z)+(i%2===0?1:-1)*(345+(hash(i,9)-.5)*100)
    const size=1.3+hash(i,3)**3*10
    return {x,z,size,pair:bedPair(x,z),seed:hash(i,2)}
  })
  const dummy=new THREE.Object3D(),color=new THREE.Color()
  for(let i=0;i<stoneCount;i++)stones.setColorAt(i,color.setHSL(.56,.045,.29+hash(i,8)*.20))
  function stonesUpdate(s:State){
    for(let i=0;i<stoneCount;i++){
      const a=placements[i]!,y=mix(a.pair[0],a.pair[1],s.erosion)+a.pair[2]*s.deposit,show=s.deposit>.001&&(!sectionOn||a.z<=SECTION_Z)
      dummy.position.set(a.x,y+a.size*.28*s.deposit,a.z);dummy.rotation.set(a.seed*2,a.seed*9,a.seed);dummy.scale.set(a.size*1.2,a.size*.7,a.size*.9).multiplyScalar(show?s.deposit:0);dummy.updateMatrix();stones.setMatrixAt(i,dummy.matrix)
    }stones.instanceMatrix.needsUpdate=true
  }

  // Sparse moving surface tracers illustrate direction, not a reverse-moving front.
  const flowCount=120,flowG=new THREE.BufferGeometry(),flowArray=new Float32Array(flowCount*6);flowG.setAttribute('position',new THREE.BufferAttribute(flowArray,3));geometries.push(flowG)
  const flowM=new THREE.LineBasicMaterial({color:'#5eb6d2',transparent:true,opacity:.72,depthWrite:false});materials.push(flowM)
  const flows=new THREE.LineSegments(flowG,flowM);flows.frustumCulled=false;root.add(flows)
  const routeData=Array.from({length:flowCount},(_,i)=>({phase:hash(i,81),side:i<80?0:i<100?-1:1,across:(hash(i,19)-.5)*(i<80?490:90)}))
  function flowUpdate(clock:number,s:State,on:boolean){
    flows.visible=on&&s.ice>.14
    if(!flows.visible)return
    for(let i=0;i<flowCount;i++){
      const r=routeData[i]!,phase=(r.phase+clock*.012)%1
      let z=-3300+phase*4800,z2=z+32,x=center(z)+r.across,x2=center(z2)+r.across
      if(r.side){const ax=r.side<0?-1160:1130,az=r.side<0?-2380:-3320,bz=r.side<0?-1360:-2090,bx=center(bz),dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz),t=.02+phase*.95,t2=Math.min(.995,t+32/length);x=mix(ax,bx,t)+r.across*dz/length;z=mix(az,bz,t)-r.across*dx/length;x2=mix(ax,bx,t2)+r.across*dz/length;z2=mix(az,bz,t2)-r.across*dx/length}
      const h=iceSurface(x,z,s),h2=iceSurface(x2,z2,s)
      const visible=phase>.025&&phase<.96&&h>bedHeight(x,z,s)+5&&h2>bedHeight(x2,z2,s)+5&&h2<=h+.1&&(!sectionOn||z2<SECTION_Z)
      flowArray.set(visible?[x,h+2,z,x2,h2+2,z2]:[0,-200,0,0,-200,0],i*6)
    }(flowG.getAttribute('position') as THREE.BufferAttribute).needsUpdate=true
  }

  function update(s:State,section:boolean,clock:number,flow:boolean,physical=s){
    erosion.value=s.erosion;deposit.value=s.deposit;iceAmount.value=s.ice;cut.value=section?1:0;time.value=clock
    remnantSnow.value=retreatSnow(physical)
    const changed=s.erosion!==lastState.erosion||s.deposit!==lastState.deposit||s.ice!==lastState.ice||section!==sectionOn
    sectionOn=section;cross.visible=section
    if(changed){const medial=medialMoraine(s);medialBand.value.set(medial.strength,medial.startZ,medial.endZ);if(section)capUpdate(s);stonesUpdate(s);lastState={...s};renderer.shadowMap.needsUpdate=true}
    flowUpdate(clock,s,flow)
  }
  return {root,update,dispose(){disposed=true;geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());root.clear()}}
}

