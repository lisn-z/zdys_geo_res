import * as THREE from 'three'
import { createFractureField, seamAnchors, weatheringSpan } from './weathering-field'

type Surface = (x: number, z: number) => number
type Site = { target: THREE.Vector3; position: THREE.Vector3; normal: THREE.Vector3 }
const { Vector3 } = THREE

// Probe inside a triangle, not across the break in slope at the foot of a ridge.
// Prefer a continuous face wide enough for both branches and lit from one side.
export function findWeatheringSite(surface: Surface, step: number): Site {
  let best = -Infinity
  let chosen: Site | undefined
  const samples = [[-5,0],[5,0],[0,-3],[0,3],[-8,0],[8,0]] as const
  const sun = new Vector3(-650,650,360).normalize()
  for (let i=-70; i<=70; i+=3) for (let j=-70; j<=70; j+=3) {
    const x = (i+1/3)*step, z = (j+1/3)*step
    const dx = (surface(x-.4,z)-surface(x+.4,z))/.8
    const dz = (surface(x,z-.4)-surface(x,z+.4))/.8
    const slope = Math.hypot(dx,dz)
    if (slope < .85 || slope > 4.8) continue
    const nx = dx/slope, nz = dz/slope, y = surface(x,z)
    const normal = new Vector3(dx,1,dz).normalize()
    let score = -Math.abs(Math.log(slope/2))*2 - Math.abs(normal.dot(sun)-.72)*2
    for (const [across,down] of samples) {
      const X = x+down*nx-across*nz, Z = z+down*nz+across*nx
      const sx = surface(X-.5,Z)-surface(X+.5,Z), sz = surface(X,Z-.5)-surface(X,Z+.5)
      const align = (sx*normal.x+sz*normal.z+normal.y)/Math.sqrt(1+sx*sx+sz*sz)
      score += align - Math.min(2,Math.abs(surface(X,Z)-y+down*slope)*.25)
    }
    if (score <= best) continue
    const target = new Vector3(x,y,z)
    const position = target.clone().addScaledVector(normal,26).add(new Vector3(nz*5,0,-nx*5))
    position.y = Math.max(position.y,surface(position.x,position.z)+5)
    let visible = true
    for (let k=1; k<40; k++) {
      const t = k/40
      if (y+(position.y-y)*t < surface(x+(position.x-x)*t,z+(position.z-z)*t)+t) { visible=false; break }
    }
    if (visible) { best=score; chosen={ target, position, normal } }
  }
  if (chosen) {
    // Clear the gully lip when runoff alone has cut a narrow channel.
    chosen.position.y += 2.5
    return chosen
  }
  // With no wind and no runoff the exposed beds may still be nearly flat.
  const target = new Vector3(36,surface(36,24),24)
  return { target, position: target.clone().add(new Vector3(0,25,9)), normal: new Vector3(0,1,0) }
}

// Only the inspected triangles need fine geometry and this shader. The same
// aperture drives actual displacement, cavity shading and the exposed edges.
function detailMaterial(base: THREE.MeshStandardMaterial, progress: {value: number}) {
  const field = createFractureField()
  const material = base.clone()
  material.customProgramCacheKey = () => 'yardang-local-weathering'
  material.onBeforeCompile = (shader,renderer) => {
    base.onBeforeCompile(shader,renderer)
    shader.uniforms.uFissures = { value: field }
    shader.uniforms.uAge = progress
    const fieldGLSL = `
      uniform sampler2D uFissures;
      uniform float uAge;
      varying vec2 vFaceUv;
      // The initial seam is thin. Thermal cycling widens already formed
      // segments, while later offshoots start at the advancing tip.
      vec3 relief(vec2 coord) {
        vec4 f = texture2D(uFissures,coord);
        float t = uAge - f.g;
        float present = smoothstep(-.025,.038,t);
        float cooling = .5-.5*cos(uAge*12.56637);
        float width = f.b*.392*(.17+.62*smoothstep(.0,.46,t)+.09*cooling);
        float d = f.r*.5;
        float rim = (1.-smoothstep(width,width+.14,d))*present;
        float gap = (1.-smoothstep(width*.24,width+.026,d))*present;
        float hinge = f.a*smoothstep(.54,.97,uAge)*smoothstep(width*.55,width+.13,d);
        float depth = -.35*gap*(.25+width*3.) + hinge*.62 + .035*rim;
        return vec3(depth, gap, rim);
      }
    `
    shader.vertexShader = fieldGLSL + shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vFaceUv = uv;
      transformed += normal * relief(uv).x;
    `)
    shader.fragmentShader = fieldGLSL + shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      vec3 opening = relief(vFaceUv);
      float cut = opening.y;
      float lip = opening.z-cut;
      // Dark occluded interiors and lighter freshly exposed mineral surfaces.
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.62,.38,.19),lip*.58);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.072,.041,.023),pow(cut,.84));
      stoneHeight += opening.x;
      #include <normal_fragment_maps>
    `)
  }
  material.addEventListener('dispose', () => field.dispose())
  return material
}

