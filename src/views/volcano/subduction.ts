import * as THREE from 'three'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'
import { fbm, hash, mix, smooth } from '@/components/common/landform-lab/math'

// 剖面压缩了海盆和俯冲深度。左侧海底与下沉板片在海沟处共用一条接触线。
const seaLevel = 20
const trench = -18
function slabTop(x: number) {
  const u = x + 22
  return 16.6 - 0.42 * (u + Math.sqrt(u * u + 14))
}

function relief(x: number, z: number) {
  const coast = x + 2.8 * Math.sin(z * .14) + Math.sin(z * .31)
  const grain = fbm(x * .13, z * .13)
  const shelf = smooth(trench, -4, coast)
  const floor = coast <= trench ? slabTop(coast) : mix(slabTop(trench), 21.7, shelf)
  const hills = 1.7 + 10 * smooth(1, 45, -z)
  return floor + smooth(-9, 2, coast) * ((grain - .27) * hills + .7 * Math.sin(x * .19))
}

function buildSurface(root: THREE.Group) {
  const axis = [0]
  for (let x = .5; x <= 100; x += .5) axis.push(x)
  for (let x = 105; x <= 350; x += 5) axis.push(x)
  const xs = [...axis.slice(1).reverse().map(x => -x), ...axis]
  const front = new THREE.PlaneGeometry(1, 1, xs.length - 1, 1)
  const edge = front.getAttribute('position')
  const profile = front.getAttribute('uv')
  for (let k = 0; k < edge.count; k++) {
    const x = xs[k % xs.length]!
    const y = relief(x, 0)
    edge.setXYZ(k, x, k < xs.length ? Math.max(y, seaLevel) : -150, 0)
    profile.setXY(k, y, slabTop(x))
  }

  // 剖面后方保留真实海面、海岸和起伏的陆表，沿海没有预设的火山锥。
  const surface = new THREE.PlaneGeometry(1, 1, xs.length - 1, 58)
  const positions = surface.getAttribute('position')
  const colors = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3)
  const grass = new THREE.Color(0xa3c758)
  const forest = new THREE.Color(0x287960)
  const sand = new THREE.Color(0xefd388)
  const sea = new THREE.Color(0x0f75a5)
  const surf = new THREE.Color(0x57e6de)
  const color = new THREE.Color()
  for (let k = 0; k < positions.count; k++) {
    const x = xs[k % xs.length]!
    const z = -Math.pow(58 - Math.floor(k / xs.length), 1.15)
    const y = relief(x, z)
    const grain = fbm(x * .23, z * .21)
    positions.setXYZ(k, x, Math.max(seaLevel, y), z)
    if (y < seaLevel) color.copy(sea).lerp(surf, smooth(15, 20, y)).multiplyScalar(.9 + .32 * grain)
    else color.copy(forest).lerp(grass, grain).lerp(sand, 1 - smooth(20, 20.9, y))
    colors.setXYZ(k, color.r, color.g, color.b)
  }
  surface.setAttribute('color', colors)
  surface.computeVertexNormals()
  root.add(new THREE.Mesh(surface, new THREE.MeshLambertMaterial({ vertexColors: true })))

  const leaves = new THREE.InstancedMesh(branchGeometry(0), broadleafMaterial(undefined, ''), 840)
  const wood = new THREE.InstancedMesh(new THREE.CylinderGeometry(.05,.085,.93,5), new THREE.MeshLambertMaterial({ color: 0x654532 }), 840)
  const dummy = new THREE.Object3D()
  let count = 0
  for (let j = 0; j < 1650 && count < 840; j++) {
    const x = hash(4*j) * 90 - 8
    const z = -1 - hash(4*j + 1) ** 1.8 * 27
    const y = relief(x, z)
    if (y < 21.1 || fbm(x * .22, z * .32) < .42) continue
    const scale = .53 + hash(4*j + 2) * 1.12
    dummy.position.set(x, y + .28 * scale, z)
    dummy.rotation.y = hash(4*j + 3) * 6.28
    dummy.scale.set(scale, scale * 1.19, scale)
    dummy.updateMatrix()
    leaves.setMatrixAt(count, dummy.matrix)
    leaves.setColorAt(count, color.setHSL(.21 + .1 * hash(j), .59, .22 + .21 * hash(j+31)))
    dummy.position.y = y + .10 * scale
    dummy.updateMatrix()
    wood.setMatrixAt(count++, dummy.matrix)
  }
  leaves.count = wood.count = count
  root.add(leaves, wood)
  return front
}

