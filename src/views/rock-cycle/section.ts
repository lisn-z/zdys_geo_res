import * as THREE from 'three'
import { heightAt } from './surface'
import { melting, places, type Kind, type Place } from './cycle'

const rocks: Record<Kind,number> = {
  sandstone: 1, quartzite: 2, amphibolite: 3, gneiss: 4, granite: 5, basalt: 6, sand: 0, magma: 0,
}
const products: Partial<Record<Kind, Kind>> = {sandstone:'quartzite', granite:'gneiss', basalt:'amphibolite'}

// 与地表最前一行共用采样间距。顶点从基底到海床再到水面，海岸处水柱自动收尖。
function cutGeometry() {
  const positions: number[] = []
  const heights: number[] = []
  const indices: number[] = []
  function addColumn(x: number) {
    const h = heightAt(x, 0)
    const i = heights.length
    positions.push(x, -145, 0, x, h, 0, x, x >= 13 ? Math.max(h, 1) : h, 0)
    heights.push(h, h, h)
    if (i > 0) {
      for (const k of [i, i + 1]) {
        indices.push(k - 3, k, k + 1, k - 3, k + 1, k - 2)
      }
    }
  }
  for (let x = -90; x < -30; x++) addColumn(x)
  for (let i = -180; i <= 180; i++) addColumn(i / 6)
  for (let x = 31; x <= 90; x++) addColumn(x)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('ground', new THREE.Float32BufferAttribute(heights, 1))
  geometry.setIndex(indices)
  return geometry
}

const vertexShader = /* glsl */ `
  attribute float ground;
  varying float top;
  varying vec2 point;
  void main() {
    top = ground;
    point = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`

