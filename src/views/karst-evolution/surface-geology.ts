import * as THREE from 'three'
import {jointDistanceMap} from './surface-joints'

/** Joint shading is applied to the rock itself, and follows every terrain update. */
export function createSurfaceGeology(material:THREE.MeshStandardMaterial){
 const map=jointDistanceMap(),texture=new THREE.DataTexture(map.data,map.size,map.size,THREE.RedFormat)
 texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter
 texture.generateMipmaps=true;texture.needsUpdate=true
 const dose={value:0},compile=material.onBeforeCompile,key=material.customProgramCacheKey()
 material.onBeforeCompile=(shader,renderer)=>{
  compile(shader,renderer);shader.uniforms.surfaceJoints={value:texture};shader.uniforms.surfaceDose=dose
  shader.fragmentShader='uniform sampler2D surfaceJoints;uniform float surfaceDose;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',[
   'vec2 jointUV=(labWorld.xz+4500.)/9000.;',
   'float jointDist=texture2D(surfaceJoints,jointUV).r*28.;',
   'float jointWidth=mix(2.4,6.4,smoothstep(0.,.5,surfaceDose));',
   'float jointEdge=max(1.1,fwidth(jointDist));',
   'float jointTrace=(1.-smoothstep(jointWidth,jointWidth+jointEdge,jointDist));',
   'jointTrace*=1.-smoothstep(.55,.88,surfaceDose);',
   'jointTrace*=1.-smoothstep(.34,.84,cover);',
   'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.10,.073),jointTrace*.78);',
   'grain-=jointTrace*.045;',
   '#include <alphamap_fragment>'
  ].join('\n'))
 }
 material.customProgramCacheKey=()=>key+'-regional-joints-v1';material.needsUpdate=true
 return {update(value:number){dose.value=value},dispose(){texture.dispose()}}
}
