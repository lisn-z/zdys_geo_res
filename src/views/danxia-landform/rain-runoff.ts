import * as THREE from 'three'
import { hash, smooth, clamp } from '@/components/common/landform-lab/math'
import type { State, Vec3 } from '@/components/common/landform-lab/types'
import { riverX, riverHeight, riverWidth } from './model'
import { drainage } from './drainage'

/** Down-slope traces are integrated over the displayed triangles, not drawn between arbitrary points. */
export function drainageTrace(x: number, z: number, ground: (x: number, z: number) => number, water?: (x: number, z: number) => number): Vec3[] {
  const points: Vec3[] = []
  for (let i = 0; i < 140; i++) {
    const y = ground(x, z); points.push([x, y + .14, z]); if (water ? y <= water(x, z) : Math.abs(x - riverX(z)) < 7) break
    let nx = x, nz = z, low = y
    for (let n = 0; n < 16; n++) { const a = n * Math.PI / 8, xx = x + Math.cos(a) * 3, zz = z + Math.sin(a) * 3, h = ground(xx, zz); if (h < low - .004) { low = h; nx = xx; nz = zz } }
    if (nx === x && nz === z) break; x = nx; z = nz
  }
  return points
}
export function createRainRunoff() {
  const root = new THREE.Group(), rainG = new THREE.BufferGeometry(), rainP = new Float32Array(1600 * 6), rainM = new THREE.LineBasicMaterial({ color: '#d0dcdf', transparent: true, opacity: .56, depthWrite: false }), rain = new THREE.LineSegments(rainG, rainM); rainG.setAttribute('position', new THREE.BufferAttribute(rainP, 3)); rain.frustumCulled = false; root.add(rain)
  const streakG = new THREE.BufferGeometry(), streakM = new THREE.MeshStandardMaterial({ color: '#94aaa5', transparent: true, opacity: .24, roughness: .22, depthWrite: false, side: THREE.DoubleSide }), streak = new THREE.Mesh(streakG, streakM); streak.frustumCulled = false; root.add(streak)
  root.visible = false
  const time = { value: 0 }, strength = { value: 0 }; streakM.onBeforeCompile = sh => {
    sh.uniforms.runTime = time; sh.uniforms.runStrength = strength; sh.vertexShader = 'varying vec2 runoffUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nrunoffUv=uv;'); sh.fragmentShader = 'uniform float runTime;uniform float runStrength;varying vec2 runoffUv;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
 float edge=sin(runoffUv.x*3.14159),front=1.-smoothstep(runStrength-.16,runStrength,runoffUv.y);
 float film=.5+.5*sin(runoffUv.y*170.-runTime*6.);diffuseColor.a*=edge*front;diffuseColor.rgb+=pow(film,14.)*.07;`)
  }
  const splashG = new THREE.RingGeometry(.20, .50, 12), splashM = new THREE.MeshBasicMaterial({ color: '#d4ddd1', transparent: true, opacity: .35, depthWrite: false, side: THREE.DoubleSide }), splash = new THREE.InstancedMesh(splashG, splashM, 110), dummy = new THREE.Object3D(); splash.frustumCulled = false; root.add(splash)
  const seeds = Array.from({ length: 1600 }, (_, i) => ({ x: (hash(i + 77) - .5) * 1000, z: (hash(i + 178) - .5) * 1000, y: 0 })); let current: State, paths: Vec3[][] = [], visible = 0
  function refresh(s: State, ground: (x: number, z: number) => number) {
    current = s; const water = (x: number, z: number) => { if (s.progress < .38) return -Infinity; const flow = drainage(x, z); return flow.bank < 0 ? riverHeight(z, s.progress, s.conditions) + Math.min(124, flow.head) : -Infinity }; seeds.forEach(p => p.y = Math.max(ground(p.x, p.z), water(p.x, p.z))); paths = []
    for (let side = -1; side <= 1; side += 2)for (let i = 0; i < 18; i++) { const z = -330 + i * 38, x = riverX(z) + side * (riverWidth(z, s.progress) + 65 + hash(i + 44) * 125), path = drainageTrace(x, z, ground, water); if (path.length > 8) paths.push(path) }
    const p: number[] = [], uv: number[] = [], ix: number[] = []
    for (const path of paths) { const offset = p.length / 3; path.forEach((a, i) => { const b = path[Math.min(i + 1, path.length - 1)]!, c = path[Math.max(0, i - 1)]!, dx = b[0] - c[0], dz = b[2] - c[2], l = Math.hypot(dx, dz) || 1, w = .20 + i / path.length * .38; for (const side of [-1, 1]) { const x = a[0] + side * dz / l * w, z = a[2] - side * dx / l * w; p.push(x, ground(x, z) + .16, z); uv.push(side < 0 ? 0 : 1, i / (path.length - 1)) } if (i < path.length - 1) { const k = offset + i * 2; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) } }) }
    streakG.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); streakG.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); streakG.setIndex(ix); streakG.computeVertexNormals(); streakG.computeBoundingSphere()
  }
  function update(s: State, t: number, dt: number) {
    current = s; const wet = s.rain ? smooth(.32, .355, s.progress) : 0; visible += (wet - visible) * Math.min(1, (dt || 1) * 3); root.visible = visible > .002; if (!root.visible) return; time.value = t; strength.value = smooth(.35, .46, s.progress); rainM.opacity = visible * .55; streakM.opacity = visible * (.16 + s.conditions.rain! * .07); splashM.opacity = visible * .33
    const count = 900 + s.conditions.rain! * 350; rainG.setDrawRange(0, count * 2); for (let i = 0; i < count; i++) { const p = seeds[i]!, q = ((hash(i + 210) * 240 - t * 68) % 240 + 240) % 240, y = p.y + q; rainP.set([p.x, y, p.z, p.x + .9, y + 7, p.z + .3], i * 6) } rainG.getAttribute('position').needsUpdate = true
    for (let i = 0; i < 110; i++) { const p = seeds[i * 7]!, q = (t * 1.9 + hash(i)) % 1, scale = (.4 + q * 1.3) * (1 - q); dummy.position.set(p.x, p.y + .18, p.z); dummy.rotation.x = -Math.PI / 2; dummy.scale.setScalar(scale); dummy.updateMatrix(); splash.setMatrixAt(i, dummy.matrix) } splash.instanceMatrix.needsUpdate = true
  }
  return { root, refresh, update, paths: () => paths, dispose() { rainG.dispose(); rainM.dispose(); streakG.dispose(); streakM.dispose(); splashG.dispose(); splashM.dispose() } }
}
