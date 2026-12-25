import * as THREE from 'three'
import { createCoast } from './peruvian-coast'
import { pacific } from './pacific'
import { trawler } from './trawler'
import { Paint } from './paint'

// +x 向东，-z 向北。剖面在海岸南侧朝向观者。
const { sin, cos, PI } = Math
const smooth = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b)
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

function ribbon(parent:THREE.Group,points:THREE.Vector3[],axis:THREE.Vector3,width:number,
  head:number,color:number,clock:{value:number},speed:{value:number}){
  const curve = new THREE.CatmullRomCurve3(points)
  const vertices:number[]=[], offsets:number[]=[], uvs:number[]=[], indices:number[]=[]
  const n=72
  for(let i=0;i<=n+1;i++){
    const t=i===n+1?1:(1-head)*Math.min(n-1,i)/(n-1)
    const p=curve.getPointAt(t),tangent=curve.getTangentAt(t)
    const side=tangent.cross(axis).normalize().multiplyScalar(width*(i===n+1?.001:i===n?1.12:.47))
    for(const sign of [-1,1]){
      vertices.push(p.x,p.y,p.z)
      offsets.push(side.x*sign,side.y*sign,side.z*sign)
      uvs.push(t,sign)
    }
    if(i>0){
      const a=i*2
      indices.push(a-2,a-1,a,a,a-1,a+1)
    }
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  g.setAttribute('offset',new THREE.Float32BufferAttribute(offsets,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  g.setIndex(indices)
  const fade={value:0},strength={value:1}
  const mat=new THREE.ShaderMaterial({
    uniforms:{clock,speed,fade,strength,tint:{value:new THREE.Color(color)}},transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:`varying vec2 st;attribute vec3 offset;uniform float strength;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position+offset*strength,1.);}`,
    fragmentShader:`varying vec2 st;uniform float clock,speed,fade,strength;uniform vec3 tint;
      void main(){
        float u=st.x,edge=abs(st.y);
        float phase=fract(3.*u+.074*edge-clock*speed*.68);
        float flash=smoothstep(.52,.88,phase)*(1.-smoothstep(.89,1.,phase));
        float rim=smoothstep(.68,.94,edge);
        vec3 c=mix(tint,vec3(.94,1.,1.),.43*flash+.34*rim+.04*smoothstep(.86,1.,u));
        float opacity=(.84+.13*flash+.03*rim)*smoothstep(.0,.094,u)*min(1.,strength+.28);
        c=mix(c,vec3(.025,.117,.189),.48*smoothstep(.89,.999,edge));
        float visibility=smoothstep(.0,.25,fade)*smoothstep(u-.075,u+.075,fade*1.08);
        gl_FragColor=vec4(c,opacity*visibility);
        #include <colorspace_fragment>
      }`,
  })
  const mesh=new THREE.Mesh(g,mat)
  mesh.renderOrder=7
  parent.add(mesh)
  return {curve,fade,strength}
}

function anchoveta() {
  const art=new Paint()
  const sections=[[-.34,.027],[-.13,.114],[.13,.131],[.29,.089],[.36,.018]]
  const p=(s:number[],i:number)=>vec(s[0]!,cos(i*PI/4)*s[1]!,sin(i*PI/4)*s[1]!*.75)
  for(let k=0;k<sections.length-1;k++){
    const a=sections[k]!,b=sections[k+1]!
    for(let i=0;i<8;i++){
      const j=Math.min(i,7-i)
      art.quad(p(a,i),p(a,i+1),p(b,i+1),p(b,i),[0x143452,0x2f91ad,0xc1f2e6,0xffffff][j]!)
    }
  }
  for(const s of [-1,1]){
    art.face(vec(-.26,0,0),vec(-.5,.143*s,0),vec(-.429,0,0),0x89acb5)
    art.face(vec(.12,-.005,.088*s),vec(.016,-.07,.09*s),vec(-.064,-.077,.14*s),0x436678)
    art.rock(.235,.026,s*.078,.027,.028,.015,0x09192e)
  }
  art.face(vec(-.163,.074,0),vec(-.131,.188,0),vec(.037,.1,0),0x326a80)
  return art.geometry()
}

function swarm(n:number,g:THREE.BufferGeometry,m:THREE.MeshBasicMaterial|THREE.ShaderMaterial) {
  m.transparent=true
  m.opacity=.93
  m.forceSinglePass=true
  const mesh=new THREE.InstancedMesh(g,m,n)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled=false
  mesh.renderOrder=6
  return mesh
}

export function createPeru(scene: THREE.Scene) {
  const root=new THREE.Group()
  let seed=6701
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
  const clock={value:0},speed={value:1},bloom={value:0}
  // 以不同船型配色、尺度、航向表现渔船聚集，船数只表达相对变化。
  const fleet=[
    {mesh:trawler(0xe94827,0xe85c2d,0xfff0c5,0xffc652),x:-3.68,z:.075,yaw:-.24,size:1},
    {mesh:trawler(0xffbf39,0x009e9d,0xf4fffa,0x82f4d3),x:-5.78,z:-5.5,yaw:.32,size:.77},
    {mesh:trawler(0x36d6da,0x245bab,0xffcd58,0xfaf1cd),x:-2.24,z:-3.91,yaw:.24,size:.58},
  ]
  const wakes={value:fleet.map(()=>new THREE.Vector4())}
  scene.fog=new THREE.Fog(0xb3d9e6,18,64)
  root.add(createCoast(),pacific(clock,bloom,wakes),...fleet.map(b=>b.mesh))
  // 图 4-13 的东南信风向西北吹，沿岸向北的分量驱动剖面中向西的离岸输运。
  const winds=[-.58,0,.58].map((d,i)=>ribbon(root,[
    vec(1.05+d,.74+.11*d,1.93),vec(-.56+d,1.04+.11*d,-1.12),vec(-2.25+d-(i===1?.24:0),1.38+.11*d,-4.28+(i===1?-.43:0)),
  ],vec(0,1,0),i===1?.264:.19,.185,0x9367ef,clock,speed))
  const surface=[-1.86,-.76,1.42].map((z,i)=>ribbon(root,[
    vec(1.36,.115,z),vec(.13,.14,z),vec(i===1?-.52:-1.51,.135,z-.12),vec(i===1?-.97:i===0?-2.87:-4.75,.145,z),
  ],vec(0,.91,.41),i===1?.181:.232,.148,0xb9fffa,clock,speed))
  const upwell=[0,.42].map((d,i)=>ribbon(root,[
    vec(-4.62+d,-2.54+d,2.52),vec(-3.1,-2.11+d,2.52),vec(-1.54,-1.66+d,2.52),
    vec(-.31-d,-1.031+d*.55,2.52),vec(.66-d*1.1,-.48,2.52),
    vec(.81-d*1.24,-.122,2.52),
  ],vec(0,0,1),i===0?.205:.115,.052,0x12bdef,clock,speed))
  const nutrients=swarm(91,new THREE.IcosahedronGeometry(1,0),new THREE.MeshBasicMaterial({color:0xffda44}))
  const algae=swarm(330,new THREE.IcosahedronGeometry(1,0),new THREE.MeshBasicMaterial({color:0xc0f64f}))
  const fish=swarm(140,anchoveta(),new THREE.ShaderMaterial({
    vertexColors:true,side:THREE.DoubleSide,uniforms:{clock},
    vertexShader:`varying vec3 pigment;uniform float clock;
      void main(){
        float id=float(gl_InstanceID);
        float silver=.73+.32*sin(clock*2.9+id*5.8+position.x);
        pigment=color*silver+vec3(.03,.12,.15)*max(0.,position.y);
        float shine=smoothstep(.38,.91,sin(id*3.4+position.x*6.2+clock*3.12));
        pigment+=vec3(.68,.89,1.)*shine*exp(-abs(position.y)*31.);
        pigment=mix(pigment,vec3(.003,.21,.29),.6*smoothstep(23.,139.,id));
        vec3 p=position;
        float beat=clock*9.7+float(gl_InstanceID)*1.21;
        p.z+=.158*smoothstep(.0,.56,-p.x)*sin(beat+p.x*4.);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 pigment;
      void main(){
        gl_FragColor=vec4(pigment,1.);
        #include <colorspace_fragment>
      }`,
  }))
  root.add(nutrients,algae,fish)
  const particles=Array.from({length:algae.count},()=>({a:random(),b:random(),c:random(),d:random()}))
  particles.forEach((r,i)=>algae.setColorAt(i,new THREE.Color(r.d<.34?0x4ecc8e:r.d<.68?0xbee95e:0xe9f995)))
  nutrients.renderOrder=8
  const fishAnchor=new THREE.Vector3(),nutrientAnchor=new THREE.Vector3()
  const windAnchor=new THREE.Vector3(),surfaceAnchor=new THREE.Vector3(),upwellingAnchor=new THREE.Vector3()
  const dummy=new THREE.Object3D()
  function stamp(mesh:THREE.InstancedMesh,i:number){
    dummy.updateMatrix()
    mesh.setMatrixAt(i,dummy.matrix)
  }
  function update(progress:number,wind:number,seconds:number,underwater:number=0){
    const t=clock.value=seconds
    speed.value=.18+.73*wind
    const power=.42+.58*Math.min(1,wind)+.24*Math.max(0,wind-1)
    const food=.12+.61*Math.min(1,wind)+.27*Math.max(0,wind-1)
    const rise=smooth(progress,.4,.59)
    const plankton=bloom.value=smooth(progress,.60,.795)*food
    const fishArrival=smooth(progress,.8,.998)*food
    const above=1-smooth(underwater,.15,.68)
    for(const a of winds)a.fade.value=above*(.67+.33*smooth(progress,0,.19))
    for(const a of surface)a.fade.value=above*smooth(progress,.2,.39)
    for(const a of upwell)a.fade.value=rise
    for(const [arrows,gain] of [[winds,.27+.73*power],[surface,.16+.84*power],[upwell,power]] as const){
      for(const [i,arrow] of arrows.entries()){
        arrow.strength.value=(i===1&&wind<.5?0:gain)
      }
    }
    dummy.rotation.set(0,0,0)
    // 引线随可见箭身延伸，始终指向弱风时仍然存在的那一支。
    winds[0]!.curve.getPointAt(Math.min(.61,winds[0]!.fade.value*.92),windAnchor)
    surface[2]!.curve.getPointAt(Math.min(.42,surface[2]!.fade.value*.9),surfaceAnchor)
    upwell[0]!.curve.getPointAt(Math.min(.8,rise*.94),upwellingAnchor)
    // 弱风时示踪粒子集中在仍可见的主上涌路径上，标记跟随已到达的水层。
    upwell[0]!.curve.getPointAt(Math.min(.54,rise*.88),nutrientAnchor)
    for(let i=0;i<nutrients.count;i++){
      const r=particles[i]!
      const core=i<14
      const u=((core?i/14:r.a)+t*.113*speed.value)%1
      upwell[core?0:i%2]!.curve.getPointAt(u,dummy.position)
      dummy.position.x+=(r.b-.5)*(core?.15:.38)
      dummy.position.y+=(r.c-.5)*(core?.12:.368)
      dummy.position.z-=.21*r.d
      const amount=core?1:smooth(food,.13+r.d*.76,.22+r.d*.76)
      const visible=smooth(rise,0,.12)*smooth(rise,u-.12,u+.03)*amount*smooth(u,0,.06)*(1-smooth(u,.915,1))
      dummy.scale.setScalar((.01+.018*r.b)*visible)
      stamp(nutrients,i)
    }
    for(let i=0;i<algae.count;i++){
      const r=particles[i]!
      const x=.36-r.a*3.72+.12*sin(t*.72+i)
      dummy.position.set(x,-.09-(.25+.14*sin(x*4+t*.46))*r.b+.051*sin(t+x),2.02+.49*r.c)
      const size=(.004+r.c*.013)*smooth(plankton,r.d*.9,r.d*.9+.15)
      dummy.scale.set(size,size*1.68,size)
      dummy.rotation.z=sin(i+t)*.78
      stamp(algae,i)
    }
    for(let i=0;i<fish.count;i++){
      const r=particles[i]!
      // 近处大鱼、远处小鱼分别沿扁长的群体边界巡游，绕过下面的营养盐上涌带。
      const school=i<25?0:i<84?1:2
      const angle=i*2.39996, radius=Math.sqrt(r.c)
      const phase=t*.52+.34*sin(angle)+school*2.1
      const cx=school===0?-2.91:school===1?-3.98:-2.32
      const cy=school===0?-.89:school===1?-1.48:-.59
      const gather=smooth(fishArrival,.07,.71)
      const offset=(1.26+.33*(1-gather))*radius*cos(angle)
      const x=cx+offset+.28*sin(phase)+.068*sin(t*1.03+i)-.96*(1-gather)*(1-r.b)
      const y=cy+.28*radius*sin(angle)+.111*sin(phase+x)+.098*offset
      dummy.position.set(x,y,2.35+.13*cos(phase+i)+r.b*.09-.25*school)
      dummy.rotation.set(.08*sin(t+i),.32*sin(t*2.4+i),.165*cos(phase+x)+.065)
      if(i===8)fishAnchor.copy(dummy.position)
      const arrival=i===8?smooth(progress,.805,.84):smooth(fishArrival,r.b*.8,r.b*.8+.16)
      const size=school===0?.27+.24*r.d:.085+.155*r.d
      dummy.scale.set(size*arrival,size*.91*arrival,size*arrival)
      stamp(fish,i)
    }
    for(const mesh of [nutrients,algae,fish])mesh.instanceMatrix.needsUpdate=true
    fleet.forEach(({mesh,x,z,yaw,size},i)=>{
      const scale=wind<i?0:size*smooth(progress,.845+i*.04,.94+i*.03)
      const phase=t+i*2.27
      mesh.visible=scale>0
      mesh.scale.setScalar(scale)
      mesh.position.set(x+.07*size*sin(phase*.62),(.024+.024*sin(phase*1.46))*scale,z)
      mesh.rotation.set(.035*sin(phase*1.77),yaw,.021*cos(phase*1.46))
      wakes.value[i]!.set(mesh.position.x,z,yaw,scale)
    })
  }
  update(0,1,0)
  scene.add(root)
  return {
    update,fishAnchor,nutrientAnchor,windAnchor,surfaceAnchor,upwellingAnchor,
    dispose(){
      root.removeFromParent()
      const resources = new Set<THREE.BufferGeometry|THREE.Material|THREE.InstancedMesh>()
      root.traverse(mesh=>{
        if(mesh instanceof THREE.InstancedMesh)resources.add(mesh)
        if(mesh instanceof THREE.Mesh||mesh instanceof THREE.Line||mesh instanceof THREE.Points){
          resources.add(mesh.geometry)
          resources.add(mesh.material)
        }
      })
      for(const resource of resources)resource.dispose()
    },
  }
}