const fragmentShader = /* glsl */ `
  varying float top;
  varying vec2 point;
  uniform float time, progress;
  uniform vec2 meltStart, bendPoint, chamberCenter, deepCenter;
  uniform float arrival, releaseAt;
  uniform int stage, outcrop, volcanic, deepRock, sourceRock;
  const int INTRUDE = 1, ERUPT = 2, EXPOSE = 3, BURY = 4, METAMORPH = 5, MELT = 6, WEATHER = 7;

  float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031,.11369,.13787));
    q += dot(q, q.yzx + 19.19);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 p) {
    vec2 k = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(k),hash(k+vec2(1.,0.)),f.x),
               mix(hash(k+vec2(0.,1.)),hash(k+1.),f.x),f.y);
  }
  float sq(float a) { return a*a; }
  float mask(float d, float aa) { return 1.-smoothstep(-aa,aa,d); }
  float weld(float a, float b, float k) {
    return min(a,b) - .25*sq(max(k-abs(a-b),0.))/k;
  }
  float vein(vec2 p, vec2 a, vec2 b, float r, float s) {
    float k = clamp(dot(p-a,b-a)/dot(b-a,b-a),0.,1.);
    return distance(p,mix(a,b,k)) - mix(r,s,k);
  }
  // 沿裂隙长度推进，前沿与示踪点使用相同的分段弧长。
  float advancingVein(vec2 p, vec2 a, vec2 b, float travel, float r, float s) {
    float len = distance(a,b);
    float k = clamp(dot(p-a,b-a)/len,0.,len);
    return max(distance(p,mix(a,b,k/len))-mix(r,s,k/len), k-travel);
  }

  // 同一种岩石在深处与露头沿用同一矿物纹理。石英岩不沿围岩片理着色。
  vec3 specimen(int kind, vec2 r, float folia, float grit, vec3 pluton, vec3 sediment) {
    vec3 rock = sediment;
    if (kind == ${rocks.quartzite}) {
      float quartz = noise(r*4.2+grit*.62);
      rock = mix(vec3(.64,.60,.54),vec3(.99,.97,.89),smoothstep(.16,.82,quartz))
        + .06*grit + .12*smoothstep(.72,.81,noise(r*12.));
    }
    else if (kind == ${rocks.amphibolite}) {
      vec2 needles = vec2(r.x*1.84,(r.y-.39*r.x)*8.+grit*.65);
      float hornblende = noise(needles)+.18*grit;
      vec3 dark = mix(vec3(.063,.114,.116),vec3(.26,.385,.335),hornblende);
      rock = mix(dark,vec3(.74,.78,.69),smoothstep(.68,.79,hornblende));
    }
    else if (kind == ${rocks.gneiss}) {
      float band = sin(6.4*folia)+.56*sin(13.1*folia+.6)+.85*grit;
      rock = mix(vec3(.21,.165,.18),vec3(.91,.802,.67),smoothstep(-.4,.48,band))+.13*grit;
    }
    else if (kind == ${rocks.granite}) rock = pluton;
    else if (kind == ${rocks.basalt}) rock = vec3(.263,.247,.27)+.17*grit+.13*noise(r*11.);
    return rock;
  }

  // 局部晶界由最近两个晶核的距离差近似。只在初熔区求值。
  float boundary(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    float a = 10., b = 10.;
    for (int j=-1; j<=1; ++j) {
      for (int i=-1; i<=1; ++i) {
        vec2 k = vec2(float(i),float(j));
        vec2 center = k+.14+.72*vec2(hash(cell+k),hash(cell+k+37.));
        float d = distance(f,center);
        b = min(b,max(a,d));
        a = min(a,d);
      }
    }
    return b-a;
  }
  vec3 sea(float depth, float aa) {
    float wave = noise(vec2(point.x*1.6+time*.3,point.y*12.));
    vec3 color = mix(vec3(.37,.79,.79),vec3(.085,.32,.51),smoothstep(0.,7.,1.-point.y));
    color += .04*wave + .08*noise(vec2(point.x*.33,point.y));
    color += vec3(.24,.22,.11)*exp(-depth*1.9);
    color += .25*mask(.96-point.y,aa);
    return color;
  }

  // 高温熔体在囊内回旋，在通道内加速上升。对流时钟和过程边界分开，方便倒拖。
  vec3 lava(vec2 p, float inside, float pool, float axis, float grain) {
    float t = time + (stage == ERUPT ? progress*5. : 0.);
    vec2 current = vec2((p.x-axis)*1.9,(p.y-2.6*t)*.48);
    vec2 eddy = (p+vec2(13.,14.))*vec2(.69,.94);
    eddy += vec2(1.22*sin(eddy.y+.74*t),.97*cos(eddy.x-.84*t));
    float u = mix(noise(current),noise(eddy),pool);
    vec2 bend = vec2(2.5*u,.4*sin(u+t));
    float v = mix(noise(2.3*current+bend),noise(2.3*eddy+bend),pool);
    float core = smoothstep(0.,.52,inside);
    float heat = .16+.41*u+.34*v+.24*core+.07*grain;
    heat += .33*exp(-abs(v-.47)*19.);
    vec3 c = mix(vec3(.67,.084,.023),vec3(1.,.31,.026),smoothstep(.2,.61,heat));
    c = mix(c,vec3(1.,.79,.13),smoothstep(.58,.91,heat));
    return mix(c,vec3(1.,.99,.71),smoothstep(.88,1.15,heat));
  }

  vec3 section(float aa, float depth) {
    float x = point.x;
    float y = point.y;
    float p = progress;
    float pulse = 4.*p*(1.-p);
    float lift = exp(-sq((x+2.)*.25));
    float uplift = stage == EXPOSE ? (1.-smoothstep(.0,.96,p))*lift : 0.;
    if (stage == INTRUDE) uplift = lift;
    if (stage == WEATHER) uplift = -.36*smoothstep(.16,.89,p)*lift;
    float burial = stage == BURY ? exp(-sq((x-15.)*.16)) : 0.;
    float compaction = smoothstep(.08,.96,p);
    float zone = exp(-sq((x-4.)*.136)-sq((y+12.)*.24));
    float growth = smoothstep(.44,.96,p);
    float change = stage == METAMORPH ? zone : 0.;

    // 抬升时剖面内的地层整体上移，超过侵蚀面的部分被裁掉。
    vec2 r = point + vec2(0.,3.9*uplift);
    float broad = noise(r*vec2(.34,.47))-.5;
    float chip = noise(r*vec2(1.18,2.03))-.5;
    float grit = noise(r*5.1)-.5;
    // 晶粒小于屏幕像素时逐渐混合，避免拖动剖面时细点和薄层跳闪。
    float detail = 1.-smoothstep(.025,.078,aa);
    float grain = (noise(r*16.)-.5)*detail;
    float ragged = .42*broad+.13*chip+.054*grit;
    float z = r.y + ragged;

    // 砂泥互层和海岸松散沉积物。上覆砂层增厚，已有层面下沉，孔隙逐渐压缩。
    float coast = smoothstep(5.,13.,x);
    float shelf = mix(2.7*sin(.21*x+.9),min(0.,top-.35)*.65,coast);
    float bed = z-shelf+.26*sin(.54*x+.15*z)+.14*sin(.97*z-.32*x);
    bed -= burial*(1.-compaction)*3.85*smoothstep(-10.,-3.,y);
    float u = bed*.77+.12*sin(1.42*bed+.19*x);
    float layer = floor(u), f = fract(u);
    float tone = hash(vec2(15.,layer));
    vec3 sediment = mix(vec3(.59,.355,.235),vec3(.925,.77,.535),tone);
    sediment = mix(sediment,vec3(.47,.392,.38),.78*mask(tone-.15,.035));
    float seam = .68+.13*sin(layer*2.+x*.41)+.05*chip;
    sediment *= .84+.17*f+.06*detail*sin(bed*23.+2.*chip);
    sediment += vec3(.16,.15,.115)*mask(abs(f-seam)-.059,max(.04,aa));
    sediment *= 1.-.28*mask(f-.055,.04);
    sediment += .08*noise(vec2(.68*x,bed*6.));
    float load = burial*(1.-compaction);
    float sandDepth = depth - .21*broad;
    float sand = coast*mask(sandDepth-.88-.24*sin(.54*x)-load*1.23,.13);
    float buried = burial*exp(-sq((y+4.88-4.39*load+.28*sin(.8*x))*(1.3+.84*compaction)));
    if (sand + buried > .001) {
      vec2 grains = vec2(x+.33*chip,r.y-4.39*load+.24*broad)*vec2(5.2,6.+2.4*compaction*burial);
      float pebble = noise(grains)+.23*noise(grains*2.8);
      float binder = buried*compaction;
      vec3 loose = mix(vec3(.665,.44,.26),vec3(.994,.862,.59),smoothstep(.23,.8,pebble));
      loose *= 1.-.41*mask(pebble-.28,.048)*(1.-binder);
      loose += .12*mask(abs(pebble-.37)-.043,.026)*(1.-binder);
      sediment = mix(sediment,loose,max(sand,buried*(1.-.67*compaction)));
      sediment += vec3(.19,.112,.024)*buried*pulse;
    }

    // 变质带截切上面的缓倾岩层。不同宽度的明暗片麻状构造与细石英条带共用同一褶曲。
    float fold = 1.-change*(1.-growth);
    float bend = .89*sin(.23*x+.13*z)+.73*cos(.115*x-.09*z);
    float crest = (1.83+.45*cos(.28*x))*sin(.43*x+.155*z+1.9+bend)+.43*sin(.86*x+.18*z-.45);
    float warped = z + fold*(crest+.52*sin(crest*1.6+.73*z)+.56*bend)+.25*broad;
    float folia = warped*.88+.085*sin(2.1*warped+.32*x);
    float stripe = noise(vec2(x*.31,folia*2.5));
    float veins = abs(fract(folia)-.49);
    vec3 schist = mix(vec3(.195,.207,.265),vec3(.438,.52,.511),stripe);
    schist += vec3(.247,.211,.156)*mask(veins-.078-.09*chip,.054);
    schist += .058*detail*sin(32.*folia+2.*grit)+.057*sin(13.*warped+chip);
    schist += vec3(.074,.025,.046)*sin(warped*1.21+1.);
    float basement = z+8.4+2.9*sin(x*.16-1.08)+.69*crest+change*(1.-growth)*6.5;
    basement = max(basement,3.12+ragged-depth);
    vec3 c = mix(sediment,schist,mask(basement,.115));
    c += vec3(.27,.116,.045)*pulse*change*(.75+.6*stripe);

    // 火山锥由多期熔岩及碎屑层叠置而成，向两翼减薄。
    float dx = abs(x+14.);
    float cone = mask(2.15+.39*sin(.6*x)+.32*max(0.,dx-7.)-z,.15)*mask(dx-10.3,.94);
    float flow = (z-1.85)/max(2.,12.5-dx*1.04)*7.5;
    float ash = hash(vec2(22.,floor(flow)));
    vec3 basalt = mix(vec3(.25,.221,.239),vec3(.445,.36,.315),ash);
    basalt += vec3(.245,.114,.065)*mask(fract(flow)-.22-.055*chip,.052);
    basalt += .105*mask(abs(fract(flow)-.23)-.033,.034);
    c = mix(c,basalt,cone);

    // 基底逐渐转暗，远离主剖面的地下部分保留较弱的片理。
    c = mix(vec3(.137,.127,.168)+.08*broad+.05*chip,c,.23+.77*smoothstep(-26.,-14.,y));
    if (x > -28. && x < 18. && y > -32.) {
      vec2 q = r + vec2(.29*chip+.095*grit,ragged);
      vec2 g = q + vec2(6.,4.);
      g.x -= .24*g.y;
      g.y += .48*sin(.99*x)+.43*broad;
      float granite = (length(g/vec2(4.23,4.37))-1.)*4.1;
      float roof = vein(q,vec2(-5.,-3.),vec2(-1.8,5.8),2.42,1.26);
      granite = weld(granite,roof,1.34);
      granite = weld(granite,vein(q,vec2(-3.1,-1.),vec2(2.3,-.12),.74,.055),.57);
      granite = weld(granite,vein(q,vec2(-3.1,1.68),vec2(-5.9,3.3),.53,.09),.32);
      granite = weld(granite,vein(q,vec2(-8.6,-4.8),vec2(-10.23,1.2),.58,.04),.45);
      granite = weld(granite,vein(q,vec2(-3.6,-5.7),vec2(1.15,-6.4),.5,.03),.27);
      float supply = vein(q,vec2(-12.,-13.6),vec2(-6.9,-5.7),.42,.73);
      granite = weld(granite,supply,.92);
      if (stage == INTRUDE) {
        float along = distance(q,chamberCenter)+.62*broad+.45*chip;
        float reach = 15.*smoothstep(.0,.39,p)+9.*smoothstep(.39,.53,p);
        granite = max(granite,along-reach);
      }
      float crystal = mix(.48,noise(9.*r+.49*grit),1.-smoothstep(.046,.126,aa));
      vec3 pluton = vec3(.815,.598,.497)+.21*broad+.16*chip+.22*grit;
      pluton += .231*smoothstep(.54,.76,crystal);
      pluton *= 1.-.56*mask(crystal-.227,.091);
      float rim = exp(-max(0.,granite)*1.65);
      c = mix(c,vec3(.346,.231,.247)+.25*stripe,rim*.92);
      c += vec3(.169,.118,.09)*mask(abs(granite-.28)-.057,.066);
      c = mix(c,pluton,mask(granite,aa));

      // 变质带只改变当前追踪的岩体；下一步出露或重熔时保留其岩性。
      if (deepRock > 0 && zone > .18) {
        vec2 offset = q-deepCenter;
        offset.y += .44*sin(offset.x*.8)+.24*broad;
        float lens = length(offset/vec2(4.4,2.03))+.13*chip+.07*grit;
        float strength = 1.;
        if (stage == METAMORPH) {
          float front = .65*lens+.18*noise(3.*r)+.08*chip;
          strength = smoothstep(max(.0,front-.12),max(.12,front+.13),growth);
        }
        vec3 product = specimen(deepRock,r,folia,grit,pluton,sediment);
        c = mix(c,product,mask(lens-1.,.12)*strength);
      }

      // 出露位置用本次追踪的原岩覆盖，不能把出露的变质岩画成花岗岩。
      if (outcrop > 0) {
        float lens = length((q-vec2(-2.,4.6))*vec2(.41,.42));
        vec3 exposed = specimen(outcrop,r,folia,grit,pluton,sediment);
        c = mix(c,exposed,mask(lens-1.+.09*chip,.055));
      }
      if (stage == WEATHER) {
        float loose = smoothstep(.0,.37,p)*(1.-smoothstep(.42,.91,p));
        float at = exp(-sq((x+(volcanic==1?11.2:2.))/2.1))*mask(depth-1.6*loose,.07);
        float crack = abs(fract((x+.46*z+chip*.36)*1.38)-.5);
        c *= 1.-.71*loose*at*mask(crack-.085,.04);
        c += vec3(.18,.09,.01)*loose*at;
      }

      // 岩浆囊、火山通道、深部补给脉与分支。保留已凝固的暗色通道壁。
      vec2 body = point-chamberCenter+vec2(.42*chip,ragged);
      body.y += .32*sin(x*1.24)+.27*cos(.635*x)+.28*broad;
      body.x -= .31*body.y;
      float chamber = (length(body/vec2(5.48,3.19))-1.)*3.19;
      float axis = -14.+(.32*sin(.57*y)+.155*sin(1.6*y))*(1.-smoothstep(8.,12.,y));
      float pipe = max(abs(x-axis+.145*chip)-.45-.17*broad-.33*smoothstep(9.8,12.,y),-14.-y);
      float lower = max(y+14.,abs(x+14.+.32*(y+14.)+.43*sin(y*1.11)+ragged)-.47);
      lower += .82*smoothstep(22.,31.,-y);
      // 左侧留出玄武岩继续埋藏的通路，避免示踪点在初熔前穿过发亮的岩脉。
      float branch = vein(q,vec2(-15.3,-12.9),vec2(-17.5,-7.8),.41,.16);
      branch = min(branch,vein(q,vec2(-17.5,-7.8),vec2(-18.,-3.3),.16,.012));
      branch = min(branch,vein(q,vec2(-16.86,-9.3),vec2(-18.4,-8.3),.21,.023));
      float lavaLevel = stage == ERUPT ? -14.+26.*smoothstep(0.,.46,p)-3.65*smoothstep(.74,1.,p) : -3.8;
      float path = weld(weld(chamber,lower,.65),branch,.51);
      float wall = weld(path,pipe,.85);
      c = mix(c,vec3(.21,.151,.161)+.12*grit,mask(wall-.22,aa));

      float magma = weld(path+.045,max(pipe+.09,y-lavaLevel+.19*chip),.79);
      if (stage == INTRUDE) {
        float freeze = smoothstep(.53,1.,p);
        float plug = granite+.08+freeze*(5.4+.71*chip);
        magma = weld(magma,plug,.52);
      }
      if (stage == MELT && p > arrival-.14) {
        // 原岩先到达初熔区，再沿晶界熔化。晶粒内部仍保留原来的岩性。
        float heat = smoothstep(arrival,releaseAt,p);
        float radial = length((point-meltStart)*vec2(.73,1.))+.38*chip+.24*grit+.45*broad;
        if (radial < 2.47) {
          float host = mask(radial-1.91,.52)*smoothstep(arrival-.14,arrival,p);
          vec3 original = specimen(sourceRock,r,folia,grit,pluton,sediment);
          c = mix(c,original,host*.88) + vec3(.27,.062,.006)*host*heat;
          if (heat > .0) {
            float edge = boundary(point*1.58+vec2(.17*chip,.12*grit));
            float melt = max(radial-1.85*sqrt(heat),edge+.063-.295*heat-.09*broad);
            float pocket = mask(melt,min(.084,aa*1.25))*smoothstep(0.,.11,heat);
            c = mix(c,lava(point,.35*heat,.82,axis,grit),pocket);
          }
        }
        // 到汇集时刻才打开裂隙，两段长度之和与场景中的示踪轨迹一致。
        if (p > releaseAt) {
          float first = distance(meltStart,bendPoint);
          float travel = (first+distance(bendPoint,chamberCenter))*smoothstep(releaseAt,1.,p);
          vec2 fissure = point+vec2(.1*chip,.16*broad+.08*grit);
          float link = advancingVein(fissure,meltStart,bendPoint,travel,.16,.23);
          link = min(link,advancingVein(fissure,bendPoint,chamberCenter,travel-first,.23,.42));
          magma = min(magma,max(link,.17-travel));
        }
      }
      c += vec3(.54,.134,.025)*exp(-max(magma,0.)*1.46);
      if (magma < aa) {
        vec3 molten = lava(point,-magma,mask(chamber,.69),axis,grit);
        c = mix(c,molten,mask(magma,aa));
      }
    }
    float joints = abs(fract(.43*x+.09*z+.24*broad+.08*chip)-.5);
    c *= 1.-.25*mask(joints-.013,.015)*smoothstep(-.18,.29,broad);
    c *= 1.+.136*broad+.116*chip+.11*grit+.092*grain;
    c *= 1.-.31*mask(depth-.29+.13*chip,.13)*(1.-coast);
    c += .085*mask(depth-.062,aa);
    return c;
  }

  void main() {
    float aa = max(.016,.62*length(fwidth(point)));
    float depth = top-point.y;
    vec3 color = vec3(0.);
    if (depth < 0.) color = sea(-depth,aa);
    else color = section(aa,depth);
    gl_FragColor = sRGBTransferEOTF(vec4(clamp(color,0.,1.),1.));
    #include <colorspace_fragment>
  }
`

