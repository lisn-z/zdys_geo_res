import * as T from 'three'

const { lerp, smoothstep, clamp } = T.MathUtils
const lanes = [45.45, 50.55] as const
const halfWidth = 1.85
const mitre = 0.58
const gateZ = (i: number) => 31 - 12.4 * i
// 固定闸台基准。下闸首略高于通航示例水位，给最高 2.2 的尾水留出干舷。
const lowerSill = 2.1, upperSill = 13
const rise = (upperSill-lowerSill)/5
const order = ['一', '二', '三', '四', '五']

// Each exchange uses two equal-area chambers, except at the river boundaries.
// Geometry is indexed downstream to upstream. The public levels array follows
// the actual chamber numbers, from 1 (upstream) through 5 (downstream).
export function lockState(progress: number, up: number, down: number, descending = false) {
  // Snap button stop values to the exact shared phase boundaries.
  const p = Math.round(clamp(progress, 0, 1) * 5e9) / 1e9
  const stage = Math.min(4, Math.floor(p))
  const t = Math.round((p - stage) * 1e9) / 1e9
  const exchange = smoothstep(t, 0.34, 0.66)
  const level = (k: number) => lerp(down, up, (descending ? 5 - k : k) / 5)
  const levels = Array.from({ length: 5 }, (_, i) => {
    if (i < stage) return level(i + 1)
    if (i === stage) return level(i + exchange)
    if (i === stage + 1) return level(i + 1 - exchange)
    return level(i + 1)
  })
  const y = levels[stage]!
  if (!descending) levels.reverse()

  // The two halves of a transit share speed at the gate centre.
  const middle = gateZ(stage + 0.5)
  const entering = stage === 0 ? smoothstep(t, 0, .22) : 2 * smoothstep(t, -.22, .22) - 1
  const leaving = stage === 4 ? smoothstep(t, .78, 1) : 2 * smoothstep(t, .78, 1.22)
  const distance = t < .22 ? lerp(stage === 0 ? 36.7 : gateZ(stage), middle, entering)
    : t > .78 ? lerp(middle, stage === 4 ? -36.7 : gateZ(stage + 1), leaving) : middle
  const entryGate = descending ? 5 - stage : stage
  const exitGate = entryGate + (descending ? -1 : 1)
  const opening = Array.from({ length: 6 }, (_, i) => {
    if (i === entryGate) return 1 - smoothstep(t, .22, .34)
    if (i === exitGate) return smoothstep(t, .66, .78)
    return 0
  })
  const from = descending ? '上游' : '下游'
  const to = descending ? '下游' : '上游'
  const chamber = '第' + order[descending ? stage : 4 - stage] + '闸室'
  const text = p === 5 ? '船舶已驶入' + to + '航道'
    : t < .22 ? '船舶驶入' + chamber
    : t < .34 ? '关闭' + from + '侧人字门'
    : t < .66 ? (descending ? '闸室泄水，船随水面下降' : '闸室充水，船随水面上升')
    : t < .78 ? '水位齐平，开启' + to + '侧人字门'
    : stage === 4 ? '船舶驶向' + to + '航道' : '船舶驶出' + chamber
  return { x: lanes[descending ? 1 : 0], y, z: descending ? -distance : distance, stage, text, levels, opening }
}

const white = 0xfffbeb, red = 0xd84431, yellow = 0xffb52a
const steel = 0x4b6570, glass = 0x195173, coal = 0x243745