const vertexShader = /* glsl */ `
  varying vec2 p;
  varying vec2 profile;
  void main() {
    p = position.xy;
    profile = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`

const fragmentShader = /* glsl */ `
  varying vec2 p;
  varying vec2 profile;
  uniform float q;
  float hash(vec2 cell) {
    vec3 v = fract(cell.xyx * vec3(.1031, .11369, .13787));
    v += dot(v, v.yzx + 19.19);
    return fract((v.x + v.y) * v.z);
  }
  float grain(vec2 v) {
    vec2 id = floor(v);
    vec2 t = smoothstep(vec2(0.), vec2(1.), fract(v));
    return mix(mix(hash(id), hash(id+vec2(1.,0.)), t.x),
               mix(hash(id+vec2(0.,1.)), hash(id+1.), t.x), t.y);
  }
  // 水平坐标表示前进距离，纵向是偏离轴线的距离。不同过程的箭头随路径弯折。
  float arrow(vec2 uv, float pixel) {
    float stem = max(abs(uv.x+1.14)-1.38, abs(uv.y)-.18);
    float head = max(-uv.x, .58 * uv.x + abs(uv.y) - .86);
    return 1. - smoothstep(-pixel, pixel, min(stem,head));
  }

  vec3 water(vec2 uv, float d) {
    float wave = grain(uv * vec2(.46, 2.3) - vec2(q*6.,0.));
    float fine = grain(uv * vec2(1.43, 7.6) + vec2(q*12.,wave));
    vec3 color = mix(vec3(.035,.285,.51),vec3(.088,.71,.85),smoothstep(13.,20.,uv.y));
    color += vec3(.18,.19,.13) * (1.-smoothstep(.12,1.7,d));
    color += vec3(.54,.77,.83)*smoothstep(.42,.90,.6*wave+.4*fine)*smoothstep(17.,20.,uv.y);
    return mix(color,vec3(.86,1.,1.),smoothstep(19.63,19.95,uv.y+.15*wave));
  }

  vec3 mantle(float warp, float chip, float dust) {
    float band = grain(p*vec2(.083,.26)+warp*.62);
    float fold = grain(vec2(.21*p.x,.64*p.y) + vec2(.55*warp,band*2.));
    vec3 rock = mix(vec3(.272,.163,.178),vec3(.59,.31,.207),band);
    rock += vec3(.090,.061,.048)*(fold-.5 + .82*warp + .62*chip + dust);
    rock += vec3(.09,.042,.024)*(1.-smoothstep(.012,.1,abs(fold-.48)));
    return rock * (.33 + .67 * smoothstep(-126.,-13.,p.y));
  }

  vec3 continent(float warp, float chip, float dust) {
    float height = p.y + .61*sin(.27*p.x+.09*p.y) + .37*warp + .11*chip;
    float beds = .5*height + .14*sin(height*1.3) + .061*warp;
    float layer = hash(vec2(floor(beds),5.));
    vec3 crust = mix(vec3(.47,.36,.322),vec3(.798,.604,.417),layer);
    crust *= .79 + .21*fract(beds);
    crust += .14*(1.-smoothstep(.005,.092,fract(beds)));
    crust += .047*sin(22.*beds+.5*chip);
    float fracture = abs(fract((p.x + 1.19*sin(.36*height) + .53*warp + .13*chip)*.15)-.5);
    crust *= 1. - .35*(1.-smoothstep(.0,.015,fracture))*smoothstep(-.43,.19,warp);
    float depth = profile.x-p.y;
    crust = mix(vec3(.33,.24,.183),crust,smoothstep(.10,.92,depth));
    crust = mix(crust,vec3(.53,.699,.219),smoothstep(20.15,20.82,profile.x)*(1.-smoothstep(.06,.4,depth)));
    return crust * (1.+.23*warp+.17*chip+.22*dust);
  }

  vec3 oceanicPlate(float normalDepth, float along, float pixel, float dust) {
    vec2 v = vec2(along,normalDepth);
    float dark = grain(v*vec2(.22,1.16));
    float tier = normalDepth + .16*dark + .18*grain(v*vec2(.48,2.));
    float seams = grain(v*vec2(.74,3.2));
    vec3 rock = mix(vec3(.116,.194,.302),vec3(.295,.439,.527),dark);
    rock = mix(rock,vec3(.31,.501,.535),1.-smoothstep(2.2,2.45,tier));
    rock = mix(rock,vec3(.769,.673,.50),1.-smoothstep(.53,.73,tier));
    rock *= .83 + .28*seams + .15*dust + .11*sin(11.*tier);
    rock += .25*(1.-smoothstep(.04,.18,abs(tier-2.45)));
    float crack = abs(fract((along + .57*tier + seams*.33)*.183)-.5);
    rock *= .69+.31*smoothstep(.0,.022,crack);
    float shaft = mod(along+6.,12.)-6.;
    float mark = arrow(vec2(shaft,normalDepth-3.76),pixel)*(1.-smoothstep(8.,11.9,along));
    return mix(rock,vec3(.89,.984,1.),mark*.94);
  }

  // 高压下释放的含水流体来自俯冲板片上部，流入上覆地幔楔。
  vec3 fluids(vec3 rock, float d, float pixel) {
    float release = smoothstep(.346,.486,q);
    if (release <= 0. || d < -.4 || p.y>3.8 || p.x<-.8 || p.x>20.) return rock;
    for (int i = 0; i < 4; i++) {
      float n = float(i);
      float sx = 1.2 + 5.*n;
      float t = sx+22.;
      float sy = 16.6 - .42*(t + sqrt(t*t + 14.));
      float h = (p.y-sy)/(1.91-sy);
      float x = mix(sx,4.2+2.85*n,h) + .38*sin(7.*h+n) + .12*sin(p.y*2.);
      float dist = abs(p.x-x);
      float rise = smoothstep(.348+.012*n,.495+.012*n,q);
      float wet = smoothstep(-.07,.06,h)*(1.-smoothstep(rise-.10,rise+.025,h));
      float phase = p.y - (q-.35)*67. - n*2.18;
      float motion = mod(phase+1.97,3.94)-1.97;
      float drops = length(vec2(dist,motion*.51));
      float pulse = 1.-smoothstep(.07,.23+pixel,drops);
      float tip = arrow(vec2(motion,dist)*2.02,pixel*1.8);
      float glow = exp(-2.36*dist) * (.46+.27*cos(1.6*phase));
      rock += vec3(.017,.46,.72)*wet*glow;
      rock = mix(rock,vec3(.41,.932,1.),wet*max(.62*pulse,tip));
    }
    return rock;
  }

  vec3 melt(vec3 rock, float warp, float chip, float pixel) {
    if (q<=.458 || p.y < -5.8 || p.y>20. || abs(p.x-8.)>15.) return rock;
    float hot = smoothstep(.458,.67,q);
    float collect = smoothstep(.68,.771,q);
    float travel = smoothstep(.738,.857,q);
    float reservoir = smoothstep(.835,.976,q);
    vec2 u = p-vec2(8.,1.77);
    vec2 drift = u + vec2(.77*warp+.23*chip,.45*chip+.46*warp);
    float zone = length(drift/vec2(7.9,3.8));
    float reacted = 1.-smoothstep(.81,1.32,zone + .53*(1.-hot));
    vec2 grains = mat2(.87,.49,-.49,.87)*(u*vec2(.72,.94)) + vec2(warp,chip)*.43;
    float patches = .73*grain(grains) + .27*grain(grains*1.81+warp);
    float films = abs(patches-.46);
    float glow = hot*reacted;
    rock += glow*vec3(.28,.045,.012);
    // 熔体沿固体矿物间的边界零散出现，留下深色的未熔物质。
    float contact = 1.-smoothstep(.015,.102,films);
    float mask = smoothstep(.32,.72,.65*contact + .34*chip + .4*patches + .22*hot);
    vec3 seams = mix(vec3(.99,.194,.006),vec3(1.,.827,.184),contact*contact);
    rock = mix(rock,seams,mask*glow);

    // 沿裂隙向上汇聚，进入地壳中的储集区；此时没有通向地表的火山通道。
    if (collect>0.) {
      float x = u.x+.26*sin(u.y*1.23)+.36*warp+.14*chip;
      float branch = abs(u.y - 3.65 + .72*abs(x) + .46*warp);
      branch = max(branch-.34, abs(x)-5.7);
      branch = max(branch, u.y+1.2-5.2*collect);
      float conduit = max(abs(x)-.49, max(3.35-u.y,u.y-3.58-9.81*travel));
      vec2 delta = drift-vec2(0.,12.62);
      delta.y += .35*sin(.77*u.x);
      float pool = (length(delta / vec2(5.74,2.12))-reservoir) * 2.12;
      float edge = min(min(branch,conduit),max(pool,5.8-6.*travel-3.*reservoir));
      float shade = exp(-max(0.,edge)*1.47);
      rock += vec3(.62,.116,.019)*shade*collect;
      if (edge < pixel) {
        float time = q*59.;
        float speed = mix(u.y,-abs(u.x),1.-smoothstep(2.2,3.7,u.y));
        vec2 route = vec2(x*1.6,(speed-time)*.69);
        vec2 swirl = .59*delta+vec2(.46*sin(delta.y+time),.34*cos(delta.x-time));
        float lens = smoothstep(10.1,11.9,u.y);
        float motion = mix(grain(route),grain(swirl),lens);
        float spark = mix(grain(route*1.76+motion),grain(swirl*2.31+motion),lens);
        float temp = .34*motion+.55*spark+.32*(1.-smoothstep(.015,.12,abs(.51-spark)));
        temp += .13*(1.-smoothstep(-.44,.0,edge));
        vec3 magma = mix(vec3(.97,.18,.016),vec3(1.,.79,.12),smoothstep(.21,.73,temp));
        magma = mix(magma,vec3(1.,.991,.72),smoothstep(.74,1.04,temp));
        float mark = arrow(vec2(mod(u.y-time+2.4,4.8)-2.4,x)*1.96,1.8*pixel);
        magma = mix(magma,vec3(1.,1.,.9),mark*smoothstep(3.95,4.5,u.y)*(1.-lens));
        rock = mix(rock,magma,(1.-smoothstep(-pixel,pixel,edge))*collect);
      }
    }
    return rock;
  }

  void main() {
    float pixel = max(.01, .71*fwidth(p.x));
    if (p.y > profile.x) {
      gl_FragColor = vec4(pow(water(p, p.y-profile.x),vec3(2.2)),1.);
    } else {
      float warp = grain(p*vec2(.18,.28))-.5;
      float chip = grain(p*vec2(.91,1.58))-.5;
      float dust = grain(p*4.5)-.5+.79*(grain(p*10.9)-.5);
      float u = p.x+22.;
      float bend = sqrt(u*u+14.);
      float slope = .42*(1.+u/bend);
      float arc = u + .148*(u+bend);
      float d = (profile.y-p.y)/sqrt(1.+slope*slope);
      float advance = 39.*smoothstep(-.07,.4,q) + 12.*q;
      float nose = length(vec2(max(0.,arc-10.-advance), d-3.32))-3.32;
      float slab = max(nose, -d);
      float crust = 8.6 + .47*sin(.28*p.x)+.87*warp+.24*chip;
      vec3 col = mantle(warp,chip,dust);
      if (p.x>=-18.) {
        float lith = smoothstep(crust-3.8,crust-3.35,p.y);
        vec3 base = vec3(.392,.313,.325)*(1.+.29*warp+.23*dust+.19*chip);
        col = mix(col,base,lith);
        col = mix(col,continent(warp,chip,dust),smoothstep(crust-.14,crust+.09,p.y));
      }
      if (slab<1.2) {
        col *= .66+.34*smoothstep(.0,1.2,slab);
        vec3 plate = oceanicPlate(d,arc-advance,pixel,dust);
        col = mix(col,plate,1.-smoothstep(-pixel,pixel,slab));
      }
      if (slab>-.45) col = fluids(col,-d,pixel);
      if (d < -.77) col = melt(col,warp,chip,pixel);
      col *= 1.-.51*smoothstep(96.,350.,abs(p.x));
      gl_FragColor = vec4(pow(clamp(col,0.,1.),vec3(2.2)),1.);
    }
    #include <colorspace_fragment>
  }
`

export function createSubduction(root: THREE.Group) {
  const q = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: { q }, vertexShader, fragmentShader,
    side: THREE.DoubleSide, toneMapped: false,
  })
  const face = new THREE.Mesh(buildSurface(root), material)
  face.name = '板块俯冲与地幔楔部分熔融'
  root.add(face)
  return {
    update(progress: number) {
      q.value = THREE.MathUtils.clamp(progress, 0, 1)
    },
  }
}
