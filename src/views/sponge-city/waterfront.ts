import * as T from 'three'
import {group,kit,random,type P} from './draw'
import {pipeCapacity,pumpCapacity,seaHeight,type Hydro} from './hydrology'
import type {Frame} from './lesson'

const {cos,sin,PI}=Math
export const pumpX=10.7
export const riverMouths=[-14,14,pumpX]

// 雨滴在道路与江面激起的细圈。拉远后逐渐淡去，避免远景闪点。
export const rainSplash=`
  float rainSplash(vec2 p,float clock,float wet){
    vec2 uv=p*1.84;
    vec2 seed=fract(sin(vec2(dot(floor(uv),vec2(43.1,122.5)),dot(floor(uv),vec2(26.7,73.3))))*5283.46);
    float age=fract(clock*1.87+seed.x);
    float d=length(fract(uv)-.5-.38*(seed-.5));
    float edge=abs(d-(.015+.29*age));
    float blur=length(fwidth(uv));
    return (1.-smoothstep(.012,.038+min(.05,blur),edge))*(1.-age)
      *(1.-step(.54*wet,seed.y))*(1.-smoothstep(.045,.28,blur));
  }`

// 同一个起点、落差和射程供水舌、泡沫、流向及含沙水带使用。流量是全区合计。
export function outletArc(h:Hydro,x:number){
  const pump=x===pumpX
  const q=pump?h.pumped:h.gravity
  const k=Math.min(1,Math.sqrt(q/(pump?pumpCapacity:pipeCapacity[2])))
  const start=pump?.35:-1.06+.35*k
  const z=pump?33.12:30.31
  const fall=start-h.sea
  const reach=(pump?.35+1.63*k:.13+1.52*k)*Math.sqrt(Math.max(0,fall)/1.93)
  return {k,z,start,drop:fall+.06,reach,width:pump?.42:1.48,active:q>0&&fall>0}
}

