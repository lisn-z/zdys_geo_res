import * as THREE from 'three'

function sequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const { smoothstep, clamp, lerp } = THREE.MathUtils
const circle = 2 * Math.PI

// 一次生成八种积云纹理和一张卷云。RG 编码云团的起伏法线，B 为细节，A 为密度。
// 光照在渲染时按当前朝向计算，从下方看云底和从上方看云顶有不同的明暗。
function makeAtlas() {
  const size = 160
  const data = new Uint8Array(9 * size * size * 4)
  const random = sequence(151153)
  const values = Float32Array.from({ length: 65536 }, () => random() - .5)
  function noise(x: number, y: number) {
    const i = Math.floor(x), j = Math.floor(y)
    const u = smoothstep(x - i, 0, 1), v = smoothstep(y - j, 0, 1)
    const a = (j & 255) * 256, b = ((j + 1) & 255) * 256
    const l = i & 255, r = (i + 1) & 255
    return lerp(lerp(values[a+l]!, values[a+r]!, u), lerp(values[b+l]!, values[b+r]!, u), v)
  }
  const relief = new Float32Array(size * size)
  const read = (x: number, y: number) => relief[clamp(x,0,size-1)+clamp(y,0,size-1)*size]!
  for (let tile = 0; tile < 9; tile++) {
    for (let i = 0; i < relief.length; ++i) {
      const u = 2 * (i % size) / size - 1, v = 2 * Math.floor(i / size) / size - 1
      if (tile === 8) {
        const w = v + .35*u*u + .082*Math.sin(4*u+.5) + .077*noise(4*u,v*6)
        const threads = noise(u*4.8,w*19) + .45*noise(u*6,w*48) + .46*noise(u*3,w*4)
        relief[i] = .39 - .7*Math.abs(w) - .62*u*u + .64*threads
        continue
      }
      let x = 3.55*u + 27.3*tile, y = 3.55*v
      let shape = .736 - Math.hypot(u,v)
      for (let amp = .44; amp > .01; amp *= .55) {
        shape += amp * noise(x,y)
        const a = 1.62*x - 1.25*y
        y = 1.25*x + 1.62*y
        x = a
      }
      relief[i] = shape
    }
    for (let i = 0; i < relief.length; ++i) {
      const x = i % size, y = Math.floor(i / size)
      const u = 2 * x / size - 1, v = 2 * y / size - 1
      const at = 4 * (x + (tile % 3) * size + (y + Math.floor(tile / 3) * size) * 3 * size)
      const dx = u + 3.4*(read(x-4,y)-read(x+4,y)) + 1.84*(read(x-1,y)-read(x+1,y))
      const dy = v + 3.4*(read(x,y-4)-read(x,y+4)) + 1.84*(read(x,y-1)-read(x,y+1))
      const inverse = 1/Math.sqrt(dx*dx + dy*dy + .48)
      const d = relief[i]!
      const edge = 1 - smoothstep(Math.max(Math.abs(u),Math.abs(v)),.81,.985)
      data[at] = Math.round(127.5 * (1 + dx*inverse))
      data[at+1] = Math.round(127.5 * (1 + dy*inverse))
      data[at+2] = Math.round(255 * clamp(.5 + (d - read(x-3,y+4)) * 3.1, 0, 1))
      data[at+3] = Math.round(255 * edge * smoothstep(d, -.048, tile === 8 ? .72 : .207))
    }
  }
  const atlas = new THREE.DataTexture(data,size*3,size*3)
  atlas.magFilter = THREE.LinearFilter
  atlas.minFilter = THREE.LinearMipmapLinearFilter
  atlas.generateMipmaps = true
  atlas.needsUpdate = true
  return atlas
}

