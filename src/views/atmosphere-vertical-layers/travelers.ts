import * as THREE from 'three'
import { createShuttle } from './shuttle'
import { createSonde } from './sonde'
import { createOrbit, relayAltitude, type OrbitView } from './orbit'

type Point = [number, number, number]
const { sin, cos, PI } = Math
const { smoothstep } = THREE.MathUtils
const ivory = 0xf2f6f4, silver = 0xaebed0, steel = 0x58708b, ink = 0x10223b
const blue = 0x095699, turquoise = 0x13b6cc, gold = 0xf6ad37

// 将舷窗、骨架、光伏电池等细节烘进同一份顶点数据，每件飞行物只需一次绘制。
class Hull {
  private positions: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private indices: number[] = []

  part(geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    const base = this.positions.length / 3
    const { r, g, b } = new THREE.Color(color)
    const pos = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
    for (let i = 0; i < pos.count; i++) {
      this.positions.push(pos.getX(i) + x, pos.getY(i) + y, pos.getZ(i) + z)
      this.normals.push(n.getX(i), n.getY(i), n.getZ(i))
      this.colors.push(r, g, b)
    }
    const index = geometry.index
    for (let i = 0; i < (index?.count ?? pos.count); i++)
      this.indices.push(base + (index ? index.getX(i) : i))
    geometry.dispose()
  }

  face(color: number, a: Point, b: Point, c: Point, d: Point) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3))
    geo.setIndex([0, 1, 2, 2, 3, 0])
    geo.computeVertexNormals()
    this.part(geo, color)
  }

  box(color: number, x: number, y: number, z: number, w: number, h: number, depth: number) {
    this.part(new THREE.BoxGeometry(w, h, depth), color, x, y, z)
  }

  rod(color: number, a: Point, b: Point, radius: number, tip = radius, sides = 10) {
    const start = new THREE.Vector3(...a), dir = new THREE.Vector3(...b).sub(start)
    const geo = new THREE.CylinderGeometry(tip, radius, dir.length(), sides)
    const mid = start.addScaledVector(dir, .5)
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
    this.part(geo, color, mid.x, mid.y, mid.z)
  }

  mesh(name: string) {
    const geo = new THREE.BufferGeometry()
    geo.setIndex(this.indices)
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    // 相机局部坐标中的暖阳、冷色天光和轮廓反光，不改变主场景的灯光。
    const material = new THREE.ShaderMaterial({
      vertexColors: true, side: THREE.DoubleSide, transparent: true, toneMapped: false,
      uniforms: { fade: { value: 1 } },
      vertexShader: `
        varying vec3 paint, n, eye;
        void main(){
          vec4 p = modelViewMatrix * vec4(position, 1.);
          n = normalMatrix * normal;
          paint = color;
          eye = -p.xyz;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        varying vec3 paint, n, eye;
        uniform float fade;
        void main(){
          vec3 N = normalize(n) * (gl_FrontFacing ? 1. : -1.);
          vec3 V = normalize(eye);
          vec3 L = normalize(vec3(-.53,.83,.44));
          float diff = max(dot(N,L),0.);
          float spec = pow(max(dot(N,normalize(L+V)),0.),48.);
          float edge = pow(1.-clamp(dot(N,V),0.,1.),3.);
          vec3 lit = paint * (mix(vec3(.18,.24,.36),vec3(.52,.65,.78),N.y*.5+.5)
                            + vec3(.94,.86,.72)*diff);
          gl_FragColor = vec4(lit + .36*spec + edge*vec3(.09,.16,.21),fade);
          #include <colorspace_fragment>
        }`,
    })
    material.forceSinglePass = true
    const mesh = new THREE.Mesh(geo, material)
    mesh.name = name
    mesh.renderOrder = 12
    return mesh
  }
}

