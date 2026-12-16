import * as THREE from 'three'
import { Water } from 'three/addons/objects/Water.js'
import { distantSea } from './sky'

// 与海陆风课件共用水面法线。河道也采样这张纹理，不再打包第二份。
export function loadNormalMap(renderer: THREE.WebGLRenderer) {
  const normal = new THREE.TextureLoader().load('/geo-resources-folder/images/waternormals.jpg')
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping
  normal.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8)
  return normal
}

export function createBayWater(geometry: THREE.BufferGeometry, normal: THREE.Texture, sun: THREE.Vector3) {
  const water = new Water(geometry, {
    textureWidth: 1024,
    textureHeight: 1024,
    waterNormals: normal,
    sunDirection: sun,
    sunColor: 0xffffff,
    waterColor: new THREE.Color(0x0b6680),
    distortionScale: 3.45,
    fog: false,
  })
  water.rotation.x = -Math.PI / 2
  water.renderOrder = 2
  const material = water.material
  const uniforms = material.uniforms
  material.transparent = true
  uniforms.size!.value = 10
  uniforms.bayLevel = { value: 0 }
  uniforms.shallows = { value: new THREE.Color(0x40ccb6) }
  uniforms.farSea = { value: new THREE.Color(distantSea) }

  // 保留 Water 的镜面反射、微波法线和太阳高光。海床深度随海区开合更新。
  material.vertexShader =
    `
    attribute float bedDepth;
    uniform float bayLevel;
    varying float vBayDepth;
  ` +
    material.vertexShader.replace(
      'mirrorCoord = modelMatrix * vec4( position, 1.0 );',
      'vBayDepth = max(0.0, bedDepth + bayLevel);\n $&',
    )
  material.fragmentShader =
    `
    varying float vBayDepth;
    uniform vec3 shallows, farSea;
  ` +
    material.fragmentShader
      .replace(
        'vec3 outgoingLight = albedo;',
        `
    float deep = smoothstep(0.0, 2.25, vBayDepth);
    vec3 body = mix(shallows, waterColor, deep);
    float ripple = dot(surfaceNormal, sunDirection);
    vec3 light = body * (0.68 + 0.45 * ripple) * (0.78 + 0.22 * getShadowMask());
    vec3 reflection = reflectionSample / (1.0 + reflectionSample * 0.45);
    vec3 outgoingLight = mix(light, reflection, 0.045 + reflectance * 0.58)
                       + specularLight * 0.23 + min(albedo, vec3(0.55)) * 0.04;
  `,
      )
      .replace(
        '#include <fog_fragment>',
        `
    // 水面自身的空气透视。远处波纹渐弱，保留海天之间的明度差。
    float slope = max(eyeDirection.y, 0.0);
    float horizonFade = 1.0 - smoothstep(0.002, 0.046, slope);
    float aerial = 1.0 - exp(-max(0.0, distance - 48.0) * 0.0058);
    float haze = mix(aerial, 1.0, horizonFade);
    vec3 farTint = linearToOutputTexel(vec4(farSea, 1.0)).rgb;
    farTint -= vec3(.126, .092, .074) * smoothstep(0.002, 0.080, slope);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, farTint, haze);
  `,
      )

  // 固定视角下缓存倒影，保留水面每帧的波动，避免山体和体积云重复绘制。
  const renderReflection = water.onBeforeRender
  const lastView = new THREE.Matrix4()
  const lastProjection = new THREE.Matrix4()
  let lastReflection = -Infinity
  let dirty = true
  water.onBeforeRender = function (...args) {
    const camera = args[2]
    const now = performance.now()
    if (
      !dirty &&
      now - lastReflection < 550 &&
      lastView.equals(camera.matrixWorld) &&
      lastProjection.equals(camera.projectionMatrix)
    )
      return
    lastView.copy(camera.matrixWorld)
    lastProjection.copy(camera.projectionMatrix)
    lastReflection = now
    dirty = false
    renderReflection.apply(this, args)
  }
  return {
    water,
    update(seconds: number, level: number, section: boolean, changed: boolean) {
      dirty ||= changed || uniforms.bayLevel!.value !== level
      water.position.y = level + 0.025
      uniforms.time!.value = seconds * 0.55
      uniforms.bayLevel!.value = level
      uniforms.alpha!.value = section ? 0.78 : 1
    },
    dispose() {
      const mirror = uniforms.mirrorSampler!.value as THREE.Texture
      mirror.renderTarget?.dispose()
    },
  }
}
