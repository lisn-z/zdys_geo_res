import * as THREE from 'three'
import { riverHalfWidth, riverSurfaceHeight } from './coast-geometry'

export function createRiverSurface(
  scene: THREE.Scene,
  points: THREE.Vector3[],
  normalMap: THREE.Texture,
  sunDirection: THREE.Vector3,
  sampleBed: (x: number, z: number) => number,
) {
  if (points.length < 2) throw new Error('河道至少需要两个采样点')
  const uniforms = {
    rippleTravel: { value: 0 },
    waterNormal: { value: normalMap },
    sunDir: { value: sunDirection },
    streakTravel: { value: 0 },
    mouthFraction: { value: 1 },
  }
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `attribute float bedDepth;varying vec2 vUv;varying vec3 vWorld;varying float vDepth;
      void main(){vUv=uv;vDepth=bedDepth;vWorld=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float rippleTravel,streakTravel,mouthFraction;uniform sampler2D waterNormal;uniform vec3 sunDir;
      varying vec2 vUv;varying vec3 vWorld;varying float vDepth;
      void main(){
        vec3 a=texture2D(waterNormal,vec2(vUv.x*.45,vUv.y*5.-rippleTravel)).rgb*2.-1.;
        vec3 b=texture2D(waterNormal,vec2(vUv.x*.86,vUv.y*9.-rippleTravel*1.8)).rgb*2.-1.;
        vec3 N=normalize(vec3(a.x*.22+b.x*.11,1.,a.y*.18+b.y*.09));
        vec3 V=normalize(cameraPosition-vWorld),H=normalize(sunDir+V);
        float fres=pow(1.-max(dot(N,V),0.),3.);
        float shine=pow(max(dot(N,H),0.),95.);
        vec3 river=mix(vec3(.055,.30,.27),vec3(.028,.23,.24),smoothstep(.08,.5,vDepth));
        vec3 sea=mix(vec3(.07,.58,.48),vec3(.008,.21,.29),smoothstep(0.,2.2,vDepth));
        float shore=vUv.y/max(.01,mouthFraction);
        float estuary=smoothstep(.76,1.,shore);
        vec3 c=mix(river,sea,estuary);
        c=mix(c,vec3(.28,.49,.56),fres*.55)+shine*.26;
        float highlights=0.;
        for(int i=0;i<5;i++){
          float lane=float(i),center=.14+lane*.18+.025*sin(vUv.y*23.+lane*2.1);
          float offsetX=(vUv.x-center)/.024;
          float crossFade=exp(-offsetX*offsetX);
          float travel=fract(vUv.y*9.-streakTravel+lane*.237);
          float dash=smoothstep(.03,.12,travel)*(1.-smoothstep(.24,.39,travel));
          highlights+=crossFade*dash;
        }
        c+=vec3(.50,.80,.78)*highlights*.46;
        float bank=smoothstep(0.,.12,1.-abs(vUv.x*2.-1.));
        float source=smoothstep(0.,.035,vUv.y);
        float mouth=1.-smoothstep(.89,1.,shore);
        float wet=smoothstep(.005,.09,vDepth);
        gl_FragColor=vec4(c,bank*source*mouth*wet*.96);
      }`,
  })
  const across = 8
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [],
    depths: number[] = []
  for (let i = 0; i < points.length; i++) {
    for (let j = 0; j <= across; j++) {
      positions.push(0, 0, 0)
      uvs.push(j / across, i / (points.length - 1))
      depths.push(0)
    }
    if (i < points.length - 1)
      for (let j = 0; j < across; j++) {
        const k = i * (across + 1) + j
        indices.push(k, k + across + 1, k + 1, k + 1, k + across + 1, k + across + 2)
      }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  )
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('bedDepth', new THREE.Float32BufferAttribute(depths, 1))
  geometry.setIndex(indices)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.renderOrder = 4
  scene.add(mesh)
  const mouth = points[points.length - 1]!.clone()
  let mouthIndex = points.length - 1
  let lastFlow = -1,
    lastLevel = NaN
  let lastTime = 0
  function update(time: number, flow: number, level: number) {
    // River UVs increase downstream. A new discharge only affects future motion.
    const dt = Math.max(0, time - lastTime)
    lastTime = time
    if (flow > 0) {
      uniforms.rippleTravel.value += dt * (.015 + flow * .002)
      uniforms.streakTravel.value += dt * (.18 + flow * .016)
    }
    mesh.visible = flow > 0
    if (flow === lastFlow && level === lastLevel) return
    // Stop at the first location where both riverbanks open into the sea.
    mouthIndex = points.length - 1
    for (let i = Math.floor(points.length * 0.38); i < points.length - 1; i++) {
      const p = points[i]!,
        a = points[Math.max(0, i - 1)]!,
        b = points[i + 1]!,
        dx = b.x - a.x,
        dz = b.z - a.z,
        d = Math.hypot(dx, dz)
      const bank = riverHalfWidth(i / (points.length - 1), 20) + 0.22
      if (
        sampleBed(p.x + (dz / d) * bank, p.z - (dx / d) * bank) < level + 0.02 &&
        sampleBed(p.x - (dz / d) * bank, p.z + (dx / d) * bank) < level + 0.02
      ) {
        mouthIndex = i
        break
      }
    }
    const mouthFraction = mouthIndex / (points.length - 1)
    mouth.copy(points[mouthIndex]!).setY(level + 0.06)
    uniforms.mouthFraction.value = mouthFraction
    mesh.geometry.setDrawRange(0, mouthIndex * across * 6)
    const position = geometry.getAttribute('position'),
      depth = geometry.getAttribute('bedDepth')
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!,
        a = points[Math.max(0, i - 1)]!,
        b = points[Math.min(points.length - 1, i + 1)]!
      const dx = b.x - a.x,
        dz = b.z - a.z,
        d = Math.hypot(dx, dz),
        fraction = i / (points.length - 1)
      const w = riverHalfWidth(fraction, flow)
      const y = Math.max(sampleBed(p.x, p.z) + 0.06, riverSurfaceHeight(p.y, fraction, level, mouthFraction))
      for (let j = 0; j <= across; j++) {
        const s = (j / across) * 2 - 1,
          x = p.x + (dz / d) * w * s,
          z = p.z - (dx / d) * w * s,
          k = i * (across + 1) + j
        position.setXYZ(k, x, y, z)
        depth.setX(k, Math.max(0, y - sampleBed(x, z)))
      }
    }
    position.needsUpdate = depth.needsUpdate = true
    mesh.geometry.computeBoundingSphere()
    lastFlow = flow
    lastLevel = level
  }
  return {
    update,
    mouth,
    get mouthIndex() {
      return mouthIndex
    },
  }
}
