import * as THREE from 'three'
import { createCloudDome } from '@/components/common/landform-lab/sky-dome'

/** A camera-centred alpine sky. Sky and reflection capture use the same dome. */
export function createGlacialSky(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
  const disc = { value: 0 }
  const sky = createCloudDome(sun, /* glsl */`
    uniform float discStrength;
    float cloudNoise(vec2 p) { return texture2D(cloudMap,p*.25).r; }
    void main() {
      vec3 direction = normalize(skyDirection);
      float elevation=clamp(direction.y,0.,1.);
      vec3 marine=mix(vec3(.35,.37,.40),vec3(.025,.10,.23),pow(elevation,.48));
      // A thin layer of warm haze at the horizon, independent of Sky.js.
      marine=mix(marine,vec3(.56,.59,.63),.04*(1.-elevation));
      vec2 cloudP=direction.xz/(max(.02,direction.y)+.14)*2.1+vec2(.17,1.9);
      vec2 warp=vec2(cloudNoise(cloudP*.37),cloudNoise(cloudP*.37+7.3));
      float shape=cloudNoise(cloudP+warp*1.5);
      float detail=cloudNoise(cloudP*3.1+warp*.7);
      float body=smoothstep(.43,.68,shape*.82+detail*.18);
      float veil=smoothstep(.42,.66,cloudNoise(cloudP*.52+vec2(17.,9.)))*.12;
      float fade=smoothstep(.015,.12,elevation);
      float lightSample=cloudNoise(cloudP+warp*1.5+normalize(sunDirection.xz+vec2(.00001))*.12);
      float silver=clamp((shape-lightSample)*6.+.55,.15,1.);
      vec3 cloud=mix(vec3(.27,.34,.43),vec3(.87,.84,.76),silver);
      marine=mix(marine,cloud,clamp(body*.76+veil,0.,.94)*fade);
      float glow=pow(max(0.,dot(direction,sunDirection)),38.);
      marine+=vec3(.22,.14,.065)*glow*(1.-body*.7);
      float disc = smoothstep(.9999567,.9999767,dot(direction,sunDirection))*discStrength;
      gl_FragColor=vec4(marine+vec3(2.5)*disc,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `, { uniforms: { discStrength: disc } })

  // Capture diffuse illumination without a sharp sun in the reflections.
  const capture = new THREE.Scene()
  capture.add(sky.object)
  const pmrem = new THREE.PMREMGenerator(renderer)
  try {
    const target = pmrem.fromScene(capture, .025, .1, 20000)
    return {
      object: sky.object,
      environment: target.texture,
      dispose() {
        target.dispose()
        sky.dispose()
      },
    }
  } catch (error) {
    sky.dispose()
    throw error
  } finally {
    capture.clear()
    disc.value = .000035
    pmrem.dispose()
  }
}