// 由机尾到机鼻，各截面的纵向坐标、半径及抬升量。两翼向后掠并略有上反角。
function jet() {
  const hull = new Hull()
  const shape: Point[] = [
    [-19,.05,1],[-18,.4,1],[-14,1.38,.53],[-11,1.85,.12],[-9,1.97,0],
    [13,1.97,0],[15,1.89,-.04],[16.5,1.61,-.17],[18,1.05,-.37],[19,.57,-.42],[19.45,.15,-.46],[19.49,.01,-.46],
  ]
  const body = new THREE.LatheGeometry(shape.map(([x,r]) => new THREE.Vector2(r,x)),40).rotateZ(-PI/2)
  const pos = body.getAttribute('position')
  for (let i=0;i<pos.count;i++) pos.setY(i,pos.getY(i)+shape[i%shape.length]![2])
  body.computeVertexNormals()
  hull.part(body,ivory)
  for (const side of [-1,1]) {
    // 侧窗、驾驶舱风挡和下腹涂装。
    const z = (span:number) => span * side
    for (let i=0;i<35;i++) {
      if (i===2 || i===17 || i===32) continue
      hull.part(new THREE.SphereGeometry(.145,8,5).scale(.87,1.24,.43),ink,i*.63-8.7,.34,z(1.935))
    }
    const windowEdge = (x:number,r:number,mid:number,a:number):Point =>
      [x,mid+(r+.064)*sin(a),z((r+.064)*cos(a))]
    for(const [a,b] of [[.31,.45],[.45,.61],[.61,.75]] as const)
      hull.face(ink,windowEdge(14.56,1.94,-.04,a),windowEdge(14.56,1.94,-.04,b),
        windowEdge(16.46,1.64,-.16,b+.13),windowEdge(16.46,1.64,-.16,a+.13))
    for(const [a,b] of [[.46,.65],[.65,.84],[.84,1.01],[1.055,1.28],[1.28,1.54]] as const)
      hull.face(ink,windowEdge(17.79,1.15,-.34,a),windowEdge(17.79,1.15,-.34,b),
        windowEdge(16.56,1.61,-.18,b),windowEdge(16.56,1.61,-.18,a))
    hull.face(blue,[-9,-.15,z(1.98)],[-9,-.54,z(1.94)],[13,-.46,z(1.96)],[13,-.22,z(1.99)])
    hull.face(turquoise,[-9,-.15,z(1.98)],[-13,.71,z(1.58)],[-14,1.03,z(1.34)],[-9,-.54,z(1.92)])
    hull.face(blue,[13,-.46,z(1.94)],[13,-.22,z(1.97)],[15.8,-.17,z(1.81)],[16.6,-.27,z(1.61)])
    hull.face(ivory,[4.5,-.37,z(1.6)],[-4.8,-.37,z(1.6)],[-8,1,z(17.7)],[-6.4,1,z(17.7)])
    hull.rod(silver,[4.5,-.38,z(1.6)],[-6.4,1,z(17.7)],.25,.066)
    hull.face(silver,[-3.3,-.31,z(2.2)],[-4.9,-.31,z(2.2)],[-7.83,.99,z(17.4)],[-7.46,.99,z(17.4)])
    hull.face(blue,[-8,1,z(17.7)],[-6.4,1,z(17.7)],[-7.55,3.4,z(18.1)],[-8.41,3.4,z(18.1)])
    hull.rod(turquoise,[-8.41,3.4,z(18.1)],[-7.55,3.4,z(18.1)],.1)
    hull.face(silver,[-12.5,.93,z(1.1)],[-16,.94,z(.8)],[-18.7,1.8,z(6.5)],[-17,1.8,z(6.52)])
    // 发动机挂架、短舱、进气口与风扇。
    const span = z(5.75)
    hull.box(steel,.95,-.65,span,2.35,1.04,.32)
    const motor = (a:number,b:number,r:number,s:number,color:number) =>
      hull.rod(color,[a,-1.94,span],[b,-1.94,span],r,s,28)
    motor(-1.78,.1,.55,1.1,steel)
    motor(-.91,1.24,1.08,1.42,blue)
    motor(1.24,3.02,1.42,1.38,blue)
    motor(3.02,3.32,1.38,1.33,silver)
    motor(3.32,3.37,1.17,1.15,ink)
    for(let i=0;i<12;i++){
      const a = i*PI/6
      hull.rod(steel,[3.38,-1.94+.29*cos(a),span+.29*sin(a)],
        [3.38,-1.94+cos(a+.36),span+sin(a+.36)],.04)
    }
    motor(3.37,3.64,.34,.11,silver)
  }
  hull.face(blue,[-10,1.49,0],[-16,1.36,0],[-18.5,8,0],[-16.25,8,0])
  hull.face(turquoise,[-13,3.34,.02],[-15.1,3.93,.02],[-18.5,8,.02],[-17.32,8,.02])
  hull.rod(gold,[-18.5,8,0],[-16.25,8,0],.15)
  const aircraft = hull.mesh('高空巡航客机')

  // 两道凝结尾迹从短舱后方渐宽、消散。仅用一张程序生成的透明度贴图。
  const pixels = new Uint8Array(128*64*4)
  for(let y=0;y<64;y++) for(let x=0;x<128;x++){
    const u = 1-x/127, at = (128*y+x)*4
    const v = (y/31.5-1 + u*.06*sin(u*16))/(.1+.45*u)
    pixels[at]=230; pixels[at+1]=245; pixels[at+2]=255
    pixels[at+3]=Math.round(222*Math.exp(-v*v*2)*smoothstep(u,0,.15)*(1-smoothstep(u,.14,1)))
  }
  const map = new THREE.DataTexture(pixels,128,64)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.colorSpace = THREE.SRGBColorSpace
  map.needsUpdate = true
  const trail = new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false})
  trail.forceSinglePass = true
  for (const side of [-1,1]) {
    const plume = new THREE.Mesh(new THREE.PlaneGeometry(48,8),trail)
    plume.position.set(-26,-1.94,side*5.75)
    plume.renderOrder = 11
    aircraft.add(plume)
  }
  return { aircraft, trail }
}

