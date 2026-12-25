import * as T from 'three'
import {farStations,gridFloor} from './valley-grid'
import { floodBank, onFloodBank, bankOffset, bankDatum, reachWeight, naturalSlope } from './floodplain'

const { abs, min, max, sin, cos, floor, hypot } = Math
const clamp = (a: number) => min(1, max(0, a))
function smooth(a: number, b: number, p: number) {
  const f = clamp((p - a) / (b - a))
  return f * f * (3 - 2 * f)
}
const mix = (a: number, b: number, f: number) => a + (b - a) * f
function hash(i: number, k: number) {
  let h = Math.imul(i, 198491317) ^ Math.imul(k, 6542989)
  h = Math.imul(h ^ (h >>> 13), 1597334677)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function noise(x: number, z: number) {
  const i = floor(x), k = floor(z)
  const u = smooth(0, 1, x - i), v = smooth(0, 1, z - k)
  return mix(mix(hash(i, k), hash(i + 1, k), u), mix(hash(i, k + 1), hash(i + 1, k + 1), u), v)
}

// The gorge bends away on either side of the dam site. The natural river bed
// remains below the lowest tail-water line, even when the reservoir is removed.
export function river(z: number) {
  const natural=smooth(7, 90, abs(z)) * (27 * sin(z * .027) + 13 * sin(z * .053 + .4))
  // 坝后穿过一段峡谷再进入较宽的村镇河湾，主槽在滩地外保持连续。
  const bend=smooth(92,124,z)*(1-smooth(174,239,z))
  return mix(natural,7+5*sin(.045*(z-125)),bend)
}
function quarry(x: number, z: number) {
  const t = abs(z)
  const bend = smooth(40, 81, t)
  const center = mix(48, river(z), bend)
  return abs(x - center) - (6 + smooth(40, 73, t) * 6)
}
function farm(x: number, z: number) {
  const b = hypot((x - 84) / 21, (z + 47) / 17)
  return 1 - smooth(.72, 1.2, b)
}
const villages = [[-54, -17, 22], [78, 28, 21], [85, -53, 25]] as const

// Offset successive ridge lines, cutting narrower tributary gullies into
// their flanks. Keep the engineered saddle and the dam abutments unchanged.
function ridge(u:number,v:number) {
  const t=1-abs(noise(u,v)*2-1)
  return t*t
}
function grade(x: number, z: number) {
  const t = abs(z)
  const rough = smooth(1, 30, t)
  const free = x<0 ? smooth(1,16,t)+smooth(39,60,-x)*(1-smooth(1,16,t))
    : max(smooth(57,84,x),smooth(45,83,t))
  const upstream = smooth(11,47,-z)
  const delta = x - river(z)
  const warp = noise(x*.016,z*.024)*17 + noise(x*.056,z*.071)*4
  const along = z + .44*abs(delta) + warp
  const across = x-.29*z-1.25*warp
  const spur = ridge(across*.019,along*.041)
  const gully = ridge(across*.031+4.1,along*.066)
  const spurDetail = ridge(across*.061,along*.136)
  const bank = abs(delta) - 26 - rough * (3.7 * sin(z * .11) + 7 * (noise(x * .053, z * .057) - .5))
    + free*upstream*(6.7*spur-4.2*gully+2.1*spurDetail-1.3)
  const folds = noise((x + z * .43) / 34, z / 50)
  const ridges = 1 - abs(2 * noise(x * .058 + z * .032, z * .025) - 1)
  const detail = noise(x / 5.7, z / 9)
  const far = smooth(92, 191, hypot(x, z))
  const shoulders = smooth(4,34,bank)*free
  const massif = smooth(12,88,bank)
  const crest = 14*spur+9*folds+6*spurDetail-8*gully
  const relief = shoulders * (4+crest)*(.46+.64*upstream)
    + massif * (9+22*folds+9*ridges+far*(17+26*noise(x*.021,z*.018)+15*spur))
  const shelf = mix(16, 10 + folds * 14 + ridges * 4, rough)
  const apron = free*smooth(1,26,t)
  const toe = mix(-6, shelf, smooth(-5.5, 11+apron*(4*gully-2*spur), bank))
    + apron*smooth(-1,10,bank)*(3.7*spur+1.3*spurDetail-2.5*gully)
  let y = toe + relief + smooth(-2, 12, bank) * (
    (detail - .5) * 2.8 + (noise(x * .41, z * .43) - .5) * 1.1
  ) * (.2 + .8 * rough)
  // 山脊向河湾伸出，较远处渐次抬升。坝址、村镇滩地和水边仍沿用原高程。
  const distance=hypot(x,z)
  if(distance>105){
    const depth=smooth(105,242,distance)*smooth(10,64,bank)
    const spine=ridge((across+.39*along)*.009,along*.013)
    const ravine=noise(across*.018,along*.029)
    const spurHeight=depth*(7+39*spine+33*ravine-15*gully)
    // 近处山嘴逐渐降低，让库湾后方还能看到第二、第三排山脊。
    const saddle=smooth(82,140,-z)*(1-smooth(198,335,-z))*smooth(10,42,bank)
    y+=spurHeight-saddle*(.32+.18*noise(across*.026,z*.024))*max(0,y+spurHeight-18)
    // 江面在远雾深处收进山谷，最外圈保留连续山体，避免看见水片的端面。
    y+=smooth(825,1030,t)*(47+19*spine)
  }
  const fields = farm(x, z)
  if (fields > 0) {
    const terrace = 23 + abs(x) * .19 - 12 + sin(z * .3 + x * .12) * .56 + z * .03
    y = mix(y, 1.38 * floor(terrace / 1.38) + .04 * sin(z), fields)
  }
  for (const [vx, vz, vy] of villages) {
    if (abs(vx - x) > 14 || abs(vz - z) > 12) continue
    y = mix(vy, y, smooth(.75, 1.62, hypot((x - vx) / 8.3, (z - vz) / 6.8)))
  }
  return floodBank(x,z,river(z),y)
}
function excavate(x: number, z: number, y: number) {
  const t = abs(z)
  // Both powerhouses end at |x|=33.78. Seat their flanking walls on
  // bedrock and keep their tailrace openings clear of the natural banks.
  const margin = max(abs(x) - 34, (-z - 4) / 12, (z - 13) / 14)
  if (margin < 1) y = min(y, mix(-3.5, y, smooth(0, 1, margin)))
  if (x >= 35 && x < 42) {
    const platform = 7.25 - .05 * (x - 35)
    y = min(y, mix(platform, y, smooth(0, 5, max(6 - z, z - 14))))
  }
  if (t >= 83 || x > 80 || (x < 29 && t < 40)) return y
  const d = quarry(x, z)
  if (d <= 0) return -4
  // Benches step down to the two lock walls and the navigable approaches.
  const apron = mix(13.9, 2.4, clamp((z + 29) / 58))
  const edge = apron + 1.82 * floor((d + .54) / 2.1) + d * .115
  const cut = mix(-4, edge, smooth(0, .36 + 4.5 * smooth(40, 58, t), d))
  return min(y, mix(cut, y, smooth(15, 23, d)))
}

export function engineeredGrade(x:number,z:number) {
  return excavate(x,z,grade(x,z))
}

function axis(isX: boolean) {
  const pts = new Set([0])
  for (let a = 1; a <= 350;) {
    pts.add(a)
    pts.add(-a)
    a += a < (isX ? 56 : 50) ? 1 : a < 100 ? 2 : a < 148 ? 4 : a < 208 ? 6 : 10
  }
  if (isX) for (const x of [41.6, 54.4]) pts.add(x)
  else for(let z=bankOffset+20;z<=bankOffset+80;z++)pts.add(z)
  for(const d of farStations){pts.add(d);pts.add(-d)}
  return [...pts].sort((a, b) => a - b)
}

const xs = axis(true), zs = axis(false)
const cols = xs.length
const color = (c: number) => new T.Color(c)
const limestone = color(0xdabb92), slate = color(0x596875)
const sand = color(0xc7b98d), dry = color(0xabb275)
const thicket = color(0x256450), foliage = color(0x98b941), pine = color(0x33775e)
const cutStone = color(0xc6b799), distant = color(0x388891)
const rice = [0xb1c668, 0x9ab561, 0xc5cc7b, 0x88ad5a].map(color)

function ground() {
  const base = new Float32Array(cols * zs.length)
  const built = new Float32Array(base.length)
  const positions = new Float32Array(base.length * 3)
  const indices: number[] = []
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const k = j * cols + i
    const y = grade(x, z)
    base[k] = y
    built[k] = excavate(x, z, y)
    positions.set([x, y, z], k * 3)
    if (i && j) indices.push(k - cols - 1, k - 1, k, k - cols - 1, k, k - cols)
  }))
  const mesh = new T.BufferGeometry()
  mesh.setAttribute('position', new T.BufferAttribute(positions, 3))
  mesh.setIndex(indices)
  const paint = new T.Color()
  function paintSurface(levels: Float32Array) {
    const colors = new Float32Array(positions.length)
    for (let k = 0; k < base.length; k++) positions[k * 3 + 1] = levels[k]!
    mesh.computeVertexNormals()
    const normals = mesh.getAttribute('normal')
    zs.forEach((z, j) => xs.forEach((x, i) => {
      const k = j * cols + i
      const y = levels[k]!
      const slope = normals.getY(k)
      const clump = .67 * noise(x / 10, z / 13) + .33 * noise(x / 3, z / 4)
      const layer = sin(.38 * x + y * 3.2 + z * .17)
      const green = smooth(.25, .62, slope + (clump - .5) * .38) * smooth(3, 11, y)
      paint.copy(slate).lerp(limestone, clamp(.24 + .5 * clump + .17 * layer))
      if (y < 5) paint.lerp(sand, .56)
      if (green > 0) {
        paint.lerp(thicket, green)
        paint.lerp(foliage, green * clump)
        paint.lerp(pine, green * smooth(27, 47, y) * .5)
        paint.lerp(dry, green * (1 - smooth(5, 17, y)) * .4)
      }
      const fields = farm(x, z)
      if (fields > 0) paint.lerp(rice[abs(Math.round(y / 1.38)) % 4]!, fields)
      if (base[k]! - y > .2) {
        paint.lerp(cutStone, .69)
        if (slope > .89) paint.lerp(dry, .36)
      }
      // Ambient shading inside clefts, with brighter exposed outcrops.
      const offset = 2*cols
      let sky=1
      if(i>1&&i+2<cols&&j>1&&j+2<zs.length) {
        const surround = (levels[k-offset]!+levels[k+offset]!+levels[k-2]!+levels[k+2]!)*.25
        sky=mix(.63,1.12,smooth(-1.75,1.25,y-surround))
      }
      paint.multiplyScalar((.84 + .11 * hash(i, j) + .16 * clump)*sky)
      paint.lerp(distant, smooth(100, 285, hypot(x, z)) * .4)
      paint.toArray(colors, k * 3)
    }))
    return { colors, normals: normals.array.slice() }
  }
  const natural = paintSurface(base)
  const engineered = paintSurface(built)
  mesh.setAttribute('color', new T.BufferAttribute(new Float32Array(positions.length), 3))
  // 用同一张周期噪声图刻画陡坡岩纹和林冠斑块。世界坐标投影在垂直切坡上也能保留细节。
  const pixels=new Uint8Array(256*256)
  for(let i=0;i<pixels.length;i++)pixels[i]=floor(hash(i,441)*255)
  const grit=new T.DataTexture(pixels,256,256,T.RedFormat)
  grit.wrapS=grit.wrapT=T.RepeatWrapping
  grit.minFilter=T.LinearMipmapLinearFilter
  grit.magFilter=T.LinearFilter
  grit.generateMipmaps=true
  grit.needsUpdate=true
  const rock=new T.MeshLambertMaterial({vertexColors:true})
  rock.addEventListener('dispose',()=>grit.dispose())
  rock.onBeforeCompile = shader=>{
    shader.uniforms.grainMap={value:grit}
    shader.vertexShader='varying vec3 site; varying float gradeY;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n site=position; gradeY=normal.y;')
    shader.fragmentShader='varying vec3 site; varying float gradeY; uniform sampler2D grainMap;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      vec2 plane=site.xz+site.y*vec2(.53,-.37);
      float coarse=texture2D(grainMap,plane/1040.).r;
      float canopy=texture2D(grainMap,plane/212.).r;
      float grit=texture2D(grainMap,plane/32.).r;
      // Tilted bedding and joint faces break up the near vertical cuts.
      float strata=site.y+site.z*.164-site.x*.084+.74*coarse+.21*canopy+.045*grit;
      float ledge=texture2D(grainMap,vec2(site.x*.09+site.z*.17,strata)/179.).r;
      float seam=texture2D(grainMap,vec2(site.x*.06+site.z*.19,strata)/48.).r;
      float cleft=texture2D(grainMap,vec2(site.z+site.x*.48+strata*.27+canopy*.33,site.y*.12)/100.).r;
      float cliff=1.-smoothstep(.25,.78,gradeY+.28*(coarse-.5));
      float cutRock=.54+.53*ledge+.29*seam+.19*grit-.19*smoothstep(.67,.85,cleft);
      float lightness=.53+.36*coarse+.41*canopy+.21*grit;
      lightness=mix(lightness,cutRock,cliff);
      float moss=smoothstep(.44,.78,canopy*.48+coarse*.33+grit*.19);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.049,.135,.052),cliff*moss*.8*smoothstep(5.,14.,site.y));
      diffuseColor.rgb*=lightness;
      float cut=1.-smoothstep(.0,1.,abs(site.x-48.)-13.);
      float atLock=cut*(1.-smoothstep(36.,45.,abs(site.z)));
      float rockBand=smoothstep(.65,.88,gradeY)*smoothstep(6.,12.,site.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.145,.246,.085)*lightness,atLock*rockBand*.63);
      diffuseColor.rgb*=.79+.21*smoothstep(1.8,6.,site.y);
    `).replace('#include <fog_fragment>',`
      // Thinner air over the crests, pale moisture in the distant ravines.
      float depthFade=smoothstep(142.,365.,length(vViewPosition));
      float mist=(1.-smoothstep(16.,86.,site.y+coarse*6.))*smoothstep(140.,315.,length(vViewPosition));
      gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.39,.67,.79),.32*depthFade);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.76,.89,.97),mist*.23);
      #include <fog_fragment>
    `)
  }
  const land = new T.Mesh(mesh, rock)
  land.castShadow = land.receiveShadow = true
  land.name = '两岸山地与船闸开挖面'
  function switchGrade(on: boolean) {
    const data = on ? engineered : natural
    const surface = on ? built : base
    for (let k = 0; k < base.length; k++) positions[k * 3 + 1] = surface[k]!
    mesh.getAttribute('position').needsUpdate = true
    const c = mesh.getAttribute('color'), n = mesh.getAttribute('normal')
    c.array.set(data.colors)
    n.array.set(data.normals)
    c.needsUpdate = n.needsUpdate = true
  }
  return { land, switchGrade, base, built }
}

// A regular elevation map resampled from the same two terrain states lets
// the water shade reflected hills without drawing the entire scene twice.
function bankMap(natural:Float32Array,built:Float32Array){
  const width=256,height=384
  const pixels=new Uint8Array(width*height*4)
  let j=0
  for(let row=0;row<height;row++){
    const z=row-height*.5+.5
    while(zs[j+1]!<z)j++
    const f=(z-zs[j]!)/(zs[j+1]!-zs[j]!)
    let i=0
    for(let col=0;col<width;col++){
      const x=col-width*.5+.5
      while(xs[i+1]!<x)i++
      const u=(x-xs[i]!)/(xs[i+1]!-xs[i]!)
      const k=j*cols+i,offset=(row*width+col)*4
      for(let state=0;state<2;state++){
        const h=state===0?natural:built
        const value=mix(mix(h[k]!,h[k+1]!,u),mix(h[k+cols]!,h[k+cols+1]!,u),f)
        pixels[offset+state]=floor(clamp((value+6)/90)*255)
      }
      pixels[offset+2]=floor(noise(x*.07,z*.07)*255)
      pixels[offset+3]=255
    }
  }
  const map=new T.DataTexture(pixels,width,height)
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

function waterMaterial(reflections:T.DataTexture) {
  // A repeating noise field gives ripples a fine, soft edge even at lock scale.
  const size = 128, data = new Uint8Array(size * size)
  for (let i = 0; i < data.length; i++) data[i] = floor(255 * hash(i, 9121))
  const texture = new T.DataTexture(data, size, size, T.RedFormat)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  const material = new T.ShaderMaterial({
    fog: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      ripple: { value: texture },banks: { value: reflections }, elapsed: { value: 0 }, upperTime: { value: 0 }, project: { value: 1 },
      reservoir: { value: 12 }, tail: { value: 1 }, gauge: { value: 1 },
    },
    vertexShader: `
      uniform float reservoir, tail, gauge, project;
      attribute vec4 bed;
      varying vec3 field;
      varying float surfaceY;
      #include <fog_pars_vertex>
      void main(){
        vec3 p = position;
        float village = gauge + (${bankDatum.toFixed(2)});
        float natural = village + bed.z;
        float downstream = mix(tail, village, bed.w);
        p.y = mix(natural, mix(downstream, reservoir, position.y), project);
        surfaceY=p.y;
        field = vec3(p.x, p.z, p.y - mix(bed.x, bed.y, project));
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform sampler2D ripple,banks;
      uniform float elapsed, upperTime, project, gauge;
      varying vec3 field;
      varying float surfaceY;
      #include <fog_pars_fragment>
      float reflection(vec2 at,float above) {
        vec3 terrain=texture2D(banks,at/vec2(256.,384.)+.5).rgb;
        float h=mix(terrain.r,terrain.g,project)*90.-6.;
        float ridge=smoothstep(-1.7,1.3,h-surfaceY-above);
        return ridge*(.61+.38*terrain.b);
      }
      void main(){
        vec2 p = field.xy;
        // Stop the river on the ridge. The lock chambers between the
        // excavated slopes each have their own independently moving surface.
        if (project > .5 && p.x > (p.y <= 0. ? 36. : 39.) && abs(p.y) < 40.) discard;
        float depth = max(0., field.z);
        float up = project * (1. - step(0., p.y));
        float silt=(1.-up)*smoothstep(1.76,3.35,gauge);
        float t = p.y<0. ? upperTime : elapsed;
        float axis=smoothstep(7.,90.,abs(p.y))*(27.*sin(p.y*.027)+13.*sin(p.y*.053+.4));
        axis=mix(axis,7.+5.*sin(.045*(p.y-125.)),smoothstep(92.,124.,p.y)*(1.-smoothstep(174.,239.,p.y)));
        vec2 q=vec2(p.x-axis,p.y-t*1.59);
        float swell=texture2D(ripple,q/vec2(410.,1310.)).r;
        float whirl=texture2D(ripple,q/vec2(137.,280.)+vec2(.017*swell,0.)).r;
        q+=vec2(swell,whirl)*.54;
        float small=texture2D(ripple,q/vec2(147.,32.)+vec2(.0,t*.012)).r;
        float wave=texture2D(ripple,(q+vec2(0.,q.x*.27))/vec2(95.,21.)-vec2(.0,t*.002)).r;
        vec3 deep=mix(vec3(.021,.302,.33),vec3(.009,.23,.35),up);
        deep=mix(deep,vec3(.40,.246,.105),silt);
        vec3 shallow=mix(vec3(.111,.538,.395),vec3(.565,.384,.176),silt);
        vec3 water=mix(shallow,deep,smoothstep(.25,8.,depth));
        water*=.75+.26*swell+.20*whirl+.055*(wave+small);
        // Reflect the sight line at the water plane, sampling the terrain
        // at increasing heights. Wavelets perturb the reflected shoreline.
        vec2 ray=(p-cameraPosition.xz)/max(3.,cameraPosition.y-surfaceY);
        vec2 r=p+vec2(wave+small-1.,whirl+small-1.)*2.16;
        vec2 d=ray*(.76+.44*wave)+vec2(small-.5,wave-.5)*.21;
        float reflected=max(reflection(r+d*2.,2.),reflection(r+d*6.,6.));
        reflected=max(reflected,.90*reflection(r+d*12.,12.));
        reflected=max(reflected,.78*reflection(r+d*21.,21.));
        reflected=max(reflected,.59*reflection(r+d*33.,33.));
        float fresnel=smoothstep(.3,3.8,length(ray));
        float dam=project*(1.-up)*(1.-smoothstep(8.,19.,p.y+2.3*wave))*(1.-smoothstep(28.,37.,abs(p.x)));
        vec3 reflectedColor=mix(vec3(.012,.122,.125),vec3(.197,.137,.065),silt);
        water=mix(water,reflectedColor,reflected*(.65+.30*fresnel));
        water=mix(water,vec3(.35,.56,.68),(.12+.42*fresnel)*(1.-reflected)*(1.-.67*silt));
        water*=1.-dam*(.29+.19*whirl);
        float glint=smoothstep(1.35,1.90,small+wave)*(.29+.7*whirl);
        water+=vec3(.29,.35,.38)*glint;
        water+=vec3(.18,.21,.16)*(1.-smoothstep(.06,.39,depth))*(.48+.78*small);
        gl_FragColor = vec4(water, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  material.addEventListener('dispose', () => { texture.dispose(); reflections.dispose() })
  return material
}

function water(base: Float32Array, built: Float32Array) {
  const geometry = new T.BufferGeometry()
  const positions: number[] = [], bed: number[] = [], indices: number[] = []
  const count = xs.filter(x => abs(x) <= 88).length
  for (const upstream of [true, false]) {
    zs.forEach((z, j) => {
      if (upstream ? z > 0 : z < 0) return
      xs.forEach((x, i) => {
        if (abs(x) > 88) return
        const k = j * cols + i
        const p = positions.length / 3
        positions.push(x, upstream ? 1 : 0, z)
        bed.push(base[k]!, built[k]!, naturalSlope(z), reachWeight(z))
        if (x > -88 && (upstream ? j > 0 : z > 0)) {
          if (min(base[k]!, built[k]!, built[k-1]!, built[k-cols]!, built[k-cols-1]!,base[k-1]!,base[k-cols]!,base[k-cols-1]!) > 14) return
          indices.push(p - count - 1, p - 1, p, p - count - 1, p, p - count)
        }
      })
    })
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('bed', new T.Float32BufferAttribute(bed, 4))
  geometry.setIndex(indices)
  const surface = new T.Mesh(geometry, waterMaterial(bankMap(base,built)))
  surface.name = '长江干流与引航道'
  surface.frustumCulled = false
  return surface
}

export function landscape(root: T.Group) {
  const { land, switchGrade, base, built } = ground()
  const riverSurface = water(base, built)
  root.add(land, riverSurface)
  populate(root, base, built)
  let previous: boolean | undefined
  const u = riverSurface.material.uniforms
  function update(up: number, down: number, on: boolean, clock: number, gauge=down, dt=0) {
    if (on !== previous) {
      switchGrade(on)
      previous = on
      u.project!.value = Number(on)
    }
    u.elapsed!.value = clock
    // 切换有坝和无坝只改变后续的库区流速，保留原有水纹位置。
    u.upperTime!.value += dt*(on?.34:1)
    u.reservoir!.value = up
    u.tail!.value = down
    u.gauge!.value = gauge
  }
  update(12, 1, true, 0)
  const naturalFloor=gridFloor(xs,zs,k=>base[k]!)
  const damFloor=gridFloor(xs,zs,k=>built[k]!)
  return Object.assign(update,{naturalFloor,damFloor})
}


// Fixed seeds keep the same forest and settlements in the before/after views.
function populate(root: T.Group, natural: Float32Array, built: Float32Array) {
  let seed = 7231
  const rand = () => hash(++seed, 1821)
  const matrix = new T.Matrix4()
  const q = new T.Quaternion()
  const yaw = new T.Vector3(0, 1, 0)
  const center = new T.Vector3(), size = new T.Vector3()
  const tint = new T.Color()
  function batch(geo: T.BufferGeometry, limit: number, name: string) {
    const m = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ vertexColors: geo.hasAttribute('color') }), limit)
    m.name = name
    m.count = 0
    m.receiveShadow = true
    root.add(m)
    return (x:number, y:number, z:number, w:number, h:number, d:number, rot:number, hex:number) => {
      if (m.count >= limit) return
      q.setFromAxisAngle(yaw, rot)
      matrix.compose(center.set(x, y, z), q, size.set(w, h, d))
      m.setMatrixAt(m.count, matrix)
      m.setColorAt(m.count++, tint.set(hex))
    }
  }
  const cube = batch(new T.BoxGeometry(), 450, '沿岸村镇')
  const roof = batch(new T.CylinderGeometry(.48, .79, 1, 4).rotateY(Math.PI / 4), 140, '瓦屋顶')
  for (const [x, z, y] of villages) {
    const angle = (rand() - .5) * .53
    const dx = cos(angle), dz = sin(angle)
    cube(x, y+.065, z, 12, .14, .65, angle, 0xbfb392)
    for (const j of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        if (rand() < .11) continue
        const u = 2.02*i + .27*rand(), v = j*(1.43 + rand()*.34)
        const a = x + u*dx + v*dz, b = z - u*dz + v*dx
        const w = 1.18 + .55*rand(), h = .83 + rand()*.85
        cube(a, y+h*.5-.08, b, w, h, 1.19, angle, rand()<.3 ? 0xe2c9a0 : 0xf4e9d5)
        roof(a, y+h+.05, b, w+.07, .35, 1.3, angle, rand()<.33 ? 0xa5583b : 0x526067)
        for (const s of [-.33,.33]) {
          cube(a+s*dx+.601*dz, y+h*.61, b-s*dz+.601*dx, .3, .32, .04, angle, 0x4e6669)
        }
      }
    }
  }


  canopy(root,natural,built)
}