const stages = ['idle', 'intrude', 'erupt', 'expose', 'bury', 'metamorph', 'melt', 'weather']

export function createSection(root: THREE.Group) {
  const meltStart = new THREE.Vector2()
  const bendPoint = new THREE.Vector2()
  const center = (place: Place) => new THREE.Vector2(places[place][1], places[place][2])
  const uniforms = {
    volcanic: { value: 0 }, outcrop: { value: 0 }, time: { value: 0 }, stage: { value: 0 }, progress: { value: 0 },
    meltStart: { value: meltStart }, bendPoint: { value: bendPoint },
    arrival: { value: 0 }, releaseAt: { value: 0 }, deepRock: { value: 0 }, sourceRock: { value: 0 },
    chamberCenter: { value: center('magma') }, deepCenter: { value: center('deep') },
  }
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, side: THREE.DoubleSide, toneMapped: false,
  })
  const mesh = new THREE.Mesh(cutGeometry(), material)
  mesh.name = '岩石圈地质剖面'
  root.add(mesh)
  return {
    update(t: number, effect: string, p: number, from?: Place, kind?: Kind) {
      uniforms.volcanic.value = from==='basalt'?1:0
      const atSurface = effect==='expose'||from==='surface'
      const target = effect==='metamorph' && kind ? products[kind] : from==='deep' ? kind : undefined
      uniforms.sourceRock.value = kind ? rocks[kind] : 0
      uniforms.deepRock.value = target ? rocks[target] : 0
      uniforms.outcrop.value = atSurface && kind && kind!=='granite' ? rocks[kind] : 0
      uniforms.time.value = t
      uniforms.stage.value = Math.max(0, stages.indexOf(effect))
      uniforms.progress.value = THREE.MathUtils.clamp(p, 0, 1)
      if (effect !== 'melt') return
      const path = melting(from ?? 'granite')
      meltStart.set(...path.source)
      bendPoint.set(...path.bend)
      uniforms.arrival.value = path.arrival
      uniforms.releaseAt.value = path.release
    },
  }
}
