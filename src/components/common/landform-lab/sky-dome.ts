import * as THREE from 'three'
import { createSkyCloudTexture } from './sky-clouds'

interface SkyOptions {
  uniforms?: Record<string, THREE.IUniform>
  toneMapped?: boolean
  depthTest?: boolean
}

/**
 * 课件只依赖自己声明的着色器参数。生产 Three r180 的 Sky 不含 r184
 * 的云量和日盘开关，两版的片元源码也不同，不能靠替换内置源码来绘制云层。
 * 去掉相机平移，让主视角、海面反射和冰川环境贴图使用同一片天空。
 */
export function createCloudDome(sun: THREE.Vector3, fragmentShader: string, options: SkyOptions = {}) {
  const clouds = createSkyCloudTexture()
  const geometry = new THREE.SphereGeometry(1, 32, 16)
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: options.depthTest ?? true,
    toneMapped: options.toneMapped ?? true,
    uniforms: {
      ...options.uniforms,
      cloudMap: { value: clouds },
      sunDirection: { value: sun.clone().normalize() },
    },
    vertexShader: /* glsl */`
      varying vec3 skyDirection;
      void main() {
        skyDirection = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 skyDirection;
      uniform sampler2D cloudMap;
      uniform vec3 sunDirection;
      ${fragmentShader}
    `,
  })
  const object = new THREE.Mesh(geometry, material)
  object.frustumCulled = false
  object.renderOrder = -900
  return {
    object,
    dispose() {
      clouds.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}

/** 沙丘和风蚀课件共用干旱区的天空配色。 */
export function createSandSky(sun: THREE.Vector3) {
  const dome = createCloudDome(sun, /* glsl */`
    void main() {
      vec3 direction = normalize(skyDirection);
      float el = clamp(direction.y, 0., 1.);
      vec3 sky = mix(vec3(.39,.42,.41), vec3(.035,.11,.19), pow(el,.46));
      vec2 p = direction.xz / (max(.01,el)+.18)*.10;
      float c = texture2D(cloudMap, p*vec2(.55,2.1)+vec2(.4,.1)).r;
      float veil = smoothstep(.58,.76,c)*smoothstep(.02,.23,el)*.35;
      float mu = max(0.,dot(direction,sunDirection));
      sky = mix(sky,vec3(.61,.64,.62),veil) + vec3(.20,.12,.05)*pow(mu,18.);
      float disc = smoothstep(.9999567,.9999767,mu)*.00004;
      gl_FragColor = vec4(sky+vec3(2.8,2.35,1.65)*disc,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `)
  return { root: dome.object, dispose: dome.dispose }
}
