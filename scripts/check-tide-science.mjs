// node scripts/check-tide-science.mjs
// 两课都是定性实验。约束的是过程方向、读数和课堂示意量，不用来预测实测潮位。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'
const bundle=buildSync({
  alias:{'@':fileURLToPath(new URL('../src/',import.meta.url))},
  stdin:{
    resolveDir:fileURLToPath(new URL('../src/views/',import.meta.url)),
    contents:`
      export * as salt from './yangtze-salt-tide/model'
      export * as bore from './qiantang-bore/model'
      export * as coast from './qiantang-bore/coast'
      export {reach as boreScene} from './qiantang-bore/scene'
      export {reach as saltScene} from './yangtze-salt-tide/scene'
    `
  },
  platform:'node',format:'esm',bundle:true,write:false
})
const {salt,bore,coast,boreScene,saltScene}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

const near=(a,b,label)=>assert(Math.abs(a-b)<1e-7,label+' '+a+' / '+b)
const three=[0,1,2]
let tideSteps=0,budgets=0,boreSteps=0,markChecks=0
const schedules=Array.from({length:16},(_,mask)=>
  Object.freeze(Array.from({length:4},(_,i)=>!!(mask&(1<<i)))))
const plans=[['auto',schedules[0]],['closed',schedules[0]],['open',schedules[0]],
  ...schedules.map(s=>['manual',s])]

