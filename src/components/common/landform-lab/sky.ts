import * as THREE from 'three'
import { createSkyCloudTexture } from './sky-clouds'
/** Analytic daylight gradient and locally generated cloud density. No HDR/environment map. */
export function createDesertSky(sun: THREE.Vector3, lush = false, painted = false) {
  const cloud = createSkyCloudTexture(), geometry = new THREE.SphereGeometry(1, 32, 16)
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, toneMapped: false,
    uniforms: { cutaway: { value: false }, cloudMap: { value: cloud }, sunDirection: { value: sun.clone().normalize() }, horizon: { value: new THREE.Color(painted ? '#bae6ee' : lush ? '#e5c89d' : '#e8c696') }, upperSky: { value: new THREE.Color(painted ? '#2c96de' : '#83b1ca') }, cloudLight: { value: new THREE.Color(painted ? '#fff9df' : '#f5e8d5') }, cloudShade: { value: new THREE.Color(painted ? '#afcedf' : '#cbd9df') } },
    vertexShader: 'varying vec3 skyDirection;void main(){skyDirection=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}',
    fragmentShader: [
      'uniform bool cutaway;uniform sampler2D cloudMap;uniform vec3 sunDirection,horizon,upperSky,cloudLight,cloudShade;varying vec3 skyDirection;',
      'void main(){vec3 d=normalize(skyDirection);float e=max(0.,d.y);float blue=smoothstep(-.02,.42,e);vec3 color=mix(horizon,upperSky,pow(blue,.75));',
      'vec2 uv=d.xz/(e+.30)*vec2(.46,.82)+vec2(.23,.41);float broad=texture2D(cloudMap,uv).r,detail=texture2D(cloudMap,uv*2.7+vec2(.13,.27)).r;',
      painted ?
        'float cloudShape=broad*.8+detail*.2;float density=smoothstep(.497,.531,cloudShape)*smoothstep(.004,.086,e);vec3 cloudColor=mix(cloudShade,cloudLight,.19+.75*smoothstep(.54,.567,cloudShape+e*.15));color=mix(color,cloudColor,density*.93);' :
        'float density=smoothstep(.43,.67,broad*.80+detail*.20)*smoothstep(.035,.22,e);vec3 cloudColor=mix(cloudShade,cloudLight,.68+.32*smoothstep(.4,.7,broad));color=mix(color,cloudColor,density*.76);',
      'float glow=pow(max(0.,dot(d,sunDirection)),20.);color=mix(color,cloudLight,glow*.18);float disk=smoothstep(.99990,.99997,dot(d,sunDirection));color=mix(color,vec3(1.,.91,.66),disk);',
      'if(cutaway){vec3 viewRay=mat3(viewMatrix)*d;float rim=clamp(length((viewRay.xy-vec2(0.,.09))*vec2(1.36,1.85)),0.,1.);color=mix(vec3(.012,.032,.057),vec3(.112,.244,.268),1.-smoothstep(.06,1.,rim));}',
      'gl_FragColor=vec4(color,1.);',
      '#include <colorspace_fragment>',
      '}'].join('\n').replace('-.02,.42', painted ? '-.014,.258' : '-.02,.42')
  });
  const dome = new THREE.Mesh(geometry, material); dome.frustumCulled = false; dome.renderOrder = -900
  return { root: dome, setCutaway(value: boolean) { material.uniforms.cutaway!.value = value }, dispose() { cloud.dispose(); geometry.dispose(); material.dispose() } }
}
