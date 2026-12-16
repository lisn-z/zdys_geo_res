import * as THREE from 'three'
import { hash } from '@/components/common/landform-lab/math'

// One instanced draw: a dense local shower and a wider, irregular rain field.
// The terrain is sampled only when it changes; falling motion runs on the GPU.
export function createRain() {
  const count = 2800, geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, -.5, 1, 0, .5, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 1, 3, 2]); geometry.instanceCount = count
  const origins = new Float32Array(count * 3), seeds = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const local = i < 1050, r = Math.sqrt(hash(i + 531)) * (local ? 440 : 2550), a = i * 2.399963
    origins.set([-70 + Math.cos(a) * r, 0, 70 + Math.sin(a) * r], i * 3)
    seeds.set([hash(i + 91), hash(i + 483)], i * 2)
  }
  geometry.setAttribute('rainOrigin', new THREE.InstancedBufferAttribute(origins, 3))
  geometry.setAttribute('rainSeed', new THREE.InstancedBufferAttribute(seeds, 2))
  const time = { value: 0 }, material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { rainTime: time },
    vertexShader: `
   attribute vec3 rainOrigin;
   attribute vec2 rainSeed;
   uniform float rainTime;
   varying vec2 streakUV;
   varying float rainAlpha;
   void main(){
    float distanceToEye=length(cameraPosition-rainOrigin);
    float height=310.+rainSeed.y*110.;
    float phase=fract(rainSeed.x-rainTime*(.20+.06*rainSeed.y));
    float streakLength=clamp(distanceToEye*.015,6.,28.);
    float streakWidth=clamp(distanceToEye*.00125,.28,2.4);
    vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
    vec3 p=rainOrigin+vec3(0.,.25+phase*height+position.y*streakLength,0.);
    p+=right*position.x*streakWidth;
    streakUV=vec2(position.x+.5,position.y);
    rainAlpha=smoothstep(0.,.025,phase)*(1.-smoothstep(.88,1.,phase));
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
    fragmentShader: `
   varying vec2 streakUV;
   varying float rainAlpha;
   void main(){
    float across=1.-smoothstep(.18,.5,abs(streakUV.x-.5));
    float ends=smoothstep(0.,.10,streakUV.y)*(1.-smoothstep(.60,1.,streakUV.y));
    gl_FragColor=vec4(.72,.89,.98,across*ends*rainAlpha*.70);
   }`
  })
  const root = new THREE.Mesh(geometry, material); root.frustumCulled = false
  function refresh(ground: (x: number, z: number) => number) {
    for (let i = 0; i < count; i++)origins[i * 3 + 1] = ground(origins[i * 3]!, origins[i * 3 + 2]!)
    geometry.getAttribute('rainOrigin').needsUpdate = true
  }
  return { root, refresh, update(t: number, visible: boolean) { root.visible = visible; time.value = t }, dispose() { geometry.dispose(); material.dispose() } }
}
