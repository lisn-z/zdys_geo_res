import * as THREE from 'three'
import { foundation } from './landscape'

// The upper rim is shared with the terrain. The second profile bridges the
// crater so the older strata dip away from the vent on both flanks.
function makeCut(height: (x: number, z: number) => number) {
  // Match landscape.ts samples(120): 481 central samples and coarser flanks.
  const axis = []
  for (let x = -350; x < -120; x += 5) axis.push(x)
  for (let x = -120; x <= 120; x += .5) axis.push(x)
  for (let x = 125; x <= 350; x += 5) axis.push(x)
  const columns = axis.length
  const rows = 26
  const top = axis.map(x => height(x, 0))
  const positions = new Float32Array(columns * rows * 3)
  const bed = new Float32Array(columns * rows)
  const profile = new Float32Array(columns * rows * 2)
  const indices = new Uint16Array((columns - 1) * (rows - 1) * 6)
  let cursor = 0
  for (let i = 0; i < columns; i++) {
    const x = axis[i]!
    const h = top[i]!
    let ridge = 0
    for (let k = -8; k <= 8; k++) ridge += (9 - Math.abs(k)) * (top[i + k] ?? h)
    ridge = ridge / 81
    for (let j = 0; j < rows; j++) {
      // One extra strip below the detailed cut extends the foundation.
      const t = (j - 1) / (rows - 2)
      const y = !j ? -145 : j === rows - 1 ? h : -35 + (h + 35) * t
      const index = j * columns + i
      const relief = Math.sin(x * 1.03 + y * 1.51) + .5 * Math.cos(x * 2.9 - y * 1.2)
      const z = j === rows - 1 || j <= 1 ? 0 : .036 * relief
      positions.set([x, y, z], index * 3)
      bed[index] = foundation(x,0,h)
      profile.set([h, ridge], index * 2)
      if (j && i) {
        const a = index - columns - 1
        indices.set([a, a + 1, index, a, index, index - 1], cursor)
        cursor += 6
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(profile, 2))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.setAttribute('baseLevel', new THREE.BufferAttribute(bed,1))
  return geometry
}

const vertexShader = /* glsl */ `
  attribute float baseLevel;
  uniform float growth;
  varying vec2 p;
  varying vec2 surface;
  void main() {
    surface = vec2(mix(baseLevel,uv.x,growth),uv.y);
    float weight=clamp((position.y+35.)/(uv.x+35.),0.,1.);
    p = vec2(position.x,position.y+weight*(surface.x-uv.x));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,position.z,1.);
  }
`

const fragmentShader = /* glsl */ `
  varying vec2 p;
  varying vec2 surface;
  uniform float growth, vent, stage, power, seconds;

  float hash(vec2 a) {
    vec3 q = fract(a.xyx * vec3(.1031, .11369, .13787));
    q += dot(q, q.yzx + 19.19);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 a) {
    vec2 cell = floor(a), f = fract(a);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(cell), hash(cell + vec2(1.,0.)), f.x),
               mix(hash(cell + vec2(0.,1.)), hash(cell + 1.), f.x), f.y);
  }
  float vein(vec2 point, vec2 a, vec2 b, float w0, float w1) {
    vec2 ray = b - a;
    float t = clamp(dot(point - a, ray) / dot(ray, ray), 0., 1.);
    return length(point - a - ray * t) - mix(w0, w1, t);
  }
  float joinCut(float a, float b, float radius) {
    float h = max(radius - abs(a-b), 0.);
    return min(a,b) - .25 * h * h / radius;
  }

  // Undisturbed country rock below the cone. Variable bedding thickness,
  // silt seams and sparse cross-cutting joints break up the horizons.
  vec3 rock(float warp, float chip, float grain, float pixel) {
    float x = p.x, y = p.y;
    float bed = y + .39 * sin(.135*x + .013*y) + .33 * sin(.36*x + .11*y) + .42*warp + .14*chip;
    float u = bed * .194 + .15 * sin(bed * .61) + .08 * warp;
    float key = hash(vec2(floor(u), 7.));
    vec3 basement = mix(vec3(.285,.236,.236),vec3(.585,.455,.325),key);
    float line = fract(u);
    basement *= .82 + .23 * line;
    basement += vec3(.19,.14,.092) * (1. - smoothstep(.02,.11,line));
    basement += .041 * sin(3.5 * bed + .5 * warp + .25 * chip);
    basement *= mix(.62,1.,smoothstep(-34.,-15.,y));

    // A succession of darker lava flows and warmer fragmental deposits.
    float flank = max(surface.y, 0.) + 3.7*exp(-.041*x*x);
    float seq = bed * 27. / (9. + .70 * flank);
    float layer = .34 * seq + .12*sin(seq*.73 + x*.17) + .06*warp;
    float index = floor(layer), f = fract(layer);
    float unit = hash(vec2(index,19.));
    float width = clamp(.23 + .30*unit + .10*sin(.4*x + index) + chip*.09, .12,.68);
    float dark = smoothstep(.015,.055,f) * (1. - smoothstep(width-.028,width+.018,f));
    vec3 ash = mix(vec3(.54,.292,.192), vec3(.796,.575,.354), unit);
    vec3 basalt = mix(vec3(.205,.193,.225), vec3(.337,.287,.284), unit);
    vec3 cone = mix(ash, basalt, dark);
    cone += vec3(.19,.178,.145) * (1. - smoothstep(.008,.05,abs(f-width-.046)));
    cone *= .82 + .18 * smoothstep(.0,.09,f);
    cone += .055 * sin(layer*38.0+warp*1.2+chip*.7) * (1.-dark);
    vec3 base = mix(basement,cone,smoothstep(.1,.45,bed)*smoothstep(.01,.08,growth)*(1.-smoothstep(39.,58.,abs(x))));
    float depth = max(surface.x - y,0.);
    float crust = smoothstep(.14,1.1,depth+.46*warp);
    base = mix(vec3(.245,.217,.207),base,crust);
    base += vec3(.18,.13,.086)*(1.-smoothstep(.005,.18+pixel,depth));
    float joint = x + 2.3*sin(x*.16+y*.09) + .8*warp + .28*chip;
    float crack = abs(fract(joint*.21)-.5);
    base *= 1. - .34 * smoothstep(-.08,.24,warp) * (1. - smoothstep(.0,.017,crack));
    base *= 1. + .24*warp + .26*chip + .20*grain;
    return base;
  }

  // Gas comes out of solution as pressure falls. Individual moving cells
  // expand on ascent. The hot lower rim makes each gas pocket legible.
  vec3 gas(vec3 magma, vec2 uv, float growth, float pixel) {
    vec2 tile = floor(uv);
    vec2 d = fract(uv) - .5;
    d += (vec2(hash(tile),hash(tile+1.3))-.5) * .41;
    float size = mix(.04,.25,growth) * (.67+.52*hash(tile+2.4));
    float radius = length(d);
    float filterWidth = max(.012, .48*pixel);
    float mask = 1. - smoothstep(size-filterWidth,size+filterWidth,radius);
    float light = 1. - smoothstep(.0,.22*size+filterWidth,abs(radius-size));
    magma = mix(magma,vec3(.57,.116,.05),mask*.8);
    return mix(magma,vec3(1.,.972,.679),light*(.74-d.y));
  }

  vec3 detailedCut(float pixel) {
    float x = p.x, y = p.y;
    float warp = noise(p*vec2(.16,.29)) - .5;
    float chip = noise(p*vec2(.78,1.46)) - .5;
    float grain = noise(p*4.1)-.5 + .78*(noise(p*11.4)-.5);
    vec3 col = rock(warp,chip,grain,pixel);

    if (abs(x) < 28.) {
      float rising = smoothstep(.13,.30,stage);
      float cooling = smoothstep(.74,1.,stage);
      float charge = smoothstep(.0,.13,stage);
      float ventLevel = mix(-11.5,vent + 1.6,rising) - (vent + 10.4)*cooling;
      float t = seconds * (.8 + power*.32);
      vec2 broken = p + vec2(chip,warp)*.39 + .085*grain;

      // The chamber, feeder and dikes share a contact aureole. A cooling
      // dike remains visible even when the molten part has retreated.
      vec2 q = broken - vec2(0.,-13.);
      q.y += .45*sin(.53*x) + .29*cos(.84*x+1.) + .55*warp;
      q.x += .31*q.y + .52*sin(y*1.8);
      float pool = (length(q / vec2(10.7,4.74))-1.)*4.74;
      float axis = (.44*sin(.41*y) + .20*sin(.96*y))*(1.-smoothstep(vent-7.,vent,y));
      float width = 1.05 + .38*warp + .65*smoothstep(vent-6.,vent,y);
      float pipe = max(abs(broken.x-axis)-width,-13.-y);
      float feederX = -2.+.95*sin(.47*(y+25.))-.11*(y+25.);
      float feed = max(abs(broken.x-feederX)-.67-.3*warp, y+13.);
      float dike = min(vein(broken,vec2(0.,-6.),vec2(5.3,2.4),.64,.49),
                       vein(broken,vec2(5.3,2.4),vec2(11.,6.),.49,.40));
      dike = min(dike,vein(broken,vec2(11.,6.),vec2(15.3,11.3),.40,.025));
      dike = min(dike,vein(broken,vec2(5.5,2.5),vec2(7.4,8.4),.26,.025));
      dike = max(dike,y-surface.x+1.1);
      float old = min(vein(broken,vec2(-6.,-12.6),vec2(-13.,-6.2),.73,.43),
                      vein(broken,vec2(-13.,-6.2),vec2(-16.,-.6),.43,.37));
      old = min(old,vein(broken,vec2(-16.,-.6),vec2(-21.,5.4),.37,.012));
      old = min(old,vein(broken,vec2(-13.,-6.2),vec2(-20.,-4.6),.21,.023));
      old = max(old, y-surface.x+.8);
      float edge = max(.024,pixel*.66);
      float path = joinCut(joinCut(pool,feed,.94),joinCut(pipe,dike,1.2),1.1);
      float veinEdge = min(path,old);
      col *= 1. - .46*(1.-smoothstep(-.1,1.6,veinEdge));
      col += vec3(.17,.11,.081)*(1.-smoothstep(.0,.24,abs(veinEdge-.12)));
      col = mix(col,vec3(.132,.119,.15)+.10*grain+.06*warp,1.-smoothstep(-edge,edge,veinEdge));

      // Recharge warms a crystal-rich mush. There is no hollow cavity above
      // an artificial waterline. Retreat leaves a solidified plug on top.
      float rim = .21 + (1.-charge)*1.18 + .75*cooling;
      float chamber = pool + rim + .45*chip + .075*q.y;
      float supply = feed + .18+.42*cooling;
      float flow = joinCut(chamber,supply,.92);
      float head = max(pipe+.155+.27*cooling, y-ventLevel+.2*grain+.24*chip);
      float branch = max(dike+.063, y+7.5-19.5*smoothstep(.178,.255,stage)+20.*smoothstep(.74,.93,stage));
      flow = joinCut(flow,joinCut(head,branch,.69),.94);
      float glow = exp(-max(0.,flow)*1.23);
      col += vec3(.71,.143,.024) * glow * (.64+.36*charge-.36*cooling);

      if (flow < edge) {
        vec2 v = p;
        float poolFactor = 1.-smoothstep(-1.,.2,pool);
        v.x -= mix(feederX,axis,smoothstep(-18.,-8.,y));
        v.y -= t*4.5;
        vec2 churn = (q + vec2(.86*sin(q.y*.77+t), .95*cos(q.x*.65-t*1.35)))*.57;
        // Blend the two noise samples. Interpolating the coordinates instead
        // stretches the joining band with elapsed time, causing flicker.
        vec2 uvFlow = v*vec2(1.3,.39) + vec2(t*.06,0.);
        float eddy = mix(noise(uvFlow),noise(churn),poolFactor);
        vec2 turn = vec2(eddy*3., .31*sin(t+eddy));
        float ripple = mix(noise(uvFlow*2.+turn),noise(churn*2.+turn),poolFactor);
        float threads = abs(ripple-.49);
        float temperature = .35+.47*eddy+.23*ripple+.09*grain;
        temperature += .28*(1.-smoothstep(.01,.15,threads));
        temperature += .18*exp(-abs(x+2.)*.26) * poolFactor;
        temperature -= .23*glow*smoothstep(-.53,0.,flow);
        temperature -= .2*(1.-charge)*poolFactor + .25*cooling;
        vec3 hot = mix(vec3(.57,.05,.017),vec3(1.,.311,.025),smoothstep(.16,.58,temperature));
        hot = mix(hot,vec3(1.,.838,.188),smoothstep(.52,.93,temperature));
        hot = mix(hot,vec3(1.,.985,.703),smoothstep(.92,1.18,temperature));
        if (pipe < -.03 && y > -9.5) {
          float ascent = smoothstep(-9.5,vent,y);
          vec2 gasUV = vec2((x-axis)*1.42+.1*sin(y*2.+t), (y-t*5.)*.79);
          vec3 foam = gas(hot,gasUV,ascent*(.72+.28*power),pixel);
          hot = mix(hot,foam,(1.-cooling)*smoothstep(.02,.35,-flow));
        }
        col = mix(col,hot,1.-smoothstep(-edge,edge,flow));
      }
    }
    return col;
  }

  void main() {
    float pixel = max(length(vec2(dFdx(p.x), dFdy(p.y))),.008);
    float farRock = 1. - (1.-smoothstep(54.,112.,abs(p.x)))*smoothstep(-67.,-31.,p.y);
    vec3 col = vec3(0.);
    if (farRock > 0.) {
      // Simpler bedding outside the volcano. Deep rock fades into shadow.
      float warp = noise(p*vec2(.11,.29))-.5;
      float bed = p.y + .84*sin(p.x*.085+p.y*.04) + .29*sin(p.x*.34)+.72*warp;
      float shade = 1.-.52*smoothstep(64.,325.,abs(p.x));
      shade *= .38+.62*smoothstep(-130.,-5.,p.y);
      col = vec3(.435,.342,.286)*shade*(.93+.09*sin(bed*.67)+.047*sin(bed*1.57)+.18*warp);
    }
    if (farRock < 1.) col = mix(detailedCut(pixel),col,farRock);
    gl_FragColor = vec4(pow(clamp(col,0.,1.), vec3(2.2)),1.);
    #include <colorspace_fragment>
  }
`

/** 剖面岩层、熔体和气泡共用喷发阶段时间，向前和回拖可复现同一剖面。 */
export function createSection(root: THREE.Group, height: (x: number, z: number) => number, vent: number) {
  const uniforms = {
    growth:{value:1}, vent: {value: vent}, stage: {value: 0}, power: {value: .5}, seconds: {value: 0},
  }
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, side: THREE.DoubleSide, toneMapped: false,
  })
  const cut = new THREE.Mesh(makeCut(height), material)
  cut.name = '火山地层剖面'
  root.add(cut)
  return {
    update(p: number, time: number, power: number, growth=1) {
      uniforms.growth.value=growth
      uniforms.vent.value=THREE.MathUtils.lerp(foundation(0,0,vent),vent,growth)
      uniforms.seconds.value = time
      uniforms.stage.value = p
      uniforms.power.value = power
    },
  }
}
