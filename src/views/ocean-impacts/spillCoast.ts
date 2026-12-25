import * as T from 'three'
import {fbm,hash,noise,smooth} from '@/components/common/landform-lab/math'
import {branchGeometry,broadleafMaterial} from '@/components/common/landform-lab/broadleaf'
import {beach} from './drift'
import {Yard,type Point} from './voyageArt'
import {trawler} from './fishFleet'

const {sin,cos,abs}=Math
const rust=0xc74327,ivory=0xfff5d9,slate=0x244860

function house(a:Yard,x:number,y:number,z:number,w:number,h:number,seed:number){
  const wall=[ivory,0xffdda3,0xf0b777,0xe3edf2][seed%4]!
  const tile=[rust,0x913933,0xf27537,0xbe502f,0x3e6b78][seed%5]!
  const d=w*.74, top=y+h,base=Math.max(y-.82,-.02)
  a.box(x,(base+top)/2,z,w*2,top-base,d*2,wall)
  for(const q of [-1,1]){
    const xx=x+q*w,zz=z+q*d*1.16
    a.tri([xx,top,z-d],[xx,top,z+d],[xx,top+w*.66,z],wall)
    a.quad([x-w*1.11,top+w*.71,z],[x+w*1.11,top+w*.71,z],
      [x+w*1.11,top-.07,zz],[x-w*1.11,top-.07,zz],tile,q>0?1:.7)
    a.box(x+q*w*.55,top-.53,z+d,.41,.58,.055,slate)
    a.box(xx,top-.53,z,.052,.62,.46,slate)
    if(h>1.86)a.box(x+q*w*.55,top-1.52,z+d,.41,.55,.054,slate)
  }
  a.box(x+w*.52,top+w*.56,z-.29,.29,.92,.25,wall)
  a.box(x,y+.39,z+d,.43,.94,.067,0x753f2b)
  a.box(x,y+.88,z+d+.1,.59,.08,.35,tile)
}

function beacon(a:Yard){
  const x=6,z=beach(x)-5
  const ring=(lo:number,hi:number,r:number,c:number,r2=r)=>a.rod([x,lo,z],[x,hi,z],r,c,24,r2)
  ring(.33,1.56,1.49,0x7c725d)
  ring(1.56,7.4,1.09,ivory,.67)
  ring(3.67,5.14,.953,rust,.849)
  ring(7.14,7.42,.71,slate,1.19)
  ring(7.42,7.62,1.19,slate)
  ring(7.62,8.77,.66,0xffce58)
  ring(8.77,8.94,.96,slate)
  ring(8.94,9.68,1.02,rust,.11)
  ring(9.68,10.18,.064,slate,.02)
  a.box(x,2.14,z+.996,.48,1.18,.18,slate)
  for(const h of [3.28,4.6,6.38])a.box(x,h,z+1.16-.072*h,.26,.42,.07,slate)
  for(let i=0;i<16;i++){
    const pt=(j:number,h:number,r=1.12):Point=>[x+r*cos(j*Math.PI/8),h,z+r*sin(j*Math.PI/8)]
    a.rod(pt(i,7.62),pt(i,8.12),.029,slate)
    a.rod(pt(i,8.12),pt(i+1,8.12),.032,slate)
    if(i%2===0)a.rod(pt(i,7.62,.673),pt(i,8.77,.673),.06,slate)
  }
}

