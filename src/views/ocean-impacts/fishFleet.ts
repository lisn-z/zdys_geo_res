// 课件自含的程序建模资源，采用与洋流分布图一致的船体与岸线尺度。
import * as THREE from 'three'
import { Paint } from './fishPaint'

type V = THREE.Vector3
const { sin, cos, PI } = Math
const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const sides = [-1, 1]
const cream = 0xfff4d9, blue = 0x13354b, iron = 0x273845, wood = 0xb17144, brass = 0xf7ac35

// 近海围网渔船。负 x 为艏，后甲板留作理网区。所有细节烘入同一份顶点色网格。
export function trawler(stripe: number, roof: number, cabin: number, cap: number): THREE.Group {
  const art = new Paint()
  function rod(a: V, b: V, r: number, color: number, n = 5, end = r) {
    const dir = b.clone().sub(a).normalize()
    const u = dir.clone().cross(Math.abs(dir.y) < .9 ? p(0,1,0) : p(1,0,0)).normalize()
    const v = dir.clone().cross(u)
    let lo = a.clone().addScaledVector(u,r), hi = b.clone().addScaledVector(u,end)
    for (let j = 1; j <= n; j++) {
      const t = j * 2 * PI / n
      const off = u.clone().multiplyScalar(cos(t)).addScaledVector(v,sin(t))
      const c = a.clone().addScaledVector(off,r), d = b.clone().addScaledVector(off,end)
      art.quad(lo,hi,d,c,color,1.02 + .26 * off.y)
      if (n >= 6) {
        art.face(a,lo,c,color,.8)
        art.face(b,d,hi,color,1.12)
      }
      lo = c
      hi = d
    }
  }
  function cable(a: V, b: V, sag = .02, r = .003, color = iron) {
    let prev = a
    for (let i = 1; i <= 5; i++) {
      const t = i/5
      const next = a.clone().lerp(b,t)
      next.y -= 4*sag*t*(1-t)
      rod(prev,next,r,color,3)
      prev = next
    }
  }
  function ring(center: V, radius: number, tube: number, color: number, trim = false, yaw = 0) {
    const point = (i: number, j: number) => {
      const t = i*PI/10, u = j*PI/3, d = radius + tube*cos(u)
      return p(d*cos(t),d*sin(t),tube*sin(u)).applyAxisAngle(p(0,1,0),yaw).add(center)
    }
    for (let i = 0; i < 20; i++) for (let j = 0; j < 6; j++) {
      const tone = trim && i%5 === 0 ? cream : color
      art.quad(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),tone,1+.24*sin(i*PI/10))
    }
  }

  // 艏部外飘、艉部平截，舷弧从艏楼向低矮的后舷平滑过渡。水线与防污漆保持水平。
  const half = (t: number) => .308 - .301 * Math.pow(Math.max(0,1-t/.44),2.5)
    - .093 * Math.pow(t,7)
  const top = (t: number) => .205 + .149 * Math.pow(1-t,5) + .027*t**7
  const xAt = (t: number) => -.83 + 1.62*t
  const edge = (t: number, sign: number) => p(xAt(t),top(t),sign*half(t))
  function frame(t: number, s: number) {
    const z = half(t)*s, x = xAt(t), y = top(t)
    const rake = .17*(1-t)**4 - .046*t**5
    return [
      p(x+rake,-.102,0), p(x+.86*rake,-.082,z*.57), p(x+.63*rake,-.028,z*.82),
      p(x+.49*rake,.022,z*.91), p(x+.45*rake,.036,z*.93), p(x+.19*rake,y-.083,z*.97),
      p(x+.05*rake,y-.032,z), p(x,y-.015,z*1.014), p(x,y,z),
      p(x,y,z*.927), p(x,y-.041,z*.912), p(x,y-.043,0),
    ]
  }
  const bands = [0x122533,0x673731,0x913630,0xf0cc91,stripe,cream,blue,roof,0xe7ad6b,0x695246]
  const stations = 28
  for (let i = 0; i < stations; i++) {
    const t = i/stations, u = (i+1)/stations
    for (const s of sides) {
      const a = frame(t,s), b = frame(u,s)
      bands.forEach((color,j) => {
        const shade = (s > 0 ? 1.2 : .82) * (j === 4 ? .92+.17*cos(t*4) : 1)
        art.quad(a[j]!,b[j]!,b[j+1]!,a[j+1]!,color,shade)
      })
      const board = (q: V[], w: number) => q[11]!.clone().lerp(q[10]!,w)
      for (let k = 0; k < 9; k++) {
        const shade = (k%2 ? 1 : .89) * (k === 8 ? .76 : 1)
        const cast = (t > .2 && t < .51 && k <= (s > 0 ? 6 : 7)) || (t > .56 && k < 6)
        art.quad(board(a,k/9),board(b,k/9),board(b,(k+1)/9),board(a,(k+1)/9),0xc8945e,shade*(cast ? .48 : 1))
      }
    }
  }
  for (const t of [0,1]) {
    const a = frame(t,-1), b = frame(t,1)
    bands.slice(0,8).forEach((c,j) => art.quad(a[j]!,a[j+1]!,b[j+1]!,b[j]!,c,.84))
    const back = p(t === 1 ? -.014 : .014,0,0)
    const c = a[8]!.clone().add(back), d = b[8]!.clone().add(back)
    art.quad(a[8]!,b[8]!,d,c,wood)
    art.quad(c,d,b[10]!.clone().add(back),a[10]!.clone().add(back),wood)
  }
  // 木质甲板、舷边栏杆和系缆桩。
  for (const s of sides) {
    for (const range of [[.015,.29,5],[.29,.55,4],[.55,.93,5]] as const) {
      const [a,b,n] = range
      let last: V | undefined
      for (let i = 0; i <= n; i++) {
        const t = a+(b-a)*i/n, foot = edge(t,s)
        foot.z *= .946
        const rail = foot.clone().add(p(0,.072+.026*(1-t),0))
        if (i > 0 || a === .015) rod(foot,rail,.005,cream)
        if (last) rod(last,rail,.006,cream)
        last = rail
      }
    }
    for (const t of [.129,.925]) {
      const foot = edge(t,s)
      foot.z *= .66
      const head = foot.clone().add(p(0,.023,0))
      rod(foot.clone().add(p(0,-.052,0)),head,.014,iron,6)
      rod(head.clone().add(p(-.034,0,0)),head.clone().add(p(.034,0,0)),.009,iron,6)
    }
    // 艏部锚链孔和收紧在舷侧的锚。
    const anchor = (dx: number, h: number, off = 0) => p(-.572+dx,h,s*(.213+.69*dx+.158*(h-.172)+off))
    rod(anchor(0,.202,-.032),anchor(0,.202,.008),.029,brass,10)
    rod(anchor(0,.202,.008),anchor(0,.202,.013),.018,blue,10)
    rod(anchor(0,.202,.015),anchor(.012,.082,.012),.009,iron)
    rod(anchor(-.015,.169,.012),anchor(.026,.169,.012),.006,iron)
    for (const sign of sides) {
      rod(anchor(.012,.082,.012),anchor(.012+sign*.031,.101,.012),.008,iron)
      art.face(anchor(.012+sign*.034,.098,.012),anchor(.012+sign*.039,.128,.012),anchor(.012+sign*.018,.11,.012),iron)
    }
    for (const t of [.272,.51,.817]) {
      const foot = edge(t,s), y = top(t)-.088
      const center = p(foot.x,y,foot.z+s*.022)
      const yaw = -s*Math.atan((half(t+.01)-half(t-.01))/.0324)
      ring(center,.049,.016,0x1b2a37,false,yaw)
      for (const k of sides) rod(p(foot.x+.026*k,foot.y+.005,foot.z),p(foot.x+.007*k,y+.044,center.z),.004,0xd3b680,4)
    }
  }

  // 切角舱室，上层朝船头前伸。玻璃分板和高光顺着驾驶台倾斜。
  function octagon(x0: number, x1: number, y: number, z: number, cut: number) {
    return [p(x0,y,-z+cut),p(x0,y,z-cut),p(x0+cut,y,z),p(x1-cut,y,z),
      p(x1,y,z-cut),p(x1,y,-z+cut),p(x1-cut,y,-z),p(x0+cut,y,-z)]
  }
  function belt(lo: V[], hi: V[], tone: number, shaded = 1) {
    lo.forEach((a,i) => {
      const j = (i+1)%8
      art.quad(a,lo[j]!,hi[j]!,hi[i]!,tone,shaded*(i===2 ? 1.19 : 1))
    })
  }
  function lid(rim: V[], tone: number) {
    for (let j = 1; j < 7; j++) art.face(rim[0]!,rim[j]!,rim[j+1]!,tone)
  }
  const deck = octagon(-.47,-.052,.16,.205,.04)
  const base = octagon(-.46,-.058,.215,.203,.04)
  const sill = octagon(-.46,-.058,.346,.203,.04)
  const plinth = octagon(-.493,-.044,.37,.219,.05)
  const head = octagon(-.529,-.04,.494,.226,.053)
  const brow = octagon(-.56,-.014,.508,.253,.06)
  const canopy = octagon(-.559,-.014,.541,.251,.06)
  const crown = octagon(-.531,-.036,.551,.23,.052)
  belt(deck,base,blue)
  belt(base,sill,cabin)
  belt(sill,plinth,cap)
  belt(plinth,head,0x194055)
  belt(head,brow,blue)
  belt(brow,canopy,roof,1.22)
  belt(canopy,crown,cap)
  lid(crown,cream)
  for (let i = 0; i < 8; i++) {
    const j = (i+1)%8, count = i%2 ? 1 : 3
    const lo = (u: number) => plinth[i]!.clone().lerp(plinth[j]!,u)
    const hi = (u: number) => head[i]!.clone().lerp(head[j]!,u)
    const normal = lo(1).sub(lo(0)).cross(hi(0).sub(lo(0))).normalize()
    const center = p(-.27,.43,0)
    if (normal.dot(lo(.5).sub(center))<0) normal.negate()
    for (let k=0;k<count;k++) {
      const t = k/count
      rod(lo(t),hi(t),.011,cream,5)
      const q = (a: number, h: number, depth=.002) => {
        const u = (k+a)/count
        return lo(u).lerp(hi(u),h).addScaledVector(normal,depth)
      }
      art.quad(q(.08,.13),q(.93,.13),q(.93,.42),q(.08,.66),0x377485)
      if (i%2===0) art.quad(q(.12,.58,.004),q(.35,.14,.004),q(.5,.14,.004),q(.21,.61,.004),0x6f9fa2)
    }
  }
  for (const s of sides) {
    art.box(-.15,.28,s*.207,.086,.129,.012,blue)
    art.box(-.15,.284,s*.215,.068,.102,.008,roof)
    for (const x of [-.38,-.277]) {
      rod(p(x,.283,s*.203),p(x,.283,s*.215),.031,brass,10)
      rod(p(x,.283,s*.215),p(x,.283,s*.219),.023,blue,10)
    }
    ring(p(-.31,.316,s*.245),.057,.015,0xff4520,true)
    art.box(-.391,.554,s*.206,.06,.024,.027,s>0 ? 0xdd3528 : 0x069663)
  }

  // 驾驶台顶的雷达、通风筒与甚高频天线。
  rod(p(-.367,.55,0),p(-.367,.632,0),.029,blue,8)
  rod(p(-.367,.612,0),p(-.367,.646,0),.046,cream,10)
  art.box(-.367,.651,0,.032,.022,.247,cream)
  rod(p(-.458,.551,-.125),p(-.405,.853,-.125),.005,iron,4,.002)
  rod(p(-.148,.549,-.109),p(-.117,.706,-.109),.038,iron,9)
  rod(p(-.137,.636,-.109),p(-.13,.674,-.109),.039,stripe,9)
  rod(p(-.117,.704,-.109),p(-.112,.72,-.109),.042,blue,9)

  // 桅杆和横桁，桅顶挂双色船队三角旗。索具从桅杆下接到前甲板和舷边。
  const mast = p(.067,1.039,0)
  rod(p(.043,.155,0),mast,.026,cream,8,.012)
  rod(p(.061,.806,-.255),p(.061,.806,.255),.014,iron,6)
  rod(p(.067,1.038,0),p(.067,1.055,0),.014,brass,7)
  for (const s of sides) {
    rod(p(.057,.688,0),p(.061,.802,s*.188),.008,cream)
    cable(p(.063,.923,0),p(.173,.206,s*.296),.011,.0037)
    for (const j of [1,2]) {
      const z = s*(j===1 ? .126 : .226)
      rod(p(.061,.805,z),p(.061,.759,z),.009,iron)
      rod(p(.061,.779,z),p(.055,.742,z),.014,0x647576,7,.032)
      rod(p(.055,.741,z),p(.054,.731,z),.029,0xffe797,7,.019)
    }
  }
  cable(p(.065,.966,0),p(-.492,.558,.205),.012,.0033)
  rod(p(-.492,.546,.205),p(-.492,.568,.205),.009,iron)
  cable(p(-.553,.526,.154),p(-.704,.261,.103),.009,.0033)
  for (let i=0;i<6;i++) {
    const f = (k:number,h:number) => p(.07+.042*k,1.013-.056*k/6+.012*sin(k)-h*.115*(1-k/6),.035*sin(k*1.4))
    art.quad(f(i,0),f(i+1,0),f(i+1,1),f(i,1),i<3?0xffbe23:stripe)
  }

  // 收网吊臂、斜撑与悬挂的起网轮。保留轮下到艉部网堆的开口。
  const pivot = p(.09,.281,.028), tip = p(.669,.673,.06)
  rod(p(.083,.158,.028),pivot,.052,blue,8)
  rod(pivot,tip,.032,brass,8,.019)
  rod(p(.109,.221,.026),p(.342,.419,.048),.017,iron,6)
  rod(p(.342,.419,.048),p(.443,.517,.051),.009,cream,6)
  rod(tip.clone().add(p(0,0,-.031)),tip.clone().add(p(0,0,.031)),.031,roof,9)
  cable(p(.064,.89,0),tip,.012,.0048)
  cable(p(.063,.864,0),tip.clone().add(p(-.06,-.038,0)),.012,.0038)
  rod(tip,p(.655,.571,.064),.006,iron)
  for (const s of sides) {
    rod(p(.655,.575,.065),p(.655,.513,.065+s*.046),.011,brass)
    const z = .065+s*.045
    rod(p(.655,.502,z),p(.655,.502,z+s*.015),.061,blue,14)
    rod(p(.655,.502,z+s*.014),p(.655,.502,z+s*.018),.041,brass,12)
    rod(p(.655,.502,z+s*.017),p(.655,.502,z+s*.024),.015,iron,8)
  }
  rod(p(.655,.502,.016),p(.655,.502,.115),.042,0x6c8575,10)
  // 舷内卷扬机、系绳滚筒和作业筐。
  rod(p(.207,.244,-.181),p(.207,.244,.098),.063,wood,12)
  for (const z of [-.18,-.055,.096]) {
    rod(p(.207,.244,z),p(.207,.244,z+.012),.083,blue,12)
    art.box(.207,.202,z,.116,.086,.015,iron)
  }
  for (let i=0;i<10;i++) {
    const z = -.165+.026*i
    rod(p(.207,.244,z),p(.207,.244,z+.014),.066,0xe9c486,9)
  }
  for (const [x,z] of [[.148,.191],[.316,.183],[.323,-.191]] as const) {
    const hue = z<0 ? brass : 0x119997
    art.box(x,.206,z,.123,.09,.101,hue)
    art.box(x,.252,z,.134,.012,.114,cap)
    art.box(x,.26,z,.113,.005,.089,0x244642)
    for (let i=-2;i<=2;i++) art.box(x+i*.021,.217,z+.051,.011,.034,.003,0x144147)
  }

  // 艉部网架、层叠围网与浮子纲，网面用交叉的绳索和明暗相间的褶皱表现。
  art.box(.558,.192,0,.324,.067,.403,0x113838)
  for (const s of sides) {
    for (const x of [.423,.729]) rod(p(x,.166,s*.174),p(x,.322,s*.174),.01,iron)
    rod(p(.423,.322,s*.174),p(.729,.322,s*.174),.012,cream)
  }
  rod(p(.73,.316,-.211),p(.73,.316,.211),.023,iron,8)
  const web = (u: number, v: number) => {
    const x=.397+.323*u, z=.203*sin(v*PI/2)
    return p(x,.222+(.114+.022*sin(12*u)+.013*sin(20*u+v))*cos(v*PI/2),z)
  }
  // 网目用贴在各三角面上的细带，减少不必要的微小柱体。
  function twine(a: V, b: V, color: number) {
    const t = p(.0025,0,0), lift = p(0,.0025+.001*Number(a.z>b.z),0)
    const x = a.clone().add(lift), y = b.clone().add(lift)
    art.quad(x.clone().sub(t),x.add(t),y.clone().add(t),y.sub(t),color)
  }
  for (let j=0;j<12;j++) {
    const a=j/12,b=(j+1)/12
    for (let k=-5;k<5;k++) {
      const v=k/5,w=(k+1)/5
      art.quad(web(a,v),web(b,v),web(b,w),web(a,w),j%2 ? 0x165657 : 0x247573)
      twine(web(a,v),web(b,w),0x83ac87)
      twine(web(a,w),web(b,v),0x143e40)
    }
    const q = web(a,.4+.09*sin(j))
    rod(q.clone().add(p(-.012,.013,0)),q.clone().add(p(.012,.013,0)),.016,j%3 ? brass : stripe,6)
  }
  for (const u of [0,1]) {
    for (let k=-5;k<5;k++) art.face(web(u,k/5),web(u,(k+1)/5),p(.397+.323*u,.17,0),0x164346)
  }
  const group = new THREE.Group()
  group.add(art.mesh())
  return group
}
