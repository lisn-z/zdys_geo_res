
import * as T from 'three'
import {farStations,gridFloor} from './valley-grid'
import {treeCrowns} from './landscape'
import {relocationRoad,roadOpen,moveEnd,rampClear} from './relocation-road'

type P = [number,number,number]
type Label = {name:string,at:P,dx:number,dy:number}
const {sin,cos,abs,max,min,floor}=Math
const {smoothstep:step,lerp}=T.MathUtils
// Low terraces disappear first, followed by the higher bank. The chapter
// stop at 0.77 still shows the elevated road well above the rising water.
const stage=(p:number)=>1+10*step(p,.60,.80)
const oldY=3.5, newY=14.9
const construction=.205, removeDock=.535, clearSite=.565
const oldSite=grade(14,-9)
// 标签和田块共用坐标、田面高程，水位刚刚漫过田面时即提示受淹。
function field(i:number,j:number):P{
  const x=12.41+i*3.49,z=8.55+j*5.14
  return [x,grade(x,z)+.19,z]
}
const [fieldX,fieldY,fieldZ]=field(0,1)
export const townPose:{eye:P,target:P}={eye:[-46,34,24],target:[18,6,0]}

export function townLabels(progress:number,built:boolean):Label[]{
  const p=built?progress:0, h=stage(p)
  const labels:Label[]=[]
  if(p>=construction)labels.push({name:p<.4?'高地建镇':'迁建新镇',at:[34.6,19,-7],dx:8,dy:-38})
  labels.push({name:p<.4?'沿江老街':p<clearSite?'拆旧清库':h<oldSite?'清理后的旧址':'已淹没的旧址',at:[14,max(p<.52?5:oldSite,h),-9],dx:-58,dy:-31})
  labels.push({name:h>=fieldY?'耕地受淹':'临江耕地',at:[fieldX,max(fieldY,h),fieldZ],dx:35,dy:34})
  if(p<removeDock)labels.push({name:'老码头',at:[7,2.33,-2],dx:-41,dy:41})
  if(p>=roadOpen)labels.push({name:'沿江高架路',at:[30.5,15.16,10],dx:33,dy:-40})
  if(p>=roadOpen&&p<moveEnd)labels.push({name:'临时搬迁便道',at:[25.06,9.75,0],dx:-25,dy:28})
  if(p>=moveEnd&&p<rampClear)labels.push({name:'拆除临时便道',at:[30.5,15.16,-19],dx:20,dy:-20})
  if(p>=rampClear&&h<4.28)labels.push({name:'沿江旧路',at:[19.1,4.28,6],dx:-20,dy:24})
  if(p>.6)labels.push({name:p<.8?'水位上升':'库湾航道',at:[0,h,0],dx:-52,dy:34})
  return labels
}

function grade(x:number,z:number) {
  const beyond=step(abs(z),34,65)
  const d=x+beyond*(5*sin(z*.13)+13*sin(z*.042))
  const ripple=sin(z*.44+x*.14)+.5*sin(x*.72+z*.81)
  const bend=.74*sin(z*.23)+.21*sin(z*.87)
  const valley=abs(d+1.5+bend)
  const far=step(abs(d),38,102)
  const crags=cos(d*.12+z*.054)*4+sin(d*.27-z*.145)*2+sin(z*.11+d*.038)*6
  const green=step(abs(d),42,80)*(19+crags)+far*(17+15*sin(d*.041+z*.059)**2)
  if(d<0)return -2.2+5.1*step(valley,4,11)+step(valley,9,31)*(9+ripple*1.3)+green
  const farm=step(z,2.5,6)
  const shelf=lerp(oldY,2.34,farm)+.105*sin(z*.16)+.036*(d-14)
  const low=lerp(-2.2,shelf,step(d+bend,4.5,10))
  const road=lerp(low,4.10+.055*sin(z*.19),step(d,17.6,18.4))
  const rise=step(d+.12*ripple,23.5,32.15)
  const upland=lerp(road,newY,rise)
  const mountains=step(d,42,88)*(8+crags*.54)+green
  return upland+mountains+step(abs(z),32,57)*step(d,13,32)*(6+4*sin(.22*z+d*.14))
}