// Bake small architectural details into one vertex-coloured mesh per moving part.
type Block = (x:number,y:number,z:number,w:number,h:number,d:number,c:number) => void
type Pipe = (x:number,y:number,z:number,x1:number,y1:number,z1:number,r:number,c:number) => void
type Ring = (x:number,y:number,z:number,r:number,tube:number,c:number,side?:boolean) => void
function build(blocks: (box:Block,pipe:Pipe,ring:Ring) => void) {
  const g = new T.BoxGeometry(1, 1, 1)
  const xyz: number[] = [], rgb: number[] = [], normals: number[] = [], indices: number[] = []
  const vertex = g.getAttribute('position'), normal = g.getAttribute('normal')
  const color = new T.Color()
  const box:Block = (x,y,z,w,h,d,c) => {
    const base = xyz.length / 3
    color.set(c)
    for (let i = 0; i < vertex.count; ++i) {
      xyz.push(x + w * vertex.getX(i), y + h * vertex.getY(i), z + d * vertex.getZ(i))
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      rgb.push(color.r, color.g, color.b)
    }
    for (const i of g.index!.array) indices.push(base + i)
  }
  const cylinder = new T.CylinderGeometry(1,1,1,6)
  const axis = new T.Vector3(0,1,0), direction = new T.Vector3()
  const matrix = new T.Matrix4(), rotation = new T.Quaternion()
  const point = new T.Vector3(), scale = new T.Vector3()
  function append(s:T.BufferGeometry,c:number) {
    const base = xyz.length/3
    const p = s.getAttribute('position'), n = s.getAttribute('normal')
    color.set(c)
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i).applyMatrix4(matrix)
      xyz.push(point.x,point.y,point.z)
      point.fromBufferAttribute(n,i).applyQuaternion(rotation)
      normals.push(point.x,point.y,point.z)
      rgb.push(color.r,color.g,color.b)
    }
    for(const i of s.index!.array) indices.push(base+i)
  }
  const pipe:Pipe = (x,y,z,x1,y1,z1,r,c)=>{
    direction.set(x1-x,y1-y,z1-z)
    scale.set(r,direction.length(),r)
    rotation.setFromUnitVectors(axis,direction.normalize())
    matrix.compose(point.set((x+x1)*.5,(y+y1)*.5,(z+z1)*.5),rotation,scale)
    append(cylinder,c)
  }
  blocks(box,pipe,(x,y,z,r,tube,c,side=false)=>{
    const shape=new T.TorusGeometry(r,tube,6,14)
    rotation.setFromAxisAngle(axis,side ? Math.PI/2 : 0)
    matrix.compose(point.set(x,y,z),rotation,scale.setScalar(1))
    append(shape,c)
    shape.dispose()
  })
  cylinder.dispose()
  g.dispose()
  const geo = new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(indices)
  return new T.Mesh(geo,new T.MeshLambertMaterial({ vertexColors:true }))
}

