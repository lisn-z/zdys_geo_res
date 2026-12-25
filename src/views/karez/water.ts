import * as T from 'three'
import type { WaterState, XYZ } from '@/components/common/landform-lab/water-types'
import { Drawing, ease, generator, lerp, phase } from './drawing'
import { heading, waterFront } from './dig-plan'
import { tracing } from './journey'
import { bed, flow, streamDepth, gradient, inlet, outlet, waterTable, collectionLength, seepageCount, seepageX, seepageY } from './hydraulics'
import { radius, right, streamX, meltSurface, openBed, canalZ, ground, bank, back } from './terrain'

function ripples() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: { range:{value:new T.Vector2(-100,100)},timer: { value: 0 }, travel:{value:0}, reveal: { value: 1 } },
    vertexShader: `
      varying vec3 point, tint;
      void main(){
        point=position;
        tint=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 point, tint;
      uniform float timer, travel, reveal;
      uniform vec2 range;
      void main(){
        // 支渠向田间折转，通水前沿和水纹都按分岔后的里程推进。
        float branch=(1.-smoothstep(1.,1.5,abs(point.x-57.75)))
                    *smoothstep(.55,1.25,-point.z-6.);
        float distanceAlong=mix(point.x,57.75-point.z-6.,branch);
        if (point.x> -38. && (point.x<range.x || distanceAlong>range.y)) discard;
        float mountain = point.x < -38. ? 1. : 0.;
        // 沿山涧或明渠中心线展开，弯道两岸的纹理与主流共用下游方向。
        float axis=-44.+.5*point.z+.74*sin(.95*point.z)+.23*sin(2.1*point.z);
        vec2 loc=mountain>.5?vec2(point.z-timer*.47,point.x-axis):
          vec2(point.x-travel*.10,point.z+6.*smoothstep(29.,39.,point.x));
        // 涝坝下游的支渠向负 Z 引水，纹理也在岔口转向田间。
        if(branch>0.){
          vec2 side=vec2(57.75-point.z-6.-travel*.10,point.x-57.75);
          loc=mix(loc,side,branch);
        }
        float r = sin(loc.x*2.9+sin(1.7*loc.y));
        float s = cos(loc.y*2.06+sin(loc.x*3.));
        vec2 uv = loc + vec2(.23*s,.12*r);
        float a=sin(uv.x*5.8+uv.y*12.7+sin(uv.y*2.9));
        float b=sin(uv.x*3.6+uv.y*21.1+sin(uv.x*2.3));
        float c=sin(uv.x*1.22-uv.y*7.16);
        float nearDetail=1.-smoothstep(.11,.67,length(fwidth(loc)));
        float glint=smoothstep(1.2,1.96,a+b+.35*c)*(.25+mountain*.35)*nearDetail;
        float light=1.+nearDetail*(.091*a+.077*b+.083*c)+.077*r+.08*s;
        vec3 col = mix(tint,vec3(.2,.524,.62),.083)*light;
        gl_FragColor=vec4(mix(col,vec3(.84,1.,1.),glint),reveal);
        #include <colorspace_fragment>
      }`,
  })
}

function mountainRunoff(target: T.Group, mat: T.Material) {
  const d = new Drawing()
  for (let i = 0; i < 38; i++) {
    const z = -19 + i * .5
    const p = (z: number, k: number): XYZ =>
      [streamX(z) + k * (1.08 + .16 * Math.sin(z)) * (.14+.86*ease(-19,-16,z)), meltSurface(z), z]
    for (const side of [-1,1]) {
      d.quad(p(z,0),p(z+.5,0),p(z+.5,side),p(z,side),'#4dbed0','#4dbed0','#dcf7ff','#dcf7ff')
    }
  }
  d.mesh(target, mat)
}

function waterway(parent: T.Group, mat: T.Material, side: number) {
  const d = new Drawing()
  for (let x = outlet; x < right; x += .25) {
    const a = openBed(x), b = openBed(x+.25)
    const edge = side < 0 ? back : 4
    for (let z = 0; Math.abs(z) < Math.abs(edge); z += .5 * side) {
      if (bank(x,z) > 2.05) continue
      const p = (x: number, y: number, z: number): XYZ =>
        [x,y-.034*Math.max(0,-6-z)*ease(54,57,x)*ease(61,58,x),z]
      const c = (x: number,z: number) => new T.Color('#175d7c').lerp(new T.Color('#43c9ba'),
        ease(-3.25,.35,bank(x,z)))
      const k = z + .5 * side
      d.quad(p(x,a,z), p(x+.25,b,z), p(x+.25,b,k), p(x,a,k), c(x,z),c(x+.25,z),c(x+.25,k),c(x,k))

    }
  }
  const surface = d.mesh(parent, mat)
  const edge = new Drawing()
  if (side < 0) {
    for (let z = -9; z < -3; z += .25) {
      const y = openBed(right)
      edge.quad([right-.003,y,z],[right-.003,y,z+.25],[right-.003,y,z+.25],[right-.003,y,z],
        '#137f9f','#137f9f','#70f5ea','#70f5ea',0,0,1,1)
    }
    // 天然岸坡挡住水面以下的侧壁，避免弯道偏离截面后还看见水。
    for (let x = outlet; x < 34; x += .25) {
      const a = openBed(x), b = openBed(x+.25)
      edge.quad([x,a,-.003],[x+.25,b,-.003],[x+.25,b,-.003],[x,a,-.003],
        '#137f9f','#137f9f','#70f5ea','#70f5ea',0,0,1,1)
    }
  }
  const updateEdge = side < 0 ? edge.adjustable(parent,mat) : undefined
  return (height: number) => {
    surface.position.y = height
    updateEdge?.(height)
  }
}

