import * as T from 'three'
import type { IceState } from './model'
import { bedWater, center, cutBank, riverBank, poolLevel, surface, width, valleyAxis, stations, channelX } from './terrain'

// The only displacement is the longitudinal backwater profile. Ripples are
// optical, so the shoreline and the ice always share the same elevation.
const vertexShader = /* glsl */ `
  #include <fog_pars_vertex>
  attribute vec3 channel;
  varying vec4 river;
  void main() {
    river = vec4(channel.x, channel.y, position.y - channel.z, position.z);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <fog_pars_fragment>
  varying vec4 river;
  uniform vec2 travel;
  uniform vec2 cover;
  uniform float jam;

  float hash(vec2 p) {
    vec3 v = fract(p.xyx * vec3(.1031, .1030, .0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
  }
  float noise(vec2 p) {
    vec2 a = floor(p), b = fract(p);
    b = b * b * (3.0 - 2.0 * b);
    return mix(mix(hash(a), hash(a + vec2(1,0)), b.x),
               mix(hash(a + vec2(0,1)), hash(a + vec2(1)), b.x), b.y);
  }

  // A gradually widening wake, ending in a tapered tip pointing downstream (local -z).
  // Both coordinates follow the bend, rather than sliding off onto the flats.
  float wake(vec2 p) {
    float y = mod(p.y, 20.0) - 4.0;
    float aa = clamp(fwidth(p.x) * .52 + fwidth(p.y) * .22, .025, .26);
    float a = abs(p.x);
    float tip = 1.0 - smoothstep(.13, .13 + aa, abs(a - .72*y));
    tip *= smoothstep(-.32, .03, y) * (1.0 - smoothstep(.92, 1.48, y));
    float tail = 1.0 - smoothstep(.09, .09 + aa, a);
    tail *= smoothstep(-.09, .22, y) * (1.0 - smoothstep(.85, 5.2, y));
    return max(tip, .9 * tail);
  }
  void main() {
    float depth = river.z;
    float x = river.x, w = river.y, z = river.w;
    float lane = x / w;
    float core = 1.0 - smoothstep(.68, 1.05, abs(lane));
    float reach = smoothstep(-4.0, 5.0, z);
    float sheet = mix(cover.y, cover.x, reach);
    float choke = jam * (1.0 - smoothstep(1.0, 10.0, abs(z)));
    float phase = mix(travel.y, travel.x, step(0.0, z));
    float drift = z + phase;

    // Streaks travel along the thalweg. Only small wind ripples reach
    // inundated grassland, where a fast current would be misleading.
    float u = lane * 9.0 + .17*sin(z*.67 + x*.34) + .09*sin(z*1.81 - lane);
    float swirl = noise(vec2(u*.47, drift*.20));
    float silk = noise(vec2(u*2.6 + swirl*1.3, drift*.49));
    float chop = noise(vec2(x*1.8 + .36*sin(z*.77), z*3.3 + phase*.34));
    // Blend the independent upstream and downstream flow clocks at the neck.
    if (abs(z) < 2.0) {
      float other = mix(travel.x, travel.y, step(0.0, z));
      float fade = .5 * (1.0 - smoothstep(0.0, 2.0, abs(z)));
      float s = noise(vec2(u*.47, (z+other)*.20));
      swirl = mix(swirl, s, fade);
      silk = mix(silk, noise(vec2(u*2.6 + s*1.3, (z+other)*.49)), fade);
      chop = mix(chop, noise(vec2(x*1.8 + .36*sin(z*.77), z*3.3 + other*.34)), fade);
    }
    float waviness = .54*swirl + .46*silk;
    float flowing = core * (1.0 - .66*sheet) * (1.0 - .87*choke);
    float fine = 1.0 - smoothstep(.19, .68, fwidth(z));
    float current = smoothstep(.69, .92, waviness) * flowing;
    float reflection = smoothstep(.76, .96, chop*.76 + silk*.24) * fine;

    vec3 deep = vec3(.012, .158, .238);
    vec3 blue = vec3(.032, .338, .392);
    vec3 shallow = vec3(.184, .488, .424);
    vec3 water = mix(shallow, blue, smoothstep(.05, 1.38, depth));
    water = mix(water, deep, smoothstep(1.0, 3.48, depth));
    water += vec3(.03,.079,.09) * (swirl - .42);
    water += vec3(.037,.078,.088) * (chop - .5) * fine;
    water += vec3(.042,.07,.077) * (silk - .5) * flowing;
    water = mix(water, vec3(.018,.116,.180), .28*choke);
    vec3 sun = vec3(.83,.978,1.0);
    water = mix(water, sun, .36*current + .43*reflection);

    // A light wet edge follows the actual ground-water intersection. Its
    // width is limited in shallow floodplain cells by the depth gradient.
    float edge = 1.0 - smoothstep(.0, clamp(1.52*fwidth(depth), .014, .11), depth);
    water = mix(water, vec3(.59,.87,.84), edge*(.26 + .53*silk));
    float trail = wake(vec2((lane + .29 + .064*sin(z*.22)) * w, drift));
    trail = max(trail, wake(vec2((lane - .29 + .056*cos(z*.18)) * w, drift + 10.0)));
    trail *= flowing * smoothstep(.45, 1.55, depth) * smoothstep(.4, 3.2, abs(z));
    water = mix(water, sun, .90*trail*(1.-smoothstep(78.,102.,abs(z))));
    // 近处由独立冰板表现开裂和漂移，远处按同一上下游冰情给河道着色。
    float horizon=smoothstep(103.,109.,abs(z));
    float frozen=smoothstep(.14,.94,sheet);
    vec3 sheetTint=mix(vec3(.24,.55,.68),vec3(.74,.905,.96),.26+.62*noise(vec2(x*.21,z*.16)));
    water=mix(water,sheetTint,horizon*frozen);
    if (depth <= .001) discard;
    // 强深水反射叠加时红通道会略小于 0。转 sRGB 前限幅，避免雾中出现异常青点。
    gl_FragColor = vec4(clamp(water,0.,1.), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function water(root: T.Group): (v: IceState, t: number) => void {
  // Same diagonal and 0.5-unit grid as the terrain. Outside the main
  // corridor the water reaches neither hillside at the maximum stage.
  const cross = valleyAxis(42, 48)
  const cols = cross.length, rows = stations.length
  const points = new Float32Array(cols * rows * 3)
  const channel = new Float32Array(points.length)
  const indices: number[] = []
  for (let row = 0; row < rows; row++) {
    const z = stations[row]!
    const middle = center(z), radius = width(z), base = bedWater(z)
    for (let col = 0; col < cols; col++) {
      const x = cross[col]!, i = row * cols + col
      points[i*3] = x
      points[i*3+1] = base
      points[i*3+2] = z
      channel[i*3] = x - middle
      channel[i*3+1] = radius
      // 主河只延伸到闸前，闸后由独立的分凌区水面接续。
      const bank = riverBank(x,z)
      channel[i*3+2] = x >= 0 ? cutBank(x,z,bank) : bank
      if (row === 0 || col === 0) continue
      const a = i - cols - 1, b = i - cols, c = i - 1
      if (Math.min(channel[a*3+2]!, channel[b*3+2]!, channel[c*3+2]!, channel[i*3+2]!) > base + 4) continue
      indices.push(a,c,i, a,i,b)
    }
  }
  const geo = new T.BufferGeometry()
  const position = new T.BufferAttribute(points, 3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', position)
  geo.setAttribute('channel', new T.BufferAttribute(channel, 3))
  geo.setIndex(indices)
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    travel: { value: new T.Vector2() },
    cover: { value: new T.Vector2() },
    jam: { value: 0 },
  }
  const mat = new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, fog: true })
  const mesh = new T.Mesh(geo, mat)
  mesh.name = '河道与滩地水面'
  mesh.frustumCulled = false
  root.add(mesh)
  let shape: IceState['channel'] = 'narrow'
  let lastLevel = NaN, lastPool = NaN, lastTime = 0
  return (v, t) => {
    if(shape!==v.channel){
      shape=v.channel
      // 与河床共用横向映射，保留相同的网格对角线与水深。
      for(let j=0;j<rows;j++){
        const z=stations[j]!
        if(z<=-55||z>=17)continue
        for(let i=0;i<cols;i++)position.setX(j*cols+i,channelX(cross[i]!,z,shape))
      }
      position.needsUpdate=true
    }
    const pool = poolLevel(v)
    if (lastLevel !== v.level || lastPool !== pool) {
      lastPool = pool
      for (let row = 0; row < rows; row++) {
        const y = surface(stations[row]!, v)
        const start = row * cols * 3 + 1
        for (let i = start; i < start + cols * 3; i += 3) points[i] = y
      }
      lastLevel = v.level
      position.needsUpdate = true
    }
    const dt = Math.max(0, t - lastTime)
    lastTime = t
    uniforms.travel.value.x += dt * 6.6 * v.speed
    uniforms.travel.value.y += dt * 6.3 * v.speed
    uniforms.cover.value.set(v.upIce, v.downIce)
    uniforms.jam.value = v.jam
  }
}