// 一侧展开的长太阳翼、隔热层和朝向地球的观测镜筒。
function imager(){
  const hull=new Hull()
  hull.box(gold,1.29,0,0,1.54,1.45,1.24)
  for(const y of [-.66,-.23,.23,.67])hull.box(ivory,1.29,y,0,1.62,.064,1.32)
  for(const x of [.56,2.02])hull.box(silver,x,0,0,.065,1.48,1.33)
  hull.box(steel,1.29,.84,0,1.34,.22,1.13)
  hull.box(ivory,1.29,1.04,0,.75,.22,.74)
  hull.rod(silver,[1.26,1.04,0],[1.26,1.91,0],.032)
  hull.rod(ink,[1.26,1.83,0],[1.26,2,0],.096)
  hull.rod(steel,[1.29,-.73,0],[1.29,-1.48,0],.53,.68,24)
  hull.rod(ivory,[1.29,-1.32,0],[1.29,-1.49,0],.7,.7,24)
  hull.rod(ink,[1.29,-1.49,0],[1.29,-1.52,0],.59,.59,24)
  hull.rod(blue,[1.29,-1.52,0],[1.29,-1.54,0],.38,.38,24)
  hull.rod(steel,[.6,0,0],[-.21,0,0],.1)
  hull.rod(silver,[2,0,0],[2.7,0,0],.07)
  hull.box(silver,2.65,0,0,.21,.85,.86)
  for(let j=0;j<3;j++){
    const x=-.78-j*1.36
    hull.box(ivory,x,0,0,1.34,1.81,.073)
    hull.box(ink,x,0,.04,1.29,1.76,.02)
    for(let a=0;a<5;a++)for(let b=0;b<7;b++)
      hull.box((a+b+j)%3?0x235bb5:0x1887be,x+(a-2)*.25,(b-3)*.247,.06,.227,.222,.018)
  }
  return hull.mesh('遥感卫星 · 400 km')
}

function satellite() {
  const hull = new Hull()
  for(const side of [-1,1]){
    hull.rod(silver,[side*.65,0,0],[side*1.25,0,0],.087)
    hull.rod(gold,[side*.76,0,0],[side*1.06,0,0],.17)
    for(let panel=0;panel<3;panel++){
      const x = side*(1.63+panel*.98)
      hull.box(silver,x,0,0,.95,1.45,.08)
      hull.box(ink,x,0,.045,.9,1.4,.02)
      for(let i=0;i<4;i++) for(let j=0;j<6;j++){
        const tone = [0x14539e,0x224386,0x284d9b,0x1963a3][(i+2*j+panel)%4]!
        hull.face(tone,[x-.43+i*.22,-.68+j*.23,.06],[x-.23+i*.22,-.68+j*.23,.06],
          [x-.23+i*.22,-.47+j*.23,.06],[x-.43+i*.22,-.47+j*.23,.06])
      }
      for(const y of [-.46,0,.46]) hull.box(0xb8b7b2,x,y,.067,.89,.013,.01)
    }
  }
  hull.rod(gold,[0,-.75,0],[0,.72,0],.8,.8,8)
  for (const y of [-.75,-.49,.72]) hull.rod(silver,[0,y,0],[0,y+.08,0],.82,.82,8)
  hull.box(steel,0,.88,0,.85,.25,.91)
  hull.box(ivory,0,1.11,0,.49,.27,.46)
  hull.rod(silver,[.34,.9,0],[.41,1.75,0],.027,.017)
  hull.rod(steel,[0,-.77,0],[0,-1.06,0],.48,.29,24)
  hull.rod(ink,[0,-1.06,0],[0,-1.09,0],.24,.24,24)
  hull.rod(steel,[0,0,.63],[0,0,.84],.27)
  const dish = new THREE.LatheGeometry([0,.12,.24,.36,.48,.6,.72].map(r=>new THREE.Vector2(r,r*r*.64)),36)
  hull.part(dish.rotateX(PI/2),ivory,0,0,.84)
  for(let i=0;i<3;i++){
    const a=i*2*PI/3
    hull.rod(steel,[.66*sin(a),.66*cos(a),1.13],[0,0,1.6],.019)
  }
  hull.rod(gold,[0,0,1.55],[0,0,1.74],.11,.07)
  return hull.mesh('通信卫星 · 1200 km')
}