function underground(parent: T.Group, mat: T.Material, side: number) {
  const d = new Drawing(), curtain = new Drawing()
  const start = inlet - radius
  // 水面纵坡始终和渠底一致，母井端的半径范围按井底高度处理。
  for (const [a,b] of [[start,inlet],[inlet,outlet]] as const) {
    const k = outlet - Math.max(inlet,a), l = outlet - b
    d.quad([a,0,0],[b,0,0],[b,0,side*1.35],[a,0,side*1.35],
      '#84ede5','#7ce9de','#0385ad','#21899e',k,l,l,k)
    if (side < 0) {
      curtain.quad([a,0,0],[b,0,0],[b,1,0],[a,1,0],'#0177a6','#017daa','#50e2f6','#50e2f6',k,l,l,k)
    }
  }
  const water = new T.Group()
  parent.add(water)
  const incline = d.adjustable(water, mat)
  const edge = new T.Group()
  parent.add(edge)
  const face = side < 0 ? curtain.adjustable(edge,mat) : undefined
  return (slope: number, depth: number) => {
    water.position.y = depth
    incline(slope)
    if (face && depth > 0) {
      // 母井底部的半径范围与水面一样水平，避免剖面水线高出水面。
      edge.scale.y = depth
      face(slope/depth)
    }
  }
}

function arrows(parent: T.Group, n: number, color: string) {
  const p = new T.Shape()
  p.moveTo(-.86,.078)
  p.lineTo(.16,.078)
  p.lineTo(.04,.245)
  p.lineTo(.81,0)
  p.lineTo(.04,-.245)
  p.lineTo(.16,-.078)
  p.lineTo(-.86,-.078)
  const mesh = new T.InstancedMesh(new T.ShapeGeometry(p), new T.MeshBasicMaterial({color,side:T.DoubleSide}), n)
  mesh.frustumCulled = false
  parent.add(mesh)
  const point = new T.Object3D()
  return {
    mesh,
    place(i: number, x: number, y: number, z: number, angle: number, size: number, flat = false) {
      point.position.set(x,y,z)
      point.rotation.set(0,0,angle)
      if (flat) point.rotation.set(-Math.PI/2,0,angle)
      point.scale.setScalar(size)
      point.updateMatrix()
      if (flat) {
        // 明渠有纵坡。以箭头中心为基点，两个平面基向量都沿局部水面倾斜。
        const m = point.matrix.elements
        const slope = (openBed(x+1) - openBed(x-1)) * .5
        m[1] = m[0]*slope
        m[5] = m[4]*slope
      }
      mesh.setMatrixAt(i, point.matrix)
    },
  }
}

