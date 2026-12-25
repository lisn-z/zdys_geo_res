import * as THREE from 'three'

// 地球运动日面、无云地表与银河全景均来自公共图库。OSS 只缩放，不改变裁切。
const imageRoot = '/geo-resources-folder/images/'

function globeGeometry() {
  const width = 256, height = 128
  const geometry = new THREE.SphereGeometry(1, width, height)
  const uv = geometry.getAttribute('uv')
  // 球面时极点共位，展开时极点须变成整行，补回默认 SphereGeometry 省略的半格。
  const indices: number[] = []
  for (let y = 0; y <= height; y++) {
    for (let x = 0; x <= width; x++) {
      const i = y * (width + 1) + x
      uv.setXY(i, x / width, 1 - y / height)
      if (x === width || y === height) continue
      const j = i + width + 1
      indices.push(i + 1, i, j + 1, i, j, j + 1)
    }
  }
  geometry.setIndex(indices)
  return geometry
}

// 图 4-16 的沿岸上升流分布带。按经纬度描出外海侧边界，内缘由无云地表的海陆掩膜裁切。
// 红通道为常见上升流区，绿通道为索马里夏季上升流区，蓝通道为渔场。
function coastalMask() {
  const field = document.createElement('canvas')
  field.width = 1440
  field.height = 720
  const pen = field.getContext('2d')!
  pen.setTransform(4, 0, 0, -4, 720, 360)
  // 通道相加，秘鲁的斜线与上升流底色可以分别开关，也能重叠显示。
  pen.globalCompositeOperation='lighter'
  function area(boundary: [number, number][], channel = '#f00') {
    pen.fillStyle = channel
    pen.beginPath()
    for (const [lon,lat] of boundary) pen.lineTo(lon,lat)
    pen.closePath()
    pen.fill()
  }
  // 加利福尼亚至下加利福尼亚半岛
  area([[-124,43],[-126.2,42],[-127.8,39],[-126.6,36],[-123.1,33],[-120.4,29],
    [-116,24],[-111,22],[-109.8,23.6],[-114.3,28.6],[-115.5,31],[-119.6,37],[-122,43]])
  // 秘鲁至智利北部、中部
  area([[-80,-4],[-83,-4.6],[-84.2,-7],[-82,-11.3],[-79.5,-15],[-76,-18.8],
    [-74.4,-22.5],[-74.6,-27],[-76,-32],[-75.4,-35],[-73,-37.5],[-69,-35],
    [-68,-19],[-72,-14],[-77,-7]])
  // 西北非及西南非
  area([[-9,33],[-12,33],[-15.5,30],[-18.8,27.6],[-20.8,23.3],[-20,19.6],
    [-20.2,16.2],[-18.3,13.9],[-15,14],[-12,25],[-7.5,31.7]])
  area([[12.6,-14.5],[9,-15.2],[8,-18],[9.4,-21],[11,-24],[11.8,-27.5],
    [14,-31.8],[16.9,-34.2],[19.1,-34.6],[19.5,-29],[15,-17]])
  area([[44,1.6],[48.5,1.6],[52.6,6],[54.2,10.3],[51.4,11.9],[48.7,10],[45,5]],'#0f0')
  // 图 4-16 的四个典型渔场。描出教学范围，近岸边缘再按水陆裁剪。
  // 北海大陆架
  area([[-3,60.5],[.5,61.8],[5.5,61.3],[7.8,58.2],[8.8,54.7],[6,52.7],
    [1.7,51.4],[-.7,53.8],[-2.7,56.3]],'#00f')
  // 北海道及三陆外海
  area([[141,40],[142.1,43],[146.8,45.7],[151.2,45.4],[151.6,42.5],
    [148.8,40.3],[145.2,38.4],[142,38.1]],'#00f')
  // 纽芬兰岛东南的大浅滩
  area([[-56.5,46.8],[-53.2,50.4],[-49.2,51],[-45.6,48.1],[-47,45],
    [-49.6,42.5],[-53.6,43.6],[-56,45.2]],'#00f')
  // 秘鲁近海，沿岸向东南延伸
  area([[-81,-3.6],[-84.2,-4.7],[-85.3,-7.8],[-83.4,-11.5],[-80.8,-15.2],
    [-76.2,-18.1],[-72,-19.5],[-69.8,-17.4],[-74.5,-12],[-78.6,-7.4]],'#00f')
  const mask = new THREE.CanvasTexture(field)
  mask.wrapS = THREE.RepeatWrapping
  return mask
}

