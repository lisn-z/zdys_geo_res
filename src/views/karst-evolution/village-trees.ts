import * as THREE from 'three'
import { hash } from '@/components/common/landform-lab/math'

export type TreeSite = { x: number; z: number; size: number; seed: number }

/** Trunks, branching limbs and open leaf clusters replace faceted solid crowns. */
export function createVillageTrees(sites: TreeSite[]) {
  const root = new THREE.Group(), limbG = new THREE.CylinderGeometry(.68, 1, 1, 7), leafG = new THREE.PlaneGeometry(1, 1)
  const bark = new THREE.MeshStandardMaterial({ color: '#776a4e', roughness: 1, transparent: true })
  const leaf = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .9, side: THREE.DoubleSide, transparent: true })
  const cutout = 'vec2 cell=fract(treeLeafUV*vec2(3.,3.))*2.-1.;float shape=cell.x*cell.x*1.7+cell.y*cell.y;vec2 outer=(treeLeafUV-.5)*2.;if(shape>1.||dot(outer,outer)>1.15)discard;'
  leaf.onBeforeCompile = sh => { sh.vertexShader = 'varying vec2 treeLeafUV;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntreeLeafUV=uv;'); sh.fragmentShader = 'varying vec2 treeLeafUV;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + cutout + '\ndiffuseColor.rgb*=.86+.14*(1.-abs(cell.x));') }
  leaf.customProgramCacheKey = () => 'village-leaf-clusters'
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  depth.onBeforeCompile = sh => { sh.vertexShader = 'varying vec2 treeLeafUV;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntreeLeafUV=uv;'); sh.fragmentShader = 'varying vec2 treeLeafUV;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + cutout) }
  const perTree = 240, limbs = new THREE.InstancedMesh(limbG, bark, sites.length * 6), leaves = new THREE.InstancedMesh(leafG, leaf, sites.length * perTree), dummy = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), color = new THREE.Color()
  root.add(limbs, leaves); limbs.frustumCulled = leaves.frustumCulled = false; limbs.castShadow = leaves.castShadow = true; limbs.receiveShadow = leaves.receiveShadow = true; leaves.customDepthMaterial = depth
  const previousY = new Float32Array(sites.length); let initialized = false
  function refresh(ground: (x: number, z: number) => number) {
    if (initialized) { sites.forEach((tree, i) => { const y = ground(tree.x, tree.z), dy = y - previousY[i]!; previousY[i] = y; for (let k = 0; k < 6; k++)limbs.instanceMatrix.array[(i * 6 + k) * 16 + 13]! += dy; for (let k = 0; k < perTree; k++)leaves.instanceMatrix.array[(i * perTree + k) * 16 + 13]! += dy }); limbs.instanceMatrix.needsUpdate = leaves.instanceMatrix.needsUpdate = true; return }
    sites.forEach((tree, i) => {
      const y = ground(tree.x, tree.z), r = tree.size, h = r * (2.25 + hash(tree.seed + 81) * .5), lean = (hash(tree.seed + 4) - .5) * r * .20
      previousY[i] = y
      const centers = Array.from({ length: 5 }, (_, j) => { const a = j * 2.4 + tree.seed; return new THREE.Vector3(tree.x + Math.cos(a) * r * .42, y + h * (.64 + .12 * hash(j + tree.seed)), tree.z + Math.sin(a) * r * .42) })
      function branch(a: THREE.Vector3, b: THREE.Vector3, radius: number, k: number) { dir.subVectors(b, a); dummy.position.copy(a).add(b).multiplyScalar(.5); dummy.quaternion.setFromUnitVectors(up, dir.clone().normalize()); dummy.scale.set(radius, dir.length(), radius); dummy.updateMatrix(); limbs.setMatrixAt(i * 6 + k, dummy.matrix) }
      branch(new THREE.Vector3(tree.x, y - .15, tree.z), new THREE.Vector3(tree.x + lean, y + h * .68, tree.z), r * .10, 0)
      centers.forEach((p, j) => branch(new THREE.Vector3(tree.x + lean * .6, y + h * (.35 + j * .045), tree.z), p, r * (.043 - j * .003), j + 1))
      for (let k = 0; k < perTree; k++) {
        const seed = tree.seed * 713 + k * 17, center = centers[k % 5]!, a = hash(seed) * Math.PI * 2, v = hash(seed + 3) * 2 - 1, rr = Math.cbrt(hash(seed + 8)) * r * .63, rad = Math.sqrt(1 - v * v) * rr
        dummy.position.set(center.x + Math.cos(a) * rad, center.y + v * rr * .92, center.z + Math.sin(a) * rad); dummy.rotation.set(hash(seed + 13) * Math.PI, hash(seed + 29) * Math.PI * 2, hash(seed + 41) * Math.PI)
        const size = .9 + hash(seed + 16) * .65; dummy.scale.set(size * 1.1, size, .99); dummy.updateMatrix(); leaves.setMatrixAt(i * perTree + k, dummy.matrix)
        color.setHSL(.245 + hash(seed + 2) * .035, .35 + hash(seed + 9) * .18, .20 + hash(seed + 6) * .12); leaves.setColorAt(i * perTree + k, color)
      }
    }); initialized = true; limbs.instanceMatrix.needsUpdate = leaves.instanceMatrix.needsUpdate = true; if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true
  }
  return { root, refresh, setOpacity(value: number) { bark.opacity = leaf.opacity = value }, dispose() { limbG.dispose(); leafG.dispose(); bark.dispose(); leaf.dispose(); depth.dispose() } }
}
