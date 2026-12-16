import * as THREE from 'three'
import { createCloudDome } from '@/components/common/landform-lab/sky-dome'

/** Daylight sky shared by the view and planar sea reflection, without an environment map. */
export function createCoastalSky(sun: THREE.Vector3) {
  return createCloudDome(sun, /* glsl */`
      uniform vec3 horizon,upperSky,cloudLight,cloudShade,sunHaze;
      void main(){
        vec3 d=normalize(skyDirection);
        float elevation=max(0.,d.y);
        float blue=smoothstep(0.,.58,elevation);
        vec3 color=mix(horizon,upperSky,pow(blue,.65));
        float towardSun=max(0.,dot(normalize(d.xz+vec2(.0001)),normalize(sunDirection.xz)));
        color=mix(color,sunHaze,pow(towardSun,5.)*(1.-smoothstep(.0,.22,elevation))*.32);
        vec2 uv=d.xz/(elevation+.30)*vec2(.46,.82)+vec2(.23,.41);
        float broad=texture2D(cloudMap,uv).r;
        float detail=texture2D(cloudMap,uv*2.7+vec2(.13,.27)).r;
        float density=smoothstep(.46,.69,broad*.80+detail*.20)*smoothstep(.025,.20,elevation);
        vec3 cloudColor=mix(cloudShade,cloudLight,.66+.34*smoothstep(.4,.7,broad));
        color=mix(color,cloudColor,density*.85);
        float sunDot=max(0.,dot(d,sunDirection));
        color=mix(color,cloudLight,pow(sunDot,28.)*.20);
        color=mix(color,vec3(1.,.94,.79),smoothstep(.99990,.99997,sunDot));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }
  `, {
    depthTest: false,
    toneMapped: false,
    uniforms: {
      horizon: { value: new THREE.Color('#c8dfe6') }, upperSky: { value: new THREE.Color('#65acd4') },
      cloudLight: { value: new THREE.Color('#fff3df') }, cloudShade: { value: new THREE.Color('#c6dce9') },
      sunHaze: { value: new THREE.Color('#eee1c5') },
    },
  })
}