function cargoShip() {
  const hull = new T.Shape()
  hull.moveTo(-.87, 2.52)
  hull.lineTo(-.93, 1.85)
  hull.lineTo(-.93,-1.56)
  hull.quadraticCurveTo(-.82,-2.43,0,-2.86)
  hull.quadraticCurveTo(.82,-2.43,.93,-1.56)
  hull.lineTo(.93,1.85)
  hull.lineTo(.87,2.52)
  hull.closePath()
  const ship = new T.Group()
  ship.name = '过闸集装箱船'
  const layer = (y: number, h: number, color: number, scale: number) => {
    const geometry = new T.ExtrudeGeometry(hull, {depth:h, bevelEnabled:false,curveSegments:7})
    geometry.rotateX(Math.PI/2)
    const p = geometry.getAttribute('position')
    const tints = new Float32Array(p.count*3)
    const tint = new T.Color()
    for(let i=0;i<p.count;i++){
      const bow = smoothstep(-p.getZ(i),1.75,2.86)
      const high = y + p.getY(i)
      // The forecastle rises toward the stem. Keep the painted waterline level.
      p.setY(i,p.getY(i)+.14*bow*smoothstep(high,.17,.45))
      tint.set(color).multiplyScalar(.55+.45*smoothstep(high,-.07,.46))
      tint.toArray(tints,i*3)
    }
    geometry.setAttribute('color',new T.BufferAttribute(tints,3))
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({vertexColors:true}))
    mesh.position.y = y
    mesh.scale.set(scale,1,scale)
    ship.add(mesh)
  }
  layer(.14,.47,red,.96)
  layer(.52,.385,0x14375c,1)
  layer(.56,.042,white,.99)
  layer(.569,.012,0x6b8083,.92)
  ship.add(build((box,pipe,ring) => {
    const colors = [0xc0492e,0xef8626,0x236589,0xecba48,0x3a8889,0xc9352b]
    for (let col = 0; col < 3; col++) {
      const x = (col-1) * .51
      for (let row=0; row<3; row++) {
        const z = (row-1)*.99-.38
        for(let tier=0; tier < (row===0 && col!==1 ? 1:2); tier++) {
          const y = .78 + tier*.411
          const c = colors[(col*4+row+tier*3)%colors.length]!
          box(x,y,z,.48,.39,.95,c)
          box(x,y-.197,z,.484,.019,.956,0x38464b)
          for(let b=0; b<7; b++) box(x,y+.196,z+(b-3)*.126,.44,.022,.038,c)
          if(col!==1){
            const edge=x+Math.sign(x)*.241
            for(let b=0;b<7;b++)box(edge,y,z+(b-3)*.126,.026,.325,.041,c)
            box(edge,y+.052,z+.175,.033,.067,.23,0xf4edcd)
          }
          if(row!==1)for(const s of [-1,1]){
            box(x+s*.12,y,z+Math.sign(row-1)*.479,.018,.357,.014,0xdbdacf)
          }
        }
      }
    }
    box(0,.93,1.78,1.26,.79,.91,white)
    box(0,1.24,1.78,1.49,.08,.99,white)
    box(0,1.44,1.78,1.47,.27,.84,glass)
    box(0,1.61,1.78,1.62,.085,.99,white)
    box(0,1.69,1.86,.86,.09,.48,0xe59236)
    pipe(0,1.72,1.87,0,2.34,1.87,.033,white)
    box(0,2.12,1.87,.69,.046,.05,white)
    box(0,2.34,1.87,.23,.049,.093,coal)
    pipe(0,.61,-2.28,0,1.49,-2.28,.024,white)
    box(0,1.39,-2.12,.035,.19,.31,red)
    box(0,.77,2.226,.21,.4,.033,0x2c6677)
    box(0,.69,-2.05,.33,.19,.21,coal)
    pipe(-.25,.78,-2.05,.25,.78,-2.05,.075,steel)
    // Aft working deck, bridge wings, lifebuoys and radar.
    pipe(-.83,.79,2.48,.83,.79,2.48,.02,white)
    for(let i=-2;i<=2;i++)pipe(i*.4,.56,2.48,i*.4,.8,2.48,.016,white)
    for(let i=-2;i<=2;i++)box(i*.227,1.076,2.238,.148,.122,.034,glass)
    for(const x of [-.36,.36])ring(x,.825,2.266,.103,.031,0xff5722)
    for (const s of [-1,1]) {
      pipe(s*.885,.77,1.95,s*.885,.77,-1.57,.018,white)
      pipe(s*.885,.77,-1.57,s*.62,.842,-2.26,.018,white)
      pipe(s*.62,.842,-2.26,0,.892,-2.78,.018,white)
      for(let i=0;i<9;i++) box(s*.885,.66,1.95-i*.44,.026,.23,.032,white)
      pipe(s*.62,.59,-2.26,s*.62,.84,-2.26,.016,white)
      for(let i=0;i<4;i++){
        const z=1.63-i*1.01
        pipe(s*.904,.65,z,s*.963,.46,z,.017,0x877762)
        ring(s*.954,.34,z,.127,.047,0x172025,true)
      }
      box(s*.702,1.72,1.5,.104,.09,.12,s<0?red:0x27a25d)
      pipe(s*.265,2.12,1.87,s*.265,2.32,1.87,.012,steel)
      pipe(s*.69,.849,1.33,s*.69,.849,1.86,.075,0xf76c23)
      box(s*.68,1.03,2.13,.19,.9,.19,coal)
      box(s*.68,1.24,2.13,.21,.2,.21,red)
      for(let k=0;k<3;k++) box(s*.632,1.062,1.48+.28*k,.03,.13,.17,glass)
      for(let i=-2;i<=2;i++) box(i*.28,1.44,1.78+s*.42,.031,.28,.046,white)
    }
  }))
  return ship
}