const vertexShader = /* glsl */ `
  attribute vec2 corner;
  attribute vec4 shape;
  attribute vec3 density;
  uniform float seconds, fade, night;
  varying vec2 coords;
  varying vec3 light;
  varying vec4 appearance;
  varying float curl;

  void main() {
    vec3 center = position;
    bool cirrus = shape.z > 7.5;
    float drift = seconds * (cirrus ? .019 : .007) + position.z*.39;
    center.x += sin(drift) * (cirrus ? 2.1 : .54);
    center.z += cos(drift * 1.4 + position.x*.1)*.18;
    vec3 look = cameraPosition - center;
    float range = length(look);
    look /= max(range,.0001);
    vec3 right = normalize(vec3(look.z,0.,-look.x));
    vec3 up = cross(look,right);
    float c = cos(shape.w), s = sin(shape.w);
    vec2 extent = shape.xy;
    if (cirrus) {
      right = vec3(c,0.,s);
      up = vec3(-s,0.,c);
    } else {
      // 沿视线投影扁椭球，俯视时看见水平延展的云顶。
      extent.y = sqrt(mix(extent.y*extent.y,extent.x*extent.x,look.y*look.y));
      vec3 rotated = c*right + s*up;
      up = -s*right + c*up;
      right = rotated;
    }
    vec3 world = center + right * (corner.x * extent.x) + up * (corner.y * extent.y);
    vec3 sun = normalize(vec3(-.63,.65,-.45));
    light = vec3(dot(sun,right),dot(sun,up),dot(sun,look));
    float haze = 1. - exp(-.018*max(0.,range-4.));
    float alpha = density.y * fade * smoothstep(.36,1.27,range/max(.09,extent.x));
    if (cirrus) alpha = density.y * fade * smoothstep(.16,1.7,abs(center.y-cameraPosition.y));
    alpha *= mix(1.,density.z,night);
    appearance = vec4(density.x+.25*look.y,alpha,haze,cirrus ? 1. : 0.);
    coords = (vec2(mod(shape.z,3.),floor(shape.z/3.))+.5+.49*corner)/3.;
    curl = sin(drift*1.9 + position.y*.62);
    gl_Position = alpha < .004 ? vec4(2.,2.,2.,1.) : projectionMatrix * viewMatrix * vec4(world,1.);
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D atlas;
  uniform float night;
  varying vec2 coords;
  varying vec3 light;
  varying vec4 appearance;
  varying float curl;
  void main() {
    vec4 sampleData = texture2D(atlas,coords);
    float alpha = sampleData.a * appearance.y;
    if (alpha < .004) discard;
    vec2 slope = sampleData.rg*2.-1.;
    vec3 normal = vec3(slope, sqrt(max(.001,1.-dot(slope,slope))));
    float direct = dot(normal,light);
    float fine = .18*(sampleData.b-.5) + .019*curl;
    float brightness = .13 + .57*appearance.x + .37*direct + fine;
    vec3 base = mix(vec3(.21,.328,.51),vec3(.59,.736,.885),smoothstep(-.09,.55,brightness));
    base = mix(base,vec3(1.,.968,.885),smoothstep(.32,.94,brightness));
    float rim = (1.-sampleData.a)*smoothstep(-.012,.83,direct);
    base += rim*vec3(.16,.132,.083);
    base = mix(base,vec3(.9,.959,1.),appearance.w);
    base = mix(base,vec3(.633,.789,.926),appearance.z);
    base *= mix(vec3(1.),vec3(.053,.096,.19),night);
    gl_FragColor = vec4(base,alpha);
    #include <colorspace_fragment>
  }
`

