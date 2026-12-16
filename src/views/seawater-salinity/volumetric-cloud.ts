import * as THREE from 'three'

/** A procedural volume, with no image, sprite or stacked sphere geometry. */
export function createVolumetricCloud() {
  const inverseWorld = new THREE.Matrix4()
  const cameraWorld = new THREE.Vector3()
  const uniforms = {
    uCameraLocal: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    uRain: { value: 0.1 },
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vLocalPosition;
      void main() {
        vLocalPosition = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vLocalPosition;
      uniform vec3 uCameraLocal;
      uniform float uTime;
      uniform float uRain;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 p) {
        vec3 cell = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float lower = mix(
          mix(hash31(cell), hash31(cell + vec3(1.0, 0.0, 0.0)), f.x),
          mix(hash31(cell + vec3(0.0, 1.0, 0.0)), hash31(cell + vec3(1.0, 1.0, 0.0)), f.x), f.y);
        float upper = mix(
          mix(hash31(cell + vec3(0.0, 0.0, 1.0)), hash31(cell + vec3(1.0, 0.0, 1.0)), f.x),
          mix(hash31(cell + vec3(0.0, 1.0, 1.0)), hash31(cell + vec3(1.0, 1.0, 1.0)), f.x), f.y);
        return mix(lower, upper, f.z);
      }

      float fbm(vec3 p) {
        float sum = 0.0;
        float weight = 0.5333;
        for (int octave = 0; octave < 4; octave++) {
          sum += noise3(p) * weight;
          p = p * 2.03 + vec3(7.1, 13.7, 3.9);
          weight *= 0.5;
        }
        return sum;
      }

      float densityAt(vec3 p) {
        // Slowly advected noise changes the boundary itself. No separate lobes
        // or ellipsoid primitives appear in the rendered cloud.
        vec3 drift = vec3(uTime * 0.013, -uTime * 0.002, uTime * 0.006);
        float broad = noise3(p * vec3(5.2, 3.2, 5.8) + vec3(12.0, 5.0, 23.0) + drift);
        float detail = fbm(p * vec3(10.0, 8.0, 9.0) + drift + vec3(3.0, 11.0, 17.0));
        vec2 horizontal = p.xz + vec2(broad - 0.5, detail - 0.5) * 0.12;
        float edge = 1.0 - smoothstep(0.25, 0.49, length(horizontal * vec2(0.95, 1.07)));
        float baseHeight = -0.22 + (broad - 0.5) * 0.12;
        float upperHeight = 0.06 + broad * 0.39;
        float lower = smoothstep(baseHeight - 0.13, baseHeight + 0.06, p.y);
        float upper = 1.0 - smoothstep(upperHeight - 0.13, upperHeight + 0.09, p.y);
        float body = edge * lower * upper;
        float erosion = (detail - 0.48) * 0.70 + (broad - 0.5) * 0.20;
        float d = smoothstep(0.12, 0.64, body + erosion);
        // Fade before every box face, making the bounding geometry invisible.
        vec3 border = vec3(1.0) - smoothstep(vec3(0.41), vec3(0.5), abs(p));
        return d * border.x * border.y * border.z * mix(0.85, 1.35, uRain);
      }

      vec2 intersectBox(vec3 origin, vec3 direction) {
        // Preserve direction signs while avoiding division by a near-zero axis.
        vec3 safeDirection = mix(vec3(-1.0), vec3(1.0), step(vec3(0.0), direction))
          * max(abs(direction), vec3(0.00001));
        vec3 a = (vec3(-0.5) - origin) / safeDirection;
        vec3 b = (vec3(0.5) - origin) / safeDirection;
        vec3 lo = min(a, b);
        vec3 hi = max(a, b);
        return vec2(max(max(lo.x, lo.y), lo.z), min(min(hi.x, hi.y), hi.z));
      }

      void main() {
        vec3 rayDirection = normalize(vLocalPosition - uCameraLocal);
        vec2 hit = intersectBox(uCameraLocal, rayDirection);
        float entry = max(hit.x, 0.0);
        if (hit.y <= entry) discard;
        float stepLength = (hit.y - entry) / 44.0;
        // Stable screen-space dither prevents visible layers at grazing angles.
        float jitter = hash31(vec3(gl_FragCoord.xy, 1.0));
        float distanceAlongRay = entry + stepLength * (0.25 + jitter * 0.5);
        vec3 accumulatedColor = vec3(0.0);
        float accumulatedAlpha = 0.0;
        for (int sampleIndex = 0; sampleIndex < 44; sampleIndex++) {
          vec3 p = uCameraLocal + rayDirection * distanceAlongRay;
          float density = densityAt(p);
          if (density > 0.008) {
            // Approximate a broad overhead light, with denser low layers darker.
            float heightLight = smoothstep(-0.27, 0.34, p.y);
            float shade = mix(0.54, 1.0, heightLight);
            shade *= 1.0 - uRain * (1.0 - heightLight) * 0.24;
            shade *= 1.0 - density * (1.0 - heightLight) * 0.12;
            vec3 cloudColor = mix(vec3(0.40, 0.47, 0.53), vec3(0.88, 0.92, 0.95), heightLight) * shade;
            float sampleAlpha = 1.0 - exp(-density * stepLength * 7.8);
            float contribution = (1.0 - accumulatedAlpha) * sampleAlpha;
            accumulatedColor += cloudColor * contribution;
            accumulatedAlpha += contribution;
          }
          distanceAlongRay += stepLength;
          if (accumulatedAlpha > 0.985) break;
        }
        if (accumulatedAlpha < 0.006) discard;
        vec3 color = accumulatedColor / max(accumulatedAlpha, 0.0001);
        gl_FragColor = vec4(color, accumulatedAlpha * 0.74);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })

  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'ProceduralVolumetricRainCloud'
  mesh.position.set(-5.1, 6.1, -3.6)
  mesh.scale.set(7, 3, 4)
  mesh.renderOrder = 5
  mesh.visible = false
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    inverseWorld.copy(mesh.matrixWorld).invert()
    cameraWorld.setFromMatrixPosition(camera.matrixWorld)
    uniforms.uCameraLocal.value.copy(cameraWorld).applyMatrix4(inverseWorld)
  }

  return {
    mesh,
    update(timeSeconds: number, rainAmount: number) {
      const rain = Number.isFinite(rainAmount) ? Math.max(0, rainAmount) : 0
      mesh.visible = rain > 0
      uniforms.uTime.value = Number.isFinite(timeSeconds) ? timeSeconds : 0
      uniforms.uRain.value = Math.min(1, rain / 20)
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