const surfaceVertex = /* glsl */ `
  varying vec2 st;
  varying vec3 nView, toEye;
  void main() {
    st = uv;
    vec4 p = modelViewMatrix * vec4(position, 1.);
    nView = normalMatrix * normal;
    toEye = -p.xyz;
    gl_Position = projectionMatrix * p;
  }
`

const surfaceFragment = /* glsl */ `
  varying vec2 st;
  varying vec3 nView, toEye;
  uniform sampler2D clearMap, dayMap, coastal;
  uniform vec3 regions;
  uniform float clearLoaded, dayLoaded, unfold, haze;
  void main() {
    // 001 全幅，002 约从 8192×4096 居中裁为 8149×4074。只校正后者，不挪动地理坐标。
    // 中央经线会改变。用展开前的连续梯度选取 mip 层，并在缺失边缘混合相邻两侧。
    vec2 ratio = vec2(8192./8149., 4096./4074.);
    vec2 dayUV = (vec2(fract(st.x), st.y) - .5) * ratio + .5;
    vec2 dx = dFdx(st) * ratio, dy = dFdy(st) * ratio;
    vec2 at = clamp(dayUV, .0006, .9994);
    vec3 photo = textureGrad(dayMap, at, dx, dy).rgb;
    float edge = min(dayUV.x, 1. - dayUV.x);
    if (edge < .004) {
      vec3 other = textureGrad(dayMap, vec2(1. - at.x, at.y), dx, dy).rgb;
      photo = mix(other, photo, .5 + .5 * smoothstep(-.00264, .004, edge));
    }
    vec3 clear = texture2D(clearMap, st).rgb;
    float day = dayLoaded;

    // 用无云图的色度识别水面，压低海上云带的反差，浅海仍保留原图的青蓝层次。
    float sea = smoothstep(.026, .108, clear.b - clear.r) * (1. - smoothstep(.52, .84, clear.r));
    float blue = smoothstep(.043, .285, photo.b - photo.r);
    float ocean = mix(mix(1., blue, dayLoaded), sea, clearLoaded);
    float cloud = smoothstep(.30, .99, photo.r) * day;
    float shelf = max(0., clear.g - clear.r);
    vec3 water = vec3(.043, .165, .355) + vec3(.082, .29, .38) * clear.b;
    water += vec3(.02, .50, .31) * shelf;
    water += day * (photo - vec3(.16, .37, .58)) * vec3(.20, .32, .37);
    water += cloud * vec3(.065, .055, .04);
    vec3 land = clear * (1.12 - .247 * smoothstep(.61, .997, clear.g)) + vec3(.065, .075, .047);
    land = mix(land, photo, day * mix(1., .61 - cloud * .34, clearLoaded));
    vec3 albedo = mix(land, water, ocean);

    vec3 n = normalize(nView), eye = normalize(toEye);
    float cosine = clamp(dot(n, eye), 0., 1.);
    float sun = max(0., dot(n, normalize(vec3(-.38, .47, 1.))));
    float gloss = pow(max(0., dot(n, normalize(eye + vec3(-.46, .56, .85)))), 50.);
    vec3 color = albedo * (.64 + .27 * cosine + .18 * sun);
    color += vec3(.045, .077, .09) * gloss * ocean;
    color = mix(color, albedo, unfold);
    float limb = 1. - cosine;
    color = mix(color, vec3(.19, .51, .87), haze * .63 * pow(limb, 2.25));
    color += haze * vec3(.25, .36, .39) * pow(limb, 8.);
    vec3 mask = texture2D(coastal, st).rgb;
    float upwelling = dot(mask.rg, regions.xy) * ocean;
    color = mix(color, vec3(1.,.756,.218), .92 * upwelling);
    // 经度切口和球面背面由地球网格裁切。斜纹以屏幕像素定宽，极区或缩小时也不会挤成一片。
    float hatch = 0.;
    if (regions.z>0. && mask.b>0.) {
      float band = mask.b * ocean;
      float d = abs(fract((gl_FragCoord.x-gl_FragCoord.y)/regions.z+.5)-.5);
      float aa = .65/regions.z;
      hatch = band * (1.-smoothstep(.13-aa,.13+aa,d));
      float rim = band * (1.-smoothstep(.235-aa,.235+aa,d));
      color = mix(color, vec3(1.,.85,.89), .21*band+.55*rim);
      color = mix(color, vec3(.85,.075,.39), hatch);
    }
    // 上述色度阈值使用 JPEG 的 sRGB 值，在输出前恢复线性颜色。
    gl_FragColor = sRGBTransferEOTF(vec4(max(color, vec3(0.)), 1.));
    #include <colorspace_fragment>
    // 保留洋流的流向箭头，减淡色带内的蓝色水纹，让分布区保持连续。
    gl_FragColor.a = ocean * (1. - .73 * upwelling) * (1. - .94 * hatch);
  }
`