// 岸外短桩承台上设两台立泵，出水总管跨过防汛墙之外的高水面。
// 两处自流闸使用同一开度，启闭杆与闸板同步升降。
function station(root:T.Group){
  const {post,box,link,finish}=kit(root,'泵房与启闭机')
  const teal='#16727d',iron='#33535b',white='#fff0cf',gold='#eba035',blue='#318ead'
  const lift=group(root,'防倒灌闸板')
  const leaf=kit(lift,'升降闸板')
  for(const x of [-14,14]){
    for(const s of [-1,1]){
      const u=x+s*.98
      box(u,-.82,30.4,.24,4.18,.48,'#cec4aa')
      box(u,.028,30.65,.18,2.57,.085,teal)
      box(x+s*.84,.02,30.53,.05,2.56,.13,iron)
      // 启闭螺杆始终通过顶梁上的套筒。
      leaf.post(x+s*.54,1.04,30.49,.033,2.04,iron)
      post(x+s*.54,1.48,30.49,.123,.23,gold)
      box(x+s*.54,1.31,30.49,.31,.11,.32,iron)
    }
    box(x,1.19,30.47,2.32,.16,.56,teal)
    link([x-.54,1.46,30.49],[x+.54,1.46,30.49],.048,iron)
    box(x,1.48,30.49,.42,.29,.34,blue)
    leaf.box(x,-.52,30.49,1.8,1.04,.112,'#ca572c')
    for(let j=0;j<4;j++)leaf.box(x,-.06-j*.31,30.57,1.81,.075,.085,gold)
    for(const s of [-1,1])leaf.box(x+s*.57,-.52,30.585,.067,1.04,.085,'#ffca63')
    // 竖尺三处红白分界对应模型的三档江面高程。
    const gx=x+1.52
    box(gx,-1.35,30.165,.3,3.22,.18,iron)
    box(gx,-1.34,30.27,.234,3.08,.05,white)
    for(let j=0;j<30;j++)box(gx-.035,-2.8+.1*j,30.31,j%5?.093:.16,.028,.035,iron)
    for(const y of seaHeight)box(gx,y,30.35,.39,.057,.066,'#e54d2b')
  }
  leaf.finish()
  lift.children.forEach(o=>o.castShadow=false)
  const x=pumpX
  box(x,-.02,31.53,3.54,.29,2.96,'#c9bda2')
  for(const side of [-1,1]){
    const u=x+side*1.55
    for(const z of [30.54,32.65]){
      post(u,-1.56,z,.172,3.1,iron)
      post(u,-.31,z,.23,.33,'#a4957b')
      post(u,.44,z,.041,.65,white)
      post(u,.77,z,.064,.088,gold)
    }
    for(const y of [.45,.71])box(u,y,31.59,.053,.059,2.15,teal)
    box(u,1.03,30.45,.15,1.83,.15,white)
    box(u,1.04,31.96,.111,1.84,.111,white)
    const shaft=x+side*.69
    // 进水支管由岸墙内的雨水管引出，弯头接上桩台的立泵。
    link([shaft,-1.62,30.08],[shaft,-1.62,31.2],.21,teal)
    link([shaft,-1.62,30.07],[shaft,-1.62,30.25],.284,iron)
    link([shaft,-1.62,31.11],[shaft,-1.28,31.45],.21,teal)
    post(shaft,-.59,31.45,.21,1.59,teal)
    for(const y of [-1.08,-.38])post(shaft,y,31.45,.257,.109,gold)
    post(shaft,.24,31.45,.5,.29,iron)
    post(shaft,.53,31.45,.425,.45,blue)
    post(shaft,.78,31.45,.45,.118,white)
    post(shaft,1.09,31.45,.335,.56,teal)
    for(let i=0;i<12;i++){
      const a=i*PI/6
      post(shaft+.328*cos(a),1.09,31.45+.328*sin(a),.035,.46,blue)
    }
    post(shaft,1.39,31.45,.365,.16,blue)
    post(shaft,1.47,31.45,.16,.06,iron)
    link([shaft,.51,31.6],[shaft,.35,32.49],.171,teal)
    link([shaft,.44,31.98],[shaft,.419,32.1],.226,gold)
    post(shaft,.36,32.47,.215,.36,blue)
    post(shaft,.628,32.47,.049,.22,iron)
    post(shaft,.75,32.47,.166,.05,gold)
  }
  link([x-.69,.35,32.48],[x+.69,.35,32.48],.197,teal)
  link([x,.35,32.48],[x,.35,33.08],.248,teal)
  link([x,.35,33.02],[x,.35,33.15],.301,gold)
  link([x,.35,33.15],[x,.35,33.164],.227,'#0d3940')
  box(x,1.05,30.36,3.07,1.84,.19,'#dfe8db')
  box(x,1.98,31.22,3.6,.119,2.19,white)
  box(x,2.08,31.22,3.66,.085,2.25,teal)
  for(let j=-2;j<=2;j++)box(x+j*.64,2.14,31.22,.035,.042,2.22,blue)
  box(x,1.75,32.245,1.83,.26,.13,iron)
  finish()
  const indicator=new T.Mesh(new T.BoxGeometry(1.62,.102,.055),new T.MeshBasicMaterial())
  indicator.position.set(x,1.75,32.317);indicator.name='泵站运行灯';root.add(indicator)
  return (v:Frame)=>{
    // 本场景高潮位超过排口底部才落闸。低、中潮位下水头差控制自排流量。
    lift.position.y=v.water.sea>=-1.13?-.18:.92
    indicator.material.color.set(v.water.pumped>0?'#80ff91':v.conditions.pump?'#fabc48':'#63818b')
  }
}

