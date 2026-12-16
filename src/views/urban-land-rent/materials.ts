import * as THREE from 'three'

/** Analytic sky response and restrained weathering, without environment maps. */
export function enhanceCityMaterials(root: THREE.Object3D, onTextureReady: () => void) {
  const handled = new Set<THREE.Material>()
  const textures: THREE.Texture[] = []
  const loader = new THREE.TextureLoader()
  const concrete = loader.load('/geo-resources-folder/images/urban-land-rent/concrete-diffuse.jpg', onTextureReady)
  const asphalt = loader.load('/geo-resources-folder/images/urban-land-rent/asphalt-diffuse.jpg', onTextureReady)
  for (const texture of [concrete, asphalt]) {
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = 8
    textures.push(texture)
  }
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    for (const material of materials) {
      if (!(material instanceof THREE.MeshStandardMaterial) || handled.has(material)) continue
      handled.add(material)
      const glass = object.name.includes('glass')
      const weathered = object.name.includes('stone') || object.name.includes('metal')
      const ground = object.name.startsWith('Street network')
      const road = object.name.includes('asphalt') || ground
      if (!glass && !weathered && !road) continue
      if (glass) { material.roughness = .22; material.metalness = .25 }
      material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vUrbanPosition;\nvarying vec3 vUrbanNormal;')
        shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
          vec4 urbanPosition = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            urbanPosition = instanceMatrix * urbanPosition;
          #endif
          vUrbanPosition = (modelMatrix * urbanPosition).xyz;
          vUrbanNormal = inverseTransformDirection(transformedNormal, viewMatrix);
          #include <project_vertex>
        `)
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vUrbanPosition;\nvarying vec3 vUrbanNormal;\nuniform sampler2D urbanSurface;')
        if (glass) {
          shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
            vec3 reflectedDirection = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
            vec3 urbanSky = mix(vec3(0.18, 0.24, 0.23), vec3(0.43, 0.67, 0.81), smoothstep(-0.15, 0.7, reflectedDirection.y));
            float softCloud = smoothstep(0.2, 0.8, sin(reflectedDirection.x * 8.0 + reflectedDirection.y * 12.0) * sin(reflectedDirection.z * 11.0 - reflectedDirection.y * 4.0));
            urbanSky = mix(urbanSky, vec3(0.67, 0.75, 0.76), softCloud * 0.19);
            float fresnel = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 4.0);
            outgoingLight = mix(outgoingLight, urbanSky * (0.72 + 0.20 * smoothstep(0.0, 65.0, vUrbanPosition.y)), 0.28 + 0.24 * fresnel);
            #include <opaque_fragment>
          `)
        } else {
          shader.uniforms.urbanSurface = { value: road ? asphalt : concrete }
          shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
            #include <color_fragment>
            vec3 urbanWeights = pow(abs(normalize(vUrbanNormal)), vec3(6.0));
            urbanWeights /= max(0.001, urbanWeights.x + urbanWeights.y + urbanWeights.z);
            vec3 urbanUV = vUrbanPosition / ${road ? '10.0' : '6.0'};
            vec3 urbanGrain = texture2D(urbanSurface, urbanUV.yz).rgb * urbanWeights.x
              + texture2D(urbanSurface, urbanUV.xz).rgb * urbanWeights.y
              + texture2D(urbanSurface, urbanUV.xy).rgb * urbanWeights.z;
            vec2 weatherPhase = vec2(vUrbanPosition.x * 1.7 + vUrbanPosition.z * 0.8,
              vUrbanPosition.y * 2.3 + vUrbanPosition.x * 0.5);
            // Suppress subpixel procedural grain when the camera pulls back.
            // Texture mipmaps filter the photographs; this pattern needs its own filter.
            vec2 weatherFilter = 1.0 - smoothstep(vec2(0.5), vec2(3.0), fwidth(weatherPhase));
            float weather = sin(weatherPhase.x) * sin(weatherPhase.y) * weatherFilter.x * weatherFilter.y;
            float damp = 1.0 - smoothstep(0.0, 2.2, vUrbanPosition.y);
            float urbanMask = ${ground ? '1.0 - smoothstep(0.12, 0.23, dot(diffuseColor.rgb, vec3(0.3333)))' : '1.0'};
            diffuseColor.rgb *= mix(vec3(1.0), (0.76 + urbanGrain * 0.66) * (0.98 + weather * 0.025 - damp * 0.12), urbanMask);
          `)
        }
      }
      material.customProgramCacheKey = () => glass ? 'urban-glass-sky-v2' : ground ? 'urban-ground-v3' : road ? 'urban-asphalt-v3' : 'urban-solid-weather-v3'
      material.needsUpdate = true
    }
  })
  return { dispose() { textures.forEach(texture => texture.dispose()) } }
}
