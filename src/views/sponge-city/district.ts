import * as T from 'three'
import {group,kit,random,slab,type P} from './draw'
import type {Frame} from './lesson'
import {metroSill,passLimit} from './hydrology'

type Kit=ReturnType<typeof kit>
type Rect=[number,number,number,number] // 左、右、北、南
type Update=(v:Frame,t:number,cut:boolean)=>void
const {abs,sin,cos,min,max,hypot,PI}=Math
const white='#fff3db',ink='#26475a',steel='#547580',stone='#e2d9bf',gold='#fcb545'
const road='#61717a',walk='#d7c7a5',leaf='#78a943',teal='#147d84'
const passX=-56.7,passZ=-15
const sitePlots:P[]=[[-61.4,.1,-7.3],[-61.4,.1,18.8],[47,.1,-11.7]]
const plot=(i:number):Rect=>{
  const [x,,z]=sitePlots[i]!
  return [x-1.05,x+1.05,z-3.6,z+3.6]
}

// 同一套楼座尺寸用于相机避让与住宅模型。近景保留庭院中间的视线。
const flats=[
  {x:58.2,z:-23.4,halfX:9.9,halfZ:2.18,top:6.93,margin:3},
  {x:67.7,z:-12.7,halfX:2.18,halfZ:6.85,top:5.95,margin:3},
]
// 树位与建模共用；城区先用树位建立索引，树冠实例完成后再填入实测包围盒。
const passTrees=[-1,1].flatMap(side=>[-1,1].flatMap(end=>[6.31,9.86].map(dx=>({
  // 滞留带旁的树池向草地内退让，保留完整的进水口和槽宽。
  x:passX+side*dx-(side<0&&end>0&&dx===6.31?.24:0),z:passZ+end*7.28-2.68,
  h:2.1+dx*.087,y:.21,gold:end===1&&side<0,
}))))
const parkTrees=[-1,1].flatMap(s=>[
  ...Array.from({length:6},(_,i)=>({x:58.2-10.2+i*4.08,z:13.5+s*9.81,
    h:2.34+.63*cos(i*3+s),y:.098,gold:i===1&&s<0})),
  ...[-2,-1,0,1,2].map(j=>({x:58.2+12.01*s,z:13.5+3.33*j,
    h:3.36+.413*sin(j*2.2+s),y:.098,gold:j===1})),
])
const crowns=[...passTrees,...parkTrees].map(({x,z,h,y})=>({
  x,z,halfX:h*.5,halfZ:h*.5,top:y+h,margin:2,
}))
export const districtObstacles=[
  ...flats,...crowns,
  {x:passX,z:11.2,halfX:3.15,halfZ:3.3,top:2.5,margin:1.8},
  {x:-64.6,z:7,halfX:2.65,halfZ:2.62,top:2.8,margin:2},
  {x:66.8,z:6.15,halfX:2.55,halfZ:1.53,top:2.34,margin:1.6},
]

function measureCrowns(root:T.Group){
  const transform=new T.Matrix4(),v=new T.Vector3()
  const boxes=crowns.map(()=>new T.Box3())
  for(const m of root.children){
    if(!(m instanceof T.InstancedMesh)||!m.name.endsWith('树冠'))continue
    const vertices=m.geometry.getAttribute('position')
    for(let i=0;i<m.count;i++){
      m.getMatrixAt(i,transform)
      v.setFromMatrixPosition(transform)
      // 每簇枝叶的原点在树干周围 0.2 倍树高以内，候选树位之间至少相隔 3 个单位。
      const j=crowns.findIndex(c=>abs(c.x-v.x)<.8&&abs(c.z-v.z)<.8)
      if(j<0)continue
      for(let n=0;n<vertices.count;n++)boxes[j]!.expandByPoint(v.fromBufferAttribute(vertices,n).applyMatrix4(transform))
    }
  }
  crowns.forEach((c,i)=>{
    const b=boxes[i]!
    if(b.isEmpty())return
    c.top=b.max.y
    c.halfX=max(c.x-b.min.x,b.max.x-c.x)
    c.halfZ=max(c.z-b.min.z,b.max.z-c.z)
  })
}

// 只铺实体边缘。井、槽和下凹庭院从表面一直留空到各自的底面。
function ground(k:Kit,area:Rect,holes:Rect[],color:string,height=.1){
  const [x0,x1,z0,z1]=area
  const cuts=[...new Set([x0,x1,...holes.flatMap(r=>[r[0],r[1]])])].sort((a,b)=>a-b)
  for(let j=1;j<cuts.length;j++){
    const a=cuts[j-1]!,b=cuts[j]!
    let z=z0
    function tile(end:number){
      if(end>z)k.box((a+b)/2,height/2-1,(z+end)/2,b-a,height+2,end-z,color)
    }
    for(const hole of holes.filter(r=>r[0]<b&&r[1]>a).sort((c,d)=>c[2]-d[2])){
      tile(hole[2]);z=hole[3]
    }
    tile(z1)
  }
}

// 道面、坡岸和雨水沟把相邻折面合并，避免逐格发出绘制指令。
function surfaces(parent:T.Group,name:string){
  const points:number[]=[],index:number[]=[],colors:number[]=[]
  const c=new T.Color()
  function face(color:string,a:P,b:P,d:P,e:P){
    const k=points.length/3
    points.push(...a,...b,...d,...e)
    c.set(color)
    for(let i=0;i<4;i++)colors.push(c.r,c.g,c.b)
    index.push(k,k+1,k+2,k,k+2,k+3)
  }
  function finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(points,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(index);g.computeVertexNormals()
    const m=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
    m.name=name;m.receiveShadow=true;parent.add(m)
  }
  return {face,finish}
}

