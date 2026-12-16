import * as THREE from 'three'
import {bedPair,hash,type State} from './model'
import {iceFunctions} from './terrain'

/** World-space snow, occluded by the scene and clipped at the current rock/ice
 * surface. The near field wraps outside its faded boundary, not at the screen. */
export function createSnowfall(){
  const root=new THREE.Group(),resolution=160,data=new Float32Array(resolution*resolution*4)
  for(let j=0;j<resolution;j++)for(let i=0;i<resolution;i++){
    const pair=bedPair(-7200+i/(resolution-1)*14400,-8800+j/(resolution-1)*13800)
    data.set([...pair,1],(j*resolution+i)*4)
  }
  const heightfield=new THREE.DataTexture(data,resolution,resolution,THREE.RGBAFormat,THREE.FloatType)
  heightfield.minFilter=heightfield.magFilter=THREE.NearestFilter;heightfield.needsUpdate=true
  const uniforms={sTime:{value:0},sAmount:{value:0},sState:{value:new THREE.Vector3()},sPixels:{value:800},sBed:{value:heightfield}}
  const vertex=`
    uniform float sTime,sAmount,sPixels,sNear;
    uniform vec3 sState;
    uniform sampler2D sBed;
    attribute vec4 aSnow;
    varying float snowAlpha;
    ${iceFunctions}
    vec3 terrainAt(vec2 p){
      vec2 q=clamp((p-vec2(-7200.,-8800.))/vec2(14400.,13800.),0.,1.)*159.;
      vec2 cell=floor(q),f=fract(q);
      vec3 a=texture2D(sBed,(cell+.5)/160.).rgb;
      vec3 b=texture2D(sBed,(cell+vec2(1.5,.5))/160.).rgb;
      vec3 c=texture2D(sBed,(cell+vec2(.5,1.5))/160.).rgb;
      vec3 d=texture2D(sBed,(cell+1.5)/160.).rgb;
      return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
    }
    void main(){
      vec3 p=position;
      float fade=1.;
      if(sNear>.5){
        vec3 span=vec3(2300.,1600.,2300.);
        p=mod(p+vec3(sTime*9.,-sTime*(24.+aSnow.y*27.),sTime*3.)-cameraPosition+span*.5,span)-span*.5;
        fade=(1.-smoothstep(.34,.49,abs(p.x)/span.x))*(1.-smoothstep(.34,.49,abs(p.z)/span.z))*(1.-smoothstep(.34,.49,abs(p.y)/span.y));
        p+=cameraPosition;
      }else{
        p.x+=sin(sTime*.11+aSnow.x*40.)*24.;
        p.z+=sin(sTime*.08+aSnow.x*31.)*12.;
        p.y=4500.-mod(position.y+sTime*(38.+aSnow.y*38.),4200.);
      }
      p.x+=sin(sTime*.9+aSnow.x*80.)*3.;
      vec3 bedData=terrainAt(p.xz);
      float bed=mix(bedData.x,bedData.y,sState.x)+bedData.z*sState.y;
      float ground=max(bed,surface(p.xz,sState.z,sState.x,bed));
      vec4 mv=modelViewMatrix*vec4(p,1.);
      float terrainFade=smoothstep(1.,24.,p.y-ground);
      // Snowfall is concentrated in the high catchment; lower exposed valley
      // remains readable during retreat. Density follows the snowfall input.
      snowAlpha=fade*terrainFade*smoothstep(600.,1000.,p.y)*smoothstep(0.,.08,sAmount)*(.35+.55*sAmount);
      snowAlpha*=step(aSnow.z,.22+.78*sAmount)*smoothstep(18.,110.,-mv.z);
      gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp((4.+aSnow.w*7.)*sPixels/max(10.,-mv.z),sNear>.5?1.2:.85,6.);
    }
  `
  const fragment=`
    varying float snowAlpha;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);
      float alpha=pow(max(0.,1.-r),1.5)*snowAlpha*.88;
      if(alpha<.008)discard;
      gl_FragColor=vec4(.83,.92,1.,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `
  const resources:Array<{geometry:THREE.BufferGeometry;material:THREE.ShaderMaterial}>=[]
  for(const near of [false,true]){
    const count=near?5200:10500,positions=new Float32Array(count*3),attributes=new Float32Array(count*4)
    for(let i=0;i<count;i++){
      positions.set(near?[(hash(i,34)-.5)*2300,hash(i,17)*1600,(hash(i,21)-.5)*2300]:[(hash(i,34)-.5)*5600,hash(i,17)*4200,-5100+hash(i,21)*6700],i*3)
      attributes.set([hash(i,26),hash(i,71),hash(i,85),hash(i,97)],i*4)
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('aSnow',new THREE.BufferAttribute(attributes,4))
    const material=new THREE.ShaderMaterial({uniforms:{...uniforms,sNear:{value:near?1:0}},vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,depthTest:true})
    const particles=new THREE.Points(geometry,material);particles.frustumCulled=false;particles.renderOrder=12;root.add(particles);resources.push({geometry,material})
  }
  return{root,update(state:State,amount:number,clock:number,dt:number,pixelScale:number,section:boolean){
    const target=section?0:amount
    uniforms.sAmount.value+=(target-uniforms.sAmount.value)*(1-Math.exp(-dt*3))
    uniforms.sTime.value=clock;uniforms.sState.value.set(state.erosion,state.deposit,state.ice);uniforms.sPixels.value=pixelScale
    root.visible=uniforms.sAmount.value>.005&&!section
  },dispose(){resources.forEach(({geometry,material})=>{geometry.dispose();material.dispose()});heightfield.dispose();root.clear()}}
}
