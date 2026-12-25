import * as T from 'three'

type XYZ = [number, number, number]
type ZY = [number, number]

const stone = 0xd1ccc0, light = 0xf2eddb, seam = 0x858e8a, wet = 0x737f7f
const blue = 0x477789, glass = 0x24495a, steel = 0x415b65, red = 0xc83e28
const rail = 0xeda938, charcoal = 0x263939
const unit = new T.BoxGeometry()
const Y = new T.Vector3(0, 1, 0)
const v = (p: XYZ) => new T.Vector3(...p)

// One mipmapped tile shared by the fixed and removable concrete blocks. Seepage
// follows vertical joints. Finer aggregate and formwork marks fade in the distance.
function concreteMap(){
  const size=384
  const rgba=new Uint8Array(size*size*4)
  let seed=113
  const random=()=>((seed=seed*16807%2147483647)/2147483647)
  const lattice=Float32Array.from({length:128*128},random)
  const noise=(x:number,y:number,nx:number,ny:number)=>{
    const u=x*nx,w=y*ny,i=Math.floor(u),j=Math.floor(w),a=u-i,b=w-j
    const line=(row:number)=>{
      const off=(row%ny)*128
      return lattice[off+i%nx]!*(1-a)+lattice[off+(i+1)%nx]!*a
    }
    return line(j)*(1-b)+line(j+1)*b
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=i/size,y=j/size,dx=i%96,dy=j%48
    const joint=(dx===0?72:dx===1?-9:0)+(dy===0?54:dy===1?-12:0)
    const variation=.45*noise(x,y,7,10)+.35*noise(x,y,33,31)+.2*random()
    const bleed=Math.max(0,noise(x,y,72,3)*1.25+noise(x,y,12,4)-1.26)
    const streak=(56+68*Math.exp(-Math.min(dx,96-dx)*.21))*bleed
    const base=160+72*variation+21*lattice[Math.floor(j/48)*4+Math.floor(i/96)]!-joint-streak
    const o=4*(j*size+i)
    rgba[o]=base;rgba[o+1]=base+3;rgba[o+2]=base+2+Math.min(5,streak*.17);rgba[o+3]=255
  }
  // A constant white texel for painted steel, lights and other untextured parts.
  rgba.fill(255,0,4)
  const map=new T.DataTexture(rgba,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}

// Bake details once. One draw for each independently visible or rotating assembly.
class Batch {
  private concrete?:T.DataTexture
  constructor(concrete?:T.DataTexture){this.concrete=concrete}
  private pos: number[] = []
  private rgb: number[] = []
  private ix: number[] = []
  private textured: boolean[]=[]
  private vec = new T.Vector3()
  private tint = new T.Color()
  private matrix = new T.Matrix4()

  add(g: T.BufferGeometry, color: number, m?: T.Matrix4) {
    const p = g.getAttribute('position')
    const offset = this.pos.length / 3
    this.tint.setHex(color)
    const isStone=!!this.concrete&&Math.abs(this.tint.r-this.tint.b)<.21&&this.tint.r>.15
    for (let i = 0; i < p.count; i++) {
      this.vec.fromBufferAttribute(p, i)
      if (m) this.vec.applyMatrix4(m)
      this.pos.push(this.vec.x, this.vec.y, this.vec.z)
      if(this.concrete)this.textured.push(isStone)
      // Sky reflection at the top of each bank of windows.
      if(color===glass){
        const t=p.getY(i)+.5
        const tone=.89+.1*Math.cos(this.vec.x*1.58)+.084*Math.cos(this.vec.x*.69)
        this.rgb.push(this.tint.r+.11*t*tone,this.tint.g+.22*t*tone,this.tint.b+.28*t*tone)
      }else if(color===0x357f95||color===0x3a788b){
        const gain=1.45-.58*T.MathUtils.smoothstep(this.vec.z,6.9,9.7)
        this.rgb.push(this.tint.r*gain,this.tint.g*gain,this.tint.b*gain)
      }else if(isStone){
        const {x,y,z}=this.vec
        const foot=1-.39*T.MathUtils.smoothstep(4-y,0,2.8)
        const shade=1-(z>0&&z<4.8?.17*Math.exp(-Math.abs(y-7.4)*.7):0)
        const gain=1.09*foot*shade*(1+.027*Math.sin(x*3.7))
        this.rgb.push(this.tint.r*gain,this.tint.g*gain,this.tint.b*gain)
      }else this.rgb.push(this.tint.r, this.tint.g, this.tint.b)
    }
    if (g.index) {
      for (const i of g.index.array) this.ix.push(i + offset)
    } else {
      for (let i = 0; i < p.count; i++) this.ix.push(i + offset)
    }
    if (g !== unit) g.dispose()
  }

  box(x:number, y:number, z:number, w:number, h:number, d:number, color:number) {
    this.add(unit, color, this.matrix.makeScale(w, h, d).setPosition(x, y, z))
  }

  beam(a:XYZ, b:XYZ, width:number, color:number, depth = width) {
    const p = v(a), q = v(b)
    const dir = q.clone().sub(p)
    const rot = new T.Quaternion().setFromUnitVectors(Y, dir.clone().normalize())
    this.add(unit, color, this.matrix.compose(p.lerp(q, .5), rot, new T.Vector3(width, dir.length(), depth)))
  }

  section(from:number, to:number, zy:ZY[], color:number) {
    const shape = new T.Shape(zy.map(([z,y]) => new T.Vector2(-z,y)))
    this.add(new T.ExtrudeGeometry(shape, { bevelEnabled:false, depth:to-from }).rotateY(Math.PI/2).translate(from,0,0), color)
  }

  finish(root:T.Group, name:string) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    g.setIndex(this.ix)
    g.computeVertexNormals()
    if(this.concrete){
      const uv:number[]=[],n=g.getAttribute('normal')
      const plain=.5/this.concrete.image.width
      for(let i=0;i<this.textured.length;i++){
        const x=this.pos[i*3]!,y=this.pos[i*3+1]!,z=this.pos[i*3+2]!
        if(!this.textured[i])uv.push(plain,plain)
        else uv.push((Math.abs(n.getX(i))>.74?z:x)/7.04+.07,(Math.abs(n.getY(i))>.8?z:y)/8.32)
      }
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    }
    const m = new T.Mesh(g, new T.MeshLambertMaterial({vertexColors:true,map:this.concrete??null}))
    if(this.concrete)m.castShadow=m.receiveShadow=true
    m.name = name
    root.add(m)
    return m
  }
}