export function createWeathering(terrain: THREE.BufferGeometry, axis: number[], base: THREE.MeshStandardMaterial, surface: Surface) {
  const root = new THREE.Group(), progress = { value: 0 }
  const n = axis.length, step = axis[(n+1)/2]!, index = terrain.getIndex()!
  const original: { offset: number; indices: ArrayLike<number> }[] = []
  let face: THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial> | undefined
  let anchors: THREE.Vector3[] = []

  function end() {
    if (!original.length) return
    for (const row of original) index.array.set(row.indices,row.offset)
    original.length = 0
    index.needsUpdate = true
    face!.visible = false
    anchors = []
  }
  function begin() {
    end()
    progress.value = 0
    const site = findWeatheringSite(surface,step)
    const { normal, target } = site
    const right = new Vector3(normal.z,0,-normal.x).normalize()
    if (right.lengthSq() < .01) right.set(1,0,0)
    const up = new Vector3().crossVectors(normal,right)
    const cells = 12, subdivisions = 28, segments = cells*subdivisions
    const left = Math.round(target.x/step)+(n-1)/2-cells/2
    const top = Math.round(target.z/step)+(n-1)/2-cells/2
    if (!face) {
      face = new THREE.Mesh(new THREE.PlaneGeometry(1,1,segments,segments),detailMaterial(base,progress))
      face.name = 'weathering-rock-face'
      face.castShadow = face.receiveShadow = true
      root.add(face)
    }
    const g = face.geometry
    const p = g.getAttribute('position'), normals = g.getAttribute('normal'), uv = g.getAttribute('uv')
    const coarseNormals = terrain.getAttribute('normal'), coarseWeights = terrain.getAttribute('aInitialCrackWeight')
    if (!g.hasAttribute('aInitialCrackWeight')) g.setAttribute('aInitialCrackWeight',new THREE.BufferAttribute(new Float32Array(p.count),1))
    const weights = g.getAttribute('aInitialCrackWeight')
    const delta = new Vector3(), tmp = new Vector3(), v = new Vector3()
    // Subdivide along the original diagonal. Interpolate the same normals and
    // sediment attributes so that the boundary is continuous even on replay.
    for (let row=0; row<=segments; row++) for (let col=0; col<=segments; col++) {
      const i = row*(segments+1)+col
      const x = axis[left]! + col*step/subdivisions, z = axis[top]! + row*step/subdivisions
      const y = surface(x,z)
      p.setXYZ(i,x,y,z)
      delta.set(x,y,z).sub(target)
      uv.setXY(i,.5+delta.dot(right)/weatheringSpan,.5+delta.dot(up)/weatheringSpan)
      let u = col/subdivisions, w = row/subdivisions
      const corner = (top+Math.floor(w))*n+left+Math.floor(u)
      u %= 1; w %= 1
      const second = u+w>1, a = second ? corner+n+1 : corner, dir = second ? -1 : 1
      if (second) { u=1-u; w=1-w }
      const b = a+dir, c = a+dir*n
      v.fromBufferAttribute(coarseNormals,a).multiplyScalar(1-u-w)
      v.addScaledVector(tmp.fromBufferAttribute(coarseNormals,b),u).addScaledVector(tmp.fromBufferAttribute(coarseNormals,c),w)
      normals.setXYZ(i,v.x,v.y,v.z)
      weights.setX(i,coarseWeights.getX(a)*(1-u-w)+coarseWeights.getX(b)*u+coarseWeights.getX(c)*w)
    }
    p.needsUpdate = normals.needsUpdate = uv.needsUpdate = weights.needsUpdate = true
    g.computeBoundingSphere()
    // Temporarily replace, rather than overlay, the coarse faces. The original
    // positions stay intact for surface queries and all other lesson processes.
    for (let row=0; row<cells; row++) {
      const offset = ((top+row)*(n-1)+left)*6
      original.push({offset,indices:index.array.slice(offset,offset+cells*6)})
      index.array.fill(0,offset,offset+cells*6)
    }
    index.needsUpdate = true
    face.visible = true
    anchors = seamAnchors.map(([x,y]) => {
      const point = target.clone().addScaledVector(right,x).addScaledVector(up,y)
      let low = -10, high = 10
      for (let i=0;i<16;i++) {
        const d = (low+high)/2
        tmp.copy(point).addScaledVector(normal,d)
        if (tmp.y > surface(tmp.x,tmp.z)) high=d
        else low=d
      }
      return point.addScaledVector(normal,high+.15)
    })
    return site
  }
  return { root, begin, end, update(t: number) { progress.value=t },
    get anchor() { return anchors[progress.value<.09 ? 0 : progress.value<.34 ? 1 : progress.value<.7 ? 2 : 3] },
    dispose() { end(); face?.geometry.dispose(); face?.material.dispose(); root.clear() } }
}