export function createClouds(root: THREE.Group) {
  const random = sequence(31741)
  const centers: number[] = [], corners: number[] = [], shapes: number[] = [], density: number[] = []
  const order: number[] = []
  function puff(x: number, y: number, z: number, width: number, height: number, light: number,
    opacity: number, clear: number, cirrus = false) {
    const tile = cirrus ? 8 : Math.floor(random() * 8)
    const angle = (random()-.5) * (cirrus ? .49 : .37)
    order.push(order.length)
    for (let j = 0; j < 4; j++) {
      centers.push(x,y,z)
      corners.push(j === 1 || j === 2 ? 1 : -1, j > 1 ? 1 : -1)
      shapes.push(width,height,tile,angle)
      density.push(light,opacity,clear)
    }
  }

  // 同一云底上生长多个对流单体，各自包着隆起的云顶和更小的边缘涡卷。
  function bank(x: number, base: number, z: number, radius: number, rise: number, cells: number) {
    const aspect = .51 + .44 * random()
    const a = random() * circle
    const clear = Math.hypot(x,z) > 28 && random() > .74 ? .14 : 0
    for (let j = 0; j < cells; j++) {
      const theta = j * 2.4 + a
      const r = radius * Math.sqrt(j / cells)
      const dx = Math.sin(theta) * r
      const dz = Math.cos(theta) * r * aspect
      const cx = x + dx, cz = z + dz
      const width = radius * (.37 + .28 * random())
      const h = rise * (.77 + .4*random()) * (1-.45*j/cells)
      const brightness = .42 - .18 * dx / radius - .14 * dz / radius
      puff(cx,base+.17*h,cz,width*1.38,.36*h,brightness-.13,.89,clear)
      puff(cx,base+.51*h,cz,width,h*.72,brightness+.14,.97,clear)
      for (let k = 0; k < 4; k++) {
        const angle = theta + 1.57*k
        const bulge = .29 + .58*random()
        const offset = (1.19-bulge)*.76
        const tuft = width * (.31+.25*random())
        const l = brightness + .54*bulge - .16*Math.sin(angle)
        puff(cx+width*offset*Math.sin(angle),base+h*bulge,cz+width*offset*Math.cos(angle),
          tuft,tuft*(.62+.49*random()),l,.87,clear)
      }
    }
  }

  // 航线前方留出河谷和雪山。近处云块错开左右两侧，升空时产生明显视差。
  bank(-4.55,2.62,-4.4,1.61,1.65,5)
  bank(4.22,2.15,-4.9,1.52,1.27,5)
  bank(-7.8,2.3,-12.6,2.93,2.31,7)
  bank(10.7,3.06,-14.6,4.05,2.6,8)
  bank(5.26,3.92,-9.8,1.25,.79,4)
  bank(-.9,3.4,-.34,.58,.63,4)
  bank(1.8,3.75,1.36,1.15,.71,4)
  bank(-3.93,2.86,3.88,2.07,1.48,5)

  for (let j = 0; j < 106; j++) {
    const r = 7 + Math.sqrt(j/106)*66
    const a = j*2.4 + .35*random()
    const x = Math.sin(a)*r, z = Math.cos(a)*r
    const width = (1.48 + random()*3.8)*Math.min(1.24,.37+r/36)
    if (z < 0 && z > -29 && Math.abs(x) < width*1.5 - z*.7) continue
    bank(x,2.25+1.25*random(),z,width,.51+random()*2.2,4+Math.floor(random()*3))
  }

  // 远方的强对流云沿垂直方向发展，接近对流层顶后沿风向摊开。
  for (let j = 0; j < 5; j++) {
    const a = j*2.4
    const x = -8.91 + 3.29*Math.sin(a)
    const z = -34 + 3.2*Math.cos(a)
    const top = 10.3 - j*.49
    for (let k = 0; k < 6; k++) {
      const y = lerp(3,top,k/5)
      const width = 2.29 + 1.86*random()
      const dx = .25*(y-3)
      puff(x+dx,y,z,width,2.55,.14+.133*k,.96,0)
      puff(x+dx+.59*width*Math.sin(a),y+.33,z+.55*width*Math.cos(a),1.92,1.75,.31+.12*k,.91,0)
    }
  }
  for (let j = 0; j < 26; j++) {
    const t = j/26
    puff(-12.1 + t*17.8,10.61+.32*random(),-34+5.43*(random()-.5),
      3.1 + 1.6*random(),1.31-.69*t,.88,.95-.52*t,0)
  }

  for (let j = 0; j < 38; j++) {
    const a = j*2.4
    const r = 4+random()*40
    puff(Math.sin(a)*r,9.15+1.72*random(),Math.cos(a)*r,6+random()*10,1.43+random()*3,
      1,.16+.27*random(),.32,true)
  }

  bank(2.23,3.44,-2.48,.91,.87,4)
  bank(-2.54,3.21,-2.67,1.11,.94,5)
  bank(5.8,3.72,-17.6,1.87,1.1,4)
  bank(-9.4,3.8,-18.2,2.91,1.18,5)

  const atlas = makeAtlas()
  const uniforms = { atlas: { value: atlas }, seconds: { value: 0 }, fade: { value: 1 }, night: { value: 0 } }
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, side: THREE.DoubleSide, transparent: true,
    depthTest: true, depthWrite: false, toneMapped: false,
  })
  material.forceSinglePass = true
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(centers,3))
  geometry.setAttribute('corner',new THREE.Float32BufferAttribute(corners,2))
  geometry.setAttribute('shape',new THREE.Float32BufferAttribute(shapes,4))
  geometry.setAttribute('density',new THREE.Float32BufferAttribute(density,3))
  // 按云层中部视点一次排序。相机只沿 Y 轴飞行，保留同一团内的叠放次序，
  // 避免升降中距离相近的两团云突然交换遮挡关系，引起亮暗跳变。
  const distances = order.map(i => centers[i*12]! ** 2 + (centers[i*12+1]! - 4.3) ** 2 + centers[i*12+2]! ** 2)
  order.sort((a,b) => distances[b]!-distances[a]!)
  const indices = new THREE.BufferAttribute(new Uint16Array(order.length*6),1)
  for (let j=0; j<order.length; j++) {
    const first = 4 * order[j]!
    indices.setXYZ(j*6,first,first+1,first+2)
    indices.setXYZ(j*6+3,first,first+2,first+3)
  }
  geometry.setIndex(indices)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = '积云、云砧与卷云'
  mesh.frustumCulled = false
  root.add(mesh)

  function update(km: number, time: number, night: number) {
    mesh.visible = km < 65
    if (!mesh.visible) return
    uniforms.fade.value = (1 - smoothstep(km,30,65)) ** 1.45
    uniforms.night.value = night
    uniforms.seconds.value = time
  }
  update(2.2,0,0)
  return {
    update,
    dispose() {
      root.remove(mesh)
      geometry.dispose()
      material.dispose()
      atlas.dispose()
    },
  }
}