// 正方向朝海。涨潮盛时潮流指向上游，落潮盛时顺江向海。
// 转流和高低潮不必同时出现，只检查峰段和整个周期的净输水方向。
for(const runoff of three)for(const tide of three)for(const wind of three){
  const o=Object.freeze({runoff,tide,wind})
  const low=salt.tideAt(o,0),high=salt.tideAt(o,.5)
  assert(salt.tideAt(o,.25).current<0&&salt.tideAt(o,.75).current>0,'涨落潮流向')
  assert(high.front<low.front&&high.y>low.y,'高潮时咸水向陆推进')
  let previous=low,net=0
  for(let i=0;i<=1000;i++){
    const v=salt.tideAt(o,i/1000)
    const sign=i<=500?1:-1
    assert(sign*(v.y-previous.y)>=0&&sign*(v.front-previous.front)<=0,'水位和盐度分界移动方向')
    near(salt.indexAt(v,v.front),50,'表层分界')
    near(salt.indexAt(v,v.front-v.wedge,1),50,'底层分界')
    assert(v.wedge>0&&v.y>=-.48&&v.y<=.48,'剖面方向或堤岸水位超界')
    let upstream=-1
    for(const x of salt.stations){
      const top=salt.indexAt(v,x),bottom=salt.indexAt(v,x,1)
      assert(top>upstream&&bottom>top&&bottom<=100,'上游、下游或表底层梯度颠倒')
      assert.equal(salt.indexLabel(top)<50,top<50,'监测点取整改变了判定')
      upstream=top
    }
    previous=v
    net+=v.current
    tideSteps++
  }
  near(previous.y,low.y,'再低潮水位')
  near(previous.front,low.front,'再低潮分界')
  assert(net>0,'完整潮周期的净流应向海')
  if(runoff>0)assert(high.front>salt.tideAt({...o,runoff:runoff-1},.5).front,'增大来水应压退咸潮')
  if(tide>0){
    const weak={...o,tide:tide-1}
    const a=salt.tideAt(weak,0),b=salt.tideAt(weak,.5)
    // 往复位移和最远入侵位置是两个量。不能把大潮往复增强等同于一定上溯更远。
    assert(low.front-high.front>a.front-b.front&&high.wedge<b.wedge,'潮差增加时往复增强、表底差异减小')
  }
  if(wind>0)assert(high.front<salt.tideAt({...o,wind:wind-1},.5).front,'向岸风增强时的上溯方向')

  // 人工时段的交界前、交界处、交界后都取样。用全关、全开结果交叉验证人工排班。
  const auto=salt.sample(o,1,'auto',[]),closed=salt.sample(o,1,'closed',[]),forced=salt.sample(o,1,'open',[])
  near(closed.stock,0,'全程关闸耗尽可用库水')
  near(closed.short,22,'初始可用量 56，整周期需求 78')
  near(closed.taken,0,'全关取水量')
  near(forced.taken,auto.taken,'超限请求应被拦截')
  assert.deepEqual(salt.sample(o,1,'manual',schedules[0]),closed,'人工全关')
  assert.deepEqual(salt.sample(o,1,'manual',schedules[15]),forced,'人工全开')
  for(const [plan,schedule] of plans){
    const run=p=>salt.sample(o,p,plan,schedule)
    const final=run(1)
    let prev=run(0)
    for(const tick of [0,1,125,249,250,251,375,499,500,501,625,749,750,751,875,999,1000]){
      const p=tick/1000,v=run(p)
      near(v.salt,salt.indexAt(v,salt.intake),'闸外监测值')
      assert.equal(v.clean,v.salt<50,'闸外取水界限')
      const requested=plan==='manual'?schedule[Math.min(3,Math.floor(p*4))]:
        plan==='open'||(plan==='auto'&&v.clean)
      assert.equal(v.open,requested&&v.clean,'开闸状态')
      assert.equal(v.blocked,requested&&!v.clean,'拦截超限请求')
      assert(v.taken>=prev.taken&&v.short>=prev.short&&v.unsafe>=prev.unsafe,'累计读数倒退')
      assert(v.stock>=0&&v.stock<=100&&v.unsafe<=tick,'库水或风险超界')
      assert(v.taken<=tick*.136+1e-7&&v.short<=tick*.078+1e-7,'取水能力或需水上限')
      near(56+v.taken,v.stock+78*p-v.short,'初始库水与入库量之和应等于末库水与已供应量之和')
      if(plan==='auto'||plan==='closed')assert.equal(v.unsafe,0,'自动调度或全关仍产生超限请求')
      prev=v
      budgets++
    }
    assert(final.short+1e-7>=auto.short&&final.stock<=auto.stock+1e-7,'人工方案超出可获取的淡水量')
    assert.deepEqual(run(1),final,'回拖后同一方案重播')
  }
}
// 设分界恰好经过取水口，检验等号归属，避免只测阈值两端。
const boundary=salt.sample({runoff:.5,tide:1,wind:2.5/13},.5,'open',[])
near(boundary.salt,50,'临界值')
assert(!boundary.open&&boundary.blocked,'到达警戒线应停止取水')
const normal=salt.defaults()
const natural=salt.sample(normal,1,'auto',[])
assert(natural.taken>0&&salt.sample(normal,1,'open',[]).unsafe>0,'默认场景应同时存在取淡和避咸窗口')
// 偏枯、小潮且偏北风较强时，本模型可出现整个周期都没有可取淡窗口的情况。
// 即使每段都请求取水，超限时也应停取，供水缺口不能归为排班失误。
const extreme={runoff:0,tide:0,wind:2}
const blocked=salt.sample(extreme,1,'manual',schedules[15])
assert.equal(blocked.unsafe,1000,'全周期请求都应被拦截')
near(blocked.taken,0,'全周期超限时仍取水')
near(blocked.short,salt.sample(extreme,1,'auto',[]).short,'无窗口时强行请求不应减少缺水')
const full=salt.sample({runoff:2,tide:2,wind:0},1,'auto',[])
near(full.stock,100,'丰水时应能蓄满')
near(full.short,0,'满库后仍需维持正常供应')

// 标记是同一潮波上的两个相位。用标记处的局地潮幅核对水位，不能代入波心潮幅。
// 三次平滑函数在 1/3、2/3 处的值分别为 7/27 和 20/27。
function checkMark(v,x,phase,fraction){
  const {base,range,spread}=bore.profile(v,x)
  const height=bore.surface(v,x)
  assert(Math.abs((v.progress-x)/spread-phase)<1e-5,'相位标记偏离所在河段的波面')
  assert(Math.abs((height-base)/range-fraction)<1e-5,'标记水位与纵剖面涨幅不符')
  markChecks++
  return height
}
function spacing(v){
  const {rear,lead}=bore.waveMarks(v)
  return lead-rear
}