function crane(b:Batch,x:number,s:number) {
  // Paired bogies, two converging portal frames and a cantilever over each face.
  const y=(h:number)=>14.15+h*s
  const enamel=0xe44726, underside=0x8f281c
  for(const d of [-1,1]){
    const u=x+d*1.06*s
    for(const k of [-1,1]){
      const z=-.55+k*.96
      b.box(u,y(.17),z,.94*s,.34,.36,steel)
      b.box(u,y(.42),z,.74*s,.22,.34,rail)
      b.beam([u,y(.53),z],[x+d*.83*s,y(3.59),-.55+k*.74],.36*s,enamel,.31)
      b.box(u,y(.69),z,.44*s,.31,.36,underside)
      b.box(u,y(.91),z,.39*s,.16,.32,light)
      b.beam([u,y(1.97),z-k*.1],[x+d*.17*s,y(3.62),-.55+k*.74],.13*s,red)
      b.beam([u,y(2.59),z-k*.16],[u,y(3.75),-.55+k*2.15*s],.13*s,red)
    }
    b.box(u,y(3.63),-.55,.42*s,.49*s,5.49*s,underside)
    b.box(u,y(3.86),-.55,.49*s,.55*s,5.51*s,enamel)
    b.box(u,y(4.18),-.55,.61*s,.125,5.59*s,rail)
    b.box(x,y(3.72),-.55+d*.9,2.28*s,.54*s,.34,red)
    b.box(x,y(3.85),-.55+d*2.61*s,2.58*s,.46*s,.23,enamel)
    b.beam([u,y(1.39),-1.43],[u,y(3.58),.19],.114,red)
    b.beam([u,y(1.39),.33],[u,y(3.58),-1.3],.114,red)
    b.box(x+d*.42*s,y(2.64),-.55+2.13*s,.047,2.24*s,.048,steel)
    b.box(u,y(4.48),-.55,.053,.063,5.37*s,rail)
    for(let j=-2;j<=2;j++)b.box(u,y(4.34),-.55+j*1.25*s,.045,.35,.046,steel)
  }
  b.box(x,y(4.44),-.67,2.08*s,.39*s,2.21*s,red)
  b.box(x,y(4.85),-.66,1.92*s,.51*s,1.84*s,0xfff2d6)
  b.box(x,y(5.16),-.65,2.15*s,.17,2.03*s,enamel)
  b.box(x,y(4.9),-.66+.924*s,1.64*s,.28,.06,glass)
  b.box(x,y(1.55),-.55+2.13*s,1.05*s,.28,.21,rail)
  b.box(x,y(1.35),-.55+2.13*s,.36,.21,.15,steel)
  b.box(x+.82*s,y(3.16),-.55+1.65*s,.95*s,.84*s,.92*s,light)
  b.box(x+.82*s,y(3.19),-.55+1.65*s,.98*s,.43*s,.97*s,glass)
  b.box(x+.82*s,y(2.77),-.55+1.65*s,1.01*s,.11,.97*s,enamel)
}

// Small inspection vehicles provide moving scale cues on the crest roadway.
function traffic(root:T.Group){
  function vehicle(bus:boolean){
    const b=new Batch()
    const w=bus?1.74:1.31
    b.box(0,.23,0,w,.23,.53,bus?0xf8f0d1:0xe6a337)
    b.box(0,.128,0,w-.06,.12,.51,0x293e44)
    if(bus){
      b.box(0,.409,0,w-.024,.23,.51,glass)
      b.box(0,.553,0,w,.084,.54,light)
      b.box(0,.31,0,w,.074,.57,0x2a82ab)
      for(let x=-.66;x<.8;x+=.295)b.box(x,.412,0,.053,.21,.54,light)
    }else{
      b.box(.392,.41,0,.454,.26,.51,glass)
      b.box(.392,.554,0,.52,.09,.54,light)
      b.box(-.24,.464,0,.88,.315,.58,0xf5ae29)
      b.box(-.24,.615,0,.91,.057,.59,0xffdc74)
    }
    for(const d of [-1,1]){
      b.add(new T.CylinderGeometry(.115,.115,.591,10).rotateX(Math.PI*.5).translate(d*w*.31,.115,0),0x1b292e)
      b.box(w*.496,.246,d*.16,.042,.093,.105,0xfff9da)
      b.box(-w*.496,.232,d*.17,.04,.108,.095,0xe54022)
    }
    return b.finish(root,bus?'坝顶通勤车':'坝顶巡检车')
  }
  const bus=vehicle(true),truck=vehicle(false)
  truck.rotation.y=Math.PI
  return (time:number,cut:boolean)=>{
    const update=(mesh:T.Mesh,sign:number,phase:number)=>{
      const speed=sign>0?1.17:1.59
      const x=((phase+speed*time)%70-35)*sign
      const scale=Math.min(T.MathUtils.smoothstep(34.9-Math.abs(x),0,1.3),cut?T.MathUtils.smoothstep(21.45-x,0,1.4):1)
      mesh.visible=scale>.001
      mesh.scale.setScalar(scale)
      mesh.position.set(x,14.055,-.55+sign*.39)
    }
    update(bus,1,13.7)
    update(truck,-1,22.5)
  }
}
function road(b:Batch, a:number, c:number) {
  const x=(a+c)/2, w=c-a
  b.box(x,13.81,-.55,w,.38,2.9,light)
  b.box(x,14.024,-.55,w,.055,1.74,0x7c8381)
  for(const side of [-1,1]) {
    b.box(x,14.08,-.55+side*.96,w,.13,.09,steel)
    b.box(x,14.09,-.55+side*1.37,w,.21,.15,stone)
    b.box(x,14.33,-.55+side*1.37,w,.055,.055,rail)
    for(let i=a+.12; i<c; i+=.91) b.box(i,14.235,-.55+side*1.37,.055,.22,.055,steel)
  }
  for(let i=a+.4; i<c-.3; i+=1.2) b.box(i,14.06,-.55,.59,.019,.065,light)
  for(let i=a+1;i<c-.4;i+=4.7) {
    b.box(i,14.52,.52,.052,1.02,.052,steel)
    b.box(i,15.02,.39,.071,.08,.34,steel)
  }
}

