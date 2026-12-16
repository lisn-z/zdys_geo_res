import * as THREE from 'three'

// 与海陆风的天空穹顶使用相同的分层思路。线性空间内限制亮度，
// 让相机及 Water 的反射相机在近水平视角下都保留天空的蓝色。
export const horizon = 0x8db7ca
export const distantSea = 0x719fb4
export function createSky() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      horizon: { value: new THREE.Color(horizon) },
      sea: { value: new THREE.Color(distantSea) },
      middle: { value: new THREE.Color(0x326f9c) },
      zenith: { value: new THREE.Color(0x10446f) },
      time: { value: 0 },
    },
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        // 从投影还原视线，远处薄云不会随球面三角网出现折痕。
        vec2 focal = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
        vDirection = vec3((position.xy + projectionMatrix[2].xy) / focal, -1.) * mat3(viewMatrix);
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDirection;
      uniform vec3 horizon, middle, zenith, sea;
      uniform float time;
      float hash21(vec2 p) {
        return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453);
      }
      float noise2d(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),
          mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.)),f.x),f.y);
      }
      float clouds(vec2 p) {
        float density=0., amplitude=.5;
        for (int i=0;i<5;i++) {
          density+=noise2d(p)*amplitude;
          p=p*2.03+vec2(11.7,7.9);
          amplitude*=.5;
        }
        return density;
      }
      void main() {
        vec3 ray = normalize(vDirection);
        float h = clamp(ray.y,0.,1.);
        vec3 color = mix(horizon,middle,pow(smoothstep(0.,.37,h),.65));
        color = mix(color,zenith,smoothstep(.32,1.,h));
        // Direction-based coordinates also keep clouds continuous through a 360° rotation.
        vec2 uv = ray.xz / (h + .09) * vec2(.62,.85);
        float mist = clouds(uv + vec2(time*.004,0.));
        float wisp = clouds(uv*2.8 - vec2(time*.006,1.));
        float veil = smoothstep(.49,.79,mist*.76+wisp*.30)
                   * smoothstep(.012,.16,h)*(1.-smoothstep(.55,.86,h));
        color = mix(color,vec3(.56,.70,.78),veil*.28);
        // 天空半球在海面网格以外继续绘制远海，分界固定在世界水平方向。
        float feather = max(0.0006, fwidth(ray.y) * 1.25);
        color = mix(sea, color, smoothstep(-feather, feather, ray.y));
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  sky.frustumCulled = false
  sky.renderOrder = 1
  return sky
}
