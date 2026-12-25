import * as T from 'three'

type Point = [number,number,number]
const {sin,cos,sqrt,abs,max,min,PI} = Math
const {lerp,clamp} = T.MathUtils

// 以北侧围堤为基线，岛上的输水设施、护坡和库面共用断面。
// 库底保留死库容。0～1 只表示可调蓄部分，图中水面高差经过放大。
const axis = (x:number) => 11.2 + 1.45*(x/30)**2 + .6*sin(x/13)
const half = (x:number) => 4.3*sqrt(max(0,1-(x/30)**2))
const bank = (x:number,side:number) => axis(x)+side*half(x)
const islandEdge = (x:number) => 14 + 13.77*sqrt(max(0,1-(x/30)**2)) + .62*sin(x*.41) + .22*sin(x*.76)
const islandStart = (x:number) => bank(x,1) + 1.21*sqrt(max(0,1-(x/30)**26))
const deck = 1.68, land = 1.06
const gray = 0xbfc5bd, stone = 0x94a399, dark = 0x345066, cream = 0xf4efdf
const blue = 0x26699d, gold = 0xffb231, glass = 0x27617b

// 平台、管线、建筑和农田合成静态网格。闸叶保留独立的升降变换。
class Batch {
  private positions:number[]=[]
  private colors:number[]=[]
  private tint=new T.Color()
  private point=new T.Vector3()
  private vertex(x:number,y:number,z:number){
    this.positions.push(x,y,z)
    this.colors.push(this.tint.r,this.tint.g,this.tint.b)
  }
  quad(a:Point,b:Point,c:Point,d:Point,color:number){
    this.tint.setHex(color)
    for(const v of [a,b,d,b,c,d]) this.vertex(...v)
  }
  part(geo:T.BufferGeometry,x:number,y:number,z:number,w:number,h:number,d:number,color:number,angle=0){
    this.tint.setHex(color)
    const p=geo.getAttribute('position')
    for(let i=0;i<(geo.index?.count??p.count);i++){
      const v=this.point.fromBufferAttribute(p,geo.index?geo.index.getX(i):i)
      this.vertex(x+w*v.x, y+h*v.y*cos(angle)-d*v.z*sin(angle), z+h*v.y*sin(angle)+d*v.z*cos(angle))
    }
  }
  mesh(name:string,material:T.Material){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    geo.computeVertexNormals()
    const mesh=new T.Mesh(geo,material)
    mesh.name=name
    mesh.receiveShadow=true
    return mesh
  }
}

function banks(body:Batch, water:Batch) {
  const xs=Array.from({length:179},(_,i)=>30*sin(PI*(i/178-.5)))
  xs.push(-16.37,-11.63)
  xs.sort((a,b)=>a-b)
  const wall:[number,number,number][]=[
    [0,.49,0x847961],[.32,.89,0xab9a7f],[.53,1.16,0x87968d],
    [.78,1.59,0xeae7d2],[.81,deck,0x868f8f],[1.18,deck,0xdadcca],
    [1.24,deck,0x8fae54],[1.48,1.06,0x677c71],[1.62,-.71,0x677c71],
  ]
  const shore:[number,number,number][]=[
    [0,land,0xaac361],[.21,land,0x92b94e],[.62,land,0x80ac50],
    [1,land,0x6c9a46],[1.22,.89,0xd2b782],[1.68,.1,0xa69b7c],[2.05,-.66,0xa69b7c],
  ]
  const islandPoint=(x:number,r:number,y:number):Point=>{
    const z=islandStart(x)
    const toe=max(0,r-1)
    return [x+toe*(x/30)**13,y,lerp(z,islandEdge(x),min(1,r))+toe]
  }
  for(const x of [-30,30]){
    for(let j=1;j<shore.length;j++){
      const [l,y,color]=shore[j-1]!, [r,h]=shore[j]!
      body.quad(islandPoint(x,l,y),islandPoint(x,r,h),islandPoint(x,r,-.66),islandPoint(x,l,-.66),color)
    }
  }
  for(let i=1;i<xs.length;i++){
    const a=xs[i-1]!,b=xs[i]!
    const north=(x:number):Point=>[x,0,bank(x,-1)]
    const south=(x:number):Point=>[x,0,bank(x,1)]
    water.quad(north(a),south(a),south(b),north(b),0xffffff)
    for(const side of [-1,1]){
      if(side<0 && a>=-16.37 && b<=-11.63) continue
      const p=(x:number,d:number,h:number):Point=>{
        const dx=(x/30)**13
        return [x+d*dx,h,bank(x,side)+side*d*sqrt(max(0,1-dx*dx))]
      }
      for(let j=1;j<wall.length;j++){
        const [l,y,color]=wall[j-1]!, [r,h]=wall[j]!
        body.quad(p(a,l,y),p(a,r,h),p(b,r,h),p(b,l,y),color)
      }
    }
    for(let j=1;j<shore.length;j++){
      const [l,y,color]=shore[j-1]!,[r,h]=shore[j]!
      body.quad(islandPoint(a,l,y),islandPoint(a,r,h),islandPoint(b,r,h),islandPoint(b,l,y),color)
    }
  }
}