function tower(b:Batch,x:number,z:number) {
  for(const side of [-1,1]) {
    for(const k of [-1,1]) {
      b.beam([x+side*.59,8,z+k*.47],[x+side*.12,12.35,z+k*.1],.082,steel)
      for(let i=0;i<3;i++) {
        const h=8.35+i, r=.56-i*.11
        b.beam([x+side*r,h,z+k*r*.8],[x-side*(r-.11),h+1,z+k*(r-.11)*.8],.047,steel)
        b.beam([x+side*r,h,z+k*r*.8],[x+side*(r-.11),h+1,z-k*(r-.11)*.8],.047,steel)
      }
    }
    b.box(x,11.5+side*.62,z,.14,.11,2.64,steel)
    for(const k of [-1,1]) b.box(x,11.26+side*.62,z+k*1.2,.104,.5,.12,blue)
  }
}

// A dark eave, a standing seam roof, and a continuous high window over the
// machine hall. The service galleries beneath run between the stair towers.
function hallRoof(b:Batch,from:number,to:number,span:number,side:number){
  const w=to-from,x=(from+to)/2
  const crest=side===1?0x357f95:0x3a788b
  b.box(x,7.09,6.54,w,.28,6.57,0x344853)
  b.box(x,7.22,6.59,w,.137,6.7,light)
  b.section(from,to,[[3.26,7.27],[3.26,7.42],[6.08,8.17],[6.96,8.17],[9.95,7.41],[9.95,7.27]],crest)
  b.box(x,7.335,9.93,w,.175,.146,0x205267)
  b.box(x,7.408,9.85,w,.062,.34,0x719dab)
  b.box(x,8.185,6.48,w,.43,1.05,0x224858)
  b.box(x,8.24,7.02,w,.23,.065,0x80b3ba)
  b.section(from,to,[[5.79,8.36],[5.79,8.45],[6.43,8.58],[7.24,8.44],[7.24,8.36]],0x4f8c9d)
  b.box(x,8.43,7.24,w,.106,.087,0xa2c5ca)
  const steps=Math.round(w/span)*2
  for(let i=0;i<steps;i++){
    const x=from+(i+.42)*w/steps
    const tone=i%4===1?0x6598a8:0x467f93
    b.beam([x,7.46,3.28],[x,8.19,6.05],.044,tone,.056)
    b.beam([x,8.19,6.95],[x,7.47,9.69],.054,tone,.072)
    b.box(x,8.24,7.054,.063,.26,.078,0x243f51)
  }
  for(const z of [3.37,9.78])b.box(x,7.05,z,w,.17,.15,0x1f3844)
}

function stair(b:Batch,x:number,y:number,z:number,direction:number,steps:number){
  const run=.218, rise=.145
  const end=x+direction*steps*run
  b.beam([x,y-.108,z],[end,y+steps*rise-.108,z],.182,0x6a7978,.717)
  for(let j=0;j<steps;j++){
    b.box(x+direction*(j+.5)*run,y+rise*(j+.5),z,run+.003,rise,.74,j%2?0xe2dcca:0xc0b9a7)
    if(j%3===0)b.box(x+direction*(j+.5)*run,y+(j+1)*rise+.17,z+.355,.045,.355,.043,steel)
  }
  b.beam([x,y+.42,z+.355],[end,y+steps*rise+.42,z+.355],.057,rail)
  b.box(end+direction*.38,y+steps*rise-.041,z,.79,.154,1.03,light)
}

// Plant service and assembly bays at the abutments. A recessed stairwell
// interrupts the long band of glazing, with each floor articulated in relief.
function switchHouse(b:Batch,x:number,side:number,w:number,top:number){
  const base=3.25, h=top-base
  b.box(x,base+h/2,6.62,w,h,6.23,0xd0d2c7)
  b.box(x,top-.46,6.63,w+.05,.76,6.31,0x6c8c98)
  b.box(x,top-.05,6.72,w+.28,.18,6.65,light)
  b.box(x,top+.078,6.74,w+.068,.092,6.36,0x4c7580)
  b.box(x,top+.255,5.93,w*.62,.27,2.58,0xd0d1be)
  b.box(x,top+.43,5.93,w*.69,.108,2.74,0xaabdbd)
  const wing=x+side*w*.285
  b.box(wing,base+h*.55,9.86,w*.31,h*.95,.58,0x354c58)
  b.box(wing,base+h*.52,10.17,w*.217,h*.88,.09,glass)
  b.box(wing,top+.09,9.86,w*.36,.22,.89,light)
  for(let j=1;j<5;j++){
    const y=base+j*h*.193
    b.box(x-side*w*.151,y,9.775,w*.55,.558,.18,glass)
    b.box(x-side*w*.151,y+.33,9.86,w*.62,.092,.29,light)
    b.box(wing,y,10.23,w*.265,.085,.12,light)
  }
  for(const d of [-1,1])b.box(wing+d*w*.137,base+h*.49,10.168,.106,h,.173,light)
  b.box(x-side*w*.16,3.85,9.87,w*.44,1.22,.16,0x526b75)
  b.box(x-side*w*.16,4.49,10.11,w*.56,.113,.75,light)
  for(let k=-1;k<=1;k++)b.box(x+k*w*.224,top+.204,8.45,w*.16,.21,.77,steel)
  b.box(x+side*w*.14,top+.926,5.54,.046,1.11,.043,steel)
  b.box(x+side*w*.14,top+1.53,5.54,.098,.117,.093,red)
}

function tailCrane(b:Batch,x:number){
  for(const side of [-1,1]){
    for(const z of [9.97,10.99]){
      const u=x+side*.664
      b.box(u,3.466,z,.58,.21,.17,steel)
      b.beam([u,3.52,z],[x+side*.54,5.33,10.48+(z-10.48)*.68],.164,0xec6c2d)
    }
    b.box(x+side*.57,5.45,10.57,.29,.24,2.1,red)
    b.box(x,5.42,10.5+side*.39,1.26,.23,.2,0xf5782b)
  }
  b.box(x,5.66,10.63,1.24,.18,.98,rail)
  b.box(x,5.84,10.64,.89,.29,.72,light)
  b.box(x,5.87,11.02,.67,.16,.06,glass)
  b.box(x,6.02,10.64,1,.1,.84,red)
}

