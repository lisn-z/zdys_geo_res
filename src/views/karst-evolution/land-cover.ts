import * as THREE from 'three'
import { hash } from '@/components/common/landform-lab/math'

export type GroundPoint = [number, number]
export type CropPlot = { corners: GroundPoint[]; seed: number }
export type Lane = { points: GroundPoint[]; width: number }

/** A land-use data mask colours the actual terrain. No second ground surface is drawn. */
export function createLandCover(material: THREE.MeshStandardMaterial, plots: CropPlot[], lanes: Lane[]) {
  const bounds = new THREE.Vector4(-650, -1350, 5100, 3250), width = 2048, height = 1306, data = new Uint8Array(width * height * 4)
  const palette = ['#7c973e', '#9eab4b', '#b5aa55', '#567e42', '#829956', '#a8ac6b', '#6a8c4a'].map(c => new THREE.Color(c))
  const px = (x: number) => (x - bounds.x) / bounds.z * width, pz = (z: number) => (z - bounds.y) / bounds.w * height
  function paint(i: number, j: number, color: THREE.Color, alpha: number) { if (i < 0 || i >= width || j < 0 || j >= height) return; const k = (j * width + i) * 4; data[k] = Math.round(color.r * 255); data[k + 1] = Math.round(color.g * 255); data[k + 2] = Math.round(color.b * 255); data[k + 3] = alpha }
  for (const plot of plots) {
    const cx = plot.corners.reduce((v, p) => v + p[0], 0) / 4, cz = plot.corners.reduce((v, p) => v + p[1], 0) / 4
    const ring = plot.corners.map(([x, z]) => [px(cx + (x - cx) * .945), pz(cz + (z - cz) * .945)] as GroundPoint)
    const color = palette[Math.floor(hash(plot.seed + 39) * palette.length)]!.clone().multiplyScalar(.95 + hash(plot.seed + 7) * .09)
    const minX = Math.max(0, Math.floor(Math.min(...ring.map(p => p[0])))), maxX = Math.min(width - 1, Math.ceil(Math.max(...ring.map(p => p[0])))), minZ = Math.max(0, Math.floor(Math.min(...ring.map(p => p[1])))), maxZ = Math.min(height - 1, Math.ceil(Math.max(...ring.map(p => p[1]))))
    for (let j = minZ; j <= maxZ; j++)for (let i = minX; i <= maxX; i++) { let inside = false; for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) { const u = ring[a]!, v = ring[b]!; if ((u[1] > j + .5) !== (v[1] > j + .5) && i + .5 < (v[0] - u[0]) * (j + .5 - u[1]) / (v[1] - u[1]) + u[0]) inside = !inside } if (inside) paint(i, j, color, 255) }
  }
  const roadColor = new THREE.Color('#a49b77')
  for (const lane of lanes) for (let n = 1; n < lane.points.length; n++) {
    const a = lane.points[n - 1]!, b = lane.points[n]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), count = Math.ceil(len / .8)
    for (let k = 0; k <= count; k++) { const x = a[0] + dx * k / count, z = a[1] + dz * k / count, r = lane.width; for (let j = Math.floor(pz(z - r)); j <= Math.ceil(pz(z + r)); j++)for (let i = Math.floor(px(x - r)); i <= Math.ceil(px(x + r)); i++) { const xx = bounds.x + (i + .5) / width * bounds.z, zz = bounds.y + (j + .5) / height * bounds.w; if (Math.hypot(xx - x, zz - z) <= r) paint(i, j, roadColor, 128) } }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat); texture.magFilter = texture.minFilter = THREE.LinearFilter; texture.generateMipmaps = false; texture.needsUpdate = true
  const alpha = { value: 0 }, compile = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer); shader.uniforms.landCover = { value: texture }; shader.uniforms.landBounds = { value: bounds }; shader.uniforms.landOpacity = alpha
    shader.fragmentShader = 'uniform sampler2D landCover;uniform vec4 landBounds;uniform float landOpacity;\n' + shader.fragmentShader.replace('#include <alphamap_fragment>', [
      'vec2 landUV=(labWorld.xz-landBounds.xy)/landBounds.zw;',
      'vec4 crop=texture2D(landCover,clamp(landUV,0.,1.));',
      'float landInside=step(0.,landUV.x)*step(0.,landUV.y)*step(landUV.x,1.)*step(landUV.y,1.);',
      'float cropWeight=landOpacity*landInside*smoothstep(.08,.42,crop.a)*smoothstep(.68,.92,labSurfaceNormal.y);',
      'float cropRows=.94+.06*sin(labWorld.x*1.15+sin(labWorld.z*.015));',
      'float cropDetail=.96+.04*sin(labWorld.x*17.+labWorld.z*11.)*sin(labWorld.z*23.);',
      'vec3 cropColor=crop.rgb*cropDetail*mix(1.,cropRows,smoothstep(.7,.9,crop.a));',
      'diffuseColor.rgb=mix(diffuseColor.rgb,cropColor,cropWeight);',
      'grain=mix(grain,.5+(cropRows-.94)*.08,cropWeight);',
      '#include <alphamap_fragment>'
    ].join('\n'))
  }; material.customProgramCacheKey = () => key + '-integrated-land-use'; material.needsUpdate = true
  return { setOpacity(value: number) { alpha.value = value }, sample(x: number, z: number) { const i = Math.floor(px(x)), j = Math.floor(pz(z)); return i < 0 || i >= width || j < 0 || j >= height ? 0 : data[(j * width + i) * 4 + 3]! }, dispose() { texture.dispose() } }
}
