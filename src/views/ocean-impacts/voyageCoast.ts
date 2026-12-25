import * as T from 'three'
import {fbm, hash, noise, smooth} from '@/components/common/landform-lab/math'
import {branchGeometry, broadleafMaterial} from '@/components/common/landform-lab/broadleaf'
import type {Yard,Point} from './voyageArt'

const {sin,cos,exp,abs,pow}=Math
const gauss=(x:number)=>exp(-x*x)
const warmRoofs=[0xba4434,0xc95328,0x733d39,0x147188,0x405d6c,0xe09042]
const walls=[0xffe7b7,0xffffff,0xe2f3de,0xffdeb1,0xefb479]

function cottage(a:Yard,x:number,y:number,z:number,s:number,seed:number){
  const w=1.14*s, d=.84*s, h=(1.39+hash(seed)*1.84)*s
  const wall=walls[Math.floor(hash(seed+1)*walls.length)]!
  const roof=warmRoofs[Math.floor(hash(seed+2)*warmRoofs.length)]!
  const top=y+h
  a.box(x,top-h/2-.52,z,2*w,h+1.04,2*d,wall)
  for(const side of [-1,1]){
    const peak:Point=[x+side*w,top+.77*s,z]
    a.tri([x+side*w,top,z-d],[x+side*w,top,z+d],peak,wall)
    const e=z+side*d*1.17, l=x+w*1.13,r=x-w*1.13
    a.quad([l,top+.84*s,z],[r,top+.84*s,z],[r,top-.09*s,e],[l,top-.09*s,e],roof,side>0?1:.84)
    for(const pos of [-.53,.53]){
      a.box(x+w*pos,top-.62*s,z+side*(d+.012),.395*s,.55*s,.045*s,0x294959)
      a.box(x+side*(w+.012),top-.62*s,z+d*pos,.045*s,.55*s,.35*s,0x234059)
    }
  }
  a.box(x+.45*w,top+.58*s,z+.5*d,.3*s,.86*s,.3*s,wall)
}

