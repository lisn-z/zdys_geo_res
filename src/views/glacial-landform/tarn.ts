import * as THREE from 'three'
import {Reflector} from 'three/examples/jsm/objects/Reflector.js'
import {bedPair,TARN,tarnFill,tarnLevel,MORAINE_LAKE,moraineLakeFill,moraineLakeLevel,type State} from './model'
import {iceFunctions} from './terrain'

/** The mesh supports only the connected, enclosed lake basin. Its shoreline
 * is the intersection of a horizontal water level with the actual rock bed. */
export function createTarnGeometry(moraine=false){
  const geometry=new THREE.BufferGeometry(),positions:number[]=[],beds:number[]=[],indices:number[]=[]
  const nx=moraine?131:145,nz=moraine?121:181,step=10,area=moraine?MORAINE_LAKE:TARN
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const x=area.x-(nx-1)*step/2+i*step,z=area.z-(nz-1)*step/2+j*step
    // Reflector's plane normal is local +z; rotate the whole plane to face up.
    positions.push(x,-z,0);beds.push(...bedPair(x,z))
  }
  const seed=Math.floor(nz/2)*nx+Math.floor(nx/2),wet=new Set<number>([seed]),queue=[seed]
  for(let n=0;n<queue.length;n++){
    const a=queue[n]!,i=a%nx,j=Math.floor(a/nx)
    for(const b of [i>0?a-1:-1,i<nx-1?a+1:-1,j>0?a-nx:-1,j<nz-1?a+nx:-1]){
      if(b<0||wet.has(b)||beds[b*3+1]!+beds[b*3+2]!>=area.level)continue
      wet.add(b);queue.push(b)
    }
  }
  for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){
    const a=j*nx+i
    if(wet.has(a)||wet.has(a+nx)||wet.has(a+1))indices.push(a,a+nx,a+1)
    if(wet.has(a+1)||wet.has(a+nx)||wet.has(a+nx+1))indices.push(a+1,a+nx,a+nx+1)
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('aBed',new THREE.Float32BufferAttribute(beds,3));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere()
  return geometry
}

export function createTarn(reflectionExcluded:THREE.Object3D[]=[],moraine=false){
  const geometry=createTarnGeometry(moraine),fill=moraine?moraineLakeFill:tarnFill,level=moraine?moraineLakeLevel:tarnLevel
  const root=new Reflector(geometry,{
    textureWidth:512,textureHeight:512,multisample:0,clipBias:.001,
    shader:{name:'CirqueLake',uniforms:{
      tDiffuse:{value:null},color:{value:new THREE.Color()},textureMatrix:{value:new THREE.Matrix4()},
      lakeLevel:{value:TARN.bottom},lakeErosion:{value:0},lakeDeposit:{value:0},lakeTime:{value:0},lakeIce:{value:0},
    },vertexShader:`
      attribute vec3 aBed;
      uniform mat4 textureMatrix;
      uniform float lakeLevel,lakeErosion,lakeDeposit,lakeIce;
      varying vec4 mirrorCoord;
      varying vec3 lakeWorld;
      varying float lakeDepth;
      varying float iceClearance;
      ${iceFunctions}
      void main(){
        float bed=mix(aBed.x,aBed.y,lakeErosion)+aBed.z*lakeDeposit;
        lakeDepth=lakeLevel-bed;
        lakeWorld=(modelMatrix*vec4(position,1.)).xyz;
        iceClearance=lakeLevel-max(bed,surface(lakeWorld.xz,lakeIce,lakeErosion,bed));
        mirrorCoord=textureMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,fragmentShader:`
      uniform sampler2D tDiffuse;
      uniform float lakeTime;
      varying vec4 mirrorCoord;
      varying vec3 lakeWorld;
      varying float lakeDepth;
      varying float iceClearance;
      #include <common>
      void main(){
        if(lakeDepth<=.12||iceClearance<.2)discard;
        // Small capillary ripples, not ocean swells. Reflected cliffs move
        // with the viewing direction, so this is not a painted blue decal.
        vec2 p=lakeWorld.xz;
        vec2 ripple=vec2(
          cos(p.x*.19+p.y*.10+lakeTime*.8)*.016+cos(p.x*.061-p.y*.14-lakeTime*.52)*.009,
          cos(p.x*.19+p.y*.10+lakeTime*.8)*.009-cos(p.x*.061-p.y*.14-lakeTime*.52)*.019);
        vec3 normal=normalize(vec3(ripple.x,1.,ripple.y));
        vec3 eye=normalize(cameraPosition-lakeWorld);
        float facing=clamp(dot(eye,normal),0.,1.);
        float fresnel=.12+.72*pow(1.-facing,3.);
        vec2 uv=mirrorCoord.xy/mirrorCoord.w+ripple*.035;
        vec3 reflection=texture2D(tDiffuse,clamp(uv,.001,.999)).rgb;
        float deep=1.-exp(-lakeDepth*.045);
        vec3 water=mix(vec3(.10,.18,.17),vec3(.018,.070,.083),deep);
        vec3 result=mix(water,reflection,clamp(fresnel+deep*.16,0.,.85));
        // Clear shallows reveal the actual submerged bed; opacity increases
        // with water depth, without a hard coloured rim around the lake.
        float alpha=(1.-exp(-lakeDepth*.13))*.96;
        gl_FragColor=vec4(result,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `},
  })
  root.rotation.x=-Math.PI/2;root.visible=false
  const material=root.material as THREE.ShaderMaterial
  material.transparent=true;material.depthWrite=false
  const uniforms=material.uniforms
  const reflect=root.onBeforeRender,lastView=new THREE.Matrix4(),lastProjection=new THREE.Matrix4()
  let lastReflection=-Infinity,lastLevel=-Infinity
  root.onBeforeRender=function(renderer,scene,camera,geometry,material,group){
    const clock=uniforms.lakeTime!.value as number
    // Still-water ripples use the cached reflection. Redraw immediately while
    // moving the camera or changing water level, at 8 Hz for a stationary view.
    if(clock-lastReflection<.125&&lastLevel===root.position.y&&lastView.equals(camera.matrixWorld)&&lastProjection.equals(camera.projectionMatrix))return
    lastReflection=clock;lastLevel=root.position.y;lastView.copy(camera.matrixWorld);lastProjection.copy(camera.projectionMatrix)
    // Teaching outlines describe the scene; they are not physical objects
    // and must not appear as golden streaks reflected in the lake.
    const visibility=reflectionExcluded.map(object=>object.visible)
    reflectionExcluded.forEach(object=>object.visible=false)
    try{reflect.call(this,renderer,scene,camera,geometry,material,group)}
    finally{reflectionExcluded.forEach((object,i)=>object.visible=visibility[i]!)}
  }
  return {root,update(visible:State,physical:State,clock:number){
    root.visible=fill(physical)>.006
    root.position.y=level(physical)
    uniforms.lakeLevel!.value=root.position.y;uniforms.lakeErosion!.value=visible.erosion
    uniforms.lakeDeposit!.value=visible.deposit;uniforms.lakeTime!.value=clock;uniforms.lakeIce!.value=physical.ice
  },dispose(){geometry.dispose();root.dispose()}}
}
