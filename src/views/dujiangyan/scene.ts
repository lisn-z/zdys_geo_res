import * as T from 'three'
import {hash,smooth} from '@/components/common/landform-lab/math'
import type {WaterScene, WaterPin, XYZ} from '@/components/common/landform-lab/water-types'
import {buildValley} from './valley'
import {bridgeZ,canalHalfWidth,canalX,fishMouth,leveeBank,leveePath,nose,shoalZ,tipZ} from './headworks'
import {buildGates,gateLeft,gateRight,gateCount,gateZ,branchEndX} from './gates'
import {channelLevel,fieldTop,headwater,naturalLevel,type flow} from './model'

type Point=[number,number]
const {PI}=Math
function works(root:T.Group){
  const unit=new T.BoxGeometry(),dummy=new T.Object3D()
  const blocks=new T.InstancedMesh(unit,new T.MeshLambertMaterial(),1900)
  const tint=new T.Color()
  blocks.name='渠首构筑物与田间渠道'
  blocks.count=0
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:string,rot=0,tilt=0)=>{
    dummy.position.set(x,y,z);dummy.rotation.set(0,rot,tilt,'YXZ');dummy.scale.set(w,h,d);dummy.updateMatrix()
    blocks.setMatrixAt(blocks.count,dummy.matrix)
    blocks.setColorAt(blocks.count++,tint.set(color))
  }
  fishMouth(root)
  buildGates(root)
  // 两座水闸共用桥台，下游的导流墙在两槽之间落到分隔堤上。
  for(let i=0;i<23;i++){
    const z=gateZ+1.25+i*.4
    const x=gateLeft-.48*smooth(gateZ,bridgeZ,z)
    box(x,-.46,z,.67,3.85,.43,'#898b80')
    box(x,1.51,z,.76,.11,.43,'#d4c8ae')
  }
  // 分水堤在桥台后接入金刚堤，两侧护岸沿下游方向缓慢展宽。
  const wall:number[]=[],shade:number[]=[],triangles:number[]=[]
  const section=[[-.55,-.85,'#787566'],[-.26,.62,'#848479'],[0,1.47,'#b0ab98'],
    [.03,1.66,'#a49e8b'],[.52,1.66,'#cac4af'],[.55,1.32,'#8c826a']] as const
  for(const side of [-1,1]){
    for(let i=0;i<=(4-bridgeZ)*4;i++){
      const z=bridgeZ+i*.25
      if(side===1&&z>1.5)break
      const x=leveeBank(side,z)
      for(let j=0;j<section.length;j++){
        const [inset,height,color]=section[j]!
        const edgeX=x-side*inset
        const id=wall.length/3
        wall.push(edgeX,height,z)
        tint.set(color).multiplyScalar(.81+.28*hash(i*17+j*53))
        shade.push(tint.r,tint.g,tint.b)
        if(i&&j)triangles.push(id-7,id-6,id,id-7,id,id-1)
      }
    }
  }
  const masonry=new T.BufferGeometry()
  masonry.setAttribute('position',new T.Float32BufferAttribute(wall,3))
  masonry.setAttribute('color',new T.Float32BufferAttribute(shade,3))
  masonry.setIndex(triangles);masonry.computeVertexNormals()
  root.add(new T.Mesh(masonry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})))
  for(let i=0;i<(1.7-bridgeZ)/.41;i++){
    const z=bridgeZ+.2+i*.41
    box(leveePath(z),1.07,z,2.09,1.55,.416,hash(i)>.45?'#bbad96':'#c3b59c')
  }
  // 金刚堤尽端的短阶梯与堤面相接。
  for(let i=0;i<3;i++)box(-1.04,1.38-.07*i,1.92+i*.34,2.09,.68-.14*i,.35,'#c5b69d')
  // 堰身横贯侧溢口，铺砌低于两端的护岸。水尺标明高水位时被淹没的堰顶。
  function weir(u:number,v:number,top:number,w:number,h:number,d:number,color:string){
    box(7+v*.475-u*.88,top-h/2,8+v*.88+u*.475,w,h,d,color,.495)
  }
  for(let i=-11;i<=11;i++)for(let j=-2;j<=2;j++){
    const v=.54*i+(j%2)*.13
    weir(j*.436,v,.355-.013*Math.abs(j),.432,1.04,.532,
      Math.abs(j)===2?'#8b775e':hash(i*19+j)>.5?'#d2b486':'#baa178')
  }
  for(const sign of [-1,1]){
    for(let i=0;i<4;i++){
      const v=sign*(6.03+i*.46),y=.77+i*.32
      weir(0,v,y,3.05+.4*i,2.5,.47,'#8d8371')
      weir(0,v,y+.12,3.12+.4*i,.12,.47,'#e3d2aa')
    }
    for(let i=0;i<7;i++)weir(-.65,sign*5.75,.55+.22*i,.24,.22,.23,i%2?'#f6f1d5':'#af452f')
  }
  // 窄木索桥，桥面、吊索和桥塔随跨度布置。
  for(const [a,b] of [[-25.72,-4],[0,20]] as const){
    for(let i=0;i<62;i++){
      const t=i/61,x=a+(b-a)*t,y=3.1+1.18*(2*t-1)**2
      box(x,y,bridgeZ,(b-a)/61+.012,.16,1.16,i%3?'#916443':'#cd9564',0,Math.atan(4.72*(2*t-1)/(b-a)))
      for(const j of [-1,1]){
        box(x,y+.88,bridgeZ+j*.56,(b-a)/60+.02,.085,.085,'#54382a')
        if(i%3===0)box(x,y+.36,bridgeZ+j*.56,.075,1.14,.075,'#59462f')
      }
    }
    for(const x of [a,b]){
      for(const side of [-1,1])box(x,2.95,bridgeZ+side*.74,.3,6,.3,'#91442c')
      box(x,6,bridgeZ,.73,.24,2.36,'#364a4b')
    }
  }
  // 沿进水渠两侧收坡砌石，护岸依河床同一条中心线转弯。
  for(let i=0;i<146;i++){
    const z=gateZ+2.3+i*.41
    for(const side of [-1,1]){
      if(side===1&&z<bridgeZ-1.5)continue
      const edge=(at:number)=>canalX(at)+side*(canalHalfWidth(at)-.34)
      const x=edge(z),dx=edge(z+.41)-x
      const yaw=Math.atan2(dx,.41),length=Math.hypot(dx,.41)+.075
      box(x,-.24,z,.4,3.38,length,hash(i)>.52?'#939082':'#827f73',yaw)
      box(x,1.48,z,.55,.115,length,'#c1b9a2',yaw)
    }
  }
  // 两跨索桥在金刚堤顶会合，外江侧桥台落在两槽之间的堤顶。
  // 短引桥跨过进水渠，连接岸边步道。
  box(-30.72,4.04,bridgeZ,10.24,.32,1.34,'#b3ab91')
  for(const side of [-1,1]){
    box(-30.72,4.99,bridgeZ+side*.63,10.24,.089,.08,'#775137')
    for(let i=0;i<12;i++)box(-35.68+i*.9,4.55,bridgeZ+side*.63,.08,.94,.08,'#775137')
  }
  box(-35.72,1.78,bridgeZ,1.49,4.84,1.78,'#948b74')
  for(let i=0;i<10;i++)box(-35.72,2.6-.11*i,bridgeZ+1.04+i*.27,1.34,2.94-i*.22,.275,'#c3b79e')
  for(const x of [-25.72,20])box(x,1.95,bridgeZ,1.84,4.5,2.06,'#958974')
  box(-2,2.68,bridgeZ,4.36,3.09,2.3,'#9e9484')
  for(let i=0;i<13;i++)box(-2+i*.033,2.7-.101*i,bridgeZ+1.24+i*.25,1.78,2.77-i*.202,.27,'#cfc3a6')
  for(const s of [-1,1])box(-2,5.12,bridgeZ+s*.83,4.12,.09,.09,'#63422e')
  // 田畦与支渠。农田亮起只表示相对供水范围。
  const fields=new T.InstancedMesh(unit,new T.MeshLambertMaterial(),24)
  fields.name='灌区田面'
  const greens=['#abd44c','#83ba43','#5aad5d','#dde074']
  for(let i=0;i<24;i++){
    const row=Math.floor(i/6),col=i%6,x=32.5+5.45*col,z=32.5+4.75*row
    dummy.rotation.set(0,0,0);dummy.position.set(x,fieldTop-.3,z);dummy.scale.set(5.22,.6,4.32);dummy.updateMatrix()
    fields.setMatrixAt(i,dummy.matrix)
    for(let j=0;j<9;j++)box(x,fieldTop+.014,z+(j-4)*.47,5.05,.041,.066,hash(i*11+j)>.5?'#97a249':'#a2ad50')
  }
  // 渠床和护岸落到谷底，水面沿输水方向微倾，两级渠在分水处衔接。
  const supply=(x:number,z:number,length:number,width:number,alongZ:boolean)=>{
    const level=channelLevel(x,z)
    const rot=alongZ?-PI/2:0
    const tilt=Math.atan(alongZ?-.005:-.0025)
    box(x,level-.48,z,length,.87,width+.1,'#967f63',rot,tilt)
    box(x,level-.026,z,length,.052,width,alongZ?'#398b8a':'#479d9d',rot,tilt)
  }
  for(let i=0;i<5;i++)supply(46,30.13+4.75*i,32.86,.38,false)
  supply(29.48,39.62,19.53,.71,true)
  for(let i=0;i<4;i++){
    box(29.01,-.655,32.5+i*4.75,.24,1.17,4.82,'#a59168')
    box(29.46,-.03,33.4+i*4.75,1.35,.12,.58,'#e1cfab')
  }
  root.add(fields,blocks)
  let active=-1
  return (amount:number)=>{
    const wet=Math.round(24*amount/62)
    if(wet!==active){
      active=wet
      for(let i=0;i<24;i++)fields.setColorAt(i,tint.set(i%6*4+Math.floor(i/6)<wet?greens[i%4]!:'#c89c61'))
      if(fields.instanceColor)fields.instanceColor.needsUpdate=true
    }
  }
}
function trails(root:T.Group){
  const path=(list:Point[])=>new T.CatmullRomCurve3(list.map(([x,z])=>new T.Vector3(x,0,z)))
  const routes=[
    path([[-9,-88],[-6.8,-59],[-8.4,-50],[-12,-41],[-16,-26],[-17,-12],[-19,6],[-17,22],[-16,36],[-13,51],[-10.8,72],[-11.5,86]]),
    path([[-3,-87],[-2.6,-59],[-1,-50],[2.8,-44],[10,-29],[12,-15],[14,-3],[16,7],[20,14],[21,20],[22.3,29],[24.4,46],[26,70],[25,78]]),
    // 此支只画越堰到汇入主流的一段，避免上游叠加第二组箭头。
    path([[11,-9],[14,1],[10,6.35],[5,9.1],[-3,13.4],[-11,18],[-14,28]]),
    path([[0,tipZ],[0,90]])
  ]
  const lines=routes.map(r=>r.getSpacedPoints(420))
  // 增减越堰箭头时只改变可见数量，已有箭头在各自轨迹上连续前进。
  const spillSlots=[0,.5,.25,.75,.875]
  // 模型用粒子密度表示相对变化，不把一粒泥沙等同于固定的含沙量。
  const canalArrows=10
  const seeds=Array.from({length:routes.length},(_,branch)=>Array.from({length:3},(_,j)=>
    Array.from({length:300},(_,i)=>({
      at:j?hash(11+i*179+j*31+branch*83):branch===2?(spillSlots[i]??0):i/(branch===3?canalArrows:14),
      size:hash(11+i*179+j*31+branch*83), speed:j===0?1:.66+.51*hash(1+i),
      lateral:j?hash(93*i+j*13)-.5:0
    }))))
  const arrows=new T.InstancedMesh(new T.ConeGeometry(.45,1.55,6),new T.MeshBasicMaterial({color:'#fff9c8'}),54)
  const strokes=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:'#c1ffef',transparent:true,opacity:.27,depthWrite:false}),1000)
  const sand=new T.InstancedMesh(new T.IcosahedronGeometry(.13,0),new T.MeshBasicMaterial({color:'#ffa834'}),580)
  for(const mesh of [strokes,arrows,sand]){mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(mesh)}
  const m=new T.Object3D(),v=new T.Vector3(),normal=new T.Vector3()
  // 分水前的主流线会随浅滩出露而偏移。箭头也沿偏移后的流线定向。
  function approach(branch:number,flood:boolean,x:number,z:number,offset:number){
    const reach=smooth(shoalZ-20,shoalZ-10,z)*(1-smooth(tipZ-5,tipZ+2,z))
    if(branch!==0)return x+reach*3.3
    const pathX=flood?-11.2+offset*.66:-4.7+offset*.26
    return T.MathUtils.lerp(x,pathX,reach)
  }
  let irrigation=0
  // 各段断面不同，用各自的相对来流调节示意速度，始终沿曲线弧长正向累计。
  const mix=T.MathUtils.lerp
  return (dt:number,waterAt:(x:number,z:number)=>number,q:ReturnType<typeof flow>,source:number,detail:boolean,built:boolean)=>{
    const upstream=.032+.04*q.total/180
    const spillSpeed=.11+.16*q.spill/42
    const spill=q.spill
    arrows.count=strokes.count=sand.count=0
    for(let branch=0;branch<(built?routes.length:1);branch++){
      if(branch===2&&!spill)continue
      const pts=lines[branch]!
      const runoff=Math.min(1,spill/42)
      const grainCount=branch===3?12+source*8:branch===0?172+source*57:branch===1?30+source*12:Math.round(9+93*runoff)
      for(let j=0;j<3;j++){
        const mesh=j===0?arrows:j===1?strokes:sand
        if(j===2&&!detail)continue
        const count=branch===3?(j===0?canalArrows:j===1?62:grainCount):j===0?(branch===2?Math.round(2+3*runoff):14):j===1?(branch===2?Math.round(12+55*runoff):144):grainCount
        const tracks=seeds[branch]![j]!
        for(let i=0;i<count;i++){
          const track=tracks[i]!,{size:seed,lateral}=track
          const station=pts[Math.floor(track.at*420)]!.z
          const local=branch===0?mix(q.mainOuter,q.downstream,smooth(14,22,station))/150:
            mix(q.inner,q.intake,smooth(3,12,station))/72
          const speed=!built?upstream:branch===2?spillSpeed:branch===3?.024+.002*q.canal:
            mix(upstream,.026+.047*local,smooth(gateZ-1,bridgeZ,station))
          track.at=(track.at+dt*speed*track.speed)%1
          const p=track.at*420
          const k=Math.floor(p)
          v.lerpVectors(pts[k]!,pts[k+1]!,p-k)
          normal.subVectors(pts[k+1]!,pts[k]!).normalize()
          // 狭窄的宝瓶口和下游弯道收束轨迹，留出波纹长度，防止贴岸粒子跳上岸。
          const w=branch===0?7.05+1.1*smooth(26,54,v.z):branch===1?
            6.8-5.55*smooth(7,15,v.z)*smooth(34,23,v.z)-1.7*smooth(29,39,v.z):5.5
          const offset=lateral*w*(1-(built?.52:0)*smooth(tipZ-16,tipZ,v.z)*(1-smooth(tipZ+4,bridgeZ-1,v.z)))
          const z=v.z-normal.x*offset
          let x=v.x+normal.z*offset
          if(z<tipZ+2&&branch<2){
            const next=approach(branch,source===2,x+normal.x*.08,z+normal.z*.08,offset)
            x=approach(branch,source===2,x,z,offset)
            normal.x=(next-x)/.08
          }
          if(branch===1)x=Math.min(x,25.9+1.6*smooth(54,65,z))
          if(built&&branch<2&&z>tipZ-10&&z<=bridgeZ){
            const c=nose(z)
            const side=branch===0?-1:1
            x=mix(x,c.x+side*Math.max(side*(x-c.x),c.width*1.27+.6),smooth(tipZ-10,tipZ-2,z))
          }
          // 上游在外江一侧分出灌渠。闸区将每条流线引向开孔，避免箭头穿过闸墩。
          if(branch===3){
            const lane=(i%2===0?.25:.75)*(branchEndX-gateLeft)+gateLeft
            const pass=(zz:number)=>mix(canalX(zz)+lateral*2.9,lane,smooth(7,2.5,Math.abs(zz-gateZ-1)))
            x=pass(z)
            normal.set((pass(z+.05)-x)/.05,0,1)
          }else if(built&&branch===0&&Math.abs(z-gateZ)<11){
            const pitch=(gateRight-gateLeft)/gateCount
            const lane=gateLeft+pitch*(5.5+Math.round(2*lateral))
            const pass=(xx:number,zz:number)=>mix(xx,lane,smooth(11,2.6,Math.abs(zz-gateZ)))
            const future=pass(x+normal.x*.05,z+normal.z*.05)
            x=pass(x,z)
            normal.x=(future-x)/.05
          }
          const y=waterAt(x,z)
          m.position.set(x,y+(j===0?.31:j===1?.075:.17),z)
          m.rotation.set(j===0?PI/2:0,Math.atan2(normal.x,normal.z),0,'YXZ')
          if(j===1)m.scale.set(.06+seed*.053,.022,.5+seed*1.28)
          else{
            const share=branch===1?q.share:100-q.share
            const width=branch===3?.72:built&&branch!==2?1+(share-50)*.018*smooth(tipZ-5,tipZ+4,v.z)*(1-smooth(-7,2,v.z)):1
            m.scale.setScalar(j===2?.62+seed*.76:.98*width)
          }
          m.updateMatrix();mesh.setMatrixAt(mesh.count++,m.matrix)
        }

      }
    }
    // 从干渠取水口向田间小渠传递，经过田埂下方的箭头由桥面自然遮挡。
    if(built){
      irrigation=(irrigation+dt*(.043+.106*q.intake/62))%1
      for(let i=0;i<8;i++){
        const dist=(i/8+irrigation)%1*23.1
        const turn=dist>=4.78
        const x=turn?29.48:24.7+dist
        const z=30.1+Math.max(0,dist-4.78)
        m.position.set(x,waterAt(x,z)+.118,z)
        m.rotation.set(PI/2,turn?0:PI/2,0,'YXZ')
        m.scale.set(.35,.54,.2);m.updateMatrix()
        arrows.setMatrixAt(arrows.count++,m.matrix)
      }
    }
    for(const mesh of [arrows,strokes,sand])if(mesh.count)mesh.instanceMatrix.needsUpdate=true
  }
}
export function createScene():WaterScene{
  const root=new T.Group(),valley=buildValley(root),structures=new T.Group(),fields=works(structures),animate=trails(root)
  root.add(structures)
  const locations:WaterPin[]=[
    {name:'岷江',at:[-4,.7,shoalZ+2],stage:0,dy:-25},
    {name:'鱼嘴',at:[-4.4,1.34,tipZ+2.8],stage:1,dy:-28,dx:-33},
    {name:'外江',at:[-18,.8,-4],stage:1,dx:-35},
    {name:'内江',at:[13,.8,-7],stage:1,dx:34},
    {name:'飞沙堰',at:[7,.69,8],stage:2,dx:-12,dy:-56},
    {name:'宝瓶口',at:[21,.7,20],stage:3,dx:46,dy:-34},
    {name:'灌区',at:[34,fieldTop+.08,32.4],stage:4,dx:-28,dy:-29},
    {name:'沙黑总河',at:[canalX(-13),0,-13],stage:1,dx:-25,dy:-33},
    {name:'外江闸',at:[-15.2,3.5,gateZ],stage:1,dx:-36,dy:-27}
  ]
  const points:XYZ[]=[[-5,0,-56],[-13,.8,-31],[7,0,8],[16,0,16],[32,0,35]]
  const eyes:XYZ[]=[[10,46,-6],[-11,41,-120],[-6,31,29],[21,38,49],[18,37,69]]
  // 矮屏两卡之间仅余一条观察带，取有无工程两处标注的中间位置，两种情景共用镜头。
  const centers:XYZ[]=[[-4,.6,-56],[-11,1,-39],[2.5,1,8.5],[21,5.7,20],[33,1,33]]
  const compactViews=centers.map((target,i)=>{
    const delta=new T.Vector3(...eyes[i]!).sub(new T.Vector3(...points[i]!))
    const eye=delta.multiplyScalar([1,1.15,1.7,2.04,1.2][i]!).add(new T.Vector3(...target)).toArray() as XYZ
    return {eye,target}
  })
  return {root,daylight:'plain',sky:'#c4eaf3',fog:[175,565],
    cameraBounds(s){
      return {minDistance:13,maxDistance:s.view===2?106:176,minElevation:s.view===0?.236:.32,floor:valley.ground}
    },
    pose:(s,compact)=>s.view===0?{eye:[-11,80,112],target:[-3,6,-8]}:s.view===1?{eye:[-1,161,-4],target:[-1,0,-7]}:
      compact?compactViews[s.stage]!:{eye:eyes[s.stage]!,target:points[s.stage]!},
    pins:s=>!s.built?([
      {name:'岷江',at:[-4,headwater[s.source]!+.05,-56],stage:0,dy:-25},
      {name:'天然河滩',at:[-1,Math.max(naturalLevel[s.source]!,valley.ground(-1,-13))+.06,-13],stage:1,dx:-41},
      {name:s.source===2?'漫滩':'低滩',at:[-2,Math.max(naturalLevel[s.source]!,valley.ground(-2,9))+.06,9],stage:2,dx:-28},
      {name:'山体阻隔',at:[21,10.98,20],stage:3,dx:34},
      {name:'缺少引水',at:[33,2.1,33],stage:4,dx:-42}
    ] as WaterPin[]).filter(p=>s.view!==2||Math.abs(p.stage-s.stage)<=1):s.view!==2?locations.slice():[...locations,
      {name:'沙黑总河闸',at:[(gateLeft+branchEndX)/2,3.55,gateZ+1] as XYZ,stage:1,dx:28,dy:26},
      {name:'金刚堤',at:(s.stage===1?[-1.1,1.91,-12]:[-1.04,1.91,-6]) as XYZ,stage:1},{name:'离堆',at:[13.85,valley.ground(13.85,21)+.15,21] as XYZ,stage:3},
      {name:'玉垒山',at:[32,valley.ground(32,17)+.15,17] as XYZ,stage:3}
    ].filter(p=>Math.abs(p.stage-s.stage)<=1),
    frame(s,t,dt){
      const {waterAt,weir,flow:q}=valley(s,t)
      structures.visible=s.built
      if(s.built){
        fields(q.intake)
        // 标注跟随当次水面，飞沙堰未漫顶时落在砌石顶面。
        const nearNose=s.view===2&&s.stage===1
        locations[2]!.at=nearNose?[-17,0,-12]:[-18,0,-4]
        locations[3]!.at=nearNose?[11,0,-12]:[13,0,-7]
        for(const i of [0,2,3,5,7]){
          const at=locations[i]!.at
          at[1]=waterAt(at[0],at[2])+.08
        }
        locations[4]!.at[1]=Math.max(.355,weir)+.06
      }
      animate(s.motion?dt:0,waterAt,q,s.source,s.detail,s.built)
    }
  }
}
