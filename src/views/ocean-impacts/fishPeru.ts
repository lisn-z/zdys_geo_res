// 课件自含的程序建模资源，采用与洋流分布图一致的船体与岸线尺度。
import * as THREE from 'three'
import { Paint } from './fishPaint'

// 北岸向 -z 延伸，近侧海床剖面与上涌路径共用一条坡面。
const front = 2.65
const { sin, cos, abs, exp, PI } = Math
const smooth = THREE.MathUtils.smoothstep
const point = (x:number, y:number, z:number) => new THREE.Vector3(x,y,z)
const hill = (t:number) => exp(-t*t)

export function coast(z:number) {
  const near = 2.07 + .22*sin(2.1*z) + .08*cos(4.7*z) + .11*sin(1.25*z)
  return near + smooth(-z,3,21)*(1.6*cos(.82*z) + 2.55*sin(.35*z) + .58*cos(2.1*z))
    - 3.4*hill((z+14)/2.8) - 9*hill((z+33)/5.5)
}

export function elevation(x:number,z:number) {
  const d=x-coast(z)
  if (d<0) return .64*d/(1-.11*d)-.33*smooth(-d,1,4)+.065*sin(4*x+z)*smooth(-d,.4,1.4)
  const bay=hill((z+.15)/1.06)
  const wall=.09 + .18*(1-bay) + .36*hill((z+2.6)/.91) + .21*hill((z-1.57)/.44)
  const terrace=wall*smooth(d,.09,.29+.13*bay)+.14*smooth(d,.52,1.32)
  const step=.075*(1+sin(3.1*z+1.5*d))*smooth(d,.3,1.25)
  const lip=.062*sin(9*d+z*3.5)*sin(4.4*z+d)*smooth(d,.0,.25)
  const inner=d-1.12+.36*sin(1.1*z)
  const ridge=.51+.25*abs(sin(.87*d-.62*z))+.15*abs(sin(2.3*d+.72*z))
    +.07*abs(sin(5.4*d-1.45*z))+.057*cos(8.21*d+z*4.8)
  const mass=.61*hill((z+.76)/2.81)+1.36*hill((z+5.5)/2.64)
    +.54*smooth(d,2.3,9.7)*(1+.19*sin(z*.86-d*.48))
  const spine=mass*smooth(inner,0,2.15)*(.74+.23*cos(.93*d+.47*z)+.19*ridge)
  const gully=.47*abs(sin(.56*z+.83*d+.3*sin(2.7*z+d)))
  const local=terrace+step+lip+spine*(.47*ridge+.38+gully*.43)
  if(z>=-4.6)return Math.max(.001,local)
  // 远山的主脊独立于蜿蜒的岸线。交错的鞍部、沟谷与岬角沿不同方向延伸。
  const u=x+.58*sin(.36*z+.51*x)+.19*sin(x*1.41-.37*z)
  const v=z+.93*sin(.43*x+.12*z)+.21*cos(.66*x+.91*z)
  const heights=1.51*hill((u-1.73+.55*(v+12))/3.6)*hill((v+12)/3.6)
    +1.96*hill((u-5.6-.41*(v+18))/4.1)*hill((v+18)/5.3)
    +1.61*hill((u+4.45+.26*(v+32))/3.8)*hill((v+32)/5.1)
    +2.67*hill((u-2.86+.59*(v+37))/4.9)*hill((v+37)/4.9)
    +2.06*hill((u-13.5-.72*(v+20))/6.1)*hill((v+20)/7.8)
  const relief=.917+.067*sin(1.29*u-.95*v)+.054*abs(sin(2.51*u+1.89*v))+.032*cos(5.88*u-3.73*v)
  const distant=(.41+heights)*relief*smooth(d,0,3.53)+.15*smooth(d,.04,.64)+lip*.44
  return Math.max(.001,THREE.MathUtils.lerp(local,distant,smooth(-z,4.6,11.7)))
}

// 岩层随坡体褶皱，断面与裸岩均以世界坐标着色。表面在日照下显暖色，潮湿处偏灰蓝。
const rockVertex=/* glsl */ `
  varying vec3 p,n;
  #include <fog_pars_vertex>
  void main(){
    p=position;
    n=normal;
    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`
