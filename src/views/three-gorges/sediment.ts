import * as T from 'three'
import {treeCrowns} from './landscape'

type Point=[number,number,number]
type Mark={name:string, at:Point, dx:number, dy:number}
const {sin,cos,abs,exp,max,min,floor,PI}=Math
const mix=T.MathUtils.lerp, smooth=T.MathUtils.smoothstep
const bell=(x:number)=>exp(-x*x)
const length=54, front=.08
// 宽屏斜视时，近岸剖面与远岸必须同时延展。保留演示区的密采样，
// 区外仅逐级增加少量断面，避免增大冲淤动画每帧更新的成本。
function sectionAxis(half:number,step:number){
  const axis=Array.from({length:2*half+1},(_,i)=>(i-half)*step)
  for(let d=half*step+2;d<580;d+=Math.max(2,d*.062)){
    axis.unshift(-d)
    axis.push(d)
  }
  return axis
}
const bed=(x:number)=>.46-.044*x+.18*sin(x*.52)+.074*cos(x*1.27)+.047*cos(x*2.78)
const natural=(x:number)=>4.74-.038*x
const pool=(x:number)=>10.66-.041*x
const delta=(x:number)=>3.12*bell((x+14.5)/9.9)+.57*bell((x+6)/11.8)
const scour=(x:number)=>2.54*bell((x-16)/5.32)*smooth(x,8.2,11.5)
const sandRise=(t:number,load:number)=>load*smooth(t,.383,.595)*.91+load*smooth(t,.63,.95)*.09
const bedLoss=(t:number)=>smooth(t,.8,.994)
// 初始来沙已抵达左侧标注，细沙在下泄阶段进入坝下。颗粒和浑水共用前缘。
const leadingEdge=(p:number)=>p<.55?mix(-14,2,p/.55):mix(2,44,(p-.55)/.45)

export const sedimentPose:{eye:Point,target:Point}={eye:[4,17,55],target:[0,3,-2]}
export function sedimentLabels(progress:number,built:boolean,load:number):Mark[]{
  const k=min(4,floor(progress*5))
  const pin=(name:string,x:number,y:number,dx:number,dy:number):Mark=>({name,at:[x,y,.39],dx,dy})
  if(!built)return [
    pin('来沙随水流动',-14,4.43,-25,-47),
    pin('天然河床',1,bed(1),-18,43),
    pin('流向下游',15,3,26,-45)
  ]
  const original=pin('原河床线',-6,bed(-6),12,49)
  const coarse=pin('粗颗粒先沉降',-14,bed(-14)+1.27,0,-43)
  const fine=pin('细颗粒随水下泄',5,3.24,30,-43)
  const silt=pin('库区淤积',-14,bed(-14)+delta(-14)*sandRise(progress,load)*.53,-52,30)
  if(k===0)return [pin('上游来沙',-18,7,31,-44),pin('坝前水面',-3,pool(-3),-30,-34),original]
  if(k===1)return [pin('库区水深增大',-8,8,-22,-45),pin('粗颗粒下沉',-15,4.2,-37,43),original]
  if(k===2)return [progress>.44?silt:coarse,original,pin('悬浮的细颗粒',-5,6,-18,-44)]
  if(k===3)return [fine,silt,original,pin('下泄水流',13,4,28,40)]
  return [pin('坝下可能冲刷',16,bed(16)-scour(16)*bedLoss(progress),12,48),
    pin('原河床线',12,bed(12),-35,-41),silt,fine]
}

function randomSource(seed:number){
  return ()=>((seed=seed*16807%2147483647)/2147483647)
}

