import * as THREE from 'three'
import { hash } from '@/components/common/landform-lab/math'

const lakeVertex = /* glsl */ `
  attribute float bed;
  attribute float shadowLevel;
  varying vec2 point;
  varying vec3 toEye;
  varying float depth;
  varying float level;
  varying float sunlit;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    point = position.xz;
    toEye = cameraPosition - world.xyz;
    depth = world.y - bed;
    level = world.y;
    sunlit = smoothstep(-.85, .75, world.y - shadowLevel);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const lakeFragment = /* glsl */ `
  varying vec2 point;
  varying vec3 toEye;
  varying float depth;
  varying float level;
  varying float sunlit;

  float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise2d(vec2 p) {
    vec2 a = floor(p);
    vec2 t = smoothstep(vec2(0.), vec2(1.), fract(p));
    return mix(mix(hash(a), hash(a + vec2(1., 0.)), t.x),
               mix(hash(a + vec2(0., 1.)), hash(a + 1.), t.x), t.y);
  }

  void main() {
    // 岸线由水面与地形真正相交的位置决定，湖水上涨时不会留下固定的岸线。
    float d = max(depth, 0.);
    vec3 eye = normalize(toEye);
    vec2 p = point;
    float broad = noise2d(.32 * p + .13 * level);
    float gust = noise2d(.76 * p - vec2(.08, .19) * level);
    float offshore = 1. - smoothstep(1.1, 10.2, length(p * vec2(1., 1.12)) + broad - .5);
    float absorption = smoothstep(.35, 5.3, d) * (.49 + .51 * offshore);
    vec3 water = mix(vec3(.24,.85,.76), vec3(.019,.62,.66), smoothstep(.08,1.95,d));
    water = mix(water, vec3(.008,.32,.52), smoothstep(.03,.55,absorption));
    water = mix(water, vec3(.006,.096,.30), smoothstep(.5,1.,absorption));
    water *= (.84 + .19 * broad + .11 * gust) * mix(vec3(.38,.48,.74), vec3(1.), sunlit);

    // 在同一水面上叠加两种尺度的风纹。以湖面高度作相位，拖动进度可复现同一帧。
    vec2 wind = mat2(.962, .273, -.273, .962) * p;
    vec2 wave = wind * vec2(1.1, 6.5) + vec2(gust, broad * 2.6 - level * 1.65);
    float chop = noise2d(wave);
    float fine = noise2d(2.32 * wave + vec2(.21, .81) * level);
    float ripple = .66 * chop + .34 * fine;
    float detail = 1. - smoothstep(.66, 2.1, fwidth(wave.y));
    float grazing = pow(1. - clamp(eye.y, 0., 1.), 3.);
    float shimmer = smoothstep(.59, .74, ripple) * (.3 + .7 * gust);
    float sun = smoothstep(.69, .87, ripple + .08 * (gust - .5));
    float light = smoothstep(-.24, .36, eye.x + .19 * eye.z + .26 * (broad - .5));
    float glints = (.11 * shimmer + .55 * sun * light) * detail * (.13 + .87 * sunlit);
    water += (.3 * grazing + .055 * smoothstep(.56,.79,broad + .17 * chop)) * vec3(.63,.88,1.);
    water = mix(water, vec3(.88,1.,1.), glints);

    // 碎浪随岸坡变化，靠近水边时湖底仍然可见。
    float edge = 1. - smoothstep(.08, .58, d + .32 * (ripple - .5));
    float crest = 1. - smoothstep(.04, .26, abs(d - .92 - .34 * gust - .24 * chop));
    float shore = (.65 * edge + .34 * crest) * smoothstep(.28, .78, .54 * ripple + .46 * gust) * (.2 + .8 * sunlit);
    water = mix(water, vec3(.85, .99, 1.), shore);
    float opacity = mix(.52, .97, smoothstep(0., 2.7, d));
    gl_FragColor = vec4(water, min(1., opacity + glints + .5 * shore));
    #include <colorspace_fragment>
  }
