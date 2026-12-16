import * as THREE from 'three'
import { hash } from '@/components/common/landform-lab/math'
import { caveSize, pitCollapse } from './model'
import { conduitX, waterSection } from './conduit'
import { pitBankWidth, samplePitBed } from './pit-bed'
import type { State } from '@/components/common/landform-lab/types'

function gravelBank(side: number, geometry: THREE.BufferGeometry, material: THREE.Material) {
   const mesh = new THREE.InstancedMesh(geometry, material, 192), dummy = new THREE.Object3D()
   const color = new THREE.Color()
   let seed = side > 0 ? 177 : 451
   const random = () => hash(++seed)
   let count = 0
   for (let patch = 0; patch < 24; patch++) {
      const center = 33 + random() * 92
      for (let j = 0; j < 8; j++) {
         const x = center + 3.5 * (random() - random()), width = pitBankWidth(x, side)
         const z = side * (width + .16 + random() ** 2 * 2.3), r = .11 + .41 * random() ** 2
         if (Math.abs(z) + r * 1.4 > 10.8) continue
         dummy.position.set(x, samplePitBed(x, z) - r * .12, z)
         dummy.rotation.set(.24 * random(), random() * Math.PI, .20 * random())
         dummy.scale.set(r * (.95 + .44 * random()), r * (.44 + .37 * random()), r * .8)
         dummy.updateMatrix(); mesh.setMatrixAt(count, dummy.matrix)
         color.setHSL(.08 + random() * .05, .1 + random() * .15, .22 + random() * .32, THREE.SRGBColorSpace)
         mesh.setColorAt(count++, color)
      }
   }
   mesh.count = count; mesh.receiveShadow = true; mesh.name = 'Deposited bank gravel'
   return mesh
}

/** Both sides of the underground stream are visible through an open pit.
 * Only the cutaway has a vertical cross-section of the water column. */
export function createCaveWater(material: THREE.MeshStandardMaterial) {
   const root = new THREE.Group(), surfaceG = new THREE.BufferGeometry(), frontG = new THREE.BufferGeometry(), sectionG = new THREE.BufferGeometry()
   const sectionM = new THREE.MeshBasicMaterial({ color: '#4d9ba7', transparent: true, opacity: .36, depthWrite: false, side: THREE.DoubleSide })
   const clock = { value: 0 }, runoff = { value: 0 }, water = material.clone()
   water.customProgramCacheKey = () => 'karst-waterline-v1'
   water.onBeforeCompile = shader => {
      shader.uniforms.caveTime = clock; shader.uniforms.caveRunoff = runoff
      shader.vertexShader = 'varying vec3 waterAt;\n' + shader.vertexShader.replace('#include <begin_vertex>',
         '#include <begin_vertex>\nwaterAt=vec3((modelMatrix*vec4(position,1.)).xz,uv.x);')
      shader.fragmentShader = 'varying vec3 waterAt;uniform float caveTime;uniform float caveRunoff;\n' + shader.fragmentShader
         .replace('#include <color_fragment>', `#include <color_fragment>
    float longitudinal=waterAt.x-caveTime*1.38;
    float ripple=sin(longitudinal*2.7+sin(waterAt.y*1.31+longitudinal*.41)*1.8);
    float crosswave=sin(waterAt.x*4.4+waterAt.y*5.8-caveTime*3.6+1.6*ripple);
    float shallow=1.-waterAt.z*waterAt.z;
    float depth=smoothstep(.015,.83,shallow+.04*ripple+.028*crosswave);
    vec3 tint=mix(vec3(.15,.25,.18),vec3(.013,.083,.092),depth);
    diffuseColor.rgb=tint*(1.+.072*ripple+.045*crosswave)
     +vec3(.075,.103,.106)*pow(max(0.,.56*ripple+.44*crosswave),8.)*(.5+caveRunoff);
    diffuseColor.a*=smoothstep(0.,.086,shallow)*(.75+.25*depth);`)
         .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    normal=normalize(normal+vec3(.043*ripple,0.,.034*crosswave)*(.78+.38*caveRunoff));`)
   }
   const surface = new THREE.Mesh(surfaceG, water), front = new THREE.Mesh(frontG, water), section = new THREE.Mesh(sectionG, sectionM)
   front.scale.z = -1; root.name = 'Groundwater'; root.add(surface, front, section)
   const pebble = new THREE.IcosahedronGeometry(1, 0), rock = new THREE.MeshStandardMaterial({ roughness: .92 })
   const left = gravelBank(-1, pebble, rock), right = gravelBank(1, pebble, rock)
   root.add(left, right)
   const ix: number[] = [], uv: number[] = []
   for (let i = 0; i < conduitX.length; i++) {
      uv.push(0, i / 9, 1, i / 9)
      if (i + 1 < conduitX.length) { const k = i * 2; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
   }
   const surfaces = [surfaceG, frontG, sectionG]
   for (const g of surfaces) {
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(conduitX.length * 6), 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix)
   }
   let last = ''
   const banks = conduitX.map(x => x >= 24 && x <= 136 ? [pitBankWidth(x, -1), pitBankWidth(x, 1)] as const : null)
   function tick(t: number, rain: boolean) { clock.value = t; runoff.value = Number(rain) }
   function update(s: State) {
      const size = caveSize(s.progress, s.conditions)
      root.visible = size > .035; section.visible = s.section; front.visible = !s.section
      if (!root.visible) return
      const open = pitCollapse(s.progress, s.conditions) > 0
      left.visible = open; right.visible = open && !s.section
      const key = open ? 'pit' : JSON.stringify([s.progress, s.conditions]); if (key === last) return
      last = key
      const top = surfaceG.getAttribute('position'), far = frontG.getAttribute('position'), face = sectionG.getAttribute('position')
      for (let i = 0; i < conduitX.length; i++) {
         const x = conduitX[i]!, { floor, level, width } = waterSection(x, size, s)
         const bank = open ? banks[i] : null
         top.setXYZ(i * 2, x, level, 0); top.setXYZ(i * 2 + 1, x, level, -(bank?.[0] ?? width))
         far.setXYZ(i * 2, x, level, 0); far.setXYZ(i * 2 + 1, x, level, -(bank?.[1] ?? width))
         face.setXYZ(i * 2, x, floor, .10); face.setXYZ(i * 2 + 1, x, level, .10)
      }
      for (const g of surfaces) { g.getAttribute('position').needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere() }
   }
   return {
      root, update, tick, dispose() {
         left.dispose(); right.dispose(); pebble.dispose(); rock.dispose()
         surfaceG.dispose(); frontG.dispose(); sectionG.dispose(); sectionM.dispose(); water.dispose()
      }
   }
}
