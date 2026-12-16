import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { saltMaterials } from './materials'
import { createRaking, RAKE_CONTACT } from './raking'
import { createSaltDeposit } from './salt-crystals'
import { createDryingEffects } from './drying-effects'
import { dryingDayNight } from './day-night'
import type { SaltScene, SaltSceneState, SaltStage, ViewMode, ScreenPoint, ToolId } from './types'

const clamp = THREE.MathUtils.clamp
const noise = (n: number) => { const f = Math.sin(n * 127.1 + 311.7) * 43758.5453; return f - Math.floor(f) }
export const SALT_SUN_DIRECTION=new THREE.Vector3(-.69,.36,-.722).normalize()
/** Limits the complete tool footprint, including its teeth or blade corners. */
export function constrainSaltWorkPoint(point:THREE.Vector3,stage:1|4):THREE.Vector3{
  if(stage===1){point.x=clamp(point.x,-7.9,-2.1);point.z=clamp(point.z,-2.4,1.7);point.y=RAKE_CONTACT.baseY}
  else{
    const nx=(point.x+1.8)/1.30,nz=(point.z-5.4)/.72,length=Math.hypot(nx,nz)
    if(length>1){point.x=-1.8+nx/length*1.30;point.z=5.4+nz/length*.72}
    point.y=.135
  }
  return point
}