const skyVertex = /* glsl */ `
  varying vec2 skyUV;
  varying vec3 ray;
  void main() {
    skyUV = vec2(1. - uv.x, uv.y);
    // 星空按全窗口构图，独立于内容区偏移和地球的缩放。
    vec3 view = mat3(modelMatrix) * position;
    float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
    float focal = 1. / tan(radians(45.) * .5);
    vec2 clip = view.xy * vec2(focal / aspect, focal);
    gl_Position = vec4(clip, -view.z, -view.z);
    // 辉光仍按地球相机反投影视线，与地球边缘同步。
    vec2 xy = (clip - view.z * projectionMatrix[2].xy)
      / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
    ray = vec3(xy, view.z) * mat3(viewMatrix);
  }
`

const skyFragment = /* glsl */ `
  // 离屏目标默认关闭色调映射，单独为银河应用与地球运动一致的 ACES 曝光。
  #define toneMappingExposure skyExposure
  #include <tonemapping_pars_fragment>
  #undef toneMappingExposure
  varying vec2 skyUV;
  varying vec3 ray;
  uniform sampler2D galaxy;
  uniform vec2 texelSize;
  uniform float haze, exposure, sharpness;
  void main() {
    vec2 dx = vec2(texelSize.x, 0.), dy = vec2(0., texelSize.y);
    vec3 center = texture2D(galaxy, skyUV).rgb;
    vec3 neighbors = (texture2D(galaxy, skyUV+dx).rgb + texture2D(galaxy, skyUV-dx).rgb
                   + texture2D(galaxy, skyUV+dy).rgb + texture2D(galaxy, skyUV-dy).rgb) * .25;
    vec3 stars = max(center + (center - neighbors) * sharpness, 0.) * exposure;
    vec3 color = sRGBTransferOETF(vec4(ACESFilmicToneMapping(stars), 1.)).rgb;
    if (texelSize.x == 0.) color = vec3(2.,7.,19.) / 255.;
    // 视线到球心的垂距以球半径为单位，不受相机远近或天空球网格密度影响。
    float h = max(0., length(cross(cameraPosition, normalize(ray))) - 1.);
    color += haze * (vec3(.28, .46, .53) * exp(-h * 182.)
                   + vec3(.085, .255, .46) * exp(-h * 42.)
                   + vec3(.018, .063, .139) * exp(-h * 10.));
    gl_FragColor = sRGBTransferEOTF(vec4(color, 1.));
    #include <colorspace_fragment>
    gl_FragColor.a = 0.;
  }
`

