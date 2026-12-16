import * as THREE from 'three'
import {createHeadlandField} from './headland'
import {makeOutcrops} from './outcrops'
import collapseMotion from './collapse-motion'
import {platformStart,platformEnd,platformHeight,seaBedHeight} from './tide'
import { CAVE_Z, CLIFF_FAILURE, COLLAPSE, STACK_FAILURE, cliffFace, cliffTop, coastX, landHeight, clamp, hash, scarDepth, smooth } from './model'
import {cliffElevation,cliffLevels,createFailures,scarRows} from './failures'

export function createCoastalTerrain(renderer:THREE.WebGLRenderer){
  const root=new THREE.Group(),textures:THREE.Texture[]=[]
  let disposed=false,lastDose=-1
  const fallback=document.createElement('canvas');fallback.width=fallback.height=128
  const ctx=fallback.getContext('2d')!,data=ctx.createImageData(128,128)
  for(let i=0;i<128*128;i++){const v=155+hash(i)*50;data.data.set([v,v*.96,v*.85,255],i*4)}ctx.putImageData(data,0,0)
  function photo(name:string){
    const placeholder=new THREE.CanvasTexture(fallback);placeholder.wrapS=placeholder.wrapT=THREE.RepeatWrapping;placeholder.colorSpace=THREE.SRGBColorSpace;textures.push(placeholder)
    const slot={value:placeholder as THREE.Texture}
    new THREE.TextureLoader().load(`/geo-resources-folder/images/landslide-debris-flow/${name}_diff_1k.jpg`,loaded=>{if(disposed){loaded.dispose();return}loaded.wrapS=loaded.wrapT=THREE.RepeatWrapping;loaded.colorSpace=THREE.SRGBColorSpace;loaded.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());textures.push(loaded);slot.value=loaded},undefined,()=>{})
    return slot
  }
  const rockPhoto=photo('rock_boulder_dry'),grassPhoto=photo('aerial_grass_rock')
  const material=new THREE.MeshStandardMaterial({color:'#c7c9c1',roughness:.94,envMapIntensity:.58})
  material.onBeforeCompile=shader=>{
    shader.uniforms.coastRock=rockPhoto;shader.uniforms.coastGrass=grassPhoto
    shader.vertexShader='varying vec3 coastWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`vec4 coastLocal=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      coastLocal=instanceMatrix*coastLocal;
      #endif
      coastWorld=(modelMatrix*coastLocal).xyz;
      #include <project_vertex>`)
    shader.fragmentShader='uniform sampler2D coastRock;uniform sampler2D coastGrass;varying vec3 coastWorld;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 crN=normalize(cross(dFdx(coastWorld),dFdy(coastWorld)));
      vec3 crW=pow(abs(crN),vec3(4.));crW/=max(.001,crW.x+crW.y+crW.z);
      vec3 crP=coastWorld*.046;
      vec3 crTex=texture2D(coastRock,crP.yz).rgb*crW.x+texture2D(coastRock,crP.xz).rgb*crW.y+texture2D(coastRock,crP.xy).rgb*crW.z;
      vec3 crQ=coastWorld*.017+vec3(.37,3.8,.83);
      vec3 crLarge=texture2D(coastRock,crQ.zy).rgb*crW.x+texture2D(coastRock,crQ.zx).rgb*crW.y+texture2D(coastRock,crQ.yx).rgb*crW.z;
      crTex=mix(crTex,crLarge,.53);
      float crStrata=coastWorld.y*.66+sin(coastWorld.x*.017)+sin(coastWorld.z*.018);
      float crLayer=.94+.04*sin(crStrata)+.018*sin(coastWorld.y*2.8);
      float crWet=1.-smoothstep(1.,9.,coastWorld.y);
      vec3 crColor=mix(pow(crTex,vec3(1.12))*vec3(.96,.98,.95),crTex*vec3(.36,.44,.40),crWet*.55)*crLayer;
      vec3 crGrass=mix(texture2D(coastGrass,coastWorld.xz*.039).rgb,texture2D(coastGrass,coastWorld.zx*.007+vec2(.42,1.3)).rgb,.65)*vec3(.68,.78,.60);
      float crTurf=smoothstep(.68,.9,crN.y)*smoothstep(27.,46.,coastWorld.y);
      diffuseColor.rgb*=mix(crColor,crGrass,crTurf*.88)*1.2;
      // The same weak zone later occupied by the real cave is already visible
      // on the intact headland; it is not a mature cave painted onto stage zero.
      float weakX=128.+2.2*sin(coastWorld.y*.16)+.9*sin(coastWorld.y*.55);
      float weakDistance=abs(coastWorld.x-weakX),weakAA=max(.18,fwidth(weakDistance));
      float weakJoint=(1.-smoothstep(.38,.38+weakAA,weakDistance))*smoothstep(2.,7.,coastWorld.y)*(1.-smoothstep(38.,48.,coastWorld.y));
      weakJoint*=(1.-smoothstep(58.,75.,abs(coastWorld.z)))*(1.-smoothstep(.45,.85,abs(crN.y)));
      diffuseColor.rgb*=1.-weakJoint*.56;
    `)
  }
  const meshes:THREE.Mesh[]=[]
  function add(g:THREE.BufferGeometry){const m=new THREE.Mesh(g,material);m.castShadow=true;m.receiveShadow=true;meshes.push(m);root.add(m);return m}
  const zs:number[]=[...scarRows]
  for(let z=CAVE_Z-36;z<=CAVE_Z+36;z+=1.5)zs.push(z)
  for(let z=-6500;z<=6500;){if((z< -310||z> -230)&&Math.abs(z-CAVE_Z)>36)zs.push(z);z+=Math.abs(z)<750?7:Math.abs(z)<1800?30:130}
  zs.sort((a,b)=>a-b)
  const ys=cliffLevels
  function grid(rows:number,cols:number){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(rows*cols*3),3).setUsage(THREE.DynamicDrawUsage));const ix:number[]=[];for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){const a=j*cols+i;ix.push(a,a+cols,a+1,a+1,a+cols,a+cols+1)}g.setIndex(ix);return g}
  const face=add(grid(zs.length,ys.length)),top=add(grid(zs.length,48)),shelf=add(grid(zs.length,24))
  for(const mesh of[face,top]){const index=mesh.geometry.getIndex()!;for(let i=0;i<index.count;i+=3){const n=index.getX(i+1);index.setX(i+1,index.getX(i+2));index.setX(i+2,n)}}
  function updateCoast(e:number){
    const fp=face.geometry.getAttribute('position'),tp=top.geometry.getAttribute('position'),sp=shelf.geometry.getAttribute('position')
    for(let j=0;j<zs.length;j++){
      const z=zs[j]!,h=cliffTop(z)
      for(let k=0;k<ys.length;k++){const y=cliffElevation(ys[k]!,z);fp.setXYZ(j*ys.length+k,cliffFace(y,z,e),y,z)}
      const split=scarDepth(z),crack=e<CLIFF_FAILURE?smooth(.30,CLIFF_FAILURE,e)*smooth(0,6,split):0
      for(let k=0;k<48;k++){
        const d=k===0?0:k<4?Math.max(3,split)+(k-2)*(.5+crack*1.2):k<28?(k-2)*12:312+(k-28)*180
        const x=cliffFace(h,z,e)-d,y=k===0?h:landHeight(x,z,e)-(k===2?crack*8:0)
        tp.setXYZ(j*48+k,x,y,z)
      }
      for(let k=0;k<24;k++){const t=k/23,x=platformStart(z,e)+(platformEnd(z)-platformStart(z,e))*t;sp.setXYZ(j*24+k,x,platformHeight(x,z,e),z)}
    }
    for(const m of[face,top,shelf]){m.geometry.getAttribute('position').needsUpdate=true;m.geometry.computeVertexNormals();m.geometry.computeBoundingSphere()}
    const bedPositions=bedGeometry.getAttribute('position')
    for(let i=0;i<bedPositions.count;i++){
      const x=bedPositions.getX(i),z=bedPositions.getZ(i),height=seaBedHeight(x,z,e)
      // Slightly underlap the existing shelf where both meshes meet.
      const underShelf=x<=platformEnd(z)&&height<=platformHeight(x,z,e)+.05
      bedPositions.setY(i,height-(underShelf ? .08 : 0))
    }
    bedPositions.needsUpdate=true;bedGeometry.computeVertexNormals();bedGeometry.computeBoundingSphere()
    placeRubble(e)
  }
  // Flip the coast wall so the exterior faces the sea (+X).
  material.side=THREE.DoubleSide
  makeOutcrops(material).forEach(add)
  const field=createHeadlandField(material),hero=field.mesh;root.add(hero)
  const pieces=field.fragments();pieces.support.dispose()
  const failures=createFailures(material,field.stackFragments());root.add(failures.root)
  const fragments=pieces.fragments.map(f=>{const mesh=add(f.geometry);mesh.position.copy(f.origin);mesh.visible=false;return mesh})
  const rotation=new THREE.Quaternion(),debrisPoint=new THREE.Vector3(),markerVertex=new THREE.Vector3(),markerSize=new THREE.Vector3()
  const fragmentVolume=(mesh:THREE.Mesh)=>{mesh.geometry.boundingBox!.getSize(markerSize);return markerSize.x*markerSize.y*markerSize.z}
  const markerFragment=fragments.reduce((largest,mesh)=>fragmentVolume(mesh)>fragmentVolume(largest)?mesh:largest)
  function update(e:number){
    if(Math.abs(e-lastDose)>.003||[CLIFF_FAILURE,COLLAPSE,STACK_FAILURE].some(start=>(e>=start)!==(lastDose>=start))||e===0&&lastDose!==0){
      if(e<STACK_FAILURE||lastDose<STACK_FAILURE)field.update(e)
      updateCoast(e);lastDose=e
    }
    failures.update(e)
    const frame=clamp((e-COLLAPSE)*50/collapseMotion.step,0,collapseMotion.frames.length-1),index=Math.floor(frame),t=frame-index,a=collapseMotion.frames[index]!,b=collapseMotion.frames[Math.min(index+1,collapseMotion.frames.length-1)]!
    for(let i=0;i<fragments.length;i++){
      const f=fragments[i]!,k=i*7;f.visible=e>=COLLAPSE
      if(!f.visible)continue
      f.position.set(THREE.MathUtils.lerp(a[k]!,b[k]!,t),THREE.MathUtils.lerp(a[k+1]!,b[k+1]!,t),THREE.MathUtils.lerp(a[k+2]!,b[k+2]!,t))
      f.quaternion.set(a[k+3]!,a[k+4]!,a[k+5]!,a[k+6]!).normalize();rotation.set(b[k+3]!,b[k+4]!,b[k+5]!,b[k+6]!).normalize();f.quaternion.slerp(rotation,t)
    }
    if(e>=COLLAPSE){
      const positions=markerFragment.geometry.getAttribute('position');let highest=-Infinity
      for(let i=0;i<positions.count;i++){
        markerVertex.fromBufferAttribute(positions,i).applyQuaternion(markerFragment.quaternion).add(markerFragment.position)
        if(markerVertex.y>highest){highest=markerVertex.y;debrisPoint.copy(markerVertex)}
      }
      debrisPoint.y+=.4
    }
  }
  // The collapse support blends into the seabed instead of ending in a rectangular slab.
  const bedGeometry=new THREE.PlaneGeometry(900,700,90,70);bedGeometry.rotateX(-Math.PI/2);bedGeometry.translate(110,-14,0);add(bedGeometry)
  const pebbleMat=material.clone();pebbleMat.onBeforeCompile=material.onBeforeCompile;const rubble=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),pebbleMat,170),matrix=new THREE.Matrix4(),q=new THREE.Quaternion(),p=new THREE.Vector3(),s=new THREE.Vector3()
  const rubbleVertex=new THREE.Vector3()
  function placeRubble(e:number){
    const vertices=rubble.geometry.getAttribute('position')
    for(let i=0;i<170;i++){
      const z=-1800+hash(i*2)*3600,x=coastX(z)+7+hash(i*2+1)*30,size=1.1+hash(i+69)*3.5
      q.setFromEuler(new THREE.Euler(hash(i+3)*3,hash(i+4)*6,hash(i+5)*3));s.set(size,size*.6,size*.8)
      // Support the rotated stone on the actual rock surface; it becomes
      // fully visible at low tide instead of floating above the platform.
      let support=-Infinity
      for(let j=0;j<vertices.count;j++){
        rubbleVertex.fromBufferAttribute(vertices,j).multiply(s).applyQuaternion(q)
        support=Math.max(support,platformHeight(x+rubbleVertex.x,z+rubbleVertex.z,e)-rubbleVertex.y)
      }
      p.set(x,support-.06,z);matrix.compose(p,q,s);rubble.setMatrixAt(i,matrix)
    }
    rubble.instanceMatrix.needsUpdate=true;rubble.computeBoundingSphere()
  }
  rubble.castShadow=true;rubble.receiveShadow=true;root.add(rubble)
  update(0)
  return{root,hero,debrisPoint,cliffPoint:failures.cliffPoint,stackPoint:failures.stackPoint,update,dispose(){disposed=true;failures.dispose();hero.geometry.dispose();for(const m of meshes)m.geometry.dispose();rubble.geometry.dispose();pebbleMat.dispose();material.dispose();textures.forEach(t=>t.dispose())}}
}