function terrain(root:T.Group){
  const axis=[0]
  for(let i=1;i<350;){axis.push(i,-i);i+=i<54?1:i<94?2:i<166?5:10}
  for(const d of farStations)axis.push(d,-d)
  axis.sort((a,b)=>a-b)
  const n=axis.length
  const pos:number[]=[],rgb:number[]=[],idx:number[]=[],wet:number[]=[]
  const tint=new T.Color(),silt=new T.Color(0xc8b793),forest=new T.Color(0x427a55),mist=new T.Color(0x557f78)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=axis[i]!,z=axis[j]!,h=grade(x,z)+step(abs(z),825,1030)*43
    const k=n*j+i
    pos.push(x,h,z)
    const foliage=.84+.107*sin(.54*z+.69*x)+.093*sin(.221*x+.089*z)+.031*cos(z*7.3-x*6.7)
    tint.setHex(0x97ac5a).lerp(forest,step(h,4,19))
    tint.lerp(silt,1-step(h,1.5,3.3))
    if(x>9&&x<20&&abs(z)<27)tint.lerp(silt,.54)
    tint.multiplyScalar(foliage).lerp(mist,step(abs(x)+abs(z),64,165)*.65)
    rgb.push(tint.r,tint.g,tint.b)
    if(i&&j){
      idx.push(k-n-1,k-1,k,k-n-1,k,k-n)
      if(abs(x)<63)wet.push(k-n-1,k-1,k,k-n-1,k,k-n)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const land=new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true}))
  land.name='三峡库区河谷'
  const waterGeo=new T.BufferGeometry()
  waterGeo.setAttribute('position',geo.getAttribute('position'))
  waterGeo.setIndex(wet)
  const texels=new Uint8Array(16384)
  let seed=123
  for(let i=0;i<texels.length;i++)texels[i]=(seed=Math.imul(seed,1664525)+1013904223)>>>24
  const tex=new T.DataTexture(texels,128,128,T.RedFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true
  const material=new T.ShaderMaterial({
    fog:true,uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),flow:{value:tex},waterline:{value:1},clock:{value:0}},
    vertexShader:`
      varying vec3 local;
      uniform float waterline;
      #include <fog_pars_vertex>
      void main(){
        local=vec3(position.xz,waterline-position.y);
        vec4 mvPosition=modelViewMatrix*vec4(position.x,waterline,position.z,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      varying vec3 local;
      uniform sampler2D flow;
      uniform float clock;
      #include <fog_pars_fragment>
      void main(){
        vec2 pos=local.xy-vec2(0.,clock*.82);
        float shade=texture2D(flow,pos/vec2(320.,560.)).r;
        float small=texture2D(flow,pos/vec2(78.,256.)).r;
        float wave=texture2D(flow,pos/vec2(26.,151.)+vec2(clock*.003,0.)).r;
        vec3 color=mix(vec3(.157,.463,.398),vec3(.032,.284,.357),smoothstep(0.,4.7,local.z));
        color*=.78+.25*shade+.12*small+.12*wave;
        color+=vec3(.3,.34,.29)*smoothstep(1.44,1.95,small+wave);
        color+=vec3(.27,.28,.25)*(1.-smoothstep(0.,.29,local.z))*(.5+.47*small);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  material.addEventListener('dispose',()=>tex.dispose())
  const water=new T.Mesh(waterGeo,material)
  water.name='蓄水前后的河面'
  root.add(land,water)
  const floor=gridFloor(axis,axis,k=>pos[3*k+1]!)
  return Object.assign((p:number,t:number)=>{
    material.uniforms.waterline!.value=stage(p)
    material.uniforms.clock!.value=t
  },{floor})
}


function blocks(root:T.Group,name:string,shape:T.BufferGeometry=new T.BoxGeometry()) {
  const matrices:T.Matrix4[]=[],colors:number[]=[],starts:number[]=[]
  const up=new T.Vector3(0,1,0),q=new T.Quaternion(),p=new T.Vector3(),s=new T.Vector3()
  let sequence=0
  function add(x:number,y:number,z:number,w:number,h:number,d:number,hex:number,yaw=0){
    q.setFromAxisAngle(up,yaw)
    matrices.push(new T.Matrix4().compose(p.set(x,y,z),q,s.set(w,h,d)))
    colors.push(hex);starts.push(sequence)
  }
  function beam(a:P,b:P,width:number,height:number,hex:number){
    const v=new T.Vector3(...a), dir=new T.Vector3(...b).sub(v)
    const length=dir.length()
    q.setFromUnitVectors(new T.Vector3(0,0,1),dir.normalize())
    matrices.push(new T.Matrix4().compose(v.lerp(new T.Vector3(...b),.5),q,s.set(width,height,length)))
    colors.push(hex);starts.push(sequence)
  }
  function finish(foundation?:number){
    const mesh=new T.InstancedMesh(shape,new T.MeshLambertMaterial(),matrices.length)
    mesh.name=name
    const shade=new T.Color()
    matrices.forEach((mat,i)=>{mesh.setMatrixAt(i,mat);mesh.setColorAt(i,shade.setHex(colors[i]!))})
    root.add(mesh)
    let last=-1
    const tmp=new T.Matrix4()
    function progress(f:number){
      if(f===last||foundation===undefined)return
      last=f;mesh.visible=f>0
      if(!mesh.visible)return
      for(let i=0;i<matrices.length;i++){
        const h=step(f,starts[i]!*.46,starts[i]!*.46+.54)
        tmp.copy(matrices[i]!)
        // 零高度实例的法线矩阵奇异，会在拆除到一半时留下黑片。将已拆构件收进地面以下。
        tmp.elements[5]*=max(.001,h)
        tmp.elements[13]=h<.001?-12:foundation+(tmp.elements[13]-foundation)*h
        mesh.setMatrixAt(i,tmp)
      }
      mesh.instanceMatrix.needsUpdate=true
    }
    if(foundation!==undefined){mesh.computeBoundingSphere();mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)}
    return {mesh,progress}
  }
  return {add,beam,finish,order:(k:number)=>{sequence=k}}
}

function streets(root:T.Group){
  const low=blocks(root,'老街及民居')
  const newer=blocks(root,'高处安置房')
  const tri=new T.Shape()
  tri.moveTo(-.5,0);tri.lineTo(0,1);tri.lineTo(.5,0);tri.closePath()
  const roofs=blocks(root,'老街青瓦屋顶',new T.ExtrudeGeometry(tri,{depth:1,bevelEnabled:false}).translate(0,0,-.5))
  const glass=0x395368, ivory=0xfff6dc,rail=0xd2d4c9
  for(let j=0;j<7;j++)for(let k=0;k<2;k++){
    const x=11.64+k*4.68,z=-23+j*3.59+k*.31,H=j%3===k?2.4:1.58
    low.order((j+k)/7);roofs.order((j+k)/7)
    const wall=(j+k)%3===1?0xd6ac78:0xf6e5c5
    const tile=(j+k)%4===0?0x9e4b31:0x495565
    low.add(x,oldY+.5*H-.26,z,2.64,H+.55,2.91,wall)
    low.add(x,oldY+H,z,3.05,.14,3.11,tile)
    roofs.add(x,oldY+H+.068,z,3.05,.63,3.11,tile)
    low.add(x,oldY+H+.69,z,.096,.09,3.16,rail)
    low.add(x-1.33,oldY+.54,z,.087,1.06,.63,0x723b21)
    for(const sign of [-1,1]){
      low.add(x-1.34,oldY+.89,z+sign*.97,.09,.45,.45,glass)
      low.add(x+sign*.65,oldY+.84,z+1.46,.56,.54,.07,glass)
      if(H>2)low.add(x-1.34,oldY+1.85,z+sign*.73,.1,.44,1,glass)
    }
    if(j%2)low.add(x-.81,oldY+H+.32,z-.51,.29,.69,.24,0xad7158)
  }
  for(let j=0;j<9;j++)for(let k=0;k<2;k++){
    const x=34.17+k*5.92,z=-23+j*5.7+k*.28
    const floors=3+((2*j+k*5)%3),H=floors*1.05
    newer.order(((j*5+7*k)%11)/10)
    newer.add(x,newY+H*.5-.13,z,3.3,H+.32,4.13,(j+k)%3===0?0xf3cf9d:ivory)
    newer.add(x,newY+H+.12,z,3.57,.18,4.39,rail)
    newer.add(x,newY+H+.25,z,3.23,.13,4.04,0x7d8d8b)
    newer.add(x+.58,newY+H+.58,z+.4,1.35,.55,1.73,0xe9e2cc)
    newer.add(x-1.67,newY+.54,z,.15,.96,.8,0x1f5067)
    for(let f=0;f<floors;f++){
      const y=newY+.63+f*1.05
      for(const side of [-1,1]){
        newer.add(x-1.69,y,z+side*1.14,.13,.56,1.34,glass)
        newer.add(x-1.78,y-.27,z+side*1.14,.33,.13,1.52,rail)
        newer.add(x+.83*side,y,z+2.1,1.04,.54,.089,glass)
      }
    }
    newer.add(x-1.68,newY+H*.5,z-.29,.17,H,.23,0xca6b45)
  }
  const town=newer.finish(newY-.06),old=low.finish(oldY-.02),tile=roofs.finish(oldY-.02)
  return (p:number)=>{
    const remaining=1-step(p,.426,clearSite)
    town.progress(step(p,.21,.393));old.progress(remaining);tile.progress(remaining)
  }
}

function roads(root:T.Group){
  const country=blocks(root,'谷地梯田')
  const concrete=0xc2bba6
  const drive=relocationRoad(root,grade)
  for(let j=0;j<4;j++)for(let i=0;i<2;i++){
    const tint=[0xbccd56,0x87ab53,0xdabb6a,0x789c4f][(i*3+j)%4]!
    const [x,y,z]=field(i,j)
    country.add(x,y-.27,z,3.38,.54,4.93,tint)
    for(let l=0;l<8;l++)country.add(x-1.5+l*.43,y+.022,z,.08,.047,4.83,0x84914d)
  }
  country.finish()
  const mover=blocks(root,'搬家车辆')
  mover.add(0,.45,0,.85,.61,1.22,0xffac37)
  mover.add(0,.36,.87,.89,.54,.56,0xcf4634)
  mover.add(0,.48,1.17,.73,.23,.05,0x154862)
  for(const x of [-.38,.38])for(const z of [-.39,.71])mover.add(x,.1,z,.21,.23,.27,0x263239)
  const van=mover.finish().mesh
  van.scale.setScalar(.75)
  van.frustumCulled=false
  const crane=blocks(root,'迁建工地塔吊')
  crane.add(31.8,20.2,-1,.28,11,.28,0xedaa20)
  crane.add(31.8,25.4,1,.28,.38,9,0xe89c0d)
  crane.add(31.8,24.97,-2,.83,.78,1.26,0xf3d24a)
  crane.add(31.8,23.55,4,.063,3.34,.07,0x414652)
  crane.add(31.8,21.9,4,.85,.49,1.1,concrete)
  const tower=crane.finish().mesh
  return (p:number)=>{
    tower.visible=p>=construction&&p<.399
    drive(p,van)
  }
}


function grove(root:T.Group,ground:(x:number,z:number)=>number){
  let seed=133
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const centers:number[]=[],shapes:number[]=[],tints:number[]=[]
  const upper:number[]=[]
  const tones=[0x346f54,0x96ba4e,0x6fa553,0x37865e,0x78a649].map(hex=>new T.Color(hex))
  for(let i=0;i<5700;i++){
    const x=(random()-.5)*196,z=(random()-.5)*186,h=ground(x,z)
    if(h<11.3)continue
    const site=x>0&&x<43&&abs(z)<36
    if(site&&(x<26.5||abs(z)>29))continue
    const r=.43+random()*(site?.65:1.34)
    const height=r*(.9+random()*.88)
    const shade=tones[floor(random()*tones.length)]!
    const variety=floor(random()*4)
    if(site)upper.push(x,h+height*.31,z,r,height,variety,shade.r,shade.g,shade.b)
    else{
      centers.push(x,h+height*.31,z)
      shapes.push(r,height,variety)
      tints.push(shade.r,shade.g,shade.b)
    }
  }
  // 在同一批林冠的末尾放置新址植被。平整场地时只缩短绘制范围。
  const retained=centers.length/3
  for(let i=0;i<upper.length;i+=9){
    centers.push(upper[i]!,upper[i+1]!,upper[i+2]!)
    shapes.push(upper[i+3]!,upper[i+4]!,upper[i+5]!)
    tints.push(upper[i+6]!,upper[i+7]!,upper[i+8]!)
  }
  const forest=treeCrowns(centers,shapes,tints)
  root.add(forest)
  return (cleared:boolean)=>{forest.geometry.instanceCount=cleared?retained:centers.length/3}
}
function harbour(root:T.Group){
  const marina=blocks(root,'临江老码头')
  marina.add(7.85,2.16,-2,3.4,.34,3.3,0xb8afa0)
  for(const z of [-3.3,-.7])for(const x of [6.41,8.8])marina.add(x,.94,z,.16,3.22,.18,0x584534)
  for(let j=0;j<7;j++)marina.add(9.29+.29*j,2.26+.189*j,-2,.31,.29,1.85,0xb9b8aa)
  const dock=marina.finish().mesh
  const cargo=blocks(root,'江上货船')
  cargo.add(0,.09,0,1.88,.52,6.09,0x225368)
  cargo.add(0,.37,0,1.9,.09,6.12,0xf8debc)
  cargo.add(0,.78,-2.34,1.55,.81,1.01,0xf4f2e8)
  cargo.add(0,1.28,-2.32,1.63,.3,1.01,0x23607f)
  cargo.add(0,1.49,-2.32,1.84,.12,1.21,0xef6c3e)
  for(let i=0;i<3;i++)for(const side of [-1,1])cargo.add(side*.42,.74,1.88-i*1.4,.79,.69,1.31,
    [0xd15b34,0xc39035,0x336c8c][(i+side+1)%3]!)
  const ship=cargo.finish().mesh
  return (p:number)=>{
    dock.visible=p<removeDock
    ship.visible=p<.42||p>=.80
    ship.position.set(p<.42?4.67:-.24,stage(p),p<.42?-2:lerp(-19,19,step(p,.8,1)))
  }
}

export function town(root:T.Group){
  const river=terrain(root),houses=streets(root),road=roads(root),green=grove(root,river.floor),port=harbour(root)
  let previous=-1
  function update(progress:number,built:boolean,time:number){
    const p=built?progress:0
    river(p,time)
    if(previous===p)return
    previous=p
    green(p>=construction)
    houses(p);road(p);port(p)
  }
  update(0,false,0)
  return Object.assign(update,{floor:river.floor})
}