export function createPlanet(scene: THREE.Scene, redraw: () => void) {
  const haze = { value: 1 }, unfold = { value: 0 }
  const coastal = { value: coastalMask() }, regions = { value: new THREE.Vector3() }
  const clearLoaded = { value: 0 }, dayLoaded = { value: 0 }
  const clearMap = { value: null as THREE.Texture | null }
  const dayMap = { value: null as THREE.Texture | null }
  const galaxy = { value: null as THREE.Texture | null }
  const texelSize = { value: new THREE.Vector2() }
  const surface = new THREE.Mesh(globeGeometry(), new THREE.ShaderMaterial({
    uniforms: { clearMap, dayMap, coastal, regions, clearLoaded, dayLoaded, unfold, haze },
    vertexShader: surfaceVertex, fragmentShader: surfaceFragment, toneMapped: false,
  }))
  surface.frustumCulled = false
  const sky = new THREE.Mesh(new THREE.SphereGeometry(72, 128, 64), new THREE.ShaderMaterial({
    uniforms: {
      galaxy, haze, texelSize, skyExposure:{value:1.08}, exposure:{value:.105}, sharpness:{value:1.65},
    },
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    vertexShader: skyVertex, fragmentShader: skyFragment,
  }))
  // 地球运动的天空顶点程序仅使用相机旋转。其初始相机在 (0,9.2,22)，指向原点。
  sky.rotation.x = Math.atan2(9.2,22)
  sky.frustumCulled = false
  sky.renderOrder = 1000
  scene.add(surface, sky)

  const loader = new THREE.TextureLoader()
  const small = window.matchMedia('(max-width: 760px)').matches
  let disposed = false
  function load(file: string, width: number, slot: typeof dayMap, flag?: typeof dayLoaded) {
    const url = imageRoot + file + (width ? '?x-oss-process=image/resize,w_' + width + '/quality,q_91' : '')
    return loader.loadAsync(url).then(texture => {
      if (disposed) {
        texture.dispose()
        return false
      }
      texture.wrapS = THREE.RepeatWrapping
      texture.anisotropy = flag ? 4 : 8
      if (slot === galaxy) {
        texture.mapping = THREE.EquirectangularReflectionMapping
        texture.colorSpace = THREE.SRGBColorSpace
        texture.wrapT = THREE.ClampToEdgeWrapping
        texture.generateMipmaps = false
        texture.minFilter = texture.magFilter = THREE.LinearFilter
        const image = texture.image as HTMLImageElement
        texelSize.value.set(1 / (image.naturalWidth || image.width || 6000), 1 / (image.naturalHeight || image.height || 3000))
      }
      slot.value = texture
      if (flag) flag.value = 1
      redraw()
      return true
    }, () => false)
  }
  const earthMaps = [
    load('Material.001_diffuse.jpg', small ? 2048 : 4096, clearMap, clearLoaded),
    load('Material.002_diffuse.jpg', small ? 4096 : 6144, dayMap, dayLoaded),
  ]
  // 日面、无云图任一可用即可开始教学，银河与另一层纹理独立补齐。
  const ready = new Promise<boolean>(resolve => {
    let pending = earthMaps.length
    for (const request of earthMaps) request.then(ok => {
      pending--
      if (ok || !pending) resolve(ok)
    })
  })
  void load('milky-way-6k.jpg', 0, galaxy)

  return {
    ready, surface,
    setRegions(visible: boolean, summer: boolean, hatchPitch: number) {
      regions.value.set(visible ? 1 : 0, visible && summer ? 1 : 0, hatchPitch)
    },
    setFlat(u: number) {
      unfold.value = THREE.MathUtils.clamp(u, 0, 1)
      haze.value = 1 - THREE.MathUtils.smoothstep(u, 0, .2)
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const mesh of [surface, sky]) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      coastal.value.dispose()
      for (const slot of [clearMap, dayMap, galaxy]) {
        slot.value?.dispose()
        slot.value = null
      }
    },
  }
}