function waterfront(a:Yard,root:T.Group){
  const timber=0x85462b
  for(const x of [25,42,-36]){
    const z=beach(x)
    const len=x===-36?6:10
    for(let j=0;j<len*3;j++)a.box(x,1,z-4+j/3,1.49,.18,.316,j%3?0xb67948:0xc98c57)
    for(const k of [-.63,.63])for(let j=0;j<len;j+=1.46)
      a.rod([x+k,-.29,z-4+j],[x+k,1.34,z-4+j],.107,timber)
    if(x>0){
      a.box(x,1.012,z-4+len,5.3,.18,.81,0x92572f)
      for(const q of [-2.42,2.42])a.rod([x+q,-.29,z-4+len],[x+q,1.33,z-4+len],.14,timber)
    }
  }
  for(const x of [-49,-36,-23]){
    const z=beach(x)+9
    for(let j=0;j<=3;j++)for(let k=0;k<=2;k++){
      const xx=x-4.2+j*2.8,zz=z-2.8+k*2.8
      a.rod([xx,-.08,zz],[xx,.33,zz],.29,k===1?0xffb42c:0xef631d,8,.24)
      if(j<3)a.box(xx+1.4,.24,zz,2.77,.12,.33,0xca9656)
      if(k<2)a.box(xx,.21,zz+1.4,.26,.11,2.77,0xf2c588)
      if(j<3&&k<2){
        a.box(xx+1.4,.056,zz+1.4,2.5,.023,2.45,0x136c76)
        for(let i=1;i<=8;i++){
          a.box(xx+.2+i*.265,.117,zz+1.4,.027,.028,2.53,0x569c8b)
          a.box(xx+1.4,.113,zz+.2+i*.265,2.53,.038,.03,0x599181)
        }
      }
    }
    house(a,x-3,.4,z-1.4,.8,.79,4)
  }
  const boat=trawler(0xd54a2c,0xc14e2d,0xfdf3dd,0x285773)
  for(const [x,offset,yaw,s] of [[-43,12,-.64,2.36],[-26,14.6,.23,1.83],[25,8.2,3,2.19],[44,1,1.57,1.8]] as const){
    const b=boat.clone()
    b.position.set(x,0,beach(x)+offset);b.scale.setScalar(s);b.rotation.y=yaw
    root.add(b)
  }
}

