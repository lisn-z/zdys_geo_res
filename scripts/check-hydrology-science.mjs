// node scripts/check-hydrology-science.mjs
// 直接读取课件公式和地形。水量按各课自己的示意单位校验。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

const result=buildSync({
  stdin:{
    resolveDir:fileURLToPath(new URL('../src/views/',import.meta.url)),
    contents:`
      export {baseline,hydrograph,visual,sources} from './river-recharge/model'
      export {waterY,lakeY} from './river-recharge/terrain'
      export {sample,defaults,titles,reading} from './river-ice-jam/model'
      export {surface,stations,floodX,floodZ,bedWater,ground,threshold,channelX,initialX,axisX,width} from './river-ice-jam/terrain'
      export {balance} from './south-north-water/model'
      export {level} from './south-north-water/middle-land'
      export {high,stations as pumps} from './south-north-water/east-land'
    `
  },
  platform:'node',format:'esm',bundle:true,write:false
})
const {baseline,hydrograph,visual,sources,waterY,lakeY,sample,defaults,titles,reading,surface,stations,floodX,floodZ,bedWater,ground,threshold,
  channelX,initialX,axisX,width,
  balance,level,high,pumps}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
const near=(a,b)=>assert(Math.abs(a-b)<1e-7,'数值不符 '+a+' / '+b)
let months=0,iceSteps=0,transfers=0
for(let temp=-4;temp<=4;temp++)for(let precip=40;precip<=160;precip+=5)for(let mask=0;mask<32;mask++){
  const settings=baseline()
  sources.forEach((key,i)=>settings.active[key]=Boolean(mask&(1<<i)))
  const year=hydrograph({...settings,temp,precip})
  let prior=year.at(-1)
  for(const s of year){
    near(s.flow,s.rain+s.snow+s.ice+s.ground+s.lake)
    near(prior.volume-s.volume,s.lake)
    assert(s.flow>=0&&s.volume>=0)
    const v=visual(s,'all',true)
    if(v.lake){
      const head=lakeY(v.storage,v.discharge,v.lake)-waterY(12,v.discharge)
      assert(head*v.lake>0,'河湖水位差与交换方向不一致')
    }
    prior=s
    months++
  }
}
const year=hydrograph(baseline())
assert(year[3].snow>Math.max(year[3].ground,year[3].ice,year[3].rain))
assert(year[6].lake<0&&year[9].lake>0&&year[0].ground>0&&year[0].rain===0&&year[0].ice===0)

