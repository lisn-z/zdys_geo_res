import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { Shot, Vec3 } from '@/components/common/landform-lab/types'

/** The existing detailed model is a morphology reference, not a simulated time step. */
export function createDetailedSection(renderer: THREE.WebGLRenderer) {
  const root = new THREE.Group(), modelRoot = new THREE.Group(); root.add(modelRoot); modelRoot.rotation.set(0, THREE.MathUtils.degToRad(5), THREE.MathUtils.degToRad(-3.8))
  const fill = new THREE.DirectionalLight('#fff4dc', 1.4); fill.position.set(-80, 120, 280); const side = new THREE.DirectionalLight('#d0e8e5', .65); side.position.set(180, 30, 150); root.add(fill, side)
  const anchors = new Map<string, THREE.Vector3>(), meshes: THREE.Mesh[] = [], textures = new Set<THREE.Texture>(), materials = new Set<THREE.Material>(), geometries = new Set<THREE.BufferGeometry>(); let dead = false, ready = false, error = false
  const names: Record<string, string> = { '文本005': 'stalactite', '文本004': 'stalagmite', '文本006': 'column', '文本007': 'river', '文本001': 'pit', '文本002': 'tower', '文本003': 'cluster', '文本': 'isolated', '文本008': 'residual' }
  const dropsG = new THREE.BufferGeometry(), dropP = new Float32Array(96 * 3), dropsM = new THREE.PointsMaterial({ color: '#cceff3', size: .45, transparent: true, opacity: .85, depthWrite: false }), drops = new THREE.Points(dropsG, dropsM); dropsG.setAttribute('position', new THREE.BufferAttribute(dropP, 3)); drops.frustumCulled = false; root.add(drops)
  dropsM.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat r=length(gl_PointCoord-.5);if(r>.5)discard;diffuseColor.a*=1.-smoothstep(.2,.5,r);') }
  const dripSites: { x: number; z: number; top: number; bottom: number }[] = []
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder)
  function disposeAssets() { geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose()) }
  let requested = false; function load() {
    requested = true; loader.load('/geo-resources-folder/glb/karst-landscape-complete.glb', gltf => {
      const model = gltf.scene, labelMeshes: THREE.Mesh[] = []; model.traverse(o => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; geometries.add(mesh.geometry); const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]; for (const mat of mats) { materials.add(mat); for (const v of Object.values(mat)) if (v instanceof THREE.Texture) { textures.add(v); v.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()) } } if (mesh.name.startsWith('文本')) { mesh.visible = false; labelMeshes.push(mesh) } else { meshes.push(mesh); mesh.castShadow = false; mesh.receiveShadow = false } })
      if (dead) { disposeAssets(); return }
      model.updateMatrixWorld(true); const box = new THREE.Box3(), local = new THREE.Box3(); meshes.forEach(mesh => { mesh.geometry.computeBoundingBox(); local.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld); box.union(local) }); model.scale.setScalar(300 / Math.max(...box.getSize(new THREE.Vector3()).toArray())); model.updateMatrixWorld(true); box.makeEmpty(); meshes.forEach(mesh => { local.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld); box.union(local) }); model.position.copy(box.getCenter(new THREE.Vector3())).negate(); modelRoot.add(model); root.updateMatrixWorld(true)
      labelMeshes.forEach(mesh => { mesh.geometry.computeBoundingBox(); const id = names[mesh.name.replace(/\./g, '')]; if (id) anchors.set(id, mesh.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)) })
      const a = anchors.get('stalactite')!, b = anchors.get('stalagmite')!; anchors.set('cave', a.clone().lerp(b, .55)); anchors.set('flowstone', a.clone().add(new THREE.Vector3(25, -15, -20)))
      // Raycast once against the actual cave surface so drops start and stop on rock.
      const ray = new THREE.Raycaster(); for (let i = 0; i < 2; i++) { const center = a.clone().add(new THREE.Vector3((i - .5) * 10, -8, -12)); ray.set(center, new THREE.Vector3(0, 1, 0)); const up = ray.intersectObjects(meshes, false)[0]; ray.set(center, new THREE.Vector3(0, -1, 0)); const down = ray.intersectObjects(meshes, false)[0]; if (up && down && up.distance + down.distance > 5 && up.distance + down.distance < 100) dripSites.push({ x: center.x, z: center.z, top: up.point.y - .12, bottom: down.point.y + .15 }) }
      ready = true
    }, undefined, () => { error = true })
  }
  function anchor(id: string): Vec3 { return (anchors.get(id) || anchors.get('cave') || new THREE.Vector3(0, -20, 40)).toArray() as Vec3 }
  function shot(id: string): Shot { const a = anchor(id); if (id === 'section' || id === 'cave') return { position: [-8, 15, 325], target: [-8, -13, 10] }; return { position: [a[0] + 5, a[1] + (id === 'stalactite' ? -3 : 8), a[2] + 98], target: a } }
  function update(t: number, visible: boolean) { if (visible && !requested) load(); root.visible = visible; drops.visible = visible && ready && dripSites.length > 0; if (!drops.visible) return; for (let i = 0; i < 96; i++) { const s = dripSites[i % dripSites.length]!, q = (t * .34 + i / 96) % 1; dropP.set([s.x, s.top - (s.top - s.bottom) * q * q, s.z], i * 3) } dropsG.getAttribute('position').needsUpdate = true }
  return { root, anchor, shot, has: (id: string) => ready && anchors.has(id), status: () => error ? '精细模型加载失败，可返回形成过程继续观察。' : ready ? '' : '正在加载精细剖面…', update, dispose() { dead = true; disposeAssets(); dropsG.dispose(); dropsM.dispose() } }
}