export function coast(side:number,parent:T.Group,art:Yard){
  const seed=side===1?1591:347
  let iSeed=seed
  const rand=()=>hash(++iSeed)
  const shore=(z:number)=>{
    const rough=(noise(z*.096,seed)-.5)*6+(noise(z*.45,seed+7)-.5)*1.04
    const edge=46+9*sin(z*.109+side*1.8)+8*cos(z*.068+side)
      -21*gauss((z+54+side*11)/17)-16*gauss((z-53+side*4)/10)+rough
    return 57+(edge-57)*smooth(18,36,abs(z-6))
  }
  // 岸线法向距离决定沙滩、滨海居民区和山脊，港区留出台地。
  const level=(d:number,z:number)=>{
    if(d<0)return d*.47
    const reserve=smooth(18,29,abs(z-6)),x=d+shore(z)
    const m=fbm(x*.056+side*7,z*.052)
    const coastal=.75*smooth(0,3.5,d)+reserve*smooth(2,13,d)*(.32+3.1*m)
    const back=smooth(21,69,d)*(1-reserve)+reserve*smooth(8,40,d)
    const crags=pow(1-abs(2*noise(.066*x+.041*z,.04*z+side)-1),2)
    const ridge=16+15*fbm(x*.027,z*.029)+21*gauss((z+75+side*17)/21)
    return coastal+back*(ridge*(.33+.8*m)+5.2*crags+4*noise(x*.17,z*.25))-55*smooth(172,232,abs(z)+9*sin(.12*x))-55*smooth(119,161,d)
  }
  const cols=76,rows=320
  const mesh=new T.PlaneGeometry(1,1,cols,rows)
  const pos=mesh.getAttribute('position')
  const tint:number[]=[]
  const c=new T.Color(), rock=new T.Color(), grass=new T.Color(),sand=new T.Color(0xf7dc9f)
  for(let row=0;row<=rows;row++){
    const z=-235+row*1.5
    for(let col=0;col<=cols;col++){
      const d=(col-3)*.72+pow(col/cols,3)*113,x=d+shore(z),h=level(d,z)
      const slope=Math.hypot(h-level(d+.7,z),h-level(d,z+.7))
      const k=fbm(x*.189,z*.17)
      const f=noise(.48*x,.5*z)
      grass.set(0x9dc44c).lerp(new T.Color(0x296752),smooth(.09,.91,k+h*.014))
      rock.set(0x8e8c77).lerp(new T.Color(0x405655),smooth(.2,.92,k))
      c.copy(sand).lerp(grass,smooth(1.9,4.1,d+1.4*f))
      c.lerp(rock,smooth(.54,1.43,slope)*smooth(3,12,d))
      c.multiplyScalar(.75+.29*f+.12*k)
      c.lerp(new T.Color(0x6698ab),.43*smooth(9,37,h))
      tint.push(c.r,c.g,c.b)
      pos.setXYZ(row*(cols+1)+col,x,h,z)
    }
  }
  mesh.setAttribute('color',new T.Float32BufferAttribute(tint,3));mesh.computeVertexNormals()
  parent.add(new T.Mesh(mesh,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})))
  const shoreMesh=new T.PlaneGeometry(1,1,1,rows)
  const sp=shoreMesh.getAttribute('position')
  for(let j=0;j<=rows;j++){
    const z=-235+j*1.5, x=shore(z)
    sp.setXYZ(j*2,x-11,.042,z)
    sp.setXYZ(j*2+1,x+.62,.042,z)
  }
  const clock={value:0}
  const foam=new T.ShaderMaterial({uniforms:{clock},transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st; uniform float clock;
    void main(){
      float z=245.-st.y*480.,x=st.x;
      float small=sin(z*9.+sin(23.*x)+clock)+.5*sin(z*5.-clock*1.2);
      float line=x+.025*small+.062*cos(.85*z-clock*.35);
      float foam=smoothstep(.78,.95,sin(33.*line-clock*1.52))*smoothstep(.42,.94,line);
      float a=smoothstep(0.,1.,x)*.62+.46*foam;
      gl_FragColor=vec4(mix(vec3(.08,.92,.72),vec3(.91,1.,.94),min(1.,foam+.55*x)),a*smoothstep(16.,22.,abs(z-6.))*(1.-smoothstep(146.,172.,abs(z))));
      #include <colorspace_fragment>
    }`})
  parent.add(new T.Mesh(shoreMesh,foam))

  const trees:T.Matrix4[]=[],hues:T.Color[]=[],o=new T.Object3D()
  for(let i=0;i<4750;i++){
    const z=rand()*186-108, d=rand()*54+3.8,x=d+shore(z), y=level(d,z)
    if(abs(z-6)<25||y<.78||abs(level(d+.7,z)-y)>1.17)continue
    if(noise(.175*x,.144*z)+.5*rand()<.69)continue
    if(d<11&&abs(z+54)<19&&side===1)continue
    const h=1.11+rand()*2.91
    o.position.set(x,y-.11,z);o.rotation.y=rand()*6.28
    o.scale.set(h*.62,h,h*.58);o.updateMatrix()
    trees.push(o.matrix.clone())
    hues.push(new T.Color([0x44964a,0x317748,0x2b6843,0x619f42,0x9db63e][Math.floor(rand()*5)]!))
  }
  const grove=new T.InstancedMesh(branchGeometry(2),broadleafMaterial(),trees.length)
  trees.forEach((m,i)=>{grove.setMatrixAt(i,m);grove.setColorAt(i,hues[i]!)})
  parent.add(grove)

  // 湾内独立小镇；每栋房子都用相同的海岸高程落地。
  if(side===1){
    for(let i=0;i<13;i++)for(let j=0;j<3;j++){
      const z=-70+i*2.74+rand()*.34,d=4.1+j*3.08+rand()*.54
      if(rand()<.25)continue
      cottage(art,shore(z)+d,level(d,z),z,.85+.25*rand(),seed+i*13+j*4)
    }
  }
  for(let k=0;k<182;k++){
    const z=rand()*173-92,d=rand()*3.8-1.8,x=shore(z)+d
    if(abs(z-6)<20||noise(z*.24,side)<.46)continue
    const r=.18+rand()**2*1.13,y=level(d,z)
    art.rod([x,y-.42*r,z],[x+.18*r,y+.54*r,z-.14*r],r,rand()<.5?0x756b5a:0xbb9e71,6,r*.64)
  }
  return clock
}
