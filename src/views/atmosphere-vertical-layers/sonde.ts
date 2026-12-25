import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Point = [number, number, number]

/** 升空中的乳胶探空气球。伞衣此时收拢，悬线缩短、仪器适当放大以便同屏观察。 */
export function createSonde(): THREE.Group {
  const group = new THREE.Group()
  group.name = '探空气球与无线电探空仪'
  const fade = { value: 1 }
  group.userData.fade = fade
  const parts: THREE.BufferGeometry[] = []
  const ivory = 0xf9faf4, cord = 0x47586b, metal = 0x92a8b9
  function part(geometry: THREE.BufferGeometry, hex: number, latex = false) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    if (g !== geometry) geometry.dispose()
    const tint = new THREE.Color(hex)
    const colors = new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 4), 4)
    for (let i = 0; i < colors.count; i++) colors.setXYZW(i, tint.r, tint.g, tint.b, +latex)
    g.setAttribute('tint', colors)
    parts.push(g)
  }
  function line(a: Point, b: Point, radius = .007, hex = cord) {
    const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p)
    const center = p.addScaledVector(d, .5)
    part(new THREE.CylinderGeometry(radius, radius, d.length(), 8)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
      .translate(center.x, center.y, center.z), hex)
  }

  // 球身保持近球形，只在下端牵引受力处收颈。末端两道扎绳紧贴乳胶翻边。
  const profile = new THREE.SplineCurve([
    [.031, -.124], [.048, -.115], [.041, -.09], [.037, -.059],
    [.053, -.022], [.093, .01], [.16, .034], [.248, .059], [.34, .092],
  ].map(([r,y]) => new THREE.Vector2(r,y))).getPoints(18)
  const start = Math.asin(.34 / .93)
  for (let i = 1; i <= 42; i++) {
    const angle = start + (Math.PI - start) * i / 42
    profile.push(new THREE.Vector2(.93 * Math.sin(angle), .97 - .944 * Math.cos(angle)))
  }
  part(new THREE.LatheGeometry(profile, 64), 0xfff4d9, true)
  for (const y of [-.089, -.068]) part(new THREE.TorusGeometry(.041, .009, 6, 20)
    .rotateX(Math.PI / 2).translate(0, y, 0), 0xb78445)
  line([0,-.09,0],[0,-.49,0])

  // 细绳两端接于伞衣束口，沿周向做不规则褶皱，避免把收起的降落伞画成倒扣锥体。
  const silk = new THREE.LatheGeometry([
    [0,-.762],[.021,-.758],[.024,-.735],[.047,-.715],[.065,-.69],
    [.058,-.61],[.052,-.55],[.037,-.505],[.016,-.482],[0,-.472],
  ].map(([r,y]) => new THREE.Vector2(r,y)), 48)
  const xyz = silk.getAttribute('position')
  for (let i = 0; i < xyz.count; i++) {
    const x = xyz.getX(i), y = xyz.getY(i), z = xyz.getZ(i)
    const a = Math.atan2(x,z) + y * 1.2
    const f = 1 + .14 * Math.sin(8*a) + .09 * Math.cos(5*a)
    xyz.setXYZ(i, x*f, y, z*f)
  }
  silk.computeVertexNormals()
  part(silk, 0xf3652b)
  line([0,-.736,0],[0,-.752,0],.026,ivory)
  line([0,-.754,0],[0,-1.54,0])

  // 轻质保温壳、悬挂耳、通风孔、斜伸的温湿度探头以及下垂的发射天线。
  for (const x of [-.066,.066]) line([0,-1.533,0],[x,-1.641,0],.0055)
  part(new RoundedBoxGeometry(.196,.294,.127,2,.021).translate(0,-1.78,0), ivory)
  part(new RoundedBoxGeometry(.198,.056,.129,1,.012).translate(0,-1.858,0), 0xf6ad37)
  for (let i = 0; i < 3; i++)
    part(new THREE.BoxGeometry(.102,.009,.004).translate(0,-1.69-i*.023,.064), cord)
  part(new THREE.BoxGeometry(.029,.013,.004).translate(-.051,-1.788,.064), 0x1578ac)
  line([-.086,-1.695,0],[-.193,-1.46,0],.011,metal)
  line([-.19,-1.47,0],[-.205,-1.438,0],.014,0xe7aa43)
  line([.042,-1.916,0],[.046,-2.298,0],.006)

  // 与相机同一坐标系中的柔光和天空反射。乳胶向光面透亮，边缘光程更长。
  const material = new THREE.ShaderMaterial({
    transparent: true, toneMapped: false, uniforms: { fade },
    vertexShader: `
      attribute vec4 tint;
      varying vec4 paint;
      varying vec3 n, eye;
      void main(){
        vec4 p = modelViewMatrix * vec4(position,1.);
        paint = tint;
        n = normalMatrix * normal;
        eye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec4 paint;
      varying vec3 n, eye;
      uniform float fade;
      void main(){
        vec3 N = normalize(n), V = normalize(eye), L = normalize(vec3(-.61,.77,.27));
        float light = dot(N,L), edge = 1. - max(0.,dot(N,V));
        float shine = max(0.,dot(N,normalize(V+L)));
        vec3 c = paint.rgb * (vec3(.37,.47,.61) + vec3(.89,.78,.6) * max(0., light));
        float alpha = fade;
        if(paint.a > .5){
          float diffuse = smoothstep(-.94,1.,light);
          c = mix(vec3(.415,.54,.67),paint.rgb * 1.12,diffuse);
          c += vec3(.12,.19,.22) * edge * edge + .14 * pow(shine,21.);
          alpha *= .85 + .14 * edge;
        }
        gl_FragColor = vec4(c,alpha);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(mergeGeometries(parts), material)
  for (const part of parts) part.dispose()
  mesh.renderOrder = 12
  group.add(mesh)
  return group
}