export function waterways(parent: T.Group, cover: T.Group) {
  const mat = ripples()
  mountainRunoff(parent, mat)
  const wet = new T.Group(), nearWet = new T.Group()
  parent.add(wet)
  cover.add(nearWet)
  const cut = underground(wet,mat,-1), hidden = underground(nearWet,mat,1)
  const main = waterway(wet,mat,-1), near = waterway(nearWet,mat,1)
  const intake = arrows(wet,9,'#fffcde')
  const reach = arrows(wet,6,'#f8ffff')
  const recharge = arrows(parent,15,'#9af4ff')
  recharge.mesh.name = '山前入渗补给'
  const seepage = arrows(wet,10,'#ddfffc')
  const random = generator(327)
  const sparkles = new T.InstancedMesh(new T.OctahedronGeometry(1),
      new T.MeshBasicMaterial({color:'#c3fffc'}), 74)
  sparkles.frustumCulled = false
  wet.add(sparkles)
  const positions = Array.from({length:sparkles.count},() => [random(),random(),random()] as const)
  const dot = new T.Object3D()
  let key = -1, height = .8, water = 0, length = 0, travel = 0
  return (s: WaterState, time: number, exposed: number, dt:number) => {
    const progress=s.excavation??1
    const left=heading(progress)
    const rightEdge=waterFront(progress)
    mat.uniforms.range!.value.set(progress===1?-100:left,progress===1?100:rightEdge)
    mat.uniforms.timer!.value = time
    // 山前入渗独立于人工渠道。无工程和暗渠断流时，天然地下水仍能得到补给。
    if (!s.built || progress <= .8) {
      wet.visible = nearWet.visible = false
      key = -1
    } else if (s.source*3+s.condition !== key) {
      key = s.source*3+s.condition
      const model = flow(s.source,s.condition)
      water = model.water
      length = collectionLength(model.head)
      height = streamDepth(water)
      wet.visible = nearWet.visible = water > 0
      cut(gradient(s.condition),height)
      hidden(gradient(s.condition),height)
      main(height)
      near(height)
    }
    // 进度控制施工断面和通水范围，渠中流动只按当前流速累计位移。
    if(s.motion && wet.visible)travel+=dt*(2.35+.047*water)
    mat.uniforms.travel!.value=travel
    // 导览只追踪这一滴水，避免前方的常驻箭头和光点先行抵达。
    const following = tracing(s)
    reach.mesh.visible = sparkles.visible = !following
    intake.mesh.visible = !following && exposed > 0
    recharge.mesh.visible = progress > .8 && !following && exposed > 0 && s.detail
    seepage.mesh.visible = wet.visible && recharge.mesh.visible
    if (following) return
    if (recharge.mesh.visible) {
      // 补给发生在山前扇面和透水砂砾内，始终与竖井错开。
      for (let i = 0; i < 15; i++) {
        const j = i % 3, p = phase(time*.202 + Math.floor(i/3)*.2 + j*.107)
        const x = -46.1 + j * 1.75 + 2.7*p + .32 * Math.sin(p * 6 + j)
        const y = lerp(ground(-44,0)-.4,waterTable(x,s.source)-.93,p)
        const angle = Math.atan2(waterTable(x,s.source)-ground(-44,0), 2.7+1.92*Math.cos(p*6+j))
        recharge.place(i,x,y,.05,angle,exposed*1.05*ease(0,.14,p)*ease(1,.86,p))
      }
      recharge.mesh.instanceMatrix.needsUpdate = true
    }
    if (!wet.visible) return
    // 只在天然水位高于渠底的那一段画入流，箭头止于底板，没有竖井落水。
    if (seepage.mesh.visible) {
      seepage.mesh.count = seepageCount(length)
      const angle = Math.atan2(2.35 - 1.22*gradient(s.condition),1.22)
      for (let i = 0; i < seepage.mesh.count; i++) {
        const p = phase(time*.45+i*.271)
        const x = seepageX(length,i,p), y = seepageY(x,s.condition,p)
        seepage.place(i,x,y,.034,angle,ease(left,left+1.6,x)*exposed*.91*ease(0,.19,p)*ease(1,.83,p))
      }
      seepage.mesh.instanceMatrix.needsUpdate = true
    }
    for (let i = 0; i < 9; i++) {
      const p = phase(i/9 + travel/(outlet-inlet)), x = lerp(inlet,outlet,p)
      intake.place(i,x,bed(x,s.condition)+height*.54,.045,-Math.atan(gradient(s.condition)),
        ease(left,left+1,x)*ease(rightEdge,rightEdge-1,x)*exposed*Math.min(1.23,height*1.8)*ease(0,.04,p)*ease(1,.96,p))
    }
    intake.mesh.instanceMatrix.needsUpdate = true
    for (let i = 0; i < 6; i++) {
      const p = phase(i/6 + travel/(right-outlet)), x = lerp(outlet,right,p)
      const dz = canalZ(x+.5)-canalZ(x-.5)
      reach.place(i,x,openBed(x)+height+.032,canalZ(x)-.27,-Math.atan(dz),
        ease(rightEdge,rightEdge-1,x)*(1-.62*ease(36,40,x)*ease(48,44,x))*ease(0,.035,p)*ease(1,.95,p),true)
    }
    reach.mesh.instanceMatrix.needsUpdate = true
    positions.forEach(([a,b,c],i) => {
      const p = phase(a+travel/(right-outlet))
      const x = lerp(outlet,right,p), fac = ease(rightEdge,rightEdge-1,x)*ease(0,.025,p) * ease(1,.98,p)
      dot.position.set(x, openBed(x)+height+.013, canalZ(x)-(.04+.8*b)*(1-.5*ease(39,48,x)))
      dot.scale.set((.11+c*.31)*fac,.018,.047*fac)
      dot.rotation.y = -Math.atan(canalZ(x+.5)-canalZ(x-.5))
      dot.updateMatrix()
      sparkles.setMatrixAt(i,dot.matrix)
    })
    sparkles.instanceMatrix.needsUpdate = true
  }
}