// 钱塘江的沿程坐标与长江不同，朝上游增大。逐站追踪半潮幅到达的先后，
// 不把进度误作等间隔的真实时间，也不要求有涌潮时河水整体倒流。
for(const mouth of three)for(const depth of three)for(const tide of three){
  const o=Object.freeze({mouth,depth,tide})
  const initial=bore.sample(o,0),final=bore.sample(o,1)
  const start=bore.gauges.map(x=>bore.surface(initial,x))
  const end=bore.gauges.map(x=>bore.surface(final,x))
  const last=start.slice(),arrival=start.map(()=>-1)
  const record=bore.sample(o,.75)
  let previous=initial
  let priorMarks
  for(let i=0;i<=1000;i++){
    const p=i/1000,v=bore.sample(o,p)
    const width=bore.halfWidth(o,p),bottom=bore.bed(o,p)
    assert(width>0&&width<=bore.halfWidth(o,previous.progress),'河口宽度变化')
    assert(bottom<0&&bore.surface(v,p)>bottom,'剖面水面与河床相交')
    assert(v.stage>=previous.stage&&v.stage<bore.stages.length,'进度阶段倒退或越界')
    assert(v.strength>=0&&v.strength<=100&&v.level>=0,'涌潮强度越界')
    // 在演示首尾允许相位标记超过进度边界，防止其中一个标记被夹在端点不动。
    const marks=bore.waveMarks(v)
    const {rear,lead}=marks
    assert(rear<p&&p<lead,'波后、波心和波前的位置顺序错误')
    assert(checkMark(v,rear,1/3,20/27)>checkMark(v,lead,-1/3,7/27),'后部水位应高于前部')
    if(priorMarks){
      assert(rear>priorMarks.rear&&lead>priorMarks.lead,'潮波上溯时相位标记停滞或倒退')
      if(mouth===2&&depth===1&&tide===2&&p>=.35&&p<=.68){
        assert(lead-rear<priorMarks.lead-priorMarks.rear,'默认沙坎浅化段后部未追近前部')
      }
    }
    priorMarks=marks
    // 讲解使用面板的一位小数。用数值四舍五入独立核验 25.95 到 26.0 的边界。
    assert.equal(v.formed,Math.round(v.strength*10)>=260,'潮头判读与显示的一位小数不一致')
    if(v.formed){
      const behind=bore.surface(v,p-.014),ahead=bore.surface(v,p+.014)
      assert(behind>ahead,'潮头后方应高于前方')
      near(v.level,behind-ahead,'两侧剖面落差')
    }
    for(const [j,x] of bore.gauges.entries()){
      const h=bore.surface(v,x)
      assert(h>=last[j]&&h>bore.bed(o,x),'涨潮时同一测站水位回落或低于河床')
      if(arrival[j]<0&&h>=(start[j]+end[j])/2)arrival[j]=i
      last[j]=h
    }
    previous=v
    boreSteps++
  }
  assert(arrival[0]>0&&arrival[0]<arrival[1]&&arrival[1]<arrival[2],'各站半潮幅先后次序')
  assert.deepEqual(bore.sample(o,.75),record,'潮头倒拖与重播')
  assert(!initial.formed,'外海起点提前出现涌潮')
  assert(bore.bed(o,.75)>bore.bed(o,0),'沙坎河床应高于湾口河床')
  if(!mouth)near(bore.halfWidth(o,0),bore.halfWidth(o,.75),'等宽对照')
  // 在同一典型河段只改一个条件，比较潮头强度。上溯全过程不要求单调增强。
  const at=change=>bore.sample({...o,...change},.75).strength
  if(mouth)assert(record.strength>at({mouth:mouth-1}),'收窄增强潮头')
  if(depth)assert(record.strength<at({depth:depth-1}),'水深增加应减弱陡化')
  if(tide){
    assert(record.strength>at({tide:tide-1}),'增强来潮应增大潮头强度')
    assert(spacing(record)<spacing(bore.sample({...o,tide:tide-1},.75)),'丙站同河道弱潮的相位间距应大于强潮')
  }
}
const strong={mouth:2,depth:0,tide:2}
assert(bore.sample(strong,.75).formed&&!bore.sample({mouth:0,depth:2,tide:0},.75).formed,'强弱极值判读')
assert(bore.sample(strong,1).strength<bore.sample(strong,.75).strength,'典型强涌潮过峰后沿程衰减')
console.log('长江口咸潮与钱塘江涌潮检查通过',{tideSteps,budgets,boreSteps,markChecks})