// 场景转向不改变局部坐标。采样轴从下游排到上游，两种流向都要求沿程水面不爬坡。
const iceDefault=defaults(),bar=ground(floodX,floodZ),normal=bedWater(floodZ)
near(bar-normal,threshold)
// 先在渲染所用的横断面上核实单变量对照。展宽不移动弯道轴线，改直时保留宽弯的宽度。
for(const z of stations){
  const x=axisX(z,'narrow'),w=width(z)
  near(axisX(z,'wide'),x)
  const span=channel=>channelX(x+w,z,channel)-channelX(x-w,z,channel)
  near(span('wide'),span('straight'))
  if(z===0)assert(span('wide')>span('narrow'),'卡冰处未展宽')
  for(const channel of ['narrow','wide','straight']){
    for(const u of [-2,-1,-.5,0,.5,1,2]){
      const source=x+w*u
      near(initialX(channelX(source,z,channel),z,channel),source)
    }
    if(z===floodZ)near(channelX(floodX,z,channel),floodX)
  }
}
const bend=channel=>Math.abs(axisX(-30,channel)-2*axisX(-15,channel)+axisX(0,channel))
assert(bend('straight')<bend('wide'),'顺直河段仍与原河弯同样弯曲')
function checkSlope(v){
  let prev=-Infinity
  for(const z of stations){
    const h=surface(z,v)
    if(!(h>=prev-1e-7))assert.fail('壅水段出现逆坡 '+[v.season,v.direction,v.progress,z])
    prev=h
  }
}
let iceCases=0,floodChanges=0
const grades=[0,1,2]
function checkIce(c){
  const opening=c.season==='open',trend=opening?1:-1,north=c.direction==='north'?1:-1
  const steps=titles(c)
  assert.equal(steps.length,5)
  // 原有 36 组条件每一刻都查整条河的水面坡度。新增条件查中点、峰顶及漫滩临界点。
  const original=c.winterIce&&c.direction===iceDefault.direction&&c.channel===iceDefault.channel&&
    c.thickness===iceDefault.thickness&&c.iceLoad===iceDefault.iceLoad
  const initial=sample(c,0),mid=sample(c,.5)
  const latDiff=north*(mid.downLat-mid.upLat),tempDiff=north*(mid.upTemp-mid.downTemp)
  assert(latDiff>0&&tempDiff>0,'北半球示意中高纬一端应偏冷')
  if(c.delay){
    const similar=sample({...c,delay:false},.5)
    assert(latDiff>Math.abs(similar.downLat-similar.upLat)&&tempDiff>Math.abs(similar.upTemp-similar.downTemp),
      '纬差增大应拉开两端的气温')
    if(c.winterIce)assert(north*(mid.downIce-mid.upIce)>0,'较冷河段应先封冻、后解冻')
  }
  let last=initial,peak=initial
  for(let i=0;i<=1000;i++){
    const v=sample(c,i/1000)
    if(!(v.upIce>=0&&v.upIce<=1&&v.downIce>=0&&v.downIce<=1&&
      v.drift>=0&&v.drift<=1&&v.jam>=0&&v.jam<=1&&v.level>=0&&v.level<=3.58+1e-8)){
      assert.fail('冰情或水位超界 '+JSON.stringify(v))
    }
    assert(v.upLat===mid.upLat&&v.downLat===mid.downLat,'站点纬度随进度漂移')
    assert(trend*(v.upTemp-last.upTemp)>=-1e-8&&trend*(v.downTemp-last.downTemp)>=-1e-8,'两端气温与季节相悖')
    assert(trend*(last.upIce-v.upIce)>=-1e-8&&trend*(last.downIce-v.downIce)>=-1e-8,'冰盖变化与季节相悖')
    assert(north*(v.upTemp-v.downTemp)>=-1e-8&&north*(v.downIce-v.upIce)>=-1e-8,'流向与冷暖、封开河顺序不符')
    if(!c.winterIce){
      assert(v.upTemp>0&&v.downTemp>0,'无结冰期情景应始终高于冰点')
      assert(v.upIce===0&&v.downIce===0&&v.drift===0,'无结冰期仍生成冰盖或流冰')
    }
    if(!c.winterIce||!c.delay||north<0){
      assert(v.release===v.inflow&&v.storage===0&&v.gateOpen===0&&v.retained===0,'低风险对照情景误启动防凌调度')
    }
    if(!v.upIce&&!v.downIce)assert(v.drift===0&&v.jam===0&&v.level===0,'无冰时仍有流冰或壅水')
    const water=surface(floodZ,v)
    assert(Math.abs(water-normal-v.level)<1e-7,'上游水尺与模型读数不符')
    assert.equal(v.flooded,water>=bar,'实际水面与标杆处淹没状态不符')
    const crossing=v.flooded!==last.flooded
    if(crossing)floodChanges++
    if(original||crossing||i===500)checkSlope(v)
    if(i%250===0){
      const text=reading(v)
      assert.equal(v.stage,i/250,'滑块与阶段错位')
      assert([steps[v.stage],...text].every(t=>t&&!/undefined|NaN/.test(t)),'阶段或讲解缺失')
    }
    if(v.level>peak.level)peak=v
    last=v
    iceSteps++
  }
  checkSlope(peak)
  assert(trend*(last.upTemp-initial.upTemp)>0&&trend*(last.downTemp-initial.downTemp)>0,'温度没有随进度变化')
  assert.equal(initial.upIce+initial.downIce,c.winterIce&&opening?2:0)
  assert.equal(last.upIce+last.downIce,c.winterIce&&!opening?2:0)
  assert.equal(last.drift+last.jam+last.level,0,'过程结束后仍有流冰或壅水')
  assert.deepEqual(sample(c,.5),mid,'倒拖未复现同一冰情')
  iceCases++
}
for(const season of ['open','freeze']){
  for(const winterIce of [true,false])for(const direction of ['north','south'])for(const delay of [false,true])
    for(const defense of ['none','store','divert'])for(const channel of ['narrow','wide','straight'])
      for(const runoff of grades)for(const thickness of grades)for(const iceLoad of grades){
        const c={...iceDefault,season,winterIce,direction,delay,runoff,defense,channel,thickness,iceLoad}
        try{checkIce(c)}catch(error){
          console.error('凌汛检查失败，情景参数',c)
          throw error
        }
      }
  // 只在有来冰和卡冰条件的典型断面比较单一变量。避免把这一规律套到冰已融尽的阶段。
  const at=patch=>sample({...iceDefault,season,...patch},.5)
  const north=at({direction:'north'}),south=at({direction:'south'})
  near(north.upLat,south.downLat)
  near(north.downLat,south.upLat)
  near(north.upTemp,south.downTemp)
  near(north.downTemp,south.upTemp)
  assert(north.upTemp>0&&north.downTemp<0,'典型冰情应呈现上暖下冷、两地气温分居冰点两侧')
  assert.deepEqual([north.upIce,north.downIce,south.upIce,south.downIce],[0,1,1,0],'反转流向应交换上下游的冰情')
  assert(reading(north).join('').includes(season==='open'?'冰坝':'冰塞'),'流冰受阻说明没有区分封河冰塞和开河冰坝')
  assert(north.level>south.level&&north.level>at({delay:false}).level,'上下游冰情差异未传递到水位')
  for(const field of ['thickness','iceLoad','runoff']){
    const [low,middle,high]=grades.map(k=>at({[field]:k}))
    assert(low.upTemp===high.upTemp&&low.downTemp===high.downTemp,'来水和冰情不应改写气温')
    assert(low.level<middle.level&&middle.level<high.level,'典型堵冰期的水位未响应 '+field)
    if(field==='iceLoad')assert(low.drift<middle.drift&&middle.drift<high.drift,'流冰量未反映在河面')
  }
  const wide=at({channel:'wide'})
  assert(at({channel:'narrow'}).jam>wide.jam&&wide.jam>at({channel:'straight'}).jam,'河道形态未改变阻冰程度')
}
assert(floodChanges>0,'未覆盖漫滩和退水临界点')
for(const route of ['middle','east'])for(const built of [false,true])for(const pump of [false,true]){
  for(let available=10;available<=85;available+=5)for(let need=35;need<=120;need+=5){
    const q=balance(route,built,pump,available,need)
    near(q.delivered+q.loss,q.diverted)
    near(Math.min(need,q.local)+q.delivered+q.shortfall,need)
    assert(q.diverted<=Math.min(available,60))
    if(!built||route==='east'&&!pump)near(q.diverted,0)
    transfers++
  }
}
// 穿黄隧洞内为有压输水，限于比较两端明渠水位，不能要求洞底全线下降。
assert(level(-28)>level(-62)&&high(-37)>high(-64))
for(const z of pumps)assert(high(z-3)>high(z+3))
console.log('水文专项通过',{months,iceCases,iceSteps,floodChanges,transfers})