// 同层的典型飞行器放大同屏。高度决定远近，回退时恢复原构图，拖动视线仍可环顾。
export function createTravelers(root: THREE.Group, lens: THREE.PerspectiveCamera, viewPoint: OrbitView) {
  const { aircraft, trail } = jet()
  const balloon = createSonde()
  const survey=createOrbit(root,imager(),400,0xffc358,viewPoint)
  const relay=createOrbit(root,satellite(),relayAltitude,0x6addff,viewPoint)
  const shuttleMaterial = aircraft.material.clone()
  const shuttle = createShuttle(shuttleMaterial)
  root.add(aircraft,balloon,shuttle)
  function update(km: number, t: number, night: number) {
    const aspect = lens.aspect
    const view=lens.view
    const width=view?.width ?? 1440
    const narrow=width<=620, compact=width<=1110
    const halfHeight=Math.tan(lens.fov*PI/360)
    const fit=halfHeight/Math.tan(63*PI/360)*Math.min(1,aspect/1.56)
      * (compact&&!narrow ? .82 : 1)
    const shift=view?.enabled ? view.offsetX/width : 0
    const band=(lo:number,hi:number,margin:number)=>
      (1-night)*smoothstep(km,lo,lo+margin)*(1-smoothstep(km,hi-margin,hi))
    // x、y 为回正时的屏幕比例，竖屏给浮卡和右侧高度轴留出空间。
    function place(model:THREE.Object3D,fade:number,size:number,x:number,y:number){
      model.visible=fade>.001
      if(!model.visible)return false
      model.position.set((x+shift-.5)*2*aspect*halfHeight,(.5-y)*2*halfHeight,-1)
      model.scale.setScalar(size*fit*(.56+.44*fade))
      return true
    }
    const center=narrow?.38:compact?.58:.54
    // 只在接近本次巡航高度时展示客机及其尾迹，避免近地穿树。
    const cruising=band(8.8,12.9,1.25)
    const jetNear=smoothstep(km,8.8,10.4)
    if(place(aircraft,cruising,.006+.010*jetNear,center+.05*sin(.24*t),
      (narrow?.53:.26)+jetNear*(narrow?.055:.18)+.018*cos(.28*t))){
      aircraft.material.uniforms.fade!.value=cruising
      aircraft.rotation.set(.61+.047*sin(.47*t),-.69+.064*cos(.31*t),.62,'ZXY')
      trail.opacity=cruising
    }
    const sounding=band(11,51,3)
    const sondeNear=1-smoothstep(Math.abs(km-31),0,13)
    if(place(balloon,sounding,.054+.072*sondeNear,center+.034*sin(.25*t),
      (narrow?.54:.32)+(narrow?.078:.295)*smoothstep(km,19,42)+.012*sin(.46*t))){
      balloon.userData.fade.value=sounding
      balloon.rotation.set(.019*cos(.72*t),-.32,.035*sin(.81*t))
    }
    // 极光、航天飞机与卫星同时可见。靠近一架时，另一架退到画面侧方。
    const coasting=band(85,500,14)
    const shuttleNear=1-smoothstep(Math.abs(km-300),0,98)
    const satelliteNear=smoothstep(km,310,400)*(1-smoothstep(km,430,500))
    const shuttleX=(narrow?.23:compact?.50:.435)+.07*shuttleNear-.023*satelliteNear
    const shuttleY=narrow?.633:.54+.145*satelliteNear-.06*shuttleNear
    if(place(shuttle,coasting,.049+.034*shuttleNear-.016*satelliteNear,
      shuttleX+.015*sin(.19*t),shuttleY+.014*cos(.17*t))){
      shuttleMaterial.uniforms.fade!.value=coasting
      shuttle.rotation.set(.66+.07*sin(.29*t),-.58+.15*cos(.24*t),.16+.036*sin(.23*t),'ZXY')
    }
    // 两颗卫星各自沿固定半径的轨道运动。
    const low=band(85,500,15)
    const high=(1-night)*smoothstep(km,500,525)
    const near=1-smoothstep(Math.abs(km-relayAltitude),0,780)
    survey(t,low,fit*(.041+.017*satelliteNear-.012*shuttleNear),aspect,narrow)
    // 远景按轨道大小放大卫星，避免竖屏缩成光点或太阳翼遮住地球。
    const orbitSize=.05*(6371+relayAltitude)/Math.hypot(viewPoint.eyeKm.length(),6371+relayAltitude)
    relay(t,high,THREE.MathUtils.lerp(fit*(.019+.014*near),orbitSize,viewPoint.overview),aspect,narrow)
  }
  update(0,0,0)
  return { update }
}
