import * as THREE from 'three'
import { hash, smooth, mix } from '@/components/common/landform-lab/math'

export function lithificationState(progress: number) { return { packing: smooth(.12, .20, progress), cement: smooth(.16, .245, progress), oxide: smooth(.125, .25, progress) } }
export function grainPosition(index: number, packing: number) { const row = Math.floor(index / 7), column = index % 7; return new THREE.Vector3((column - 3) * 12 + (row % 2 ? 3 : -3), (row - 1.5) * mix(18, 10, packing), 0) }
/** A labelled enlarged section, not metre-size grains added to the landscape. */
export function createLithification() {
  const root = new THREE.Group(); root.name = 'enlarged-grain-compaction-and-cement'; root.scale.setScalar(2)
  const grainGeo = new THREE.IcosahedronGeometry(1, 1), grainMat = new THREE.MeshStandardMaterial({ roughness: .88 }), grains = new THREE.InstancedMesh(grainGeo, grainMat, 28)
  const cementGeo = new THREE.CylinderGeometry(1, 1, 1, 7), cementMat = new THREE.MeshStandardMaterial({ color: '#d8c79d', roughness: .86 }), pairs: Array<[number, number]> = []
  for (let i = 0; i < 28; i++) { if (i % 7 < 6) pairs.push([i, i + 1]); if (i < 21) { pairs.push([i, i + 7]); const neighbor = i + 7 + (Math.floor(i / 7) % 2 ? 1 : -1); if (neighbor >= Math.floor((i + 7) / 7) * 7 && neighbor < Math.floor((i + 7) / 7) * 7 + 7) pairs.push([i, neighbor]) } }
  const bridges = new THREE.InstancedMesh(cementGeo, cementMat, pairs.length), plateGeo = new THREE.PlaneGeometry(96, 75), plateMat = new THREE.MeshStandardMaterial({ color: '#40352d', roughness: 1, side: THREE.DoubleSide }), plate = new THREE.Mesh(plateGeo, plateMat); plate.position.z = -6
  root.add(plate, bridges, grains); grains.frustumCulled = bridges.frustumCulled = false
  const o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), delta = new THREE.Vector3(), color = new THREE.Color(), sand = new THREE.Color('#d6bb84'), red = new THREE.Color('#ad5136')
  const arrows = [-27, 0, 27].map(x => { const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(x, 34, 2), 9, 0xe4c78d, 3, 1.6); root.add(arrow); return arrow })
  function update(progress: number, sectionTop: number, cutZ: number) {
    root.visible = progress >= .12 && progress <= .25; if (!root.visible) return
    root.position.set(0, sectionTop - 72, cutZ + 16)
    const s = lithificationState(progress), positions = Array.from({ length: 28 }, (_, i) => grainPosition(i, s.packing))
    positions.forEach((p, i) => { o.position.copy(p); o.rotation.set(hash(i) * 2, hash(i + 3) * 2, hash(i + 8) * 2); o.scale.setScalar(5.1); o.updateMatrix(); grains.setMatrixAt(i, o.matrix); color.copy(sand).lerp(red, s.oxide).multiplyScalar(.87 + hash(i + 30) * .20); grains.setColorAt(i, color) })
    pairs.forEach(([a, b], i) => { delta.subVectors(positions[b]!, positions[a]!); const length = Math.max(.15, delta.length() - 9.4); o.position.copy(positions[a]!).lerp(positions[b]!, .5); o.quaternion.setFromUnitVectors(up, delta.normalize()); o.scale.set(s.cement * 1.8, length, s.cement * 1.8); o.updateMatrix(); bridges.setMatrixAt(i, o.matrix) })
    bridges.visible = s.cement > .001; cementMat.color.set('#d8c79d').lerp(new THREE.Color('#bf8760'), s.oxide * .55)
    arrows.forEach(a => { a.position.y = 31 - 9 * s.packing; a.visible = s.packing < .999 })
    grains.instanceMatrix.needsUpdate = bridges.instanceMatrix.needsUpdate = true; grains.instanceColor!.needsUpdate = true
  }
  return { root, update, dispose() { grainGeo.dispose(); grainMat.dispose(); cementGeo.dispose(); cementMat.dispose(); plateGeo.dispose(); plateMat.dispose(); arrows.forEach(a => { a.line.geometry.dispose(); a.cone.geometry.dispose(); (a.line.material as THREE.Material).dispose(); (a.cone.material as THREE.Material).dispose() }) } }
}