// The water lines on opposite faces of the central pier can be different.
// Keep the masonry grain fixed in the wall and only move the wet edge.
function concrete(material:T.MeshLambertMaterial, levels:T.Vector4, noise:T.Texture) {
  material.customProgramCacheKey=()=> 'chamber-concrete'
  material.onBeforeCompile = shader=>{
    shader.uniforms.heads={value:levels}
    shader.uniforms.grain={value:noise}
    shader.vertexShader='varying vec3 pier;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\npier = position;'
    )
    shader.fragmentShader=`
      varying vec3 pier;
      uniform vec4 heads;
      uniform sampler2D grain;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float east=step(48.,pier.x);
      float level=mix(heads.x,heads.y,east);
      float openGate=mix(heads.z,heads.w,east);
      vec2 surface=vec2(pier.z+pier.x*.073,pier.y);
      float fine=texture2D(grain,surface/vec2(4.8,3.6)).r;
      float run=texture2D(grain,surface/vec2(8.,130.)).r;
      float damp=texture2D(grain,surface/vec2(30.,23.)).r;
      // Keep the descending stairs beyond the end of each chamber dry.
      if(pier.y<.32 && abs(pier.z)<6.195) {
        float edge=pier.y-level+.035*(fine-.5)+.052*(damp-.5);
        float contact=1.-smoothstep(.0,.26,edge);
        float wet=1.-smoothstep(.04,.63,edge-.24*run);
        float stain=1.-smoothstep(-.65,.05,pier.y-.28*damp);
        float mineral=1.-smoothstep(.02,.10,abs(pier.y+.07+.055*run));
        float cap=1.-smoothstep(.08,.29,.35-pier.y);
        vec2 detail=vec2(pier.z/1.55,pier.y/.87);
        vec2 joint=abs(fract(detail+.5)-.5);
        vec2 spread=clamp(fwidth(detail),vec2(.002),vec2(.15));
        vec2 seams=1.-smoothstep(vec2(.0),.015+spread,joint);
        float line=max(seams.x,seams.y);
        float rivulets=smoothstep(.56,.91,run)*(.3+.7*damp);
        diffuseColor.rgb*=.97+.22*(damp-.5)+.13*(fine-.5)-.31*rivulets;
        diffuseColor.rgb*=1.-.24*line-.18*cap;
        diffuseColor.rgb*=mix(vec3(1.),vec3(.77,.86,.78),stain);
        diffuseColor.rgb+=mineral*vec3(.052,.049,.037);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.35,.55,.53),wet);
        diffuseColor.rgb*=1.-.43*contact;
      } else if(pier.y<.635) {
        float grit=texture2D(grain,pier.xz/4.).r;
        float hut=1.-smoothstep(.82,1.44,abs(pier.z-5.08));
        float line=abs(fract(pier.z/1.55+.5)-.5);
        diffuseColor.rgb*=(.96+.18*(grit-.5)-.25*hut)*(.84+.16*smoothstep(.0,.025,line));
      }
      if(diffuseColor.r>.95 && diffuseColor.b>.95 && diffuseColor.g<.015) {
        diffuseColor.rgb=mix(vec3(1.,.052,.011),vec3(.03,1.,.29),openGate);
      }
    `)
  }
}

