import * as THREE from 'three'
import { hash, smooth } from '@/components/common/landform-lab/math'
import { history, height, riverX, riverHeight, riverWidth, cutPosition } from './model'
import type { State } from '@/components/common/landform-lab/types'
import { createSedimentTransport } from './sediment-transport'
import { createLithification } from './lithification'

export function createGenesis(stone: THREE.MeshStandardMaterial) {
  const root = new THREE.Group(), sectionG = new THREE.PlaneGeometry(13000, 1, 240, 1), sectionM = stone.clone(), stage = { value: 0 }; sectionM.side = THREE.DoubleSide
  sectionM.onBeforeCompile = sh => {
    sh.uniforms.redAge = stage; sh.vertexShader = 'varying vec3 strataWorld;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nstrataWorld=(modelMatrix*vec4(position,1.)).xyz;'); sh.fragmentShader = 'uniform float redAge;varying vec3 strataWorld;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
 float layer=floor((strataWorld.y+35.)/12.),fine=.5+.5*sin(strataWorld.y*5.+sin(strataWorld.x*.2));
 vec3 sand=mix(vec3(.48,.34,.20),vec3(.68,.47,.27),.5+.5*sin(layer*2.37));
 vec3 red=mix(vec3(.33,.085,.035),vec3(.56,.22,.10),.5+.5*sin(layer*2.37));
 diffuseColor.rgb=(strataWorld.y< -35.?vec3(.23,.20,.15):mix(sand,red,redAge))*(.90+.10*fine);`)
  }
  const section = new THREE.Mesh(sectionG, sectionM); section.position.z = 180; section.frustumCulled = false; root.add(section)
  const p = sectionG.getAttribute('position'), transport = createSedimentTransport(), lithification = createLithification(); root.add(transport.root, lithification.root)
  const arrows = [-280, 0, 280].map(x => { const a = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 0, 196), 45, 0xe5b86d, 8, 4); root.add(a); return a })
  let last = -1
  function update(s: State, t: number, ground: (x: number, z: number) => number) {
    const h = history(s.progress); root.visible = s.progress < .43; stage.value = h.cement; section.position.z = cutPosition(s.progress); if (!root.visible) return;
    if (Math.abs(s.progress - last) > .001) { for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, i < 241 ? ground(x, section.position.z) : -1200) } p.needsUpdate = true; sectionG.computeVertexNormals(); sectionG.computeBoundingSphere(); last = s.progress }
    transport.update(s, ground, t)
    lithification.update(s.progress, height(0, section.position.z, s.progress, s.conditions), section.position.z)

    arrows.forEach(a => { a.visible = s.progress >= .25 && s.progress < .32; a.position.y = height(a.position.x, 180, s.progress, s.conditions) - 80; })
  }
  return { root, update, moveSediment: transport.update, dispose() { sectionG.dispose(); sectionM.dispose(); transport.dispose(); lithification.dispose(); arrows.forEach(a => { a.line.geometry.dispose(); a.cone.geometry.dispose(); (a.line.material as THREE.Material).dispose(); (a.cone.material as THREE.Material).dispose() }) } }
}

export function createRiverLoad() {
  const g = new THREE.IcosahedronGeometry(1, 0), m = new THREE.MeshStandardMaterial({ color: '#9b7957', roughness: .65 }), mesh = new THREE.InstancedMesh(g, m, 85), o = new THREE.Object3D(); mesh.frustumCulled = false
  return { mesh, update(s: State, t: number) { mesh.visible = s.progress > .40; if (!mesh.visible) return; for (let i = 0; i < 85; i++) { const z = -610 + ((t * 18 + i * 15.7) % 1220), x = riverX(z) + (hash(i + 90) - .5) * riverWidth(z, s.progress) * .94; o.position.set(x, riverHeight(z, s.progress, s.conditions) + .05 + Math.abs(Math.sin(t * 3 + i)) * .22, z); o.scale.setScalar((.12 + hash(i + 4) * .25) * smooth(.40, .52, s.progress)); o.rotation.set(t + i, t * .5, 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix) } mesh.instanceMatrix.needsUpdate = true }, dispose() { g.dispose(); m.dispose() } }
}