export function shoreline(root:T.Group){
  const a=new Yard()
  let seed=1469
  const rand=()=>hash(++seed)
  // 滩面零高程与颗粒搁浅线共用 beach；山地高度使用世界坐标，避免复制海岸的细碎弯折。
  const height=(x:number,d:number)=>{
    if(d<=0)return d*.51
    const z=beach(x)-d, inland=-z
    const town=smooth(10,18,x)*(1-smooth(52,59,x))
    const ridge=fbm(x*.038,z*.043)
    const talus=(1-abs(2*noise(x*.083,z*.06)-1))**2
    const crest=7+27*ridge+12*noise(x*.016,z*.039)+6*talus+2.9*noise(x*.18,z*.24)
    const slope=smooth(15+town*16,57+town*5,inland)*smooth(4+town*12,21+town*9,d)
    return smooth(0,5,d)+slope*crest+smooth(5,17,d)*fbm(x*.21,z*.17)+smooth(56,120,inland)*(18+18*ridge)
  }
  const nx=580,ny=88,g=new T.PlaneGeometry(1,1,nx,ny),p=g.getAttribute('position')
  const c=new T.Color(), sand=new T.Color(0xffdc9f),forest=new T.Color(0x216753),rock=new T.Color(0x818379)
  const far=new T.Color(0x6691ab),colors=new Float32Array(p.count*3)
  for(let i=0;i<=nx;i++){
    const x=(i-nx*.5)*.62
    for(let j=0;j<=ny;j++){
      const d=(j-3)*.54+Math.max(0,(j-27)/61)**2*109,y=height(x,d),z=beach(x)-d
      const m=fbm(x*.19,z*.21),f=noise(x*.56,z*.55)
      const slope=Math.hypot(y-height(x+.7,beach(x+.7)-z),y-height(x,d+.7))
      c.setHex(0xa6ce4b).lerp(forest,smooth(.2,.92,m+y*.014))
      c.lerp(rock,smooth(.53,1.31,slope)).multiplyScalar(.72+.36*f+.12*m)
      c.lerp(far,smooth(21,59,y)*.84).lerp(sand,1-smooth(2.6,4.4,d+f))
      if(x>18&&x<53)c.lerp(sand,.87*(1-smooth(.28,1.05,abs(d-4.68))))
      p.setXYZ(j*(nx+1)+i,x,y,z)
      c.toArray(colors,3*(j*(nx+1)+i))
    }
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals()
  root.add(new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})))
  const surf=new T.PlaneGeometry(1,1,nx,1),sp=surf.getAttribute('position')
  for(let i=0;i<=nx;i++){
    const x=(i-nx*.5)*.62
    sp.setXYZ(i,x,.045,beach(x)-.29)
    sp.setXYZ(i+nx+1,x,.045,beach(x)+7.5)
  }
  const time={value:0}
  root.add(new T.Mesh(surf,new T.ShaderMaterial({uniforms:{time},transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v; uniform float time;
    void main(){
      float x=v.x*359.6,d=v.y;
      float ripple=sin(x*8.+sin(27.*d)+time*.6)+.56*sin(x*3.6-time*.91);
      float edge=d+.018*ripple+.039*cos(.81*x-time*.55);
      float k=smoothstep(.67,.93,sin(31.*edge-time*1.23))*smoothstep(.42,.99,edge);
      gl_FragColor=vec4(mix(vec3(.06,.88,.68),vec3(.94,.99,1.),min(1.,k+.44*d)),smoothstep(.02,1.,d)*.49+.5*k);
      #include <colorspace_fragment>
    }` })))
  const trees:T.Matrix4[]=[],hues:T.Color[]=[],o=new T.Object3D()
  for(let i=0;i<5100;i++){
    const x=rand()*201-100,d=rand()**1.75*59+3.7,z=beach(x)-d,y=height(x,d)
    if(x>17&&x<55&&d<19||abs(x-6)<3&&d<8||abs(x+36)<1.5&&d<6)continue
    if(abs(y-height(x,d+.66))>1.3||noise(x*.2,z*.19)+rand()*.5<.69)continue
    const h=(1.64+rand()*3.1)*(.54+.46*smooth(5,14,d))
    o.position.set(x,y-.21,z);o.rotation.y=rand()*6.28;o.scale.set(h*.63,h,h*.6);o.updateMatrix()
    trees.push(o.matrix.clone())
    hues.push(new T.Color([0x459348,0x317748,0x295d3e,0x719f34,0x90b237][Math.floor(rand()*5)]!))
  }
  for(let i=0;i<340;i++){
    const x=rand()*196-98,d=rand()*4.5-1.31
    if(noise(x*.21,1)<.52||abs(x-25)<2||abs(x-42)<2||abs(x+36)<2)continue
    const y=height(x,d),z=beach(x)-d,r=.18+rand()**2*1.26
    a.rod([x,y-r*.36,z],[x+.19*r,y+r*.68,z+.07*r],r,rand()<.47?0x897a66:0xb8a783,6,r*.55)
  }
  for(let j=0;j<4;j++)for(let i=0;i<11;i++){
    const x=20+i*3.12+rand()*.42,d=6.6+j*3.13+rand()*.63
    if(rand()<.24){
      o.position.set(x,height(x,d),beach(x)-d)
      o.scale.set(1.28,2.5,1.22);o.updateMatrix()
      trees.push(o.matrix.clone())
      hues.push(new T.Color(0x749a31))
      continue
    }
    house(a,x,height(x,d),beach(x)-d,.87+rand()*.37,1.44+rand()*1.52,seed)
  }
  const grove=new T.InstancedMesh(branchGeometry(2),broadleafMaterial(),trees.length)
  trees.forEach((m,i)=>{grove.setMatrixAt(i,m);grove.setColorAt(i,hues[i]!)})
  root.add(grove)
  beacon(a)
  waterfront(a,root)
  root.add(a.build())
  return time
}
