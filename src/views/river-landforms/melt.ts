import * as THREE from 'three'
import { clamp, fade } from './basin-relief'
import { type Basin, EXTENT, type Scenario } from './contract'
import { headwater, iceSection, streamStep } from './river-art-range'

// The bed is part of the surrounding terrain. Raise the free surface within
// that bed as runoff increases. The ice itself clips the banks of each arm.
function streamGeometry() {
  const positions: number[] = [], flow: number[] = [], indices: number[] = []
  const nx = 96, nz = Math.ceil(15 / streamStep)
  for (let j = 0; j <= nz; j++) {
    const d = streamStep * j
    const section = iceSection(d)
    for (let i = 0; i <= nx; i++) {
      const x = -13.5 + .14 * i
      positions.push(x, section.grade, EXTENT.back - d)
      flow.push(d, section.bank(x), fade(0, .85, d))
      if (i === nx || j === nz) continue
      const a = i + j * (nx + 1), b = a + nx + 1
      indices.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('runoff', new THREE.Float32BufferAttribute(flow, 3))
  geometry.setIndex(indices)
  return geometry
}

export function createMelt(basin: Basin) {
  const group = new THREE.Group()
  const clock = { value: 0 }, rate = { value: .62 }
  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), clock, rate },
    vertexShader: /* glsl */ `
      attribute vec3 runoff;
      varying vec3 stream;
      uniform float rate;
      #include <fog_pars_vertex>
      void main() {
        stream = vec3(runoff.xy,position.x);
        vec3 p = position;
        p.y += (.313 * rate - .146) * runoff.z;
        vec4 mvPosition = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 stream;
      uniform float clock, rate;
      #include <fog_pars_fragment>
      void main() {
        float d = stream.x, edge = stream.y;
        if (edge > 1.18) discard;
        // Travel toward decreasing d, from the snowfield to the river.
        float travel = d + clock;
        float phase = stream.z * 9.8 + .56 * sin(4.2 * travel);
        float ripples = sin(7.6 * travel + edge * 4.) + .62 * sin(12.7 * travel - edge * 8. + phase);
        float streak = sin(travel * 3.2 + sin(edge * 8. + phase) + .46 * ripples);
        float surge = .68 * smoothstep(.68,1.,streak) * smoothstep(-.5,1.34,ripples);
        float lip = smoothstep(.49 + .21 * rate, .78 + .23 * rate, edge);
        vec3 water = mix(vec3(.012,.224,.456), vec3(.04,.62,.725), .28 + .56 * edge + .14 * ripples);
        vec3 mouth = mix(vec3(.014,.41,.456),vec3(.12,.645,.528),smoothstep(.56,.85,edge));
        water = mix(mouth,water,smoothstep(.12,1.97,d));
        water = mix(water,vec3(.68,.97,1.),min(.92, surge * (.83 + .34 * rate) + .64 * lip));
        gl_FragColor = vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  const stream = new THREE.Mesh(streamGeometry(), material)
  stream.name = '高山冰雪融水'
  group.add(stream)

  function refresh(_s: Scenario) {
    const source = headwater(basin)
    stream.position.y = source
    const crest = iceSection(14.5), feeder = iceSection(9.8)
    basin.anchors.snow = [crest.axis + 1.46, source + crest.grade + .99, EXTENT.back - 14.5]
    basin.anchors.meltwater = [feeder.west, source + feeder.grade + .13, EXTENT.back - 9.8]
    basin.anchors.spring = [-8.12, source + .12, EXTENT.back]
  }
  function update(dt: number, intensity: number) {
    rate.value = clamp(intensity)
    stream.visible = rate.value > 0
    if (stream.visible) clock.value += dt * (.68 + rate.value * 1.58)
  }
  function dispose() {
    stream.geometry.dispose()
    material.dispose()
    group.clear()
  }
  return { group, refresh, update, dispose }
}