// Four irregular crowns. RGB stores local surface normals and occlusion,
// alpha stores the leaf silhouette. Mip levels prevent leaf shimmer at a distance.
function crownTexture(){
  const n=96,w=2*n
  const pixels=new Uint8Array(w*w*4)
  const depth=new Float32Array(w*w).fill(-10)
  let seed=197
  const next=()=>hash(++seed,1089)
  for(let id=0;id<4;id++){
    const baseX=(id%2)*n,baseY=floor(id/2)*n
    function clump(x:number,y:number,z:number,r:number){
      const l=max(0,floor(x-r)),right=min(n-1,Math.ceil(x+r))
      const bottom=max(0,floor(y-r)),top=min(n-1,Math.ceil(y+r))
      for(let i=l;i<=right;i++)for(let j=bottom;j<=top;j++){
        const dx=(i-x)/r,dy=(j-y)/r,h=1-dx*dx-dy*dy
        if(h<=0)continue
        const nz=Math.sqrt(h)
        const at=baseX+i+(j+baseY)*w,front=z+nz*r
        if(front<=depth[at]!)continue
        depth[at]=front
        const u=(i-n*.5)/(n*.47),v=(j-n*.5)/(n*.47)
        const offset=at*4
        pixels[offset]=255*clamp(.5+.32*u+.17*dx)
        pixels[offset+1]=255*clamp(.5+.32*v+.17*dy)
        pixels[offset+2]=255*clamp(.22+.38*nz+.31*front/(n*.44)+.11*next())
        pixels[offset+3]=255
      }
    }
    clump(n*.5,n*.5,0,n*.305)
    for(let j=0;j<35;j++){
      const angle=2.4*j+next()*.63,dist=Math.sqrt((j+1)/35)
      const x=n*(.5+sin(angle)*dist*.336),y=n*(.5+cos(angle)*dist*.329)
      const z=n*(.22*Math.sqrt(1-dist*dist)+next()*.079)
      const size=(.09+.046*next())*n
      clump(x,y,z,size)
      for(let m=0;m<47;m++){
        const a=next()*6.28,d=next()**.5
        clump(x+sin(a)*d*size,y+cos(a)*d*size,z+Math.sqrt(1-d*d)*size-1.3,.84+next()*2.6)
      }
    }
  }
  const tex=new T.DataTexture(pixels,w,w)
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}

