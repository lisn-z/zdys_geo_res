import * as THREE from 'three'

// Mipmapped colour channels give independent brush marks at each scale.
// Coordinates remain attached to the landscape as the camera moves.
function paintTexture() {
  const size = 128, data = new Uint8Array(size * size * 4)
  let state = 483
  for (let k = 0; k < data.length; k++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    data[k] = state >>> 24
  }
  const map = new THREE.DataTexture(data, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

const vertexShader = /* glsl */ `
  attribute vec4 cover;
  attribute float change;
  attribute float glacier;
  varying vec2 layers;
  varying vec4 surface;
  varying vec3 site, slope;
  #include <fog_pars_vertex>

  void main(){
    site = position;
    surface = cover;
    layers = vec2(change, glacier);
    slope = normal;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const fragmentShader = /* glsl */ `
  varying vec4 surface;
  varying vec2 layers;
  varying vec3 site, slope;
  uniform sampler2D paint;
  uniform sampler2D rock;
  uniform bool hasRock;
  uniform vec4 gully;  // position of the moving toe, wetness
  uniform vec4 runoff; // uphill direction, downhill advection, discharge
  #include <fog_pars_fragment>

  // Treat the original alpine-rock tile as a relief signal. Sample its
  // green channel around its average value rather than baking in its hue.
  float detail(vec3 p, vec3 n) {
    if (!hasRock) return 0.;
    vec3 w = n * n;
    w *= w;
    w /= dot(w,vec3(1.));
    vec3 tile = vec3(texture2D(rock,p.zy).g, texture2D(rock,p.xz + vec2(.3,.6)).g,
                     texture2D(rock,p.xy + vec2(.6,.1)).g);
    return dot(w,tile) - .536;
  }

  void main() {
    // Slanted projections carry colour seams across both valley walls.
    vec3 n = normalize(slope);
    vec2 p = site.xz;
    vec2 q = mat2(.8, -.6, .6, .8) * p;
    vec4 cloud = texture2D(paint, q * .00074);
    vec4 grove = texture2D(paint, p * .00276 + cloud.zw * .012);
    vec4 tuft = texture2D(paint, (p + site.y * vec2(.27,.14)) * .014 + grove.rg * .009);
    vec4 brush = texture2D(paint, (q + site.y * vec2(-.14,.18)) * vec2(.028,.071));
    vec4 grain = texture2D(paint, p * .18 + site.y * vec2(.081,.023));
    float mottles = tuft.a * .54 + brush.a * .33 + grain.a * .13;

    // Gold-green pastures, cool shaded groves and a ragged tree line.
    float upland = smoothstep(5., 19., site.y + 3. * (grove.b - .5));
    float canopy = smoothstep(.38, .72, cloud.r * .48 + grove.g * .3 + tuft.g * .22 + .094 * upland);
    float dry = smoothstep(.42, .64, grove.r * .63 + cloud.g * .26 + mottles * .11);
    vec3 field = mix(vec3(.172,.408,.093), vec3(.392,.562,.107), dry);
    vec3 woods = mix(vec3(.071,.245,.073), vec3(.033,.161,.114), upland);
    vec3 green = mix(field, woods, canopy);
    float lightTuft = smoothstep(.51, .65, .44 * tuft.b + brush.g * .44 + grain.r * .12);
    green *= .77 + .19 * lightTuft + .21 * tuft.r + .16 * grain.g;

    // A few long rock ledges with shorter vertical fractures crossing them.
    float level = site.y + dot(p,vec2(.063,-.052)) + grove.r * .94 + tuft.r * .115;
    vec4 beds = texture2D(paint, vec2(level * .021, .16 + q.y * .0062));
    vec4 joints = texture2D(paint, (p + site.y * vec2(.064,.018)) * .027);
    float textureHeight = detail(site * .101 + .027 * grove.xyz, n);
    float seam = smoothstep(.68, .80, beds.g) * smoothstep(.31,.64,tuft.g);
    float split = smoothstep(.65,.79,joints.g) * smoothstep(.26,.73,grove.b);
    float face = smoothstep(.38,.67, .54 * grove.a + .14 * beds.b + .18 * brush.b + .14 * joints.r);
    vec3 stone = mix(vec3(.235,.188,.136),vec3(.516,.376,.233),face);
    vec3 slate = mix(vec3(.123,.155,.194),vec3(.413,.411,.376),face);
    stone = mix(stone,slate,smoothstep(7.,20.,site.y + 3. * cloud.b));
    stone *= (.69 + .12 * beds.r + .32 * mottles + .17 * grain.b - .14 * seam - .21 * split) * (1. + 1.13 * textureHeight);

    float ledge = n.y + .31 * (tuft.r - .5) + .20 * (brush.b - .5) + .23 * textureHeight;
    float meadow = smoothstep(.54, .69, ledge) * (1. - smoothstep(13., 20., site.y + 4. * (grove.g - .5)));
    vec3 dye = mix(stone, green, meadow);

    // Keep snow in the high cirques, with gullies of exposed rock on steep faces.
    float altitude = site.y + 2.8 * (grove.a - .5) + 3. * (tuft.r - .5) + .88 * (brush.r - .5);
    float frosting = smoothstep(23.7,25.6,altitude + 6. * (n.y - .49) + 1.4 * n.x);
    frosting *= smoothstep(.21,.52,ledge + .16 * smoothstep(25.,30.,altitude));
    vec3 snow = mix(vec3(.70,.827,.92), vec3(.98,.986,1.), smoothstep(.27,.67,mottles));
    dye = mix(dye,snow,frosting);
    // Broken blue seams run across the tongue as it bends into the valley.
    float crack = smoothstep(.66,.81,texture2D(paint,vec2(p.x*.011,p.y*.036 + .004 * tuft.a)).r);
    vec3 ice = mix(vec3(.34,.64,.79),snow,.21 + .63 * mottles);
    ice *= 1. - .24 * crack * smoothstep(.23,.59,tuft.g);
    float toe = (1. - smoothstep(.76,1.78,abs(p.x + 8.12))) * (1. - smoothstep(.07,1.,abs(p.y + 58.)));
    float frozen = smoothstep(.31,.68,max(layers.y,toe) + .22 * (tuft.b - .5));
    dye = mix(dye,ice,frozen);

    // A wet dark fringe, warm newly deposited sediment, then intermittent grass.
    float bank = surface.x;
    // Expose the sediment on the actual steep faces between the river
    // terraces, leaving the flat former floodplains covered with turf.
    float terrace = (1. - smoothstep(2.4,5.65,abs(p.y + .48)))
      * (1. - smoothstep(7.4,9.25,abs(p.x + 3.))) * smoothstep(.22,.77,bank);
    float riser = smoothstep(.29,.46,abs(n.x) + (tuft.b - .5) * .16);
    dye = mix(dye, stone * vec3(1.19,1.03,.91), terrace * riser);
    float d = bank + .17 * (mottles - .5) + .19 * (tuft.b - .5);
    float coast = smoothstep(22.,35.,p.y);
    float strand = (1. - smoothstep(.025, .44 + .16 * coast, d)) * smoothstep(.45,.81,ledge);
    float deposit = smoothstep(.23,.62,surface.y + .24 * (tuft.a - .5) + .16 * (brush.a - .5));
    float sand = max(strand * (1. - .92 * upland),deposit * smoothstep(.46,.79,ledge));
    vec3 silt = mix(vec3(.528,.313,.124),vec3(.907,.722,.381),.18 + .43 * grove.r + .39 * mottles);
    silt *= .87 + .26 * grain.g + .26 * textureHeight;
    // Fine traces diverge from the fan apex. Coarser gravel stays upstream.
    vec2 radial = p + vec2(4.,14.);
    float fan = smoothstep(.0,1.6,radial.y) * (1. - smoothstep(8.9,12.8,length(radial)));
    float azimuth = radial.x / max(2.,radial.y + 1.3);
    vec2 traces = texture2D(paint, vec2(azimuth * .48 + tuft.r * .004,radial.y * .006)).rg;
    float threads = smoothstep(.53,.79,traces.x) * smoothstep(.21,.64,traces.y);
    vec3 gravel = vec3(.47,.309,.17) * (.66 + .71 * grain.b + .29 * textureHeight);
    silt = mix(silt,gravel,fan * (.44 * (1. - smoothstep(1.1,9.,length(radial))) + .48 * threads));
    dye = mix(dye, silt, sand);
    float damp = (1. - smoothstep(-.01,.17 + .1 * coast,d)) * (1. - frozen);
    dye = mix(dye,dye * vec3(.66,.72,.75) + vec3(.012,.024,.028),damp);
    dye = mix(dye, vec3(.116,.277,.235), .49 * (1. - smoothstep(-1.1,-.04,d)));

    // The two soft light steps preserve the brush silhouettes. Ambient
    // occlusion and sunlight from the terrain sweep are independent.
    vec3 sun = normalize(vec3(-40.,60.,26.));
    float facing = dot(n,sun) + .096 * (brush.r - .5) + .31 * textureHeight;
    float day = smoothstep(.13,.31,facing) * (1. - .93 * surface.z);
    float sunward = smoothstep(.55,.75,facing);
    vec3 shade = dye * vec3(.39,.53,.69) + vec3(.011,.029,.047);
    vec3 warm = dye * vec3(1.08,1.015,.89) * (.94 + .145 * sunward);
    vec3 land = mix(shade,warm,day);
    land *= 1. - .61 * surface.w;
    land *= .84 + .19 * smoothstep(.23,.54,cloud.a);
    // Signed, relative elevation change. Colours are linear sRGB.
    vec3 signTint = layers.x < 0. ? vec3(.9131,.1812,.0865) : vec3(1.,.5906,.0742);
    // Keep rock texture and the light/shade of the steps visible under the tint.
    float strength = smoothstep(.035,.29,abs(layers.x));
    float light = .58 + .42 * day - .21 * surface.w;
    land = mix(land,signTint * light, .24 * strength);
    // Shade the eroding face itself. Downslope distance includes vertical
    // drop so streaks also move down nearly vertical parts of the scarp.
    vec2 local = site.xz - gully.xz;
    if (gully.w > 0. && dot(local,local) < 16.) {
      float up = dot(local,runoff.xy);
      float height = site.y - gully.y;
      float side = dot(local,vec2(-runoff.y,runoff.x));
      float v = up + .63 * height;
      float fanOut = smoothstep(.12,2.5,up);
      float w = (.24 + .59 * fanOut) * runoff.w;
      float x = (side + .104*sin(v*2.4) + .13*(tuft.b-.5) + .047*(brush.b-.5)) / w;
      float reach = smoothstep(-.31,.24,up) * (1.-smoothstep(1.37,3.2,up+.5*(tuft.r-.5)+.4*abs(x)));
      reach *= smoothstep(-.14,.036,height) * gully.w;
      vec4 veins = texture2D(paint,vec2(x*.037, v*.0042));
      vec4 wave = texture2D(paint,vec2(x*.068 + .009*veins.g, (v+runoff.z)*.022));
      vec4 flecks = texture2D(paint,vec2(x*.154, (v+runoff.z*1.34)*.066));
      float mask = reach * (1.-smoothstep(.53,1.46,abs(x) + .37*(veins.g-.5)));
      float volume = .50*veins.r + .24*wave.b + .26*veins.b;
      float stream = smoothstep(.30,.62,volume+.18*(1.-fanOut)-.08*abs(x));
      land *= 1.-.36*mask;
      vec3 clear = mix(vec3(.043,.28,.31),vec3(.25,.68,.74),wave.r);
      float white = smoothstep(.60,.82,.47*wave.g + .36*flecks.r + .17*veins.a);
      vec3 wet = mix(clear,vec3(.84,.99,1.),white);
      land = mix(land,wet,mask * stream * (.40+.36*wave.r+.22*white));
    }
    gl_FragColor = vec4(land,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function earthPaint(invalidate?: () => void) {
  const paint = paintTexture()
  const rock: { value: THREE.Texture | null } = { value: null }
  const hasRock = { value: false }
  const gully = new THREE.Vector4(0,0,0,0), runoff = new THREE.Vector4()
  let disposed = false
  // The procedural surface is complete on the first frame and stays usable
  // when only the copied lesson is available (no connection to asset storage).
  if (typeof document !== 'undefined') {
    new THREE.TextureLoader().load('/geo-resources-folder/images/alpine-rock-albedo.png', map => {
      if (disposed) { map.dispose(); return }
      map.wrapS = map.wrapT = THREE.RepeatWrapping
      rock.value = map
      hasRock.value = true
      invalidate?.()
    })
  }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), paint: { value: paint }, rock, hasRock,
      gully: { value: gully }, runoff: { value: runoff } },
    fog: true, vertexShader, fragmentShader,
  })
  function dispose() {
    disposed = true
    paint.dispose()
    rock.value?.dispose()
    material.dispose()
  }
  return { material, gully, runoff, dispose }
}
