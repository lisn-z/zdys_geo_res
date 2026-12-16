import {valleyMist} from './painted-daylight'
import * as THREE from 'three'
import {hash} from './math'

// Generate four different sprays of foliage once, in linear colour. Larger
// branches carry tufts of leaves, with gaps between the tips. Keeping some
// colour in empty pixels prevents dark fringes when the atlas is minified.
function leafAtlas(){
 const tile=256,size=tile*2,data=new Uint8Array(size*size*4)
 for(let i=0;i<data.length;i+=4){data[i]=144;data[i+1]=156;data[i+2]=125}
 let seed=673
 const random=()=>hash(++seed)
 for(let quadrant=0;quadrant<4;quadrant++){
  const ox=quadrant%2*tile,oy=Math.floor(quadrant/2)*tile
  function leaf(x:number,y:number,r:number,angle:number,light:number){
   const ca=Math.cos(angle)/r,sa=Math.sin(angle)/r,aspect=1.25+1.05*random()
   const tint=.82+.30*random()
   for(let j=Math.max(4,Math.floor(y-r));j<=Math.min(tile-5,y+r);j++){
    for(let i=Math.max(4,Math.floor(x-r));i<=Math.min(tile-5,x+r);i++){
     const u=(i-x)*ca+(j-y)*sa,v=((j-y)*ca-(i-x)*sa)*aspect
     if(u*u+v*v>.99)continue
     const k=4*((oy+j)*size+ox+i),l=light*(1+v*.19+u*.09)
     data[k]=Math.min(255,l*tint);data[k+1]=Math.min(255,l)
     data[k+2]=Math.min(255,l*(1.25-.42*tint));data[k+3]=255
    }
   }
  }
  // Shade whole limbs, then twig clusters, then the small overlapping leaves.
  // Light tips and dark pockets remain distinct even after several mip levels.
  for(let limb=0;limb<13;limb++){
   const a=limb*2.4+quadrant,extent=limb<9?56+random()*20:random()*37
   const cx=128+Math.cos(a)*extent,cy=128+Math.sin(a)*extent
   const light=.64+random()*.42+Math.sin(a)*.10
   for(let spray=0;spray<7;spray++){
    const b=spray*2.4+random(),r=9+random()*22
    const sx=cx+Math.cos(b)*r,sy=cy+Math.sin(b)*r
    const sun=light*(.68+random()*.57)
    for(let i=0;i<74;i++){
     const t=random()*Math.PI*2,d=Math.sqrt(random())*(15+random()*11)
     const x=sx+Math.cos(t)*d,y=sy+Math.sin(t)*d
     leaf(x,y,2.3+random()*3.7,t+(random()-.5)*2,sun*(112+random()*125+1.7*(y-sy)))
    }
   }
  }
 }
 const texture=new THREE.DataTexture(data,size,size)
 texture.generateMipmaps=true;texture.magFilter=THREE.LinearFilter
 texture.minFilter=THREE.LinearMipmapLinearFilter;texture.needsUpdate=true
 return texture
}

// Two spreading limbs, an inclined lower branch and a staggered upper crown.
// These are fixed in world space: as the camera circles a tree the branches
// occlude one another, and its top stays leafy in a vertical view.
export function branchGeometry(variant:number){
 const positions:number[]=[],uv:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[]
 for(let j=0;j<4;j++){
  const seed=40*variant+j,tile=(j+variant)%4
  const a=j*1.71+hash(seed)*.6,ca=Math.cos(a),sa=Math.sin(a)
  const tilt=[.49,-.37,.93,-.98][j]!,width=.88+hash(seed+2)*.25
  const bottom=[.04,.12,.21,.49][j]!,top=[.97,.89,.69,1][j]!
  const side=(hash(seed+10)-.5)*.24
  for(let v=0;v<2;v++)for(let u=0;u<2;u++){
   const along=(u*2-1)*width+side,depth=(v*2-1)*tilt
   const x=along*ca-depth*sa,z=along*sa+depth*ca,y=(v?top:bottom)+(u-.5)*.09
   positions.push(x,y,z)
   uv.push((tile%2+u)*.5,(Math.floor(tile/2)+v)*.5)
   // A leaf has light on both sides. Smooth the normals over the whole
   // canopy instead of shading each intersecting spray as a flat polygon.
   normals.push(x*.62,.58+y*.65,z*.62)
   const light=.53+y*.93
   colors.push(light*(.87+y*.24),light,light*(1.09-y*.18))
  }
  const k=j*4;indices.push(k,k+1,k+2,k+1,k+3,k+2)
 }
 const geometry=new THREE.BufferGeometry()
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
 geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3))
 geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
 geometry.setIndex(indices)
 return geometry
}

export function broadleafMaterial(cut?:THREE.Plane,mist=valleyMist){
 const map=leafAtlas()
 const material=new THREE.MeshLambertMaterial({
  map,side:THREE.DoubleSide,alphaTest:.30,alphaToCoverage:true,vertexColors:true,clippingPlanes:cut?[cut]:null,
 })
 // Reused still frames draw depth for rain occlusion. Keep gaps transparent
 // in that pass without redoing canopy lighting, shadows and aerial haze.
 const depthOnly={value:false}
 material.allowOverride=false
 material.onBeforeRender=(_renderer,scene)=>{
  depthOnly.value=scene.overrideMaterial?.colorWrite===false
  material.colorWrite=!depthOnly.value
 }
 material.customProgramCacheKey=()=> 'branch-canopy-v2-'+mist
 material.onBeforeCompile=shader=>{
  shader.uniforms.canopyDepthOnly=depthOnly
  shader.fragmentShader='uniform bool canopyDepthOnly;\n'+shader.fragmentShader
   .replace('#include <alphatest_fragment>',[
    '#include <alphatest_fragment>',
    'if(canopyDepthOnly){gl_FragColor=vec4(0.,0.,0.,diffuseColor.a);return;}'
   ].join('\n'))
   .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal*=faceDirection;')
   .replace('#include <opaque_fragment>',[
    'float lightness=dot(outgoingLight,vec3(.25,.65,.1));',
    'vec3 leafShade=mix(vec3(.01,.056,.043),vec3(.05,.188,.042),smoothstep(.05,.115,lightness));',
    'vec3 leafSun=mix(vec3(.177,.34,.042),vec3(.44,.58,.088),smoothstep(.235,.34,lightness));',
    'outgoingLight=mix(outgoingLight,mix(leafShade,leafSun,smoothstep(.138,.18,lightness)),.68);',
    mist,
    '#include <opaque_fragment>'
   ].join('\n'))
 }
 return material
}