// 直接读取 Three 网格，避免只查公式而漏掉异步换型后停留在旧位置的滩地和浮标。
function checkBoreGeometry(){
  let state=bore.sample({mouth:2,depth:1,tide:2},.5)
  const scene=boreScene(()=>state)
  const get=name=>{const x=scene.root.getObjectByName(name);assert(x,name);return x}
  const wave=get('涨潮波面、径流与潮后碎浪')
  let samples=0
  for(const mouth of [2,1,0,2])for(const depth of [1,0,2,1]){
    state=bore.sample({mouth,depth,tide:2},.75)
    scene.frame({detail:true},0,0)
    const shore=get('杭州湾两岸滩地与远山').geometry.getAttribute('position')
    for(let k=0;k<shore.count;k++){
      const x=shore.getX(k),z=shore.getZ(k)
      if(Math.abs(x)>125||shore.getY(k)>0)continue
      assert(Math.abs(shore.getY(k)-coast.ground(state,x,z))<.001,'水下岸坡未跟随沙坎段水深变化 '+[mouth,depth,x,z])
      samples++
    }
    const grid=wave.geometry.getAttribute('position'),shape=wave.geometry.getAttribute('channel')
    for(let k=0;k<grid.count;k+=49){
      const x=grid.getX(k),t=coast.station(x)
      assert(Math.abs(shape.getW(k)+bore.bed(state,t))<1e-5)
      assert(Math.abs(grid.getZ(k)-coast.shore(state,x,-1,4.2))<1e-4)
    }
    for(const [j,x] of bore.gauges.entries()){
      const float=get('观测点 '+(j+1)+' 水位浮标')
      near(float.position.y,bore.surface(state,x)+.12,'浮标高度')
      near(float.position.z,coast.shore(state,coast.east(x),-1,-8),'观测点离岸距离')
    }
  }
  assert(samples>1000)
  return samples
}

function checkSaltGeometry(){
  const o=salt.defaults()
  let v=salt.sample(o,0,'auto',[])
  const scene=saltScene(()=>v,()=>false)
  const get=name=>{const x=scene.root.getObjectByName(name);assert(x,name);return x}
  const gate=get('上游取水闸门'),water=get('青草沙可用库水水面'),arrows=get('入库和输水方向')
  let samples=0
  for(const [plan,schedule] of plans)for(const tick of [0,125,499,500,751,999,1000,500,0]){
    v=salt.sample(o,tick/1000,plan,schedule)
    scene.frame({detail:true,motion:false},0,0)
    near(gate.position.y,Number(v.open)*1.43,'停取闸门位置')
    near(water.position.y,.55+.009*v.stock,'库水高程')
    assert.equal(arrows.count,9*Number(v.open)+3*Number(v.stock>0))
    assert.equal(water.material.uniforms.intake.value,Number(v.open))
    assert.equal(water.material.uniforms.supply.value,Number(v.stock>0))
    samples++
  }
  return samples
}
console.log('岸坡水下采样点和取水闸状态',checkBoreGeometry(),checkSaltGeometry())