function banks(length: number, entry: boolean, stair: boolean) {
  return build((box,pipe) => {
    for (const x of [42.8,48,53.2]) {
      const w = x === 48 ? 1.4 : 1.6
      box(x,-8.6,0,w+.02,17.9,length,0xb0b3a8)
      box(x,.46,0,w+.045,.27,length,0xe5dfd1)
      box(x,.607,0,w-.27,.03,length-.04,0x969c9a)
      for (const side of [-1,1]) {
        const edge = x + w/2*side
        if (x!==48 && (x-48)*side>0) {
          // Two horizontal guard rails along the outside service road.
          const r=edge-side*.08
          for(const y of [.784,.92])box(r,y,0,.031,.037,length-.06,steel)
          for(let i=0;i<=9;i++)box(r,.76,(i/9-.5)*(length-.13),.05,.35,.051,white)
          continue
        }
        box(edge-side*.11,.65,0,.07,.054,length-.04,yellow)
        if (!entry) {
          // The red and white staff on the chamber wall gives a fixed scale
          // against which to read the changing water surface.
          const staff = -length*.26
          box(edge,-2.435,staff,.064,5.47,.27,white)
          for (let mark=0; mark<14; mark++) {
            box(edge+side*.035,.18-mark*.39,staff,.026,.18,.255,red)
          }
          const ladder = length*.143
          for(const dz of [-.14,.14])box(edge+side*.063,-2.18,ladder+dz,.04,6.17,.042,yellow)
          for(let j=0;j<23;j++)box(edge+side*.063,.51-j*.253,ladder,.038,.043,.306,0xf3b93a)
          // Piston housing, signal head and capstan at each gate recess.
          const rz=length/2-.49
          const arm=edge-side*.16
          pipe(arm,.66,rz,arm,.66,rz-.98,.075,steel)
          pipe(arm,.66,rz,arm,.66,rz+.35,.053,white)
          box(arm,.762,rz+.14,.231,.276,.24,0x6f8a90)
          box(arm,.73,rz-1.24,.188,.23,.286,0xef9821)
          box(arm,1.02,rz-1.29,.054,.62,.057,steel)
          box(arm,1.355,rz-1.29,.18,.267,.13,coal)
          box(arm,1.355,rz-1.29,.132,.143,.152,0xff00ff)
          box(arm,1.52,rz-1.29,.228,.057,.223,coal)
        }
        for(let i=0;i<8;i++) {
          const z = length*((i+.5)/8-.5)
          if(i===7&&!entry)continue
          box(edge,-2.39,z,.075,5.36,.126,0x48595a)
          box(edge+side*.039,-2.35,z,.032,5.18,.069,0x273237)
          const bollard=edge-side*.105
          box(bollard,.68,z,.189,.065,.188,steel)
          pipe(bollard,.691,z,bollard,.827,z,.068,coal)
          pipe(bollard,.807,z,bollard,.865,z,.096,yellow)
        }
      }
      // 两个固定平台之间有 12 个等高步级，末级是下方平台本身。
      if(stair) {
        const foot=length*.5
        for(let j=0;j<11;j++) {
          const depth=rise*(j+1)/12
          const run=foot+.101+j*.20
          box(x,.616-depth-.086,run,.831,.172,.20,j%2?0xb8b7ad:0xc8c7bb)
          const base=3-depth
          box(x,.464-depth-base*.5,run,.799,base,.20,0x9aa09e)
          if(j%3===0||j===10)for(const side of [-1,1]){
            box(x+side*.395,.77-depth,run,.039,.392,.045,yellow)
          }
        }
        for(const side of [-1,1]){
          const edge=x+side*.395
          pipe(edge,.912,foot-.03,edge,.912-rise,foot+2.31,.027,yellow)
        }
      }
      for(let i=2;i<5;i++) box(x,.632,length*((i+.5)/6-.5),.052,.016,.46,white)
      if (entry) continue
      const z = length/2-1.29
      box(x,1.09,z,.83,.92,1.53,white)
      box(x,.735,z,.862,.22,1.553,0x61747b)
      box(x,1.41,z,.862,.34,1.56,glass)
      box(x,1.24,z,.938,.056,1.62,0x91a6a8)
      box(x,1.65,z,1.03,.16,1.81,0x3484aa)
      box(x,1.576,z,1.061,.039,1.84,white)
      box(x,1.795,z+.22,.48,.145,.68,white)
      for(let j=0;j<4;j++)box(x,1.873,z+.01+.13*j,.391,.022,.064,steel)
      box(x,1.818,z-.45,.48,.189,.294,0xc3c7bf)
      box(x,1.914,z-.45,.364,.022,.187,steel)
      for(const s of [-1,1])box(x,.935,z+s*.779,.261,.52,.038,0x416071)
      for(const s of [-1,1]) {
        box(x+s*.186,1.409,z,.042,.343,1.606,white)
        box(x+s*.422,1.01,z-.331,.052,.167,.342,0x6494a1)
      }
      for(let i=-2;i<=2;i++) box(x,1.42,z+i*.33,.89,.36,.055,white)
      pipe(x,.636,-1.9,x,2.049,-1.9,.038,steel)
      box(x,.747,-1.9,.165,.23,.172,0x61747b)
      box(x,2.05,-1.9,.5,.085,.18,white)
      for(const s of [-1,1])box(x+s*.18,2.012,-1.9,.155,.059,.193,0xefbc5e)
    }
  })
}

function leaf() {
  const width = Math.hypot(halfWidth,mitre)
  return build((box,pipe) => {
    // 最低工况下，靠上游的级间门下侧水面低于其基准 6.58。
    // 增加一跨桁架，面板向下延至 -7.302，顶端和门轴位置不变。
    box(width/2,-3.456,0,width,7.692,.15,0x294657)
    for(let i=0;i<=5;i++) box((i+.12)*width/5.24,-3.456,0,.077,7.732,.235,0x738f95)
    for(let i=0;i<=10;i++) box(width/2,.35-i*.736,0,width,.09,.264,i<2?0x90aaa9:0x698586)
    for(const s of [-1,1]){
      for(let i=0;i<5;i++){
        const y=.35-i*1.472
        pipe(.08,y,s*.105,width-.08,y-1.472,s*.105,.046,0x7b969d)
        pipe(width-.08,y,s*.105,.08,y-1.472,s*.105,.046,0x7795a2)
      }
      for(let i=0;i<=5;i++)box((i+.12)*width/5.24,.34,s*.146,.084,.085,.062,0xc1cfcb)
    }
    pipe(.09,-7.302,0,.09,.835,0,.105,coal)
    pipe(.09,.741,0,.09,.869,0,.153,0xf3ad23)
    box(width/2,.49,0,width,.12,.32,coal)
    for(let i=0;i<6;i++) box((i+.5)*width/6,.585,0,width/6,.12,.29,i%2 ? white:red)
    for(let i=0;i<5;i++)box(.2+i*(width-.29)/4,.754,0,.031,.23,.034,steel)
    box(width*.52,.861,0,width*.93,.038,.041,0xe9b245)
  })
}