// The left bank is +X when looking downstream along +Z.
function powerhouse(b:Batch,side:number,first:number,end:number,n:number) {
  const span=24.64/n
  const start=9.14+first*span,stop=9.14+end*span
  const w=stop-start,u=side*(start+stop)/2
  const from=u-w/2,to=u+w/2
  // Slot-like tailrace openings below a connected cantilevered gallery.
  b.box(u,.452,7.07,w,4.586,6.82,0x526567)
  b.box(u,2.68,7.46,w,.46,6.91,0x8c918b)
  b.box(u,2.937,7.39,w,.172,7.14,0x384e52)
  b.box(u,3.094,7.4,w,.244,7.65,0xdfdace)
  b.box(u,3.238,10.465,w,.058,1.427,0x7f8987)
  b.box(u,3.18,11.21,w,.137,.108,0xebe2cd)
  b.box(u,3.538,11.188,w,.055,.065,rail)
  for(const z of [9.97,10.99])b.box(u,3.32,z,w,.082,.085,steel)
  // Recess the glazing behind pale fins. The upper hall is wider than the
  // low side annex and casts a deep shadow on the access gallery.
  b.box(u,5.125,6.172,w,3.86,5.64,0xbfc0b1)
  b.box(u,5.948,9.016,w,2.188,.118,0x193c51)
  b.box(u,4.654,9.166,w,.325,.56,0x415963)
  b.box(u,4.485,9.369,w,.133,.876,light)
  b.box(u,4.30,9.167,w,.242,.68,0x687777)
  b.box(u,3.808,9.093,w,.68,.25,0x294858)
  b.box(u,3.397,9.143,w,.197,.48,0xc8c4b4)
  b.box(u,6.865,9.106,w,.23,.21,0x203741)
  for(const y of [5.092,6.027,6.642])b.box(u,y,9.19,w,.051,.091,0x8eafbb)
  const low=first===0?1.97:0,high=end===n?3.79:0
  hallRoof(b,from+(side===1?low:high),to-(side===1?high:low),span,side)
  for(let i=first;i<end;i++){
    const x=side*(9.14+(i+.5)*span),edge=x-side*span*.464
    // Twin outlet bays, side piers, guide rollers and warning markings.
    b.box(x,1.22,10.53,span*.89,2.4,.16,0x152d33)
    b.box(x,1.37,10.64,.13,2.16,.19,0x8b9a95)
    b.section(edge-.137,edge+.137,[[10.42,-.18],[10.42,2.85],[10.86,2.85],[10.86,2.25],[11.36,.98],[11.36,-.18]],0xadaba1)
    b.box(edge,3.392,11.183,.057,.32,.065,steel)
    b.box(edge,2.82,10.953,.3,.192,.082,i%2?rail:0xc65334)
    b.box(x,6.065,9.10,span*.839,1.82,.087,glass)
    b.box(x,3.837,9.248,span*.764,.53,.136,glass)
    b.box(x,6,9.215,.051,1.9,.128,0x9bb6b7)
    b.box(edge,5.96,9.275,i%3?.125:.239,2.41,.555,0xe3e5dc)
    b.box(edge,4.036,9.362,.163,1.424,.334,0xd7d4c5)
    if(i%3===0||i===first){
      b.box(edge,5.256,9.58,.229,3.586,.152,light)
      b.box(edge,5.13,9.68,.139,.192,.15,steel)
    }
    // The rounded pressure-pipe encasements run down the sloping dam face.
    const shade=[0xaca99d,0x989e9a,0xadafa7,0xb1ada2][i%4]!
    b.section(x-span/2,x+span/2,[[-1.98,-2],[-1.98,13.7],[.79,13.7],[1.11,11.52],[4.18,5],[4.18,-2]],shade)
    const r=span*.347
    const jacket=(radius:number,h:number,y:number,color:number)=>{
      const z=1.01+(11.8-y)*.54
      b.add(new T.CylinderGeometry(radius,radius,h,12,1,false,-Math.PI*.5,Math.PI)
        .rotateX(-.495).translate(x,y,z),color)
    }
    jacket(r,4.98,9.21,i%4===0?0xc9c5ba:0xd4d3ca)
    for(const h of [8.94,10.73])jacket(r+.037,.09,h,0x9d9e94)
    b.box(x,12.445,1.025,span*.71,1.06,.38,0x304656)
    b.box(x,12.496,1.236,span*.55,.78,.093,0x637f89)
    b.box(x,13.11,1.093,span*.823,.173,.69,light)
    b.box(x,12.134,1.317,span*.57,.113,.19,steel)
    b.box(edge,13.21,1.12,.17,.956,.52,stone)
    b.box(edge,11.956,1.667,.066,.31,.056,steel)
  }
  // Continuous service bridge above the pressure pipes.
  b.box(u,11.67,1.466,w,.223,.782,0x505e5e)
  b.box(u,11.79,1.478,w,.13,.864,light)
  b.box(u,12.11,1.667,w,.053,.063,rail)
  if(first===0){
    switchHouse(b,side*10.17,side,2.13,side===1?8.88:9.18)
    b.box(side*9.07,6.38,6.763,.117,1.46,4.23,glass)
    b.box(side*9.01,6.38,6.763,.123,.066,4.25,0xb7c8c5)
    for(let j=0;j<=6;j++)b.box(side*9.003,6.38,4.65+j*.705,.115,1.51,.088,light)
    b.box(side*8.995,7.13,6.763,.27,.142,4.52,light)
    stair(b,side*13.41,3.28,10.41,-side,9)
  }
  if(end===n){
    switchHouse(b,side*31.86,side,3.95,side===1?9.57:8.99)
    stair(b,side*27.77,3.28,10.42,side,9)
    b.section(side===1?stop:-35,side===1?35:-stop,[[-2,-2],[-2,13.72],[.84,13.72],[4,5],[4,-2]],stone)
    b.box(side*34.33,3.34,6.79,1.25,7.4,6.37,stone)
    b.box(side*34.33,7.106,6.79,1.31,.18,6.41,light)
  }
  if(side<0){
    tailCrane(b,-16.7)
    tailCrane(b,-24.42)
  }else if(first===0)tailCrane(b,18.49)
  else tailCrane(b,26.29)
  // Keep transformer banks behind the pitched roof. Concentrating equipment
  // on the rear service strip leaves the long blue roof readable from above.
  for(let i=first;i<end;i+=2){
    const x=side*(9.14+(i+.67)*span)
    b.box(x,7.91,3.96,1.72,.39,.99,0x384f56)
    b.box(x,8.182,3.96,1.67,.208,1.06,0xc5ccc7)
    for(let k=-1;k<=1;k++){
      b.box(x+k*.53,8.54,3.98,.122,.51,.161,0x784127)
      b.box(x+k*.53,8.83,3.98,.204,.093,.186,rail)
    }
  }
  const a=start+(first===0?3.25:2.37), c=stop-(end===n?4.45:1.36)
  for(const p of [a,c])tower(b,side*p,5.57)
  for(const k of [-1,1])for(const h of [10.63,11.87]){
    const line=(t:number):XYZ=>[side*(a+(c-a)*t),h-2*t*(1-t),5.57+k*1.2]
    for(let i=0;i<8;i++)b.beam(line(i/8),line((i+1)/8),.035,steel)
  }
}
const step=.756

