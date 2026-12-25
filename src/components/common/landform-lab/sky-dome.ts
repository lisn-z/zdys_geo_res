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

/** 远山和低空用相同的地平线颜色，避免拉远时出现一条亮边。 */
export function createMountainSky(sun: THREE.Vector3, horizon: THREE.Color, winter = false) {
  const dome = createCloudDome(sun, /* glsl */`
    uniform vec3 horizon,zenith,shadow;
    void main(){
      vec3 ray=normalize(skyDirection);
      float h=max(ray.y,0.);
      float mu=max(0.,dot(ray,sunDirection));
      vec3 day=mix(horizon,zenith,1.-exp(-18.*h));
      day.g+=.10*(1.-exp(-35.*h))*exp(-4.*h);
      day+=vec3(.22,.13,.052)*pow(mu,7.);
      // 高空薄云与积云分层。球面投影不依赖视口，绕山转一圈也没有经线接缝。
      vec2 uv=1.05*ray.xz/(1.+1.83*h)+vec2(.28,.35);
      float cirrus=texture2D(cloudMap,ray.xz*vec2(.21,.87)/(h+.24)).r;
      day=mix(day,vec3(.93,.97,1.),smoothstep(.55,.72,cirrus)*smoothstep(.01,.14,h)*.34);
      float broad=texture2D(cloudMap,uv).r;
      float detail=texture2D(cloudMap,uv*3.35+vec2(.57,.45)).r;
      float shape=.70*broad+.30*detail-.085*smoothstep(.18,.6,h);
      float cloud=smoothstep(.502,.515,shape)*smoothstep(.005,.043,h);
      // 以云顶和向光侧的密度差形成分级的高光、暖色镶边和蓝紫色云底。
      vec2 inward=uv-vec2(.28,.35);
      float above=texture2D(cloudMap,uv-.037*inward+.018*sunDirection.xz).r;
      float light=broad-above+.18*(detail-.5)+min(h,.26)*.4;
      vec3 shade=mix(shadow,vec3(.79,.87,1.),smoothstep(-.018,.015,light));
      shade=mix(shade,vec3(1.,.986,.92),smoothstep(.053,.079,light));
      float rim=(1.-smoothstep(.516,.54,shape))*smoothstep(.0,.085,light);
      day=mix(day,mix(shade,vec3(1.,.9,.66),rim),cloud);
      day+=vec3(1.,.76,.4)*(.35*pow(mu,49.)+.9*smoothstep(.99967,.99995,mu));
      gl_FragColor=vec4(day,1.);
      #include <colorspace_fragment>
    }
  `, {toneMapped:false,uniforms:{
    horizon:{value:horizon},
    zenith:{value:new THREE.Color(winter?'#3173bc':'#0977dd')},
    shadow:{value:new THREE.Color(winter?'#9db6dc':'#94b9e6')},
  }})
  // 在不透明地表之后画天空，近景和俯视时由深度缓冲跳过绝大多数像素。
  dome.object.renderOrder=900
  return dome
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
