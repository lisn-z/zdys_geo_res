import * as THREE from 'three'

// A tileable wash in three scales. Mipmaps preserve broad brushwork as the
// fine ripples drop below a pixel in the overview.
function brushTexture() {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  const field = new Uint8Array(size * size)
  let seed = 1731
  for (let i = 0; i < field.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    field[i] = seed >>> 24
  }
  function sample(x: number, z: number, frequency: number) {
    const fx = x * frequency / size, fz = z * frequency / size
    const x0 = Math.floor(fx), z0 = Math.floor(fz)
    const x1 = (x0 + 1) % frequency, z1 = (z0 + 1) % frequency
    let u = fx - x0, v = fz - z0
    u *= u * (3 - 2 * u)
    v *= v * (3 - 2 * v)
    const top = field[z0 * size + x0]! * (1 - u) + field[z0 * size + x1]! * u
    const bottom = field[z1 * size + x0]! * (1 - u) + field[z1 * size + x1]! * u
    return top * (1 - v) + bottom * v
  }
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const i = (z * size + x) * 4
      pixels[i] = sample(x, z, 16) * .7 + sample(x, z, 32) * .3
      pixels[i + 1] = sample(x, z, 64) * .74 + sample(x, z, 128) * .26
      pixels[i + 2] = sample(x, z, 8)
      pixels[i + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

const vertexShader = /* glsl */ `
  attribute vec4 channel;
  attribute vec4 current;
  varying vec3 place;
  varying vec4 course;
  varying vec4 stream;
  #include <fog_pars_vertex>

  void main() {
    course = channel;
    stream = current;
    place = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D brush;
  uniform float clock;
  uniform float grains;
  uniform vec4 pool;
  uniform float dropHeight;
  varying vec3 place;
  varying vec4 course;
  varying vec4 stream;
  #include <common>
  #include <fog_pars_fragment>

  void main() {
    float depth = course.x;
    float speed = course.y;
    float along = course.z;
    float side = course.w;
    float slope = stream.z;
    float sea = smoothstep(28., 40., place.z);
    float activeFlow = smoothstep(.01, .25, speed);
    float fine = 1. - smoothstep(.07, .26, length(fwidth(place)));

    // Two overlapping advection cycles transport the wash through confluences.
    // Path coordinates are used for longer white streaks within each reach.
    vec2 p = place.xz;
    vec2 velocity = stream.xy * speed;
    float phase = fract(clock * .48);
    vec2 a = p - velocity * (phase - .5) / .48;
    vec2 b = p - velocity * (fract(phase + .5) - .5) / .48;
    vec3 wash = mix(texture2D(brush, a * .089).rgb, texture2D(brush, b * .089).rgb,
                    abs(phase * 2. - 1.));
    float travel = along - clock;
    vec2 bed = vec2(side * .25 + .012 * wash.b, travel * .073);
    vec3 streak = texture2D(brush, bed).rgb;
    vec3 lace = texture2D(brush, vec2(bed.x * 1.66, bed.y * 2.1) + .027 * wash.gb).rgb;
    vec3 flute = texture2D(brush, vec2(side * .61 + .013 * lace.r, travel * .041 + .01 * wash.r)).rgb;
    float moving = activeFlow * (1. - sea) * smoothstep(.25, .96, length(stream.xy));
    vec2 swell = vec2(p.x + p.y * .24, p.y + clock * .36);
    vec3 waves = texture2D(brush, swell * vec2(.033, .124) + wash.rb * .009).rgb;
    vec3 sparkle = texture2D(brush, swell * vec2(.079, .315) + vec2(-clock * .021, .012 * wash.b)).rgb;
    float ripple = mix(.6 * waves.r + .4 * sparkle.r, .56 * wash.r + .44 * streak.r, moving);

    // The bed and surface share a diagonal, so depth vanishes exactly on
    // the bank, including migrating bars and the isolated oxbow lake.
    float wet = smoothstep(.0, max(.008, .65 * fwidth(depth)), depth);
    if (depth <= 0.) discard;
    float shallow = smoothstep(.012, .34, depth + (ripple - .5) * .11);
    float deep = smoothstep(.26, .86, depth + .11 * (wash.b - .5));
    vec3 water = mix(vec3(.148, .694, .459), vec3(.009, .422, .473), shallow);
    water = mix(water, vec3(.004, .176, .336), deep);
    water = mix(water, vec3(.045, .356, .306), (1. - activeFlow) * .51);
    vec3 coast = mix(vec3(.137, .694, .56), vec3(.01, .382, .483), smoothstep(.03, 1.35, depth));
    coast = mix(coast, vec3(.012, .157, .318), smoothstep(.9, 4.6, depth));
    water = mix(water, coast, sea);
    water *= .73 + .26 * wash.b + .28 * ripple;
    water *= mix(vec3(1.), vec3(.52, .6, .71), stream.w);
    vec3 eye = normalize(cameraPosition - place);
    float grazing = pow(1. - clamp(eye.y, .0, 1.), 3.);
    water = mix(water, vec3(.335, .7, .865), .04 + .47 * grazing);
    float sparkleWeight = mix(.58 * waves.r + .42 * sparkle.r, .47 * wash.g + .53 * streak.r, moving);
    float sun = pow(max(0., dot(eye, normalize(vec3(40., 60., -26.)))), 12.);
    float sheen = smoothstep(.673 - .085 * sun, .77 - .075 * sun, sparkleWeight);
    water += vec3(.49, .55, .51) * sheen * (.36 + .48 * sun) * (.28 + .72 * fine);

    // Whitewater at the lip, fluted falling water and the breaking wave
    // travel in different directions. The pool radiates away from the impact.
    float rapid = smoothstep(1.04, 1.98, speed);
    float falls = smoothstep(.35, 1.16, slope * (.84 + .46 * wash.r)) * (1. - sea);
    float ribbons = .46 * flute.r + .22 * flute.g + .21 * streak.b + .11 * lace.r;
    water = mix(water, vec3(.06, .493, .632), falls * .88);
    float white = falls * (.18 + .82 * smoothstep(.32, .667, ribbons));
    float crest = smoothstep(.607, .78, .54 * streak.r + .31 * wash.r + .15 * lace.g);
    float threads = smoothstep(.59, .735, .63 * lace.r + .37 * wash.g);
    float broken = smoothstep(.43, .716, streak.g + .13 * (wash.r - .5));
    white = max(white, moving * (crest * (.33 + .48 * rapid) + threads * broken * (.33 + .22 * rapid)));
    float reach = length((place - pool.xyz) * vec3(.96, 1.38, .76)) / pool.w;
    float breaking = (1. - smoothstep(.55, 1.8, reach + (wash.r - .5) * .46))
                     * smoothstep(.2, 1.6, dropHeight);
    float ring = .5 + .5 * sin(14. * reach - clock * 5.2 + wash.b * 4.);
    float foam = smoothstep(.43, .59, .37 * wash.g + .28 * wash.r + .2 * ring + .15 * lace.g);
    white = max(white, breaking * (.35 + .64 * foam));
    float shore = 1. - smoothstep(.012, .063 + .089 * sea, depth + .04 * (wash.g - .5));
    white = max(white, shore * (.22 + .47 * rapid + .45 * sea));
    float surf = abs(depth - .178 - .054 * sin(clock * 1.3 + wash.b * 5.) - .12 * waves.r);
    white = max(white, sea * (1. - smoothstep(.013, .061, surf)) * smoothstep(.41, .74, wash.r));
    water = mix(water, vec3(.85, .989, 1.), min(1., white));

    float opacity = mix(.62, .93, shallow);
    opacity = mix(opacity, 1., max(sea * smoothstep(.28, 1.2, depth), white));
    opacity -= grains * activeFlow * .1 * (1. - white);
    gl_FragColor = vec4(water, wet * opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function riverMaterial() {
  const texture = brushTexture()
  const clock = { value: 0 }, grains = { value: 0 }, dropHeight = { value: 0 }
  const pool = { value: new THREE.Vector4(0, 0, 0, 1) }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), brush: { value: texture },
      clock, grains, pool, dropHeight },
    vertexShader, fragmentShader, transparent: true, depthWrite: false, fog: true,
  })
  return { material, clock, pool, dropHeight, grains, dispose() { texture.dispose(); material.dispose() } }
}
