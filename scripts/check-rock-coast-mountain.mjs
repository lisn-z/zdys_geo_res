// node scripts/check-rock-coast-mountain.mjs
// 在真实网格和实例矩阵上复核水纹、输沙方向与剖面分带。浏览器交互另测。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const src=fileURLToPath(new URL('../src/',import.meta.url))
const result=await build({
  stdin:{resolveDir:src,contents:`
    export {Group} from 'three'
    export {createSurface,riverY,weatherDelivery} from './views/rock-cycle/surface'
    export {buildPath,explain,missions} from './views/rock-cycle/cycle'
    export {model,options} from './views/coastal-engineering/model'
    export {sandDrift} from './views/coastal-engineering/beach'
    export {initial,profile,peaks,latitudes,locate} from './views/mountain-zonation/belts'
    export {buildMountain} from './views/mountain-zonation/mountain'
  `},
  // 仅跳过依赖浏览器 canvas 的树冠贴图和树木实例。地形、测点、湖面使用原模型。
  plugins:[{name:'mountain-without-foliage',setup(b){
    b.onLoad({filter:/mountain-zonation[\\/]forest\.ts$/},()=>({contents:'export const plantForest=()=>null'}))
  }}],
  alias:{'@':src},platform:'node',format:'esm',bundle:true,write:false,
})
const {Group,createSurface,riverY,weatherDelivery,buildPath,explain,missions,model,options,sandDrift,initial,profile,peaks,latitudes,locate,buildMountain}=
  await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))

function river(){
  const paths=[['expose','weather','bury'],['erupt','metamorph'],['metamorph']]
  for(const [i,task] of missions.entries()){
    assert.equal(buildPath(task.start,paths[i]).at(-1).to.kind,task.goal)
  }
  for(const step of [buildPath('basalt',['weather'])[0],buildPath('amphibolite',['expose','weather'])[1]]){
    assert.match(explain(step,1)[1],/贫石英/,'贫石英原岩应说明其他物源')
  }
  const root=new Group()
  createSurface(root)
  const mesh=root.children.find(o=>o.material?.uniforms?.stream?.value===1)
  const {position,channel}=mesh.geometry.attributes
  assert(channel,'河流缺少顺流取样坐标')
  const columns=position.count/11
  for(let i=1;i<position.count;i++){
    if(i%columns===0)continue
    assert(channel.getX(i)>channel.getX(i-1),'水纹沿程坐标倒退')
    assert(position.getY(i)<=position.getY(i-1),'河面逆坡')
    if(i>=columns)assert.equal(channel.getX(i),channel.getX(i%columns),'横断面相位错位')
  }
  for(const volcano of [false,true]){
    let last=weatherDelivery(volcano,0)
    for(let i=1;i<=1000;i++){
      const next=weatherDelivery(volcano,i/1000)
      assert(next[0]>last[0]&&next[1]<=last[1],'碎屑逆流')
      assert(Math.abs(next[1]-riverY(next[0])-.13)<1e-6,'碎屑脱离河面')
      last=next
    }
  }
  return columns
}

function coast(){
  const root=new Group(),update=sandDrift(root),config=options()
  const mesh=root.children[0]
  let t=560,count=0
  update(config,model(config,0),t,true)
  const line=()=>Array.from({length:mesh.count},(_,i)=>mesh.instanceMatrix.array[16*i+12])
  let previous=line()
  // 演示一段时间后反复调浪强、转波向、停住动画、倒拖丁坝施工进度。
  for(const direction of [1,0,-1,1])for(const energy of [2,0,1]){
    Object.assign(config,{direction,energy})
    for(const p of [.12,.2,.26,.31,.9,.22,.17,0])for(const dt of [0,.04]){
      t+=dt
      update(config,model(config,p),t,true)
      const current=line()
      assert.equal(current.length,previous.length)
      current.forEach((x,i)=>{
        let dx=x-previous[i]
        dx-=110*Math.round(dx/110) // 沿岸计算域两端循环
        if(!dt||!direction)assert.equal(dx,0,'停播或正入射时发生沿岸位移')
        else assert(dx*direction>0&&Math.abs(dx)<.24,'输沙方向错误或粒子跳变')
        count++
      })
      previous=current
    }
  }
  for(const direction of [1,-1]){
    const m=model({...options(),direction},1)
    assert(m.displacement(-8*direction)>0&&m.displacement(8*direction)<0,'丁坝来沙侧应堆积')
  }
  for(const scheme of ['offshore','feed']){
    const s={...options(),direction:0,scheme},m=model(s,1)
    assert(m.displacement(0)>0)
    if(scheme==='feed')assert(model(s,.36).displacement(0)>m.displacement(0),'补沙结束后原沙体应摊开')
    update(s,m,t,true)
    const before=line()
    update(s,m,t+=.04,true)
    const after=line()
    for(let i=0;i<Math.floor(mesh.count/4)*2;i+=2){
      assert.equal(after[i],-after[i+1],'正入射时局地搬运应左右对称')
      const dx=Math.abs(after[i])-Math.abs(before[i])
      if(Math.abs(dx)<1)assert(scheme==='feed'?dx>0:dx<0,'堤后汇沙或补沙扩散方向不符')
    }
    for(const direction of [-1,0,1])for(const size of [0,1,2])for(const energy of [0,1,2]){
      const state={...s,direction,size,energy}
      const area=p=>{
        const f=model(state,p).displacement
        let sum=0
        for(let x=-220;x<=220;x+=.5)sum+=f(x)*.5
        return sum
      }
      const target=scheme==='feed'?area(.36):0
      assert(Math.abs(area(1)-target)<1e-5,'背景来沙平衡时平面净面积变化不符')
    }
  }
  return count
}

function mountain(){
  const settings=[initial(),{...initial(),side:-1},{...initial(),kind:'bai'}]
  for(const side of [1,-1])for(const peak of peaks)for(const latitude of latitudes){
    settings.push({kind:'lab',side,peak,latitude})
  }
  let bands=0
  for(const s of settings){
    const p=profile(s)
    let top=p.foot
    for(const b of p.bands){
      assert.equal(b.low,top)
      assert.equal(locate(p,b.low),b)
      assert(b.high>b.low)
      top=b.high;bands++
    }
    assert.equal(top,p.top)
    assert.equal(locate(p,p.top),p.bands.at(-1))
  }
  assert.equal(locate(profile(settings[0]),2400).cover,'conifer')
  assert.equal(locate(profile(settings[1]),2400).cover,'steppe')
  assert.equal(locate(profile(settings[2]),900).name,'寒温带针阔混交林带')
  assert.equal(profile({...initial(),kind:'lab',peak:3600}).snow,null)
  const bai=buildMountain(settings[2]),north=profile(settings[2])
  assert(Math.abs(bai.altitude(bai.lake)-2189.1)<.01,'长白山天池水面海拔偏离')
  for(let i=0;i<360;i++){
    const a=i*Math.PI/180
    assert(bai.ground(14.5*Math.sin(a),14.5*Math.cos(a))>bai.lake,'天池水面越过火山口')
  }
  for(let a=north.foot;a<=north.top;a++){
    const pt=bai.station(north,a)
    assert(pt.z>=0&&Math.abs(bai.altitude(pt.y)-a)<.1,'长白山北坡测点海拔不符')
  }
  return {profiles:settings.length,bands}
}

console.log({riverColumns:river(),sedimentChecks:coast(),...mountain()})
