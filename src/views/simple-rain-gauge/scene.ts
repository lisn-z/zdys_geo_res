import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Sky } from 'three/addons/objects/Sky.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { CameraView, GaugeScene, GaugeSceneState, PartId, ScreenPoint } from './types'

// One world unit = 100 mm. Both collectors have a 200 mm internal diameter.
// The bottle's 100 mm diameter gives exactly one quarter of the collector area.
const MM = 0.01
const LEFT = -1.65
const RIGHT = 1.65
const L_FLOOR = 3.55
const R_FLOOR = 0.55
const MOUTH = 4.9
const PARTS: PartId[] = ['base', 'cylinder', 'scale', 'bottle', 'funnel', 'shield']
const TARGETS: Record<PartId, THREE.Vector3> = {
  base: new THREE.Vector3(LEFT, 0.4, 0.25),
  cylinder: new THREE.Vector3(LEFT, 4.1, 0),
  scale: new THREE.Vector3(LEFT, 4.03, 1.08),
  bottle: new THREE.Vector3(RIGHT, 2.2, 0),
  funnel: new THREE.Vector3(RIGHT, 4.58, 0),
  shield: new THREE.Vector3(RIGHT, 2.8, 0),
}

interface Flight { start: number; from: THREE.Vector3; to: THREE.Vector3; targetFrom: THREE.Vector3; targetTo: THREE.Vector3 }
interface Water { root: THREE.Group; body: THREE.Mesh; surface: THREE.Mesh; meniscus: THREE.Mesh; floor:number; multiplier:number; radius:number; level:number }

