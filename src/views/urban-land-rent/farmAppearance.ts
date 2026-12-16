import * as THREE from 'three'

export const FARM_PALETTE = [0x697d43, 0x82904c, 0x929858, 0x667b4b, 0xa19460, 0x948363, 0x78864b, 0xaa9a70, 0x7f7959]

interface FarmAppearanceOptions {
  onTextureReady?: () => void
  loadTextures?: boolean
}

/** Shared cultivation and earthen-building finishes for both city models.
 * The returned appearance owns its materials and textures; dispose it once.
 */
export function createFarmAppearance({ onTextureReady = () => {}, loadTextures = true }: FarmAppearanceOptions = {}) {
  const textures: THREE.Texture[] = []
  let disposed = false
  const loadTexture = (url: string) => {
    if (!loadTextures || typeof document === 'undefined') return null
    const texture = new THREE.TextureLoader().load(url, () => { if (!disposed) onTextureReady() })
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.anisotropy = 8
    textures.push(texture)
    return texture
  }
  const grassTexture = loadTexture('/geo-resources-folder/images/karst-evolution/forest.png')
  const soilTexture = loadTexture('/geo-resources-folder/images/urban-land-rent/concrete-diffuse.jpg')
  const fieldMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .98 })
  fieldMaterial.onBeforeCompile = shader => {
    shader.uniforms.farmGround = { value: grassTexture }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFarmPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarmPosition = uv;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFarmPosition;\nuniform sampler2D farmGround;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rowCoordinate = vFarmPosition.x / 1.15;
        float footprint = max(fwidth(rowCoordinate), 0.001);
        float furrow = 1.0 - smoothstep(0.105 - footprint, 0.105 + footprint, abs(fract(rowCoordinate) - 0.5));
        float resolved = 1.0 - smoothstep(0.25, 0.65, footprint);
        float soilVariation = sin(vFarmPosition.x * 0.15 + sin(vFarmPosition.y * 0.11)) * 0.025;
        float grain = dot(texture2D(farmGround, vFarmPosition / 8.0).rgb, vec3(.299,.587,.114));
        diffuseColor.rgb *= (1.0 + (furrow - 0.21) * 0.22 * resolved + soilVariation) * (.86 + grain * .36);
      `)
  }
  fieldMaterial.customProgramCacheKey = () => 'agriculture-filtered-furrows-texture-v2'

  const soilMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .88 })
  soilMaterial.onBeforeCompile = shader => {
    shader.uniforms.farmSoil = { value: soilTexture }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFarmSolid;')
      .replace('#include <project_vertex>', `
        vec4 farmWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          farmWorld = instanceMatrix * farmWorld;
        #endif
        vFarmSolid = (modelMatrix * farmWorld).xyz;
        #include <project_vertex>
      `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFarmSolid;\nuniform sampler2D farmSoil;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 farmGrain = texture2D(farmSoil, vec2(vFarmSolid.x + vFarmSolid.y * .7, vFarmSolid.z + vFarmSolid.y * .4) / 7.0).rgb;
        diffuseColor.rgb *= .88 + dot(farmGrain,vec3(.299,.587,.114)) * .3;
      `)
  }
  soilMaterial.customProgramCacheKey = () => 'agriculture-soil-and-farm-material-v1'

  return { fieldMaterial, soilMaterial, dispose() {
    if (disposed) return
    disposed = true
    fieldMaterial.dispose()
    soilMaterial.dispose()
    textures.forEach(texture => texture.dispose())
  } }
}