function overflow(b:Batch) {
  b.section(-8.7,8.7,[[-2,-2],[-2,13.7],[.42,13.7],[.47,11.6],[2.76,5],[3.85,3.96],[5.1,3.59],[5.1,-2]],0x6e7879)
  for(let i=-11;i<=11;i++) {
    const x=i*step
    b.section(x-.152,x+.152,[[.39,13.64],[1.23,13.64],[1.48,12.35],[1.48,10.1],[2.94,5.64],[3.91,4.8],[3.91,4.02],[2.55,4.05],[.39,10.6]],i%2?stone:0xc4bfb2)
    b.section(x-.091,x+.091,[[1.31,11.87],[1.65,11.87],[1.77,10.26],[2.93,6.42],[3.33,5.53],[2.82,5.53],[1.36,9.94]],0xbab8a9)
    b.box(x,4.43,3.96,.59,1.37,.18,charcoal)
    b.box(x,5.19,3.85,.69,.21,.55,light)
    b.box(x,4.43,4.063,.44,1.2,.065,0x293d47)
    b.box(x,5.47,3.98,.058,.38,.055,steel)
    // Staggered flip buckets and rounded noses direct flow away from the dam toe.
    const nose=i%2?5.83:5.54
    b.section(x-.325,x+.325,[[3.92,3.88],[4.81,3.72],[5.13,3.74],[nose,3.916],[nose,3.55],[5.32,3.18],[4.97,2.27],[4.31,2.23],[3.92,2.67]],0x8f9998)
    b.beam([x,3.77,5.14],[x,3.949,nose],.623,0xdad5c8,.081)
    b.box(x,3.69,nose,.641,.226,.102,0x6b7574)
    b.box(x,2.18,5.135,.66,1.87,.145,0x506363)
    b.box(x,12.85,1.48,.245,.69,.09,wet)
    if(i===11) continue
    const m=x+step/2
    b.box(m,12.18,.85,.465,2.9,.84,0x1d3139)
    b.box(m,11.42,1.28,.421,1.28,.054,0x407286)
    for(const y of [11.15,11.62,12.12]) b.box(m,y,1.321,.41,.065,.074,0x869b9c)
    b.section(m-.231,m+.231,[[.71,10.86],[1.19,10.86],[1.34,10.07],[2.63,5.89],[3.25,4.96],[3.84,4.67],[3.77,3.8],[2.71,4.15],[.73,9.17]],i%3?0x858f8c:0x7d8986)
    b.section(m-.074,m+.074,[[4.31,-.45],[4.31,4.69],[5.28,4.41],[5.86,4.08],[5.85,3.5],[5.45,2.38],[5.39,-.45]],0xb3b5a8)
  }
  b.box(0,5.63,3.98,17.4,.061,.063,rail)
  b.box(0,5.05,3.909,17.34,.153,.45,0x655e53)
  b.box(0,13.63,1.37,17.42,.25,.91,0x566162)
  b.box(0,13.795,1.38,17.45,.125,1.02,light)
  b.box(0,14.08,1.818,17.45,.053,.067,rail)
  for(let i=-11;i<=11;i++)b.box(i*step,13.961,1.818,.051,.236,.066,steel)
  for(const s of [-1,1]) {
    b.section(s*8.92-.33,s*8.92+.33,[[-2.04,-2],[-2.04,13.7],[1.22,13.7],[4.76,6.17],[8,4.71],[15.2,3.29],[15.2,-2]],stone)
    b.section(s*8.915-.49,s*8.915+.49,[[.82,13.5],[1.57,13.5],[2.45,11.05],[2.45,9.61],[1.7,9.61]],light)
    b.box(s*8.915,10.866,2.471,.71,1.15,.113,glass)
    b.box(s*8.915,11.54,2.481,1.061,.145,.513,0x6a7a7b)
    b.beam([s*8.92,6.17,4.73],[s*8.92,4.71,8],.75,light,.224)
    b.beam([s*8.92,4.71,8],[s*8.92,3.29,15.2],.73,light,.22)
    b.beam([s*8.92,6.53,4.73],[s*8.92,5.07,8],.058,rail)
    for(let i=0;i<4;i++)b.box(s*8.92,6.36-i*.365,4.74+i*.815,.065,.36,.069,steel)
    b.beam([s*8.92,5.07,8],[s*8.92,3.65,15.2],.058,rail)
    for(let i=0;i<=7;i++)b.box(s*8.92,4.91-i*.197,8+i,.065,.34,.069,steel)
    b.add(new T.CylinderGeometry(.342,.46,5.27,12).translate(s*8.92,.79,15.21),0xa7aa9f)
    b.add(new T.CylinderGeometry(.426,.42,.29,12).translate(s*8.92,3.512,15.21),rail)
    b.add(new T.CylinderGeometry(.145,.196,.64,10).translate(s*8.92,3.971,15.21),red)
    b.box(s*8.92,4.336,15.21,.275,.167,.275,light)
  }
}

export function dam(root:T.Group) {
  const concrete=concreteMap()
  const fixed=new Batch(concrete), cover=new Batch(concrete)
  overflow(fixed)
  road(fixed,-35,21.46)
  road(cover,21.46,35)
  powerhouse(fixed,-1,0,12,12)
  powerhouse(fixed,1,0,7,14)
  powerhouse(cover,1,7,14,14)
  for(const [x,scale] of [[-26.9,.98],[-6.22,1.19],[2.18,1.22],[28.62,1.04]] as const)crane(x>21?cover:fixed,x,scale)
  fixed.finish(root,'混凝土重力坝 · 泄洪坝段与发电厂房')
  const closed=cover.finish(root,'左岸厂房外壳')
  const flow=discharge(root)
  const show=generator(root)
  const drive=traffic(root)
  return (up:number,down:number,spill:number,power:number,clock:number,inspect:boolean) => {
    closed.visible=!inspect
    flow(up,down,spill,power,clock,inspect)
    drive(clock,inspect)
    show(down,power,clock,inspect)
  }
}

