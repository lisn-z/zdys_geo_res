import * as THREE from 'three'
import {center,hash,noise,smooth,SECTION_Z} from './model'

export type BedSample = (x:number,z:number)=>[number,number,number]

// Two skirts of uneven branches on each fir share one draw call. Their roots
// follow the rendered bed as the shoulders of the trough are cut back.
export function createPines(sample:BedSample,erosion:THREE.IUniform,cut:THREE.IUniform){
  const xyz:number[]=[],tint:number[]=[],trees:number[]=[],info:number[]=[]
  const widths=[.218,.167]
  for(let tier=0;tier<2;tier++){
    for(let i=0;i<6;i++){
      const base=.015+tier*.32,high=.69+tier*.31
      const a=i*Math.PI/3+.43*tier,b=a+Math.PI/3
      const r=widths[tier]!,brightness=.69+.35*hash(i,tier)
      xyz.push(Math.sin(a)*r,base+hash(i,tier)*.065,Math.cos(a)*r,
        Math.sin(b)*r,base+hash((i+1)%6,tier)*.065,Math.cos(b)*r,
        -.024,high,.026)
      tint.push(.59*brightness,.59*brightness,(1.16+.27*tier)*brightness)
    }
  }
  const shadowSize=512,map=new Uint8Array(shadowSize*shadowSize)
  for(let i=0;i<44700;i++){
    const x=hash(i,710)*6000-3000,z=hash(i,716)*5400-1530
    if(Math.abs(x-center(z))<465&&z<1780)continue
    const patch=noise(x/292,z/327)*.62+noise(x/147,z/103)*.38
    if(patch<.47+hash(i,530)*.23)continue
    const [y,y1]=sample(x,z)
    const timber=1-smooth(705,1150,Math.max(y,y1)+noise(x/104,z/176)*182)
    if(timber<.07)continue
    const [yx,y1x]=sample(x+11,z),[yz,y1z]=sample(x,z+11)
    const gradient=Math.hypot(y1x-y1,y1z-y1)
    if(gradient>11.2||Math.hypot(yx-y,yz-y)>12)continue
    const h=(20+25*hash(i,9)+20*patch)*(.39+.61*timber)
    trees.push(x,y,z,y1)
    info.push(h,hash(i,341),Math.max(0,(.74+((y1x-y1)*.62-(y1z-y1)*.27)/11)/Math.hypot(1,gradient/11)))
    const sx=Math.round((x+.25*h+3072)/12),sz=Math.round((z-.12*h+1664)/12)
    for(let k=-2;k<=2;k++)for(let j=-2;j<=2;j++){
      const index=(sz+k)*shadowSize+sx+j
      map[index]=Math.max(map[index]!,255*(1-smooth(.15,h*.031,Math.hypot(j*.61,k+.33*j))))
    }
  }
  const wash=new THREE.DataTexture(map,shadowSize,shadowSize,THREE.RedFormat)
  wash.magFilter=THREE.LinearFilter;wash.minFilter=THREE.LinearMipmapLinearFilter
  wash.generateMipmaps=true;wash.needsUpdate=true
  const geometry=new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('tone',new THREE.Float32BufferAttribute(tint,1))
  geometry.setAttribute('tree',new THREE.InstancedBufferAttribute(new Float32Array(trees),4))
  geometry.setAttribute('info',new THREE.InstancedBufferAttribute(new Float32Array(info),3))
  geometry.instanceCount=trees.length/4
  const material=new THREE.ShaderMaterial({
    name:'Subalpine firs',uniforms:{gErosion:erosion,gCut:cut},
    vertexShader:`
      uniform float gErosion,gCut;
      attribute vec3 info;
      attribute vec4 tree;
      attribute float tone;
      varying vec3 paint;
      void main(){
        vec3 root=vec3(tree.x,mix(tree.y,tree.w,gErosion)-info.x*.085,tree.z);
        vec3 world=root+position*info.x;
        vec3 light=mix(vec3(.045,.17,.076),vec3(.19,.343,.083),info.y);
        paint=mix(vec3(.01,.073,.064),light,smoothstep(.14,.88,info.z))*tone;
        float r=length((cameraPosition-root)*vec3(1.,.52,1.));
        float mist=(1.-exp(-r*r*4.95e-9))+.13*smoothstep(950.,7450.,r);
        paint=mix(paint,vec3(.36,.63,.79),min(.95,mist));
        gl_Position=gCut>.5&&root.z>${SECTION_Z.toFixed(1)}
          ?vec4(2.,2.,2.,1.):projectionMatrix*modelViewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 paint;
      void main(){
        gl_FragColor=vec4(paint,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const object=new THREE.Mesh(geometry,material)
  object.frustumCulled=false
  return {object,wash}
}