function lockWater() {
  const size = 64
  const data = new Uint8Array(size*size)
  let seed = 211
  for (let i=0; i<data.length; i++) {
    seed = Math.imul(1664525, seed) + 1013904223
    data[i] = seed >>> 24
  }
  const noise = new T.DataTexture(data,size,size,T.RedFormat)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.minFilter = T.LinearMipmapLinearFilter
  noise.magFilter = T.LinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true
  const material = new T.ShaderMaterial({
    side:T.DoubleSide, vertexColors:true, fog:true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      noiseMap:{value:noise}, boat:{value:new T.Vector4()}, movement:{value:new T.Vector4()},
    },
    vertexShader:`
      varying vec3 tint;
      varying vec2 waterPosition;
      #include <fog_pars_vertex>
      void main() {
        tint = color;
        waterPosition = (modelMatrix*vec4(position,1.)).xz;
        vec4 mvPosition = modelViewMatrix*vec4(position,1.);
        gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      varying vec3 tint;
      varying vec2 waterPosition;
      uniform sampler2D noiseMap;
      uniform vec4 boat, movement;
      #include <fog_pars_fragment>
      void main() {
        float time = movement.x;
        vec2 d = waterPosition-boat.xy;
        float trail = boat.z*d.y;
        vec2 ripple=waterPosition-vec2(0.,time*.19);
        float wave = texture2D(noiseMap, ripple/vec2(27., 9.)).r;
        float fine = texture2D(noiseMap, ripple/vec2(9., 3.)).r;
        float light = .95 + .14*(wave+fine-.8);
        vec3 water = tint*light;
        float axis=mix(45.45,50.55,step(48.,waterPosition.x));
        float across=waterPosition.x-axis;
        float bank=abs(across)+.07*(wave+fine-1.);
        float wallReflection=smoothstep(1.38,1.82,bank);
        water*=1.-.27*smoothstep(1.04,1.83,across)-.14*wallReflection;
        water+=vec3(.22,.23,.20)*wallReflection*(.25+.6*wave);
        // Hull contact shadow and a short wake only while the boat moves.
        float shadow = 1.-smoothstep(.84,1.15,length(d/vec2(1.16,3.25)));
        float hullShade=1.-smoothstep(.75,1.18,length((d-vec2(-.43,.42))/vec2(1.26,3.09)));
        water *= 1.-.47*shadow-.24*hullShade;
        float stern = smoothstep(2.15,2.8,trail)*(1.-smoothstep(2.9,5.5,trail));
        float wake = stern*(1.-smoothstep(.55,1.52,abs(d.x)))*boat.w;
        float turbulent = smoothstep(1.25,1.77,abs(d.x)) *
          (1.-smoothstep(3.85,5.45,abs(waterPosition.y-movement.y))) *
          (1.-step(2.,abs(d.x)))*movement.z;
        water += vec3(.38,.47,.47) * (.17*smoothstep(1.47,1.9,wave+fine)
          + (wake+turbulent)*smoothstep(.53,1.71,wave+fine));
        gl_FragColor=vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  material.addEventListener('dispose',()=>noise.dispose())
  return material
}

// Straight planes would leak through closed V-shaped doors. Each chamber
// has matching notches at the ends, and its ten vertices move as one unit.
function pools(material:T.ShaderMaterial) {
  const geo = new T.BufferGeometry()
  const positions: number[] = [], colors: number[] = [], indices:number[] = []
  for(const x of lanes) for(let i=0; i<=6; i++) {
    const a = i===0 ? 40 : gateZ(i-1)
    const b = i===6 ? -40 : gateZ(i)
    const offset = positions.length/3
    const base = new T.Color(0x4099a5).lerp(new T.Color(0x329fa6),i/6)
    for(const z of [a,b]) {
      for(let k=-2; k<=2; k++) {
        const f = Math.abs(k/2)
        positions.push(x+k*halfWidth/2,0,z-(Math.abs(z)===40 ? 0 : mitre*(1-f)))
        const c = base.clone().multiplyScalar(Math.abs(z)===40 ? 1 : f===1 ? .63 : f===.5 ? 1.09 : 1.14)
        colors.push(c.r,c.g,c.b)
      }
    }
    for(let j=offset;j<offset+4;j++) indices.push(j,j+1,j+5,j+1,j+6,j+5)
  }
  const vertices = new T.Float32BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',vertices)
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.boundingSphere = new T.Sphere(new T.Vector3(48,6,0),43)
  const mesh = new T.Mesh(geo,material)
  mesh.name = '双线船闸与引航道水面'
  return { mesh, vertices }
}

export function locks(root: T.Group) {
  const ship = cargoShip()
  root.add(ship)
  const waterMaterial = lockWater()
  const heads=Array.from({length:7},()=>new T.Vector4())
  const wall = Array.from({length:7},(_,i) => {
    const m = banks(i===0 || i===6 ? 9:12.4,i===0,i>0 && i<6)
    concrete(m.material,heads[i]!,waterMaterial.uniforms.noiseMap!.value)
    m.position.y = lowerSill+rise*Math.min(i,5)
    m.position.z = i===0 ? 35.5 : i===6 ? -35.5 : gateZ(i-.5)
    root.add(m)
    return m
  })
  const door = leaf()
  const gates = new T.InstancedMesh(door.geometry,door.material,24)
  gates.name = '双线船闸人字门'
  gates.instanceMatrix.setUsage(T.DynamicDrawUsage)
  gates.boundingSphere = new T.Sphere(new T.Vector3(48,6,0),38)
  const matrix = new T.Matrix4()
  const { mesh, vertices } = pools(waterMaterial)
  root.add(gates,mesh)
  let lastProgress = -1, lastUp = -1, lastDown = -1, lastDirection = false
  const update = (progress: number, up: number, down: number, descending: boolean, clock: number) => {
    // 船位、闸门和充泄水状态可回看，水纹始终随独立动画时钟向下游移动。
    waterMaterial.uniforms.movement!.value.x=clock
    if (progress===lastProgress && up===lastUp && down===lastDown && descending===lastDirection) return
    lastProgress=progress
    lastUp=up
    lastDown=down
    lastDirection=descending
    lanes.forEach((x,lane) => {
      const active = descending === (lane===1)
      const state = lockState(active ? progress : 1,up,down,lane===1)
      if(active) {
        ship.position.set(state.x,state.y,state.z)
        ship.rotation.y = descending ? Math.PI : 0
        const t = progress*5-state.stage
        const speed = t<.22 ? 1-(t/.22)**2 : t>.78 ? 1-((1-t)/.22)**2 : 0
        const fade = Math.min(smoothstep(progress,0,.02),1-smoothstep(progress,.98,1))
        const transfer = Math.sin(Math.PI*smoothstep(t,.34,.66))
        waterMaterial.uniforms.boat!.value.set(state.x,state.z,descending ? -1 : 1,speed*fade)
        waterMaterial.uniforms.movement!.value.set(clock,state.z,transfer,0)
      }
      for(let i=0;i<=6;i++) {
        const y = i===0 ? down : i===6 ? up : state.levels[5-i]!
        heads[i]!.setComponent(lane,y-wall[i]!.position.y)
        heads[i]!.setComponent(lane+2,active && i>0 && state.opening[i-1]===1 ? 1 : 0)
        const offset = (lane*7+i)*10
        for(let j=offset;j<offset+10;j++) vertices.setY(j,y)
      }
      for(let i=0;i<6;i++) {
        const angle = lerp(Math.atan2(mitre,halfWidth),Math.PI/2,active ? state.opening[i]! : 0)
        const top = wall[i+1]!.position.y
        const k = lane*12+2*i
        gates.setMatrixAt(k,matrix.makeRotationY(angle).setPosition(x-halfWidth,top,gateZ(i)))
        gates.setMatrixAt(k+1,matrix.makeRotationY(Math.PI-angle).setPosition(x+halfWidth,top,gateZ(i)))
      }
    })
    gates.instanceMatrix.needsUpdate = true
    vertices.needsUpdate = true
  }
  update(0,13,1.7,false,0)
  return update
}
