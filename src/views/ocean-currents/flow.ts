import { currentSurface } from '@/components/common/landform-lab/ocean-flow'
import * as THREE from 'three'
import type { Point } from './projection'

// 对齐《海水盐度的影响因素》海湾流带。用流向坐标推进涡旋、细丝和反光，
// 屏幕坐标只决定宽度和海陆遮罩，不参与相位，旋转地球也不会把水纹倒放。
const fragment = /* glsl */`
  varying vec2 st;
  varying vec3 flags;
  uniform float time;
  uniform sampler2D base;
  uniform vec2 viewport;
  ${currentSurface}
  void main(){
    float water = texture2D(base,gl_FragCoord.xy/viewport).a;
    // 海冰在无云图中也呈白色，东南极近岸经海岸线验证的流路须保留。
    // 只在极区流路的狭窄核心补回水纹，不改变其他洋流的海陆裁切。
    float ice=flags.z*(1.-smoothstep(.12,.32,abs(st.y-.5)));
    water=max(water,ice*.94);
    if (water < .01) discard;
    vec4 band=currentSurface(st,time,flags.x,flags.y,ice);
    gl_FragColor=vec4(band.rgb,band.a*water);
  }
`

export type FlowPoint=Point & {u:number}
export type Band={ segments: FlowPoint[][]; warm:boolean; active:boolean; polar:boolean; branch:boolean; size:number }

// 静止时缓存地球与银河，仅重绘一批投影流带。底图 alpha 通道存放海面掩膜。
export function currentPass(renderer:THREE.WebGLRenderer){
  const target=new THREE.WebGLRenderTarget(1,1,{colorSpace:THREE.SRGBColorSpace})
  const screen=new THREE.Scene(), camera=new THREE.Camera()
  const plate=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms:{base:{value:target.texture}},depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position,1.);}',
    fragmentShader:`uniform sampler2D base;varying vec2 st;
      void main(){
        gl_FragColor=vec4(texture2D(base,st).rgb,1.);
        #include <colorspace_fragment>
      }`,
  }))
  plate.frustumCulled=false;screen.add(plate)
  const time={value:0}, viewport={value:new THREE.Vector2()}
  const geo=new THREE.BufferGeometry()
  const ranges=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    uniforms:{base:{value:target.texture},time,viewport},
    vertexShader:`attribute vec3 kind;varying vec2 st;varying vec3 flags;
      void main(){st=uv;flags=kind;gl_Position=vec4(position,1.);}`,
    fragmentShader:fragment, transparent:true,side:THREE.DoubleSide,depthTest:false,depthWrite:false,
  }))
  ranges.material.forceSinglePass=true
  ranges.frustumCulled=false;screen.add(ranges)
  let max=0
  function update(scene:THREE.Scene,eye:THREE.Camera,bands:Band[],w:number,h:number) {
    const pixel=renderer.getDrawingBufferSize(viewport.value)
    target.setSize(pixel.x,pixel.y)
    renderer.setRenderTarget(target);renderer.render(scene,eye);renderer.setRenderTarget(null)
    let count=0
    for(const b of bands)for(const l of b.segments)count+=l.length*2
    if(count>max) {
      if(max)geo.dispose()
      max=THREE.MathUtils.ceilPowerOfTwo(count)
      for(const [name,n] of [['position',3],['kind',3],['uv',2]] as const)
        geo.setAttribute(name,new THREE.BufferAttribute(new Float32Array(n*max),n).setUsage(THREE.DynamicDrawUsage))
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(3*max),1).setUsage(THREE.DynamicDrawUsage))
    }
    if(!max)return
    const pos=geo.getAttribute('position'), kind=geo.getAttribute('kind'), uv=geo.getAttribute('uv'),index=geo.index!
    let v=0,j=0
    for(const b of bands)for(const line of b.segments){
      for(let i=0;i<line.length;i++){
        const p=line[i]!,a=line[Math.max(0,i-1)]!,z=line[Math.min(line.length-1,i+1)]!
        const dx=z.x-a.x,dy=z.y-a.y
        const half=b.size*3.45/Math.max(.01,Math.hypot(dx,dy))
        for(const sign of [-1,1]){
          pos.setXYZ(v,2*(p.x-dy*half*sign)/w-1,1-2*(p.y+dx*half*sign)/h,0)
          uv.setXY(v,p.u,(sign+1)/2)
          kind.setXYZ(v,b.warm?1:0,b.active?1:0,b.polar?1:0)
          v++
        }
        if(i>0) {
          index.setXYZ(j,v-4,v-3,v-2);index.setXYZ(j+3,v-2,v-3,v-1)
          j+=6
        }
      }
    }
    pos.needsUpdate=kind.needsUpdate=uv.needsUpdate=index.needsUpdate=true
    geo.setDrawRange(0,j)
  }
  return {update,render(t:number){time.value=t;renderer.render(screen,camera)},dispose(){
    target.dispose();plate.geometry.dispose();plate.material.dispose();geo.dispose();ranges.material.dispose()
  }}
}