// Geomorphic time is controlled by the timeline. The clock only animates the
// water and moving grains. Rewinding or changing the sediment load is reversible.
function channel(root:T.Group){
  const rand=randomSource(917)
  const data=Uint8Array.from({length:128*128},()=>floor(rand()*255))
  const noise=new T.DataTexture(data,128,128,T.RedFormat)
  noise.wrapS=noise.wrapT=T.RepeatWrapping
  noise.magFilter=T.LinearFilter
  noise.minFilter=T.LinearMipmapLinearFilter
  noise.generateMipmaps=noise.needsUpdate=true
  const uniforms={clock:{value:0},upperTravel:{value:0},load:{value:1},phase:{value:0},leading:{value:leadingEdge(0)},built:{value:1},noiseMap:{value:noise}}
  // Adjacent ribbons share exactly the same section profile. Water, alluvium
  // and bedrock have distinct surfaces so no transparent planes intersect.
  const pos:number[]=[],values:number[]=[],indices:number[]=[]
  const axis=sectionAxis(length*4,.25),n=axis.length-1
  type Edge=(x:number,y:number,deposit:number,water:number)=>number
  const strata:{base:number,low:Edge,high:Edge}[]=[]
  function ribbon(kind:number,low:Edge,high:Edge,z0:number,z1:number){
    strata.push({base:pos.length/3,low,high})
    for(let i=0;i<=n;i++){
      const x=axis[i]!, k=pos.length/3
      pos.push(x,0,z0,x,0,z1)
      values.push(kind,0,kind,1)
      if(i) indices.push(k-2,k,k+1,k-2,k+1,k-1)
    }
  }
  const top:Edge=(_x,_y,_s,w)=>w
  const floorY:Edge=(_x,y)=>y
  const current:Edge=(_x,y,s)=>y+s
  ribbon(0,()=>-155,floorY,front,front)
  ribbon(1,floorY,current,front,front)
  ribbon(2,current,top,front,front)
  ribbon(3,top,top,front,-28)
  ribbon(4,()=>-155,()=>-155,front,-28)
  ribbon(5,x=>bed(x)-.061,x=>bed(x)+.061,front+.056,front+.056)
  const g=new T.BufferGeometry()
  const xyz=new T.Float32BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position',xyz)
  g.setAttribute('layer',new T.Float32BufferAttribute(values,2))
  g.setIndex(indices)
  const mat=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,
    vertexShader:`
      attribute vec2 layer;
      varying vec2 layerUV;
      varying vec3 p;
      void main(){
        p=position;
        layerUV=layer;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D noiseMap;
      uniform float clock,upperTravel,load,built,phase,leading;
      varying vec2 layerUV;
      varying vec3 p;
      float noiseAt(vec2 uv){return texture2D(noiseMap,uv/128.).r;}
      void main(){
        float kind=layerUV.x;
        float h=layerUV.y;
        vec3 color;
        vec2 q=p.xy;
        if(kind>4.5){
          if(fract((p.x+.12)*.82)>.68)discard;
          color=vec3(1.,.933,.665);
        }else if(kind<1.5||kind>3.5){
          float gravel=noiseAt(q*vec2(8.,14.));
          float fold=q.y+.62*sin(q.x*.14)+.19*cos(.34*q.x)+.054*noiseAt(q*2.);
          float band=noiseAt(vec2(q.x*.095,fold*1.12));
          float seam=noiseAt(vec2(q.x*.63,fold*5.));
          float texture=.62+.24*gravel+.29*band+.19*seam;
          if(kind<.5||kind>3.5){
            color=mix(vec3(.112,.061,.043),vec3(.37,.214,.128),.5*band+.5*h);
            color=mix(color,vec3(.50,.334,.192),smoothstep(.82,1.,h)*.82);
            color*=texture*(.77+.19*smoothstep(.05,.31,fract(fold*.44)));
          }else{
            color=mix(vec3(.55,.206,.046),vec3(.98,.642,.203),h*.79+.16*gravel);
            color*=texture*(.79+.24*noiseAt(vec2(p.x*.28,h*8.)));
          }
        }else{
          bool roof=kind>2.5;
          bool upstream=built>.5&&p.x<2.;
          bool downstream=built>.5&&p.x>8.;
          float travel=p.x-(p.x<2.?upperTravel:clock*2.24);
          vec2 uv=vec2(travel,roof?p.z:p.y);
          float broad=noiseAt(uv*vec2(.22,.65));
          float silk=noiseAt(uv*vec2(.51,2.76)+broad*.57);
          float narrow=noiseAt(uv*vec2(1.61,8.73));
          float turbidity=built<.5?.34:upstream?.49*(1.-smoothstep(-23.,.5,p.x)):.062;
          float cloud=1.-smoothstep(leading-3.,leading+5.,p.x);
          if(downstream)turbidity+=.28*smoothstep(.8,.99,phase)*exp(-.013*(p.x-20.)*(p.x-20.));
          if(upstream)turbidity*=.23+.77*cloud;
          turbidity=clamp(turbidity*load*(.46+.74*broad+.31*silk),0.,.78);
          color=roof?vec3(.057,.356,.399):mix(vec3(.018,.146,.18),vec3(.062,.394,.426),h);
          color=mix(color,vec3(.55,.307,.103),turbidity*(roof?.71:1.-.44*h));
          color*=.80+.18*silk+.15*broad+.083*narrow;
          if(roof){
            color+=vec3(.34,.46,.45)*smoothstep(1.35,1.98,narrow+silk);
            if(downstream)color+=vec3(.62,.65,.58)*exp(-.42*(p.x-8.))*(.32+.66*narrow);
          }else{
            color+=vec3(.24,.39,.38)*smoothstep(.968,.999,h);
            float streak=noiseAt(vec2(travel*.16,p.y*8.+.42*silk));
            color+=vec3(.17,.196,.15)*smoothstep(1.45,1.93,streak+.48*silk+.49*narrow);
          }
        }
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  })
  mat.addEventListener('dispose',()=>noise.dispose())
  const mesh=new T.Mesh(g,mat)
  mesh.frustumCulled=false
  mesh.name='河床纵剖 · 原床虚线、沉积层、含沙水体'
  root.add(mesh)
  let oldRise=-1,oldCut=-1,on=false
  return (p:number,built:boolean,load:number,time:number,dt:number)=>{
    uniforms.clock.value=time
    uniforms.upperTravel.value+=dt*(built?.82:2.24)
    uniforms.phase.value=p
    uniforms.leading.value=leadingEdge(p)
    uniforms.load.value=load
    uniforms.built.value=Number(built)
    const rise=built?sandRise(p,load):0, loss=built?bedLoss(p):0
    if(on===built&&rise===oldRise&&loss===oldCut)return
    oldRise=rise;oldCut=loss;on=built
    for(let i=0;i<=n;i++){
      const x=axis[i]!
      const bottom=bed(x)-loss*scour(x)
      const fill=x<2?rise*delta(x):0
      const line=built&&x<2?pool(x):natural(x)
      for(const {base,low,high} of strata){
        xyz.setY(base+i*2,low(x,bottom,fill,line))
        xyz.setY(base+i*2+1,high(x,bottom,fill,line))
      }
    }
    xyz.needsUpdate=true
  }
}

// The rear bank is actual topography. Raising the water level inundates its
// lower slopes; the same valley and trees are retained in the unbuilt scene.
function banks(root:T.Group){
  const rand=randomSource(611), c=new T.Color()
  function elevation(x:number,d:number){
    const foot=.91*d-5.65+1.11*sin(.24*x+.19*d)+1.25*cos(.13*x-.4*d)
    const high=14.25+4.2*sin(.16*x+.27*d)+3.37*cos(.22*x-.22*d)+.93*cos(.98*x+.47*d)
    return mix(foot,high,smooth(d,19,30))+smooth(d,27,74)*(9+9*cos(.09*x-.15*d)+4*sin(.15*x+.12*d))
  }
  const pos:number[]=[],rgb:number[]=[],ix:number[]=[]
  const axis=sectionAxis(96,.75),count=axis.length
  for(let j=0;j<=75;j++){
    const d=6+j*(j<35?.67:.67+.017*(j-35))
    for(let i=0;i<count;i++){
      const x=axis[i]!,y=elevation(x,d)
      const v=pos.length/3
      pos.push(x,y,-d)
      const slope=abs(elevation(x,d+.5)-elevation(x,d-.5))
      c.setHex(0xb6a588).lerp(new T.Color(0x699654),smooth(y,10.65,13.4))
      c.lerp(new T.Color(0x3d765a),smooth(d,16,35)*.82)
      c.lerp(new T.Color(0x648b82),smooth(d,32,69)*.86)
      c.lerp(new T.Color(0x927f67),smooth(slope,1.3,3.2)*.64)
      c.multiplyScalar(.82+rand()*.23+.11*sin(x*.65+d))
      rgb.push(c.r,c.g,c.b)
      if(i&&j)ix.push(v-count-1,v-count,v,v-count-1,v,v-1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setIndex(ix);g.computeVertexNormals()
  const terrain=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true}))
  terrain.name='纵剖面远岸 · 山地与消落带'
  root.add(terrain)
  const centers:number[]=[],shapes:number[]=[],tints:number[]=[]
  for(let i=0;i<2300;i++){
    const x=132*rand()-66,d=17+rand()*31,y=elevation(x,d)
    if(y<11.8||d<25&&x>.2&&x<9)continue
    const r=.35+rand()*.97
    centers.push(x,y+r*.44,-d)
    shapes.push(r,r*(1.18+rand()*.78),i%4)
    c.setHex([0x92b54e,0x74a643,0x386d47,0x438465,0x89ac51][floor(rand()*5)]!)
    tints.push(c.r,c.g,c.b)
  }
  const forest=treeCrowns(centers,shapes,tints)
  forest.name='库岸林带'
  root.add(forest)
}

function sectionDam(){
  const group=new T.Group(),gray=0xc7bfae,light=0xefe4cd,metal=0x33505b,orange=0xc3482b
  group.name='重力坝纵剖与低位泄水孔'
  const makeBlock=(points:[number,number][],depth:number,z:number,color:number)=>{
    const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)))
    const part=new T.Mesh(new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false}),new T.MeshLambertMaterial({color}))
    part.position.z=z
    group.add(part)
  }
  makeBlock([[2,-1],[2,12.02],[4.43,12.02],[4.94,9.24],[8,2],[8,-1]],19.88,-20,gray)
  makeBlock([[2,4.27],[2,12],[4.43,12],[4.94,9.24],[7.18,4.04]],.54,-.12,0xbeb9ae)
  makeBlock([[2,-1.14],[2,2.96],[8,2.53],[8,-1.14]],.54,-.12,0xaaa999)
  const blocks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),280)
  const mat=new T.Matrix4(),tint=new T.Color()
  blocks.count=0
  function part(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    const i=blocks.count++
    blocks.setMatrixAt(i,mat.makeScale(w,h,d).setPosition(x,y,z))
    blocks.setColorAt(i,tint.setHex(color))
  }
  part(3.21,12.1,-9.75,2.86,.22,20.52,light)
  for(const x of [2.08,4.35]){
    part(x,12.23,-9.75,.13,.16,20.45,metal)
    part(x,12.5,-9.75,.052,.064,20.45,0xfcc255)
    for(let j=0;j<15;j++)part(x,12.34,-j*1.39,.055,.31,.07,metal)
  }
  for(let j=0;j<7;j++){
    const z=-1.28-j*2.54
    part(4.62,10.77,z,.32,1.53,1.97,metal)
    part(4.83,10.71,z,.18,1.16,1.46,0x598394)
    part(4.83,11.67,z,.88,.17,2.18,light)
    part(7.56,5.17,z,1.54,1.45,1.92,gray)
    part(7.93,5.89,z,1.45,.16,2.19,light)
    part(8.35,4.74,z,.12,.58,1.49,metal)
    for(let k=0;k<3;k++)part(4.96+k*.73,9.38-k*1.56,z,.64,1.88,.31,light)
  }
  for(const z of [-4.23,-12.9]){
    for(const sx of [-1,1])for(const sz of [-1,1]){
      part(3.19+sx*1.12,13.85,z+sz*.95,.224,3.18,.29,orange)
      part(3.19+sx*1.12,12.61,z+sz*.95,.32,.27,.55,0xffb548)
    }
    part(3.19,15.36,z,4.46,.52,2.43,orange)
    part(3.19,15.66,z,4.57,.11,2.49,0xeaaa39)
    part(3.25,16.04,z,1.7,.72,2.02,light)
    part(3.25,16.12,z,1.76,.34,2.06,metal)
    part(3.25,16.46,z,1.93,.13,2.23,orange)
  }
  for(let y=5;y<12;y++){
    const w=max(2.4,4.55-.4*(y-5))
    part(2+w/2,y,.435,w,.043,.047,0x8d8b82)
  }
  part(2.12,6.28,.45,.19,3.97,.11,0x747f7d)
  group.add(blocks)
  return group
}

// Flat, tumbling angular grains in the section. Independent injection times,
// suspension heights and terminal distances avoid rows of markers.
function grains(root:T.Group){
  const rand=randomSource(735)
  const chips=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial(),1250)
  chips.name='粗砂、悬移质及起动的床沙'
  chips.frustumCulled=false
  const matrix=new T.Matrix4(),tint=new T.Color()
  const particles=Array.from({length:1250},(_,i)=>{
    const kind=i<480?0:i<1050?1:2
    const radius=(kind===1?.076:.12)*(.6+rand()*.9)
    const x0=rand(),lane=rand(),speed=.75+rand()*.45,depth=rand()
    const shade=kind===1?[0xffdf94,0xeeb45d,0xeff2cb]:[0xffbd52,0xac6128,0xed8b26]
    chips.setColorAt(i,tint.setHex(shade[floor(3*rand())]!))
    return {kind,radius,x0,lane,speed,depth,density:rand()}
  })
  root.add(chips)
  let travel=0
  return (p:number,built:boolean,load:number,clock:number,dt:number)=>{
    travel+=dt*(built?.054:.083)
    const leading=leadingEdge(p)
    const rise=built?sandRise(p,load):0,loss=built?bedLoss(p):0
    chips.count=loss===0?1050:particles.length
    for(let i=0;i<chips.count;i++){
      const {kind,radius,x0,lane,speed,depth,density}=particles[i]!
      let x:number,y:number,visible=1
      const angle=6.28*lane+clock*speed
      const fraction=(x0+travel*speed)%1
      const a=cos(angle),b=sin(angle)
      // 固定沿程坐标，时序只决定各处何时出现泥沙。回拖不能把整批颗粒压回上游。
      x=mix(-length,length,fraction)
      if(!built){
        const f=kind===0?.09+.31*lane:.13+.78*lane
        y=mix(bed(x),natural(x),f)+.13*sin(x*.9+angle)
      }else if(kind===0){
        const end=-21+11*lane+3.6*depth
        visible=1-smooth(x,min(end,leading)-1.3,min(end,leading))
        const fall=smooth(x,end-13,end)*smooth(p,.22,.48)
        const h=bed(x)+delta(x)*rise
        y=mix(h+.32+(.18+.4*depth)*(pool(x)-h),h+.07,fall)+.11*sin(x+angle)
      }else if(kind===1){
        const end=depth<.44?-11+11*lane:44
        visible=1-smooth(x,min(end,leading)-1.3,min(end,leading))
        const h=bed(x)-loss*scour(x)+(x<2?delta(x)*rise:0)
        const top=x<2?pool(x):natural(x)
        const level=mix(h,top,.19+.72*lane)+.09*sin(x*.67+angle)
        const tunnel=3.29+.81*lane-(x-2)*.056
        const enter=smooth(x,-6,1.75)*(1-smooth(x,8.1,13.5))
        const suspended=mix(level,tunnel,enter)
        y=depth<.44?mix(suspended,h+.12,smooth(x,end-8,end)):suspended
      }else{
        x=12+5*lane+20*fraction
        visible=smooth(fraction,0,.04)*(1-smooth(fraction,.95,1))
        const h=bed(x)-loss*scour(x)
        y=h+.11+loss*(1.27+2*depth)*sin(PI*fraction)**.78
      }
      const amount=kind===2?loss:load/1.47
      const r=radius*visible*smooth(amount,density*.83,density*.83+.17)
      matrix.set(a*r*1.44,-b*r*.66,0,x,b*r*.71,a*r*.69,0,y,0,0,r*.62,.222+.038*depth,0,0,0,1)
      chips.setMatrixAt(i,matrix)
    }
    chips.instanceMatrix.needsUpdate=true
  }
}

export function sediment(root:T.Group){
  const surface=channel(root),particles=grains(root),wall=sectionDam()
  root.add(wall)
  banks(root)
  const update=(progress:number,built:boolean,load:number,time:number,dt:number)=>{
    wall.visible=built
    surface(progress,built,load,time,dt)
    particles(progress,built,load,time,dt)
  }
  update(0,true,1,0,0)
  return update
}
