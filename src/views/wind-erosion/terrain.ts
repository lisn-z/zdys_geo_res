import { createRockyPlain, plainMaterial } from './rocky-plain'
import * as THREE from 'three'
import {createCavityWall} from './cavities'
import {HEIGHT,hash,rockPoint} from './model'
import {createLandforms,FORM_LAYOUT,formAt,COMPLETE_FORMS} from './landforms'

const HERO_SEGMENTS=112,HERO_ROWS=92
export function createRockGeometry(rock=1,seed=0,segments=HERO_SEGMENTS,rows=HERO_ROWS){
  const pos:number[]=[],end:number[]=[],uv:number[]=[],ix:number[]=[]
  for(let j=0;j<=rows;j++)for(let i=0;i<=segments;i++){
    const y=j/rows*HEIGHT,a=i/segments*Math.PI*2
    pos.push(...rockPoint(y,a,0,rock,seed));end.push(...rockPoint(y,a,1,rock,seed));uv.push(i/segments,j/rows)
    if(j<rows&&i<segments){const k=j*(segments+1)+i;ix.push(k,k+segments+1,k+1,k+1,k+segments+1,k+segments+2)}
  }
  // Seal the underside below ground; the crown converges to one point.
  const center=pos.length/3;pos.push(0,-.08,0);end.push(0,-.08,0);uv.push(.5,0)
  for(let i=0;i<segments;i++)ix.push(center,i,i+1)
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals()
  const target=new THREE.BufferGeometry();target.setAttribute('position',new THREE.Float32BufferAttribute(end,3));target.setIndex(ix);target.computeVertexNormals()
  g.morphAttributes.position=[target.getAttribute('position')];g.morphAttributes.normal=[target.getAttribute('normal')];g.computeBoundingSphere();return g
}
export function createLandscape(renderer:THREE.WebGLRenderer){
  const root=new THREE.Group(),textures:THREE.Texture[]=[],geometries:THREE.BufferGeometry[]=[],materials:THREE.Material[]=[];let disposed=false
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const ctx=canvas.getContext('2d')!,pixels=ctx.createImageData(256,256)
  for(let i=0;i<256*256;i++){const v=185+hash(i)*25;pixels.data.set([v,v*.9,v*.72,255],i*4)}ctx.putImageData(pixels,0,0)
  const fallback=new THREE.CanvasTexture(canvas);fallback.wrapS=fallback.wrapT=THREE.RepeatWrapping;fallback.colorSpace=THREE.SRGBColorSpace;textures.push(fallback);const photo={value:fallback as THREE.Texture}
  new THREE.TextureLoader().load('/geo-resources-folder/images/landslide-debris-flow/rock_boulder_dry_diff_1k.jpg',t=>{if(disposed){t.dispose();return}t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());textures.push(t);photo.value=t},undefined,()=>{})
  const rock=new THREE.MeshStandardMaterial({color:'#dfbd8e',roughness:.93,metalness:0});materials.push(rock)
  rock.onBeforeCompile=sh=>{
    sh.uniforms.rockPhoto=photo
    sh.vertexShader='varying vec3 mWorld;\n'+sh.vertexShader.replace('#include <project_vertex>',`vec4 localRock=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      localRock=instanceMatrix*localRock;
      #endif
      mWorld=(modelMatrix*localRock).xyz;
      #include <project_vertex>`)
    sh.fragmentShader='uniform sampler2D rockPhoto;varying vec3 mWorld;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
      vec3 weights=pow(abs(normalize(cross(dFdx(mWorld),dFdy(mWorld)))),vec3(4.));weights/=max(.001,weights.x+weights.y+weights.z);
      vec3 p=mWorld*.43;
      vec3 tex=texture2D(rockPhoto,p.yz).rgb*weights.x+texture2D(rockPhoto,p.xz).rgb*weights.y+texture2D(rockPhoto,p.xy).rgb*weights.z;
      float gray=dot(tex,vec3(.299,.587,.114));
      float bed=sin(mWorld.y*3.1+sin(mWorld.x*.42)*.48+sin(mWorld.z*.35)*.3)*.027;
      float bed2=sin(mWorld.y*13.+sin(mWorld.x*.6+mWorld.z*.4)*.5)*.009;
      diffuseColor.rgb*=vec3(.53+gray*1.05+bed+bed2);
      diffuseColor.rgb*=mix(vec3(1.02,.97,.87),vec3(.92,.9,.86),smoothstep(2.3,3.2,mWorld.y)*.5);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 slopeX=normalize(dFdx(-vViewPosition)),slopeY=normalize(dFdy(-vViewPosition));
      vec3 r1=cross(slopeY,normal),r2=cross(normal,slopeX);
      float determinant=dot(slopeX,r1)*faceDirection;
      vec3 grainGradient=sign(determinant)*(dFdx(gray)*r1+dFdy(gray)*r2)*.8;
      normal=normalize(abs(determinant)*normal-grainGradient);
    `)
  }
  const rockVariants=new Map<number,THREE.BufferGeometry>()
  function heroGeometry(kind:number){
    const cached=rockVariants.get(kind)
    if(cached)return cached
    const geometry=createRockGeometry(kind)
    rockVariants.set(kind,geometry);geometries.push(geometry)
    return geometry
  }
  const hero=new THREE.Mesh(heroGeometry(1),rock);hero.castShadow=hero.receiveShadow=true;root.add(hero)
  const {geometry:ground,sample:baseSurface}=createRockyPlain()
  geometries.push(ground)
  const sand=new THREE.MeshStandardMaterial({color:'#b6a17a',roughness:1});materials.push(sand)
  sand.onBeforeCompile=sh=>{
    sh.uniforms.rockPhoto=photo;sh.vertexShader='varying vec3 gWorld;\n'+sh.vertexShader.replace('#include <project_vertex>','gWorld=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>')
    sh.fragmentShader='uniform sampler2D rockPhoto;varying vec3 gWorld;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
      float a=dot(texture2D(rockPhoto,gWorld.xz*.17).rgb,vec3(.333));
      float b=dot(texture2D(rockPhoto,gWorld.xz*.026).rgb,vec3(.333));
      float ripple=sin(gWorld.z*11.+sin(gWorld.x*.17)*1.3)*.014;
      float aa=1.-smoothstep(.04,.15,length(fwidth(gWorld.xz)));
      diffuseColor.rgb*=.78+a*.43+b*.23+ripple*aa;
    `)
    .replace('#include <opaque_fragment>', `
      float distanceToEye=length(vViewPosition);
      float haze=1.-exp(-max(0.,distanceToEye-155.)*.00065);
      outgoingLight=mix(outgoingLight,vec3(.45,.43,.37),haze);
      #include <opaque_fragment>
    `)
  }
  const floor=new THREE.Mesh(ground,sand);floor.receiveShadow=true;root.add(floor)
  const landforms=createLandforms(sand,baseSurface);root.add(landforms.root);landforms.update(COMPLETE_FORMS,0,{wind:2,sand:1,rock:1},true,true)
  const clippedSand=sand.clone(),compileSand=sand.onBeforeCompile;clippedSand.onBeforeCompile=(shader,renderer)=>{compileSand(shader,renderer);shader.uniforms.formHoles={value:FORM_LAYOUT.map(f=>new THREE.Vector4(f.x,f.z,150*f.scale,165*f.scale))};shader.fragmentShader='uniform vec4 formHoles[4];\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nfor(int i=0;i<4;i++){if(abs(gWorld.x-formHoles[i].x)<formHoles[i].z&&abs(gWorld.z-formHoles[i].y)<formHoles[i].w)discard;}')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n'+plainMaterial)

  };clippedSand.customProgramCacheKey=()=> 'eroded-plain-ground';materials.push(clippedSand);floor.material=clippedSand
  // Smaller outcrops are part of the same relief, with no repeated distant mushroom meshes.
  const pebbleG=new THREE.IcosahedronGeometry(1,0);geometries.push(pebbleG);const pebbleM=new THREE.MeshStandardMaterial({color:'#796953',roughness:1});materials.push(pebbleM);const pebbles=new THREE.InstancedMesh(pebbleG,pebbleM,550),dummy=new THREE.Object3D()
  for(let i=0;i<550;i++){const x=(hash(i+19)-.5)*250,z=(hash(i+61)-.5)*250,r=formAt(x,z)?0:.045+Math.pow(hash(i+72),5)*.4;dummy.position.set(x,baseSurface(x,z)+r*.36,z);dummy.rotation.set(hash(i)*2,hash(i+4)*6,hash(i+8));dummy.scale.set(r,r*.5,r*.8);dummy.updateMatrix();pebbles.setMatrixAt(i,dummy.matrix)}pebbles.receiveShadow=true;root.add(pebbles)
  // The side camera looks from +X. Trace the projected edges of each unweathered
  // ring, allowing for the irregular crown and the nearer face's perspective.
  const original=hero.geometry.getAttribute('position'),outlinePoints:THREE.Vector3[]=[]
  for(let row=0;row<=HERO_ROWS;row++){
    const first=row*(HERO_SEGMENTS+1)
    let left=first,right=first,min=Infinity,max=-Infinity
    for(let i=first;i<first+HERO_SEGMENTS;i++){
      const horizontal=-original.getZ(i)/(22-original.getX(i))
      if(horizontal<min){min=horizontal;left=i}
      if(horizontal>max){max=horizontal;right=i}
    }
    outlinePoints[row]=new THREE.Vector3().fromBufferAttribute(original,left)
    outlinePoints[2*HERO_ROWS-row]=new THREE.Vector3().fromBufferAttribute(original,right)
  }
  const outlineG=new THREE.BufferGeometry().setFromPoints(outlinePoints);geometries.push(outlineG);const outlineM=new THREE.LineDashedMaterial({color:'#e6d4ac',dashSize:.22,gapSize:.15,transparent:true,opacity:.8,depthTest:false});materials.push(outlineM);const outline=new THREE.Line(outlineG,outlineM);outline.computeLineDistances();outline.renderOrder=8;root.add(outline)
  const cavities=createCavityWall(rock);root.add(cavities.root)
  return {root,hero,wall:cavities.wall,landforms,surfaceHeight:landforms.surface,update(dose:number,rockKind:number,showOutline:boolean,micro=0,time=0,active=false){
    const geometry=heroGeometry(rockKind)
    if(hero.geometry!==geometry){hero.geometry=geometry;hero.updateMorphTargets()}
    hero.morphTargetInfluences![0]=dose;outline.visible=showOutline;cavities.update(micro,time,active)
  },dispose(){disposed=true;landforms.dispose();cavities.dispose();geometries.forEach(g=>g.dispose());rockVariants.clear();materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose())}}
}
