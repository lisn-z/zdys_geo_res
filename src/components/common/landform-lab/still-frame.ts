import * as THREE from 'three'

/** Reuse the shaded terrain while the camera rests; retain real depth for rain/water occlusion. */
export function createStillFrame(renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.Camera,sky:THREE.Object3D,parts:{solids:THREE.Object3D[];effects:THREE.Object3D[];depthPlanes?:THREE.Plane[]}){
 const size=new THREE.Vector2(),origin=new THREE.Vector2(),pose=new THREE.Matrix4()
 const depth=new THREE.MeshBasicMaterial({colorWrite:false,clippingPlanes:parts.depthPlanes??null}),copyScene=new THREE.Scene(),copyCamera=new THREE.Camera()
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
 const material=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,uniforms:{frame:{value:null as THREE.FramebufferTexture|null}},vertexShader:'varying vec2 frameUV;void main(){frameUV=position.xy*.5+.5;gl_Position=vec4(position,1.);}',fragmentShader:'uniform sampler2D frame;varying vec2 frameUV;void main(){gl_FragColor=texture2D(frame,frameUV);}'});
 const quad=new THREE.Mesh(geometry,material);quad.frustumCulled=false;copyScene.add(quad)
 let texture:THREE.FramebufferTexture|undefined,valid=false,projection=new THREE.Matrix4(),captures=0,reuses=0
 function hide(objects:THREE.Object3D[]){const values=objects.map(o=>o.visible);objects.forEach(o=>o.visible=false);return ()=>objects.forEach((o,i)=>o.visible=values[i]!)}
 function render(enabled:boolean){
  if(!enabled){valid=false;renderer.render(scene,camera);return}
  renderer.getDrawingBufferSize(size);camera.updateMatrixWorld()
  if(!texture||texture.image.width!==size.x||texture.image.height!==size.y){
   texture?.dispose();texture=new THREE.FramebufferTexture(size.x,size.y);material.uniforms.frame!.value=texture;valid=false
  }
  if(!pose.equals(camera.matrixWorld)||!projection.equals(camera.projectionMatrix))valid=false
  const autoClear=renderer.autoClear,override=scene.overrideMaterial
  const restoreEffects=hide(parts.effects)
  try{
   if(!valid){
    renderer.autoClear=true;renderer.render(scene,camera)
    // GPU-to-GPU copy of the already tone-mapped frame: no CPU readback or second color transform.
    renderer.copyFramebufferToTexture(texture,origin)
    pose.copy(camera.matrixWorld);projection.copy(camera.projectionMatrix);valid=true;captures++
   }else{
    renderer.autoClear=false;renderer.clear()
    const skyVisible=sky.visible;sky.visible=false;scene.overrideMaterial=depth
    try{renderer.render(scene,camera)}finally{scene.overrideMaterial=override;sky.visible=skyVisible}
    renderer.render(copyScene,copyCamera);reuses++
   }
  }finally{restoreEffects();scene.overrideMaterial=override;renderer.autoClear=autoClear}
  const restoreSolids=hide([...parts.solids,sky])
  renderer.autoClear=false
  try{renderer.render(scene,camera)}finally{restoreSolids();renderer.autoClear=autoClear}
 }
 return {render,invalidate(){valid=false},stats:()=>({captures,reuses}),dispose(){texture?.dispose();geometry.dispose();material.dispose();depth.dispose()}}
}
