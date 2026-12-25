// node scripts/check-hydraulic-flow.mjs
// 在内存中运行真实动画更新，读取实例矩阵和着色器时钟。无需 WebGL，不写生成目录。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

const result=buildSync({
  stdin:{
    resolveDir:fileURLToPath(new URL('../src/views/',import.meta.url)),
    contents:`
      export * as T from 'three'
      export {createScene} from './dujiangyan/scene'
      export {gateZ,gateLeft,gateRight,gateCount,branchEndX,branchEndZ} from './dujiangyan/gates'
      export {canalX,canalHalfWidth,riverEdge,shoalZ,bridgeZ} from './dujiangyan/headworks'
      export {flow as discharge} from './dujiangyan/model'
      export {smooth} from '@/components/common/landform-lab/math'
      export {waterways} from './karez/water'
      export {journeyPoint} from './karez/journey'
      export {flow as supply,bed,collectionLength,seepageCount,seepageX} from './karez/hydraulics'
      export {locks} from './three-gorges/locks'
      export {sediment,sedimentLabels} from './three-gorges/sediment'
      export {landscape} from './three-gorges/landscape'
      export {dam} from './three-gorges/dam'
    `,
  },
  alias:{'@':fileURLToPath(new URL('../src/',import.meta.url))},
  platform:'node',format:'esm',bundle:true,write:false
})
const {T,createScene,gateZ,gateLeft,gateRight,gateCount,branchEndX,branchEndZ,canalX,canalHalfWidth,riverEdge,shoalZ,bridgeZ,smooth,discharge,waterways,journeyPoint,supply,bed,collectionLength,seepageCount,seepageX,locks,sediment,sedimentLabels,landscape,dam}=
  await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))

const steps=[1/60,1/30,.08,0,1/45]
const near=(x,y,what)=>assert(Math.abs(x-y)<1e-5,what+' '+x+' ≠ '+y)
const coord=(mesh,i,axis)=>mesh.instanceMatrix.array[i*16+12+axis]
const advance=(prev,x,period)=>x-prev+(prev-x>period*.5?period:0)

// 使用实际网格和运行时 uniform。在宝瓶口先施加与岸壁/水面着色器相同的横移，
// 再按 PlaneGeometry 的对角线拆分做重心插值，避免把岸边四格平均成水面。
function channel(root){
  const mesh=root.children.find(o=>o.geometry?.getAttribute('oldBed'))
  const shader={uniforms:{},vertexShader:'',fragmentShader:''}
  mesh.material.onBeforeCompile(shader)
  const {gateShift,engineered,weirHead}=shader.uniforms
  const {position,bed,oldBed}=mesh.geometry.attributes
  const cols=mesh.geometry.parameters.widthSegments+1,zero=(position.count-cols)/2
  const warpedX=i=>{
    const x=position.getX(i),d=x-21
    const lip=smooth(0,2.8,Math.abs(d))*(1-smooth(3.6,7,Math.abs(d)))
    return x+Math.sign(d)*lip*gateShift.value*(1-smooth(1.5,7,Math.abs(position.getZ(i)-21)))
  }
  function sample(x,z){
    const row=zero+Math.floor(z*2)*cols
    let k=row+Math.floor((x+40)*2)
    const dz=(z-position.getZ(k))*2
    const left=i=>warpedX(i)*(1-dz)+warpedX(i+cols)*dz
    while(x<left(k))k--
    while(x>=left(k+1))k++
    const diagonal=warpedX(k+1)*(1-dz)+warpedX(k+cols)*dz
    const near=x<diagonal
    const a=near?k:k+cols+1,b=k+1,c=k+cols
    const w0=(x-diagonal)/(warpedX(a)-warpedX(near?b:c))
    const w1=1-dz-(near?w0:0),w2=dz-(near?0:w0)
    const height=position.getY(a)*w0+position.getY(b)*w1+position.getY(c)*w2
    const land=engineered.value?bed:oldBed
    const terrain=land.getX(a)*w0+land.getX(b)*w1+land.getX(c)*w2
    return {height,depth:height-terrain}
  }
  function width(z){
    let left=21,right=21
    while(left>13&&sample(left,z).depth>0)left-=.01
    while(right<29&&sample(right,z).depth>0)right+=.01
    assert(left>13&&right<29&&right>left,'找不到宝瓶口两岸')
    return right-left
  }
  return {sample,width,weirHead}
}