export function createGaugeScene(host: HTMLElement): GaugeScene {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(39, 1, 0.08, 6000)
  const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:false, logarithmicDepthBuffer:true, preserveDrawingBuffer:true, powerPreference:'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.73
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none;'
  renderer.domElement.setAttribute('aria-label', '室外气象园中的敞口雨量筒与改进雨量计，拖动旋转，滚轮缩放')
  host.appendChild(renderer.domElement)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.085
  controls.minDistance = 3.2
  controls.maxDistance = 23
  controls.maxPolarAngle = Math.PI * 0.5
  controls.minPolarAngle = 0.12
  controls.enablePan = true
  controls.screenSpacePanning = true
  const geometrySet = new Set<THREE.BufferGeometry>()
  const materialSet = new Set<THREE.Material>()
  const textureSet = new Set<THREE.Texture>()
  let disposed = false
  let frame = 0
  let width = 1
  let height = 1
  let resizePending = true
  let lastLayoutCheck = 0
  let flight: Flight | null = null
  let state: GaugeSceneState = { phase:'build',installed:[],selected:'base',rainActive:false,rainProgress:0,rainfall:25,openReading:0,improvedReading:0,delayHours:0,evaporationActive:false,compare:false,calibrated:false }
  let dragPart: PartId | null = null
  let dragValid = false
  const pointerNdc = new THREE.Vector2()
  const raycaster = new THREE.Raycaster()
  const dragPlane = new THREE.Plane()
  const dragWorld = new THREE.Vector3()
  const temp = new THREE.Vector3()
  const dummy = new THREE.Object3D()
  const nowStart = performance.now()

  function geo<T extends THREE.BufferGeometry>(g:T):T { geometrySet.add(g); return g }
  function mat<T extends THREE.Material>(m:T):T { materialSet.add(m); return m }
  function tex<T extends THREE.Texture>(t:T):T { textureSet.add(t); return t }
  function mesh(g:THREE.BufferGeometry,m:THREE.Material,parent:THREE.Object3D,x=0,y=0,z=0,shadow=true) {
    const o = new THREE.Mesh(g,m); o.position.set(x,y,z); o.castShadow=shadow; o.receiveShadow=true; parent.add(o); return o
  }
  const steel = mat(new THREE.MeshStandardMaterial({color:0x9eaeb4,metalness:0.87,roughness:0.29}))
  const darkSteel = mat(new THREE.MeshStandardMaterial({color:0x253941,metalness:0.72,roughness:0.35}))
  const enamel = mat(new THREE.MeshStandardMaterial({color:0xd2d6cf,metalness:0.33,roughness:0.34,side:THREE.DoubleSide}))
  const brass = mat(new THREE.MeshStandardMaterial({color:0xcbb17a,metalness:0.78,roughness:0.3}))
  const rubber = mat(new THREE.MeshStandardMaterial({color:0x243238,roughness:0.83}))
  const glass = mat(new THREE.MeshPhysicalMaterial({color:0xd5eced,metalness:0,roughness:0.055,transmission:0.24,thickness:0.045,ior:1.47,transparent:true,opacity:0.19,side:THREE.DoubleSide,depthWrite:false,clearcoat:1,clearcoatRoughness:0.05}))
  const glassRim = mat(new THREE.MeshPhysicalMaterial({color:0xe2f4ed,metalness:0,roughness:0.09,transparent:true,opacity:0.52,transmission:0.18,depthWrite:false}))
  const model = new THREE.Group(); scene.add(model)
  const groups = Object.fromEntries(PARTS.map(p=>[p,new THREE.Group()])) as Record<PartId,THREE.Group>
  PARTS.forEach(p=>{groups[p].name=p;groups[p].visible=false;model.add(groups[p])})
  const ringGeo = (r:number,t:number) => geo(new THREE.TorusGeometry(r,t,10,96))
  function ring(parent:THREE.Object3D,r:number,t:number,y:number,x:number,m:THREE.Material,z=0) { const o=mesh(ringGeo(r,t),m,parent,x,y,z,false);o.rotation.x=Math.PI/2;return o }
  function bar(parent:THREE.Object3D,a:THREE.Vector3,b:THREE.Vector3,r:number,m:THREE.Material) { const d=b.clone().sub(a);const o=mesh(geo(new THREE.CylinderGeometry(r,r,d.length(),12)),m,parent);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());return o }
  function box(parent:THREE.Object3D,w:number,h:number,d:number,x:number,y:number,z:number,m:THREE.Material) {return mesh(geo(new THREE.BoxGeometry(w,h,d)),m,parent,x,y,z)}

  // Environment is generated locally: no remote models or textures are required.
  const room = new RoomEnvironment()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const environment = pmrem.fromScene(room,0.06)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.55
  room.dispose(); pmrem.dispose()
  const sky = new Sky(); sky.scale.setScalar(3000);scene.add(sky)
  const skyUniforms = sky.material.uniforms
  skyUniforms.lessonSunlight={value:0}
  if(skyUniforms.turbidity) skyUniforms.turbidity.value=13
  if(skyUniforms.rayleigh) skyUniforms.rayleigh.value=0.8
  if(skyUniforms.mieCoefficient) skyUniforms.mieCoefficient.value=0.026
  if(skyUniforms.mieDirectionalG) skyUniforms.mieDirectionalG.value=0.7
  if(skyUniforms.sunPosition) skyUniforms.sunPosition.value.set(-35,60,-25)
  if(skyUniforms.showSunDisc) skyUniforms.showSunDisc.value=0
  // Continuous three-dimensional noise avoids rectangular cells or seams on the sky dome.
  sky.material.fragmentShader=sky.material.fragmentShader.replace('void main() {', `
    uniform float lessonSunlight;
    float cloudHash3( vec3 p ) {
      p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
      p += dot( p, p.yxz + 33.33 );
      return fract( ( p.x + p.y ) * p.z );
    }
    float cloudNoise3( vec3 p ) {
      vec3 i = floor( p );
      vec3 f = fract( p );
      f = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
      return mix(
        mix( mix( cloudHash3( i ), cloudHash3( i + vec3(1,0,0) ), f.x ), mix( cloudHash3( i + vec3(0,1,0) ), cloudHash3( i + vec3(1,1,0) ), f.x ), f.y ),
        mix( mix( cloudHash3( i + vec3(0,0,1) ), cloudHash3( i + vec3(1,0,1) ), f.x ), mix( cloudHash3( i + vec3(0,1,1) ), cloudHash3( i + vec3(1,1,1) ), f.x ), f.y ), f.z );
    }
    float cloudFractal( vec3 p ) {
      float value = 0.0;
      float amplitude = 0.53;
      mat3 rotation = mat3( 0.00,0.80,0.60, -0.80,0.36,-0.48, -0.60,-0.48,0.64 );
      for ( int octave=0; octave<4; octave++ ) {
        value += amplitude * cloudNoise3( p );
        p = rotation * p * 2.14 + vec3( 7.3, 13.7, 3.1 );
        amplitude *= 0.48;
      }
      return value;
    }
    void main() {
  `)
  // Sky luminance is bounded separately from apparatus lighting; no fog or white horizon.
  sky.material.fragmentShader=sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', `
    float skyHeight = max( direction.y, 0.0 );
    vec3 cloudPosition = direction * 4.7 + vec3( 12.4 + time * 0.0015, 9.7, 23.1 );
    vec3 warp = vec3( cloudNoise3(cloudPosition*.61), cloudNoise3(cloudPosition*.61+17.1), cloudNoise3(cloudPosition*.61+31.7) );
    float cloudField = cloudFractal( cloudPosition + warp * 2.4 );
    float cloudCover = smoothstep( 0.27, 0.70, cloudField );
    vec3 blueGrey = mix( vec3( 0.245, 0.300, 0.335 ), vec3( 0.115, 0.175, 0.240 ), smoothstep( 0.0, 0.85, skyHeight ) );
    vec3 cloudShade = mix( vec3( 0.205, 0.240, 0.270 ), vec3( 0.350, 0.380, 0.405 ), smoothstep( 0.24, 0.76, cloudField ) );
    vec3 daylightBlue = mix( vec3(0.245,0.305,0.350), vec3(0.125,0.225,0.355), smoothstep(0.0,0.85,skyHeight) );
    vec3 skyBase = mix( blueGrey, daylightBlue, lessonSunlight );
    vec3 overcast = mix( skyBase, cloudShade, (0.30 + cloudCover * 0.64) * mix(1.0,0.38,lessonSunlight) );
    overcast = mix( vec3( 0.255, 0.295, 0.320 ), overcast, smoothstep( 0.0, 0.12, skyHeight ) );
    gl_FragColor = vec4( overcast, 1.0 );
  `)
  sky.renderOrder=-100;sky.material.depthTest=false;sky.material.depthWrite=false
  materialSet.add(sky.material);geometrySet.add(sky.geometry)
  scene.add(new THREE.HemisphereLight(0xdce6eb,0x6a7471,1.45))
  const sun=new THREE.DirectionalLight(0xeef3f5,1.45);sun.position.set(-6,14,8);sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-10;sun.shadow.camera.right=10;sun.shadow.camera.top=10;sun.shadow.camera.bottom=-10;sun.shadow.camera.far=40;sun.shadow.bias=-0.0004;sun.shadow.normalBias=0.025;sun.shadow.radius=3
  sun.target.position.set(0,2,0);scene.add(sun,sun.target)
  const fill=new THREE.DirectionalLight(0xc7dde7,0.55);fill.position.set(5,7,-8);scene.add(fill)

  let seed=12751
  function random(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
  function texture(kind:'concrete'|'grass') {
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512
    const c=canvas.getContext('2d')!
    c.fillStyle=kind==='concrete'?'#a2aaa9':'#7d9083';c.fillRect(0,0,512,512)
    if(kind==='grass'){
      for(let i=0;i<38;i++){const x=random()*512,y=random()*512,r=30+random()*100;const gradient=c.createRadialGradient(x,y,0,x,y,r);gradient.addColorStop(0,i%2?'rgba(47,71,59,.15)':'rgba(154,169,150,.20)');gradient.addColorStop(1,'rgba(92,115,101,0)');c.fillStyle=gradient;c.fillRect(x-r,y-r,r*2,r*2)}
    }
    for(let i=0;i<31000;i++){const x=random()*512,y=random()*512,v=Math.floor(95+random()*80);c.fillStyle=kind==='concrete'?`rgba(${v},${v+4},${v+6},${0.04+random()*.12})`:`rgba(${75+random()*55},${92+random()*55},${81+random()*49},.36)`;c.fillRect(x,y,kind==='grass'?.65:random()*2,kind==='grass'?2+random()*7:random()*2)}
    const t=tex(new THREE.CanvasTexture(canvas));t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(kind==='concrete'?5:24,kind==='concrete'?3:24);t.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),4);return t
  }
  // Environmental dimensions below are in metres, converted to the apparatus scale.
  const garden=new THREE.Group();garden.scale.setScalar(10);scene.add(garden)
  const concreteMap=texture('concrete')
  const grassMap=texture('grass')
  const groundMat=mat(new THREE.MeshStandardMaterial({color:0xc3cec6,map:grassMap,bumpMap:grassMap,bumpScale:.038,roughness:1}))
  mesh(geo(new THREE.BoxGeometry(400,.2,400)),groundMat,garden,0,-.28,0,false)
  const concrete=mat(new THREE.MeshStandardMaterial({map:concreteMap,bumpMap:concreteMap,bumpScale:.014,color:0xa9b2b2,roughness:.87}))
  box(garden,3,.193,2.2,0,-.084,0,concrete)
  const jointMat=mat(new THREE.MeshStandardMaterial({color:0x6b797a,roughness:1}))
  for(let x=-1;x<=1;x+=.5)box(garden,.0015,.0004,2.2,x,.0127,0,jointMat)
  for(let z=-.75;z<=.75;z+=.5)box(garden,3,.0004,.0015,0,.0127,z,jointMat)
  // Gravel border and an access path ground the station in an outdoor school garden.
  const stoneMat=mat(new THREE.MeshStandardMaterial({color:0x8d9899,roughness:1}))
  const stones=new THREE.InstancedMesh(geo(new THREE.DodecahedronGeometry(.012,0)),stoneMat,2100)
  for(let i=0;i<2100;i++){const side=i%4;const px=side<2?(random()-.5)*3.3:(side===2?-1.62:1.62)+(random()-.5)*.18;const pz=side<2?(side===0?-1.22:1.22)+(random()-.5)*.18:(random()-.5)*2.5;dummy.position.set(px,-.176,pz);dummy.rotation.set(random()*3,random()*3,random()*3);dummy.scale.set(.55+random()*.7,.3+random()*.4,.55+random()*.7);dummy.updateMatrix();stones.setMatrixAt(i,dummy.matrix)}
  stones.receiveShadow=true;garden.add(stones)
  const pathMat=mat(new THREE.MeshStandardMaterial({color:0x929e9f,map:concreteMap,bumpMap:concreteMap,bumpScale:.014,roughness:.93}))
  const curbMat=mat(new THREE.MeshStandardMaterial({color:0x748285,roughness:.86}))
  // Low paving, drainage and clipped lawns describe a modest observation garden.
  box(garden,1.1,.125,14,-2.35,-.1175,4,pathMat)
  box(garden,12,.125,.9,3,-.1175,-3.5,pathMat)
  for(let z=-2.8;z<11;z+=.7)box(garden,1.1,.0005,.003,-2.35,-.054,z,jointMat)
  for(let x=-2.7;x<9;x+=.7)box(garden,.003,.0005,.9,x,-.054,-3.5,jointMat)
  for(const x of [-1.78,1.78])box(garden,.055,.13,2.8,x,-.12,0,curbMat)
  for(const z of [-1.38,1.38])box(garden,3.56,.13,.055,0,-.12,z,curbMat)
  const drainMat=mat(new THREE.MeshStandardMaterial({color:0x374b51,metalness:.55,roughness:.66}))
  box(garden,3.1,.105,.12,0,-.128,1.18,curbMat)
  box(garden,3.1,.006,.035,0,-.075,1.18,drainMat)
  for(let x=-1.5;x<1.5;x+=.045)box(garden,.007,.008,.035,x,-.069,1.18,steel)
  // A second small instrument pad sits along the access path, well away from both collectors.
  box(garden,1.65,.15,1.5,-5.8,-.105,-4.1,concrete)
  for(let z=-11;z<-6.5;z+=1.55)box(garden,1.35,.16,1.35,7.7,-.1,z,pathMat)
  const fenceMat=mat(new THREE.MeshStandardMaterial({color:0x64716c,metalness:.45,roughness:.68}))
  for(let x=-17;x<=17;x+=2.6){bar(garden,new THREE.Vector3(x,-.18,-10),new THREE.Vector3(x,1.07,-10),.035,fenceMat)}
  for(const y of [.35,.95])bar(garden,new THREE.Vector3(-18,y,-10),new THREE.Vector3(18,y,-10),.022,fenceMat)
  const bark=mat(new THREE.MeshStandardMaterial({color:0x424639,roughness:1}))
  // Small, individually shaded leaf clusters form broken silhouettes rather than solid balls.
  const leafGeo=geo(new THREE.IcosahedronGeometry(1,0))
  const foliage=mat(new THREE.MeshStandardMaterial({color:0xffffff,roughness:1}))
  const treeCount=18,leavesPerTree=920
  const leaves=new THREE.InstancedMesh(leafGeo,foliage,treeCount*leavesPerTree)
  const leafColors=[0x283c2e,0x344a35,0x40533c,0x4b5d42,0x526149].map(c=>new THREE.Color(c))
  for(let i=0;i<treeCount;i++){
    const tx=-40+i*4.6+(random()-.5)*1.5,tz=-39-random()*18,th=6+random()*2
    bar(garden,new THREE.Vector3(tx,-.18,tz),new THREE.Vector3(tx+.12,th*.85,tz),.1+random()*.05,bark)
    const branches:Array<THREE.Vector3>=[]
    for(let n=0;n<7;n++){
      const a=n*Math.PI*2/7+random()*.6,reach=.65+random()*.75
      const tip=new THREE.Vector3(tx+Math.cos(a)*reach,th*.64+random()*1.5,tz+Math.sin(a)*reach)
      branches.push(tip);bar(garden,new THREE.Vector3(tx,th*.43+n*.12,tz),tip,.027+random()*.02,bark)
    }
    for(let n=0;n<leavesPerTree;n++){
      const branch=branches[n%branches.length]!,angle=random()*Math.PI*2,vertical=random()*2-1,rad=Math.cbrt(random())
      const horizontal=Math.sqrt(1-vertical*vertical)*rad
      dummy.position.set(branch.x+Math.cos(angle)*horizontal*(.72+random()*.33),branch.y+vertical*rad*1.05,branch.z+Math.sin(angle)*horizontal*(.7+random()*.3))
      dummy.rotation.set(random()*Math.PI,random()*Math.PI,random()*Math.PI)
      const size=.055+random()*.09;dummy.scale.set(size*1.45,size*.72,size);dummy.updateMatrix()
      leaves.setMatrixAt(i*leavesPerTree+n,dummy.matrix);leaves.setColorAt(i*leavesPerTree+n,leafColors[(n+i)%leafColors.length]!)
    }
  }
  leaves.instanceMatrix.needsUpdate=true;if(leaves.instanceColor)leaves.instanceColor.needsUpdate=true;garden.add(leaves)
  const building=mat(new THREE.MeshStandardMaterial({color:0x828d8b,map:concreteMap,roughness:.93}))
  const windowMat=mat(new THREE.MeshStandardMaterial({color:0x3c5057,roughness:.38,metalness:.23}))
  const windowFrame=mat(new THREE.MeshStandardMaterial({color:0x72817f,roughness:.65,metalness:.1}))
  const wallTrim=mat(new THREE.MeshStandardMaterial({color:0x697879,roughness:.82}))
  const campus=new THREE.Group();campus.scale.setScalar(1.82);campus.position.set(7.5,0,13.7);garden.add(campus)
  box(campus,22,5.5,6,-9,2.6,-46,building)
  function campusWindow(x:number,y:number,wallFront:number,w=1.06,h=.96){
    const border=.055,frameZ=wallFront+.09,glassZ=wallFront+.07
    // Four solid frame members surround the glazing; no overlapping full back plate.
    for(const dx of [-1,1])box(campus,border,h,.08,x+dx*(w-border)/2,y,frameZ,windowFrame)
    for(const dy of [-1,1])box(campus,w-border*2,border,.08,x,y+dy*(h-border)/2,frameZ,windowFrame)
    box(campus,w-border*2,h-border*2,.025,x,y,glassZ,windowMat)
    box(campus,.028,h-border*2,.08,x,y,frameZ,windowFrame)
    box(campus,w+.08,.05,.18,x,y-h/2-.025,wallFront+.085,wallTrim)
  }
  for(let x=-19;x<1;x+=1.65)for(let y=1.1;y<5;y+=1.55)campusWindow(x,y,-43)
  for(const y of [.18,1.8,3.35])box(campus,22.1,.085,.13,-9,y,-42.96,wallTrim)
  box(campus,22.35,.17,6.35,-9,5.48,-46,wallTrim)
  box(campus,22.16,.12,.15,-9,5.65,-42.93,building)
  box(campus,7,4.2,10,4.2,1.96,-47.3,building)
  box(campus,7.25,.16,10.3,4.2,4.15,-47.3,wallTrim)
  for(let x=1.8;x<7;x+=1.55)for(const y of [1.1,2.75])campusWindow(x,y,-42.3,1.02)
  box(campus,2.8,.15,1.5,-8.2,2.45,-42.5,wallTrim)
  // A modest weather screen and mast provide geographical context without extra interactions.
  const screenMat=mat(new THREE.MeshStandardMaterial({color:0xc8cec1,roughness:.7}))
  for(const x of [-6.2,-5.4])for(const z of [-4.5,-3.7])bar(garden,new THREE.Vector3(x,-.03,z),new THREE.Vector3(x,1.1,z),.035,screenMat)
  box(garden,1.15,.07,1.15,-5.8,.82,-4.1,screenMat)
  for(let y=.9;y<1.42;y+=.09)box(garden,1.05,.035,.95,-5.8,y,-4.1,screenMat)
  box(garden,1.3,.08,1.2,-5.8,1.48,-4.1,screenMat)
  // A 45 cm bench is a quiet human-scale reference, outside the unobstructed catchment.
  const benchWood=mat(new THREE.MeshStandardMaterial({color:0x6c7775,roughness:.87}))
  for(const x of [3.9,5.3])for(const z of [-4.65,-4.25])box(garden,.045,.43,.045,x,.035,z,darkSteel)
  for(const z of [-4.68,-4.51,-4.34])box(garden,1.75,.045,.14,4.6,.2475,z,benchWood)
  bar(garden,new THREE.Vector3(15,-.18,-18),new THREE.Vector3(15,5.2,-18),.035,steel)
  bar(garden,new THREE.Vector3(14.35,4.9,-18),new THREE.Vector3(15.65,4.9,-18),.02,steel)

  // 01. Common rigid base and a raised cradle for the short open cylinder.
  const base=groups.base
  box(base,6.7,.16,2.8,0,.22,0,darkSteel)
  box(base,6.55,.035,2.65,0,.315,0,steel)
  for(const x of [-2.85,2.85])for(const z of [-1.08,1.08]){
    mesh(geo(new THREE.CylinderGeometry(.115,.13,.08,24)),rubber,base,x,.12,z)
    mesh(geo(new THREE.CylinderGeometry(.058,.058,.035,6)),brass,base,x,.35,z)
    ring(base,.08,.012,.335,x,steel,z)
  }
  for(const dx of [-.62,.62]){
    bar(base,new THREE.Vector3(LEFT+dx,.34,-.35),new THREE.Vector3(LEFT+dx,3.42,-.35),.055,steel)
    box(base,.26,.04,.35,LEFT+dx,.35,-.35,darkSteel)
  }
  bar(base,new THREE.Vector3(LEFT-.62,1.1,-.35),new THREE.Vector3(LEFT+.62,2.8,-.35),.028,darkSteel)
  bar(base,new THREE.Vector3(LEFT+.62,1.1,-.35),new THREE.Vector3(LEFT-.62,2.8,-.35),.028,darkSteel)
  mesh(geo(new THREE.CylinderGeometry(1.11,1.11,.09,96)),steel,base,LEFT,3.465,0)
  mesh(geo(new THREE.CylinderGeometry(1.03,1.03,.025,96)),rubber,base,LEFT,3.522,0)
  ring(base,.67,.045,.4,RIGHT,rubber)
  ring(base,1.12,.035,.39,RIGHT,steel)
  for(const dx of [-.85,.85])box(base,.13,.12,.32,RIGHT+dx,.4,0,steel)

  // 02. Straight, open, constant-section cylinder; no funnel on this side.
  const cylinder=groups.cylinder
  const cylinderProfile=[new THREE.Vector2(0,.015),new THREE.Vector2(1.035,.015),new THREE.Vector2(1.035,MOUTH-L_FLOOR+.04),new THREE.Vector2(1,MOUTH-L_FLOOR+.04),new THREE.Vector2(1,.04),new THREE.Vector2(0,.04)]
  const openGlass=mesh(geo(new THREE.LatheGeometry(cylinderProfile,96)),glass,cylinder,LEFT,L_FLOOR-.04,0,false);openGlass.renderOrder=4
  ring(cylinder,1.018,.025,MOUTH,LEFT,glassRim)
  ring(cylinder,1.018,.021,L_FLOOR+.015,LEFT,glassRim)
  // Fine vertical highlights retain the glass silhouette against both sky and water.
  for(const a of [-1.03,1.03])bar(cylinder,new THREE.Vector3(LEFT+Math.sin(a)*1.028,L_FLOOR+.06,Math.cos(a)*1.028),new THREE.Vector3(LEFT+Math.sin(a)*1.028,MOUTH-.05,Math.cos(a)*1.028),.006,glassRim)

  function labelTexture(text:string,subtitle:string,ink='#e4e9e5',background='#273a40') {
    const c=document.createElement('canvas');c.width=768;c.height=192
    const ctx=c.getContext('2d')!;ctx.fillStyle=background;ctx.fillRect(0,0,768,192);ctx.fillStyle=ink;ctx.textAlign='center';ctx.font='600 61px sans-serif';ctx.fillText(text,384,84);ctx.fillStyle=background==='#273a40'?'#a9c2c4':'#526568';ctx.font='29px sans-serif';ctx.fillText(subtitle,384,143)
    const t=tex(new THREE.CanvasTexture(c));t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t
  }
  function plaque(parent:THREE.Object3D,text:string,sub:string,x:number,y:number,z:number,w:number) {
    const material=mat(new THREE.MeshStandardMaterial({map:labelTexture(text,sub),roughness:.7,metalness:.1}))
    const p=mesh(geo(new THREE.PlaneGeometry(w,w/4)),material,parent,x,y,z,false);return p
  }
  for(const x of [LEFT,RIGHT]){
    box(base,1.67,.46,.04,x,.64,1.16,darkSteel)
    for(const dx of [-.5,.5])bar(base,new THREE.Vector3(x+dx,.33,1.16),new THREE.Vector3(x+dx,.44,1.16),.025,steel)
  }
  plaque(base,'敞口雨量筒','OPEN CYLINDER',LEFT,.64,1.185,1.6)
  plaque(base,'改进雨量计','FUNNEL GAUGE',RIGHT,.64,1.185,1.6)
  // 03. Every tick is a rainfall value; 10 mm equals .1 world unit on the left.
  function makeScale(parent:THREE.Object3D,x:number,floor:number,radius:number,multiplier:number,wide:number) {
    const span=80*MM*multiplier,headSpace=multiplier===1?.15:.16,bottomSpace=multiplier===1?.022:.03
    const h=span+headSpace+bottomSpace
    const canvas=document.createElement('canvas');canvas.height=2048;canvas.width=Math.round(canvas.height*wide/h)
    const pixels=canvas.height/h
    const c=canvas.getContext('2d')!;c.fillStyle='#f1eddf';c.fillRect(0,0,canvas.width,canvas.height)
    const fontHeight=multiplier===1?.08:.11,headerHeight=multiplier===1?.061:.08
    c.fillStyle='#162d32';c.textAlign='right';c.textBaseline='middle';c.font=`600 ${headerHeight*pixels}px sans-serif`;c.fillText('mm',canvas.width-.02*pixels,headSpace*.31*pixels)
    for(let mm=0;mm<=80;mm++){
      const y=(headSpace+(80-mm)*MM*multiplier)*pixels;const major=mm%10===0,medium=mm%5===0
      const tickWidth=wide*(major?.36:medium?.26:.13)*pixels,tickHeight=(major?.0028:medium?.002:.0011)*pixels
      c.fillStyle=major?'#112a30':medium?'#27454a':'#58706d';c.fillRect(0,y-tickHeight/2,tickWidth,tickHeight)
      if(major){c.fillStyle='#102b31';c.font=`600 ${fontHeight*pixels}px sans-serif`;c.fillText(String(mm),canvas.width-.02*pixels,y-(mm===0?fontHeight*.19*pixels:0))}
    }
    const t=tex(new THREE.CanvasTexture(canvas));t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8
    const m=mat(new THREE.MeshStandardMaterial({map:t,color:0xffffff,roughness:.64,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
    const attachedRadius=radius+.002,angle=wide/attachedRadius
    const p=mesh(geo(new THREE.CylinderGeometry(attachedRadius,attachedRadius,h,48,1,true,-angle/2,angle)),m,parent,x,floor+(span+headSpace-bottomSpace)/2,0,false)
    return p
  }
  makeScale(groups.scale,LEFT,L_FLOOR,1.035,1,.31)
  for(const mm of [0,20,40,60,80]){
    const mark=mesh(geo(new THREE.TorusGeometry(1.04,.004,5,96,Math.PI*.72)),mat(new THREE.MeshBasicMaterial({color:0x506766,transparent:true,opacity:.47})),groups.scale,LEFT,L_FLOOR+mm*MM,0,false);mark.rotation.x=Math.PI/2;mark.rotation.z=-Math.PI*.86
  }

  // 04. A cylindrical collecting bottle with one-quarter the catchment area.
  const bottle=groups.bottle
  const bottleProfile=[new THREE.Vector2(0,.0),new THREE.Vector2(.526,.0),new THREE.Vector2(.526,3.44),new THREE.Vector2(.51,3.48),new THREE.Vector2(.23,3.60),new THREE.Vector2(.23,3.74),new THREE.Vector2(.205,3.74),new THREE.Vector2(.205,3.62),new THREE.Vector2(.5,3.46),new THREE.Vector2(.5,.035),new THREE.Vector2(0,.035)]
  const bottleGlass=mesh(geo(new THREE.LatheGeometry(bottleProfile,96)),glass,bottle,RIGHT,R_FLOOR-.035,0,false);bottleGlass.renderOrder=4
  ring(bottle,.51,.022,R_FLOOR+.02,RIGHT,glassRim)
  for(const y of [4.18,4.22])ring(bottle,.222,.012,y,RIGHT,glassRim)
  const bottleScale=new THREE.Group();bottle.add(bottleScale)
  makeScale(bottleScale,RIGHT,R_FLOOR,.526,4,.34)
  // 05. Metal funnel rim has the exact same clear 200 mm aperture as the cylinder.
  const funnel=groups.funnel
  const fp=[new THREE.Vector2(.17,4.04),new THREE.Vector2(.17,4.25),new THREE.Vector2(1,MOUTH),new THREE.Vector2(1.035,MOUTH),new THREE.Vector2(.197,4.235),new THREE.Vector2(.197,4.04)]
  mesh(geo(new THREE.LatheGeometry(fp,96)),steel,funnel,RIGHT,0,0)
  ring(funnel,1.017,.025,MOUTH,RIGHT,steel)
  ring(funnel,.187,.014,4.04,RIGHT,steel)
  ring(funnel,.218,.025,4.245,RIGHT,rubber)
  // Small supporting lugs bridge the funnel to the outer case when fitted.
  for(const a of [Math.PI*.5,Math.PI,Math.PI*1.5]){
    const px=RIGHT+Math.sin(a)*1.04,pz=Math.cos(a)*1.04
    box(funnel,.10,.12,.10,px,4.8,pz,darkSteel)
  }
  // 06. Real metal outer shell with a front cutaway so collected water stays visible.
  const shield=groups.shield
  const shell=mesh(geo(new THREE.CylinderGeometry(1.13,1.13,4.34,96,1,true,Math.PI/3,Math.PI*4/3)),enamel,shield,RIGHT,2.57,0)
  shell.castShadow=true
  const innerShell=mesh(geo(new THREE.CylinderGeometry(1.095,1.095,4.34,96,1,true,Math.PI/3,Math.PI*4/3)),steel,shield,RIGHT,2.57,0)
  innerShell.material=mat(new THREE.MeshStandardMaterial({color:0x899b9c,metalness:.7,roughness:.42,side:THREE.DoubleSide}))
  for(const y of [.4,4.74]){
    const edge=mesh(geo(new THREE.TorusGeometry(1.113,.024,8,96,Math.PI*4/3)),steel,shield,RIGHT,y,0);edge.rotation.x=Math.PI/2;edge.rotation.z=Math.PI/6
  }
  for(const a of [Math.PI/3,Math.PI*5/3])bar(shield,new THREE.Vector3(RIGHT+Math.sin(a)*1.113,.4,Math.cos(a)*1.113),new THREE.Vector3(RIGHT+Math.sin(a)*1.113,4.74,Math.cos(a)*1.113),.024,steel)
  for(const z of [-.65,.65])bar(shield,new THREE.Vector3(RIGHT+1.16,2.6,z*.35),new THREE.Vector3(RIGHT+1.3,2.85,z*.35),.028,steel)
  bar(shield,new THREE.Vector3(RIGHT+1.3,2.85,-.23),new THREE.Vector3(RIGHT+1.3,2.85,.23),.028,steel)

  const waterNormalCanvas=document.createElement('canvas');waterNormalCanvas.width=128;waterNormalCanvas.height=128
  const normalCtx=waterNormalCanvas.getContext('2d')!;const imageData=normalCtx.createImageData(128,128)
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){const i=(y*128+x)*4;imageData.data[i]=128+Math.sin(x*.26+y*.13)*16+Math.cos(y*.38)*7;imageData.data[i+1]=128+Math.sin(y*.21+x*.11)*15;imageData.data[i+2]=251;imageData.data[i+3]=255}
  normalCtx.putImageData(imageData,0,0)
  const normalMap=tex(new THREE.CanvasTexture(waterNormalCanvas));normalMap.wrapS=normalMap.wrapT=THREE.RepeatWrapping;normalMap.repeat.set(3,3)
  const waterMat=mat(new THREE.MeshPhysicalMaterial({color:0x36a0bc,metalness:.03,roughness:.12,transparent:true,opacity:.63,transmission:.14,ior:1.333,thickness:.4,clearcoat:1,depthWrite:false}))
  const surfaceMat=mat(new THREE.MeshPhysicalMaterial({color:0x68c1ce,metalness:.24,roughness:.14,transparent:true,opacity:.83,transmission:.1,ior:1.333,normalMap,normalScale:new THREE.Vector2(.13,.13),clearcoat:1,side:THREE.DoubleSide,depthWrite:false}))
  const meniscusMat=mat(new THREE.MeshBasicMaterial({color:0xb9eceb,transparent:true,opacity:.66,depthWrite:false}))
  function makeWater(x:number,radius:number,floor:number,multiplier:number):Water {
    const root=new THREE.Group();scene.add(root);root.position.x=x
    const body=mesh(geo(new THREE.CylinderGeometry(radius,radius,1,96,1,true)),waterMat,root,0,floor,0,false);body.renderOrder=5
    // A shallow concave meniscus: read the central, lowest level, not the wall's raised edge.
    const waterProfile=[new THREE.Vector2(0,0),new THREE.Vector2(radius*.86,0),new THREE.Vector2(radius*.92,.001),new THREE.Vector2(radius*.965,.004),new THREE.Vector2(radius*.99,.009),new THREE.Vector2(radius,.014)]
    const surface=mesh(geo(new THREE.LatheGeometry(waterProfile,128)),surfaceMat,root,0,floor,0,false);surface.renderOrder=6
    const meniscus=ring(root,radius-.003,.003,floor+.014,0,meniscusMat);meniscus.renderOrder=7
    return {root,body,surface,meniscus,floor,multiplier,radius,level:0}
  }
  const openWater=makeWater(LEFT,.994,L_FLOOR,1)
  const improvedWater=makeWater(RIGHT,.494,R_FLOOR,4)
  const spoutStream=mesh(geo(new THREE.CylinderGeometry(.014,.02,1,12)),waterMat,scene,RIGHT,3,0,false)
  spoutStream.renderOrder=5;spoutStream.visible=false

  // Target markers are independent of assembly visibility and never move with a dragged part.
  const target=new THREE.Group();scene.add(target)
  const targetMat=mat(new THREE.MeshBasicMaterial({color:0xe2b967,transparent:true,opacity:.95,depthTest:false,depthWrite:false}))
  const targetHaloMat=mat(new THREE.MeshBasicMaterial({color:0xe2b967,transparent:true,opacity:.1,depthTest:false,depthWrite:false,side:THREE.DoubleSide}))
  const targetRing=mesh(geo(new THREE.TorusGeometry(.29,.018,10,64)),targetMat,target,0,0,0,false);targetRing.renderOrder=30
  const targetHalo=mesh(geo(new THREE.CircleGeometry(.29,48)),targetHaloMat,target,0,0,0,false);targetHalo.renderOrder=29
  for(const r of [-1,1]){box(target,.09,.016,.006,r*.4,0,0,targetMat).renderOrder=30;box(target,.016,.09,.006,0,r*.4,0,targetMat).renderOrder=30}
  const targetOutline=new THREE.Group();scene.add(targetOutline)
  const outlineMat=mat(new THREE.LineBasicMaterial({color:0xd5b777,transparent:true,opacity:.25,depthWrite:false}))
  const outlineGroups=Object.fromEntries(PARTS.map(p=>[p,new THREE.Group()])) as Record<PartId,THREE.Group>
  const dragRoot=new THREE.Group();scene.add(dragRoot);dragRoot.visible=false
  const dragMat=mat(new THREE.MeshBasicMaterial({color:0xe4b96e,transparent:true,opacity:.22,wireframe:true,depthTest:false,depthWrite:false}))
  const dragGroups=Object.fromEntries(PARTS.map(p=>[p,new THREE.Group()])) as Record<PartId,THREE.Group>
  PARTS.forEach(p=>{
    targetOutline.add(outlineGroups[p]);dragRoot.add(dragGroups[p]);outlineGroups[p].visible=false;dragGroups[p].visible=false
    groups[p].traverse(o=>{if(o instanceof THREE.Mesh){
      // Small text and hardware are omitted from outlines to keep the landing zone legible.
      const local=new THREE.Matrix4();groups[p].updateMatrixWorld(true);local.copy(groups[p].matrixWorld).invert().multiply(o.matrixWorld)
      if(o.geometry.type==='PlaneGeometry')return
      const edges=geo(new THREE.EdgesGeometry(o.geometry,38));const line=new THREE.LineSegments(edges,outlineMat);line.applyMatrix4(local);outlineGroups[p].add(line)
      const ghost=new THREE.Mesh(o.geometry,dragMat);ghost.applyMatrix4(local);ghost.position.sub(TARGETS[p]);ghost.renderOrder=35;dragGroups[p].add(ghost)
    }})
  })

  const rainCount=1150
  const rainPositions=new Float32Array(rainCount*6)
  const rainData=new Float32Array(rainCount*4)
  for(let i=0;i<rainCount;i++){rainData[i*4]=(random()-.5)*13;rainData[i*4+1]=random()*11;rainData[i*4+2]=(random()-.5)*8;rainData[i*4+3]=.12+random()*.25}
  const rainGeo=geo(new THREE.BufferGeometry());rainGeo.setAttribute('position',new THREE.BufferAttribute(rainPositions,3))
  const rainMaterial=mat(new THREE.LineBasicMaterial({color:0xb5d6e2,transparent:true,opacity:.48,depthWrite:false}))
  const rain=new THREE.LineSegments(rainGeo,rainMaterial);rain.frustumCulled=false;rain.visible=false;scene.add(rain)
  const rippleGeo=geo(new THREE.RingGeometry(.87,1,48))
  const ripples:Array<{mesh:THREE.Mesh;phase:number;x:number;z:number;water:Water|null}>=[]
  for(let i=0;i<33;i++){
    const water=i<8?openWater:i<16?improvedWater:null
    const rm=mat(new THREE.MeshBasicMaterial({color:water?0xd9f8ef:0x95bfc3,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false}))
    const r=mesh(rippleGeo,rm,scene,0,0,0,false);r.rotation.x=-Math.PI/2;r.renderOrder=9
    const a=random()*Math.PI*2,rad=(water?water.radius*.64:3.3)*Math.sqrt(random())
    ripples.push({mesh:r,phase:random(),x:(water?water.root.position.x:0)+Math.cos(a)*rad,z:Math.sin(a)*rad,water})
  }
  const vaporCount=38
  const vaporPositions=new Float32Array(vaporCount*3)
  const vaporGeometry=geo(new THREE.BufferGeometry());vaporGeometry.setAttribute('position',new THREE.BufferAttribute(vaporPositions,3))
  const vaporMaterial=mat(new THREE.PointsMaterial({color:0xc3d8d4,size:.025,transparent:true,opacity:.24,depthWrite:false}))
  const vapor=new THREE.Points(vaporGeometry,vaporMaterial);vapor.visible=false;scene.add(vapor)

  function screenTarget(part:PartId):ScreenPoint {
    camera.updateMatrixWorld();const projected=TARGETS[part].clone().project(camera)
    return {x:(projected.x+1)*width/2,y:(1-projected.y)*height/2,visible:projected.z>-1&&projected.z<1&&Math.abs(projected.x)<1&&Math.abs(projected.y)<1}
  }
  function stopFlight(){flight=null}
  controls.addEventListener('start',stopFlight)
  renderer.domElement.addEventListener('pointerdown',stopFlight)
  renderer.domElement.addEventListener('wheel',stopFlight,{passive:true})
  function fly(position:THREE.Vector3,lookAt:THREE.Vector3) {
    flight={start:performance.now(),from:camera.position.clone(),to:position,targetFrom:controls.target.clone(),targetTo:lookAt}
  }
  function viewPose(view:CameraView) {
    const small=width<700
    if(view==='open'){
      if(state.phase==='measure'||state.openReading>.01&&!state.rainActive){
        const eye=L_FLOOR+(state.openReading>.01?Math.min(80,state.openReading)*MM:.35)
        return {position:new THREE.Vector3(LEFT+.06,eye,small?7.2:5.2),target:new THREE.Vector3(LEFT,eye,0)}
      }
      return {position:new THREE.Vector3(LEFT+3.2,5.75,6.6),target:new THREE.Vector3(LEFT,3.76,0)}
    }
    if(view==='improved')return {position:new THREE.Vector3(RIGHT+2.7,4.75,7.4),target:new THREE.Vector3(RIGHT,2.65,0)}
    if(view==='top')return {position:new THREE.Vector3(.7,12.7,2.5),target:new THREE.Vector3(0,2.7,0)}
    return {position:new THREE.Vector3(small?7.3:5.9,small?7.5:6.2,small?14.2:11.8),target:new THREE.Vector3(0,2.7,0)}
  }
  function setView(view:CameraView){const pose=viewPose(view);fly(pose.position,pose.target)}
  function focusPart(part:PartId){
    if(part==='base'){setView('overview');return}
    const aim=TARGETS[part].clone()
    if(part==='shield')aim.y=2.65
    const distance=part==='scale'?new THREE.Vector3(1.25,1.0,5.2):part==='funnel'?new THREE.Vector3(2.7,2.7,6.4):part==='cylinder'?new THREE.Vector3(2.6,2,6.1):new THREE.Vector3(2.7,2.2,8.2)
    fly(aim.clone().add(distance),aim)
  }
  function resize(){
    const rect=host.getBoundingClientRect();const nextWidth=Math.max(1,Math.round(rect.width)),nextHeight=Math.max(1,Math.round(rect.height))
    const changed=nextWidth!==width||nextHeight!==height;width=nextWidth;height=nextHeight
    if(changed){renderer.setSize(width,height,false);camera.aspect=width/height}
    // Read the actual UI footprint, including the mobile playback strip and hidden panel.
    // Only projection changes on resize; camera position, OrbitControls and lesson state persist.
    const page=host.closest('.rg-page')
    const panelRect=page?.querySelector('.rg-panel')?.getBoundingClientRect()
    const stepsRect=page?.querySelector('.rg-steps')?.getBoundingClientRect()
    const playbackRect=page?.querySelector('.rg-playback')?.getBoundingClientRect()
    let freeLeft=width<=600?12:18,freeRight=width-freeLeft
    let freeTop=width<=600?156:width<=850?144:110,freeBottom=height-70
    if(stepsRect&&stepsRect.width>0){
      if(width<=850)freeTop=Math.max(freeTop,stepsRect.bottom-rect.top+10)
      else freeLeft=Math.max(freeLeft,stepsRect.right-rect.left+14)
    }
    if(panelRect&&panelRect.width>0){
      if(width<=600)freeBottom=Math.min(freeBottom,panelRect.top-rect.top-12)
      else freeRight=Math.min(freeRight,panelRect.left-rect.left-14)
    }
    if(playbackRect&&playbackRect.width>0&&playbackRect.right-rect.left>freeLeft&&playbackRect.left-rect.left<freeRight)freeBottom=Math.min(freeBottom,playbackRect.top-rect.top-10)
    const freeWidth=Math.max(80,freeRight-freeLeft),freeHeight=Math.max(80,freeBottom-freeTop)
    camera.zoom=Math.max(.18,Math.min(1,freeWidth/height*1.4,freeHeight/height*1.65))
    const desiredX=freeLeft+freeWidth/2,desiredY=freeTop+freeHeight/2
    camera.setViewOffset(width,height,width/2-desiredX,height/2-desiredY,width,height)
    camera.updateProjectionMatrix();resizePending=false
  }
  const observer=new ResizeObserver(()=>{resizePending=true});observer.observe(host)
  resize()
  const initial=viewPose('overview');camera.position.copy(initial.position);controls.target.copy(initial.target);controls.update()

  function update(next:GaugeSceneState) {
    const rainJustFinished=state.rainActive&&!next.rainActive&&next.rainProgress>=.999&&next.phase==='measure'
    state={...next,installed:[...next.installed]}
    PARTS.forEach(p=>{groups[p].visible=state.installed.includes(p)})
    // Bottle graduations are revealed only after the learner has calibrated them.
    bottleScale.visible=state.calibrated
    openWater.root.visible=state.installed.includes('cylinder')
    improvedWater.root.visible=state.installed.includes('bottle')
    const activeParts=state.phase==='build'?PARTS.slice(0,3):state.phase==='improve'?PARTS.slice(3):[]
    const current=state.selected&&!state.installed.includes(state.selected)?state.selected:activeParts.find(p=>!state.installed.includes(p))??null
    target.visible=current!==null
    if(current)target.position.copy(TARGETS[current])
    PARTS.forEach(p=>{outlineGroups[p].visible=p===current})
    rain.visible=state.rainActive
    spoutStream.visible=state.rainActive&&state.installed.includes('bottle')&&state.installed.includes('funnel')
    vapor.visible=state.evaporationActive&&state.installed.includes('cylinder')&&state.openReading>.01
    if(rainJustFinished)setView('open')
  }
  function setDrag(part:PartId|null,x:number,y:number,valid:boolean){
    dragPart=part;dragValid=valid;dragRoot.visible=part!==null
    PARTS.forEach(p=>{dragGroups[p].visible=p===part})
    if(part){
      stopFlight();controls.enabled=false
      pointerNdc.set(x/width*2-1,-y/height*2+1)
      camera.getWorldDirection(temp);dragPlane.setFromNormalAndCoplanarPoint(temp,TARGETS[part]);raycaster.setFromCamera(pointerNdc,camera)
      if(raycaster.ray.intersectPlane(dragPlane,dragWorld))dragRoot.position.copy(dragWorld)
      dragMat.color.setHex(valid?0x84d7b4:0xe29278);dragMat.opacity=valid?.31:.18
      targetMat.color.setHex(valid?0x8ce3ba:0xe2b967);targetHaloMat.color.copy(targetMat.color)
    }else{controls.enabled=true;targetMat.color.setHex(0xe2b967);targetHaloMat.color.copy(targetMat.color)}
  }
  function updateWater(water:Water,reading:number,dt:number){
    const goal=Math.max(0,Math.min(80,Number.isFinite(reading)?reading:0))*MM*water.multiplier
    water.level=THREE.MathUtils.lerp(water.level,goal,1-Math.exp(-dt*10))
    const h=Math.max(.001,water.level);water.body.visible=water.surface.visible=water.meniscus.visible=water.level>.001
    water.body.scale.y=h;water.body.position.y=water.floor+h/2
    water.surface.position.y=water.floor+h;water.meniscus.position.y=water.floor+h+.014
  }
  let last=performance.now()
  function animate(now:number){
    if(disposed)return
    const dt=Math.min((now-last)/1000,.05);last=now;const t=(now-nowStart)/1000
    if(skyUniforms.time)skyUniforms.time.value=t
    if(skyUniforms.lessonSunlight){
      const targetSun=!state.rainActive&&state.sunshine==='sunny'?1:0
      skyUniforms.lessonSunlight.value=THREE.MathUtils.lerp(skyUniforms.lessonSunlight.value as number,targetSun,1-Math.exp(-dt*1.5))
      sun.intensity=1.45+(skyUniforms.lessonSunlight.value as number)*.2
    }
    if(resizePending||now-lastLayoutCheck>240){resize();lastLayoutCheck=now}
    if(flight){
      const raw=Math.min(1,(now-flight.start)/760);const ease=raw<.5?4*raw*raw*raw:1-Math.pow(-2*raw+2,3)/2
      camera.position.lerpVectors(flight.from,flight.to,ease);controls.target.lerpVectors(flight.targetFrom,flight.targetTo,ease)
      if(raw===1)flight=null
    }
    controls.update()
    target.quaternion.copy(camera.quaternion)
    targetRing.scale.setScalar(1+Math.sin(t*3)*.035)
    targetHaloMat.opacity=dragPart&&dragValid?.2:.08+Math.sin(t*2.2)*.025
    updateWater(openWater,state.openReading,dt);updateWater(improvedWater,state.improvedReading,dt)
    if(spoutStream.visible){const bottom=R_FLOOR+improvedWater.level;spoutStream.scale.y=Math.max(.001,4.03-bottom);spoutStream.position.y=(4.03+bottom)/2}
    normalMap.offset.set(t*.018,t*.012)
    if(state.rainActive){
      for(let i=0;i<rainCount;i++){
        const ri=i*4,vi=i*6;const x=rainData[ri]!,z=rainData[ri+2]!,len=rainData[ri+3]!
        let y=rainData[ri+1]!-dt*(7.5+len*10)
        const overOpen=(x-LEFT)**2+z*z<1&&state.installed.includes('cylinder')
        const overFunnel=(x-RIGHT)**2+z*z<1&&state.installed.includes('funnel')
        const floor=overOpen?openWater.floor+openWater.level:overFunnel?MOUTH:.15
        if(y<floor)y=10+random()*1.3
        rainData[ri+1]=y;rainPositions[vi]=x;rainPositions[vi+1]=y;rainPositions[vi+2]=z;rainPositions[vi+3]=x+.012;rainPositions[vi+4]=y+len;rainPositions[vi+5]=z
      }
      rainGeo.attributes.position!.needsUpdate=true
    }
    ripples.forEach(r=>{
      const material=r.mesh.material as THREE.MeshBasicMaterial
      const active=state.rainActive&&(!r.water||(r.water.root.visible&&r.water.level>.005))
      r.mesh.visible=active
      if(active){const age=(t*1.6+r.phase)%1;const scale=(r.water?.radius??1)*(.025+age*.22);r.mesh.scale.setScalar(scale);r.mesh.position.set(r.x,(r.water?r.water.floor+r.water.level:.132)+.007,r.z);material.opacity=(1-age)*.5}
    })
    if(vapor.visible){for(let i=0;i<vaporCount;i++){const age=(t*.25+i*.137)%1;vaporPositions[i*3]=LEFT+Math.sin(i*2.3+age*.7)*.7;vaporPositions[i*3+1]=L_FLOOR+openWater.level+age*1.1;vaporPositions[i*3+2]=Math.cos(i*4.1+age)*.7}vaporGeometry.attributes.position!.needsUpdate=true}
    renderer.render(scene,camera)
    frame=requestAnimationFrame(animate)
  }
  update(state)
  frame=requestAnimationFrame(animate)
  return {
    update,setView,focusPart,stopFlight,getTarget:screenTarget,setDrag,
    snapshot(){renderer.render(scene,camera);return renderer.domElement.toDataURL('image/png')},
    dispose(){
      if(disposed)return;disposed=true;cancelAnimationFrame(frame);observer.disconnect()
      controls.removeEventListener('start',stopFlight);controls.dispose()
      renderer.domElement.removeEventListener('pointerdown',stopFlight);renderer.domElement.removeEventListener('wheel',stopFlight)
      geometrySet.forEach(g=>g.dispose());materialSet.forEach(m=>m.dispose());textureSet.forEach(t=>t.dispose());environment.dispose()
      sun.shadow.dispose();renderer.renderLists.dispose();renderer.dispose();renderer.domElement.remove();scene.clear()
    },
  }
}
