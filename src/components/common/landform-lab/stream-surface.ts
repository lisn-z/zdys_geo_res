import * as THREE from 'three'

export type StreamPoint={x:number;z:number;y:number;width:number}
/** Water is clipped by its sampled bed: a bank is not a straight painted strip. */
export function createStreamSurface(rows:number,alignAcrossX=false){
 const across=12,g=new THREE.BufferGeometry(),positions=new Float32Array((rows+1)*(across+1)*3),uv=new Float32Array((rows+1)*(across+1)*2),depth=new Float32Array((rows+1)*(across+1)),ix:number[]=[]
 for(let i=0;i<=rows;i++)for(let j=0;j<=across;j++){const k=i*(across+1)+j;uv.set([j/across,i/rows],k*2);if(i<rows&&j<across)ix.push(k,k+across+1,k+1,k+1,k+across+1,k+across+2)}
 g.setAttribute('position',new THREE.BufferAttribute(positions,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setAttribute('streamDepth',new THREE.BufferAttribute(depth,1));g.setIndex(ix)
 const time={value:0},reveal={value:0},supply={value:1},material=new THREE.MeshStandardMaterial({color:'#398c92',roughness:.20,metalness:.02,transparent:true,opacity:.84,depthWrite:false,side:THREE.DoubleSide})
 material.onBeforeCompile=sh=>{sh.uniforms.streamTime=time;sh.uniforms.streamReveal=reveal;sh.uniforms.streamSupply=supply;sh.vertexShader='attribute float streamDepth;varying float waterDepth;varying vec2 waterUv;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwaterDepth=streamDepth;waterUv=uv;');sh.fragmentShader='uniform float streamTime;uniform float streamReveal;uniform float streamSupply;varying float waterDepth;varying vec2 waterUv;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 float bank=smoothstep(-.02,.28,waterDepth),edge=sin(waterUv.y*91.)*.024+sin(waterUv.y*233.)*.012;
 float shore=smoothstep(.025+edge,.15+edge,waterUv.x)*smoothstep(.025-edge,.15-edge,1.-waterUv.x);
 float travelling=sin(waterUv.y*360.-streamTime*3.8+sin(waterUv.x*28.)*1.6),small=sin(waterUv.y*750.-streamTime*6.2+waterUv.x*70.);
 float glint=pow(max(0.,travelling*.8+small*.2),20.);
 vec3 bed=vec3(.055,.20,.19),deep=vec3(.018,.105,.14);diffuseColor.rgb=mix(bed,deep,smoothstep(.05,1.5,waterDepth))+glint*vec3(.08,.16,.18)*streamSupply;
 diffuseColor.a*=bank*shore*streamReveal;if(diffuseColor.a<.004)discard;`)
 .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
 normal=normalize(normal+vec3(sin(waterUv.x*60.+waterUv.y*130.-streamTime*3.)*.10,cos(waterUv.y*360.-streamTime*3.8)*.09,0.));`)}
 const mesh=new THREE.Mesh(g,material);mesh.frustumCulled=false;mesh.receiveShadow=true
 function refresh(path:(q:number)=>StreamPoint,bed:(x:number,z:number)=>number){for(let i=0;i<=rows;i++){const q=i/rows,p=path(q),before=path(Math.max(0,q-.001)),after=path(Math.min(1,q+.001)),dx=after.x-before.x,dz=after.z-before.z,l=Math.hypot(dx,dz)||1;for(let j=0;j<=across;j++){const offset=(j/across*2-1)*p.width,k=i*(across+1)+j,x=p.x+(alignAcrossX?1:dz/l)*offset,z=p.z-(alignAcrossX?0:dx/l)*offset;positions.set([x,p.y,z],k*3);depth[k]=p.y-bed(x,z)}}g.getAttribute('position').needsUpdate=true;g.getAttribute('streamDepth').needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere()}
 return {mesh,refresh,update(t:number,visible:number,flow=1){time.value=t;reveal.value=visible;supply.value=flow;mesh.visible=visible>.001},dispose(){g.dispose();material.dispose()}}
}