function checkDiversion(){
  // 只跳过绘制树叶贴图，水面、河床、堰体和流线均使用原场景。
  const noop=()=>{}
  const ctx={beginPath:noop,ellipse:noop,fill:noop,stroke:noop,setTransform:noop,moveTo:noop,lineTo:noop,quadraticCurveTo:noop}
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const scene=createScene()
  delete globalThis.document
  const {root}=scene
  const arrows=root.children.find(o=>o.geometry?.type==='ConeGeometry')
  const strokes=root.children.find(o=>o.isInstancedMesh&&o.instanceMatrix.count===1000)
  const sand=root.children.find(o=>o.isInstancedMesh&&o.instanceMatrix.count===580)
  const {sample,width,weirHead}=channel(root)
  // 在实际灌区网格上读取田面和渠顶，防止自流示意变成向高处送水。
  const gates=['外江闸','沙黑总河闸'].map(name=>root.getObjectByName(name))
  assert(gates.every(g=>g?.isInstancedMesh))
  const fields=root.getObjectByName('灌区田面')
  assert(fields&&fields.count===24)
  const blocks=root.getObjectByName('渠首构筑物与田间渠道')
  const canal=[]
  const matrix=new T.Matrix4()
  for(let i=0;i<blocks.count;i++){
    blocks.getMatrixAt(i,matrix)
    if(Math.abs(matrix.elements[5]-.052)>.001)continue
    const end=t=>new T.Vector3(t,.5,0).applyMatrix4(matrix)
    canal.push([end(-.5),end(.5)])
  }
  assert.equal(canal.length,6,'灌区支渠和五条分渠应同时可见')
  const [start,finish]=canal.find(([a,b])=>b.z-a.z>19)
  const laterals=canal.filter(([a,b])=>b.x-a.x>32)
  assert.equal(laterals.length,5)
  assert(start.y>finish.y)
  for(const [a,b] of laterals){
    assert(a.y>b.y&&a.x-start.x<.35,'田间水渠没有接到支渠，或水面反坡')
    const junction=T.MathUtils.lerp(start.y,finish.y,(a.z-start.z)/(finish.z-start.z))
    assert(Math.abs(junction-a.y)<.002,'交汇处水面不连续')
  }
  for(let i=0;i<fields.count;i++){
    fields.getMatrixAt(i,matrix)
    const field=new T.Vector3(0,.5,0).applyMatrix4(matrix)
    const feed=laterals.find(([a])=>field.z>a.z&&field.z-a.z<4.75)
    assert(feed&&feed[1].y>field.y,'田面高过分渠，无法自流灌溉')
  }
  const bars=[]
  const state={detail:true,view:0,motion:true,stage:0,progress:0}
  const last=new Map()
  let clock=0
  // 反复改变流量、口宽及有无工程，跟踪同一支箭头，允许到达出口后从入口重现。
  for(let f=0;f<720;f++){
    const source=Math.floor(f/8)%3,condition=Math.floor(f/24)%3,built=f%120<100
    const dt=steps[f%steps.length],q=discharge(source,condition)
    near(q.outer+q.inner,q.total,'岷江分流')
    near(q.mainOuter+q.canal,q.outer,'外江侧两闸引水')
    near(q.downstream+q.canal+q.intake,q.total,'两处引水与越堰回流')
    scene.frame({...state,source,condition,built},clock+=dt,dt)
    for(const g of gates)assert.equal(g.parent.visible,built)
    const spill=built?arrows.count-46:0
    if(!built)assert.equal(arrows.count,14)
    else assert.equal(spill>0,q.spill>0)
    for(let i=0;i<arrows.count;i++){
      const x=coord(arrows,i,0),z=coord(arrows,i,2),farm=i>=38+spill
      const side=built&&!farm&&i>=28+spill
      const id=farm?'farm'+(i-38-spill):side?'side'+(i-28-spill):i
      const station=farm?x+z:z, period=farm?23.1:side?141:i<14?174:i<28?165:37
      const prev=last.get(id)
      if(prev?.f===f-1){
        const d=advance(prev.station,station,period)
        assert(d>=-1e-5 && d<=dt*16+1e-5,'都江堰箭头跳跃或回退 '+id+' '+d)
        if(dt)assert(d>0)
      }
      last.set(id,{f,station})
    }
  }
  // 固定水情后沿每条轨迹检查真实水面，不能把切换水情导致的水位变化当作逆坡。
  const widths=[]
  let samples=0
  for(let source=0;source<3;source++){
    let previousWidths
    for(const condition of [0,1,2,-1]){
      const built=condition!==-1,s={...state,source,built,condition:built?condition:1}
      const q=discharge(source,s.condition),prior=new Map()
      scene.frame(s,clock,0)
      // 两闸下游必须是连续的湿槽，中间有出水的分隔堤；无工程不能留下孤立支渠。
      for(let z=bridgeZ;z<=119;z+=.5){
        const x=canalX(z)
        assert.equal(sample(x,z).depth>0,built,'沙黑总河有无工程切换不符 '+z)
        if(built){
          const crest=(x+canalHalfWidth(z)+riverEdge(z))*.5
          assert(sample(crest,z).depth<0,'沙黑总河与外江之间的堤岸失效 '+z)
        }
      }
      if(built){
        assert(sample(25,30.1).height>start.y,'取水口低于支渠')
        if(condition===0){
          let dry=0
          for(let z=shoalZ-10;z<=shoalZ+10;z+=.5)for(let x=-17;x<=-5;x+=.5){
            if(sample(x,z).depth<=0)dry++
          }
          bars.push(dry)
          const outer=sample(-17,-12),inner=sample(10,-12)
          assert(inner.depth>outer.depth,'内江主槽应比外江深')
          assert(outer.height-outer.depth>inner.height-inner.depth,'内江河床应低于外江')
        }
        const spans=[19,20,21,22].map(width)
        if(previousWidths)spans.forEach((w,i)=>assert(w>previousWidths[i],'加宽后宝瓶口实测宽度未增加'))
        widths.push(spans[2].toFixed(2))
        previousWidths=spans
        assert(sample(21,17).height>sample(21,24).height,'宝瓶口水面逆坡')
        assert.equal(weirHead.value>.355,q.spill>0,'越堰流量与可见堰顶不符')
      }
      for(let f=0;f<180;f++){
        scene.frame(s,clock+=.05,.05)
        for(const mesh of [arrows,strokes,sand]){
          samples+=mesh.count
          const prev=prior.get(mesh)??[]
          for(let i=0;i<mesh.count;i++){
            const x=coord(mesh,i,0),y=coord(mesh,i,1),z=coord(mesh,i,2)
            const {height,depth}=sample(x,z)
            const farm=built&&mesh===arrows&&i>=mesh.count-8
            const lift=farm?.118:mesh===arrows?.31:mesh===strokes?.075:.17
            if(!(depth>0&&Math.abs(y-lift-height)<.02))assert.fail('穿岸或悬空 '+[source,condition,x,y,z,height,depth])
            if(built&&mesh===arrows){
              if(x<gateRight&&x>=gateLeft&&Math.abs(z-gateZ)<1.5){
                const pitch=(gateRight-gateLeft)/gateCount
                assert(Math.abs((x-gateLeft)%pitch-pitch/2)<.42,'箭头穿过外江闸墩')
              }
              if(x<gateLeft&&x>=branchEndX&&Math.abs(z-(branchEndZ+gateZ)/2)<2.2){
                assert(Math.abs(x-(branchEndX+gateLeft)/2)>.95,'箭头穿过沙黑总河闸墩')
              }
            }
            const before=prev[i]
            if(before){
              const dx=x-before.x,dz=z-before.z
              const wrap=farm?dx+dz< -22:dz< -34
              if(!wrap){
                // 0.5 格距的三角水面允许局部插值误差。粒子自身直接按轨迹原高程检查。
                if(y>before.y+.0001 || height>before.height+.001)assert.fail('局部逆坡 '+[source,condition,x,z,before.height,height])
                if(Math.hypot(dx,dz)>1.6 || (farm?dx+dz:dz)<=0)assert.fail('跳跃或回流 '+[source,condition,x,z,dx,dz])
                // 锥形箭头沿局部 +Y，长条水纹沿局部 +Z。位移还要与贴图朝向同向。
                if(mesh!==sand){
                  const m=mesh.instanceMatrix.array,k=16*i+(mesh===arrows?4:8)
                  if(dx*m[k]+dz*m[k+2]< -1e-5)assert.fail('指向与位移相反 '+[source,condition,x,z,dx,dz])
                }
              }
            }
            prev[i]={x,y,z,height}
          }
          prior.set(mesh,prev)
        }
      }
    }
  }
  assert(bars[0]>bars[1]&&bars[1]>0&&bars[2]===0,'江心滩出露范围应随水位升高缩小，丰水淹没')
  assert(discharge(0,1).share>discharge(2,1).share&&discharge(0,1).inner<discharge(2,1).inner)
  assert(discharge(2,0).spill>discharge(2,1).spill&&discharge(2,1).spill>discharge(2,2).spill)
  assert.equal(discharge(0,2).intake,discharge(0,1).intake,'来水不足，加宽不能凭空增加进水量')
  console.log('都江堰江心滩出露采样数',bars,'支渠及田间分渠',canal.length,'田块',fields.count)
  console.log('都江堰湿区与流向取样',samples,'点。宝瓶口相对湿槽宽度（枯、平、丰水各三档）',widths.join(' '))
}