export function createSaltScene(host: HTMLElement): SaltScene {
  let disposed = false, width = 0, height = 0, raf = 0
  let state: SaltSceneState = { stage: 0, gate: 0, ebb: 0, raked: 0, drying: 0, filter: 0, compacted:0, settled:0, filled: false, water: 8, crystals: 0, gathered:0, collected: 0, sunshine: 1, wind: 3, evaporating:false, working: false, activeTool: null, transportTool:null, cargo:null, action:null }
  const scene = new THREE.Scene()
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .75
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;user-select:none;-webkit-user-select:none'
  renderer.domElement.setAttribute('aria-label', '海南儋州古法晒盐三维盐田'); host.appendChild(renderer.domElement)
  const camera = new THREE.PerspectiveCamera(42, 1, .1, 500)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true; controls.dampingFactor = .085; controls.enablePan = false
  controls.minDistance = 6; controls.maxDistance = 40; controls.minPolarAngle = .055; controls.maxPolarAngle = Math.PI * .47
  const hemis = new THREE.HemisphereLight(0xe0e9d3, 0xa09075, 1.45); scene.add(hemis)
  const sunlightDirection=SALT_SUN_DIRECTION.clone()
  const moonDirection=SALT_SUN_DIRECTION.clone().multiplyScalar(-1)
  const sun = new THREE.DirectionalLight(0xffedcb, 1.65); sun.position.copy(sunlightDirection).multiplyScalar(35); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 20, bottom: -20, near: 1, far: 70 })
  sun.shadow.normalBias = .035; sun.shadow.bias = -.00008; scene.add(sun)
  const moonlight=new THREE.DirectionalLight(0xacc7ed,0);scene.add(moonlight)
  // A warm sun sits in the illustrated sky; its local halo changes with the
  // sunshine setting without increasing exposure across the whole workshop.
  const skyMaterial=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,toneMapped:false,
    uniforms:{time:{value:0},sunshine:{value:1},night:{value:0},sunDirection:{value:sunlightDirection},moonDirection:{value:moonDirection},zenith:{value:new THREE.Color('#87b8bf')},horizon:{value:new THREE.Color('#d5ddc5')},cloud:{value:new THREE.Color('#efe7ce')},cloudShade:{value:new THREE.Color('#c4d2c1')}},
    vertexShader:'varying vec3 vWorld;void main(){vec4 p=modelMatrix*vec4(position,1.0);vWorld=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader:`varying vec3 vWorld;uniform float time,sunshine,night;uniform vec3 zenith,horizon,cloud,cloudShade,sunDirection,moonDirection;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
      float wash(vec2 p){float v=0.,a=.57;for(int i=0;i<4;i++){v+=noise(p)*a;p=mat2(.8,-.6,.6,.8)*p*2.03+3.7;a*=.46;}return v;}
      void main(){vec3 ray=normalize(vWorld-cameraPosition);float h=smoothstep(-.1,.86,ray.y);vec3 c=mix(horizon,zenith,h);
        vec2 p=ray.xz/(max(ray.y,-.2)+.62)*3.8+vec2(time*.003,0.);
        float n=wash(p);float edge=smoothstep(.48,.68,n)*smoothstep(-.04,.2,ray.y);
        vec3 ink=mix(cloudShade,cloud,smoothstep(.49,.73,n));c=mix(c,ink,edge*.9);
        float strength=clamp((sunshine-.65)/.7,0.,1.),angle=acos(clamp(dot(ray,sunDirection),-1.,1.));
        float radius=mix(.017,.022,strength),disc=1.-smoothstep(radius*.88,radius,angle),halo=exp(-angle*angle/(radius*radius*7.));
        vec3 sunInk=mix(vec3(.88,.69,.39),vec3(1.,.88,.56),strength);
        float sunVisible=smoothstep(-.025,.04,sunDirection.y);
        c=mix(c,sunInk,halo*mix(.12,.28,strength)*sunVisible);c=mix(c,sunInk,disc*mix(.7,.98,strength)*sunVisible);
        vec2 starGrid=vec2(atan(ray.z,ray.x),asin(clamp(ray.y,-1.,1.)))*95.;
        vec2 starCell=floor(starGrid),starPoint=fract(starGrid)-.5;
        float starWidth=max(.055,fwidth(starGrid.x)*.65);
        float stars=(1.-smoothstep(0.,starWidth,length(starPoint)))*step(.985,hash(starCell));
        c+=vec3(.47,.56,.68)*stars*night*smoothstep(.04,.25,ray.y)*(1.-edge*.7);
        vec3 moonEast=normalize(cross(vec3(0.,1.,0.),moonDirection)),moonUp=cross(moonDirection,moonEast);
        vec2 moonUv=vec2(dot(ray,moonEast),dot(ray,moonUp))/.021;
        float moonDisc=(1.-smoothstep(.92,1.,length(moonUv)))*step(.9,dot(ray,moonDirection));
        float crescent=smoothstep(.69,.74,length(moonUv-vec2(.38,.12)));
        float moonAngle=acos(clamp(dot(ray,moonDirection),-1.,1.));
        float moonVisible=night*smoothstep(-.02,.05,moonDirection.y);
        c+=vec3(.15,.2,.29)*exp(-moonAngle*moonAngle/.0017)*moonVisible;
        c=mix(c,vec3(.73,.81,.85),moonDisc*crescent*moonVisible);
        gl_FragColor=vec4(c,1.);#include <colorspace_fragment>
      }`.replace(';#include',';\n#include'),
  })
  const sky=new THREE.Mesh(new THREE.SphereGeometry(360,32,20),skyMaterial);sky.frustumCulled=false;sky.renderOrder=-900;scene.add(sky)
  const skyEye=new THREE.Vector3()
  sky.onBeforeRender=(_r,_s,viewCamera)=>{viewCamera.getWorldPosition(skyEye);sky.position.copy(skyEye);sky.updateMatrixWorld()}
  const geometries = new Set<THREE.BufferGeometry>(), extraMaterials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>()
  const mats = saltMaterials(renderer, () => disposed)
  // Expose the sunken seawater reservoir, rather than placing a water plane or
  // a dipping bucket inside the uncut ground surface.
  mats.earth.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vReservoirGround;').replace('#include <begin_vertex>','#include <begin_vertex>\nvReservoirGround=position.xz;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vReservoirGround;').replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
      if((vReservoirGround.x>-11.88&&vReservoirGround.x<-9.42&&vReservoirGround.y>-5.43&&vReservoirGround.y<-3.27)||(vReservoirGround.x>-11.03&&vReservoirGround.x<-10.27&&vReservoirGround.y>-6.26&&vReservoirGround.y<-5.42))discard;`)
  }
  mats.earth.customProgramCacheKey=()=> 'salt-workshop-reservoir-opening-v1'
  function geom<T extends THREE.BufferGeometry>(g: T): T { geometries.add(g); return g }
  function mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = scene, x = 0, y = 0, z = 0) {
    const obj = new THREE.Mesh(geom(g), m); obj.position.set(x, y, z); obj.castShadow = obj.receiveShadow = true; parent.add(obj); return obj
  }
  function metreUV(g: THREE.BufferGeometry) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv')
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(n.getY(i)) > .5) uv.setXY(i, p.getX(i), p.getZ(i))
      else if (Math.abs(n.getX(i)) > .5) uv.setXY(i, p.getZ(i), p.getY(i))
      else uv.setXY(i, p.getX(i), p.getY(i))
    }
    return g
  }
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D = scene) =>
    mesh(metreUV(m===mats.basalt?new RoundedBoxGeometry(w,h,d,2,Math.min(.03,Math.min(w,h,d)*.1)):new THREE.BoxGeometry(w,h,d)),m,parent,x,y,z)
  function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, parent: THREE.Object3D = scene, sides = 10) {
    const o = mesh(new THREE.CylinderGeometry(r, r * 1.04, a.distanceTo(b), sides), m, parent)
    o.position.copy(a).add(b).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); return o
  }
  const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  function surface(w: number, d: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D = scene) {
    const g = new THREE.PlaneGeometry(w, d, 1, 1); g.rotateX(-Math.PI / 2); metreUV(g)
    const obj = mesh(g, m, parent, x, y, z); obj.castShadow = false; return obj
  }

  // A low coastal terrace: the salt workshop is on land, behind the shoreline.
  const coastOffset=(x:number)=>clamp((Math.abs(x)-12)/12,0,1)*(.9*Math.sin(x*.19)+.4*Math.cos(x*.43))
  function groundHeight(x:number,z:number){
    const outside=clamp((Math.abs(x)-12)/20,0,1)
    const terrace=-.08+outside*(.28+.38*Math.sin(x*.18)*Math.cos(z*.13)+.07*Math.sin(x*1.3+z*.9))
    const shore=THREE.MathUtils.smoothstep(z,-6.9+coastOffset(x),-4.9+coastOffset(x))
    return THREE.MathUtils.lerp(-.43,terrace,shore)
  }
  const terrain = new THREE.PlaneGeometry(130, 80, 128, 96); terrain.rotateX(-Math.PI / 2)
  const tp = terrain.getAttribute('position')
  const groundColors=new Float32Array(tp.count*3),sandInk=new THREE.Color('#dfcea2'),grassInk=new THREE.Color('#a6bc91'),sageInk=new THREE.Color('#87aa8a')
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i) + 32
    tp.setXYZ(i,x,groundHeight(x,z),z)
    const edge=Math.sqrt((x/13.4)**2+((z-1.4)/10.4)**2)+.045*Math.sin(x*.7+z*.4)
    const green=THREE.MathUtils.smoothstep(edge,.75,1.15)*THREE.MathUtils.smoothstep(z,-5.2,-3.7)
    const ink=sandInk.clone().lerp(grassInk,green).lerp(sageInk,green*(.1+.14*Math.sin(x*.24+z*.19)))
    groundColors.set([ink.r,ink.g,ink.b],i*3)
  }
  terrain.setAttribute('color',new THREE.BufferAttribute(groundColors,3))
  terrain.computeVertexNormals(); metreUV(terrain); const land = mesh(terrain, mats.earth); land.castShadow = false
  const oceanGeometry=geom(new THREE.PlaneGeometry(260,160,128,8)),op=oceanGeometry.getAttribute('position')
  for(let i=0;i<op.count;i++)op.setY(i,op.getY(i)-coastOffset(op.getX(i))*clamp((-op.getY(i)-60)/20,0,1))
  const oceanMaterial=new THREE.ShaderMaterial({toneMapped:false,
    uniforms:{time:{value:0},deep:{value:new THREE.Color('#5d9ba4')},shallow:{value:new THREE.Color('#94c4b6')},ripple:{value:new THREE.Color('#d2dec1')}},
    vertexShader:`uniform float time;varying vec3 vWorld;void main(){vec3 p=position;p.z+=sin(p.x*.21+p.y*.32+time*.45)*.025;vec4 w=modelMatrix*vec4(p,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`uniform float time;uniform vec3 deep,shallow,ripple;varying vec3 vWorld;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      void main(){float near=exp(-max(0.,-vWorld.z-6.)/25.);vec3 c=mix(deep,shallow,near);
        c*=.98+.02*sin(vWorld.x*.43+vWorld.z*.2+time*.3);
        vec2 p=vec2(vWorld.x*.45,vWorld.z*.78+time*.06);vec2 cell=floor(p),f=fract(p)-.5;float seed=hash(cell);
        float pixel=max(fwidth(p.y),.001),lineWidth=.018+pixel*.4;
        float brush=(1.-smoothstep(.13,.4,abs(f.x)))*(1.-smoothstep(lineWidth,lineWidth+pixel,abs(f.y+sin(f.x*5.+seed*6.)*.018)))*step(.7,seed);
        float distanceFade=1.-smoothstep(26.,75.,length(cameraPosition-vWorld));
        float resolved=1.-smoothstep(.07,.2,pixel);
        c=mix(c,ripple,brush*.22*distanceFade*resolved);gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  })
  const ocean=new THREE.Mesh(oceanGeometry,oceanMaterial)
  ocean.rotation.x = -Math.PI / 2; ocean.position.set(0, -.19, -86); scene.add(ocean); extraMaterials.add(ocean.material)
  const foamMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
    uniforms:{uTime:{value:0}},
    vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:`varying vec2 vUv; uniform float uTime;
      void main(){
        float phase=(vUv.y+uTime*.065)*28.0+sin(vUv.x*37.0)*.27;
        float crest=pow(max(0.0,sin(phase)),18.0);
        float broken=smoothstep(.48,.78,.5+.25*sin(vUv.x*137.0+vUv.y*17.0)+.25*sin(vUv.x*53.0+uTime*.3));
        float nearShore=1.0-smoothstep(.25,.95,vUv.y);
        gl_FragColor=vec4(.62,.73,.75,crest*broken*nearShore*.16);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });extraMaterials.add(foamMaterial)
  const foamGeometry=new THREE.PlaneGeometry(62,7,80,8);foamGeometry.rotateX(-Math.PI/2)
  const fp=foamGeometry.getAttribute('position')
  for(let i=0;i<fp.count;i++)fp.setZ(i,fp.getZ(i)+coastOffset(fp.getX(i)))
  const shoreFoam=mesh(foamGeometry,foamMaterial,scene,0,-.17,-10);shoreFoam.castShadow=false;shoreFoam.receiveShadow=false

  // Individual coastal stones share the quiet, code-drawn brush texture.
  const rockGeo = geom(metreUV(new THREE.DodecahedronGeometry(1, 1)))
  const rocks = new THREE.InstancedMesh(rockGeo, mats.basalt, 180); scene.add(rocks); rocks.castShadow = rocks.receiveShadow = true
  const dummy = new THREE.Object3D(), color = new THREE.Color()
  for (let i = 0; i < rocks.count; i++) {
    let x=(noise(i+3)-.5)*80
    if(x>-7.1&&x<-4.9)x-=3 // Keep the working inlet fully open.
    if(x>-12.45&&x<-9)x-=3.5
    const z=-6+coastOffset(x)+noise(i+400)*1.55,s=.14+noise(i+90)*.5
    dummy.position.set(x,-.08,z);dummy.scale.set(s*1.6,s*.65,s);dummy.rotation.set(noise(i)*.5,noise(i+2)*6.28,noise(i+88)*.4);dummy.updateMatrix()
    rocks.setMatrixAt(i, dummy.matrix); rocks.setColorAt(i, color.setScalar(.72 + noise(i + 12) * .4))
  }
  const pebbles=new THREE.InstancedMesh(rockGeo,mats.basalt,420);scene.add(pebbles);pebbles.receiveShadow=true
  for(let i=0;i<420;i++){
    let x=(noise(i+1003)-.5)*64
    if(x>-7&&x<-5)x+=4
    if(x>-12.4&&x<-9)x-=3.5
    const z=-4.8+noise(i+1234)*1.45+coastOffset(x),s=.025+noise(i+1717)*.085
    dummy.position.set(x,-.03,z);dummy.rotation.set(i*.3,i*.5,i*.7);dummy.scale.set(s*1.4,s*.6,s);dummy.updateMatrix();pebbles.setMatrixAt(i,dummy.matrix)
    pebbles.setColorAt(i,color.setScalar(.8+noise(i+1422)*.4))
  }
  // Layered islands are low-contrast painted silhouettes rather than a fog wall.
  const islandMaterials:THREE.MeshBasicMaterial[]=[]
  function island(x:number,z:number,w:number,d:number,h:number,base:string){
    const g=new THREE.PlaneGeometry(w,d,44,22);g.rotateX(-Math.PI/2)
    const p=g.getAttribute('position'),col=new Float32Array(p.count*3),ink=new THREE.Color(base),highlight=new THREE.Color('#bfd3bb')
    for(let i=0;i<p.count;i++){
      const nx=p.getX(i)/(w*.5),nz=p.getZ(i)/(d*.5),rim=Math.max(0,1-nx*nx-nz*nz)
      const yy=Math.pow(rim,.8)*h*(.77+.16*Math.sin(nx*7+.7)+.07*Math.sin(nz*11-nx*4))
      p.setY(i,yy-.25);const c=ink.clone().lerp(highlight,Math.max(0,nyShade(nx,nz,yy/h))*.18)
      col.set([c.r,c.g,c.b],i*3)
    }
    g.setAttribute('color',new THREE.BufferAttribute(col,3));g.computeVertexNormals()
    const m=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});extraMaterials.add(m);islandMaterials.push(m)
    const o=mesh(g,m,scene,x,0,z);o.castShadow=o.receiveShadow=false
  }
  function nyShade(x:number,z:number,h:number){return .5+h*.3-x*.14+z*.1}
  island(-26,-67,40,22,7,'#8eafa4');island(29,-88,47,27,9,'#a0bdb0');island(-9,-122,36,18,8,'#b1caba')
  function border(w: number, d: number, x: number, z: number, y: number, h: number, thick = .23) {
    box(w + thick * 2, h, thick, x, y, z - d / 2 - thick / 2, mats.basalt)
    box(w + thick * 2, h, thick, x, y, z + d / 2 + thick / 2, mats.basalt)
    box(thick, h, d, x - w / 2 - thick / 2, y, z, mats.basalt)
    box(thick, h, d, x + w / 2 + thick / 2, y, z, mats.basalt)
  }
  const field = vec(-5, .05, -.4), filter = vec(2.1, 1.05, -.6), main = vec(-1.8, .55, 5.4)
  // Rear bank has a one-metre opening centred on the inlet, not a wall hidden
  // behind the gate. The remaining three banks retain the shallow tidal water.
  box(7.46,.42,.23,-5,.16,2.215,mats.basalt)
  for(const x of [-8.615,-1.385])box(.23,.42,5,x,.16,-.4,mats.basalt)
  box(2.23,.42,.23,-7.615,.16,-3.015,mats.basalt)
  box(4.23,.42,.23,-3.385,.16,-3.015,mats.basalt)
  surface(7, 5, field.x, .08, field.z, mats.mud)
  const fieldWaterMaterial=mats.water.clone();extraMaterials.add(fieldWaterMaterial)
  const fieldWater = surface(6.94, 4.94, field.x, .095, field.z, fieldWaterMaterial); fieldWater.visible = false
  const fieldEbb={value:0}
  fieldWaterMaterial.onBeforeCompile=shader=>{
    shader.uniforms.ebb=fieldEbb
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 fieldUv;').replace('#include <begin_vertex>','#include <begin_vertex>\nfieldUv=position.xz;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float ebb;varying vec2 fieldUv;').replace('#include <alphatest_fragment>',`float dryingEdge=ebb*1.7;
      float uneven=.3*sin(fieldUv.x*4.+sin(fieldUv.y*3.))+.16*sin(fieldUv.y*6.);
      float shallow=.34+(2.47-fieldUv.y)/4.94*.54+uneven*.23;
      diffuseColor.a*=1.-smoothstep(shallow,shallow+.15,dryingEdge);
      #include <alphatest_fragment>`)
  }
  fieldWaterMaterial.customProgramCacheKey=()=> 'salt-field-ebb-v1'
  const raking=createRaking(scene,mats.mud)
  // Open-ended canal: ocean edge z=-6 to the pond mouth z=-2.9. The inlet
  // bed rises to the mudflat; there are no end caps interrupting the flow.
  for(const x of [-6.59,-5.41])box(.18,.5,3.1,x,.15,-4.45,mats.basalt)
  box(1,.12,3.1,-6,-.115,-4.45,mats.basalt)
  const channelMaterial=mats.water.clone();extraMaterials.add(channelMaterial)
  const channelWater = surface(.99,3.1,-6,.165,-4.45,channelMaterial)
  // A low coastal bank separates the sea from the work terrace except here.
  box(20.475,.46,.4,-21.2625,.06,-6.05,mats.basalt)
  box(3.775,.46,.4,-8.3875,.06,-6.05,mats.basalt)
  box(36,.46,.4,12.5,.06,-6.05,mats.basalt)
  // A second short tidal inlet fills a deep storage pool. It is isolated at
  // the start of the ebb, retaining the seawater needed later for leaching.
  const reservoir=vec(-10.65,0,-4.35)
  box(2.91,.9,.23,reservoir.x,-.05,-3.16,mats.basalt)
  for(const x of [-11.99,-9.31])box(.23,.9,2.15,x,-.05,reservoir.z,mats.basalt)
  for(const x of [-11.565,-9.735])box(1.08,.9,.23,x,-.05,-5.54,mats.basalt)
  surface(2.45,2.15,reservoir.x,-.49,reservoir.z,mats.basalt)
  const reservoirMaterial=mats.water.clone();reservoirMaterial.color.set(0x8ebbad);extraMaterials.add(reservoirMaterial)
  const reservoirWater=surface(2.43,2.13,reservoir.x,-.45,reservoir.z,reservoirMaterial);reservoirWater.visible=false
  for(const x of [-11.115,-10.185])box(.18,.55,.825,x,-.12,-5.8375,mats.basalt)
  box(.75,.08,.825,reservoir.x,-.47,-5.8375,mats.basalt)
  const reservoirInletWater=surface(.74,.825,reservoir.x,.145,-5.8375,reservoirMaterial)
  const reservoirSluice=box(.77,.66,.075,reservoir.x,-.12,-5.535,mats.wood)
  for(const x of [-11.085,-10.215])box(.1,.98,.12,x,.03,-5.535,mats.wood)
  for (const x of [-6.61, -5.39]) box(.16, 1.55, .2, x, .72, -3.02, mats.wood)
  box(1.52, .16, .23, -6, 1.42, -3.02, mats.wood)
  const gate = new THREE.Group(); gate.position.set(-6, 0, -3.02); scene.add(gate)
  for (let i = 0; i < 5; i++) box(1.04, .122, .08, 0, i * .12, 0, mats.wood, gate)
  for (const x of [-.35, .35]) box(.055, .68, .12, x, .25, 0, mats.metal, gate)
  box(.6, .075, .13, 0, .67, .025, mats.wood, gate)
  for(const x of [-.245,.245])box(.08,.24,.10,x,.57,.07,mats.wood,gate)
  for(const side of [-1,1])for(const face of [-1,1])box(.06,1.24,.05,-6+side*.515,.58,-3.02+face*.09,mats.wood)
  // Surface streaks connect the wet field to the open outlet during the ebb.
  const ebbPositions=new Float32Array(24*6),ebbGeo=geom(new THREE.BufferGeometry())
  ebbGeo.setAttribute('position',new THREE.BufferAttribute(ebbPositions,3))
  const ebbMaterial=new THREE.LineBasicMaterial({color:0xd1e0ba,transparent:true,opacity:.32,depthWrite:false});extraMaterials.add(ebbMaterial)
  const ebbLines=new THREE.LineSegments(ebbGeo,ebbMaterial);ebbLines.frustumCulled=false;scene.add(ebbLines)

  // Filter: visibly open top, porous bed, a low spout and a separate receiving pool.
  // The front wall is constructed around a real outlet aperture. Beneath the
  // porous bed, its sill joins a continuous open stone chute into the pool.
  box(3.36,1.45,.28,2.1,.75,-1.89,mats.basalt)
  for(const x of [.56,3.64])box(.28,1.45,2.3,x,.75,-.6,mats.basalt)
  for(const x of [1.14,3.06])box(1.44,1.45,.28,x,.75,.69,mats.basalt)
  box(.48,.71,.28,2.1,.38,.69,mats.basalt)
  box(.48,.4,.28,2.1,1.275,.69,mats.basalt)
  // Narrow gaps between the stone supports drain to the existing outlet.
  for(let i=0;i<7;i++)box(.35,.07,2.3,filter.x-1.2+i*.4,.725,filter.z,mats.basalt)
  const filterMud=box(2.62,1,2.12,filter.x,1.025,filter.z,mats.mud);filterMud.scale.y=.29;filterMud.visible=false
  const filterWaterMaterial=mats.water.clone();extraMaterials.add(filterWaterMaterial)
  const filterWater = surface(2.68, 2.18, filter.x, 1.04, filter.z, filterWaterMaterial); filterWater.visible = false
  const stones = new THREE.InstancedMesh(rockGeo, mats.basalt, 60); stones.castShadow = true; stones.receiveShadow = true; scene.add(stones)
  for (let i = 0; i < 60; i++) {
    dummy.position.set(filter.x + (noise(i + 10) - .5) * 2.55, .78, filter.z + (noise(i + 30) - .5) * 2.08)
    dummy.scale.set(.12, .045, .11); dummy.rotation.set(i, i * .7, .1); dummy.updateMatrix(); stones.setMatrixAt(i, dummy.matrix)
  }
  const strawMaterial=new THREE.MeshStandardMaterial({color:0xc1b07b,roughness:1,side:THREE.DoubleSide});extraMaterials.add(strawMaterial)
  box(2.7,.025,2.2,filter.x,.845,filter.z,strawMaterial)
  const strawGeometry=geom(new THREE.BufferGeometry())
  strawGeometry.setAttribute('position',new THREE.Float32BufferAttribute([-.3,0,-.008,-.3,0,.008,0,.008,-.008,0,.008,.008,.3,0,-.006,.3,0,.006],3));strawGeometry.setIndex([0,2,1,1,2,3,2,4,3,3,4,5]);strawGeometry.computeVertexNormals()
  const straw=new THREE.InstancedMesh(strawGeometry,strawMaterial,460);scene.add(straw);straw.receiveShadow=true
  for(let i=0;i<460;i++){
    const length=.6+noise(i+358)*.85,angle=noise(i+278)*Math.PI*2,margin=.3*length
    dummy.position.set(filter.x+(noise(i+329)-.5)*(2.64-margin*2),.865+noise(i+912)*.01,filter.z+(noise(i+819)-.5)*(2.14-margin*2));dummy.rotation.set(0,angle,0);dummy.scale.set(length,1,1);dummy.updateMatrix();straw.setMatrixAt(i,dummy.matrix);straw.setColorAt(i,color.setScalar(.82+noise(i+271)*.3))
  }straw.instanceMatrix.needsUpdate=true
  const tamp=new THREE.Group();scene.add(tamp);tamp.visible=false
  box(.55,.055,.45,0,0,0,mats.wood,tamp);rod(vec(0,.02,0),vec(0,.62,0),.035,mats.wood,tamp)
  border(2.7, 1.8, 2.1, 2.08, .18, .44)
  surface(2.68, 1.78, 2.1, .03, 2.08, mats.basalt)
  const poolMaterial=mats.water.clone();extraMaterials.add(poolMaterial)
  const poolWater = surface(2.64, 1.74, 2.1, .12, 2.08, poolMaterial); poolWater.visible = false
  const cloudyBrine=new THREE.Color(0xaaa28b),clearBrine=new THREE.Color(0x8cb8a4)
  const sedimentMaterial=new THREE.MeshStandardMaterial({color:0x9c8c70,roughness:1,transparent:true,opacity:0,depthWrite:false});extraMaterials.add(sedimentMaterial)
  const sediment=surface(2.5,1.6,2.1,.035,2.08,sedimentMaterial);sediment.visible=false
  const siltPositions=new Float32Array(90*3),siltGeometry=geom(new THREE.BufferGeometry());siltGeometry.setAttribute('position',new THREE.BufferAttribute(siltPositions,3))
  const siltMaterial=new THREE.PointsMaterial({color:0x8d8169,size:.016,transparent:true,opacity:.43,depthWrite:false});extraMaterials.add(siltMaterial)
  const silt=new THREE.Points(siltGeometry,siltMaterial);silt.frustumCulled=false;scene.add(silt)
  box(.4,.08,1.2,2.1,.71,1.15,mats.basalt)
  for(const x of [1.91,2.29])box(.07,.15,1.2,x,.785,1.15,mats.basalt)
  // A finite, gravity-driven discharge: a thin runnel feeds a narrowing curved
  // sheet. Geometry buffers are reused while the pool rises underneath it.
  const streamMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
    uniforms:{time:{value:0},flow:{value:0},tint:{value:new THREE.Color('#c1d8cf')},gleam:{value:new THREE.Color('#edf0e0')}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 vUv;uniform float time,flow;uniform vec3 tint,gleam;
      void main(){float streak=.5+.5*sin(vUv.y*29.-time*7.+sin(vUv.x*19.)*.5);float edge=pow(abs(sin(vUv.x*6.283)),3.);
        vec3 c=mix(tint,gleam,edge*.5+streak*.17);float alpha=(.12+edge*.16+streak*.08)*flow;
        gl_FragColor=vec4(c,alpha);#include <colorspace_fragment>
      }`.replace(';#include',';\n#include'),
  });extraMaterials.add(streamMaterial)
  const chuteMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
    uniforms:{time:{value:0},flow:{value:0},tint:{value:new THREE.Color('#c0d8cb')}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 vUv;uniform float time,flow;uniform vec3 tint;
      void main(){float pulse=.5+.5*sin((1.-vUv.y)*33.-time*7.+sin(vUv.x*12.)*.3);float edge=smoothstep(0.,.15,vUv.x)*(1.-smoothstep(.85,1.,vUv.x));
      gl_FragColor=vec4(tint,(.13+.18*pow(pulse,4.))*flow*edge);#include <colorspace_fragment>}`.replace(';#include',';\n#include'),
  });extraMaterials.add(chuteMaterial)
  const chuteWater=surface(.3,1.2,2.1,.761,1.15,chuteMaterial);chuteWater.visible=false;chuteWater.renderOrder=2
  const streamSegments=26,streamSides=8
  function makeStream(material:THREE.ShaderMaterial){
    const g=geom(new THREE.BufferGeometry()),positions=new Float32Array((streamSegments+1)*(streamSides+1)*3),uv:number[]=[],indices:number[]=[]
    for(let r=0;r<=streamSegments;r++)for(let s=0;s<=streamSides;s++){
      uv.push(s/streamSides,r/streamSegments)
      if(r<streamSegments&&s<streamSides){const a=r*(streamSides+1)+s,b=a+streamSides+1;indices.push(a,b,a+1,a+1,b,b+1)}
    }
    g.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices)
    const object=new THREE.Mesh(g,material);object.frustumCulled=false;object.visible=false;object.renderOrder=3;scene.add(object)
    return object
  }
  const trickle=makeStream(streamMaterial),flowImpact=new THREE.Vector3()
  function writeStream(object:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>,from:THREE.Vector3,endY:number,speed:number,halfWidth:number,strength:number,t:number){
    const duration=Math.sqrt(Math.max(.015,from.y-endY)*2/9.8),position=object.geometry.getAttribute('position')
    for(let r=0;r<=streamSegments;r++){
      const u=r/streamSegments,q=u*duration,cy=from.y-4.9*q*q,cz=from.z+speed*q
      const tangentY=-9.8*q,tangentZ=speed,len=Math.max(.01,Math.hypot(tangentY,tangentZ)),ny=tangentZ/len,nz=-tangentY/len
      const w=halfWidth*(1-.47*u)*Math.sqrt(Math.max(.025,strength))*(1+.035*Math.sin(u*17-t*4)),thickness=.012*(1-.4*u)*Math.sqrt(Math.max(.05,strength))
      for(let s=0;s<=streamSides;s++){
        const a=s/streamSides*Math.PI*2,k=r*(streamSides+1)+s
        position.setXYZ(k,from.x+Math.cos(a)*w,cy+Math.sin(a)*thickness*ny,cz+Math.sin(a)*thickness*nz)
      }
    }
    position.needsUpdate=true;return flowImpact.set(from.x,endY,from.z+speed*duration)
  }
  const rippleMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{time:{value:0},flow:{value:0},tint:{value:new THREE.Color('#e0e9d9')}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 vUv;uniform float time,flow;uniform vec3 tint;
      void main(){float r=length(vUv-.5),a=0.;for(int i=0;i<3;i++){float life=fract(time*.62+float(i)/3.);float radius=.035+life*.42;float aa=max(fwidth(r),.002);a+=(1.-smoothstep(.004,.004+aa,abs(r-radius)))*pow(1.-life,1.5);}
      gl_FragColor=vec4(tint,a*flow*.26);#include <colorspace_fragment>}`.replace(';#include',';\n#include'),
  });extraMaterials.add(rippleMaterial)
  const ripples=surface(1,1,2.1,.28,2,rippleMaterial);ripples.visible=false;ripples.renderOrder=4
  const splashMaterial=new THREE.MeshBasicMaterial({color:0xdce9de,transparent:true,opacity:.5,depthWrite:false,toneMapped:false});extraMaterials.add(splashMaterial)
  const splashes=new THREE.InstancedMesh(geom(new THREE.SphereGeometry(1,6,4)),splashMaterial,12);splashes.frustumCulled=false;splashes.visible=false;scene.add(splashes)
  let filtrationStarted=-Infinity
  function animateFiltration(now:number,t:number){
    const age=(now-filtrationStarted)/1000,progress=clamp((state.filter-.5)*2,0,1)
    const filtering=state.stage===2&&state.action==='pour'&&state.activeTool==='seawater'
    const flow=filtering?THREE.MathUtils.smoothstep(age,.8,1.65)*(1-THREE.MathUtils.smoothstep(age,5,7)):0
    poolWater.visible=progress>.002;poolWater.position.y=.08+progress*.19
    const clarified=state.filter>=1?clamp(state.settled,0,1):0
    poolMaterial.color.copy(cloudyBrine).lerp(clearBrine,clarified);poolMaterial.opacity=.88-clarified*.22
    sediment.visible=poolWater.visible&&clarified>.01;sedimentMaterial.opacity=clarified*.28
    silt.visible=poolWater.visible&&clarified<.99
    if(silt.visible){
      for(let i=0;i<90;i++)siltPositions.set([2.1+(noise(i+442)-.5)*2.42,THREE.MathUtils.lerp(.055+noise(i+727)*Math.max(0,poolWater.position.y-.06),.043,clarified),2.08+(noise(i+818)-.5)*1.53],i*3)
      siltGeometry.attributes.position!.needsUpdate=true;siltMaterial.opacity=.43*(1-clarified)
    }
    filterWater.visible=filtering&&age>.2&&age<6.8
    filterWaterMaterial.opacity=.6*THREE.MathUtils.smoothstep(age,.2,.9)*(1-progress)
    trickle.visible=chuteWater.visible=flow>.008;ripples.visible=splashes.visible=flow>.015
    streamMaterial.uniforms.time!.value=chuteMaterial.uniforms.time!.value=rippleMaterial.uniforms.time!.value=t
    streamMaterial.uniforms.flow!.value=chuteMaterial.uniforms.flow!.value=rippleMaterial.uniforms.flow!.value=flow
    if(flow<=.008)return
    const impact=writeStream(trickle,vec(2.1,.768,1.75),poolWater.position.y+.005,.82,.079,flow,t)
    ripples.position.set(impact.x,poolWater.position.y+.009,impact.z);splashMaterial.opacity=.43*flow
    for(let i=0;i<12;i++){
      const p=(t*1.13+noise(i+817))%1,a=noise(i+917)*Math.PI*2,r=.025+p*.16
      dummy.position.set(impact.x+Math.cos(a)*r,poolWater.position.y+.012+4*p*(1-p)*(.045+noise(i+81)*.04)*flow,impact.z+Math.sin(a)*r)
      dummy.rotation.set(0,a,.3);dummy.scale.set(.008,.013*(1-p)+.005,.008);dummy.updateMatrix();splashes.setMatrixAt(i,dummy.matrix)
    }
    splashes.instanceMatrix.needsUpdate=true
  }

  const stoneInk=new THREE.LineBasicMaterial({color:0x8e9580,transparent:true,opacity:.32});extraMaterials.add(stoneInk)
  type Trough = { water: THREE.Mesh; deposit: ReturnType<typeof createSaltDeposit>|null; center: THREE.Vector3 }
  function trough(cx: number, cz: number, rx: number, rz: number, working=false, n = 16): Trough {
    const root = new THREE.Group(); root.position.set(cx, 0, cz); scene.add(root)
    const outline: THREE.Vector2[] = []
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, r = .93 + noise(i + cx * 97) * .07
      outline.push(new THREE.Vector2(Math.cos(a) * rx * r, Math.sin(a) * rz * r))
    }
    const outer = new THREE.Shape(outline), hole = new THREE.Path()
    const inner = outline.map(p => p.clone().multiplyScalar(.8)).reverse()
    hole.moveTo(inner[0]!.x, inner[0]!.y); inner.slice(1).forEach(p => hole.lineTo(p.x,p.y)); hole.closePath(); outer.holes.push(hole)
    const rimGeo = new THREE.ExtrudeGeometry(outer, { depth: .48, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .04, bevelThickness: .045, curveSegments: 1 })
    rimGeo.rotateX(-Math.PI / 2); metreUV(rimGeo)
    mesh(rimGeo, mats.basalt, root, 0, .07, 0)
    for(const fraction of [.805,.985]){
      const lineGeo=geom(new THREE.BufferGeometry().setFromPoints(outline.map(p=>vec(p.x*fraction,.553,-p.y*fraction))))
      root.add(new THREE.LineLoop(lineGeo,stoneInk))
    }
    const fissures:THREE.Vector3[]=[]
    for(let i=1;i<n;i+=3){const p=outline[i]!,f=.88+noise(i+22)*.05;fissures.push(vec(p.x*.98,.555,-p.y*.98),vec(p.x*f+.025,.555,-p.y*f))}
    root.add(new THREE.LineSegments(geom(new THREE.BufferGeometry().setFromPoints(fissures)),stoneInk))
    const fillShape = new THREE.Shape(outline.map(p => p.clone().multiplyScalar(.787)))
    const floorGeo = new THREE.ShapeGeometry(fillShape); floorGeo.rotateX(-Math.PI / 2); metreUV(floorGeo)
    mesh(floorGeo, mats.basalt, root, 0, .17, 0)
    const water = mesh(floorGeo, mats.water, root, 0, .41, 0); water.castShadow = false; water.visible = false
    const deposit=working?createSaltDeposit(floorGeo,rx,rz):null
    if(deposit)root.add(deposit.group)
    return { water, deposit, center:vec(cx, .4, cz) }
  }
  const troughs = [trough(main.x, main.z, 2.45, 1.42,true), trough(3.4, 5.8, 1.65, 1.2), trough(6.7, 4.8, 1.35, 1.07)]
  const dryingEffects=createDryingEffects(scene,main,sunlightDirection)

  // A small palm-leaf salt shelter and irregular timber fence lend a lived-in
  // coastal workshop atmosphere, outside every working target and water path.
  const shelter=new THREE.Group();shelter.position.set(8.1,-.07,.15);scene.add(shelter)
  for(const x of [-1.5,1.5])for(const z of [-1.05,1.05])rod(vec(x,0,z),vec(x+.025,2.22,z),.065,mats.wood,shelter)
  for(const z of [-1.08,1.08])rod(vec(-1.65,2.18,z),vec(1.65,2.18,z),.055,mats.wood,shelter)
  for(const x of [-1.5,1.5])rod(vec(x,2.18,-1.1),vec(x,2.18,1.1),.05,mats.wood,shelter)
  const palmCanvas=document.createElement('canvas');palmCanvas.width=512;palmCanvas.height=128
  const pc=palmCanvas.getContext('2d')!;pc.fillStyle='#b8a173';pc.fillRect(0,0,512,128)
  for(let n=0;n<32;n++){
    const x=n*17;pc.strokeStyle=n%3===0?'rgba(232,216,160,.5)':'rgba(115,103,69,.26)';pc.lineWidth=1.5
    pc.beginPath();pc.moveTo(x-20,3);pc.lineTo(x+26,61);pc.lineTo(x-15,126);pc.stroke()
  }
  pc.strokeStyle='rgba(237,220,162,.64)';pc.lineWidth=3;pc.beginPath();pc.moveTo(0,64);pc.lineTo(512,64);pc.stroke()
  const palmMap=new THREE.CanvasTexture(palmCanvas);palmMap.colorSpace=THREE.SRGBColorSpace;palmMap.wrapS=palmMap.wrapT=THREE.RepeatWrapping;palmMap.repeat.set(.5,5.55);textures.add(palmMap)
  const thatchMat=new THREE.MeshStandardMaterial({map:palmMap,color:0xf0e3b7,roughness:1,side:THREE.DoubleSide,vertexColors:true});extraMaterials.add(thatchMat)
  for(const side of [-1,1])for(let strip=0;strip<18;strip++){
    const z=-1.35+strip*.16,jitter=(noise(strip+510)-.5)*.09,overhang=1.85+noise(strip+923)*.19
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute([0,2.72,z,0,2.72,z+.18,side*overhang,2.16+jitter,z+.018,side*(overhang-.045),2.18+jitter,z+.16],3))
    g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,0,.18,2,0,2,.18],2));g.setIndex(side===1?[0,1,2,1,3,2]:[0,2,1,1,2,3]);g.computeVertexNormals()
    const tint=.86+noise(strip+side*313)*.14;g.setAttribute('color',new THREE.Float32BufferAttribute(Array.from({length:4},()=>[tint,tint,tint]).flat(),3))
    mesh(g,thatchMat,shelter)
    rod(vec(side*(overhang-.08),2.17+jitter,z+.07),vec(side*(overhang+.08),2.08+jitter,z+.07),.012,mats.rope,shelter,5)
  }
  rod(vec(0,2.75,-1.5),vec(0,2.75,1.55),.07,mats.wood,shelter)
  box(2.15,.1,.52,0,.6,.5,mats.wood,shelter)
  for(const x of [-.84,.84])for(const z of [.33,.67])box(.09,.59,.09,x,.29,z,mats.wood,shelter)
  const clay=new THREE.MeshStandardMaterial({color:0xba9978,roughness:1});extraMaterials.add(clay)
  const jarProfile=[new THREE.Vector2(0,0),new THREE.Vector2(.2,0),new THREE.Vector2(.33,.15),new THREE.Vector2(.38,.43),new THREE.Vector2(.31,.65),new THREE.Vector2(.21,.75),new THREE.Vector2(.2,.83),new THREE.Vector2(.15,.84)]
  for(const [x,z,s] of [[-.8,-.4,1],[.15,-.55,.8],[.95,-.5,.95]]){
    const jar=mesh(new THREE.LatheGeometry(jarProfile,24),clay,shelter,x,0,z);jar.scale.setScalar(s!)
  }
  for(let i=0;i<8;i++){
    const x=4.6+i*1.12,h=.9+noise(i+28)*.15
    rod(vec(x,0,-2.7),vec(x+.025,h,-2.67),.045,mats.wood)
    if(i<7)for(const y of [.38,.72])rod(vec(x,y,-2.7),vec(x+1.14,y+.025,-2.7),.035,mats.wood)
  }
  const pathStones=new THREE.InstancedMesh(geom(new THREE.CylinderGeometry(1,.95,.045,7)),mats.basalt,40);scene.add(pathStones);pathStones.receiveShadow=true
  const walkPoints=[vec(-7,0,2.95),vec(-3.5,0,3.1),vec(-1,0,3.15),vec(.25,0,3.72),vec(2,0,3.82),vec(4.25,0,3.8),vec(4.8,0,2.7),vec(5.15,0,1.35),vec(5.9,0,.85)]
  const footpath=new THREE.CatmullRomCurve3(walkPoints,false,'centripetal')
  const steppingPoints=footpath.getSpacedPoints(Math.ceil(footpath.getLength()/.79))
  const pathObstacles=[[-8.74,-1.26,-3.14,2.34],[.51,3.69,.94,3.22],[.4,3.8,-2.04,.84]]
  const panObstacles=[[-1.8,5.4,2.45,1.42],[3.4,5.8,1.65,1.2],[6.7,4.8,1.35,1.07]]
  let pathCount=0
  for(let i=0;i<steppingPoints.length&&pathCount<40;i++){
    const p=steppingPoints[i]!,s=.265+noise(i+1483)*.085,clearance=s+.14
    p.x+=(noise(i+19)-.5)*.065;p.z+=(noise(i+838)-.5)*.065
    // Test each complete slab footprint, not just its centre. The rounded
    // conservative outlines keep even a rotated corner away from basin walls.
    if(pathObstacles.some(([minX,maxX,minZ,maxZ])=>Math.hypot(p.x-clamp(p.x,minX!,maxX!),p.z-clamp(p.z,minZ!,maxZ!))<clearance))continue
    if(panObstacles.some(([x,z,rx,rz])=>((p.x-x!)/(rx!+.05+clearance))**2+((p.z-z!)/(rz!+.05+clearance))**2<1))continue
    dummy.position.set(p.x,groundHeight(p.x,p.z)+.0225,p.z);dummy.rotation.set(0,noise(i+345)*Math.PI,0);dummy.scale.set(s,1,s*(.7+noise(i+576)*.18));dummy.updateMatrix();pathStones.setMatrixAt(pathCount,dummy.matrix)
    pathStones.setColorAt(pathCount,color.setScalar(.94+noise(i+917)*.12));pathCount++
  }
  pathStones.count=pathCount;pathStones.instanceMatrix.needsUpdate=true;pathStones.computeBoundingSphere()

  // Woven collecting basket and physical hand tools.
  const basket = new THREE.Group(); basket.position.set(-5.05,groundHeight(-5.05,5.7)+.008,5.7); scene.add(basket)
  const basketWeave=mats.rope.clone();basketWeave.side=THREE.DoubleSide;extraMaterials.add(basketWeave)
  basketWeave.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vBasketUV;').replace('#include <begin_vertex>','#include <begin_vertex>\nvBasketUV=uv;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vBasketUV;').replace('#include <map_fragment>',`#include <map_fragment>
      vec2 woven=vBasketUV*vec2(52.,17.);float strands=.5+.5*sin(woven.x*6.283)*sin(woven.y*6.283);
      diffuseColor.rgb*=.83+strands*.2;`)
  }
  basketWeave.customProgramCacheKey=()=> 'closed-woven-basket-v1'
  mesh(new THREE.CylinderGeometry(.49,.37,.55,48,1,true),basketWeave,basket,0,.28,0)
  // A dense woven base rests on the earth. The cloth is a separate sealed bag,
  // so the fine salt cannot escape through gaps between the bamboo ribs.
  mesh(new THREE.CylinderGeometry(.37,.365,.035,48),basketWeave,basket,0,.01,0)
  for (let i = 0; i < 12; i++) {
    const y=.03+i*.046,t=mesh(new THREE.TorusGeometry(.37+y/.55*.12,.011,6,48),mats.wood,basket,0,y,0);t.rotation.x=Math.PI/2
  }
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI * 2
    rod(vec(Math.cos(a)*.367,.015,Math.sin(a)*.367),vec(Math.cos(a)*.49,.55,Math.sin(a)*.49),.009,mats.wood,basket,6)
  }
  const linerMaterial=new THREE.MeshStandardMaterial({color:0xd7d5bd,roughness:1,side:THREE.DoubleSide});extraMaterials.add(linerMaterial)
  linerMaterial.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vLinerUV;').replace('#include <begin_vertex>','#include <begin_vertex>\nvLinerUV=uv;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vLinerUV;').replace('#include <map_fragment>',`#include <map_fragment>
      vec2 threads=vLinerUV*vec2(110.,75.);float fibre=sin(threads.x*6.283)*sin(threads.y*6.283);
      float resolved=1.-smoothstep(.2,.65,max(fwidth(threads.x),fwidth(threads.y)));
      diffuseColor.rgb*=.97+fibre*.035*resolved;`)
  }
  linerMaterial.customProgramCacheKey=()=> 'sealed-linen-basket-liner-v1'
  const linerGeometry=new THREE.BufferGeometry(),linerPositions=[0,.043,0],linerUV=[.5,0],linerIndices:number[]=[],linerSides=64
  const linerProfile=[[.18,.043],[.346,.045],[.367,.14],[.418,.35],[.466,.538],[.493,.562],[.498,.535]]
  linerProfile.forEach(([radius,y],row)=>{
    for(let i=0;i<=linerSides;i++){
      const a=i/linerSides*Math.PI*2,fold=(Math.sin(a*9+.7)+.4*Math.sin(a*17))*.005*(row<2?.25:1)
      const r=radius!+fold,yy=y!+(row>3?Math.sin(a*7)*.004:0)
      linerPositions.push(Math.cos(a)*r,yy,Math.sin(a)*r);linerUV.push(i/linerSides,row/(linerProfile.length-1))
      if(i<linerSides){
        const k=1+row*(linerSides+1)+i
        if(row===0)linerIndices.push(0,k+1,k)
        if(row<linerProfile.length-1){const next=k+linerSides+1;linerIndices.push(k,k+1,next,k+1,next+1,next)}
      }
    }
  })
  linerGeometry.setAttribute('position',new THREE.Float32BufferAttribute(linerPositions,3));linerGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(linerUV,2));linerGeometry.setIndex(linerIndices);linerGeometry.computeVertexNormals()
  mesh(linerGeometry,linerMaterial,basket)
  const heapMaterial=new THREE.MeshStandardMaterial({color:0xdfeae6,roughness:.87,metalness:0})
  heapMaterial.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vHeapLocal;').replace('#include <begin_vertex>','#include <begin_vertex>\nvHeapLocal=position;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vHeapLocal;').replace('#include <map_fragment>',`#include <map_fragment>
      vec3 grainCell=floor(vHeapLocal*210.);float grain=fract(sin(dot(grainCell,vec3(127.1,311.7,74.7)))*43758.5453);
      diffuseColor.rgb*=.91+grain*.1;`)
  }
  heapMaterial.customProgramCacheKey=()=> 'collected-fine-salt-heap-v1';extraMaterials.add(heapMaterial)
  const heapGrainGeometry=geom(new THREE.BoxGeometry(1,1,1)),heapInstances:THREE.InstancedMesh[]=[]
  function saltHeap(parent:THREE.Object3D,rx:number,rz:number,height:number,seed:number){
    const group=new THREE.Group();parent.add(group);group.visible=false
    const g=new THREE.BufferGeometry(),vertices:number[]=[],indices:number[]=[],rings=10,sides=32
    const elevation=(r:number,a:number)=>height*Math.pow(Math.max(0,1-r*r),1.8)*(1+.035*Math.sin(a*5+seed))
    for(let row=0;row<=rings;row++)for(let i=0;i<=sides;i++){
      const r=row/rings,a=i/sides*Math.PI*2,edge=1+.018*Math.sin(a*7+seed)
      vertices.push(Math.cos(a)*rx*r*edge,elevation(r,a),Math.sin(a)*rz*r*edge)
      if(row<rings&&i<sides){const k=row*(sides+1)+i;indices.push(k,k+1,k+sides+1,k+1,k+sides+2,k+sides+1)}
    }
    g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals()
    const body=mesh(g,heapMaterial,group);body.castShadow=false
    const grains=new THREE.InstancedMesh(heapGrainGeometry,heapMaterial,360);group.add(grains);heapInstances.push(grains);grains.receiveShadow=true
    for(let i=0;i<360;i++){
      const a=noise(i+seed)*Math.PI*2,r=Math.sqrt(noise(i*3+seed))*.97,s=.005+noise(i*7+seed)*.008
      dummy.position.set(Math.cos(a)*rx*r,elevation(r,a)+s*.35,Math.sin(a)*rz*r);dummy.rotation.set(noise(i)*.12,a,noise(i+27)*.12)
      dummy.scale.set(s,s*(.35+noise(i+34)*.4),s);dummy.updateMatrix();grains.setMatrixAt(i,dummy.matrix)
    }
    grains.instanceMatrix.needsUpdate=true;grains.computeBoundingSphere()
    return group
  }
  const gatheredHeap=saltHeap(scene,.62,.4,.19,131);gatheredHeap.position.set(-2.55,.176,5.35)
  const harvested=saltHeap(basket,.33,.31,.19,377);harvested.position.set(0,.052,0)
  function setHeapAmount(heap:THREE.Group,amount:number){const volume=clamp(amount,0,1);heap.visible=volume>.0001;heap.scale.setScalar(Math.cbrt(Math.max(.00001,volume)))}
  const rake = new THREE.Group(); scene.add(rake)
  rod(vec(0,.12,0),vec(0,1.45,.7),.035,mats.wood,rake)
  box(1.1,.08,.08,0,.12,0,mats.wood,rake)
  for(let i=0;i<RAKE_CONTACT.teeth;i++){
    const x=(i-(RAKE_CONTACT.teeth-1)/2)*RAKE_CONTACT.spacing
    rod(vec(x,.1,0),vec(x,RAKE_CONTACT.tipY,RAKE_CONTACT.tipZ),RAKE_CONTACT.toothRadius,mats.wood,rake,6)
  }
  const scraper = new THREE.Group(); scene.add(scraper)
  scraper.position.set(-2,.135,5.5)
  rod(vec(0,.08,0),vec(0,1.2,.62),.032,mats.wood,scraper)
  box(.8,.07,.28,0,.07,0,mats.metal,scraper)
  const saltShovel=new THREE.Group();scene.add(saltShovel)
  box(.72,.035,.52,0,.025,0,mats.wood,saltShovel)
  for(const x of [-.345,.345])box(.03,.105,.52,x,.067,0,mats.wood,saltShovel)
  box(.72,.105,.03,0,.067,.245,mats.wood,saltShovel)
  rod(vec(0,.07,.2),vec(0,1.22,.78),.034,mats.wood,saltShovel)
  const shovelSalt=saltHeap(saltShovel,.29,.19,.105,947);shovelSalt.position.set(0,.047,-.018)
  const fallingSalt=new THREE.InstancedMesh(heapGrainGeometry,heapMaterial,56);fallingSalt.frustumCulled=false;fallingSalt.visible=false;scene.add(fallingSalt);heapInstances.push(fallingSalt)
  const bucket = new THREE.Group(); scene.add(bucket)
  const vesselWood=mats.wood.clone();vesselWood.side=THREE.DoubleSide;extraMaterials.add(vesselWood)
  mesh(new THREE.CylinderGeometry(.35,.27,.48,20,1,true),vesselWood,bucket,0,.25,0)
  mesh(new THREE.CylinderGeometry(.275,.275,.025,20),mats.wood,bucket,0,.025,0)
  const bucketContents=mesh(new THREE.CircleGeometry(.315,24),mats.water,bucket,0,.38,0);bucketContents.rotation.x=-Math.PI/2
  for (const y of [.08,.4]) { const band=mesh(new THREE.TorusGeometry(y===.08?.29:.335,.018,6,24),mats.metal,bucket,0,y,0);band.rotation.x=Math.PI/2 }
  const handle=mesh(new THREE.TorusGeometry(.32,.025,6,24,Math.PI),mats.metal,bucket,0,.48,0); handle.rotation.y=Math.PI/2
  const mudBasket=new THREE.Group();scene.add(mudBasket)
  box(.8,.045,.58,0,0,0,mats.wood,mudBasket)
  for(const z of [-.29,.29])box(.86,.28,.045,0,.14,z,mats.rope,mudBasket)
  for(const x of [-.4,.4])box(.045,.28,.58,x,.14,0,mats.rope,mudBasket)
  for(let i=0;i<6;i++)for(const z of [-.319,.319])box(.02,.29,.015,-.35+i*.14,.14,z,mats.wood,mudBasket)
  const mudContents=mesh(new THREE.SphereGeometry(.32,12,8,0,Math.PI*2,0,Math.PI/2),mats.mud,mudBasket,0,.08,0);mudContents.scale.set(1.1,.5,.8)
  const fallingMud=new THREE.InstancedMesh(rockGeo,mats.mud,12);scene.add(fallingMud);fallingMud.visible=false
  const ladle=new THREE.Group();scene.add(ladle)
  mesh(new THREE.SphereGeometry(.25,18,10,0,Math.PI*2,Math.PI/2,Math.PI/2),vesselWood,ladle)
  const ladleContents=mesh(new THREE.CircleGeometry(.225,24),mats.water,ladle,0,-.06,0);ladleContents.rotation.x=-Math.PI/2
  rod(vec(.18,-.04,0),vec(.85,.16,0),.033,mats.wood,ladle)
  const pourMaterial=streamMaterial.clone();extraMaterials.add(pourMaterial)
  const pour=makeStream(pourMaterial)

  // Sheltering broadleaf trees and low sea-coast shrubs frame an open working
  // courtyard. Each crown is asymmetric, lobed and layered, with individual
  // pointed leaves breaking its outline; no regular sphere/tree primitives.
  const leafPaper=document.createElement('canvas');leafPaper.width=leafPaper.height=256
  const lp=leafPaper.getContext('2d')!;lp.fillStyle='#eeefd8';lp.fillRect(0,0,256,256)
  for(let i=0;i<100;i++){lp.strokeStyle=i%2?'rgba(104,144,107,.09)':'rgba(255,251,219,.2)';lp.lineWidth=3+noise(i+91)*8;lp.lineCap='round';lp.beginPath();const x=noise(i+17)*256,y=noise(i+71)*256;lp.moveTo(x,y);lp.quadraticCurveTo(x+12,y-8,x+24,y-3);lp.stroke()}
  const leafMap=new THREE.CanvasTexture(leafPaper);leafMap.colorSpace=THREE.SRGBColorSpace;textures.add(leafMap)
  const canopyMat=new THREE.MeshStandardMaterial({map:leafMap,color:0xffffff,vertexColors:true,roughness:1});extraMaterials.add(canopyMat)
  const canopyGeo=geom(new THREE.SphereGeometry(1,18,12)),cp=canopyGeo.getAttribute('position'),cc=new Float32Array(cp.count*3)
  const leafDark=new THREE.Color('#659785'),leafLight=new THREE.Color('#b6c88d')
  for(let i=0;i<cp.count;i++){
    const x=cp.getX(i),y=cp.getY(i),z=cp.getZ(i),a=Math.atan2(z,x),r=1+.11*Math.sin(a*5+y*3)+.065*Math.sin(a*9-y*5)
    cp.setXYZ(i,x*r,y<-.3?-.3+(y+.3)*.35:y*.78,z*r)
    const ink=leafDark.clone().lerp(leafLight,clamp(.4+y*.4+x*.1+Math.sin(a*4)*.08,0,1));cc.set([ink.r,ink.g,ink.b],i*3)
  }
  canopyGeo.setAttribute('color',new THREE.BufferAttribute(cc,3));canopyGeo.computeVertexNormals()
  const leafGeo=geom(new THREE.BufferGeometry())
  leafGeo.setAttribute('position',new THREE.Float32BufferAttribute([0,0,-.22,-.105,.035,-.04,0,.065,0,.105,.035,-.04,0,0,.23],3));leafGeo.setIndex([0,1,2,0,2,3,1,4,2,2,4,3]);leafGeo.computeVertexNormals()
  const leafAccentMat=new THREE.MeshStandardMaterial({color:0xb5cb91,roughness:1,side:THREE.DoubleSide});extraMaterials.add(leafAccentMat)
  const leafAccents=new THREE.InstancedMesh(leafGeo,leafAccentMat,1000);scene.add(leafAccents);let leafIndex=0
  function crown(parent:THREE.Group,x:number,y:number,z:number,sx:number,sy:number,sz:number,seed:number){
    const lobe=mesh(canopyGeo,canopyMat,parent,x,y,z);lobe.scale.set(sx,sy,sz);lobe.rotation.y=seed*.7
    parent.updateMatrixWorld(true)
    for(let n=0;n<20&&leafIndex<1000;n++){
      const a=noise(n+seed*37)*Math.PI*2,yy=.05+noise(n+seed*17)*.62,rr=Math.sqrt(1-yy*yy),p=vec(x+Math.cos(a)*sx*rr,y+yy*sy*.78,z+Math.sin(a)*sz*rr)
      parent.localToWorld(p);dummy.position.copy(p);dummy.rotation.set(noise(n+seed)*.3,a,noise(n+112)*.3);dummy.scale.setScalar(.5+noise(n+932)*.65);dummy.updateMatrix();leafAccents.setMatrixAt(leafIndex,dummy.matrix)
      leafAccents.setColorAt(leafIndex,color.setScalar(.9+noise(n+seed*33)*.18));leafIndex++
    }
  }
  for(const [i,spec] of [[-10.6,7.8,1], [12.1,5.8,.9], [11.7,-3.3,.85], [-12.2,.2,.8]].entries()){
    const [x,z,s]=spec as [number,number,number],tree=new THREE.Group();tree.position.set(x,groundHeight(x,z),z);tree.scale.setScalar(s);scene.add(tree)
    rod(vec(0,0,0),vec(.09,1.25,.02),.1,mats.wood,tree);rod(vec(.09,1.25,.02),vec(.16,2.65,-.06),.075,mats.wood,tree)
    for(const side of [-1,1])rod(vec(.1,1.5,0),vec(side*.8,2.6,.22),.045,mats.wood,tree)
    const foliage=new THREE.Group();tree.add(foliage)
    crown(foliage,0,2.9,0,1.35,1.1,1.17,i*10+1);crown(foliage,-.83,2.5,.3,.93,.83,.88,i*10+2);crown(foliage,.89,2.6,.18,1.05,.9,.87,i*10+3);crown(foliage,.2,2.55,-.8,.9,.77,.87,i*10+4)
  }
  const shrubs=[[-10.2,-1.3],[-11,3],[-8.8,8.8],[-5.5,10],[-1,10.4],[4.5,10],[11,8],[12,1],[-13.3,-3.8],[12,-1.6]]
  shrubs.forEach(([x,z],i)=>{
    const shrub=new THREE.Group();shrub.position.set(x!,groundHeight(x!,z!),z!);scene.add(shrub)
    crown(shrub,0,.55,0,.88,.65,.74,i+81);crown(shrub,.55,.39,.18,.65,.48,.55,i+101)
  })
  leafAccents.count=leafIndex;leafAccents.instanceMatrix.needsUpdate=true

  // Modest coastal vegetation, animated at the stems rather than moving the ground.
  const plants = new THREE.Group(); scene.add(plants)
  // Tapered, curved leaves with a shallow centre fold, gathered into tufts.
  // Their silhouette is pointed from every useful view, never a green card.
  const bladePositions:number[]=[],bladeUV:number[]=[],bladeIndices:number[]=[]
  for(let row=0;row<=7;row++){
    const t=row/7,w=.065*Math.pow(1-t,.72),bend=.2*t*t
    for(let side=0;side<3;side++){
      bladePositions.push(bend+(side-1)*w,.65*t-.07*t*t,.09*t*t+(side===1?.018*Math.sin(t*Math.PI):0))
      bladeUV.push(side/2,t)
    }
    if(row<7)for(let side=0;side<2;side++){
      const a=row*3+side;bladeIndices.push(a,a+3,a+1,a+1,a+3,a+4)
    }
  }
  const bladeGeo=geom(new THREE.BufferGeometry())
  bladeGeo.setAttribute('position',new THREE.Float32BufferAttribute(bladePositions,3));bladeGeo.setAttribute('uv',new THREE.Float32BufferAttribute(bladeUV,2));bladeGeo.setIndex(bladeIndices);bladeGeo.computeVertexNormals()
  const reeds = new THREE.InstancedMesh(bladeGeo,mats.grass,540); plants.add(reeds)
  const plantSeeds = Array.from({length:540},(_,i)=>{
    const tuft=Math.floor(i/9),theta=tuft/60*Math.PI*2,a=noise(i+633)*Math.PI*2,r=noise(i+744)*.18
    let x=Math.cos(theta)*(11.8+noise(tuft+81)*1.6)+Math.cos(a)*r,z=Math.max(-4.25,1.5+Math.sin(theta)*(8.8+noise(tuft+145)))+Math.sin(a)*r
    if(z<-3&&x>-7.4&&x<-4.6)x-=3
    if(z<-3&&x>-12.4&&x<-9)x-=3.5
    return{x,z,s:.45+noise(i+212)*.65}
  })
  for(let i=0;i<540;i++)reeds.setColorAt(i,color.setHSL(.23+noise(i+26)*.035,.2+noise(i+136)*.18,.4+noise(i+348)*.18))
  const windMat = new THREE.LineBasicMaterial({color:0xd7eef5,transparent:true,opacity:.23,depthWrite:false});extraMaterials.add(windMat)
  const windPositions = new Float32Array(36*6), windGeo=geom(new THREE.BufferGeometry());windGeo.setAttribute('position',new THREE.BufferAttribute(windPositions,3).setUsage(THREE.DynamicDrawUsage))
  const windLines = new THREE.LineSegments(windGeo,windMat);windLines.frustumCulled=false;scene.add(windLines)

  const points = [vec(-6,.9,-3),vec(-5,.22,-.4),vec(2.1,1.22,-.6),vec(-1.8,.62,5.4),vec(-1.8,.64,5.4)]
  const operationPoints=[points[0]!,vec(-6.5,.9,.9),points[2]!,points[3]!,vec(-2,.85,5.82)]
  const projected = new THREE.Vector3(), ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), plane = new THREE.Plane(), hit = new THREE.Vector3()
  let toolPoint: THREE.Vector3 | null = null, pointerWorking = false
  const previousToolTarget=new THREE.Vector3()
  type Carrier='mud'|'seawater'|'brine'|'salt'
  const isCarrier=(tool:ToolId|null):tool is Carrier=>tool==='mud'||tool==='seawater'||tool==='brine'||tool==='salt'
  const sourcePoints:Record<Carrier,THREE.Vector3>={mud:vec(-5,.2,-.4),seawater:vec(reservoir.x,.25,reservoir.z),brine:vec(2.1,.36,2.08),salt:vec(gatheredHeap.position.x,.32,gatheredHeap.position.z)}
  const destinationPoints:Record<Carrier,THREE.Vector3>={mud:points[2]!,seawater:points[2]!,brine:points[3]!,salt:basket.position.clone().add(vec(0,.56,0))}
  const carriers:Record<Carrier,THREE.Group>={mud:mudBasket,seawater:bucket,brine:ladle,salt:saltShovel}
  const carryEnds:Record<Carrier,THREE.Vector3>={mud:vec(2.56,1.63,-.6),seawater:vec(2.48,1.75,-.6),brine:vec(-1.45,1.17,5.1),salt:basket.position.clone().add(vec(0,.95,.13))}
  const carrierPosition=vec(0,0,0),carryFrom=vec(0,0,0),pourFrom=vec(0,0,0),saltPourFrom=vec(0,0,0),gestureAnchor=vec(0,0,0),grabOffset=vec(0,0,0),scraperRest=vec(-2,.135,5.5)
  let transportActionStarted=-Infinity,carryingStarted=-Infinity,scrapeStarted=-Infinity
  const scrapeFrom=scraperRest.clone(),scrapeTo=scraperRest.clone()
  function transportTool():Carrier|null{
    if(isCarrier(state.transportTool))return state.transportTool
    if(state.stage===2&&state.filter<.5)return 'mud'
    if(state.stage===2&&state.filter<1&&state.compacted>=1)return 'seawater'
    if(state.stage===3&&!state.filled&&state.settled>=1)return 'brine'
    if(state.stage===4&&state.gathered>=1&&state.collected<1)return 'salt'
    return null
  }
  function workTarget():THREE.Vector3{
    const tool=transportTool()
    if(tool)return state.cargo===tool||state.action==='pour'?destinationPoints[tool]:sourcePoints[tool]
    if(pointerWorking)return gestureAnchor
    if(state.stage===1)return operationPoints[1]!.copy(raking.position).add(vec(0,.78,.39))
    if(state.stage===4)return operationPoints[4]!.copy(scraper.position).add(vec(0,.68,.32))
    return operationPoints[state.stage]!
  }
  // Camera framing follows the next real operation, independently of the
  // captured drag target and the fixed reference points for each broad stage.
  function cameraTarget(stage:SaltStage=state.stage):THREE.Vector3{
    const transferTarget=(tool:Carrier)=>{
      const pouring=state.action==='pour'&&(state.activeTool===tool||state.transportTool===tool)
      return (state.cargo===tool||pouring?destinationPoints[tool]:sourcePoints[tool]).clone()
    }
    if(stage===1)return state.raked<1?raking.position.clone().add(vec(0,.78,.39)):points[1]!.clone()
    if(stage===2){
      if(state.filter<.5)return transferTarget('mud')
      if(state.compacted<1)return points[2]!.clone()
      if(state.filter<1)return transferTarget('seawater')
      return sourcePoints.brine.clone()
    }
    if(stage===3)return state.filled?points[3]!.clone():transferTarget('brine')
    if(stage===4){
      if(state.collected>=1)return destinationPoints.salt.clone()
      if(state.gathered>=1)return transferTarget('salt')
      return scraper.position.clone().add(vec(0,.68,.32))
    }
    return points[stage]!.clone()
  }
  let mobileOffsetY=0
  function framedOffset(pos?:THREE.Vector3,target?:THREE.Vector3,fov=camera.fov){
    const probe=camera.clone();probe.clearViewOffset();probe.fov=fov;probe.updateProjectionMatrix()
    if(pos&&target){probe.position.copy(pos);probe.lookAt(target)}
    probe.updateMatrixWorld(true)
    const anchor=cameraTarget().project(probe),rawY=(1-anchor.y)*height/2
    return clamp(rawY-clamp(height*.32,200,310),-height*.35,height*.35)
  }
  function applyFrame(){
    const desktop=THREE.MathUtils.smoothstep(width,900,1100),mobile=1-THREE.MathUtils.smoothstep(width,620,780)
    camera.setViewOffset(width,height,90*desktop,-18*desktop+mobileOffsetY*mobile,width,height)
    camera.updateProjectionMatrix()
  }
  let flight: { start:number; from:THREE.Vector3; to:THREE.Vector3; targetFrom:THREE.Vector3; targetTo:THREE.Vector3; fovFrom:number;fovTo:number } | null = null
  function fly(pos: THREE.Vector3, target: THREE.Vector3,fov=42) {
    flight = { start: performance.now(), from:camera.position.clone(), to:pos, targetFrom:controls.target.clone(), targetTo:target,fovFrom:camera.fov,fovTo:fov }
  }
  function setView(view: ViewMode) {
    const target = view === 'close' ? cameraTarget() : vec(-1,view==='overview'?1.6:.3,1.4)
    const small = width < 800 ? 1.3 : 1
    const offset = view === 'top' ? vec(.01,26*small,.5) : view === 'close' ? vec(7.7*small,7*small,9.7*small) : vec(8.4*small,1.4*small,11.2*small)
    fly(target.clone().add(offset),target,view==='overview'?58:42)
  }
  function focusStage(stage: SaltStage) {
    const target = cameraTarget(stage), small = width < 800 ? 1.4 : 1
    const offset = stage < 2 ? vec(10*small,9*small,12.5*small) : vec(7.5*small,7*small,10*small)
    fly(target.clone().add(offset),target)
  }
  const cancelFlight = () => { flight = null }; controls.addEventListener('start',cancelFlight)
  const cycleColors={
    zenith:['#87b8bf','#7b7eaa','#122338'],horizon:['#d5ddc5','#e4ac7c','#36506b'],
    cloud:['#efe7ce','#edc0a3','#66758b'],cloudShade:['#c4d2c1','#9f8d9f','#314358'],
    deep:['#5d9ba4','#747c96','#1d354c'],shallow:['#94c4b6','#ada694','#36586a'],ripple:['#d2dec1','#e6c5a4','#698295'],
  } as const
  const cyclePalette=Object.fromEntries(Object.entries(cycleColors).map(([key,colors])=>[key,colors.map(c=>new THREE.Color(c))])) as Record<keyof typeof cycleColors,THREE.Color[]>
  const ambientDay=new THREE.Color(0xe0e9d3),ambientNight=new THREE.Color(0x9ab0ca),groundDay=new THREE.Color(0xa09075),groundNight=new THREE.Color(0x54647d)
  const solarDay=new THREE.Color(0xffedcb),solarDusk=new THREE.Color(0xf0b38a),islandNight=new THREE.Color(0x597287)
  const baseSunAzimuth=Math.atan2(SALT_SUN_DIRECTION.z,SALT_SUN_DIRECTION.x),sunArcHeight=Math.asin(SALT_SUN_DIRECTION.y)
  function applyDayNight(){
    const cycling=state.stage===1&&state.raked>=1&&state.drying<1
    const cycle=dryingDayNight(cycling?state.drying:0),night=1-cycle.daylight
    const elevation=cycle.solarHeight*sunArcHeight,azimuth=baseSunAzimuth+cycle.azimuthOffset
    sunlightDirection.set(Math.cos(azimuth)*Math.cos(elevation),Math.sin(elevation),Math.sin(azimuth)*Math.cos(elevation))
    const moonAzimuth=baseSunAzimuth-cycle.azimuthOffset,moonElevation=-elevation*.7
    moonDirection.set(Math.cos(moonAzimuth)*Math.cos(moonElevation),Math.sin(moonElevation),Math.sin(moonAzimuth)*Math.cos(moonElevation))
    sun.position.copy(sunlightDirection).multiplyScalar(35);sun.intensity=(1.3+state.sunshine*.25)*cycle.daylight
    sun.color.copy(solarDay).lerp(solarDusk,cycle.twilight*.8)
    moonlight.position.copy(moonDirection).multiplyScalar(35);moonlight.intensity=night*.32
    hemis.intensity=THREE.MathUtils.lerp(1.45,.78,night);hemis.color.copy(ambientDay).lerp(ambientNight,night);hemis.groundColor.copy(groundDay).lerp(groundNight,night)
    for(const key of Object.keys(cycleColors) as (keyof typeof cycleColors)[]){
      const destination=key==='deep'||key==='shallow'||key==='ripple'?oceanMaterial.uniforms[key]!:skyMaterial.uniforms[key]!
      const palette=cyclePalette[key];(destination.value as THREE.Color).copy(palette[0]!).lerp(palette[1]!,cycle.twilight*.75).lerp(palette[2]!,night)
    }
    for(const material of islandMaterials)material.color.set(0xffffff).lerp(islandNight,night)
    skyMaterial.uniforms.night!.value=night
  }
  function applyState() {
    gate.position.y = state.gate*.58*(1-THREE.MathUtils.smoothstep(state.ebb,.9,1))
    reservoirWater.visible=state.gate>.01;reservoirWater.position.y=THREE.MathUtils.lerp(-.45,.13,clamp(state.gate,0,1))
    const reservoirOpen=state.gate*(1-THREE.MathUtils.smoothstep(state.ebb,0,.12))
    reservoirSluice.position.y=-.12+reservoirOpen*.67
    reservoirInletWater.visible=state.gate>.02&&state.ebb<.12;reservoirInletWater.position.y=.145
    // The tide has receded before raking. Raking adds grooves; sunshine, not
    // the rake itself, removes the residual moisture and lightens the salt mud.
    const dry=clamp(state.drying,0,1)
    const wet=state.gate*(1-state.ebb)
    fieldEbb.value=state.ebb
    fieldWater.visible=wet>.001;fieldWater.position.y=.081+wet*.084
    mats.mud.color.set(0xb4a78b).lerp(new THREE.Color(0xffffff),dry)
    mats.mud.roughness=.9+dry*.1
    const mudHeight=.29-clamp(state.compacted,0,1)*.15
    filterMud.visible=state.filter>.01;filterMud.scale.y=mudHeight;filterMud.position.y=.88+mudHeight*.5
    tamp.visible=state.stage===2&&state.compacted>0&&state.compacted<1
    if(tamp.visible){const p=clamp(state.compacted,0,1),contact=.88+mudHeight+.035;tamp.position.set(2.1+Math.sin(p*Math.PI*2)*.6,contact+Math.abs(Math.sin(p*Math.PI*6))*.22,-.6+Math.cos(p*Math.PI*2)*.4)}
    filterWater.visible=state.filter>.5; poolWater.visible=state.filter>.5
    poolWater.position.y=.08+Math.max(0,state.filter-.5)*.38
    const saltFraction=clamp(state.crystals/2,0,1)*(1-state.collected)
    troughs.forEach((tr,i)=>{
      // Only the selected foreground pan is the measured experiment. The spare
      // stone pans stay empty: one 10 kg batch must not visibly fill three pans.
      if(i>0){tr.water.visible=false;return}
      tr.water.visible=state.filled&&state.water>.025;tr.water.position.y=.185+clamp(state.water/8,0,1)*.21
      tr.deposit?.update(state.filled?saltFraction*(1-clamp(state.gathered,0,1)):0)
    })
    setHeapAmount(gatheredHeap,state.filled?saltFraction*clamp(state.gathered,0,1)*(state.cargo==='salt'?0:1):0)
    setHeapAmount(harvested,state.collected)
    applyDayNight()
    skyMaterial.uniforms.sunshine!.value=state.sunshine
    renderer.toneMappingExposure=.75
  }
  function animateTransport(now:number,t:number){
    const tool=transportTool(),age=(now-transportActionStarted)/1000
    for(const id of ['mud','seawater','brine','salt'] as const)carriers[id].visible=id===tool
    pour.visible=fallingMud.visible=fallingSalt.visible=false
    const saltAmount=state.filled?clamp(state.crystals/2,0,1)*clamp(state.gathered,0,1)*(1-state.collected):0
    setHeapAmount(gatheredHeap,state.cargo==='salt'?0:saltAmount)
    setHeapAmount(harvested,state.collected)
    if(!tool)return
    const object=carriers[tool],loaded=state.cargo===tool,scooping=state.action==='scoop',pouring=state.action==='pour'
    const fraction=clamp((age-(tool==='salt'&&pouring?.8:0))/(scooping?.9:1.2),0,1),ease=fraction*fraction*(3-2*fraction)
    let quantity=loaded?1:0
    object.rotation.set(0,0,0)
    if(pouring){
      const arrival=tool==='salt'?THREE.MathUtils.smoothstep(age,0,.8):THREE.MathUtils.smoothstep(fraction,0,.18)
      const startPoint=tool==='salt'?saltPourFrom:pourFrom
      carrierPosition.lerpVectors(startPoint,carryEnds[tool],arrival)
      const lift=tool==='salt'?Math.min(1.4,Math.hypot(startPoint.x-carryEnds.salt.x,startPoint.z-carryEnds.salt.z)*.55):.22
      carrierPosition.y+=Math.sin(arrival*Math.PI)*lift
      const tilt=Math.sin(Math.min(1,fraction*1.25)*Math.PI*.5)*(1-THREE.MathUtils.smoothstep(fraction,.78,1))
      if(tool==='salt')object.rotation.x=-tilt*.95
      else object.rotation.z=tilt*(tool==='mud'?1.05:1.15)
      quantity=1-THREE.MathUtils.smoothstep(fraction,.18,.79)
    }else if(scooping){
      carrierPosition.copy(sourcePoints[tool])
      if(tool==='salt'){
        const dipping=Math.sin(fraction*Math.PI)
        carrierPosition.y=.54-dipping*.32;carrierPosition.z+=.24*(1-dipping)
        object.rotation.x=-.16*dipping
      }else{
        carrierPosition.y+=tool==='brine'?.32:.35
        carrierPosition.y-=Math.sin(fraction*Math.PI)*(tool==='seawater'?.93:tool==='brine'?.45:.46)
        carrierPosition.z+=Math.sin(fraction*Math.PI)*(tool==='mud'?.28:.08)
        object.rotation.z=Math.sin(fraction*Math.PI)*(tool==='mud'?.3:.22)
      }
      quantity=THREE.MathUtils.smoothstep(fraction,.4,.8)
    }else if(loaded){
      const travel=clamp((now-carryingStarted)/950,0,1),u=travel*travel*(3-2*travel)
      carrierPosition.lerpVectors(carryFrom,carryEnds[tool],u);carrierPosition.y+=Math.sin(travel*Math.PI)*1.65
    }else{carrierPosition.copy(sourcePoints[tool]);carrierPosition.y+=tool==='brine'?.32:tool==='salt'?.2:.35}
    if(pointerWorking&&toolPoint&&!state.action)carrierPosition.lerp(toolPoint,.65)
    object.position.copy(carrierPosition);object.updateMatrixWorld(true)
    mudContents.visible=tool==='mud'&&quantity>.015;mudContents.scale.y=.5*Math.max(.05,quantity)
    bucketContents.visible=tool==='seawater'&&quantity>.015;bucketContents.position.y=.07+quantity*.31
    ladleContents.visible=tool==='brine'&&quantity>.015;ladleContents.position.y=-.2+quantity*.14
    setHeapAmount(shovelSalt,tool==='salt'?quantity:0)
    if(tool==='salt'&&pouring)setHeapAmount(harvested,state.collected+saltAmount*(1-quantity))
    if(tool==='salt'&&scooping)setHeapAmount(gatheredHeap,saltAmount*(1-quantity))
    const releasing=pouring&&fraction>.15&&fraction<.9
    if(tool==='mud'&&pouring&&fraction>.15){const height=.29*THREE.MathUtils.smoothstep(fraction,.15,.9);filterMud.visible=true;filterMud.scale.y=height;filterMud.position.y=.88+height*.5}
    if(tool==='brine'&&pouring&&!state.filled){const pan=troughs[0]!;pan.water.visible=fraction>.18;pan.water.position.y=.185+THREE.MathUtils.smoothstep(fraction,.18,.9)*.21}
    if(tool==='mud'&&releasing){
      fallingMud.visible=true
      const lip=object.localToWorld(vec(-.39,.2,0))
      for(let i=0;i<12;i++){
        const f=(fraction*2.1+noise(i+17))%1
        dummy.position.set(lip.x+(noise(i+33)-.5)*.18,THREE.MathUtils.lerp(lip.y,filterMud.position.y+filterMud.scale.y*.5,f),lip.z+(noise(i+55)-.5)*.26)
        dummy.scale.setScalar(.025+noise(i+37)*.025);dummy.rotation.set(i,f*5,i*.5);dummy.updateMatrix();fallingMud.setMatrixAt(i,dummy.matrix)
      }fallingMud.instanceMatrix.needsUpdate=true
    }
    if(tool==='salt'&&releasing){
      fallingSalt.visible=true
      const lip=object.localToWorld(vec(0,.04,-.26)),landing=basket.position.clone().add(vec(0,.052+.19*harvested.scale.y,0))
      const duration=Math.sqrt(Math.max(.025,lip.y-landing.y)*2/9.8)
      for(let i=0;i<56;i++){
        const f=(age*3.6+noise(i+315))%1,a=noise(i+542)*Math.PI*2,r=Math.sqrt(noise(i+116))*.15
        const elapsed=f*duration,s=.006+noise(i+822)*.009
        dummy.position.set(THREE.MathUtils.lerp(lip.x,landing.x+Math.cos(a)*r,f),lip.y-4.9*elapsed*elapsed,THREE.MathUtils.lerp(lip.z,landing.z+Math.sin(a)*r,f))
        dummy.rotation.set(f*2+i,noise(i+66)*Math.PI,f*3);dummy.scale.set(s,s*.65,s);dummy.updateMatrix();fallingSalt.setMatrixAt(i,dummy.matrix)
      }
      fallingSalt.instanceMatrix.needsUpdate=true
    }
    if((tool==='seawater'||tool==='brine')&&releasing){
      pour.visible=true
      const from=object.localToWorld(tool==='seawater'?vec(-.32,.44,0):vec(-.225,-.015,0))
      const amount=THREE.MathUtils.smoothstep(fraction,.15,.3)*(1-THREE.MathUtils.smoothstep(fraction,.7,.9))
      const pan=troughs[0]!
      if(tool==='brine'&&!state.filled){pan.water.visible=true;pan.water.position.y=.185+ease*.21}
      const endY=tool==='seawater'?1.055:pan.water.position.y
      writeStream(pour,from,endY+.006,tool==='seawater'?.12:.22,.044,amount,t)
      pourMaterial.uniforms.time!.value=t;pourMaterial.uniforms.flow!.value=amount
    }
  }
  let resizePending=true
  function resize():boolean {
    if(disposed)return false
    const w=Math.max(1,Math.round(host.clientWidth)),h=Math.max(1,Math.round(host.clientHeight))
    if(w===width&&h===height)return false
    width=w;height=h;renderer.setSize(w,h,false);camera.aspect=w/h
    if(w<780)mobileOffsetY=framedOffset()
    applyFrame()
    return true
  }
  camera.fov=58;camera.position.set(7.4,3,12.6);controls.target.set(-1,1.6,1.4);controls.update()
  // Resizing clears WebGL's drawing buffer. Defer it to the render callback so
  // the new size always receives a complete frame before the browser paints.
  const observer=new ResizeObserver(()=>{resizePending=true});observer.observe(host);resize()
  if(width<=700){camera.fov=42;controls.target.copy(points[0]!);camera.position.copy(points[0]!).add(vec(14,12.6,17.5))}
  controls.update()
  if(width<=700){mobileOffsetY=framedOffset();applyFrame()}
  const start=performance.now();let last=0
  function render(now:number) {
    if(disposed)return
    raf=requestAnimationFrame(render)
    if(document.hidden)return
    const resized=resizePending?resize():false;resizePending=false
    if(!resized&&now-last<24)return
    const delta=last?Math.min((now-last)*.001,.08):.033;last=now;const t=(now-start)*.001
    if(flight){
      const a=clamp((now-flight.start)/760,0,1),e=a*a*(3-2*a)
      camera.position.lerpVectors(flight.from,flight.to,e);controls.target.lerpVectors(flight.targetFrom,flight.targetTo,e)
      camera.fov=THREE.MathUtils.lerp(flight.fovFrom,flight.fovTo,e);camera.updateProjectionMatrix()
      if(width<780){mobileOffsetY=framedOffset();applyFrame()}
      if(a===1)flight=null
    }
    controls.update();ocean.material.uniforms.time!.value=t*.35;skyMaterial.uniforms.time!.value=t
    ocean.position.y=THREE.MathUtils.lerp(.165,-.19,state.ebb)
    shoreFoam.position.y=ocean.position.y+.012;foamMaterial.uniforms.uTime!.value=t
    channelWater.position.y=ocean.position.y;channelWater.visible=state.ebb<1
    channelMaterial.opacity=.68*(1-THREE.MathUtils.smoothstep(state.ebb,.8,1))
    const channelVertices=channelWater.geometry.attributes.position!
    for(let i=0;i<channelVertices.count;i++)channelVertices.setY(i,(channelVertices.getZ(i)+1.55)/3.1*(fieldWater.position.y-ocean.position.y))
    channelVertices.needsUpdate=true
    ebbLines.visible=state.stage===1&&state.ebb>0&&state.ebb<.95
    if(ebbLines.visible){
      ebbMaterial.opacity=.36*(1-THREE.MathUtils.smoothstep(state.ebb,.55,.95))
      for(let i=0;i<24;i++){
        const p=(noise(i+843)+t*.25)%1,q=Math.min(1,p+.035),x=-8+noise(i+713)*6,z=-.5+noise(i+175)*2.4
        const path=(k:number)=>{
          if(k<.65){const a=k/.65;return vec(THREE.MathUtils.lerp(x,-6,a),fieldWater.position.y+.006,THREE.MathUtils.lerp(z,-2.96,a))}
          const a=(k-.65)/.35;return vec(-6,THREE.MathUtils.lerp(fieldWater.position.y,ocean.position.y,a)+.008,THREE.MathUtils.lerp(-2.96,-5.7,a))
        }
        path(p).toArray(ebbPositions,i*6);path(q).toArray(ebbPositions,i*6+3)
      }
      ebbGeo.attributes.position!.needsUpdate=true
    }
    animateFiltration(now,t)
    const active=state.working||pointerWorking
    rake.visible=state.stage===1&&state.ebb>=1; scraper.visible=state.stage===4&&state.gathered<1
    raking.update({desired:state.stage===1&&toolPoint?toolPoint:raking.position,active:state.stage===1&&pointerWorking,progress:state.raked,drying:state.drying,delta})
    rake.position.copy(raking.position)
    dryingEffects.update(state,camera,delta)
    if(scraper.visible){
      if(pointerWorking&&toolPoint&&!transportTool())scraperRest.lerp(toolPoint,1-Math.exp(-delta*30))
      else if(now-scrapeStarted<650){const p=clamp((now-scrapeStarted)/650,0,1);scraperRest.lerpVectors(scrapeFrom,scrapeTo,p*p*(3-2*p))}
      constrainSaltWorkPoint(scraperRest,4);scraper.position.copy(scraperRest)
    }
    animateTransport(now,t)
    for(let i=0;i<plantSeeds.length;i++){
      const p=plantSeeds[i]!
      dummy.position.set(p.x,groundHeight(p.x,p.z),p.z);dummy.scale.setScalar(p.s);dummy.rotation.set(.1,noise(i+123)*Math.PI,Math.sin(t*1.6+i)*(.05+state.wind*.014)-state.wind*.025);dummy.updateMatrix();reeds.setMatrixAt(i,dummy.matrix)
    }
    reeds.instanceMatrix.needsUpdate=true
    windLines.visible=state.wind>0
    for(let i=0;i<36;i++){
      const x=((noise(i+941)*30+t*(.5+state.wind*.55))%30)-15,y=1+noise(i+32)*3,z=(noise(i+661)-.5)*14
      windPositions.set([x,y,z,x-.25-state.wind*.05,y+.015,z+.04],i*6)
    }
    windGeo.attributes.position!.needsUpdate=true
    renderer.render(scene,camera)
  }
  applyState();raf=requestAnimationFrame(render)
  return {
    update(next){
      const now=performance.now()
      if(next.action&&(next.action!==state.action||next.activeTool!==state.activeTool)){
        transportActionStarted=now
        if(next.action==='pour'&&isCarrier(next.activeTool)){
          pourFrom.copy(carriers[next.activeTool].position)
          if(next.activeTool==='salt')saltPourFrom.copy(saltShovel.position)
        }
        if(next.action==='pour'&&next.activeTool==='seawater')filtrationStarted=now
      }
      if(next.cargo&&next.cargo!==state.cargo&&isCarrier(next.cargo)){
        carryingStarted=now;carryFrom.copy(carriers[next.cargo].position)
      }
      if(next.gathered>state.gathered&&!pointerWorking){
        scrapeStarted=now;scrapeFrom.copy(scraperRest)
        scrapeTo.set(THREE.MathUtils.lerp(-1.4,-2.65,next.gathered),.135,5.35)
      }
      if(next.stage!==state.stage){toolPoint=null;pointerWorking=false}
      if(next.gathered<state.gathered){scraperRest.set(-2,.135,5.5);scrapeStarted=-Infinity}
      if(next.stage===0&&next.gate===0&&next.raked===0&&state.stage!==0){raking.reset();scraperRest.set(-2,.135,5.5);filtrationStarted=-Infinity}
      state={...next};applyState()
    },setView,focusStage,stopFlight:cancelFlight,
    queueRakeStroke(){if(state.stage===1&&state.ebb>=1)raking.queueStroke()},
    getTarget():ScreenPoint{projected.copy(workTarget()).project(camera);return{x:(projected.x+1)*width/2,y:(1-projected.y)*height/2,visible:projected.z>-1&&projected.z<1&&Math.abs(projected.x)<.98&&Math.abs(projected.y)<.95}},
    setToolPointer(x,y,active):number{
      const beginning=active&&!pointerWorking
      if(beginning){cancelFlight();gestureAnchor.copy(workTarget())}
      if(!active&&pointerWorking&&state.stage===1&&toolPoint)raking.endStroke(toolPoint)
      pointerWorking=active
      if(!active){toolPoint=null;return 0}
      pointer.set(x/width*2-1,1-y/height*2);ray.setFromCamera(pointer,camera)
      const carrier=transportTool()
      plane.set(vec(0,1,0),carrier?-(state.cargo===carrier?carryEnds[carrier].y:sourcePoints[carrier].y+.5):state.stage===1||state.stage===4?-gestureAnchor.y:-.065)
      if(ray.ray.intersectPlane(plane,hit)){
        previousToolTarget.copy(toolPoint??(state.stage===1?raking.position:scraperRest))
        if(beginning)grabOffset.copy(carrier?hit:state.stage===1?raking.position:scraperRest).sub(hit)
        toolPoint=hit.clone().add(grabOffset)
        if(carrier){toolPoint.x=clamp(toolPoint.x,-14,14);toolPoint.z=clamp(toolPoint.z,-9,11)}
        else if(state.stage===1||state.stage===4){
          constrainSaltWorkPoint(toolPoint,state.stage)
          return beginning?0:previousToolTarget.distanceTo(toolPoint)
        }
      }
      return 0
    },
    snapshot(){renderer.render(scene,camera);return renderer.domElement.toDataURL('image/png')},
    dispose(){
      disposed=true;cancelAnimationFrame(raf);observer.disconnect();controls.removeEventListener('start',cancelFlight);controls.dispose()
      raking.dispose()
      dryingEffects.dispose();troughs.forEach(tr=>tr.deposit?.dispose())
      heapInstances.forEach(object=>object.dispose())
      straw.dispose()
      geometries.forEach(g=>g.dispose());extraMaterials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());mats.dispose();sky.geometry.dispose();sky.material.dispose()
      scene.background=null;scene.environment=null
      renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()
    },
  }
}
