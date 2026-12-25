import * as T from 'three'
import { branchGeometry, broadleafMaterial } from '@/components/common/landform-lab/broadleaf'

type Point = [number, number, number]
type Retrofit = { roof: boolean; garden: boolean; bridge: boolean; wet: number; roofWet?: number; bridgeWet?: number }

// 光迹略微离开基质、管壁与路面，沿落水口方向进入设施。
export const blockRoutes: Record<'roof' | 'roofDrain' | 'plainRoof' | 'garden' | 'bridge', Point[]> = {
  // 改造前接墙根的雨水口。改造后种植层缓排从落水口起，经弯管至种植池。
  plainRoof: [[-31, 8.2, -16], [-27, 8.19, -15.6], [-23.6, 8.18, -12.48],
    [-23.6, 8.17, -11.56], [-23.6, .16, -11.56]],
  roof: [[-31, 8.64, -16], [-27, 8.61, -15.6], [-23.6, 8.56, -13], [-23.6, 8.37, -12.47]],
  roofDrain: [[-23.6, 8.37, -12.47], [-23.6, 8.17, -11.56], [-23.6, .66, -11.56],
    [-23.6, .64, -10.7], [-22.3, .55, -10.53]],
  garden: [[4, .18, -1.5], [4, .16, -2.62], [4, .12, -3.8], [4, .1, -5.5], [2.8, .09, -6.15], [.65, .065, -6.35]],
  bridge: [[28.2, 2.49, -12], [30.18, 2.46, -12], [30.79, 2.23, -12], [30.79, .82, -12],
    [31.2, .724, -12], [32.8, .5, -12]],
}

const cream = 0xfff1ce, stone = 0xe2d6b9, clay = 0xc8663f, timber = 0x945637, slate = 0x3f6265
const honey = 0xedb764, glass = 0x347588, silver = 0xbcd8cc, turf = 0x94c650
const smooth = (v: number) => {
  const t = Math.min(1, Math.max(0, v))
  return t*t*(3-2*t)
}
const up = new T.Vector3(0, 1, 0)
const axis = new T.Vector3(0, 0, 1)
const origin = new T.Quaternion()
const sin = Math.sin, cos = Math.cos, pi = Math.PI

type Stamp = { matrix: T.Matrix4; color: number }
function batch(){
  const boxes: Stamp[] = [], poles: Stamp[] = [], leaves: Stamp[] = [], bushes: Stamp[] = []
  const accents=facets()
  const stamp = (set: Stamp[], color: number, p: Point, size: Point, rot = origin) =>
    set.push({matrix: new T.Matrix4().compose(new T.Vector3(...p), rot, new T.Vector3(...size)), color})
  // 所有建筑和铺装的 y 均从底面算起。
  const box = (color: number, x: number, y: number, z: number, w: number, h: number, d: number) =>
    stamp(boxes, color, [x,y+h/2,z], [w,h,d])
  function span(color: number, a: Point, b: Point, r: number, h?: number){
    const v = new T.Vector3(...b).sub(new T.Vector3(...a))
    const mid = new T.Vector3(...a).addScaledVector(v,.5).toArray()
    if(h) stamp(boxes, color, mid, [r,h,v.length()],new T.Quaternion().setFromUnitVectors(axis,v.normalize()))
    else stamp(poles, color, mid, [r,v.length(),r],new T.Quaternion().setFromUnitVectors(up,v.normalize()))
  }
  function crown(color:number, x:number, y:number, z:number, r:number, h:number, angle:number){
    stamp(leaves,color,[x,y,z],[r,h,r],new T.Quaternion().setFromAxisAngle(up,angle))
  }
  function tuft(color:number, x:number, y:number, z:number, r:number){
    stamp(bushes,color,[x,y+r*.39,z],[r,r*.84,r*.9],new T.Quaternion().setFromAxisAngle(up,x+z))
  }
  function finish(group:T.Group, shared: ReturnType<typeof palette>){
    accents.finish(group,group.name+' · 屋脊与遮阳棚')
    for(const [list,geo,mat] of [
      [boxes,shared.box,shared.lambert], [poles,shared.pole,shared.lambert],
      [bushes,shared.bush,shared.lambert], [leaves,shared.tree,shared.green],
    ] as const){
      if(!list.length)continue
      const mesh = new T.InstancedMesh(geo,mat,list.length)
      mesh.name=group.name
      mesh.castShadow=true
      mesh.receiveShadow=true
      const c=new T.Color()
      list.forEach(({matrix,color},i)=>{
        mesh.setMatrixAt(i,matrix)
        mesh.setColorAt(i,c.setHex(color))
      })
      group.add(mesh)
    }
  }
  return {box,span,crown,tuft,finish,triangle:accents.triangle}
}
type Batch = ReturnType<typeof batch>
function palette(){
  return {box:new T.BoxGeometry(),pole:new T.CylinderGeometry(1,1,1,8),
    bush:new T.IcosahedronGeometry(1,0),tree:branchGeometry(2),
    green:broadleafMaterial(),lambert:new T.MeshLambertMaterial()}
}

