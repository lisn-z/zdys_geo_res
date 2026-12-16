import * as THREE from 'three'
import { erodeSite, exposure, prepareSite, noise, smooth, WORLD_SCALE, type ErosionSite } from './formation'
import type { Conditions } from './types'
import { createWeathering } from './weathering'
import { createBreakaway } from './collapse'
import { createRunoffDemo } from './runoff'
import { CRACK_PATCH, inCrackPatch, initialCrackTextureData, initialCrackVisibility } from './initial-cracks'
import {formationTimeline,GENESIS_BASIN} from './timeline'

export function createTerrain() {
  const root = new THREE.Group()
  let disposed = false
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const data = ctx.createImageData(256, 256)
  for (let i = 0; i < data.data.length; i += 4) {
    const x = (i / 4) % 256, y = Math.floor(i / 1024)
    const v = 128 + 38 * noise(x * .37, y * .37) + 23 * Math.sin(x * 27.31 + y * 18.71)
    data.data[i] = data.data[i + 1] = data.data[i + 2] = v; data.data[i + 3] = 255
  }
  ctx.putImageData(data, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const crackTexture = new THREE.DataTexture(initialCrackTextureData(),512,512,THREE.RGBAFormat)
  crackTexture.minFilter=crackTexture.magFilter=THREE.LinearFilter;crackTexture.generateMipmaps=false;crackTexture.needsUpdate=true
  // A periodic but warped Voronoi crust supplies branching mud cracks. Baking
  // it once keeps the broad exposed lake bed to one extra texture lookup.
  const mudData=new Uint8Array(256*256*4),mudSeeds=Array.from({length:256},(_,i)=>{const n=Math.sin(i*173.71+91.3)*43758.5453,m=Math.sin(i*319.17+41.7)*31741.771;return [n-Math.floor(n),m-Math.floor(m)]})
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const gx=x/16,gz=y/16,ix=Math.floor(gx),iz=Math.floor(gz);let first=Infinity,second=Infinity
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){const sx=ix+dx,sz=iz+dz,seed=mudSeeds[((sz+16)%16)*16+(sx+16)%16]!,d=Math.hypot(sx+seed[0]!-gx,sz+seed[1]!-gz);if(d<first){second=first;first=d}else if(d<second)second=d}
    const k=(y*256+x)*4,value=Math.min(255,(second-first)*255*1.4);mudData[k]=mudData[k+1]=mudData[k+2]=value;mudData[k+3]=255
  }
  const mudTexture=new THREE.DataTexture(mudData,256,256,THREE.RGBAFormat);mudTexture.wrapS=mudTexture.wrapT=THREE.RepeatWrapping;mudTexture.minFilter=mudTexture.magFilter=THREE.LinearFilter;mudTexture.needsUpdate=true
  let loaded: THREE.Texture | undefined
  let stoneTexture: THREE.Texture = texture
  const stoneUniforms: { value: THREE.Texture }[] = []
  const weatherUniform = { value: 0 }
  const openingUniform={value:0}
  const lakeLevel={value:80},dryingUniform={value:0},lakeRelief={value:1},rainRadius={value:100}
  const rainUniform={value:0},rainCenter={value:new THREE.Vector3()}
  new THREE.TextureLoader().load('/geo-resources-folder/images/landslide-debris-flow/rock_boulder_dry_diff_1k.jpg', t => {
    if (disposed) { t.dispose(); return }
    loaded = t; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true
    stoneTexture = t; stoneUniforms.forEach(uniform => { uniform.value = t })
  }, undefined, () => { /* A generated grain map remains available offline. */ })

  const material = new THREE.MeshStandardMaterial({ color: '#c6ad82', roughness: .97, metalness: 0 })
  material.onBeforeCompile = shader => {
    const stoneUniform = { value: stoneTexture }; stoneUniforms.push(stoneUniform); shader.uniforms.uStone = stoneUniform
    shader.uniforms.uWeathering = weatherUniform
    shader.uniforms.uCrackOpening=openingUniform
    shader.uniforms.uMudCracks={value:mudTexture};shader.uniforms.uLakeLevel=lakeLevel;shader.uniforms.uDrying=dryingUniform;shader.uniforms.uLakeRelief=lakeRelief;shader.uniforms.uRainRadius=rainRadius
    shader.uniforms.uLakeBasin={value:new THREE.Vector4(GENESIS_BASIN.x,GENESIS_BASIN.z,GENESIS_BASIN.rx,GENESIS_BASIN.rz)}
    shader.uniforms.uInitialCracks={value:crackTexture};shader.uniforms.uCrackPatch={value:new THREE.Vector4(CRACK_PATCH.minX,CRACK_PATCH.minZ,CRACK_PATCH.width,CRACK_PATCH.depth)}
    shader.uniforms.uRainWetness=rainUniform;shader.uniforms.uRainCenter=rainCenter
    shader.uniforms.uOchre = { value: new THREE.Color('#b69362') }
    shader.uniforms.uPale = { value: new THREE.Color('#d7bc8b') }
    shader.uniforms.uSand = { value: new THREE.Color('#777568') }
    shader.uniforms.uPowder = { value: new THREE.Color('#c4ad83') }
    shader.vertexShader = 'attribute float aInitialCrackWeight; varying float vInitialCrackWeight; varying vec3 vGeoPosition; varying vec3 vGeoNormal;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vGeoPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vGeoNormal = normalize(mat3(modelMatrix) * objectNormal);vInitialCrackWeight=aInitialCrackWeight;`)
    shader.fragmentShader = `uniform sampler2D uStone; uniform sampler2D uInitialCracks; uniform sampler2D uMudCracks;uniform float uLakeLevel;uniform float uDrying;uniform float uLakeRelief;uniform float uRainRadius;uniform vec4 uLakeBasin; uniform vec4 uCrackPatch; varying float vInitialCrackWeight; uniform float uCrackOpening; uniform float uWeathering; uniform float uRainWetness;uniform vec3 uRainCenter; uniform vec3 uOchre; uniform vec3 uPale; uniform vec3 uSand; uniform vec3 uPowder;
      varying vec3 vGeoPosition; varying vec3 vGeoNormal;
      float terrainHash(vec2 cell){
        vec3 q=fract(vec3(cell.xyx)*.1031);q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float terrainPatch(vec2 point){
        vec2 cell=floor(point),f=fract(point);f=f*f*(3.0-2.0*f);
        return mix(mix(terrainHash(cell),terrainHash(cell+vec2(1.,0.)),f.x),mix(terrainHash(cell+vec2(0.,1.)),terrainHash(cell+vec2(1.,1.)),f.x),f.y);
      }
      \n` + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 p = vGeoPosition;
      vec3 weights = pow(abs(vGeoNormal), vec3(4.0)); weights /= max(.001, weights.x + weights.y + weights.z);
      vec3 rock = texture2D(uStone, p.zy * .11).rgb * weights.x
        + texture2D(uStone, p.xz * .11).rgb * weights.y + texture2D(uStone, p.xy * .11).rgb * weights.z;
      vec3 broadRock = texture2D(uStone, p.zy * .018).rgb * weights.x
        + texture2D(uStone, p.xz * .018).rgb * weights.y + texture2D(uStone, p.xy * .018).rgb * weights.z;
      float bedHeight = p.y + .23 * sin(p.x * .07) + .15 * sin(p.z * .08);
      float layer = .5 + .5 * sin(bedHeight * .92 + .7 * sin(bedHeight * .3));
      float broadBed = smoothstep(.35,.8,layer);
      // Anti-alias the thin sediment bands instead of drawing sparkling stripes.
      float bandFrequency = 7.45;
      float fineBed = sin(bedHeight * bandFrequency) * (1.0 - smoothstep(.7,2.5,fwidth(bedHeight * bandFrequency)));
      vec3 strata = mix(uOchre, uPale, .26 + .16 * broadBed + .018 * fineBed);
      float slope = 1.0 - clamp(vGeoNormal.y, 0.0, 1.0);
      float blend = smoothstep(.03,.55,slope);
      // Gentle, non-repeating sediment patches; crossed sine bands made a
      // distant checkerboard that looked like regular mounds and hollows.
      vec2 patchPosition=vec2(p.x*.0017+p.z*.0005,p.z*.0015-p.x*.0003);
      float sandPatch=.44+.16*(terrainPatch(patchPosition)-.5)+.07*(terrainPatch(p.xz*.0048+vec2(37.2,-18.6))-.5);
      vec3 floorColor = mix(uSand,uPowder,sandPatch);
      // Fine sediment collects around the foot slope; exposed gravel remains
      // darker in the broad corridors, giving rock and ground different scales.
      floorColor=mix(floorColor,uPowder,smoothstep(.025,.18,slope)*.75);
      vec3 surface = mix(floorColor, strata, blend);
      float lakeMask=(1.0-smoothstep(.68,1.04,length((p.xz-uLakeBasin.xy)/uLakeBasin.zw)))*uLakeRelief*(1.0-blend);
      float newlyDry=smoothstep(uLakeLevel+.2,uLakeLevel+4.0,p.y)*uDrying;
      vec3 mudColor=mix(vec3(.37,.365,.30),vec3(.69,.61,.43),newlyDry);
      surface=mix(surface,mudColor,lakeMask*.76);
      float rockDetail = .63 + .65 * dot(rock,vec3(.33)) + .35 * dot(broadRock,vec3(.33));
      float grain=dot(texture2D(uStone,p.xz*.9).rgb,vec3(.33));
      float sandDetail = .65 + .32 * grain + .3 * dot(broadRock,vec3(.33));
      float ripplePhase=p.z*2.1+sin(p.x*.18);
      float ripple = sin(ripplePhase) * .024 * (1.0-blend) * (1.0-smoothstep(.6,2.0,fwidth(ripplePhase)));
      diffuseColor.rgb = surface * (mix(sandDetail,rockDetail,blend) + ripple);
      float rainWet=uRainWetness*(1.0-smoothstep(uRainRadius*.35,uRainRadius,length(p.xz-uRainCenter.xz)));
      diffuseColor.rgb*=1.0-rainWet*(.36+.1*dot(broadRock,vec3(.33)));
      vec2 mudWarp=vec2(sin(p.z*.014)+.45*sin(p.x*.027),sin(p.x*.011)+.4*sin(p.z*.031))*32.0;
      float mudBoundary=texture2D(uMudCracks,(p.xz+mudWarp)/256.0).r;
      float mudAA=max(.006,fwidth(mudBoundary)),mudWidth=.025+.028*uDrying;
      float mudCrack=(1.0-smoothstep(mudWidth,mudWidth+mudAA,mudBoundary))*newlyDry*lakeMask;
      diffuseColor.rgb*=1.0-mudCrack*.55;
      float jointA=abs(sin(p.x*.12+p.z*.035+.8*sin(p.z*.02)+.08*sin(p.y*.21)+.025*sin(p.y*1.7+p.x*.3)));
      float jointB=abs(sin(p.z*.085-p.x*.027+.6*sin(p.x*.018)+.1*sin(p.y*.15+p.z*.06)));
      float joint=min(jointA,jointB), jointWidth=.003+.012*uWeathering, jointAA=max(.007,fwidth(joint));
      float jointSegment=.55+.35*sin(p.y*.18+p.x*.023+p.z*.017)+.18*sin(p.y*.54+p.z*.05);
      float fissure=(1.0-smoothstep(jointWidth,jointWidth+jointAA,joint))*uWeathering*jointWidth/(jointWidth+jointAA);
      fissure*=smoothstep(.28,.65,jointSegment)*(1.0-smoothstep(80.0,360.0,length(vViewPosition)));
      diffuseColor.rgb*=1.0-fissure*.34*smoothstep(.03,.22,slope);
      vec2 crackUv=(p.xz-uCrackPatch.xy)/uCrackPatch.zw;
      vec2 crackField=texture2D(uInitialCracks,clamp(crackUv,vec2(0.),vec2(1.))).rg;
      float crackDistance=crackField.r*4.,crackWidth=crackField.g*(.2+1.4*uCrackOpening);
      float crackAA=max(.055,fwidth(crackDistance));
      float crackInside=step(0.,crackUv.x)*step(0.,crackUv.y)*step(crackUv.x,1.)*step(crackUv.y,1.);
      float inheritedJoint=(1.-smoothstep(crackWidth,crackWidth+crackAA,crackDistance))*crackWidth/max(.001,crackWidth+crackAA*.3)*crackInside*vInitialCrackWeight;
      diffuseColor.rgb*=1.-inheritedJoint*.32;
      // Suppress pixel-scale grain normals on close inspection. They obscure
      // fractures, especially with the procedural fallback texture.
      float detailScale = mix(.22,1.,smoothstep(35.,94.,length(vViewPosition)));
      float stoneHeight = (dot(rock,vec3(.33)) * mix(.035,.16,blend) + dot(broadRock,vec3(.33)) * .19)*detailScale - fissure*.08*blend - inheritedJoint*.075-mudCrack*.13;
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 surfPos = -vViewPosition;
      vec3 q0 = dFdx(surfPos), q1 = dFdy(surfPos);
      vec3 r1 = cross(q1,normal), r2 = cross(normal,q0);
      float det = dot(q0,r1);
      normal = normalize(abs(det) * normal - sign(det) * (dFdx(stoneHeight) * r1 + dFdy(stoneHeight) * r2));
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight = mix(outgoingLight,vec3(.62,.65,.58),smoothstep(1800.0,11000.0,length(vViewPosition))*.30);
      #include <opaque_fragment>`)
  }
  // One continuous mesh: dense near the visitor, progressively coarser at long
  // distance. No separate island, background hill plane, or inter-tile seam.
  const positive = [0]
  for (const [end, step] of [[360, 2.4], [760, 7], [1800, 18], [4000, 65]] as const) {
    while (positive[positive.length - 1]! < end) positive.push(Math.min(end, positive[positive.length - 1]! + step))
  }
  const axis = [...positive.slice(1).reverse().map(v => -v), ...positive], columns = axis.length
  const geometry = new THREE.PlaneGeometry(2, 2, columns - 1, columns - 1)
  geometry.rotateX(-Math.PI / 2)
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute
  for (let z = 0; z < columns; z++) for (let x = 0; x < columns; x++) pos.setXYZ(z * columns + x, axis[x]!, 0, axis[z]!)
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5700)
  const normals = geometry.getAttribute('normal') as THREE.BufferAttribute
  const fromNormals = new Float32Array(normals.array.length), toNormals = new Float32Array(normals.array.length)
  let sites: ErosionSite[] = [], siteDirection = -1
  const current = new Float32Array(pos.count), goal = new Float32Array(pos.count)
  const crackWeight=new THREE.BufferAttribute(new Float32Array(pos.count),1),fromCrackWeight=new Float32Array(pos.count),goalCrackWeight=new Float32Array(pos.count)
  const crackPatchMask=Array.from({length:pos.count},(_,i)=>inCrackPatch(pos.getX(i),pos.getZ(i)))
  geometry.setAttribute('aInitialCrackWeight',crackWeight)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'continuous-eroding-deposit'; mesh.receiveShadow = true; mesh.castShadow = true
  root.add(mesh)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000), material)
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.04; floor.receiveShadow = true; root.add(floor)

  const pebbleGeo = new THREE.IcosahedronGeometry(1, 0)
  const pebbleMat = new THREE.MeshStandardMaterial({ color: '#b09a77', roughness: 1, flatShading: true })
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, 3600)
  const pebblePoints: { x: number; z: number; scale: number; rotation: number; talus: boolean }[] = []
  const dummy = new THREE.Object3D()
  let seed = 90317
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  for (let i = 0; i < 3600; i++) {
    const talus = i >= 2000
    pebblePoints.push({ x: (random() - .5) * 780, z: (random() - .5) * 960, scale: talus ? .28 + random() ** 2 * 1.9 : .08 + random() ** 3 * .55, rotation: random() * 6.28, talus })
    pebbles.setColorAt(i, new THREE.Color(talus ? '#c5b08b' : '#747468').multiplyScalar(.75 + random() * .35))
  }
  pebbles.receiveShadow = true; pebbles.castShadow = true; root.add(pebbles)
  const sectionGeo = new THREE.BufferGeometry()
  const sectionPos = new Float32Array(181 * 3)
  sectionGeo.setAttribute('position', new THREE.BufferAttribute(sectionPos, 3))
  const sectionMat = new THREE.LineBasicMaterial({ color: '#f9db8d', depthTest: true })
  const section = new THREE.Line(sectionGeo, sectionMat); section.name = 'fixed-cross-section'; section.visible = false; root.add(section)
  let lastP = -1, lastC = '', tween = 1
  // Sample the actual rendered triangle, including interpolation while eroding.
  // Walking and loose surface objects must follow the same mesh, not a separate
  // analytic surface that can differ near steep cliffs.
  function surfaceHeight(x: number, z: number) {
    if (Math.abs(x) >= 4000 || Math.abs(z) >= 4000) return 0
    const find = (v: number) => { let lo = 0, hi = columns - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (axis[mid]! <= v) lo = mid; else hi = mid }; return lo }
    const ix = find(x), iz = find(z), fx = (x - axis[ix]!) / (axis[ix + 1]! - axis[ix]!), fz = (z - axis[iz]!) / (axis[iz + 1]! - axis[iz]!)
    const a = pos.getY(iz * columns + ix), b = pos.getY((iz + 1) * columns + ix)
    const d = pos.getY(iz * columns + ix + 1), c = pos.getY((iz + 1) * columns + ix + 1)
    return fx + fz <= 1 ? a + fx * (d - a) + fz * (b - a) : c + (1 - fx) * (b - c) + (1 - fz) * (d - c)
  }
  function attachSurfaceObjects() {
    for (let i = 0; i < pebblePoints.length; i++) {
      const pt = pebblePoints[i]!
      dummy.position.set(pt.x, surfaceHeight(pt.x, pt.z) + pt.scale * .18, pt.z)
      const slope = Math.hypot(surfaceHeight(pt.x+.5,pt.z)-surfaceHeight(pt.x-.5,pt.z),surfaceHeight(pt.x,pt.z+.5)-surfaceHeight(pt.x,pt.z-.5))
      const relief = Math.max(surfaceHeight(pt.x+9,pt.z),surfaceHeight(pt.x-9,pt.z),surfaceHeight(pt.x,pt.z+9),surfaceHeight(pt.x,pt.z-9))-surfaceHeight(pt.x,pt.z)
      const allowed = pt.talus ? slope > .12 && slope < .85 && relief > 2.8 : slope < .35
      const scale = allowed ? pt.scale : 0
      dummy.rotation.set(.2, pt.rotation, -.3); dummy.scale.set(scale, scale * .52, scale * .75); dummy.updateMatrix(); pebbles.setMatrixAt(i, dummy.matrix)
    }
    pebbles.instanceMatrix.needsUpdate = true
    if (section.visible) {
      for (let i = 0; i <= 180; i++) {
        const x = (-43 + i * 86 / 180) * WORLD_SCALE
        sectionPos[i * 3] = x; sectionPos[i * 3 + 1] = surfaceHeight(x, 0) + .3; sectionPos[i * 3 + 2] = 0
      }
      sectionGeo.getAttribute('position').needsUpdate = true; sectionGeo.computeBoundingSphere()
    }
  }
  const weathering = createWeathering(geometry,axis,material,surfaceHeight); root.add(weathering.root)
  const breakaway=createBreakaway(geometry,axis,material,surfaceHeight,attachSurfaceObjects);root.add(breakaway.root)
  const runoff=createRunoffDemo(geometry,axis,surfaceHeight,attachSurfaceObjects);root.add(runoff.root)
  function update(p: number, c: Conditions, showSection: boolean, instant = false) {
    // The last tenth is the actual detached-rock action on this stable mesh.
    p=Math.min(.90,p)
    const phase=formationTimeline(p)
    lakeLevel.value=phase.waterLevel;dryingUniform.value=phase.drying;lakeRelief.value=1-phase.wind*Number(c.wind>0||c.runoff>0);rainRadius.value=phase.stage===2?380:100
    const revealed = showSection && !section.visible
    section.visible = showSection
    weatherUniform.value = c.weathering * (.22*phase.drying+.78*phase.thermal)
    openingUniform.value=phase.cracks
    pebbles.visible=p>=.32
    const key = `${c.wind},${c.sand},${c.layers},${c.direction},${c.runoff},${c.weathering},${c.collapse}`
    if (Math.abs(p - lastP) < .0025 && key === lastC) { if (revealed) attachSurfaceObjects(); return }
    weathering.end()
    breakaway.end()
    runoff.end()
    const changed = lastC !== '' && key !== lastC
    if (siteDirection !== c.direction) { sites = Array.from({length:pos.count},(_,i)=>prepareSite(pos.getX(i),pos.getZ(i),c.direction)); siteDirection = c.direction }
    const e = exposure(p,c)
    fromNormals.set(normals.array)
    for (let i = 0; i < pos.count; i++) {
      goal[i] = erodeSite(sites[i]!, e, c, p)
      goalCrackWeight[i]=crackPatchMask[i]?phase.cracks*smooth(phase.waterLevel+.2,phase.waterLevel+3,sites[i]!.depositedTop)*initialCrackVisibility(sites[i]!.depositedTop-goal[i]!):0
      fromCrackWeight[i]=crackWeight.getX(i);crackWeight.setX(i,goalCrackWeight[i]!)
      current[i] = pos.getY(i)
      pos.setY(i, goal[i]!)
    }
    geometry.computeVertexNormals(); toNormals.set(normals.array)
    if (!(instant || lastP < 0)) { for (let i=0;i<pos.count;i++){pos.setY(i,current[i]!);crackWeight.setX(i,fromCrackWeight[i]!)} normals.array.set(fromNormals) }
    tween = instant || lastP < 0 ? 1 : 0
    attachSurfaceObjects()
    pos.needsUpdate = true; normals.needsUpdate = true;crackWeight.needsUpdate=true
    lastP = p; lastC = key
    return changed
  }
  function animate(dt: number) {
    if (tween >= 1) return false
    tween = Math.min(1, tween + dt * 5.5)
    const t = tween * tween * (3 - 2 * tween)
    for (let i = 0; i < pos.count; i++){pos.setY(i, current[i]! + (goal[i]! - current[i]!) * t);crackWeight.setX(i,fromCrackWeight[i]!+(goalCrackWeight[i]!-fromCrackWeight[i]!)*t)}
    for(let i=0;i<normals.array.length;i++) normals.array[i]=fromNormals[i]!+(toNormals[i]!-fromNormals[i]!)*t
    pos.needsUpdate = true; normals.needsUpdate = true;crackWeight.needsUpdate=true
    attachSurfaceObjects()
    return true
  }
  return { root, mesh, update, animate, surfaceHeight, breakaway, runoff, weathering, showWeathering(amount:number){weatherUniform.value=amount},showRain(amount:number,center:THREE.Vector3){rainUniform.value=amount;rainCenter.value.copy(center)}, dispose() {
    disposed = true; texture.dispose();crackTexture.dispose();mudTexture.dispose(); loaded?.dispose()
    weathering.dispose()
    breakaway.dispose()
    runoff.dispose()
    root.traverse(obj => { if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) obj.geometry.dispose() })
    material.dispose(); pebbleMat.dispose(); sectionMat.dispose(); sites=[]
  } }
}