function discharge(root:T.Group) {
  // Lanes are interleaved so small releases stay separated across the spillway.
  const order=[0,-5,5,-9,9,-2,2,-7,7,-11,11,-4,4,-8,8,-1,1,-6,6,-3,3,-10,10]
  // 对称闸孔分批开启，最后一对的射流截面和水雾随开度连续变化。
  const aperture=(lane:number)=>Math.ceil(order.indexOf(lane)/2)
  const travel=11.8
  const vertices:number[]=[], colors:number[]=[], indices:number[]=[]
  for(const i of order) {
    const offset=vertices.length/3
    for(let j=0;j<=30;j++) for(let k=0;k<8;k++) {
      const a=k*Math.PI/4
      vertices.push(i*step,j/30,i)
      colors.push(Math.cos(a),Math.sin(a),aperture(i))
      const n=offset+j*8+k, m=offset+j*8+((k+1)%8)
      if(j<30) indices.push(n,n+8,m,m,n+8,m+8)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setAttribute('profile',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  const uniforms={time:{value:0},low:{value:0},reach:{value:7},amount:{value:0},power:{value:0},cut:{value:0}}
  const common=`
    uniform float time,low,reach,amount,power,cut;
    float opening(float pairIndex) { return smoothstep(pairIndex,pairIndex+.8,amount*${travel}); }
    float flight(float lane) { return reach*(1.+.059*mod(abs(lane),3.)); }
    float heel(float u) { return mix(4.32,low-1.03,u*u)+3.65*u*(1.-u); }
  `
  const jet=new T.Mesh(g,new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,
    vertexShader:common+`
      attribute vec3 profile;
      varying vec4 v;
      void main(){
        float t=position.y;
        float u=max(0.,(t-.14)/.86);
        // 流量影响抛射距离。水纹以距闸孔的实际距离计相位，减小泄量时不倒放。
        float run=min(1.,t/.14)*1.27+u*flight(position.z);
        float phase=position.z*1.47+time*6.2-run*2.15;
        float turbulence=sin(phase+profile.x*3.)*.074+sin(phase*1.69+profile.y*4.)*.043;
        float h=heel(u)+.19*max(0.,1.-t/.14);
        float swell=.23*t+u*.55;
        float width=.268+swell*(.92+.24*amount)+turbulence*t;
        float depth=.396+swell*.31+turbulence*t;
        // Broad rectangular fans emerge from the gates. The aerated sheets
        // spread, break up and reach the tailwater at staggered distances.
        vec2 edge=sign(profile.xy)*pow(abs(profile.xy),vec2(.53))*opening(profile.z);
        vec3 p=vec3(position.x+width*edge.x+.092*u*sin(phase*.73),
          h+depth*edge.y+turbulence*u,4.10+run);
        if(p.z<15.2)p.x=clamp(p.x,-8.56,8.56);
        v=vec4(t,profile.y,phase,profile.x);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec4 v;
      void main(){
        float ripples=sin(v.w*12.+v.z*.85)+.53*sin(v.w*24.-v.z*.39)+.46*sin(v.z*1.74+v.w*9.);
        float f=.30+.206*v.y+.224*v.x+.142*ripples;
        f+=.08*sin(v.w*5.+v.x*23.)+.058*cos(v.w*19.-v.z);
        gl_FragColor=vec4(mix(vec3(.036,.235,.31),vec3(.98,1.,1.),smoothstep(.02,.94,f)),1.);
        #include <colorspace_fragment>
      }`
  }))
  jet.frustumCulled=false
  jet.name='深孔挑流'
  root.add(jet)

  const foam:number[]=[], seeds:number[]=[], faces:number[]=[], gates:number[]=[]
  let seed=947
  const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647)
  function puff(lane:number,x:number,kind:number,count:number) {
    const pairIndex=aperture(lane)
    for(let i=0;i<count;i++){
      const n=foam.length/3
      const r=rnd(), a=rnd(), b=rnd()
      for(let j=0;j<4;j++){
        foam.push(x,lane,kind)
        gates.push(pairIndex)
        seeds.push(r,a,b,j)
      }
      faces.push(n,n+1,n+2,n,n+2,n+3)
    }
  }
  for(const s of [-1,1])for(let i=0;i<24;i++) puff(0,s*(9.73+i),2,7)
  const base=faces.length
  for(const i of order) {
    puff(i,i*step,0,70)
    puff(i,i*step,1,52)
    puff(i,i*step,3,65)
    puff(i,i*step,4,21)
  }
  const perGate=(faces.length-base)/order.length
  const fg=new T.BufferGeometry()
  fg.setAttribute('position',new T.Float32BufferAttribute(foam,3))
  fg.setAttribute('seed',new T.Float32BufferAttribute(seeds,4))
  fg.setAttribute('pairIndex',new T.Float32BufferAttribute(gates,1))
  fg.setIndex(faces)
  const spray=new T.Mesh(fg,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:common+`
      attribute vec4 seed;
      attribute float pairIndex;
      varying vec2 uv2d;
      varying float a;
      void main(){
        uv2d=vec2((seed.w==1.||seed.w==2.)?1.:-1.,seed.w>1.5?1.:-1.);
        float s=seed.y*2.-1.;
        float lane=position.y;
        float impact=5.37+flight(lane)*.915;
        float t=fract(seed.x+time*(.34+seed.z*.124));
        float size=.24+seed.z*.61;
        a=.55*(1.-smoothstep(.29,1.,t))*smoothstep(0.,.08,t);
        vec3 p;
        if(position.z>3.5){
          // Slowly drifting water mist above the plunge pool.
          t=fract(seed.x+time*(.33+.14*seed.z));
          size=.73+1.24*t;
          p=vec3(position.x+s*(.92+1.34*t), low+.18+t*(1.3+seed.z*2.9),impact-.75+3.2*t);
          a=.15*sin(t*3.14159);
        }else if(position.z>2.5){
          // Fine spindrift follows each jet rather than appearing only on impact.
          float run=14.*fract(seed.x+time*(.43+.10*seed.z));
          t=min(1.,run/flight(lane));
          size=(.094+.40*seed.z)*(.65+t);
          p=vec3(position.x+s*(.41+t*.83),heel(t)+.115+seed.z*.62*t,5.37+run);
          a=(.31+.33*seed.z)*sin(t*3.14159);
        }else if(position.z>1.5){
          p=vec3(position.x+s*.63,low+.115,10.81+t*4.37);
          size*=.86;
          a*=power*.49;
          if(cut>.5 && position.x>21.46)a=0.;
        }else if(position.z>.5){
          t=fract(seed.x+time*.84);
          size=.072+seed.z*.56;
          p=vec3(position.x+s*(.65+1.34*t), low+.09+(2.6+seed.z*8.)*t*(1.-t),impact-1.65+4.85*t);
          a=.6*sin(t*3.14159);
        }else{
          // 退水时白沫仍随水下移，只让活跃区随落点变化。
          float z=8.+19.*fract(seed.x+time*(.174+.063*seed.z));
          float age=(z-impact+.95)/9.7;
          p=vec3(position.x+s*(.94+1.63*age),low+.105,z);
          a=.55*(1.-smoothstep(.29,1.,age))*smoothstep(0.,.08,age);
        }
        if(position.z!=2.) {
          if(p.z<15.25)p.x=clamp(p.x,-8.48,8.48);
          a*=opening(pairIndex)*(1.-.59*amount);
        }
        vec4 mv=modelViewMatrix*vec4(p,1.);
        if(position.z==1.||position.z>2.5)mv.xy+=uv2d*size;
        else mv+=modelViewMatrix*vec4(uv2d.x*size,0.,uv2d.y*size*1.88,0.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 uv2d;
      varying float a;
      void main(){
        float d=dot(uv2d,uv2d);
        float f=1.-smoothstep(.1,.96,d+.08*sin(uv2d.x*12.)*cos(uv2d.y*13.));
        gl_FragColor=vec4(.63+.27*f,.84+.14*f,.95+.05*f,a*f);
        #include <colorspace_fragment>
      }`
  }))
  spray.name='消能区水雾与厂房尾水'
  spray.frustumCulled=false
  spray.renderOrder=8
  root.add(spray)
  return (up:number,down:number,spill:number,power:number,clock:number,inspect:boolean)=>{
    const count=spill>0?Math.min(23,1+2*Math.floor(spill*travel)):0
    uniforms.time.value=clock
    uniforms.low.value=down
    uniforms.amount.value=spill
    uniforms.power.value=power
    uniforms.cut.value=Number(inspect)
    uniforms.reach.value=6.45+spill*3.21+(up-down-8)*.38
    jet.visible=count>0
    g.setDrawRange(0,count*30*8*6)
    fg.setDrawRange(0,base+count*perGate)
  }
}