function moorings(root:T.Group){
  const quay=group(root,'对岸浮码头')
  const moving=kit(quay,'浮箱和护舷'),fixed=kit(root,'靠船桩')
  const ramps:T.Group[]=[]
  const run=Math.hypot(5.9,.71)
  for(const x of [-31.8,31.8]){
    const side=Math.sign(x)
    // 岸端铰接、浮箱端滑动的跳板。长轴朝向浮箱内端，保持一端在岸顶。
    const hinge=group(root,'码头活动跳板'),board=kit(hinge,'跳板与栏杆')
    hinge.position.set(side*24,.125,50.77)
    hinge.rotation.y=Math.atan2(.71,side*5.9)
    board.box(run*.5,-.05,0,run,.1,.68,'#ddc29a')
    for(const z of [-.325,.325]){
      board.box(run*.5,.405,z,run,.046,.049,'#f8ebcf')
      board.box(run*.5,.04,z,run,.091,.052,'#417078')
      for(let j=0;j<=7;j++)board.post(j*run/7,.21,z,.023,.42,'#42747c')
    }
    board.finish()
    hinge.children.forEach(o=>o.castShadow=false)
    ramps.push(hinge)
    moving.box(x,.055,49.91,5.74,.34,1.23,'#745444')
    for(let i=0;i<23;i++)moving.box(x+(i-11)*.248,.226,49.91,.235,.054,1.21,'#dfa965')
    for(const s of [-1,1]){
      moving.box(x+s*1.6,.065,49.26,.42,.27,.113,'#253c45')
      fixed.post(x+s*2.6,-1.33,49.71,.091,3.72,'#5f5d55')
      fixed.post(x+s*2.6,.5,49.71,.102,.17,'#fff5ca')
    }
  }
  fixed.finish();moving.finish()
  quay.children.forEach(o=>o.castShadow=false)
  return (sea:number)=>{
    quay.position.y=sea
    const rise=sea+.253-.125
    for(const hinge of ramps){
      hinge.scale.x=Math.hypot(run,rise)/run
      hinge.rotation.z=Math.atan2(rise,run)
    }
  }
}