`

export function createLake(height: (x: number, z: number) => number, lakeX: number, lakeZ: number) {
  // 预采样塌陷后的湖底，水位变化只更新模型矩阵，无需重建湖面或纹理。
  const geometry = new THREE.RingGeometry(0, 12, 96, 32)
  geometry.rotateX(-Math.PI / 2)
  const points = geometry.getAttribute('position')
  const bed = new Float32Array(points.count)
  const shadow = new Float32Array(points.count)
  const sun = new THREE.Vector3(-.65, .82, .4).divideScalar(Math.hypot(.65, .4))
  for (let i = 0; i < points.count; ++i) {
    points.setY(i, 0)
    const x = points.getX(i)
    const z = points.getZ(i)
    bed[i] = height(lakeX + x, lakeZ + z)
    // 沿太阳方向求射线与口沿的交点，估计该处水面升到哪一层才会照到阳光。
    const along = x * sun.x + z * sun.z
    const reach = Math.sqrt(Math.max(0, 144 - x*x - z*z + along*along)) - along
    shadow[i] = height(lakeX + x + sun.x * reach, lakeZ + z + sun.z * reach) - sun.y * reach
  }
  geometry.setAttribute('bed', new THREE.BufferAttribute(bed, 1))
  geometry.setAttribute('shadowLevel', new THREE.BufferAttribute(shadow, 1))
  const material = new THREE.ShaderMaterial({
    vertexShader: lakeVertex, fragmentShader: lakeFragment,
    transparent: true, depthWrite: false, toneMapped: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(lakeX, 8.7, lakeZ)
  return mesh
}

// 每粒雨滴与它落水后产生的环纹共用落点和相位，水位变化只需更新两个 uniform。
export function createRain(root:THREE.Group,bed:(x:number,z:number)=>number,cx:number,cz:number){
  const count=1240
  const geometry=new THREE.InstancedBufferGeometry()
  const point=new Float32Array(count*3), variation=new Float32Array(count*3)
  for(let i=0;i<count;i++){
    const a=i*2.39996323,r=12.5*Math.sqrt((i+.5)/count)
    const x=r*Math.cos(a),z=r*Math.sin(a)/1.12
    point.set([x,bed(x,z),z],i*3)
    variation.set([hash(i+321),hash(i+677),hash(i+913)],i*3)
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    -1,0,0,1,0,0,1,1,0,-1,1,0, -1,-1,1,1,-1,1,1,1,1,-1,1,1,
  ],3))
  geometry.setIndex([0,1,2,0,2,3,4,5,6,4,6,7])
  geometry.setAttribute('landing',new THREE.InstancedBufferAttribute(point,3))
  geometry.setAttribute('variation',new THREE.InstancedBufferAttribute(variation,3))
  geometry.instanceCount=count
  const uniforms={progress:{value:0},level:{value:0}}
  const material=new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
    vertexShader:/* glsl */ `
      attribute vec3 landing,variation;
      uniform float progress,level;
      varying vec2 local;
      varying float opacity,impact;
      void main(){
        local=position.xy;
        impact=position.z;
        float life=fract((progress-.49)*(15.+variation.x*6.)+variation.y);
        float wet=smoothstep(.49,.53,progress)*(1.-smoothstep(.94,1.,progress));
        vec3 p=landing;
        if(impact<.5){
          float floorY=max(landing.y,level);
          float rise=(1.-life)*(26.+5.*variation.z-floorY)+position.y*(.55+.74*variation.x);
          p.y=floorY+rise;
          p.x-=rise*(.135+.035*variation.y);
          p.z+=rise*.045;
          opacity=wet*(.5+.43*variation.z)*smoothstep(0.,.085,life);
          vec4 eye=modelViewMatrix*vec4(p,1.);
          eye.x+=position.x*(.026+.027*variation.z);
          gl_Position=projectionMatrix*eye;
        }else{
          float t=min(1.,life*3.7);
          float radius=.024+(.25+.24*variation.z)*t;
          p.xz+=local*radius;
          p.y=level+.002;
          opacity=wet*(1.-t*t)*smoothstep(.0,.18,level-landing.y);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }
      }
    `,
    fragmentShader:/* glsl */ `
      varying vec2 local;
      varying float opacity,impact;
      void main(){
        float alpha=opacity;
        vec3 color=vec3(.71,.93,1.);
        if(impact<.5){
          alpha*=(1.-abs(local.x))*(1.-local.y*local.y);
          color=mix(vec3(.86,.98,1.),vec3(.32,.74,1.),local.y);
        }else{
          float r=length(local);
          float aa=min(.15,fwidth(r));
          float ring=1.-smoothstep(.023,.14+aa,abs(r-.81));
          alpha*=.86*ring+.39*(1.-smoothstep(.025,.12+aa,abs(r-.48)));
        }
        if(alpha<.01)discard;
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }
    `,
  })
  material.forceSinglePass=true
  const rain=new THREE.Mesh(geometry,material)
  rain.position.set(cx,0,cz)
  rain.renderOrder=3
  rain.frustumCulled=false
  rain.visible=false
  root.add(rain)
  return (progress:number,level:number)=>{
    rain.visible=progress>.49&&progress<1
    uniforms.progress.value=progress
    uniforms.level.value=level
  }
}