function lakeMaterial(){
  return new T.ShaderMaterial({
    uniforms:{phase:{value:0},intake:{value:0},supply:{value:0}},
    vertexShader:`
      varying vec2 loc;
      void main(){
        loc=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 loc;
      uniform float phase,intake,supply;
      float plume(vec2 p,float w,float speed){
        float d=p.x/(w+.22*p.y);
        float front=p.y-speed*phase;
        float streak=.5+.5*sin(8.*front+sin(d*22.)*2.+sin(31.*d+front));
        return (1.-smoothstep(.3,1.,abs(d)))*(1.-smoothstep(.2,3.9,p.y))*
          smoothstep(-.2,.35,p.y)*(.17+.68*pow(streak,5.));
      }
      void main(){
        float a=loc.x/30.;
        float h=loc.y-11.2-1.45*a*a-.6*sin(loc.x/13.);
        float edge=4.3*sqrt(max(0.,1.-a*a))-abs(h);
        float n=sin(loc.x*2.5+phase+sin(loc.y*3.))+.5*cos(loc.x*5.-phase+loc.y);
        float wave=sin(10.*loc.y+n-phase*1.1)+.65*sin(17.*loc.y+n+loc.x*1.4-phase);
        vec3 c=mix(vec3(.033,.26,.33),vec3(.075,.55,.51),1.-smoothstep(.1,2.7,edge+n*.12));
        c+=vec3(.08,.12,.13)*(.21*wave+smoothstep(1.41,1.59,wave));
        float foam=(1.-smoothstep(.04,.2,edge+.05*n))*.49;
        // 入库扩散、出库收束。出库处以泵站为原点，局部坐标与水流反向。
        foam+=intake*plume(loc-vec2(-14.,7.),2.,1.5);
        foam+=supply*plume(vec2(12.,15.6)-loc,1.24,-1.5)*.42;
        gl_FragColor=vec4(mix(c,vec3(.77,1.,.95),clamp(foam,0.,1.)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

export function addReservoir(root:T.Group):(level:number,open:boolean,time:number,animateGate:boolean)=>void{
  const body=new Batch(),gates=new Batch(),pool=new Batch()
  const block=new T.BoxGeometry(), drum=new T.CylinderGeometry(.5,.5,1,12),crown=new T.DodecahedronGeometry(.5)
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>body.part(block,x,y,z,w,h,d,c)
  const post=(x:number,y:number,z:number,w:number,h:number,c:number)=>body.part(drum,x,y,z,w,h,w,c)
  banks(body,pool)
  // 上游泵闸。北侧江水进入泵闸，南侧出水槽接库内。用闸叶和库内流纹表示开关，
  // 不在内外水位有差异的示意图里画一条从低向高的露天水坡。
  const house=(x:number,y:number,z:number,w:number,h:number,d:number)=>{
    box(x,y+h*.5,z,w,h,d,cream)
    box(x,y+.1,z,w+.07,.2,d+.07,stone)
    box(x,y+h-.04,z,w+.06,.12,d+.09,blue)
    for(const sign of [-1,1]){
      const n=Math.round(w/.52)
      for(let i=0;i<n;i++){
        const px=x+w*((i+.5)/n-.5)
        box(px,y+h*.59,z+sign*d*.5,w/n*.85,h*.44,.04,glass)
        box(px,y+h*.62,z+sign*d*.5,w/n*.88,.026,.055,gray)
      }
      box(x+sign*w*.5,y+h*.53,z,.044,h*.64,d*.49,dark)
      body.part(block,x,y+h+.1,z+sign*d*.26,w+.18,.094,d*.59,blue,sign*.28)
    }
  }
  box(-14,-.65,6.49,5,.36,2.92,stone)
  for(let i=0;i<4;i++){
    const x=-16.37+i*1.58
    box(x,.73,6.4,.27,3.03,2.69,gray)
    box(x,2.68,6.39,.25,1.36,.74,cream)
    post(x,.83,5.14,.265,2.81,stone)
    for(const z of [6.11,6.69])box(x,2.15,z,.29,2.34,.08,stone)
    if(i===3)continue
    const cx=x+.79
    gates.part(block,cx,.61,6.45,1.33,2.42,.22,blue)
    for(let j=0;j<6;j++)gates.part(block,cx,-.44+j*.42,6.45,1.33,.083,.32,j===5?gold:dark)
    for(const dx of [-.47,.47]){
      gates.part(block,cx+dx,.63,6.45,.059,2.25,.33,0x598dab)
      body.part(drum,cx+dx,2.52,6.45,.052,1.66,.052,dark)
    }
    for(let j=0;j<10;j++)box(cx-.56+j*.124,.54,5.32,.032,2.16,.041,dark)
  }
  box(-14,3.35,6.4,5.31,.2,1.29,gray)
  house(-14,3.45,6.4,5.18,.84,1.06)
  for(const x of [-16.47,-11.53]){
    box(x,.49,6.48,.33,2.39,2.88,stone)
    box(x,1.71,6.48,.4,.092,2.93,cream)
  }
  // 护栏、检修桥、信号灯。上游泵房沿围堤展开。
  box(-17.83,.5,6.71,2.7,2.36,2.02,gray)
  house(-17.9,deck,6.71,2.35,1.5,1.76)
  box(-13.98,1.77,5.69,5.13,.15,.5,gray)
  for(const z of [5.47,5.91]){
    for(let i=0;i<=10;i++)box(-16.45+.49*i,2,z,.032,.38,.032,cream)
    box(-14,2.18,z,4.98,.042,.044,gold)
  }
  box(-10.7,1.01,7.58,.19,1.94,.21,dark)
  for(let i=0;i<10;i++)box(-10.7,.51+i*.15,7.7,.18,.148,.05,i%2?cream:0xd44a30)
  // 原水由岛侧泵闸进入管道，再由埋地管输送过江。
  box(12,.48,16.46,4.65,2.54,3.29,stone)
  box(12,1.78,16.46,4.98,.18,3.48,cream)
  house(12,1.87,16.65,4.39,1.51,2.22)
  for(let j=0;j<4;j++){
    const x=10.28+j*1.15
    box(x,.75,14.78,.82,1.39,.12,dark)
    for(let i=0;i<5;i++)box(x-.315+i*.157,.75,14.69,.037,1.38,.05,gray)
  }
  box(12,1.18,20.95,3.4,.31,2.36,gray)
  for(const x of [11.3,12.7]){
    for(const z of [18.72,20.22])box(x,1.43,z,.71,.74,.32,stone)
    body.part(drum,x,1.91,19.27,.57,3.45,.57,0x4388a2,PI/2)
    for(const z of [18.17,19.18,20.06,20.84])body.part(drum,x,1.91,z,.68,.088,.68,gray,PI/2)
    post(x,1.48,20.97,.58,1.16,0x4388a2)
    post(x,2.09,20.97,.66,.13,gray)
    post(x,2.16,20.97,.38,.08,blue)
  }

  // 长兴岛的果园、堤路和村落。所有地物按岛上可用宽度排布，避开泵站和输水廊道。
  let seed=53472
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const plot=(x:number,r:number)=>lerp(islandStart(x),islandEdge(x),r)
  const grove=(x:number,z:number,h:number)=>{
    box(x,land+h*.24,z,.065,h*.5,.065,0x776342)
    const green=[0x528b41,0x42805b,0x6ba63b,0x73aa4a][Math.floor(4*random())]!
    body.part(crown,x,land+h*.7,z,.88*h,.83*h,h,green)
    body.part(crown,x+.21*h,land+h*.88,z-.14*h,.61*h,.6*h,.64*h,0x92bc4b)
  }
  for(let i=0;i<49;i++){
    const x0=i-24.5,x1=x0+1
    const road=(x:number,d:number,y=land+.03):Point=>[x,y,plot(x,.61)+d]
    body.quad(road(x0,-.32),road(x0,.32),road(x1,.32),road(x1,-.32),0xb6af98)
    body.quad(road(x0,-.22,land+.05),road(x0,.22,land+.05),road(x1,.22,land+.05),road(x1,-.22,land+.05),0x7b8581)
    if(i%2)grove(x0+.45,plot(x0+.45,.61)+.58,.45+random()*.45)
  }
  const crops=[0xcab65a,0xa7c549,0x87ae4b,0x639647,0xbec852]
  for(let i=0;i<16;i++){
    const l=-24+i*3+.1,r=l+2.8
    for(const back of [true,false]){
      const a=back?.13:.73,b=back?.49:.94
      if(back&&l<15&&r>9)continue
      if(back&&(i===5||i===6||i===13)){
        const z=plot((l+r)/2,.32)
        for(let n=0;n<2;n++)house(l+.72+n*1.33,land,z,1.03,.48,.68)
        continue
      }
      const color=crops[Math.floor(random()*crops.length)]!
      const point=(x:number,t:number,y=land+.021):Point=>[x,y,plot(x,t)]
      body.quad(point(l,a),point(l,b),point(r,b),point(r,a),color)
      for(let k=0;k<5;k++){
        const x=l+.15+k*.56
        body.quad(point(x,a,land+.04),point(x,b,land+.04),point(x+.083,b,land+.04),point(x+.083,a,land+.04),0x73964e)
      }
    }
  }
  for(let i=0;i<128;i++){
    const x=random()*54-27
    if(abs(x-12)<3.4) continue
    const z=plot(x,abs(x)>24?.21+.58*random():.058+.038*random())
    grove(x,z,.4+random()*.64)
  }
  for(const geo of [block,drum,crown])geo.dispose()
  const stonework=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const fixed=body.mesh('长兴岛、围堤及取输水泵闸',stonework)
  const moving=gates.mesh('上游取水闸门',stonework)
  const material=lakeMaterial()
  const surface=pool.mesh('青草沙可用库水水面',material)
  surface.receiveShadow=false
  root.add(fixed,moving,surface)
  const lamp=new T.Mesh(new T.BoxGeometry(1.63,.23,1.31),new T.MeshBasicMaterial())
  lamp.name='取水泵闸运行指示'
  lamp.position.set(-14,3.33,6.4)
  root.add(lamp)
  // 箭头在库水表面沿实际进出水方向移动，随库面升降。关闭取水不影响存水外供。
  const arrows=new T.BufferGeometry()
  arrows.setAttribute('position',new T.Float32BufferAttribute([
    -.39,0,-.31, 0,0,.03, .39,0,-.31, .39,0,-.06, 0,0,.31,-.39,0,-.06,
  ],3))
  arrows.setIndex([0,5,1,1,5,4,1,4,2,2,4,3])
  const marks=new T.InstancedMesh(arrows,new T.MeshBasicMaterial({color:0xfffac3,side:T.DoubleSide}),12)
  marks.name='入库和输水方向'
  marks.frustumCulled=false
  root.add(marks)
  const matrix=new T.Matrix4()
  let last=-1,lift=0
  function update(level:number,open:boolean,time:number,animateGate:boolean){
    const dt=last<0?0:time-last
    last=time
    // 暂停、倒拖或直接定位时立即同步闸态。连续播放时短程升降。
    const target=Number(open)
    lift=!animateGate||dt<=0||dt>.3?target:lift+clamp(target-lift,-dt*4,dt*4)
    const height=.55+.9*clamp(level,0,1)
    moving.position.y=lift*1.43
    lamp.material.color.setHex(open?0x58ff95:0xff5945)
    surface.position.y=height
    material.uniforms.phase!.value=time
    material.uniforms.intake!.value=target
    material.uniforms.supply!.value=Number(level>0)
    let count=0
    const trail=(x:number,start:number,end:number,scale:number)=>{
      for(let i=0;i<3;i++){
        const u=(time*.45+i/3)%1
        const s=scale*min(1,6*u,6*(1-u))
        matrix.makeScale(s,1,s).setPosition(x,height+.04,lerp(start,end,u))
        marks.setMatrixAt(count++,matrix)
      }
    }
    if(open)for(const x of [-15.58,-14,-12.42])trail(x,7.53,11.65,1.07)
    if(level>0)trail(12,11.7,14.55,.9)
    marks.count=count
    marks.instanceMatrix.needsUpdate=true
  }
  update(.56,false,0,false)
  return update
}
