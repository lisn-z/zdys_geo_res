import * as THREE from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {hash} from './math'
import {paintedLight,valleyMist,karstMist} from './painted-daylight'
import {limestone,hillForest} from './limestone-surface'
import {sandstone,woodland} from './danxia-surface'

export function createMaterials(renderer:THREE.WebGLRenderer,kind:'danxia'|'karst',forestUrl?:string,rockUrls?:{color:string;height:string},invalidate?:()=>void){
 const textures:THREE.Texture[]=[],materials:THREE.Material[]=[];let dead=false
 const geology={value:1},fallback=new THREE.DataTexture(new Uint8Array([130,130,130,255]),1,1);fallback.needsUpdate=true;textures.push(fallback)
 const photo={value:fallback as THREE.Texture},canopyMap={value:fallback as THREE.Texture},heightMap={value:fallback as THREE.Texture}
 function load(url:string,uniform:{value:THREE.Texture},color=false){new THREE.TextureLoader().load(url,t=>{if(dead){t.dispose();return}t.wrapS=t.wrapT=THREE.RepeatWrapping;if(color)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(2,renderer.capabilities.getMaxAnisotropy());textures.push(t);uniform.value=t;invalidate?.()})}
 if(forestUrl)load(forestUrl,canopyMap,true)
 if(rockUrls){load(rockUrls.color,photo,true);load(rockUrls.height,heightMap)}
 const random=new THREE.DataTexture(Uint8Array.from({length:65536},(_,i)=>hash(i+15)*255),256,256,THREE.RedFormat)
 random.wrapS=random.wrapT=THREE.RepeatWrapping;random.generateMipmaps=true
 random.minFilter=THREE.LinearMipmapLinearFilter;random.magFilter=THREE.LinearFilter;random.needsUpdate=true;textures.push(random)
 function rock(vegetation=false){
  const mat=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.90});materials.push(mat)
  mat.customProgramCacheKey=()=>kind+(vegetation?'-vegetated-v5':'-bare-v4')
  mat.onBeforeCompile=sh=>{
   sh.uniforms.labGeology=geology;sh.uniforms.labPhoto=photo;sh.uniforms.labCanopy=canopyMap;sh.uniforms.labHeight=heightMap
   sh.vertexShader='varying vec3 labWorld;varying vec3 labSurfaceNormal;\n'+sh.vertexShader.replace('#include <defaultnormal_vertex>','#include <defaultnormal_vertex>\nlabSurfaceNormal=inverseTransformDirection(transformedNormal,viewMatrix);').replace('#include <project_vertex>',[
    'vec4 wp=vec4(transformed,1.);',
    '#ifdef USE_INSTANCING','wp=instanceMatrix*wp;','#endif',
    'labWorld=(modelMatrix*wp).xyz;','#include <project_vertex>'].join('\n'))
   sh.uniforms.labNoise={value:random}
   sh.fragmentShader='uniform sampler2D labNoise;\n'+sh.fragmentShader
   if(vegetation&&kind==='danxia'){
    sh.vertexShader='attribute float bankDistance;varying float labBank;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlabBank=bankDistance;')
    sh.fragmentShader='varying float labBank;\n'+sh.fragmentShader
   }
   const helpers=[
    'uniform float labGeology;uniform sampler2D labPhoto,labCanopy,labHeight;varying vec3 labWorld,labSurfaceNormal;',
    'vec3 surfaceSample(sampler2D tex,vec3 p,vec3 w){return texture2D(tex,p.zy).rgb*w.x+texture2D(tex,p.xz).rgb*w.y+texture2D(tex,p.xy).rgb*w.z;}'
   ].join('\n')
   const strata=kind==='danxia'?sandstone:limestone
   const vegetationCode=!vegetation?'':kind==='danxia'?woodland:hillForest
   sh.fragmentShader=helpers+'\n'+sh.fragmentShader.replace('#include <map_fragment>',[
    'vec3 norm=normalize(labSurfaceNormal),w=pow(abs(norm),vec3(5.));w/=max(.001,w.x+w.y+w.z);',
    // Two unequal scales and broad weather stains break obvious wallpaper repeats.
    kind==='danxia'
     ? 'vec3 p=labWorld*vec3(.0033,.0038,.0033);p.y+=.018*sin(p.x*6.+p.z*5.);vec3 coarse=surfaceSample(labPhoto,p,w);'
     : 'vec3 p=labWorld*.013;vec3 coarse=surfaceSample(labPhoto,p,w);',
    kind==='danxia'?'vec3 detail=coarse;':'vec3 detail=texture2D(labPhoto,(labWorld.xz+vec2(.86,.58)*labWorld.y)*.055).rgb;',
    'float macro=texture2D(labHeight,labWorld.xz*.0016+vec2(.19,.41)).r;',
    'vec3 tex=mix(coarse,detail,.29)*(.78+macro*.39);float grain=dot(tex,vec3(.29,.53,.18));',
    strata,vegetationCode,
    kind==='danxia'?'float heightValue=macro;':'float heightValue=mix(grain,macro,.12);',
    'grain=mix(heightValue,grain,.36);'
   ].join('\n')).replace('#include <normal_fragment_maps>',[
    '#include <normal_fragment_maps>',
    'vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),rx=cross(sy,normal),ry=cross(normal,sx);',
    'float determinant=dot(sx,rx)*faceDirection;',
    'normal=normalize(abs(determinant)*normal-sign(determinant)*(dFdx(grain)*rx+dFdy(grain)*ry)*.65);'
   ].join('\n'))
   const lighting=kind==='danxia'?paintedLight+valleyMist:paintedLight+karstMist
   sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',lighting+'\n#include <opaque_fragment>')
  };return mat
 }
 const terrain=rock(true),stone=rock(false),water=new THREE.MeshStandardMaterial({color:'#367d85',roughness:.24,metalness:.02,transparent:true,opacity:.84,depthWrite:false,side:THREE.DoubleSide});materials.push(water)
 return {terrain,stone,water,setGeology(p:number){geology.value=p},dispose(){dead=true;textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose())}}
}
export function forest(count:number,span:number,seed=0,lush=false){
 const crowns=Array.from({length:3},(_,j)=>{const g=new THREE.IcosahedronGeometry(.72,1),p=g.getAttribute('position');for(let i=0;i<p.count;i++){const r=.90+hash(p.getX(i)*13+p.getY(i)*37+p.getZ(i)*53+seed+j)*.2;p.setXYZ(i,p.getX(i)*r,p.getY(i)*r,p.getZ(i)*r)}g.translate(Math.cos(j*2.1)*.4,j===1?.2:0,Math.sin(j*2.1)*.38);return g}),geometry=mergeGeometries(crowns)!;crowns.forEach(g=>g.dispose())
 const material=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:1}),mesh=new THREE.InstancedMesh(geometry,material,count),dummy=new THREE.Object3D(),color=new THREE.Color();mesh.receiveShadow=true;mesh.frustumCulled=false
 material.onBeforeCompile=sh=>{sh.vertexShader='varying vec3 leafP;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nleafP=position;');sh.fragmentShader='varying vec3 leafP;\n'+sh.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat leaves=.75+.25*sin(leafP.x*58.+sin(leafP.z*43.)*3.)*sin(leafP.y*49.+leafP.z*29.);diffuseColor.rgb*=leaves;')}
 const coords=Array.from({length:count},(_,i)=>({x:(hash(i*3+seed)-.5)*span,z:(hash(i*3+1+seed)-.5)*span,size:lush?4.1+hash(i*3+2+seed)*3.7:1.8+hash(i*3+2+seed)*2.8}))
 function update(height:(x:number,z:number)=>number,allow:(x:number,z:number,y:number)=>boolean=()=>true){for(let i=0;i<count;i++){const c=coords[i]!,y=height(c.x,c.z),dx=(height(c.x+2,c.z)-height(c.x-2,c.z))/4,dz=(height(c.x,c.z+2)-height(c.x,c.z-2))/4,visible=Math.hypot(dx,dz)<1.35&&allow(c.x,c.z,y);dummy.position.set(c.x,y+c.size*.35,c.z);dummy.rotation.set(0,hash(i)*6.28,.1);dummy.scale.set(visible?c.size:0,visible?c.size*.9:0,visible?c.size*.8:0);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);color.setHSL(.22+hash(i+9)*.04,.26+hash(i+19)*.15,lush?.13+hash(i+29)*.07:.07+hash(i+29)*.055);mesh.setColorAt(i,color)}mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true}
 return {mesh,update,dispose(){geometry.dispose();material.dispose()}}
}