function canopy(root:T.Group,natural:Float32Array,built:Float32Array){
  const surface=gridFloor(xs,zs,k=>built[k]!)
  const original=gridFloor(xs,zs,k=>natural[k]!)
  const centers:number[]=[], shapes:number[]=[], tints:number[]=[]
  let seed=1048
  const random=()=>hash(++seed,391)
  const tint=new T.Color()
  const dark=new T.Color(0x1d624c), light=new T.Color(0xb6cd49)
  const cool=new T.Color(0x2f8268)
  for(let j=1;j<zs.length-1;j++)for(let i=1;i<cols-1;i++){
    const k=j*cols+i,x=xs[i]!,z=zs[j]!,y=built[k]!
    if(abs(x)>147||abs(z)>184||y!==natural[k]||y<(z<5?13.75:4.4))continue
    if((onFloodBank(x,z,river(z))&&y<6)||farm(x,z)>.45)continue
    if(abs(z)<14&&abs(x)<38||abs(z)<44&&x>34&&x<62)continue
    if(villages.some(([a,b])=>hypot(a-x,b-z)<6.3))continue
    const dx=xs[i+1]!-xs[i-1]!,dz=zs[j+1]!-zs[j-1]!
    const a=(built[k+1]!-built[k-1]!)/dx,b=(built[k+cols]!-built[k-cols]!)/dz
    const slope=hypot(a,b), patch=noise(x*.071,z*.096)
    const probability=(.68+.62*patch)*(1-smooth(1.12,2.62,slope))*(.28+.72*smooth(.13,.37,patch))
    if(random()>probability)continue
    const u=(random()-.5)*dx*.39,v=(random()-.5)*dz*.39
    const radius=(.76+random()*.66)*Math.sqrt(dx*dz)*.49*(1-.31*smooth(1.,2.,slope))
    const height=radius*(.88+random()*.61)
    const ground=surface(x+u,z+v)
    const variety=floor(random()*4)
    tint.copy(dark).lerp(light,.12+.48*patch+.37*random())
    tint.lerp(cool,.55*smooth(20,64,y)+.12*random())
    tint.multiplyScalar(.71+.38*random())
    // 树冠偏移后再次贴合真实三角网。两种工况中岸线位置不同的区域保留裸岩。
    if(ground<(z+v<5?13.75:4.4)||Math.abs(ground-original(x+u,z+v))>.08)continue
    centers.push(x+u,ground+height*.31,z+v)
    shapes.push(radius,height,variety)
    tints.push(tint.r,tint.g,tint.b)
  }
  root.add(treeCrowns(centers,shapes,tints))
}

