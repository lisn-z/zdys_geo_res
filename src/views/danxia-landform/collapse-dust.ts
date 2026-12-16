import * as THREE from 'three'
import { fbm, hash, mix, smooth } from '@/components/common/landform-lab/math'
import { breakLine } from './falling-rock'

// A single mottled mask for the dust billows. Rotate each plane as the
// flow curls upwards. A world-space diameter keeps dust in scale on zoom.
function dustMask() {
  const size = 96, pixels = new Uint8Array(size * size)
  for (let i = 0; i < pixels.length; i++) {
    const x = (i % size + .5) / size - .5, y = (Math.floor(i / size) + .5) / size - .5
    const n = fbm(x * 6 + 4, y * 6 + 13) * .75 + fbm(x * 18, y * 18) * .25
    const edge = Math.hypot(x, y) + (n - .5) * .25
    pixels[i] = 255 * (1 - smooth(.09, .48, edge)) * smooth(.08, .69, n)
  }
  const mask = new THREE.DataTexture(pixels, size, size, THREE.RedFormat)
  mask.magFilter = THREE.LinearFilter
  mask.minFilter = THREE.LinearMipMapLinearFilter
  mask.generateMipmaps = mask.needsUpdate = true
  return mask
}

export function createCollapseDust(floor: (x: number, z: number) => number) {
  const root = new THREE.Group(), mask = dustMask()
  root.name = '节理落屑与撞击扬尘'
  const count = 112, grains = 204
  const plane = new THREE.PlaneGeometry(1, 1), cloud = new THREE.InstancedBufferGeometry()
  cloud.setIndex(plane.index)
  cloud.setAttribute('position', plane.getAttribute('position'))
  cloud.setAttribute('uv', plane.getAttribute('uv'))
  const centers = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const shapes = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
  cloud.setAttribute('centerLocal', centers)
  cloud.setAttribute('shape', shapes)
  const haze = new THREE.ShaderMaterial({
    uniforms: { dustMask: { value: mask } }, transparent: true, depthWrite: false,
    vertexShader: `
   attribute vec3 centerLocal;
   attribute vec4 shape;
   varying vec2 maskUv;
   varying vec2 density;
   void main(){
    maskUv=uv;
    density=shape.zw;
    float c=cos(shape.y),s=sin(shape.y);
    vec4 eye=modelViewMatrix*vec4(centerLocal,1.);
    eye.xy+=mat2(c,s,-s,c)*position.xy*shape.x;
    gl_Position=projectionMatrix*eye;
   }`,
    fragmentShader: `
   uniform sampler2D dustMask;
   varying vec2 maskUv;
   varying vec2 density;
   void main(){
    float a=texture2D(dustMask,maskUv).r*density.x;
    vec3 color=mix(vec3(.41,.144,.062),vec3(1.,.682,.364),density.y);
    gl_FragColor=vec4(color,a);
    #include <colorspace_fragment>
   }`
  })
  const dust = new THREE.Mesh(cloud, haze)
  dust.frustumCulled = false
  dust.renderOrder = 2
  const rock = new THREE.OctahedronGeometry(1), silt = new THREE.MeshLambertMaterial()
  const flecks = new THREE.InstancedMesh(rock, silt, grains), helper = new THREE.Object3D()
  flecks.frustumCulled = false
  flecks.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(dust, flecks)

  // Fixed launch sites and velocities make pause, rewind and replay identical.
  const seeds = Array.from({ length: count + grains }, (_, i) => {
    const u = hash(5 * i) * breakLine.length, k = Math.floor(u)
    const a = breakLine[k]!, b = breakLine[(k + 1) % breakLine.length]!
    return { x: mix(a[0], b[0], u - k), y: mix(a[1], b[1], u - k), r: hash(5 * i + 1), s: hash(5 * i + 2), v: hash(5 * i + 3), w: hash(5 * i + 4) }
  })
  const umber = new THREE.Color('#803827'), ochre = new THREE.Color('#ffd198'), color = new THREE.Color()
  function update(phase: number, pieces: { sinceImpact: () => number; impact: THREE.Vector3 }[]) {
    root.visible = phase > .062 && phase < .98
    if (!root.visible) return
    const fade = 1 - smooth(.87, .98, phase)
    let n = 0, m = 0
    for (let i = 0; i < seeds.length; i++) {
      const seed = seeds[i]!, { r, s, v, w } = seed
      const coarse = i >= count
      const release = coarse ? i < count + 72 : i < 29
      const piece = pieces[i % pieces.length]!, impact = piece.impact
      const age = release ? phase * 10 - .62 - r * 2.45 : piece.sinceImpact() - r * r * .33
      if (age <= 0) continue
      const life = coarse ? (release ? 4.8 : 2.35) : release ? 2.6 + v * 1.5 : 2.3 + w * 1.55
      if (age >= life) continue
      const a = age / life, side = s * 2 - 1
      let x: number, y: number, z: number
      if (release) {
        // Loose grit leads the slab. The finer suspended dust lingers at
        // the fracture and trails down the face under gravity and drag.
        x = seed.x + side * age * (coarse ? 7 : 3)
        z = 5 - seed.y * .34 + age * (coarse ? 10 + w * 10 : 7 + v * 5)
        y = Math.max(seed.y, floor(seed.x, 5 - seed.y * .34) + 1) - age * age * (coarse ? 7.65 : 3.4)
      } else {
        // At ground contact the fragments rebound into a downslope fan.
        // Dust spreads in a low front followed by slower, rising plumes.
        const spread = coarse ? age : 1 - Math.exp(-2.1 * age)
        const low = i % 3 === 0
        x = impact.x + side * spread * (coarse ? 20 + v * 18 : 19 + v * 29)
        z = impact.z + spread * (coarse ? 8 + w * 27 : 10 + s * 10 + v * (low ? 42 : 22))
        y = impact.y + (coarse ? age * (3 + v * 13 - 7.65 * age) : age * (low ? 4 : 11 + s * 11) + spread * (5 + r * 11))
      }
      const bed = floor(x, z)
      if (coarse) {
        if (y <= bed) continue
        const size = (.33 + w * w * 1.28) * fade * (1 - smooth(.82, 1, a))
        helper.position.set(x, y, z)
        helper.rotation.set(age * (3 + v * 7), age * 6 + s * 5, w * 7 + age * side * 5)
        helper.scale.set(size * .76, size * 1.23, size * (.35 + .4 * r))
        helper.updateMatrix()
        flecks.setMatrixAt(m, helper.matrix)
        flecks.setColorAt(m++, color.lerpColors(umber, ochre, s))
      } else {
        const diameter = release ? 7 + (23 + 24 * w) * a : 12 + (42 + 39 * s) * (1 - Math.exp(-1.6 * age))
        const opacity = (release ? .52 : .39) * smooth(0, .12, age) * (1 - smooth(.14, 1, a)) * fade
        centers.setXYZ(n, x, Math.max(y, bed + .12 * diameter), z)
        shapes.setXYZW(n++, diameter, r * 6.28 + age * side * .85, opacity, .27 + .42 * w + .26 * a)
      }
    }
    cloud.instanceCount = n
    centers.needsUpdate = shapes.needsUpdate = true
    flecks.count = m
    flecks.instanceMatrix.needsUpdate = true
    if (flecks.instanceColor) flecks.instanceColor.needsUpdate = true
  }
  return {
    root, update, dispose() {
      mask.dispose(); haze.dispose(); cloud.dispose(); plane.dispose()
      flecks.dispose(); rock.dispose(); silt.dispose()
    }
  }
}
