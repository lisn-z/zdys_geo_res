import * as THREE from 'three'
import { createCloudDome } from '@/components/common/landform-lab/sky-dome'

/** A camera-centred alpine sky. Sky and reflection capture use the same dome. */
export function createGlacialSky(sun: THREE.Vector3) {
  const sky = createCloudDome(sun, /* glsl */`
    float cloudNoise(vec2 p) { return texture2D(cloudMap,p*.25).r; }
    void main() {
      vec3 direction = normalize(skyDirection);
      float elevation=clamp(direction.y,0.,1.);
      vec3 marine=mix(vec3(.69,.855,.93),vec3(.019,.237,.669),smoothstep(.0,.46,pow(elevation,.69)));
      // A thin layer of warm haze at the horizon, independent of Sky.js.
      marine=mix(marine,vec3(.97,.892,.718),.14*(1.-smoothstep(0.,.17,elevation)));
      vec2 cloudP=direction.xz/(max(.02,direction.y)+.14)*2.1+vec2(.17,1.9);
      vec2 warp=vec2(cloudNoise(cloudP*.37),cloudNoise(cloudP*.37+7.3));
      float shape=cloudNoise(cloudP+warp*1.5);
      float detail=cloudNoise(cloudP*3.1+warp*.7);
      float body=smoothstep(.49,.64,shape*.82+detail*.18);
      float veil=smoothstep(.42,.66,cloudNoise(cloudP*.52+vec2(17.,9.)))*.12;
      float fade=smoothstep(.015,.12,elevation);
      float lightSample=cloudNoise(cloudP+warp*1.5+normalize(sunDirection.xz+vec2(.00001))*.12);
      float silver=clamp((shape-lightSample)*6.+.55,.15,1.);
      vec3 cloud=mix(vec3(.462,.705,.882),vec3(.991,.983,.874),silver);
      marine=mix(marine,cloud,clamp(body*.98+veil,0.,.94)*fade);
      float glow=pow(max(0.,dot(direction,sunDirection)),38.);
      marine+=vec3(.22,.14,.065)*glow*(1.-body*.7);
      float disc = smoothstep(.9999567,.9999767,dot(direction,sunDirection));
      gl_FragColor=vec4(marine+vec3(2.5)*disc,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `)
  sky.object.renderOrder=99
  return sky
}
