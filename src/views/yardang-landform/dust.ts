import * as THREE from 'three'
import type { SceneState } from './types'

export function createGroundDust(surface: (x: number, z: number) => number) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!, pixels = ctx.createImageData(128, 128)
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const u = (x - 63.5) / 63.5, v = (y - 63.5) / 63.5
    const softness = Math.max(0, 1 - u*u - v*v) ** 2
    const wisps = .58 + .17*Math.sin(x*.18+Math.sin(y*.17)*3) + .13*Math.sin(y*.3+x*.08)
    const k=(y*128+x)*4; pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=255; pixels.data[k+3]=softness*wisps*255
  }
  ctx.putImageData(pixels, 0, 0)
  const texture=new THREE.CanvasTexture(canvas), geometry=new THREE.PlaneGeometry(1,1)
  const material=new THREE.MeshBasicMaterial({map:texture,color:'#c8b48f',transparent:true,opacity:.18,depthWrite:false,side:THREE.DoubleSide})
  const opacity=new Float32Array(80);geometry.setAttribute('aDustOpacity',new THREE.InstancedBufferAttribute(opacity,1))
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float aDustOpacity;varying float vDustOpacity;\n'+shader.vertexShader
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvDustOpacity=aDustOpacity;')
    shader.fragmentShader='varying float vDustOpacity;\n'+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=vDustOpacity;')
  }
  const mesh=new THREE.InstancedMesh(geometry,material,80);mesh.frustumCulled=false
  const dummy=new THREE.Object3D()
  const hash=(i:number)=>{const n=Math.sin(i*127.1)*43758.5453;return n-Math.floor(n)}
  let time=0
  return {mesh, update(dt:number,state:SceneState,camera:THREE.PerspectiveCamera,exploring:boolean){
    mesh.visible=state.windVisible&&state.conditions.wind>0;if(!mesh.visible)return
    time+=dt*(7+state.conditions.wind*5)
    const a=state.conditions.direction*Math.PI/180,co=Math.cos(a),si=Math.sin(a),span=exploring?360:1500,width=exploring?180:1100
    // Continuous camera following, with a smooth lifetime envelope at wrapping.
    const ox=exploring?camera.position.x:0,oz=exploring?camera.position.z:0
    material.opacity=.1+state.conditions.wind*.025+state.conditions.sand*.02
    for(let i=0;i<80;i++){
      const phase=(hash(i+3)+time/span*(.7+hash(i+41)*.5))%1
      const v=(phase-.5)*span,u=(hash(i+9)-.5)*width
      const x=u*co+v*si+ox,z=-u*si+v*co+oz,ground=surface(x,z)
      const relief=Math.abs(surface(x+co*7,z-si*7)-surface(x-co*7,z+si*7))
      const fade=Math.sin(Math.PI*phase)**2*(relief>8?.12:1),height=(exploring?1.7:3)+hash(i+6)*4
      dummy.position.set(x,ground+height*.28,z);dummy.quaternion.copy(camera.quaternion)
      dummy.scale.set((exploring?18:32)+hash(i+2)*45,height,1);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix)
      opacity[i]=fade
    }
    mesh.instanceMatrix.needsUpdate=true;geometry.getAttribute('aDustOpacity').needsUpdate=true
  },dispose(){geometry.dispose();material.dispose();texture.dispose()}}
}