export function heightMesh(width:number,segments:number,material:THREE.Material){
 const g=new THREE.PlaneGeometry(width,width,segments,segments);g.rotateX(-Math.PI/2);const mesh=new THREE.Mesh(g,material);mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;const p=g.getAttribute('position')
 const pos=g.getAttribute('position'),n=segments+1;function sample(x:number,z:number){const gx=Math.max(0,Math.min(segments-.000001,(x/width+.5)*segments)),gz=Math.max(0,Math.min(segments-.000001,(z/width+.5)*segments)),i=Math.floor(gx),j=Math.floor(gz),u=gx-i,v=gz-j,k=j*n+i,a=pos.getY(k),b=pos.getY(k+1),c=pos.getY(k+n),d=pos.getY(k+n+1);return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v)}
 return {mesh,sample,update(height:(x:number,z:number)=>number){for(let i=0;i<p.count;i++)p.setY(i,height(p.getX(i),p.getZ(i)));p.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere()},dispose(){g.dispose()}}
}

export function rainEffect(count=1100){
 const pos=new Float32Array(count*6),g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));const mat=new THREE.LineBasicMaterial({color:'#d7e5e7',transparent:true,opacity:.35,depthWrite:false}),mesh=new THREE.LineSegments(g,mat);mesh.frustumCulled=false
 return {mesh,update(t:number,visible:boolean,height:(x:number,z:number)=>number){mesh.visible=visible;if(!visible)return;for(let i=0;i<count;i++){const x=(hash(i+77)-.5)*650,z=(hash(i+178)-.5)*650,ground=height(x,z),y=ground+((hash(i+219)*260-t*42)%260+260)%260,k=i*6;pos.set([x,y,z,x-.7,y+5,z-.2],k)}g.getAttribute('position').needsUpdate=true},dispose(){g.dispose();mat.dispose()}}
}