const rockFragment=/* glsl */ `
  varying vec3 p,n;
  #include <fog_pars_fragment>
  float hash(vec2 a){
    vec3 q=fract(vec3(a.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 p){
    vec2 a=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(a),hash(a+vec2(1.,0.)),f.x),
               mix(hash(a+vec2(0.,1.)),hash(a+1.),f.x),f.y);
  }
  float mineral(vec2 st){
    mat2 r=mat2(1.74,.85,-.85,1.74);
    return .51*noise(st)+.27*noise(r*st)+.15*noise(r*r*st)+.07*noise(r*r*r*st);
  }
  void main(){
    vec3 normal=normalize(n);
    vec2 face=p.xy+vec2(p.z*.59,-p.z*.63);
    float grain=mineral(face*14.3);
    float wash=mineral(face*2.03);
    float flecks=noise(face*vec2(73.,91.))-.5;
    float warp=.134*sin(2.18*p.x+.57*p.z)+.077*cos(.7*p.x+2.65*p.y)+.29*wash+.049*grain;
    float layer=p.y+warp;
    float beds=noise(vec2(.32*p.x,layer*7.4));
    float veins=noise(vec2(p.x*2.,layer*33.));
    float fissures=1.-smoothstep(.015,.066,abs(noise(face*vec2(8.,1.6)+wash*3.)-.47));
    float silt=(grain-.5)*.29+(beds-.5)*.22+(veins-.5)*.115+.054*flecks;
    #ifdef STRATA
      vec3 dry=mix(vec3(.365,.225,.178),vec3(.766,.536,.345),wash*.55+beds*.45);
      vec3 wet=mix(vec3(.104,.19,.245),vec3(.28,.385,.41),grain);
      vec3 color=mix(dry,wet,1.-smoothstep(-1.56,.23,p.y));
      float dark=1.-smoothstep(-4.72,-.26,p.y);
      color=mix(color,vec3(.048,.102,.174),dark*.93);
      color+=silt*mix(.31,.61,smoothstep(-3.,.04,p.y));
      color+=.052*smoothstep(.75,.89,veins);
      color*=.98-.11*fissures;
      float depth=-p.y+max(0.,p.z-2.65);
      color=mix(color,vec3(.022,.062,.112)+.037*(wash-.5),smoothstep(4.16,13.,depth)*.95);
    #else
      float flatness=abs(normal.y);
      float sun=max(0.,dot(normal,normalize(vec3(-.65,.78,.36))));
      float rock=smoothstep(.15,.7,1.-flatness+.49*(wash-.43));
      vec3 sand=mix(vec3(.77,.511,.31),vec3(.999,.831,.55),.56*wash+.44*grain);
      vec3 cliff=mix(vec3(.49,.265,.195),vec3(.83,.52,.31),.64*wash+.36*beds);
      vec3 color=mix(sand,cliff,rock);
      color+=silt*(.42+rock*.42);
      color=mix(color,vec3(.98,.843,.629),.66*smoothstep(.0,.03,p.y)*(1.-smoothstep(.03,.12,p.y))*flatness);
      color*=.67+.49*sun+.084*flatness;
      color*=1.-fissures*rock*.29;
      color+=vec3(.075,.096,.148)*(1.-sun);
      color=mix(color,vec3(.407,.34,.32)+silt,.87*(1.-smoothstep(-.08,.12,p.y)));
      color=mix(color,vec3(.11,.266,.314)+.57*silt,1.-smoothstep(-1.38,-.066,p.y));
      color*=.66+.34*smoothstep(-3.,-.78,p.y);
      color=mix(color,vec3(.66,.634,.672),smoothstep(.54,4.28,p.y)*.48);
    #endif
    gl_FragColor=sRGBTransferEOTF(vec4(clamp(color,0.,1.),1.));
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

function naturalRock(strata=false){
  return new THREE.ShaderMaterial({
    vertexShader:rockVertex,fragmentShader:rockFragment,side:THREE.DoubleSide,
    fog:!strata,uniforms:THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    defines:strata?{STRATA:1}:{},toneMapped:false,
  })
}

function terrain(root: THREE.Group) {
  // 海岸与前方剖面细分较密，山脊延伸至远景雾中。
  const interval=(a:number,b:number,n:number)=>Array.from({length:n},(_,i)=>a+(b-a)*i/n)
  const xs=[...interval(-32,-6,28),...interval(-6,1,54),...interval(1,6,103),...interval(6,16,48),...interval(16,58,27),58]
  const zs=[...interval(front,-7.9,128),...interval(-7.9,-23,74),...interval(-23,-60,59),-60]
  const w=xs.length,positions:number[]=[],indices:number[]=[],edge:number[]=[],cut:number[]=[]
  zs.forEach((z,j)=>xs.forEach((x,i)=>{
    const y=elevation(x,z)
    positions.push(x,y,z)
    if(i>0&&j>0){
      const a=j*w+i
      indices.push(a-w-1,a-w,a,a-w-1,a,a-1)
    }
    if(j===0){
      edge.push(x,y,z,x,-4.8,z)
      if(i>0){
        const b=i*2
        cut.push(b-2,b-1,b,b-1,b+1,b)
      }
    }
  }))
  // 沿剖面底边向观者一侧弯折。竖屏俯视时下方射线越过垂直面，仍能落在连续岩层上。
  let previous=xs.map((_,i)=>i*2+1)
  for(let j=1;j<=13;j++){
    const angle=Math.min(j,12)*PI/24
    const z=j===13?108:front+1.7*(1-cos(angle))
    const y=j===13?-22:-4.8-1.7*sin(angle)
    const row=xs.map((x,i)=>{
      const k=edge.length/3
      edge.push(x,y,z)
      if(i>0)cut.push(previous[i-1]!,k-1,previous[i]!,k-1,k,previous[i]!)
      return k
    })
    previous=row
  }
  const build=(xyz:number[],faces:number[],material:THREE.ShaderMaterial)=>{
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
    g.setIndex(faces)
    g.computeVertexNormals()
    root.add(new THREE.Mesh(g,material))
  }
  const stone=naturalRock()
  build(positions,indices,stone)
  build(edge,cut,naturalRock(true))
  return {stone,build}
}

type Random=()=>number

function reefs(ground:ReturnType<typeof terrain>,random:Random){
  const positions:number[]=[],indices:number[]=[]
  function boulder(x:number,z:number,size:number,h:number,d:number){
    const y=elevation(x,z)-h*.06, start=positions.length/3
    const count=8,phase=PI*random(),slope=.15+random()*.23
    for(let row=0;row<4;row++){
      for(let i=0;i<count;i++){
        const a=2*PI*i/count+phase+row*.059
        const scale=(.9+.17*sin(3*a+x)+.13*random())*[.85,1,.82,.47][row]!
        const top=[-.81,.08,.66,.94][row]!+slope*cos(a+5*z)+.13*random()
        positions.push(x+size*(scale*cos(a)+.14*top),y+h*top,z+d*scale*sin(a))
        if(row>0){
          const c=start+row*count+i,b=start+row*count+(i+1)%count
          indices.push(c-count,c,b,b,b-count,c-count)
        }
      }
    }
    const center=positions.length/3
    positions.push(x+.12*size,y+h*1.05,z)
    for(let i=0;i<count;i++)indices.push(center,center-count+(i+1)%count,center-count+i)
  }
  for(let i=0;i<351;i++){
    const z=2.35-14*random()**1.75
    const x=coast(z)-.34+.75*random()
    if(abs(z-.23)<.27)continue
    const r=.024+.18*random()**2
    const h=r*(.49+random()*.86)
    boulder(x,z,r,h,.78*r)
  }
  for(let i=0;i<96;i++){
    const x=-6.2+8.21*random()
    const r=.018+.085*random()**2
    boulder(x,front-r*.33,r,.71*r,.69*r)
  }
  for(const z of [-3.12,-4.17,-6.36,-6.59,-9.3,-11.74]){
    for(let j=0;j<7;j++){
      const s=z+(random()-.5)*.71
      const x=coast(s)-.31+.35*random()
      const r=.187+.42*random()
      boulder(x,s,r,r*(.78+.74*random()),r*.94)
    }
  }
  ground.build(positions,indices,ground.stone)
}

function port(random:Random){
  const art=new Paint()
  const colorWall=[0xfff0d3,0xe7cfad,0xf5ddae,0xd8855b,0x76b8b8,0xffcb75,0xfff4df]
  const tiles=[0xb74d32,0xd66536,0xc08857,0x6e817e,0xb04021]
  const pick=(a:number[])=>a[Math.floor(random()*a.length)]!
  const beam=(a:THREE.Vector3,b:THREE.Vector3,width:number,color:number)=>{
    const tangent=b.clone().sub(a).normalize()
    const u=tangent.clone().cross(abs(tangent.y)<.98?point(0,1,0):point(0,0,1)).normalize().multiplyScalar(width*.5)
    const v=tangent.clone().cross(u)
    const corner=(p:THREE.Vector3,i:number)=>p.clone().addScaledVector(u,i%4<2?1:-1).addScaledVector(v,(i+1)%4<2?1:-1)
    for(let i=0;i<4;i++)art.quad(corner(a,i),corner(a,i+1),corner(b,i+1),corner(b,i),color)
  }
  const shade=0x374755
  function house(x:number,z:number,w:number,d:number,levels:number,awning:boolean){
    const y=elevation(x,z), wall=pick(colorWall),tile=pick(tiles)
    const yMax=Math.max(y,...[-1,1].flatMap(i=>[-1,1].map(j=>elevation(x+i*w*.5,z+j*d*.5))))
    if(yMax-y>.255)return
    const h=.148+.031*random()
    const base=yMax-.014, top=base+levels*h, floor=base-.39
    const west=x-w*.5,south=z+d*.5
    art.box(x,(top+floor)/2,z,w,top-floor,d,wall)
    art.box(x,base-.024,z,w+.009,.062,d+.009,0x87604a)
    const windowColor=pick([0x244654,0x285164,0x503733])
    for(let j=0;j<levels;j++){
      const mid=base+h*(j+.51)
      for(let i=0;i<3;i++){
        const cx=x+w*(i-1)*.302
        const door=j===0&&i===1
        art.box(cx,mid-(door?.019:0),south+.003,.049,door?.129:.064,.008,windowColor)
        art.box(cx,mid+.044,south+.009,.071,.012,.018,0xffecd5)
        if(!door)art.box(cx,mid-.035,south+.012,.064,.01,.021,tile)
      }
      for(let i=0;i<2;i++){
        const cz=z+d*(i-.5)*.47
        art.box(west-.004,mid,cz,.009,.069,.046,windowColor)
        art.box(west-.012,mid+.042,cz,.026,.012,.068,0xffecc8)
      }
      if(j===1) {
        art.box(x,mid-.087,south+.034,w,.023,.112,0x965038)
        art.box(x,mid-.038,south+.08,w,.009,.009,shade)
        for(let i=0;i<7;i++)art.box(x+w*(i/6-.5),mid-.065,south+.08,.007,.057,.007,shade)
      }
    }
    if(random()>.38){
      const ridge=top+.067
      const roof=(side:number,t:number)=>point(x+(w*.54+.011)*side,side?top:ridge,z+(d*.5+.018)*t)
      for(const sign of [-1,1]){
        art.face(roof(-1,sign),roof(1,sign),roof(0,sign),wall)
        art.quad(roof(sign,-1),roof(sign,1),roof(0,1),roof(0,-1),tile)
        beam(roof(sign,-1),roof(sign,1),.016,0x843421)
        for(let i=-4;i<5;i++)beam(roof(sign,.205*i),roof(0,.205*i),.005,0xd78351)
      }
      beam(roof(0,-1),roof(0,1),.017,0xd77c4c)
    }else{
      art.box(x,top+.011,z,w+.042,.028,d+.034,0xf3dab5)
      if(random()>.36)art.box(x+.045,top+.06,z-.06,.119,.089,.094,tile)
    }
    if(awning){
      for(let i=0;i<6;i++){
        const u=x+(i/6-.5)*w,v=u+w/6
        art.quad(point(u,base+.134,south),point(v,base+.134,south),point(v,base+.098,south+.109),point(u,base+.098,south+.109),i%2?tile:0xfff0c7)
      }
    }
  }
  // 顺坡散布的灰泥房，留出从码头通往高处的巷道。
  for(let row=0;row<14;row++){
    const z=.74-row*.493
    for(let j=0;j<4;j++){
      const x=2.57+j*.433+.12*sin(.93*row)+.061*random()
      if(x<coast(z)+.395 || (row>4&&row<7&&j<2) || random()<.17)continue
      house(x,z+.06*random(),.255+.097*random(),.273+.078*random(),random()<.59?1:2,row<3&&j!==2)
    }
  }
  // 护舷、承梁和木桩一起伸入潮下带。
  const pier=.24
  for(let i=0;i<26;i++){
    const x=1.272+i*.049
    art.box(x,.152,pier,.046,.039,.345,pick([0xb6804c,0xd99d65,0xbc8657]))
  }
  for(const sign of [-1,1]){
    const z=pier+.137*sign
    art.box(1.89,.105,z,1.271,.049,.051,0x694630)
    for(let i=0;i<6;i++){
      const x=1.286+.236*i
      const y=Math.min(.09,elevation(x,z)-.18)
      art.box(x,(y+.25)/2,z,.048,.25-y,.048,0x603e2f)
      art.box(x,.25,z,.055,.02,.055,0xc39164)
      if(i<5)beam(point(x,.097,z),point(x+.236,-.11,z),.031,0x81573a)
    }
  }
  for(let i=0;i<5;i++){
    const x=1.91+(i%3)*.102,z=pier-.075+.11*Math.floor(i/3)
    art.box(x,.215,z,.089,.078,.095,i%2?0x247b78:0xc98045)
    art.box(x,.243,z,.094,.012,.104,0xe8c18a)
  }
  const px=2.412,pz=-2.149
  const base=elevation(px,pz)
  // 岬角信标的石座、红白塔身、栏杆与灯室。
  function drum(y:number,h:number,r:number,s:number,color:number){
    const p=(i:number,t:number)=>point(px+(t?s:r)*cos(PI*i/8),base+y+h*t,pz+(t?s:r)*sin(PI*i/8))
    for(let i=0;i<16;i++){
      const brightness=.92+.22*cos(i*PI/8-2.59)
      art.quad(p(i,0),p(i+1,0),p(i+1,1),p(i,1),color,brightness)
      art.face(p(i,1),p(i+1,1),point(px,base+y+h,pz),color)
    }
  }
  drum(-.43,.5,.183,.142,0xc09b71)
  drum(.07,.313,.132,.111,0xffefcf)
  drum(.383,.166,.111,.10,0xd95036)
  drum(.549,.174,.10,.087,0xfff5da)
  drum(.723,.047,.148,.148,0x393d46)
  drum(.77,.142,.079,.079,0xffcc73)
  drum(.912,.095,.121,.015,0x9e3e2c)
  drum(.826,.011,.141,.141,0x31353e)
  for(let i=0;i<8;i++){
    const a=i*PI/4
    art.box(px+.141*cos(a),base+.8,pz+.141*sin(a),.011,.085,.011,0x30333b)
    art.box(px+.081*cos(a),base+.842,pz+.081*sin(a),.012,.152,.012,0x212f3b)
  }
  art.box(px,base+.221,pz+.124,.058,.18,.016,shade)
  art.box(px,base+.632,pz+.097,.037,.068,.013,shade)
  // 从木栈桥通往高处聚落的碎石小径。两侧各自采样高程，使石阶随坡势转弯。
  for(let i=0;i<47;i++){
    const s=i/47
    const tread=(u:number,k:number)=>{
      const x=2.43+2.27*u,z=.248+.85*u+.118*sin(8*u)+(.074+.008*cos(41*u))*k
      return point(x,elevation(x,z)+.014,z)
    }
    art.quad(tread(s,-1),tread(s,1),tread(s+.0208,1),tread(s+.0208,-1),pick([0xe6c695,0xcea46f,0xdfbc87]))
    if(i%3===0){
      const a=tread(s,i%2?1:-1)
      art.rock(a.x,a.y,a.z,.026,.018,.031,0x9c745b)
    }
  }
  // 稀疏龙舌兰和码头后方的几株棕榈。
  for(let i=0;i<149;i++){
    const palm=i<5
    const x=palm?2.68+.354*i:2.53+3.97*random()
    const z=palm?1.22+.19*sin(i*5):2.56-4.37*random()
    if(!palm&&z<1.06)continue
    const y=elevation(x,z)
    if(y<.081)continue
    const p=point(x,y-.045,z)
    const top=point(x+.067,y+(palm?.477+.214*random():.02),z)
    if(palm){
      beam(p,top,.028,0x664632)
      for(let k=1;k<9;k++){
        const n=p.clone().lerp(top,.1*k)
        art.box(n.x,n.y,n.z,.032,.021,.032,0xa47b4c)
      }
    }
    for(let j=0;j<10;j++){
      const a=2.4*j+i, r=palm?.18+random()*.11:.044+random()*.071
      const k=palm?.021:.012
      const leaf=top.clone().add(point(r*cos(a),(palm?-.104:.081)*random(),r*sin(a)))
      const mid=top.clone().lerp(leaf,.52).add(point(0,palm?.063:.017,0))
      const a1=mid.clone().add(point(k*sin(a),.005,-k*cos(a)))
      const a2=mid.clone().add(point(-k*sin(a),-.005,k*cos(a)))
      const color=pick([0x566139,0x969541,0x707737,0xc3ae5b])
      art.face(top,a1,a2,color)
      art.face(leaf,a1,a2,color,1.18)
    }
  }
  return art.mesh()
}

export function createCoast():THREE.Group {
  const group=new THREE.Group()
  let seed=69155
  const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
  const ground=terrain(group)
  reefs(ground,random)
  group.add(port(random))
  return group
}