export function treeCrowns(centers:number[],shapes:number[],tints:number[]){
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geo.setIndex([0,1,2,0,2,3])
  geo.setAttribute('origin',new T.InstancedBufferAttribute(new Float32Array(centers),3))
  geo.setAttribute('extent',new T.InstancedBufferAttribute(new Float32Array(shapes),3))
  geo.setAttribute('hue',new T.InstancedBufferAttribute(new Float32Array(tints),3))
  geo.instanceCount=centers.length/3
  const atlas=crownTexture()
  const material=new T.ShaderMaterial({
    // 不透明画布上使用轮廓裁切，避免远景的半透明林冠边缘出现成片白点。
    fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),atlas:{value:atlas}},
    vertexShader:`
      attribute vec3 origin,extent,hue;
      varying vec3 tint;
      varying vec2 lookup;
      varying vec3 sun;
      #include <fog_pars_vertex>
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(origin,1.);
        mvPosition.xy+=position.xy*extent.xy;
        lookup=(vec2(mod(extent.z,2.),floor(extent.z*.5))+.5+position.xy*.49)*.5;
        sun=mat3(viewMatrix)*normalize(vec3(-50.,90.,60.));
        tint=hue;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      uniform sampler2D atlas;
      varying vec3 tint;
      varying vec2 lookup;
      varying vec3 sun;
      #include <fog_pars_fragment>
      void main(){
        vec4 leaf=texture2D(atlas,lookup);
        if(leaf.a<.46)discard;
        vec2 n=leaf.rg*2.-1.;
        vec3 normal=vec3(n,sqrt(max(.01,1.-dot(n,n))));
        float lit=max(dot(normal,sun),0.);
        vec3 rgb=tint*(.39+.72*lit+.25*smoothstep(.45,.64,lit))*(.35+leaf.b);
        rgb+=vec3(.055,.04,.008)*lit*lit;
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  material.addEventListener('dispose',()=>atlas.dispose())
  const group=new T.Mesh(geo,material)
  group.frustumCulled=false
  group.name='两岸常绿阔叶林'
  return group
}