function checkKarez(){
  const root=new T.Group(),update=waterways(root,new T.Group()),meshes=[]
  root.traverse(obj=>{if(obj.isInstancedMesh&&[9,6,74].includes(obj.count))meshes.push(obj)})
  assert.equal(meshes.length,3)
  const uniforms=root.children.find(obj=>obj.material?.uniforms?.travel).material.uniforms
  // 示踪水珠从集水点沿暗渠、明渠到涝坝。水位低于渠底时应停在地下。
  for(let source=0;source<3;source++)for(let condition=0;condition<3;condition++){
    const state={source,condition},wet=supply(source,condition).water>0
    let last=journeyPoint(state,.4)
    for(let i=401;i<=1000;i++){
      const at=journeyPoint(state,i/1000)
      if(wet)assert(at[0]>last[0]&&at[1]<=last[1]+1e-6,'水珠逆坡或倒退')
      else assert.deepEqual(at,last,'缺水时仍出流')
      last=at
    }
  }
  const last=new Map()
  let clock=180
  for(let f=0;f<600;f++){
    const dt=steps[f%steps.length],motion=f%17!==0
    const source=Math.floor(f/6)%3,condition=Math.floor(f/18)%3
    const {water,head}=supply(source,condition),length=collectionLength(head)
    const built=f%29!==0,excavation=f%4===1?.97:f%13===0?.55:1
    const wet=built && excavation>.8 && water>0
    const before=uniforms.travel.value
    if(motion)clock+=dt
    update({source,condition,built,excavation,motion,detail:true},clock,1,dt)
    const distance=motion&&wet?dt*(2.35+.047*water):0
    near(uniforms.travel.value-before,distance,'坎儿井水纹')
    for(let i=0;i<seepageCount(length);i++){
      const x=seepageX(length,i,1)
      assert(x>=-36 && x<=-36+length+1e-6)
      assert(bed(x+1,condition)<bed(x,condition))
    }
    for(const mesh of meshes){
      assert.equal(mesh.parent.visible,wet)
      if(!wet)continue
      const prev=last.get(mesh),period=mesh.count===9?60:44
      const positions=Array.from({length:mesh.count},(_,i)=>coord(mesh,i,0))
      if(prev)positions.forEach((x,i)=>near(advance(prev[i],x,period),distance,'坎儿井箭头或浮光'))
      last.set(mesh,positions)
    }
  }
}