// 水面抬升时由真实路坡、踏步和岸线剪出水边；雨停后保留存水而停掉雨滴。
function pools(){
  const clock={value:0},rain={value:0}
  const waves:T.MeshLambertMaterial['onBeforeCompile']=shader=>{
    shader.uniforms.basinTime=clock;shader.uniforms.basinRain=rain
    shader.vertexShader='varying vec2 basinUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbasinUV=(modelMatrix*vec4(transformed,1.)).xz;')
    shader.fragmentShader='varying vec2 basinUV;uniform float basinTime,basinRain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=basinUV;
      float a=sin(3.*p.y-1.24*basinTime+1.9*sin(2.3*p.x));
      float b=sin(7.88*p.y+2.31*a+basinTime);
      float glitter=smoothstep(1.5,1.95,a+b);
      vec2 cell=floor(1.4*p);
      float seed=fract(1584.48*sin(dot(cell,vec2(78.4,56.7))));
      float age=fract(seed+basinTime*1.85);
      float r=length(fract(1.4*p)-.5);
      float ring=step(seed,basinRain)*(1.-smoothstep(.005,.045,abs(r-age*.41)))*(1.-age);
      diffuseColor.rgb*=.95+.085*a+.04*b;
      diffuseColor.rgb+=vec3(.54,.89,.97)*(.37*glitter+.47*ring);
    `)
  }
  const plane=new T.PlaneGeometry().rotateX(-PI/2)
  function sheet(parent:T.Group,name:string,x:number,z:number,w:number,d:number){
    // 同一份着色程序和时钟，各水面按本地水深单独淡入。刚沾湿的平底
    // 路段、站厅和球场不应在越过零值的一帧内突然变成一整片深蓝色。
    const material=new T.MeshLambertMaterial({color:'#26b4ce',transparent:true,depthWrite:false})
    material.onBeforeCompile=waves
    material.customProgramCacheKey=()=>'district-water'
    const m=new T.Mesh(plane,material)
    m.position.set(x,0,z);m.scale.set(w,1,d);m.name=name;m.renderOrder=2
    parent.add(m)
    return (base:number,rise:number)=>{
      m.visible=rise>0
      material.opacity=.78*(1-Math.exp(-rise/.053))
      m.position.y=base+max(.0015,rise)
    }
  }
  return {sheet,update(t:number,wet:number){clock.value=t;rain.value=wet}}
}
type Pools=ReturnType<typeof pools>

// 路径使用实地长度累计纹理坐标，按顺序从街面流向低处。
function runoff(){
  const clock={value:0}
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,uniforms:{clock},
    vertexShader:`varying vec2 f;
      void main(){f=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 f; uniform float clock;
      void main(){
        float q=fract((f.x-2.2*clock)/2.2);
        float arrow=1.-smoothstep(.04,.095,abs(q-.7+.18*abs(f.y)));
        float alpha=max(.62*(1.-smoothstep(.12,.5,abs(f.y))),arrow);
        gl_FragColor=vec4(mix(vec3(.01,.24,.85),vec3(.82,1.,1.),arrow),alpha);
        #include <colorspace_fragment>
      }`,
  })
  function path(parent:T.Group,...lines:P[][]){
    const xyz:number[]=[],uv:number[]=[],index:number[]=[]
    for(const line of lines){
      let dist=0
      for(let i=0;i<line.length;i++){
        const [x,y,z]=line[i]!,p=line[max(0,i-1)]!,q=line[min(i+1,line.length-1)]!
        const dx=q[0]-p[0],dz=q[2]-p[2],w=.21/max(.001,hypot(dx,dz)),n=xyz.length/3
        dist+=hypot(x-p[0],y-p[1],z-p[2])
        for(const s of [-1,1]){
          xyz.push(x+s*w*dz,y,z-s*w*dx);uv.push(dist,s)
        }
        if(i)index.push(n-2,n-1,n,n-1,n,n+1)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index)
    const mesh=new T.Mesh(g,material)
    mesh.name='街区汇流方向';mesh.renderOrder=4;parent.add(mesh)
    return mesh
  }
  return {path,clock}
}
type Flow=ReturnType<typeof runoff>

// 硬化程度只替换未改造的空地，不盖住已选的滞留带、下沉活动场或庭院。
function landUse(root:T.Group){
  const patches=[1,2].map(n=>{
    const g=group(root,'街旁草地 '+n)
    return {g,k:kit(g,'植被与自然土')}
  })
  function grass(x:number,z:number,w:number,d:number,switchAt=1){
    const {k}=patches[switchAt-1]!
    k.box(x,.11,z,w,.024,d,switchAt===1?'#a2c858':'#92bc4a')
    for(let j=0;j<5;j++){
      const t=(j-2)*.16
      k.tuft(x+w*t,.227,z+.3*d*sin(13*j),.39,.19,.34,j===2?'#f9be50':leaf,j)
    }
  }
  return {grass,finish(){for(const p of patches)p.k.finish()},
    hard(n:number){patches.forEach(({g},i)=>g.visible=n<=i)}}
}
type Land=ReturnType<typeof landUse>

function seat(k:Kit,x:number,z:number,side=1){
  for(const i of [-1,1])k.box(x+i*.66,.229,z,.11,.26,.47,steel)
  for(let j=-1;j<=1;j++)k.box(x,.374,z+j*.157,1.83,.07,.134,'#b87544')
  for(const y of [.5,.66])k.box(x,y,z+side*.198,1.83,.13,.064,'#ce925c')
}

function lamp(k:Kit,x:number,z:number){
  k.post(x,.21,z,.118,.23,ink);k.post(x,1.13,z,.048,2.05,steel)
  k.post(x,2.19,z,.21,.133,white);k.post(x,2.292,z,.26,.071,teal)
}

function grate(k:Kit,x:number,y:number,z:number,w:number){
  k.box(x,y+.008,z,w,.016,.36,ink)
  for(let i=0;i<9;i++)k.box(x+w*(i-4)/9,y+.022,z,.04,.018,.34,'#aabfbb')
}

function label(root:T.Group,text:string,bg:string,x:number,y:number,z:number,w:number,h:number){
  if(typeof document==='undefined')return
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  ctx.fillStyle=bg;ctx.fillRect(0,0,512,96)
  ctx.fillStyle='#fff9df';ctx.font='bold 68px "Microsoft YaHei", sans-serif'
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,51,468)
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace
  const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}))
  m.position.set(x,y,z);m.name=text;root.add(m)
}

function strips(root:T.Group,pool:Pools,flow:Flow):Update{
  const bed=group(root,'生物滞留带')
  const k=kit(bed,'碎石、挺水植物与溢流井')
  k.box(0,-.64,0,2.1,.64,7.2,'#758847')
  const rnd=random(723)
  for(const s of [-1,1]){
    k.box(s*.965,-.145,0,.17,.49,7.2,stone)
    k.box(.612*s,-.13,3.51,.536,.46,.18,stone)
    for(let j=0;j<25;j++){
      const z=-3.14+j*.26,x=s*(.48+.27*rnd()),h=.24+rnd()*.65
      k.tuft(x,-.24,z,.21,.16,.18,j%2?'#b9b195':'#989585',j)
      k.link([x,-.27,z],[x-.11*s,h,z+.09],.035,j%3?leaf:'#b5cb50')
      k.tuft(x-.11*s,h,z+.1,.083,.149,.074,j%4?leaf:'#f2b83b')
    }
  }
  k.box(0,-.13,-3.51,1.76,.46,.18,stone)
  k.post(0,-.14,-2.56,.3,.39,'#bfbdaf')
  grate(k,0,.056,-2.56,.47);k.finish()
  const fill=pool.sheet(bed,'滞留带存水',0,0,1.76,6.84)
  const route=flow.path(bed,[[0,.18,4.82],[0,.156,3.45],[0,.14,.7]])
  route.name='滞留带进水方向'
  const covers=sitePlots.map(([x,,z])=>slab(root,'原地砖',[x,-.95,z],[2.1,2.1,7.2],walk))
  return ({conditions:c,water,paths},_,cut)=>{
    bed.visible=c.strip
    route.visible=bed.visible&&!cut&&paths&&water.stripInflow>0
    for(let i=0;i<covers.length;i++)covers[i]!.visible=!c.strip||c.site!==i
    if(!bed.visible)return
    const [x,,z]=sitePlots[c.site]!
    bed.position.set(x,0,z);fill(-.32,.39*water.stripLevel)
  }
}

// 车辆以轴距两端的道面高程确定俯仰，在坡脚和坡顶保持轮胎贴地。
function vehicle(k:Kit,x:number,y:number,z:number,color:string,yaw=0){
  function part(a:number,b:number,c:number,w:number,h:number,d:number,tint:string){
    k.box(x+a*cos(yaw)+c*sin(yaw),y+b,z+c*cos(yaw)-a*sin(yaw),w,h,d,tint,yaw)
  }
  part(0,.22,0,.68,.23,1.49,color)
  part(0,.414,-.06,.602,.19,.92,ink)
  part(0,.526,-.072,.582,.053,.816,color)
  part(0,.42,-.12,.62,.217,.071,color)
  for(const s of [-1,1]){
    part(s*.223,.253,.75,.17,.072,.024,'#fffac6')
    part(s*.232,.241,-.75,.165,.082,.025,'#d13f2b')
    for(const a of [-1,1]){
      const point=(radius:number):P=>[x+radius*s*cos(yaw)+.477*a*sin(yaw),y+.112,z+.477*a*cos(yaw)-radius*s*sin(yaw)]
      k.link(point(.249),point(.364),.112,'#253640')
      k.link(point(.364),point(.375),.063,'#bac4bd')
    }
  }
}

function crossing(root:T.Group,k:Kit,pool:Pools,flow:Flow,land:Land):Update{
  const x=passX,z=passZ,bottom=-1.64
  const grade=(u:number)=>{
    const f=max(0,min(1,(abs(u)-3.76)/7.64))
    return bottom+(.03-bottom)*f*f*(3-2*f)
  }
  const rock=surfaces(root,'下穿道路 · 连续纵坡与车道线')
  function strip(a:number,b:number,dx:number,w:number,h:number,color:string){
    const v=grade(a)+h,y=grade(b)+h
    rock.face(color,[x+dx-w/2,v,z+a],[x+dx-w/2,y,z+b],[x+dx+w/2,y,z+b],[x+dx+w/2,v,z+a])
  }
  for(let i=-31;i<31;i++){
    const a=i*.4,b=(i+1)*.4
    strip(a,b,0,5.2,0,road)
    strip(a,b,0,.065,.013,'#f9cd5a')
    for(const s of [-1,1]){
      strip(a,b,2.34*s,.068,.014,white)
      if((i+31)%6<3)strip(a,b,1.17*s,.056,.013,white)
    }
  }
  rock.finish()
  const gates=group(root,'下穿临时封路')
  const barrier=kit(gates,'反光警示路障')
  for(const s of [-1,1]){
    const side=x+s*7.15,edge=x+s*2.6
    const a=min(edge,x+s*11.7),b=max(edge,x+s*11.7)
    ground(k,[a,b,-27.4,-17],[],walk)
    ground(k,[a,b,-13,-2.6],s<0?[plot(0)]:[],walk)
    k.box(side,-1,-15,9.1,1.65,4,stone)
    for(const end of [-1,1]){
      const u=z+end*7.28
      k.box(x+s*2.73,-.807,z+end*7.2,.26,1.87,10.4,'#c6bca2')
      k.box(x+s*2.79,.163,z+end*7.2,.38,.115,10.4,'#f1e3be')
      for(let j=-3;j<=3;j++){
        const p=u+1.48*j
        k.post(x+s*2.77,.437,p,.048,.48,steel)
        const y=grade(p-z)
        if(y<-.43)k.box(edge-s*.018,(y+.11)/2,p,.057,.11-y,.076,'#f7db92')
      }
      k.box(x+s*2.77,.647,u,.09,.09,9.88,teal)
      k.box(x+s*2.77,.437,u,.066,.056,9.88,white)
      lamp(k,x+s*3.54,z+end*4.03)
      if(s<0&&end>0)land.grass(x-8.34,u,4.94,7.96,2)
      else land.grass(x+s*8.02,u,5.65,7.96,end===s?1:2)
    }
    // 桥台沿行车道外缘落地，桥梁下部不设侵入净空的中墩。
    k.box(x+s*2.84,-.985,z,.47,1.57,4,'#a9ab9e')
    k.box(x+s*2.78,-.28,z,.56,.17,4.13,steel)
    for(let j=0;j<7;j++)k.box(x+s*2.554,-1.49+j*.172,z+2.39,.088,.165,.19,j%2?white:'#cd4037')
    k.box(x,.139,z+s*1.86,23.4,.218,.28,stone)
    for(let j=-13;j<=13;j++)k.post(x+j*.88,.448,z+s*1.86,.042,.447,teal)
    for(const h of [.389,.65])k.box(x,h,z+s*1.86,23.4,.071,.076,teal)
    k.box(x,.04,z+s*1.56,23.4,.019,.052,white)
    k.box(x,-.197,z+s*1.75,5.6,.157,.185,'#c98542')
    for(let j=-4;j<=4;j++)k.box(x+j*.56,-.226,z+s*1.889,.26,.155,.103,j%2?gold:ink)
    // 警示架只封闭驶入方向；停止线与第一辆车之间保留车头距离。
    const stop=z+s*10.22,dx=x+s*1.22,h=grade(10.22)
    for(const a of [-1,1])barrier.box(dx+.86*a,h+.283,stop,.105,.565,.12,ink)
    for(let j=-4;j<=4;j++)barrier.box(dx+j*.255,h+.47,stop,.255,.32,.106,j%2?white:'#e23a27')
    barrier.post(dx,h+.7,stop,.108,.15,gold)
    grate(k,x+s*2.036,bottom,z+s*3, .48)
  }
  for(const t of passTrees){
    k.box(t.x,.16,t.z,1.26,.121,1.26,'#748848')
    k.tree(t.x,t.z,t.h,t.y,t.gold)
  }
  k.box(x,-.086,z,23.4,.232,4,road)
  k.box(x,.044,z,23.4,.02,.078,gold)
  vehicle(k,x-3.7,.03,z+.785,'#d4593e',PI/2)
  vehicle(k,x+6.24,.03,z-.785,'#f3c655',-PI/2)
  barrier.finish()
  const cars=[1,-1].map(s=>{
    const g=group(root,'下穿车流'),body=kit(g,'通行车辆')
    vehicle(body,0,0,0,s>0?'#e47932':'#78b6cd',s>0?PI:0)
    body.finish()
    for(const part of g.children)part.castShadow=false
    return {g,s}
  })
  const fill=pool.sheet(root,'下穿低点积水',x,z,5.2,22.8)
  const route=flow.path(root,...[-1,1].map(s=>Array.from({length:20},(_,i):P=>{
    const a=s*(11.98-i*.46)
    return [x+s*2.12,grade(a)+.09,z+a]
  })))
  return ({water,paths,currentRain},t,cut)=>{
    const depth=water.passCm
    gates.visible=depth>=passLimit
    // 封路前水位不高过轮胎；极端情景压缩纵向显示，保持桥下净空可读。
    const stopLevel=passLimit*.0075
    fill(bottom,depth<=passLimit?depth*.0075:stopLevel+(1.59-stopLevel)*(1-Math.exp((passLimit-depth)/67)))
    route.visible=paths&&!cut&&currentRain>0
    for(const {g,s} of cars){
      const u=s*(gates.visible?11.43:11.56-((1.37*t+(s>0?2.06:8.41))%23.12))
      const a=grade(u-.477),b=grade(u+.477)
      g.position.set(x+s*.644,(a+b)/2,z+u)
      g.rotation.x=-Math.atan2(b-a,.954)
    }
  }
}

function metro(root:T.Group,k:Kit,pool:Pools,flow:Flow,land:Land):Update{
  const x=passX,street=-.48,scale=.011,sill=street+scale*metroSill(false),top=street+scale*metroSill(true)
  const bottom=-1.73,steps=13,rise=(sill-bottom)/steps,run=.393
  ground(k,[-68.4,-45,2.6,24.4],[[x-2.6,x+2.6,8,24.4],plot(1)],walk)
  // 广场缓坡向站口收低，积水沿原坡面逐渐向路缘扩展。
  const apron=surfaces(root,'站前低洼铺地与盲道')
  const grade=(z:number)=>street+max(0,(z-18.56)/5.84)*(.1-street)
  function band(dx:number,a:number,b:number,w:number,h:number,color:string){
    const l=x+dx-w/2,r=l+w
    apron.face(color,[l,grade(a)+h,a],[l,grade(b)+h,b],[r,grade(b)+h,b],[r,grade(a)+h,a])
  }
  band(0,16.5,18.56,5.2,0,walk)
  band(0,18.56,24.4,5.2,0,walk)
  // 站厅保留可见的低处与通道，门口和最下层平台分开表现外水与进水。
  k.box(x,bottom-.134,12.25,5.2,.268,8.5,'#abb2a7')
  k.box(x,-.61,8.01,5.2,2.24,.17,ink)
  for(let j=0;j<steps;j++){
    const y=sill-rise*j,z=16.5-(j+.5)*run
    k.box(x,(y+bottom)/2,z,5.2,y-bottom,run,j%2?'#b7b6ad':'#d2ccb9')
    k.box(x,y+.01,z-run*.38,5.17,.025,.059,j===0?gold:white)
  }
  for(const dx of [-2.34,0,2.34]){
    const a=16.36,b=a-(steps-1)*run
    for(let i=0;i<steps;i+=3)k.post(x+dx,sill-i*rise+.28,a-i*run,.033,.56,ink)
    k.link([x+dx,sill+.56,a],[x+dx,bottom+rise+.56,b],.055,steel)
    k.link([x+dx,bottom+rise+.56,b],[x+dx,bottom+rise+.56,9.4],.055,steel)
    k.post(x+dx,bottom+.344,9.4,.033,.688,ink)
  }
  for(const s of [-1,1]){
    const a=x+s*2.77
    k.box(a,-.34,12.28,.36,2.3,8.57,'#bcbfaf')
    k.box(a,.825,12.28,.42,.087,8.57,teal)
    k.box(a,1.23,10.28,.19,.75,4.52,'#73b5b7')
    for(const z of [8.16,10.26,12.39])k.box(a,1.46,z,.152,1.39,.156,ink)
    k.box(a,1.81,10.29,.17,.083,4.47,white)
    k.box(a,1.05,14.47,.13,.072,4.12,steel)
    for(const z of [12.49,14.5,16.45])k.post(a,.93,z,.042,.306,steel)
    k.box(x+s*2.58,-.06,16.5,.188,.84,.218,ink)
    k.box(x+s*2.89,.348,20.17,.59,.495,7.14,stone)
    for(let i=0;i<13;i++)k.tuft(x+s*2.89,.651,16.97+i*.52,.31,.23,.414,i%5?leaf:'#eab140',i)
    band(1.08*s,16.83,18.56,.33,.016,'#ebb84d')
    band(1.08*s,18.56,24.37,.33,.016,'#ebb84d')
    for(let j=0;j<32;j++)band(1.08*s,17.08+.226*j,17.12+.226*j,.283,.027,'#fce293')
    grate(k,x+s*1.84,street,17.02,.83)
    for(const z of [6.3,11.88,18,22.52])lamp(k,x+s*10.83,z)
  }
  apron.finish()
  // 檐口退到下部平台上方，留出观察门槛和雨水沿阶梯下行的窗口。
  k.box(x,2.039,10.31,6.26,.174,5.18,'#366972')
  for(let i=-3;i<=3;i++)k.box(x+i*.857,2.137,10.31,.785,.044,5.06,'#7bc9d0')
  k.box(x,1.912,12.89,6.32,.67,.253,ink)
  k.box(x,1.572,12.94,6.33,.065,.21,'#df5948')
  label(root,'M   滨江路   1 号口','#194760',x,1.923,13.028,5.1,.591)
  // 临街小亭、座椅和等候区。
  k.box(-64.6,1.28,7,5.27,2.36,5.22,stone)
  k.box(-64.6,1.66,7,5.34,1.14,5.28,'#447383')
  k.box(-64.6,2.369,7,5.74,.236,5.64,'#c8613e')
  k.box(-64.6,2.54,7,5.54,.155,5.48,'#ffe0a1')
  for(let i=-3;i<=3;i++)k.box(-64.6+i*.8,1.62,9.68,.072,1.26,.084,white)
  k.box(-64.6,1.078,9.79,5.58,.127,.74,teal)
  for(const z of [12.4,17.3,21.94]){
    k.tree(-66.56,z,3.3);k.tree(-47.5,z-1.4,3.58,.1,z>18)
    seat(k,-49.84,z)
  }
  land.grass(-47.5,13.3,2.94,18.5)
  land.grass(-65.24,16.65,4.57,11.44,2)
  land.grass(-54.15,5.28,13.62,3.52,2)
  seat(k,-62.26,13.68);seat(k,-52.76,7.79,-1)
  const gate=group(root,'地铁防汛挡板')
  gate.position.set(x,sill,16.5)
  const gateKit=kit(gate,'挡板与止水胶条')
  const h=top-sill
  gateKit.box(0,h/2,0,5.13,h,.145,'#dd492d')
  for(const y of [.044,h-.051])gateKit.box(0,y,.009,5.14,.066,.164,gold)
  for(let j=-4;j<=4;j++)gateKit.box(.537*j,h/2,.081,.244,h*.45,.018,white)
  gateKit.finish()
  const outside=pool.sheet(root,'门外积水',x,20.44,5.2,7.88)
  const inside=pool.sheet(root,'站内平台积水',x,12.31,5.2,8.39)
  const spill=group(root,'漫过门槛的水')
  const curtain=new T.Mesh(new T.PlaneGeometry(4.83,1),new T.MeshBasicMaterial({
    color:'#4abbe1',transparent:true,opacity:.59,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
  }))
  spill.add(curtain);curtain.renderOrder=3;curtain.position.x=x
  const along=flow.path(root,...[-1,1].map(s=>[[x+s*1.35,.146,23.94],[x+s*1.54,street+.09,18.56],[x+s*1.84,street+.067,17.02]] as P[]))
  const down=flow.path(spill,...[-1,1].map(s=>[[x+s*1.21,sill+.14,16.25],[x+s*1.21,sill+.125,16.04],
    [x+s*1.21,bottom+.28,11.62],[x+s*1.21,bottom+.26,9.65]] as P[]))
  return ({conditions:c,water:w,paths,currentRain},_,cut)=>{
    gate.visible=c.board
    outside(street,min(.55,w.metroOutsideCm*scale))
    inside(bottom,(sill-bottom-.05)*(1-Math.exp(-w.metroCm/24)))
    along.visible=paths&&!cut&&currentRain>0
    spill.visible=w.metroCm>0
    down.visible=spill.visible&&paths&&!cut
    if(!spill.visible)return
    const overflow=1-Math.exp(-w.metroCm/3.5)
    const high=street+w.sill*scale+min(.045,w.metroCm*scale),drop=high-bottom-.096,length=hypot(5.28,drop)
    curtain.material.opacity=.59*overflow
    curtain.scale.x=.35+.65*overflow
    curtain.scale.y=length
    curtain.rotation.x=Math.atan2(5.28,drop)
    curtain.position.set(x,high-drop/2,13.95)
    down.scale.y=drop/(sill-bottom-.14)
    down.position.y=high+.075-down.scale.y*(sill+.14)
  }
}

function residential(root:T.Group,k:Kit,pool:Pools,flow:Flow,land:Land):Update{
  const x=58.2,z=-13.25
  const home:Rect=[x-6,x+6,z-4.1,z+4.1]
  ground(k,[45,71.4,-27.4,-2.6],[home,plot(2)],'#ccc2a9')
  const roof=surfaces(root,'住宅坡瓦屋面')
  const rnd=random(434)
  flats.forEach((f,index)=>{
    const d=2.18,w=index?f.halfZ:f.halfX,n=index?5:6
    const at=(u:number,y:number,v:number):P=>index?[f.x-v,y,f.z+u]:[f.x+u,y,f.z+v]
    const part=(u:number,y:number,v:number,a:number,b:number,c:number,t:string)=>
      k.box(...at(u,y,v),a,b,c,t,index?-PI/2:0)
    const eave=.1+n*.98,tint=index?'#e1c392':'#efddbd'
    part(0,.1+.49*n,0,2*w,.98*n,d*2,tint)
    part(0,.264,0,w*2+.06,.32,d*2+.08,'#95775f')
    part(0,eave,0,2*w+.26,.171,d*2+.31,'#f3e7ce')
    for(const s of [-1,1]){
      const a=at(-w-.13,eave+.085,s*(d+.155)),b=at(w+.13,eave+.085,s*(d+.155))
      const c=at(w-.93,f.top,0),v=at(-w+.93,f.top,0)
      roof.face(s>0?'#c85b3b':'#b85533',a,b,c,v)
      const j=at(s*(w+.13),eave+.085,-d-.155),l=at(s*(w+.13),eave+.085,d+.155)
      roof.face('#b44e39',j,l,at(s*(w-.93),f.top,0),j)
      part(s*(w-.46),eave*.5,d+.087,.092,eave,.092,'#756d58')
      part(s*w,eave*.48,-.12,.114,eave*.94,1.02,'#a58767')
      for(let j=0;j<n;j++)part(s*(w+.069),j*.98+.68,-.12,.052,.548,.623,'#628089')
    }
    part(0,f.top,0,2*w-1.79,.086,.152,'#c87548')
    const bays=index?8:12
    for(let i=0;i<bays;i++){
      const u=(i-(bays-1)/2)*(2*w-1.17)/bays
      for(let j=0;j<n;j++){
        const y=.657+j*.98
        const glass=rnd()>.55?'#376072':'#68969e'
        part(u,y,-d-.015,.87,.482,.05,glass)
        if(i%4===1&&j===0){
          part(u,.578,d+.018,.91,.972,.074,ink)
          part(u,1.074,d+.273,1.38,.124,.68,teal)
          part(u,.16,d+.24,1.16,.119,.58,stone)
          continue
        }
        part(u,y,d+.044,1.05,.584,.092,glass)
        part(u,y,d+.097,.046,.591,.05,white)
        if(i%4===0||i%4===3){
          part(u,y-.276,d+.237,1.34,.093,.476,stone)
          part(u,y-.143,d+.433,1.32,.242,.073,j%2?'#c97e52':'#ebc582')
          if(j>0&&rnd()>.45)part(u,y+.318,d+.198,1.25,.063,.493,rnd()>.5?teal:'#b95135')
        }else if(j>0&&rnd()>.45){
          part(u+.445,y-.362,d+.169,.38,.222,.34,'#f0f3e9')
          part(u+.447,y-.363,d+.342,.224,.157,.019,'#7e999a')
        }
      }
    }
  })
  roof.finish()
  // 入口门房、围墙和停车位保持原位，两方案只换庭院的铺装、下凹绿地和水层。
  for(const s of [-1,1]){
    const end=x+s*2.22
    k.box(end,.87,-3.72,.438,1.54,.479,'#ab6a47')
    k.box(end,1.657,-3.72,.578,.109,.583,white)
    k.box(x+s*7.47,.28,-3.72,10.16,.36,.18,'#aa6650')
    k.box(x+s*7.47,.8,-3.72,10.16,.078,.091,ink)
    for(let j=0;j<20;j++)k.post(x+s*(2.58+j*.515),.629,-3.72,.037,.421,steel)
    lamp(k,x+s*5.43,-8.33);lamp(k,x+s*5.43,-18.47)
    land.grass(x+s*6.32,-5.882,7.02,2.77,s===1?1:2)
    k.tree(x+s*5.2,-5.56,3.06,.108,s===1)
    seat(k,x+s*3.27,-7.87)
  }
  k.box(x,1.57,-3.72,4.54,.51,.21,'#9a5140')
  label(root,'梧 桐 里','#994a35',x,1.563,-3.601,3.66,.442)
  land.grass(47,-18.81,2.2,4.72)
  // 在原有住房与院落之间保留两档可硬化空地，避开楼门、车位和庭院汇水路径。
  land.grass(x,-18.93,3.05,2.76,2)
  for(const side of [-1,1]){
    land.grass(x+side*4.99,-18.93,3.28,2.76)
    land.grass(x+side*6.54,z,.9,7.76,side<0?1:2)
  }
  for(let j=0;j<7;j++){
    const u=-18.3+j*1.608
    if(j!==2&&j!==5)vehicle(k,49.82,.11,u,['#eed898','#8495aa','#bd543b'][j%3]!,PI/2)
    k.box(49.83,.112,u-.756,2.43,.022,.043,white)
  }
  for(const a of [51.57,57.73,63.87])grate(k,a,.1,-8.78,.73)
  const hard=group(root,'小区硬地'),garden=group(root,'改造庭院')
  const old=kit(hard,'水泥晒场'),green=kit(garden,'透水铺装与下凹花园')
  const court=surfaces(hard,'老院低洼硬地')
  const point=(i:number,j:number):P=>{
    const a=(i-12)/12,b=(j-8)/8
    return [x+6*a,.1-.21*(1-a*a)*(1-b*b),z+4.1*b]
  }
  for(let i=0;i<24;i++)for(let j=0;j<16;j++){
    const color=(Math.floor(i/4)+Math.floor(j/4))%3?'#c2b9a3':'#cbbfa6'
    court.face(color,point(i,j),point(i,j+1),point(i+1,j+1),point(i+1,j))
  }
  court.finish()
  for(const s of [-1,1])for(const a of [-1,1]){
    old.box(x+4.96*s,.186,z+3.2*a,1.39,.33,1.24,stone)
    old.tuft(x+4.96*s,.492,z+3.2*a,.63,.343,.53,leaf)
    green.tree(x+3.44*s,z+2.01*a,2.59,-.32,a>0)
  }
  old.finish()
  green.box(x,-.67,z,12,.46,8.2,'#95b647')
  for(let i=0;i<16;i++)for(let j=0;j<12;j++){
    if(i>1&&i<14&&j>1&&j<10)continue
    green.box(x+(i-7.5)*.75,-.178,z+(j-5.5)*8.2/12,.726,.553,.667,(i+j)%3?'#d99e68':'#ecbb7f')
  }
  const banks=surfaces(garden,'庭院植草缓坡')
  const rim=(r:number,s:number,t:number):P=>[x+s*(3.36+1.14*r),-.44+.527*r,z+t*(1.63+1.102*r)]
  for(const s of [-1,1]){
    banks.face('#8cb346',rim(1,s,-1),rim(1,s,1),rim(0,s,1),rim(0,s,-1))
    banks.face('#a8c753',rim(1,-1,s),rim(1,1,s),rim(0,1,s),rim(0,-1,s))
    for(let j=0;j<18;j++){
      const u=x-3.87+j*.455,v=z+s*(1.98+.448*rnd())
      green.tuft(u,-.058,v,.367,.347,.351,j%3?leaf:'#669838',j)
      if(j%3===0)green.tuft(u,.17,v,.211,.193,.247,j%2?'#ffbd48':'#f47b67',j)
    }
    green.post(x+s*2.62,-.18,z,.261,.53,stone)
    grate(green,x+s*2.62,.086,z,.461)
  }
  banks.finish();green.finish()
  const wet=pool.sheet(garden,'庭院静蓄水',x,z,9,5.46)
  const pond=pool.sheet(hard,'硬地积水',x,z,12,8.2)
  const oldPath=flow.path(hard,...[-1,1].map(s=>[[x+3*s,.17,-19.58],[x+2.14*s,.149,-13.42],[57.73,.14,-8.79]] as P[]))
  const newPath=flow.path(garden,...[-1,1].map(s=>[[x+1.9*s,.23,-19.58],[x+1.9*s,.18,-15.93],[x+1.9*s,-.254,-14.4]] as P[]))
  return ({conditions:c,water:w,paths,currentRain},_,cut)=>{
    hard.visible=!c.estate;garden.visible=c.estate
    wet(-.44,.48*w.estateLevel);pond(-.11,.203*(1-Math.exp(-w.streetCm/32)))
    oldPath.visible=newPath.visible=paths&&!cut&&currentRain>0
  }
}

function floodPark(root:T.Group,k:Kit,pool:Pools,flow:Flow):Update{
  const x=58.2,z=13.5,floor=-1.36
  const low=group(root,'下沉活动场'),level=group(root,'平地公园')
  const site=group(root,'活动草坪与球场'),field=kit(site,'球场与篮架')
  ground(k,[45,71.4,2.6,24.4],[[x-10,x+10,z-7.4,z+7.4]],'#9dbc4f')
  const banks=surfaces(low,'逐级抬升的公园岸坡')
  const turf=kit(low,'坡岸植物与水尺')
  // 圆角场地逐圈向上连接至公园外缘，水位与连续岸坡相交。
  const contour=(i:number,r:number,y:number):P=>{
    const a=PI*i/40
    const f=(t:number)=>Math.sign(t)*Math.pow(abs(t),.49)
    return [x+(6.4+3.6*r)*f(cos(a)),y,z+(3.8+3.6*r)*f(sin(a))]
  }
  const sections=[
    [0,floor,'#7bb045'],[.18,-1.12,'#83b341'],[.34,-1.05,'#cdc38a'],
    [.55,-.59,'#73a54a'],[.67,-.52,'#ebd395'],[.91,.1,'#94bd54'],
  ] as const
  for(let i=0;i<80;i++){
    let a:P=[x,floor,z],b=a
    for(const [r,y,c] of sections){
      const q=contour(i,r,y),p=contour(i+1,r,y)
      banks.face(c,a,q,p,b);a=q;b=p
    }
    // 每十个分段正好命中一个角或一条边的中点，避免街角留下小三角缺口。
    const edge=(j:number):P=>{
      const a=PI*j/40,dx=cos(a),dz=sin(a),m=max(abs(dx),abs(dz))
      return [x+10*dx/m,.1,z+7.4*dz/m]
    }
    banks.face('#9dbc4f',a,edge(i),edge(i+1),b)
    if(i%2===0&&abs(a[2]-z)>1.23&&abs(a[0]-x)>1.45){
      const [u,y,v]=contour(i,.802,-.21)
      turf.tuft(u,y+.118,v,.497,.374,.443,i%8?leaf:'#f5bf58',i)
    }
  }
  banks.finish()
  for(const s of [-1,1]){
    for(let i=0;i<10;i++){
      const y=.118-(9-i)*.146
      turf.box(x,y-.28,z+s*(3.74+i*.352),2.16,.56,.356,i%2?'#be8c60':'#eac082')
    }
    turf.post(x+s*6.34,-.445,z,.059,1.92,ink)
    for(let i=0;i<10;i++)turf.box(x+s*6.34,floor+.091+i*.147,z,.184,.145,.167,i%2?white:'#cb4831')
    k.box(x,.12,z+s*8.25,21.4,.052,1.16,'#f4dfaa')
    k.box(x+10.64*s,.12,z,1.1,.055,17.68,'#f4dfaa')
    for(const j of [-1,1])lamp(k,x+s*11.42,z+5.29*j)
    seat(k,x+4.47*s,z+7.41,-1)
    k.box(x,.117,z+s*9.88,2.2,.037,2.04,walk)
  }
  for(const t of parkTrees)k.tree(t.x,t.z,t.h,t.y,t.gold)
  turf.finish()
  slab(level,'平地活动草坪',[x,-.245,z],[20,.69,14.8],'#8fc049')
  // 高地休息廊独立于下沉区域，调蓄期仍保留环形步道。
  for(const a of [-1,1])for(const s of [-1,1])
    k.box(66.8+2.14*a,1.118,5.25+.927*s,.176,2.047,.176,'#8a5a36')
  for(const a of [-1,1])k.box(66.8,2.092,5.25+.92*a,4.95,.182,.217,'#885023')
  for(let i=0;i<13;i++)k.box(64.44+i*.397,2.244,5.25,.259,.174,2.75,'#da9b53')
  seat(k,66.8,5.13,-1)
  field.box(x,.015,z,10.37,.033,5.72,'#438e83')
  for(const s of [-1,1]){
    field.box(x+s*4.9,.047,z,.051,.022,5.16,white)
    field.box(x,.047,z+s*2.58,9.84,.022,.056,white)
    field.box(x+s*4,.042,z,1.75,.019,1.85,'#d98b51')
    field.post(x+s*5.2,.672,z,.058,1.315,ink)
    field.link([x+s*5.2,1.27,z],[x+s*4.78,1.27,z],.048,ink)
    field.box(x+s*4.78,1.31,z,.082,.411,.805,white)
    field.link([x+s*4.78,1.221,z],[x+s*4.51,1.221,z],.045,'#ce4f2b')
  }
  field.box(x,.049,z,.055,.021,5.14,white)
  for(let j=0;j<24;j++){
    const a=j*PI/12
    field.box(x+.78*cos(a),.047,z+.78*sin(a),.046,.017,.198,white,-a)
  }
  field.finish()
  const people=group(site,'晴天活动'),game=kit(people,'场上球员')
  for(const [dx,dz,shirt] of [[-3.12,-1.34,'#ee772e'],[-.69,1.44,white],[1.54,-.23,'#ee772e'],[2.86,.27,white]] as const){
    const u=x+dx,v=z+dz
    game.tuft(u,.692,v,.105,.119,.109,'#d6986a')
    game.box(u,.459,v,.239,.292,.17,shirt)
    for(const s of [-1,1]){
      game.link([u,.34,v+s*.05],[u+s*.126,.062,v+s*.095],.046,ink)
      game.link([u,.545,v+s*.09],[u+.188,.43-s*.162,v+s*.137],.034,'#cb8752')
    }
  }
  game.tuft(x+1.87,.41,z-.143,.114,.114,.114,'#fa8735');game.finish()
  people.traverse(o=>o.castShadow=false)
  const lake=pool.sheet(low,'公园调蓄水面',x,z,20,14.8)
  const path=flow.path(low,...[-1,1].map(s=>[[x+s*10.83,.231,z],[x+s*9.69,.21,z],
    [x+s*8.72,-.249,z],[x+s*7.54,-.856,z],[x+s*6.8,-1.1,z]] as P[]))
  path.name='公园进水方向'
  const points=path.geometry.getAttribute('position')
  const slope=Array.from({length:points.count},(_,i)=>points.getY(i))
  let lastSurface=-Infinity
  return ({water:w,conditions:c,paths,currentRain},_,cut)=>{
    low.visible=c.park;level.visible=!c.park;site.position.y=c.park?floor:.1
    people.visible=currentRain===0&&w.roads===0&&w.parkLevel===0
    const base=floor+.032,rise=w.parkLevel*1.366
    lake(base,rise)
    path.visible=c.park&&paths&&!cut&&w.parkInflow>0
    // 水位淹过坡面时让箭头贴着水面，退水时按原坡恢复，避免倒拖残留。
    const surface=base+rise
    if(path.visible&&lastSurface!==surface){
      for(let i=0;i<points.count;i++)points.setY(i,max(slope[i]!,surface+.075))
      points.needsUpdate=true
      path.geometry.computeBoundingSphere()
      lastSurface=surface
    }
  }
}

export function buildDistrict(root:T.Group){
  const area=group(root,'街区实景')
  const k=kit(area,'建筑、道路与行道树')
  const pool=pools(),flow=runoff(),land=landUse(area)
  const update=[crossing(area,k,pool,flow,land),metro(area,k,pool,flow,land),
    residential(area,k,pool,flow,land),floodPark(area,k,pool,flow),strips(area,pool,flow)]
  k.finish();land.finish();measureCrowns(area)
  return (v:Frame,t:number,cut:boolean,intensity:number)=>{
    pool.update(t,intensity);flow.clock.value=t
    land.hard(v.conditions.hard)
    for(const run of update)run(v,t,cut)
  }
}