// 从浅滩前缘到前两组浮床之间作为净化过程示范段，江水向 +x 流动。
const bankStartX=16.65,filterEndX=23.5
// 固定岸坡由滩地向江中渐降。芦苇与砾石扎在同一网格上，
// 只有系在导向桩之间的浮岛随水位升降。
function plantedBank(root:T.Group){
  const shore=group(root,'生态岸线'),rafts=group(shore,'净化浮岛')
  const rnd=random(529)
  const bank=kit(shore,'浅滩与块石'),bed=kit(rafts,'浮床与根系')
  const points:number[]=[],colors:number[]=[],faces:number[]=[]
  const palette=['#83ab4c','#66953b','#789d4b','#9aaa50','#afab59','#c8ba76','#b99f69','#937a55','#8b8059']
  const columns=112,rows=16
  const sample=(i:number,j:number):P=>{
    const x=bankStartX+20*i/columns
    const lobe=Math.min(1,Math.min(i,columns-i)/17)
    const width=(3.58+.38*sin(x*1.13)+.28*cos(x*1.84))*Math.sqrt(lobe)
    const t=j/rows
    const y=-.09-2.94*t+.1*sin(x*2.3+t*4)*sin(t*PI)
    return [x,y,30.055+width*t]
  }
  // 草叶用弯折的窄三角面合并绘制，尖梢与根部颜色分开。
  function reeds(parent:T.Group,parts:ReturnType<typeof kit>){
    const vertices:number[]=[],tints:number[]=[]
    const root=new T.Color('#466428'),green=new T.Color('#9fc745'),tip=new T.Color('#dfd267')
    function clump(x:number,y:number,z:number,h:number){
      for(let j=0;j<9;j++){
        const a=j*2.4+rnd(),u=cos(a),v=sin(a)
        const dx=.045*v,dz=-.045*u,d=h*(.23+.45*rnd()),size=h*(.45+.55*rnd())
        const a1=[x+dx,y-.096,z+dz],a2=[x-dx,y-.096,z-dz]
        const b1=[x+.34*d*u+dx,y+.68*size,z+.34*d*v+dz],b2=[x+.34*d*u-dx,y+.68*size,z+.34*d*v-dz]
        const end=[x+d*u,y+size,z+d*v]
        vertices.push(...a1,...b1,...a2,...b1,...b2,...a2,...b1,...end,...b2)
        const f=.66+.38*rnd()
        for(const c of [root,green,root,green,green,root,green,tip,green])tints.push(c.r*f,c.g*f,c.b*f)
      }
      if(rnd()<.65){
        const u=x+.14*(rnd()-.5),v=z+.12*(rnd()-.5)
        parts.link([x,y-.065,z],[u,y+h,v],.019,'#9f9c43')
        parts.tuft(u,y+h,v,.047,.14,.046,rnd()<.7?'#bb7030':'#ffdda0')
      }
    }
    function finish(){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
      g.setAttribute('color',new T.Float32BufferAttribute(tints,3))
      g.computeVertexNormals()
      const m=new T.Mesh(g,new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}))
      m.receiveShadow=true;m.name='挺水植物';parent.add(m)
    }
    return {clump,finish}
  }
  const grass=reeds(shore,bank),bunch=reeds(rafts,bed)
  for(let i=0;i<=columns;i++)for(let j=0;j<=rows;j++){
    const [x,y,z]=sample(i,j)
    const k=points.length/3
    points.push(x,y,z)
    colors.push(...new T.Color(palette[Math.floor(j/2)]!).multiplyScalar(.85+.2*rnd()).toArray())
    if(i&&j)faces.push(k-rows-2,k-rows-1,k-1,k-1,k-rows-1,k)
    if(i<6||i>columns-6||!j)continue
    const thicket=sin(1.83*x+j*.67)+sin(.84*x-j*.52)
    if(thicket>.36&&j<15&&rnd()<.48)grass.clump(x,y,z,.38+.59*rnd())
    else if(thicket<-.13&&rnd()<.27){
      const d=.072+.18*rnd()
      bank.tuft(x,y+.008,z,d*1.22,d*.72,d,rnd()<.48?'#c1b08a':'#837868',rnd()*PI)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(faces);g.computeVertexNormals()
  const earth=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  earth.name='生态缓坡';earth.receiveShadow=true;shore.add(earth)
  for(const [x,z,n] of [[20,34.85,3],[24.62,35.39,2],[30.96,34.91,4]] as const){
    for(const s of [-1,1]){
      const u=x+s*(n*.54+.1)
      bank.post(u,-1.54,z,.065,3.22,'#735942')
      bank.post(u,.089,z,.076,.093,'#efc360')
    }
    for(let j=0;j<n;j++){
      const u=x+(j-(n-1)*.5)*1.08,v=z+sin(j*2.6)*.14
      bed.box(u,.032,v,1.07,.146,1.12,'#635238')
      bed.box(u,.115,v,1.02,.11,1.04,'#8aab41')
      for(const s of [-1,1])bed.box(u,.094,v+.54*s,1.07,.087,.092,'#c19656')
      for(let k=0;k<16;k++)bunch.clump(u+.89*(rnd()-.5),.17,v+.89*(rnd()-.5),.33+.67*rnd())
    }
  }
  bank.finish();bed.finish();grass.finish();bunch.finish()
  rafts.children.forEach(o=>o.castShadow=false)
  return (v:Frame)=>{
    shore.visible=v.conditions.filter
    rafts.position.y=v.water.sea
  }
}

// 水带和颗粒从水舌的实际落点起算。颜色随排口含沙浓度变化，
// 江中的扩散、沉降仅示意空间过程，不再扣减模型中的泥沙或水量。
function sediment(parent:T.Group,x:number){
  const rnd=random(x===pumpX?845:343)
  const plume=group(parent,'排口泥沙')
  const band=new T.Vector2(bankStartX-x,filterEndX-x)
  const uniforms={clock:{value:0},origin:{value:0},strength:{value:0},lengthX:{value:0},
    filterBand:{value:band},filterRatio:{value:1}}
  const ink=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 p;
      void main(){
        p=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float clock,origin,strength,lengthX,filterRatio;
      uniform vec2 filterBand;
      varying vec2 p;
      float hash(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 p){
        vec2 u=floor(p),q=fract(p);q=q*q*(3.-2.*q);
        return mix(mix(hash(u),hash(u+vec2(1,0)),q.x),mix(hash(u+vec2(0,1)),hash(u+vec2(1)),q.x),q.y);
      }
      void main(){
        float d=max(0.,p.x);
        float z=mix(origin,34.84,1.-exp(-d*.31));
        vec2 drift=vec2(p.x-.93*clock,-p.y);
        float eddy=noise(drift*vec2(.72,1.89));
        float wisp=noise(drift*vec2(1.75,3.8)+eddy*2.8);
        float across=abs(-p.y-z+.54*(eddy-.5)+.21*(wisp-.5));
        float edge=across/(.81+.34*sqrt(d))+.21*wisp;
        float body=(1.-smoothstep(.14,1.21,edge))*smoothstep(-1.,.28,p.x)
          *(1.-smoothstep(.06,1.,d/lengthX))*smoothstep(30.08,30.29,-p.y);
        vec3 c=mix(vec3(.34,.14,.048),vec3(.83,.58,.22),.27*eddy+.63*wisp);
        float left=mix(1.,filterRatio,smoothstep(filterBand.x,filterBand.y,d));
        gl_FragColor=vec4(c,min(.95,strength*body*(.75+.36*eddy))*left);
        #include <colorspace_fragment>
      }`,
  })
  const patch=new T.Mesh(new T.PlaneGeometry(23,9).translate(10.5,-34.5,0),ink)
  patch.name='含沙水带';patch.rotation.x=-PI/2;patch.renderOrder=1;plume.add(patch)
  const grains=Array.from({length:156},()=>({
    drift:rnd(),speed:.68+.65*rnd(),offset:rnd()*2-1,
    reach:.48+.48*rnd(),size:.016+.026*rnd(),
  }))
  const particles=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshLambertMaterial(),grains.length)
  particles.name='随水沉降的泥沙'
  particles.frustumCulled=false
  for(let i=0;i<grains.length;i++)particles.setColorAt(i,new T.Color(rnd()<.52?'#a5642e':'#f2bb65'))
  plume.add(particles)
  const mat=new T.Matrix4()
  return (v:Frame,time:number)=>{
    const {k,active,z,reach}=outletArc(v.water,x)
    const {sea,outletSilt,silt}=v.water
    plume.visible=active&&outletSilt>0
    if(!plume.visible)return
    plume.position.set(x,sea+.009,0)
    // 浅滩上游的浓度、漂移距离和颗粒分布只取决于管内来水。
    const source=z+reach,load=Math.sqrt(outletSilt*k),length=6+15*load
    const ratio=length>band.x?silt/outletSilt:1
    uniforms.filterRatio.value=ratio
    uniforms.clock.value=time
    uniforms.origin.value=source
    uniforms.strength.value=1.89*load
    uniforms.lengthX.value=length
    particles.count=Math.ceil(load*grains.length)
    for(let i=0;i<particles.count;i++){
      const p=grains[i]!,distance=p.reach*length
      const age=(p.drift+time*p.speed/distance)%1
      const dx=age*distance
      const dz=source+(34.84-source)*(1-Math.exp(-.31*dx))
      const settled=(1-ratio)*T.MathUtils.smoothstep(dx,band.x,band.y)
      const y=.008-.08*age**4-.035*settled
      const size=p.size*Math.min(1,age*24)*Math.sqrt(1-settled)
      mat.makeScale(1.32*size,size,size)
      mat.setPosition(dx,y,dz+p.offset*(.43+.21*Math.sqrt(dx))+.1*sin(2*dx+time))
      particles.setMatrixAt(i,mat)
    }
    particles.instanceMatrix.needsUpdate=true
  }
}

export function waterfront(root:T.Group){
  const rim=group(root,'滨江泵闸与岸线')
  const pumps=station(rim),dock=moorings(rim),planting=plantedBank(rim)
  const plumes=riverMouths.map(x=>sediment(rim,x))
  return (v:Frame,time:number,cut:boolean)=>{
    rim.visible=!cut
    if(cut)return
    dock(v.water.sea)
    pumps(v)
    planting(v)
    for(const discharge of plumes)discharge(v,time)
  }
}