function checkGorges(){
  const root=new T.Group(),ship=locks(root),grains=sediment(root),river=landscape(root),spill=dam(root)
  const uniforms=name=>root.getObjectByName(name).material.uniforms
  const lock=uniforms('双线船闸与引航道水面'),main=uniforms('长江干流与引航道'),jet=uniforms('深孔挑流')
  const section=uniforms('河床纵剖 · 原床虚线、沉积层、含沙水体')
  const sand=root.getObjectByName('粗砂、悬移质及起动的床沙')
  const boat=root.getObjectByName('过闸集装箱船'),pipe=uniforms('管内水流')
  for(const p of [0,.2,.4,.6,.8,1]){
    grains(p,true,1,0,0)
    for(const {name,at} of sedimentLabels(p,true,1)){
      if(!/颗粒|上游来沙/.test(name))continue
      const nearPin=Array.from({length:1050},(_,i)=>i).some(i=>
        Math.abs(coord(sand,i,0)-at[0])<2&&sand.instanceMatrix.array[16*i+10]>.01)
      assert(nearPin,name+'的标注处未见泥沙，进度 '+p)
    }
  }
  for(const descending of [false,true]){
    ship(0,13,1.7,descending,0)
    for(let i=1;i<=1000;i++){
      const {z,y}=boat.position,sign=descending?1:-1
      ship(i/1000,13,1.7,descending,0)
      assert(sign*(boat.position.z-z)>=0 && sign*(boat.position.y-y)<=0,'船只行进和升降方向')
    }
  }
  let clock=213,previous
  for(let f=0;f<360;f++){
    const p=f<120?f/120:f<240?2-f/120:((f*67)%100)/100
    const built=Math.floor(f/60)%2===0,dt=steps[f%steps.length]
    clock+=dt
    const oldMain=main.upperTime.value,oldSection=section.upperTravel.value
    ship(p,13,1.7,f%11<5,clock)
    river(9+4*p,1.7,built,clock,1.7,dt)
    const previousPipe=pipe.elapsed.value
    spill(9+4*p,1.7,p,p,clock,true)
    if(f)near(pipe.elapsed.value-previousPipe,p>.001?dt*(.37+.63*p):0,'压力管道停机与流量调节')
    grains(p,built,.5+.8*p,clock,dt)
    near(main.upperTime.value-oldMain,dt*(built?.34:1),'长江干流')
    near(section.upperTravel.value-oldSection,dt*(built?.82:2.24),'冲淤剖面')
    near(lock.movement.value.x,clock,'船闸水纹')
    near(jet.time.value,clock,'泄洪时钟')
    if(previous){
      for(let i=0;i<Math.min(sand.count,previous.length);i++){
        const dx=advance(previous[i],coord(sand,i,0),i<1050?108:20)
        assert(dx>=-1e-5&&dx<=dt*11+1e-5,'三峡泥沙回退或跳跃 '+i+' '+dx)
        if(dt)assert(dx>0)
      }
    }
    previous=Array.from({length:sand.count},(_,i)=>coord(sand,i,0))
  }
  ship(.4,13,1.7,true,clock)
  ship(.4,13,1.7,true,clock+.05)
  near(lock.movement.value.x,clock+.05,'暂停船位后水纹仍须前进')
}

checkDiversion()
checkKarez()
checkGorges()
console.log('水流回归通过。都江堰切换 720 帧、固定水情 2160 帧、坎儿井 600 帧、三峡 360 帧。')