// 手工铺设的弧形路面与缓坡用共享边坐标，消除相邻分段的缝隙。
function facets(){
  const positions:number[]=[],colors:number[]=[],indices:number[]=[]
  const c=new T.Color()
  function quad(color:number,a:Point,b:Point,d:Point,e:Point){
    const i=positions.length/3
    positions.push(...a,...b,...d,...e)
    c.setHex(color)
    for(let j=0;j<4;j++)colors.push(c.r,c.g,c.b)
    indices.push(i,i+1,i+2,i,i+2,i+3)
  }
  function triangle(color:number,a:Point,b:Point,d:Point){
    const i=positions.length/3
    positions.push(...a,...b,...d)
    c.setHex(color)
    for(let j=0;j<3;j++)colors.push(c.r,c.g,c.b)
    indices.push(i,i+1,i+2)
  }
  function finish(group:T.Group,name:string){
    if(!indices.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(indices)
    g.computeVertexNormals()
    const mesh=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
    mesh.castShadow=true
    mesh.receiveShadow=true
    mesh.name=name
    group.add(mesh)
  }
  return {quad,triangle,finish}
}

function tree(b:Batch,x:number,y:number,z:number,r:number){
  const angle=x*27+z
  b.span(0x805334,[x,y,z],[x,y+1.44*r,z],.083*r)
  for(let i=0;i<5;i++){
    const a=angle+i*2.41,dx=cos(a)*r*.48,dz=sin(a)*r*.48
    b.span(0x835234,[x,y+.81*r,z],[x+dx,y+(1.23+.06*i)*r,z+dz],r*.037)
    b.crown(i<2?0x659a47:0x9fbf51,x+dx,y+(.78+.1*i)*r,z+dz,r*.68,r*1.12,a)
  }
  b.crown(0xb5d95f,x,y+1.34*r,z,.82*r,1.34*r,-angle)
}
function lamp(b:Batch,x:number,z:number){
  b.span(slate,[x,.06,z],[x,1.84,z],.034)
  b.span(slate,[x,.08,z],[x,.41,z],.082)
  b.box(cream,x,1.78,z,.22,.26,.22)
  b.box(0x346369,x,2.04,z,.31,.07,.31)
  b.box(slate,x,2.11,z,.14,.07,.14)
}
function bench(b:Batch,x:number,z:number){
  for(const s of [-1,1]){
    b.box(slate,x+s*.44,.08,z,.09,.24,.43)
    b.box(slate,x+s*.44,.28,z-.2,.05,.33,.06)
  }
  for(const dz of [-.14,0,.14])b.box(0xcc8147,x,.31,z+dz,1.35,.056,.12)
  b.box(0xb8703e,x,.44,z-.17,1.35,.16,.045)
}
function flowers(b:Batch,x:number,y:number,z:number,r:number){
  for(let i=0;i<7;i++){
    const a=x+z+i*2.4,d=r*Math.sqrt(i/8)
    const u=x+cos(a)*d,v=z+sin(a)*d,h=r*(.48+.1*sin(x+i))
    b.tuft(i%2?0x779d37:0x9eca39,u,y,v,r*.45)
    b.tuft(i%3===0?0xffd456:i%3===1?0xf56655:0xfff6db,u,y+h,v,r*.15)
  }
}

// 住宅和商铺共有的窗格，向阳面带遮阳板与分色腰线。
function windows(b:Batch,x:number,z:number,w:number,d:number,floors:number,step:number){
  const cols=Math.floor(w/1.45),rows=Math.floor(d/1.55)
  for(let j=0;j<floors;j++){
    const y=(j+.25)*step
    for(const s of [-1,1]){
      for(let i=0;i<cols;i++){
        const u=x+w*((i+.5)/cols-.5),v=z+s*d*.5
        const tint=[0x3a8295,0x4e99a1,0x367385,0x508b96][(j*3+i)%4]!
        b.box(tint,u,y,v+s*.012,1.02,step*.52,.05)
        b.box(cream,u-.11,y,v+s*.047,.046,step*.53,.037)
        b.box(stone,u,y-.06,v+s*.045,1.14,.062,.18)
      }
      for(let i=0;i<rows;i++){
        const v=z+d*((i+.5)/rows-.5)
        b.box(glass,x+s*w*.5,y,v,.054,step*.53,.87)
        b.box(cream,x+s*(w*.5+.036),y-.04,v,.14,.047,1.02)
      }
    }
  }
}
function roofTiles(b:Batch,x:number,y:number,z:number,w:number,d:number){
  const ridge=y+d*.23
  for(const s of [-1,1]){
    const u=z+s*(d*.5+.14)
    b.span(clay,[x,y,u],[x,ridge,z],w+.3,.13)
    b.box(0xa34730,x,y-.06,u,w+.32,.135,.087)
    for(let i=1;i<5;i++){
      const t=i/5
      b.box(i%2?0xdc7044:0xc15533,x,y+(ridge-y)*t+.051,u+(z-u)*t,w+.31,.04,.11)
    }
  }
  b.box(0xe0804f,x,ridge+.025,z,w+.42,.15,.23)
  // 围合三角山墙，防止在侧视时看穿屋脊。
  for(const u of [x-w/2,x+w/2]){
    b.triangle(cream,[u,y,z-d*.5-.14],[u,y,z+d*.5+.14],[u,ridge,z])
    b.box(slate,u,y+.17,z,.062,.15,.68)
  }
}

function residence(b:Batch,green:Batch,plain:Batch){
  b.box(stone,-28,.005,-15,22.8,.118,24.8)
  // 余下的联排住宅保留陶瓦屋面，便于和改造屋顶作比较。
  for(let i=0;i<3;i++){
    const x=-35.7+i*7.54,h=3.65+(i===1?.8:0)
    b.box(i===1?0xf4c789:0xf7e2ab,x,.105,-24.15,5.8,h-.1,4.01)
    windows(b,x,-24.15,5.8,4.01,3,h/3)
    b.box(timber,x-.55,.123,-22.09,.63,1.01,.1)
    roofTiles(b,x,h,-24.15,5.8,4.01)
    b.box(0xddb487,x+1.59,h,-24.92,.42,1.32,.59)
    b.box(clay,x+1.59,h+1.32,-24.92,.55,.13,.72)
  }
  b.box(0xf8dfb7,-29,.112,-16,12.4,7.82,8)
  windows(b,-29,-16,12.4,8,5,1.58)
  for(let i=1;i<5;i++){
    const level=i*1.58
    b.box(cream,-29,level-.12,-16,12.58,.124,8.18)
    for(const x of [-33.65,-28.98,-25.85]){
      b.box(cream,x,level,-11.62,2.48,.116,.82)
      b.box(0x468486,x,level+.114,-11.25,2.41,.31,.065)
      b.box(cream,x,level+.42,-11.25,2.45,.046,.075)
      for(const s of [-1,1])b.box(stone,x+s*1.2,level+.1,-11.61,.085,.36,.77)
      if(i%2)b.tuft(0x81ac45,x+.9,level+.4,-11.33,.25)
    }
  }
  b.box(cream,-29,7.86,-16,12.71,.14,8.29)
  b.box(0xd2a869,-29,.12,-11.83,3.6,1.35,.33)
  b.box(glass,-29,.12,-11.62,2.18,1.29,.23)
  b.box(cream,-29,.12,-11.49,.068,1.29,.06)
  b.box(0x437b78,-29,1.36,-11.21,3.66,.15,1.94)
  for(const x of [-30.58,-27.42])b.box(cream,x,.12,-10.42,.17,1.25,.17)
  // 同一根屋面落水管，普通屋顶接雨水口，绿化屋顶接入种植池。
  for(const x of [-35.14,-22.86])b.box(cream,x,8,-16,.18,.45,8.2)
  for(const z of [-20,-12])b.box(cream,-29,8,z,12.14,.45,.18)
  b.box(0x859497,-29,7.98,-16,12.12,.045,7.84)
  b.box(cream,-33.23,8,-18.75,2.65,1.27,1.95)
  b.box(slate,-33.23,9.27,-18.75,2.86,.15,2.12)
  b.box(timber,-33.17,8.03,-17.751,.71,1.05,.085)
  b.span(silver,[-23.6,8.17,-12.47],[-23.6,8.17,-11.72],.118)
  b.span(0x517f86,[-23.6,.49,-11.72],[-23.6,8.17,-11.72],.108)
  for(let i=0;i<5;i++)b.span(cream,[-23.6,.7+i*1.57,-11.72],[-23.6,.8+i*1.57,-11.72],.134)
  for(let i=0;i<5;i++)plain.box(0x92a4a5,-29,8.025,-13.35-1.312*i,12,.012,.05)
  plain.span(slate,[-23.6,.13,-11.72],[-23.6,.5,-11.72],.108)
  plain.box(slate,-23.6,.123,-11.72,.68,.035,.56)
  green.box(slate,-22.3,.43,-10.53,.61,.034,.46)
  for(let i=-2;i<=2;i++)green.box(silver,-22.3+i*.112,.465,-10.53,.048,.021,.46)
  green.box(0x945d39,-29,8.024,-16,11.98,.16,7.71)
  green.box(0x99c549,-29,8.184,-16,11.98,.078,7.71)
  for(let i=0;i<9;i++)green.box(0xe0d4af,-34+i*1.18,8.262,-15.74,1.09,.027,.62)
  for(let i=0;i<6;i++)green.box(0xe1d5ab,-31.48,8.262,-18.82+i*.986,.72,.03,.89)
  for(let i=0;i<8;i++){
    const x=-34.28+1.4*i
    flowers(green,x,8.23,-12.98,.44)
    if(i>=3)flowers(green,x,8.23,-18.8,.6)
  }
  for(const x of [-34.52,-32.61,-30.17,-28.03,-26.78,-24.7]){
    green.tuft(0x679642,x,8.21,-14.12,.49)
    green.tuft(0x88b339,x+.2,8.21,-14.56,.39)
  }
  green.box(0xbc9966,-22.25,.12,-10.29,3.76,.26,1.71)
  green.box(turf,-22.25,.38,-10.29,3.53,.05,1.5)
  green.span(0x578885,[-23.6,.53,-11.72],[-23.6,.53,-10.79],.095)
  for(const x of [-23.28,-21.06])flowers(green,x,.4,-10.05,.48)
  // 分散小庭院和步道。街坊边界留出连续人行道。
  for(const x of [-36.9,-19.27]){
    b.box(turf,x,.12,-16.15,2.41,.043,8.84)
    for(const z of [-19.36,-16.47,-13.35])tree(b,x,.136,z,1.12)
  }
  for(const x of [-34.37,-23.58]){
    b.box(0x86b846,x,.12,-6.43,7.1,.05,4.72)
    for(const s of [-1,1])tree(b,x+2.35*s,.15,-6.37,1.29)
    flowers(b,x,.154,-7.65,.66)
    bench(b,x,-3.52)
  }
  for(const x of [-30.52,-27.47])lamp(b,x,-5.65)
  for(let j=0;j<7;j++)b.box(0xe8dfc5,-29,.123,-3.55-j*.95,2.53,.023,.85)
}

// 雨水花园由外围缓坡、两个路缘开口和中部蓄水洼地组成。
function hollow(x:number,z:number){
  const offset=z+6.24-.26*sin(.67*x)
  const r=Math.hypot(x/8.44,offset/3.14)
  // 洼底从中心逐渐抬升，第一股水只润湿最低处，避免一开始就出现整片水面。
  const y=-.402+.1*smooth(r/.57)+.409*smooth((r-.54)/.46)
  const inlet=smooth((z+4.86)/2.26)
  const notch=smooth((.97-Math.abs(Math.abs(x)-4))/.39)
  return Math.min(y,.107-(.38-.296*inlet)*notch*smooth((z+5.92)/1.01))
}

function rainGarden(base:Batch,green:Batch,plain:Batch,group:T.Group){
  for(const x of [-10.2,10.2])base.box(stone,x,.005,-6.2,2.4,.104,7.2)
  base.box(stone,0,.005,-18.6,22.8,.104,17.6)
  // 改造前同一处为路侧雨水口，篦顶与行车道齐平，硬地和路缘不挡进水。
  plain.box(0xc9c8b8,0,-.55,-6.5,18,.659,6.6)
  const garden=facets()
  const colors=[0x739451,0x859e53,0x8cae4b,0x99bf55,0xb6cb5c]
  const at=(x:number,z:number):Point=>[x,hollow(x,z),z]
  const dz=.24,dx=.25
  for(let i=0;i<72;i++)for(let j=0;j<30;j++){
    const x=i*dx-9,z=j*dz-9.8,y=hollow(x+dx/2,z+dz/2)
    const color=colors[Math.min(colors.length-1,Math.max(0,Math.floor((y+.42)*8.8+.29*sin(i*.62+j))))]!
    // 入口的铺石直接着色在坡面上，单独垫砖会在每级前缘形成反坡。
    const inlet=Math.abs(Math.abs(x+dx*.5)-4)<.65&&z>=-4.05
    const finish=inlet?(j%2?0xb2aa88:0xc2b696):color
    garden.quad(finish,at(x,z),at(x,z+dz),at(x+dx,z+dz),at(x+dx,z))
    if(j===29)garden.quad(timber,at(x,-2.6),[x,-.55,-2.6],[x+dx,-.55,-2.6],at(x+dx,-2.6))
  }
  garden.finish(group,'雨水花园缓坡与进水缺口')
  for(const [x,w] of [[-6.9,4.2],[0,6.4],[6.9,4.2]] as const)green.box(cream,x,.075,-2.74,w,.118,.27)
  for(const [x,w] of [[-6.9,4.2],[0,6.4],[6.9,4.2]] as const){
    plain.box(0xc9c8b8,x,-.55,-2.9,w,.659,.6)
    plain.box(cream,x,.108,-2.74,w,.085,.27)
  }
  for(const x of [-4,4]){
    plain.box(slate,x,-.55,-2.9,1.6,.561,.6)
    for(let i=-5;i<=5;i++)plain.box(silver,x+i*.14,.011,-2.9,.051,.019,.59)
  }
  for(let i=0;i<54;i++){
    const a=i*2*pi/54,x=cos(a)*7.83,z=-6.24+2.76*sin(a)+.26*sin(.67*x)
    if(z>-5&&Math.abs(Math.abs(x)-4)<1.11)continue
    const y=hollow(x,z)
    if(i%3===0)flowers(green,x,y-.02,z,.45)
    else green.tuft(i%2?0x81ac41:0x6da543,x,y-.064,z,.31+.17*cos(2*a))
  }
  for(let i=0;i<35;i++){
    const a=i*2*pi/35,x=cos(a)*6.41,z=-6.24+2.28*sin(a)+.26*sin(.67*x)
    if(z>-5&&Math.abs(Math.abs(x)-4)<1.1)continue
    for(let j=0;j<4;j++){
      const u=x+.14*cos(2*j),v=z+.16*sin(2*j),y=hollow(u,v)
      const h=.48+.16*cos(i+j*7.3)
      green.span(0x7d9f38,[u,y,v],[u+.09*cos(j),y+h,v+.09*sin(j)],.028)
      if(j%3===0)green.tuft(i%2?0xa893ed:0xf6d45b,u+.09*cos(j),y+h,v+.09*sin(j),.067)
    }
  }
  // 漫过溢流口的水进入雨水管，常态不显示外排。
  green.span(slate,[-5,-.404,-6.55],[-5,-.016,-6.55],.283)
  for(let i=-2;i<=2;i++)green.box(silver,-5+i*.1,-.015,-6.55,.043,.033,.4)
  const pond=new T.Mesh(new T.PlaneGeometry(17.9,7.15),
    new T.MeshLambertMaterial({color:0x32a8bd,transparent:true,opacity:.81,depthWrite:false}))
  pond.name='雨水花园暂存水面'
  pond.rotation.x=-pi/2
  pond.receiveShadow=true
  pond.position.set(0,-.402,-6.2)
  group.add(pond)
  return pond
}

function cafe(b:Batch,x:number,z:number,color:number){
  b.span(timber,[x,.108,z],[x,1.97,z],.036)
  b.span(stone,[x,.108,z],[x,.185,z],.28)
  b.span(timber,[x,.59,z],[x,.66,z],.42)
  for(let i=0;i<10;i++){
    const a=i*pi/5,d=(i+1)*pi/5
    b.triangle(i%2?cream:color,[x,1.98,z],[x+1.03*sin(a),1.54,z+1.03*cos(a)],[x+1.03*sin(d),1.54,z+1.03*cos(d)])
  }
  for(const s of [-1,1]){
    b.box(slate,x+s*.69,.12,z,.21,.27,.25)
    b.box(timber,x+s*.69,.385,z,.35,.055,.39)
    b.box(timber,x+s*.86,.42,z,.052,.37,.39)
  }
}

function campus(b:Batch){
  const sand=0xf6cf82
  for(const x of [-5.45,5.45]){
    b.box(x<0?0xd9855d:sand,x,.09,-20.58,7.7,5.7,8.85)
    windows(b,x,-20.58,7.7,8.85,4,1.45)
    b.box(cream,x,5.73,-20.58,8,.16,9.16)
    roofTiles(b,x,5.89,-20.58,7.87,9.12)
    b.box(cream,x,1.43,-15.66,8.18,.16,1.48)
    for(let j=0;j<4;j++){
      const u=x+j*1.86-2.79
      b.box(0x336475,u,.115,-16.074,1.74,1.09,.167)
      b.box(cream,u,.115,-15.93,.055,1.09,.06)
      b.box(cream,u-.92,.11,-15.12,.135,1.32,.174)
      for(let i=0;i<5;i++)b.box(i%2?0xfdf3d0:(x<0?0x258c88:0xe47d44),u+(i-2)*.372,1.29,-14.9,.372,.19,.25)
    }
    for(let j=0;j<3;j++)b.box(cream,x,2.62+j*1.45,-16.043,7.86,.08,.38)
  }
  b.box(cream,0,.09,-19.84,3.4,7.44,7.91)
  b.box(sand,0,.09,-16.88,3.88,8.45,3.83)
  b.box(cream,0,6.1,-16.88,4.07,.22,4.04)
  b.box(cream,0,8.52,-16.88,4.16,.22,4.06)
  roofTiles(b,0,8.74,-16.88,4.04,4.06)
  b.span(slate,[0,7.43,-14.98],[0,7.43,-14.9],.97)
  b.span(cream,[0,7.43,-14.9],[0,7.43,-14.87],.82)
  b.span(slate,[0,7.43,-14.83],[.47,7.84,-14.83],.034)
  b.span(slate,[0,7.43,-14.83],[-.28,7.73,-14.83],.048)
  for(const x of [-1,0,1]){
    b.box(glass,x,2.69,-14.955,.58,2.57,.08)
    b.box(0x489093,x,.12,-14.958,.93,1.81,.09)
  }
  b.box(0x518b80,0,1.91,-14.59,3.6,.18,.89)
  for(let i=0;i<12;i++){
    const a=i*pi/6
    b.box(slate,.66*sin(a),7.4+.66*cos(a),-14.85,.053,.059,.058)
  }
  for(const h of [1.27,3.61,5.81]){
    b.box(glass,0,h-.3,-23.82,2.13,.89,.08)
    b.box(cream,0,h-.37,-23.89,2.27,.083,.19)
    b.box(cream,0,h-.3,-23.88,.073,.89,.064)
  }
  b.box(0x70948b,0,7.53,-22.3,3.45,.127,3.16)
  for(const x of [-9.32,9.32])cafe(b,x,-13.37,x>0?0x319c9a:honey)
  for(const s of [-1,1]){
    for(const x of [3.74,7.58]){
      bench(b,s*x,-10.55)
      b.box(turf,s*x,.105,-11.61,2.38,.125,1.14)
      flowers(b,s*x,.21,-11.6,.43)
    }
    lamp(b,9.84*s,-13.81)
    lamp(b,10.14*s,-3.58)
    for(const z of [-6.13,-11.35])tree(b,10*s,.105,z,1.16)
    for(const x of [2.7,7.2])tree(b,s*x,.105,-26.17,.86)
  }
}

const deck = (z:number) => .03+2.27*smooth(Math.min(z+27.4,-2.6-z)/9)
function overpass(b:Batch,group:T.Group){
  // 两个桥头用相同道路标高，路缘石只设在桥外。跨中抬高，横向步道从桥墩之间穿过。
  const bridge=facets()
  const slices=64
  for(let i=0;i<slices;i++){
    const z=-27.4+24.8*i/slices,next=-27.4+24.8*(i+1)/slices
    const a=deck(z),h=deck(next)
    const side=(x:number,u:number)=>bridge.quad(0xa4b3af,[x,a,z],[x,h,next],[x,h-u,next],[x,a-u,z])
    function top(x:number,w:number,lift:number,color:number){
      bridge.quad(color,[x-w/2,a+lift,z],[x-w/2,h+lift,next],[x+w/2,h+lift,next],[x+w/2,a+lift,z])
    }
    top(28,5.2,0,0x61717a)
    top(28,5.2,-.24,0x686f74)
    top(28,.064,.019,0xfcc668)
    for(const s of [-1,1]){
      const x=28+s*2.54
      side(28+s*2.6,.24)
      top(28+s*2.37,.064,.019,0xfff2d8)
      if(i%5<2)top(28+s*1.18,.054,.019,0xfff2d8)
      b.span(cream,[x,a+.044,z],[x,h+.044,next],.107,.16)
      b.span(silver,[x,a+.41,z],[x,h+.41,next],.042)
      if(i%3===0)b.span(slate,[x,a+.02,z],[x,a+.41,z],.043)
    }
    // 斜坡下段为实体引道，斜坡上段露出桥梁底面。
    if(i<16||i>=48){
      for(const x of [25.5,30.5])bridge.quad(0xd5d5be,[x,a-.215,z],[x,h-.215,next],[x,-.024,next],[x,-.024,z])
      if(i===15||i===48) {
        const start=i===15?next:z
        b.box(0xb6bba9,28,0,start,5,deck(start)-.2,.1)
      }
    }
  }
  bridge.finish(group,'过街高架与引道路面')
  for(const z of [-18,-12]){
    b.box(0xdae0cc,28,1.82,z,5.08,.24,.59)
    for(const x of [26.44,29.56]){
      b.box(0xb2bba3,x,.097,z,.98,.23,.98)
      b.box(0xc9d1b9,x,.32,z,.61,1.5,.61)
      b.box(0xe0e1c6,x,1.62,z,.81,.21,.72)
    }
  }
  for(const z of [-21.2,-15,-8.8]){
    const h=deck(z)
    b.span(slate,[25.47,h,z],[25.47,h+1.9,z],.04)
    b.span(0x466777,[25.47,h+1.91,z],[26.07,h+2.1,z],.043)
    b.box(cream,26.16,h+2.05,z,.49,.11,.18)
  }
}

function bridgePark(b:Batch,green:Batch,plain:Batch,group:T.Group){
  // 避开引道，在跨中做两端连通的横向步行通道。
  for(const x of [21,35])b.box(stone,x,.006,-15,8.8,.098,24.8)
  b.box(stone,28,.005,-15,5.2,.099,12.38)
  for(const x of [21,35]){
    for(const z of [-22.75,-7.25]){
      b.box(0x9ac45b,x,.101,z,7.07,.044,6.52)
      b.box(0xb7cc61,x,.144,z,6.38,.021,5.98)
      for(const s of [-1,1]){
        tree(b,x+s*2.1,.164,z+1.32,1.32)
        tree(b,x+s*1.66,.164,z-1.49,1.15)
      }
      flowers(b,x,.157,z+.47,.68)
    }
    lamp(b,x+2.89,-16.12)
    bench(b,x,-16.56)
    bench(b,x-1.76,-16.56)
  }
  for(let i=0;i<18;i++)b.box(0xffebcf,17.44+i*1.24,.107,-15,1.16,.024,1.88)
  for(const z of [-12,-18]){
    // 桥面横坡 → 雨水篦 → 落水管。旧管接地下雨水系统，改造后先入绿带。
    b.box(slate,30.18,2.301,z,.31,.027,.63)
    for(let j=-2;j<=2;j++)b.box(silver,30.18,2.329,z+j*.12,.31,.018,.04)
    b.span(0x52808a,[30.19,2.21,z],[30.61,2.21,z],.112)
    b.span(0x48727f,[30.61,2.21,z],[30.61,.63,z],.112)
    b.span(cream,[30.61,1.34,z],[30.61,1.45,z],.135)
    plain.span(slate,[30.61,.65,z],[30.61,.096,z],.11)
    plain.box(0x8b9185,30.92,.104,z,.6,.04,.8)
    green.span(0x517b7d,[30.61,.67,z],[31.31,.58,z],.101)
    green.box(0xd2b281,32.91,.105,z,4.19,.24,2.19)
    for(const s of [-1,1]){
      green.box(stone,32.91,.34,z+s*1.037,4.19,.17,.118)
      green.box(stone,32.91+s*2.03,.34,z,.129,.17,1.96)
    }
    green.box(0x8ead57,32.91,.343,z,3.97,.018,1.98)
    for(const dx of [0,1.1,2.1])flowers(green,31.8+dx,.355,z+.62,.38)
    for(const dx of [0,1.1,2.1])green.tuft(0x71b13d,31.8+dx,.32,z-.65,.34)
    green.box(turf,27.94,.104,z,1.69,.078,1.47)
    flowers(green,28,.176,z,.71)
  }
  const surface=new T.MeshLambertMaterial({color:0x299fae,transparent:true,opacity:.64,depthWrite:false})
  const beds=new T.Group()
  beds.name='桥下绿带滞水'
  group.add(beds)
  for(const z of [-12,-18]){
    const m=new T.Mesh(new T.PlaneGeometry(3.94,1.93),surface)
    m.rotation.x=-pi/2
    m.position.set(32.91,0,z)
    beds.add(m)
  }
  return {beds,surface}
}

export function buildBlocks(root:T.Group){
  const shared=palette()
  function layer(name:string){
    const group=new T.Group()
    group.name=name
    root.add(group)
    return group
  }
  function district(name:string){
    const base=batch(),green=batch(),plain=batch()
    const group=layer(name),after=layer(name+' · 海绵设施'),before=layer(name+' · 硬质设施')
    const finish=()=>{
      base.finish(group,shared)
      green.finish(after,shared)
      plain.finish(before,shared)
    }
    const switchTo=(active:boolean)=>{
      after.visible=active
      before.visible=!active
    }
    return {base,green,plain,group,after,finish,switchTo}
  }
  const a=district('住宅庭院')
  residence(a.base,a.green,a.plain)
  const soil=new T.Mesh(new T.PlaneGeometry(11.96,7.68),new T.MeshLambertMaterial({color:0x74bf46}))
  soil.name='种植层含水'
  soil.rotation.x=-pi/2
  soil.position.set(-29,8.275,-16)
  soil.receiveShadow=true
  a.after.add(soil)
  a.finish()
  const b=district('钟楼商街')
  campus(b.base)
  const water=rainGarden(b.base,b.green,b.plain,b.after)
  b.finish()
  const c=district('高架绿廊')
  overpass(c.base,c.group)
  const {beds,surface}=bridgePark(c.base,c.green,c.plain,c.after)
  c.finish()
  const dry=new T.Color(0xb6d257),saturated=new T.Color(0x50954a)
  return ({roof,garden,bridge,wet,roofWet=wet,bridgeWet=wet}:Retrofit)=>{
    a.switchTo(roof)
    b.switchTo(garden)
    c.switchTo(bridge)
    soil.material.color.copy(dry).lerp(saturated,roofWet)
    water.visible=wet>.001
    water.position.y=-.402+.387*wet
    beds.visible=bridgeWet>.001
    beds.position.y=.365+.11*bridgeWet
    surface.opacity=.64*smooth(bridgeWet/.15)
  }
}
