import { valleyMist } from '@/components/common/landform-lab/painted-daylight'
import * as THREE from 'three'
import { amount, type field } from './model'
import { branchZ, branches, riverWidth, riverX } from './drainage'
import { smooth } from '@/components/common/landform-lab/math'
import type { State } from '@/components/common/landform-lab/types'

function flowCoordinates(x: number, z: number) {
   const u = x - riverX(z), r = Math.abs(u), width = riverWidth(z, 1)
   let across = Infinity
   for (const branch of branches) {
      if (branch.side * u < 0) continue
      const offset = z - branchZ(branch, r)
      if (Math.abs(offset) < Math.abs(across)) across = offset
   }
   return [u, across, smooth(width * .76, width * 1.42, r)]
}

// Advection follows the bends. Blend two ripple fields at a confluence,
// never the unrelated distances along the branch and the main channel.
const rippleField = `
 vec2 riverRipples(float along,float across,float speed){
  float s=along-waterClock*waterFlow*speed;
  float phase=s*.147+1.45*sin(across*.089+s*.027)+.53*sin(across*.22);
  float swell=sin(phase+.67*sin(s*.081-across*.047));
  float detail=sin(phase*1.61+across*.16+.83*sin(across*.17-s*.074));
  float glint=smoothstep(1.49,1.97,swell+detail);
  return vec2(.63*swell+.37*detail,glint);
 }`

// Use the bed's triangles for both trunk and tributaries. Interpolated water
// depth goes to zero at the same edge that the actual sloping bank intersects.
// This also avoids overlapping transparent strips at a confluence.
export function createRiverNetwork(terrain: THREE.BufferGeometry, cut: THREE.Plane) {
   const ground = terrain.getAttribute('position'), indices = terrain.getIndex()!
   const geometry = new THREE.BufferGeometry()
   const clock = { value: 0 }, flow = { value: 1 }
   const material = new THREE.MeshStandardMaterial({
      roughness: .58, transparent: true, depthWrite: false, side: THREE.FrontSide,
      clippingPlanes: [cut], polygonOffset: true, polygonOffsetFactor: -.3, polygonOffsetUnits: -1
   })
   material.onBeforeCompile = shader => {
      shader.uniforms.waterClock = clock
      shader.uniforms.waterFlow = flow
      shader.vertexShader = 'attribute float streamDepth; attribute vec3 channel; varying float depthOfFlow; varying vec4 current;\n' + shader.vertexShader.replace(
         '#include <begin_vertex>', '#include <begin_vertex>\ndepthOfFlow=streamDepth;current=vec4(channel,position.z);')
      shader.fragmentShader = 'uniform float waterClock,waterFlow; varying float depthOfFlow; varying vec4 current;\n' + rippleField + '\n' + shader.fragmentShader.replace(
         '#include <color_fragment>', `#include <color_fragment>
    if(depthOfFlow<=0.) discard;
    float farFade=smoothstep(1150.,4600.,length(vViewPosition));
    vec2 mainFlow=riverRipples(current.w,current.x,9.);
    vec2 sideFlow=riverRipples(-abs(current.x),current.y,8.);
    vec2 ripple=mix(mainFlow,sideFlow,current.z)*(1.-farFade);
    float deep=smoothstep(.12,.76,depthOfFlow);
    vec3 tint=mix(vec3(.072,.374,.228),vec3(.007,.133,.123),deep);
    diffuseColor.rgb=tint;
    diffuseColor.a*=smoothstep(.01,.48,depthOfFlow);`)
         .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    normal=normalize(normal+vec3(.028,.021,0.)*ripple.x);`)
         .replace('#include <opaque_fragment>', `float fresnel=pow(max(.0,1.-abs(dot(normal,normalize(vViewPosition)))),3.);
    float dapple=.5+.5*sin(current.x*.022+current.w*.018+ripple.x*.44);
    vec3 waterShade=vec3(.005,.067,.071);
    vec3 skyGlaze=vec3(.17,.45,.54);
    float sunny=smoothstep(.09,.174,outgoingLight.g);
    outgoingLight=mix(waterShade,tint,sunny*.84+.16)+vec3(.002,.031,.023)*dapple;
    outgoingLight=mix(outgoingLight,skyGlaze,.035+.45*fresnel);
    outgoingLight+=vec3(.005,.012,.013)*ripple.x+vec3(.058,.096,.091)*ripple.y;
    ${valleyMist}
    #include <opaque_fragment>`)
   }
   const mesh = new THREE.Mesh(geometry, material); mesh.name = 'Danxia drainage network'
   mesh.frustumCulled = false; mesh.receiveShadow = true
   const source: number[] = []
   function build(fields: ReturnType<typeof field>[]) {
      const lookup = new Map<number, number>(), triangles: number[] = []
      for (let i = 0; i < indices.count; i += 3) {
         const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2)
         if (Math.min(fields[a]!.bank, fields[b]!.bank, fields[c]!.bank) > 0) continue
         for (const k of [a, b, c]) {
            if (!lookup.has(k)) { lookup.set(k, source.length); source.push(k) }
            triangles.push(lookup.get(k)!)
         }
      }
      const channel = new Float32Array(3 * source.length)
      source.forEach((k, i) => channel.set(flowCoordinates(fields[k]!.x, fields[k]!.z), 3 * i))
      geometry.setAttribute('channel', new THREE.BufferAttribute(channel, 3))
      geometry.setIndex(triangles)
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * source.length), 3))
      geometry.setAttribute('streamDepth', new THREE.BufferAttribute(new Float32Array(source.length), 1))
   }
   function refresh(s: State, fields: ReturnType<typeof field>[]) {
      if (s.progress < .38) return
      if (!source.length) build(fields)
      const pos = geometry.getAttribute('position'), depth = geometry.getAttribute('streamDepth')
      const datum = 430.85 - 350 * amount(s.progress, s.conditions)
      for (let i = 0; i < source.length; i++) {
         const k = source[i]!, f = fields[k]!, y = datum - .025 * f.z + f.head
         pos.setXYZ(i, f.x, y, f.z); depth.setX(i, y - ground.getY(k))
      }
      pos.needsUpdate = depth.needsUpdate = true
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
   }
   function update(s: State, t: number) {
      mesh.visible = s.progress >= .38 && !!source.length
      clock.value = t; flow.value = .68 + .31 * s.conditions.rain!
      material.opacity = .99 * smooth(.38, .485, s.progress)
   }
   return { mesh, update, refresh, dispose() { geometry.dispose(); material.dispose() } }
}
