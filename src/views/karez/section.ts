import * as T from 'three'
import { surface } from './surfaces'
import type { WaterState, XYZ } from '@/components/common/landform-lab/water-types'
import { Drawing, mix, shade, lerp, generator } from './drawing'
import { inlet, outlet, gradient, waterLevel } from './hydraulics'
import { left, right, radius, wells, ground, roofGround, bottom, profileTop } from './terrain'

// 地层只绘在切面，竖井、洞顶、洞壁和渠底都是有深度的开口。
// 饱水砂砾石与其上的非饱和层共用颗粒纹理，水位线变化时不改地层位置。
export function strata(excavating = false) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    defines: excavating ? { EXCAVATING: 1 } : {},
    uniforms: { floors: { value:new Float32Array(7) }, face: {value:24}, level: { value: 5 }, highlight: { value: 1 } },
    vertexShader: `
      varying vec2 xy;
      void main() {
        xy = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform float level, highlight;
      #ifdef EXCAVATING
        uniform float floors[7], face;
      #endif
      varying vec2 xy;
      float rnd(vec2 a){
        vec3 p = fract(a.xyx*vec3(.1031,.11369,.13787));
        p += dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z);
      }
      float valueNoise(vec2 v){
        vec2 f=fract(v),i=floor(v);
        f=f*f*(3.-2.*f);
        return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),
                   mix(rnd(i+vec2(0,1)),rnd(i+1.),f.x),f.y);
      }
      float gravel(vec2 p, float w){
        vec2 c=floor(p),f=fract(p)-.5;
        float r=rnd(c+124.), l=rnd(c-10.);
        f+=vec2(.32*(l-.5),.37*(rnd(c+4.)-.5));
        float d=length(f*vec2(1.,1.22))-.31*r-.075;
        return (1.-smoothstep(-w,w,d)) * (l-.42+f.y*.65);
      }
      void main(){
        float x=xy.x, y=xy.y;
        #ifdef EXCAVATING
          int i=int(clamp(floor((x+40.)/8.),0.,6.));
          float shaft=-36.+float(i)*8.;
          float base=(24.-max(-36.,x))*.05;
          if (abs(x-shaft)<.98 && y>max(base,floors[i])) discard;
          if (x<24. && x>face && y>=base && y<base+2.49) discard;
        #endif
        float w=max(length(fwidth(xy)),.02);
        float n=valueNoise(xy*vec2(.26,.75));
        float fine=valueNoise(xy*vec2(2.,4.))-.5;
        float sand=valueNoise(xy*14.)-.5;
        float grade=1.23+.293*max(0.,24.-x)-.041*max(0.,x-24.);
        float bedrock=-10.8+.086*max(0.,19.-x)+.42*sin(.21*x)+.27*n;
        float top=grade-.37*n-.085*fine;
        float height=level-(level+4.)*clamp((x+36.)/60.,0.,1.)
                   +.18*max(0.,-36.-x)-.045*max(0.,x-24.);
        float band=y+.125*x+.26*sin(.34*x)+.3*n;
        float swash=valueNoise(vec2(.11*x,band*1.6))-.5;
        float ribbon=valueNoise(vec2(x*.45,band*5.))-.5;
        float noise=.09*fine+.072*sand+.12*swash+.08*ribbon;
        float rocks=.22*gravel(xy*vec2(1.22,1.8)+.065*n, w*1.05)
                   +.107*gravel(xy*vec2(3.1,4.3), w*2.);
        float wet=1.-smoothstep(-.54*w,.54*w,y-height);
        vec3 saturated=mix(vec3(.43,.45,.42),vec3(.26,.62,.67),highlight);
        vec3 dry=mix(vec3(.69,.454,.296),vec3(.84,.633,.42),.33+.38*n);
        vec3 gravelBed=mix(dry,saturated,wet)+rocks+noise;
        vec3 clay=vec3(.405,.343,.335)+noise*.55+swash*.09
                 +.032*sin((y-bedrock)*6.3)+.07*smoothstep(-.25,-.02,y-bedrock);
        vec3 color=mix(clay,gravelBed,smoothstep(-w*.5,w*.5,y-bedrock));
        vec3 crust=mix(vec3(.75,.486,.262),vec3(.87,.641,.37),smoothstep(-1.88,0.,y-top))
                  +rocks*.3+noise;
        color=mix(color,crust,smoothstep(-1.86,-1.58,y-top));
        color=mix(color,vec3(.97,.772,.493)+noise*.52,smoothstep(-.28,-.18,y-top));
        float line=1.-smoothstep(.04,.09+w*.67,abs(y-height));
        color=mix(color,vec3(.65,.958,.993),line*highlight);
        color*=.8+.2*smoothstep(-15.,-13.95,y);
        gl_FragColor=vec4(sRGBTransferEOTF(vec4(clamp(color,0.,1.),1.)).rgb,1.);
        #include <colorspace_fragment>
      }
    `,
  })
}
const end = inlet - radius
const arch = (z: number) => 1.31 + 1.18 * Math.sqrt(Math.max(0, 1 - (z / 1.35) ** 2))
export const ceiling = arch(0)
function sectionFace(parent: T.Group, material: T.Material, wild: T.Group) {
  let d = new Drawing()
  const wall = (x0: number, x1: number, kind: 'full' | 'below' | 'above') => {
    const n = Math.ceil((x1 - x0) * 4)
    const low = kind === 'above' ? ceiling : bottom
    const rise = (x: number) => kind === 'full' ? 0 : outlet - Math.max(inlet, x)
    const high = (x: number) => kind === 'below' ? 0 : (x0===outlet ? ground(x,0) : profileTop(x,x1===right && x0===left))
    for (let i = 0; i < n; i++) {
      const a = lerp(x0, x1, i/n), b = lerp(x0, x1, (i+1)/n)
      const upper = kind === 'below', lower = kind === 'above'
      d.quad([a,low,0], [b,low,0], [b,high(b),0], [a,high(a),0],
        '#ffffff', '#ffffff', '#ffffff', '#ffffff',
        lower ? rise(a) : 0, lower ? rise(b) : 0, upper ? rise(b) : 0, upper ? rise(a) : 0)
    }
  }
  wall(left,right,'full')
  d.mesh(wild,material)
  d = new Drawing()
  wall(left, inlet-1, 'full')
  wall(inlet-1, end, 'full')
  wall(end, inlet, 'below')
  wall(inlet, outlet, 'below')
  for (let i = 0; i < wells.length; i++) {
    wall(wells[i]! + radius, i + 1 < wells.length ? wells[i+1]! - radius : outlet, 'above')
  }
  wall(outlet, right, 'full')
  return d.adjustable(parent, material)
}
// 出水口一圈护砌。洞内侧严格跟随拱面断面和明渠宽度。
function portal(d: Drawing, side: number) {
  const random = generator(41)
  const block = (a: XYZ,b: XYZ,c: XYZ,e: XYZ) => {
    const lift = .12 + random() * .062
    const front = (p: XYZ): XYZ => [outlet+lift,p[1],p[2]]
    const color = mix('#9b7053','#ebc291',random())
    d.quad(front(a),front(b),front(c),front(e),color)
    for (const [p,q] of [[a,b],[b,c],[c,e],[e,a]] as const) {
      d.quad(p,q,front(q),front(p),shade(color,.57))
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = (i+.026)*Math.PI/20, b = (i+.974)*Math.PI/20
    const arc = (angle: number, amount: number): XYZ =>
      [outlet,1.31+(1.18+amount)*Math.sin(angle),side*(1.35+amount)*Math.cos(angle)]
    block(arc(a,0),arc(b,0),arc(b,.35),arc(a,.35))
  }
  for (let i=0;i<4;i++) {
    const a = 1.31*i/4, b = 1.31*(i+.962)/4
    block([outlet,a,side*1.35],[outlet,b,side*1.35],[outlet,b,side*1.7],[outlet,a,side*1.7])
  }
}
function bore(d: Drawing, side: number) {
  const random = generator(5467)
  // 每一列开挖至真正的圆形井筒边缘，洞顶的收口与同一列井壁共边。
  const angles = Array.from({ length: 25 }, (_, i) => Math.PI * i / 24)
  const columns: { x: number; z: number; top: number }[] = []
  for (let i = 0; i < wells.length; i++) {
    const well = wells[i]!
    for (const theta of angles) {
      const x = well - radius * Math.cos(theta), z = radius * Math.sin(theta) * side
      columns.push({ x, z, top: ground(x,z) })
    }
    const next = i + 1 < wells.length ? wells[i+1]! - radius : outlet
    for (let j = 1; j < 12; j++) columns.push({ x: lerp(well + radius, next, j/12), z: 0, top: 0 })
  }
  columns.push({ x: outlet, z: 0, top: 0 })
  let prior: XYZ[] = [], tint: T.Color[] = []
  let last = 0, previousTop = 0
  for (const { x, z, top } of columns) {
    const column: XYZ[] = [[x,0,0],[x,0,1.35*side],[x,.29,1.35*side],[x,1.31,1.35*side]]
    const colors = ['#a0633b','#482e22','#503020','#361f17'].map(c => new T.Color(c))
    const delta = outlet - Math.max(inlet, x)
    for (let j = 1; j <= 10; j++) {
      const v = 1.35 * side * Math.cos(j/10 * Math.acos(Math.abs(z)/1.35))
      column.push([x, arch(v), v])
      colors.push(mix('#342016','#986640', (j/10) ** 2))
    }
    if (prior.length) for (let i = 0; i < column.length - 1; i++) {
      const f = .84 + .24 * random()
      d.quad(prior[i]!, column[i]!, column[i+1]!, prior[i+1]!,
        shade(tint[i]!,f),shade(colors[i]!,f),shade(colors[i+1]!,f),shade(tint[i+1]!,f),
        last,delta,delta,last)
    }
    if (top && previousTop) {
      const p = prior[prior.length-1]!, q = column[column.length-1]!
      const steps = 20
      const wall = (p: XYZ, high: number, t: number): XYZ => [p[0], lerp(p[1],high,t), p[2]]
      const brick = (p: XYZ, t: number) => shade(mix('#40271b','#a5683b',t*t),
          (1.34 - .78 * Math.abs(p[2])) * (.86 + random() * .33))
      for (let j = 0; j < steps; j++) {
        const a = j/steps, b = (j+1)/steps
        d.quad(wall(p,previousTop,a),wall(q,top,a),wall(q,top,b),wall(p,previousTop,b),
          brick(p,a),brick(q,a),brick(q,b),brick(p,b),
          last*(1-a),delta*(1-a),delta*(1-b),last*(1-b))
      }
    }
    if (!prior.length) {
      // 母井上游端封头
      for (let i = 1; i < column.length - 1; i++) {
        d.tri(column[0]!,column[i]!,column[i+1]!,'#492e20','#492e20','#492e20',delta,delta,delta)
      }
    }
    if (x === outlet) {
      // 出水口上面的覆土
      for (let j = 3; j < column.length - 1; j++) {
        const a = column[j]!, b = column[j+1]!
        d.quad(a,b,[x,roofGround(x,b[2]),b[2]],[x,roofGround(x,a[2]),a[2]],
          '#885033','#945c36','#d79f64','#dba364')
      }
      for (let i = 0; i < 9; i++) {
        const a = side * (i===0 ? 1.35 : 1.25 + i * .25), b = side * (1.5 + i * .25)
        d.quad([x,ground(x,a),a],[x,ground(x,b),b],
          [x,roofGround(x,b),b],[x,roofGround(x,a),a],'#854e30','#a96339','#d59b59','#e1ac6a')
      }
    }
    previousTop = top
    prior = column
    tint = colors
    last = delta
  }
}

export function section(parent: T.Group, cover: T.Group, wild: T.Group) {
  const material = strata()
  const finalFace = new T.Group()
  parent.add(finalFace)
  const face = sectionFace(finalFace, material,wild)
  const rear = new Drawing(), near = new Drawing()
  bore(rear, -1)
  bore(near, 1)
  portal(rear,-1)
  portal(near,1)
  const rock = surface('tunnel')
  const main = rear.adjustable(parent,rock), lip = near.adjustable(cover,rock)
  let prev = -1
  return (s: WaterState) => {
    finalFace.visible = s.excavation===undefined || s.excavation>=.89
    rock.uniforms.extent!.value = (s.excavation ?? 1)<.6 ? 16.8 : 100
    material.uniforms.level!.value = waterLevel(s.source)
    material.uniforms.highlight!.value = Number(s.detail)
    if (prev === s.condition) return
    prev = s.condition
    const slope = gradient(prev)
    face(slope)
    main(slope)
    lip(slope)
  }
}