function generator(root:T.Group) {
  const inside=new T.Group()
  inside.name='发电机组局部剖面'
  root.add(inside)
  const b=new Batch()
  // In section, retain the upstream face at z=0 so the real reservoir meets the intake.
  b.box(28.23,5.91,-1.01,13.54,16.09,1.98,stone)
  b.box(28.23,14.03,-1.01,13.54,.17,2.06,light)
  b.box(28.23,-.82,4.95,13.54,2.04,10,wet)
  b.box(28.23,14.4,-1.75,13.54,.075,.075,rail)
  b.box(28.23,14.16,-.35,13.54,.14,.12,steel)
  for(let j=0;j<8;j++){
    const x=21.56+1.9*j
    b.box(x,14.25,-1.75,.074,.34,.07,steel)
    b.box(x,7.1,-.01,.04,13.6,.04,0x909489)
  }
  b.box(23,8.5,.15,2.66,2.58,.37,steel)
  b.box(23,8.5,.36,2.27,2.18,.12,charcoal)
  for(let i=-5;i<=5;i++)b.box(23+i*.19,8.5,.45,.067,2.15,.083,0x7e9698)
  const path=new T.CatmullRomCurve3([
    new T.Vector3(23,8.5,.45),new T.Vector3(23,8.34,1.24),new T.Vector3(23,6.5,2.35),
    new T.Vector3(23,3.47,3.83),new T.Vector3(23,2.78,4.87),new T.Vector3(23,2.78,5.92)
  ])
  // 直接沿弯管的弧长坐标绘制流纹。停机保留管中的静水，金色表示能量传递方向。
  const running={value:0}, waterTime={value:0}, electricTime={value:0}
  function conduit(tube:T.CatmullRomCurve3,radius:number,wire=false,start=0){
    const geometry=new T.TubeGeometry(tube,52,radius,wire?10:28)
    const material=new T.ShaderMaterial({
      uniforms:{elapsed:wire?electricTime:waterTime,running,lengthM:{value:tube.getLength()},start:{value:start}},
      vertexShader:`
        varying vec2 st;
        varying vec3 n;
        varying vec3 ray;
        void main(){
          st=uv;
          vec4 p=modelViewMatrix*vec4(position,1.);
          n=normalMatrix*normal;
          ray=-p.xyz;
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`
        uniform float elapsed,running,lengthM,start;
        varying vec2 st;
        varying vec3 n;
        varying vec3 ray;
        void main(){
          float s=st.x*lengthM+start;
          float facing=max(0.,dot(normalize(n),normalize(ray)));
          float rim=1.-facing;
          vec3 col;
          ${wire?`
          float pulse=fract((s-elapsed*4.6)/4.9);
          float trail=smoothstep(.32,.88,pulse)*(1.-smoothstep(.89,1.,pulse));
          vec3 copper=vec3(.23,.10,.035)*(.5+facing);
          vec3 gold=mix(vec3(.92,.31,.015),vec3(1.,.94,.43),trail);
          col=mix(copper,gold*(.58+.47*facing),running);
          `:`
          float a=6.283185*st.y;
          float u=s-elapsed*3.4;
          float w=a+.042*sin(1.9*u+2.*a)+.058*sin(.8*u-a);
          float glint=pow(max(0.,cos(12.*w+1.4*u)),9.)*smoothstep(.14,.98,sin(2.1*u+5.*a));
          glint+=.6*pow(max(0.,cos(21.*w-.9*u)),12.)*smoothstep(.1,1.,sin(2.7*u-9.*a));
          float stripe=.5+.5*sin(5.*w+.8*u+sin(1.4*u));
          vec3 deep=vec3(.014,.172,.275);
          col=mix(deep,vec3(.025,.52,.62),.28+.52*facing+.17*stripe);
          col+=vec3(.11,.29,.27)*rim*rim;
          col+=vec3(.51,.73,.69)*glint*running;
          col=mix(col*.63,col,running);
          `}
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }`
    })
    const mesh=new T.Mesh(geometry,material)
    mesh.name=wire?'电能输送':'管内水流'
    inside.add(mesh)
  }
  const shell=(tube:T.CatmullRomCurve3, radius:number, flanges:number[])=>{
    conduit(tube,radius)
    // Remove the near half of the steel shell and leave its collars visible.
    const shell=new T.TubeGeometry(tube,42,radius+.14,24)
    const indices:number[]=[]
    const pos=shell.getAttribute('position')
    for(let i=0;i<shell.index!.count;i+=3){
      const a=shell.index!.getX(i),c=shell.index!.getX(i+1),d=shell.index!.getX(i+2)
      if(Math.max(pos.getX(a),pos.getX(c),pos.getX(d))<23.001)indices.push(a,c,d)
    }
    shell.setIndex(indices)
    b.add(shell,0x4e6065)
    const z=new T.Vector3(0,0,1)
    for(const t of flanges){
      const q=new T.Quaternion().setFromUnitVectors(z,tube.getTangentAt(t))
      const p=tube.getPointAt(t)
      b.add(new T.TorusGeometry(radius+.085,.105,8,24).applyQuaternion(q).translate(p.x,p.y,p.z),0x92a7a7)
    }
  }
  shell(path,.78,[.04,.19,.36,.55,.74,.93])
  const tail=new T.CatmullRomCurve3([
    new T.Vector3(23,2.63,6.4),new T.Vector3(23,1.8,6.4),new T.Vector3(23,1.38,6.9),
    new T.Vector3(23,1.34,8.22),new T.Vector3(23,1.34,10.36)
  ])
  shell(tail,.85,[.11,.35,.7,.985])
  b.add(new T.CircleGeometry(.87,24).translate(23,1.34,10.37),0x1e6171)
  b.box(23,2.4,10.15,2.56,.31,1.03,stone)
  for (const s of [-1,1]) {
    b.box(23+s*1.11,1.14,10.15,.3,2.38,1.03,stone)
    b.box(23+s*1.11,2.63,10.39,.073,.34,.085,steel)
    b.box(22.09,3.55,6.4+s*1.42,.48,3.05,.41,stone)
    b.box(21.92,6.38,6.4+s*1.56,.72,3.09,.43,light)
    b.box(21.89,4.8,6.4+s*1.52,.87,.27,.63,steel)
  }
  b.box(23,2.79,10.39,2.43,.068,.078,rail)
  b.box(22.24,4.75,6.42,1.5,.28,3.65,stone)
  b.box(22.15,7.91,7.83,1.85,.37,6.5,light)
  b.box(22.16,8.16,7.83,1.86,.135,6.56,seam)
  function cylinder(y:number,r:number,h:number,color:number) {
    b.add(new T.CylinderGeometry(r,r,h,40).translate(23,y,6.4),color)
  }
  cylinder(2.18,1.21,.14,steel)
  cylinder(3.37,1.28,.14,steel)
  cylinder(3.52,.49,.16,0xbd6d36)
  cylinder(4.65,.49,.24,blue)
  cylinder(4.96,1.56,.31,steel)
  cylinder(6.67,1.56,.31,steel)
  cylinder(6.92,.77,.21,red)
  cylinder(7.07,.66,.105,light)
  // Copper stator coils stand still around the exposed rotor.
  for(let i=-5;i<=5;i++){
    const a=i*Math.PI/8
    const x=23-1.37*Math.cos(a),z=6.4+1.37*Math.sin(a)
    b.box(x,5.81,z,.36,1.37,.32,0xa84624)
    for(let j=0;j<4;j++)b.box(x,5.34+j*.32,z,.385,.126,.34,0xeb8f47)
  }
  for(let i=0;i<18;i++){
    const a=i*Math.PI/9
    b.box(23+1.417*Math.cos(a),6.862,6.4+1.417*Math.sin(a),.115,.1,.12,light)
  }

  // Transformer, radiators, porcelain bushings and a lead to the neighboring pylon.
  b.box(22.22,8.91,9.52,1.28,1.28,1.75,blue)
  b.box(22.22,9.6,9.52,1.38,.16,1.84,light)
  for(let i=0;i<8;i++) b.box(22.93,8.91,8.9+i*.18,.23,1.05,.083,0x94a9a7)
  for(const z of [9.06,9.52,9.98]){
    b.box(22.3,9.96,z,.13,.64,.12,steel)
    for(let i=0;i<3;i++)b.box(22.3,9.82+i*.17,z,.23,.082,.22,0xbb7750)
  }
  const bus=new T.CatmullRomCurve3([
    new T.Vector3(23.31,5.82,7.76),new T.Vector3(23.31,5.82,8.55),
    new T.Vector3(23.31,6.42,9.45),new T.Vector3(23.31,8.82,9.45),new T.Vector3(22.98,8.97,9.45)
  ])
  const cable=new T.CatmullRomCurve3([
    new T.Vector3(22.3,10.23,9.52),new T.Vector3(21.04,10.36,8.07),new T.Vector3(20.10,11.87,6.77)
  ])
  conduit(bus,.105,true)
  conduit(cable,.071,true,bus.getLength()+.9)
  b.finish(inside,'进水口、压力管道、尾水管与升压变压器')
  const rotor=new Batch()
  rotor.add(new T.CylinderGeometry(.224,.224,3.94,20).translate(0,4.51,0),light)
  rotor.add(new T.CylinderGeometry(1.02,1.02,1.41,24).translate(0,5.81,0),0x5b3841)
  rotor.add(new T.CylinderGeometry(.49,.34,.99,24).translate(0,2.81,0),0xd77527)
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6
    const blade=(t:number):XYZ=>[(.37+.76*t)*Math.sin(a+.55*t),2.62+.33*t,(.37+.76*t)*Math.cos(a+.55*t)]
    for(let j=0;j<4;j++)rotor.beam(blade(j/4),blade((j+1)/4),.15,i%2?rail:light,.41)
    rotor.box(1.01*Math.sin(a),5.79,1.01*Math.cos(a),.21,1.3,.23,i%2?0xe05724:rail)
  }
  const r=rotor.finish(inside,'水轮机、主轴与发电机转子')
  r.position.set(23,0,6.4)
  let last=0
  return (_down:number,power:number,time:number,inspect:boolean)=>{
    inside.visible=inspect
    const dt=Math.max(0,Math.min(.1,time-last))
    last=time
    if(!inspect)return
    running.value=power>.001?1:0
    if(!running.value)return
    r.rotation.y+=dt*2.75
    waterTime.value+=dt*(.37+.63*power)
    electricTime.value+=dt
  }
}


