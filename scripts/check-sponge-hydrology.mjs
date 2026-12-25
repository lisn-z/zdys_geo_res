// node scripts/check-sponge-hydrology.mjs [--matrix]
// 不依赖页面或浏览器。构建结果只留在内存中。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

const bundle=buildSync({
  entryPoints:[fileURLToPath(new URL('../src/views/sponge-city/hydrology.ts',import.meta.url))],
  platform:'node',format:'esm',bundle:true,write:false,
})
const {features,simulate,sample,area,pondArea,outletCapacity,defaults,rainNow,rainEnd,metrics}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

// 按各小区独占汇水面积和调蓄深度独立换算有效容积（m³），核对画面的占用率。
const capacity={roof:200,garden:624,bridge:360,wetland:825,paving:484,plaza:754,storage:480}
assert.deepEqual([...features].sort(),Object.keys(capacity).sort())
assert(area>pondArea&&pondArea>0&&outletCapacity>0)
const plan=mask=>Object.freeze(Object.fromEntries(features.map((key,i)=>[key,!!(mask&(1<<i))])))
const masks=2**features.length, rains=[0,...Array.from({length:23},(_,i)=>10+5*i)]
const eps=1e-7
let states=0,maxError=0
for(let mask=0;mask<masks;mask++){
  const switches=plan(mask)
  let lighter
  for(const rain of rains){
    const series=simulate(switches,rain)
    assert.equal(series.length,121)
    assert.deepEqual(sample(series,-.1),series[0])
    assert.deepEqual(sample(series,120.1),sample(series,120))
    for(let step=0;step<=480;step++){
      const minute=step/4, s=sample(series,minute)
      const error=Math.abs(s.input-s.out-s.stored-s.ponded-s.reused-s.soaked)
      maxError=Math.max(maxError,error)
      states++
      try {
        assert(error<eps,'水量不守恒')
        assert(Math.abs(s.input-area*rain*Math.min(60,minute)/60000)<eps,'累计降水量或停雨时刻有误')
        for(const k of ['input','soaked','stored','reused','out','ponded','rate']){
          assert(Number.isFinite(s[k])&&s[k]>=0,k)
          if(!rain)assert.equal(s[k],0,k)
        }
        let stock=0
        for(const k of features){
          const level=s.level[k]
          assert(level>=0&&level<=1,k)
          if(!switches[k]||!rain)assert.equal(level,0,k)
          stock+=level*capacity[k]
        }
        assert(Math.abs(stock-s.stored)<eps,'设施占用率和暂存量不一致')
        if(minute<=60||!switches.storage)assert.equal(s.reused,0,'尚未停雨或没有蓄水池时回用了雨水')
        assert(s.rate<=outletCapacity,'出口超出设定能力')
        if(minute%1)continue
        if(lighter)for(const k of ['soaked','stored','reused','out','ponded']){
          assert(s[k]+eps>=lighter[minute][k],k+' 随雨强增大反而减少')
        }
        if(minute===0)continue
        const prev=series[minute-1]
        for(const k of ['input','soaked','reused','out'])assert(s[k]+eps>=prev[k],k+' 累计量倒退')
        assert(Math.abs(series[minute].rate-(s.out-prev.out))<eps,'流量和逐分钟外排增量不一致')
        if(minute<120)assert(Math.abs(s.rate-(series[minute+1].out-s.out))<eps,'当前流量未换段')
        if(s.ponded>eps)assert.equal(series[minute].rate,outletCapacity,'路面积水时未充分排水')
        if(minute>60){
          assert(s.stored<=prev.stored+eps,'停雨后新增蓄水')
          const draw=(prev.level.storage-s.level.storage)*capacity.storage
          assert(Math.abs(draw-(s.reused-prev.reused))<eps,'回用量与蓄水池水位不一致')
        }
      }catch(error){
        throw new Error('配置 '+mask+'，雨强 '+rain+' mm/h，第 '+minute+' 分钟',{cause:error})
      }
    }
    // 回拖与重复定位不能改变已算出的状态。
    const replay=simulate(switches,rain)
    for(const t of [119.5,60.25,60,59.75,0,60,119.5])assert.deepEqual(sample(series,t),sample(replay,t))
    lighter=series
  }
}

// 课堂情景假设。比较同场雨的积水峰值，缓排会让退水时刻随配置而变。
const ordinary=plan(0),sponge=plan(masks-1)
const base=simulate(ordinary,60),green=simulate(sponge,60)
assert(base[45].ponded/pondArea>.1&&green[45].ponded<base[45].ponded*.5,'默认雨强下积水差异不足')
assert(Math.max(...green.map(s=>s.rate))<Math.max(...base.map(s=>s.rate)),'默认雨强下外排峰值未降低')
assert(green[120].reused>0&&green[120].stored>0&&green[120].rate>0,'雨后回用或缓排缺失')
const severe=simulate(sponge,120)
assert(severe[60].ponded>0&&severe[60].ponded<simulate(ordinary,120)[60].ponded,'超量降雨情景不合理')
console.log({plans:masks,rains:rains.length,states,maxError})

// 拓展交叉检查。独立换算雨量、库容、分流能力、各道路阈值和雨后退水时间。
const extra={estateLevel:360,parkLevel:1000,vaultLevel:1800,stripLevel:260}
const endTimes=[60,30,180,2940]
const close=(a,b,label)=>assert(Math.abs(a-b)<eps,label+' 应为 '+b+'，实际 '+a)
const fullExtras={estate:true,park:true,vault:true,pump:true,strip:true,board:true,filter:true}
const setups=[
  [ordinary,{}],
  [sponge,fullExtras],
  [plan(86),{...fullExtras,clog:true,worn:true,pump:false}],
  [plan(41),{strip:true,park:true,pump:true,clog:true}],
]
let scenarios=0,extendedStates=0,extendedError=0
function audit(switches,c,rain) {
  const rows=simulate(switches,rain,c)
  const stop=endTimes[c.pattern]
  const pipe=[30,55,85][c.drain]*(c.clog?.5:1)
  const gate=pipe*[1,.5,0][c.tide]
  const available=Math.min(pipe,gate+(c.pump?40:0))
  const duration=[60,30,180,60][c.pattern]
  const intensity=rain*60/duration
  const starts=c.pattern===3?[0,1440,2880]:[0]
  const gauge=t=>starts.reduce((total,start)=>total+Math.max(0,Math.min(duration,t-start))*intensity*area/60000,0)
  assert.equal(rainEnd(c),stop)
  assert.equal(rows.length,stop+61)
  assert.equal(rainNow(c,rain,0),0)
  assert.equal(rainNow(c,rain,stop),0)
  assert.equal(sample(rows,-1),rows[0])
  assert.deepEqual(sample(rows,stop+65),sample(rows,stop+60))
  const last=sample(rows,stop+60)
  close(last.rate,rows.following.out-last.out,'末帧外排残留')
  close(last.vaultFlow,(rows.following.vaultLevel-last.vaultLevel)*1800,'末帧调蓄残留')
  close(last.reuseRate,rows.following.reused-last.reused,'末帧回用残留')
  if(last.ponded===0&&last.stored===0)assert.equal(last.rate+last.pavingSeep+last.reuseRate+Math.abs(last.vaultFlow),0)
  let peak=0,flood=0,roads=0,lastWet=stop-1
  const validate=(s,t)=>{
    extendedStates++
    const error=Math.abs(s.input-s.out-s.stored-s.ponded-s.reused-s.soaked)
    extendedError=Math.max(error,extendedError)
    assert(error<eps,'水量不守恒')
    close(s.input,gauge(t),'累计雨水体积')
    let stored=0
    for(const k of features){
      assert(s.level[k]>=0&&s.level[k]<=1,k+' 占用率')
      if(!switches[k])assert.equal(s.level[k],0)
      stored+=s.level[k]*capacity[k]
    }
    for(const k in extra){
      assert(s[k]>=0&&s[k]<=1,k+' 占用率')
      if(!c[k.slice(0,-5)])assert.equal(s[k],0,k+' 关闭时仍有存水')
      stored+=s[k]*extra[k]
    }
    close(s.stored,stored,'汇总暂存水量')
    for(const k of ['input','out','reused','soaked','ponded','rate','pumped','gravity','reuseRate','overflow','drawdown','pavingSeep','parkInflow','stripInflow','storageOverflow','outletSilt']){
      assert(s[k]>=0&&Number.isFinite(s[k]),k)
      if(!rain)assert.equal(s[k],0)
    }
    if(!c.park)assert.equal(s.parkInflow,0)
    if(!c.strip)assert.equal(s.stripInflow,0)
    close(s.streetCm,100*s.ponded/pondArea,'道路平均积水深度')
    const depthLimit=s.stripLevel*260/2000*100
    close(s.passCm,c.strip&&c.site===0?Math.max(1.2*s.streetCm,1.6*s.streetCm-depthLimit):1.6*s.streetCm,'下穿积水深度')
    close(s.metroOutsideCm,c.strip&&c.site===1?Math.max(.75*s.streetCm,s.streetCm-depthLimit):s.streetCm,'站口外积水深度')
    close(s.metroCm,Math.max(0,s.metroOutsideCm-(c.board?45:10)),'站内水深')
    assert(s.areaFlood>=0&&s.areaFlood<=pondArea)
    assert.equal(s.areaFlood>0,s.streetCm>0)
    assert.equal(s.roads,+ (s.passCm>=20)+ (s.streetCm>=15)+ (s.streetCm>=30),'道路中断判据')
    assert.equal(s.sea,[-2.64,-1.4,-.44][c.tide])
    assert.equal(s.capacity,available)
    close(s.rate,s.gravity+s.pumped,'自排和泵排之和')
    assert(s.rate<=available+eps&&s.gravity<=gate+eps&&s.pumped<=(c.pump?40:0)+eps)
    assert(s.silt>=0&&s.silt<=1&&s.pipeLevel>=0&&s.pipeLevel<=1)
    if(!s.rate)assert.equal(s.silt,0,'没有出水时不应显示排口来沙')
    close(s.silt,s.outletSilt*(c.filter?.3:1),'流经生态岸段后的含沙量')
    if(s.storageOverflow){
      assert(switches.storage&&s.level.storage===1,'蓄水池未满就溢流')
      assert.equal(s.reuseRate,0,'浇灌与溢流不应同时进行')
    }
  }
  for(let i=0;i<rows.length;i++){
    const s=rows[i]
    try {
      validate(s,i)
      peak=Math.max(peak,s.streetCm)
      flood=Math.max(flood,s.areaFlood)
      roads=Math.max(roads,s.roads)
      if(i>=stop&&s.ponded>eps)lastWet=i
      if(!i)continue
      const prev=rows[i-1]
      const wet=rain>0&&starts.some(start=>i>start&&i<=start+duration)
      assert.equal(rainNow(c,rain,i-.5),wet?intensity:0)
      close(s.out-prev.out,s.rate,'外排增量')
      close(s.reused-prev.reused,s.reuseRate,'回用增量')
      close((s.vaultLevel-prev.vaultLevel)*extra.vaultLevel,s.vaultFlow,'大池进出量')
      assert(s.vaultFlow<=(c.clog?20:40)+eps,'调蓄分流超出支管能力')
      assert(s.vaultFlow>=-20-eps,'地下大池超过限流速度')
      if(!available)assert(s.vaultFlow>=0,'闭闸、无泵时调蓄池向管网放水')
      close(s.overflow,Math.max(0,s.ponded-prev.ponded),'新增积水')
      close(s.drawdown,Math.max(0,prev.ponded-s.ponded),'退水量')
      for(const [pool,cap] of [['park',1000],['strip',260]]){
        const incoming=s[pool+'Inflow']
        const change=cap*(s[pool+'Level']-prev[pool+'Level'])
        assert(change<=incoming+eps,pool+' 没有足够的来水支撑水位上涨')
        if(!wet&&prev.stored===0)assert.equal(incoming,0,'停雨且上游无存水仍在来水')
      }
      if(!switches.paving)assert.equal(s.pavingSeep,0)
      assert(s.pavingSeep<=s.soaked-prev.soaked+eps,'步道入渗量超过区内总入渗')
      assert(s.pavingSeep<=11000*9*1.5/60000+eps,'步道入渗超出能力')
      if(s.vaultFlow>0)assert(s.pipeLevel>0,'调蓄池有进水而上游管道无水')
      if(s.ponded>eps)assert.equal(s.rate,available,'积水时未充分使用可用外排能力')
      // 每分钟屋面接纳的雨水应能全部追溯到水池存量、回用或溢流。
      const intake=wet&&switches.storage?intensity*8000/60000*(c.worn?.5:1):0
      close((s.level.storage-prev.level.storage)*480+s.reuseRate+s.storageOverflow,intake,'回用池收支不符')
      if(wet||!switches.storage)assert.equal(s.reuseRate,0,'雨中或无回用池时发生回用')
      else close((prev.level.storage-s.level.storage)*capacity.storage,s.reuseRate,'干旱时段的蓄水池取水')
      assert(s.soaked>=prev.soaked-eps)
      if(i<=180||i%113===0||i>=stop-61||s.roads!==prev.roads||!!s.metroCm!==!!prev.metroCm){
        const frame=sample(rows,i-.1)
        validate(frame,i-.1)
        const start=sample(rows,i-1)
        for(const key of ['overflow','drawdown','pavingSeep','pumped','gravity','rate','reuseRate','silt','pipeLevel','vaultFlow','stripInflow','parkInflow']){
          close(frame[key],s[key],key+' 当前流量与水位变化错位')
          if(i>1)close(start[key],s[key],key+' 整分钟未切换')
        }
        assert(!frame.reuseRate||(!wet&&frame.level.storage>0),'雨中或池空时喷灌')
        assert(!frame.overflow||s.ponded>prev.ponded,'退水阶段冒溢')
        validate(sample(rows,i-.9),i-.9)
        assert.equal(sample(rows,i-.5).vaultFlow,s.vaultFlow,'进出水方向与水位升降不一致')
      }
    } catch (err) {
      throw new Error('第 '+i+' 分钟，'+JSON.stringify({switches,c,rain}),{cause:err})
    }
  }
  const result=metrics(rows)
  const weighted=rows.slice(1).reduce((sum,h,i)=>sum+(h.out-rows[i].out)*h.silt,0)
  if(last.out)close(result.meanSilt,weighted/last.out,'按实际外排增量加权')
  else assert.equal(result.meanSilt,null)
  close(result.metroPeak,Math.max(...rows.map(h=>h.metroCm)),'最高越槛水深')
  close(result.peakCm,peak,'最大积水深度')
  close(result.area,flood,'最大受淹面积')
  assert.equal(result.roads,roads)
  assert.equal(result.clear,lastWet===stop+60?null:lastWet-stop+1)
  close(result.use,rain?100*rows[stop+60].reused/gauge(stop):0,'回用率')
  scenarios++
}
for(const pattern of [0,1,2,3]){
  for(const [switches,extras] of setups){
    audit(switches,Object.freeze({...defaults,...extras,pattern,tide:2}),0)
    for(const soil of [0,1,2])for(const hard of [0,1,2])for(const drain of [0,1,2])for(const tide of [0,1,2]){
      const site=(soil+hard+tide)%3
      const c=Object.freeze({...defaults,...extras,pattern,soil,hard,drain,tide,site})
      audit(switches,c,[10,60,120][(drain+hard+soil+tide)%3])
    }
  }
}

// 同一场雨只改变一个条件，检查因果方向和过程。低于容量时不要求每项改造都降低积水峰值。
const run=(changes={},switches=ordinary,rain=60)=>simulate(switches,rain,{...defaults,...changes})
const peak=(changes,switches=ordinary,rain=60)=>metrics(run(changes,switches,rain)).peakCm
// 小雨时住宅屋面仍产流，老小区不能整片变成绿地。
const gentle={pattern:2,soil:0,hard:0}
const courtBefore=run(gentle)[45],courtAfter=run({...gentle,estate:true})[45]
close(courtBefore.soaked,525,'65% 硬化率的自然入渗')
// 45 分钟降水 15 mm，8000 ㎡ 硬地贡献 120 m³，其中 55% 由改造庭院接纳并全部入渗。
close(courtAfter.soaked,591,'改造庭院额外入渗 66 m³')
close(courtAfter.out,909,'庭院改造后区内累计外排')

// 用面积、强度和历时直接算出未改造街区的累计入渗、排水及积水，独立于逐分钟推进的实现。
// 闭闸、堵塞与强排只改变外排通道。无设施时的雨前、停雨和退水可直接核算。
let manualCases=0
for(const [pattern,minutes] of [60,30,180].entries())for(const soil of [0,1,2])
for(const [hard,greenHa] of [3.5,1.2,.4].entries())for(const rain of [10,35,60,120])
for(const [config,limit] of [[{},55],[{clog:true},27.5],[{tide:2},0],[{tide:2,pump:true},40]]){
  const rows=run({...config,pattern,soil,hard},ordinary,rain)
  const wetDepth=Math.min(rain,[22.5,15,4.5][soil]*minutes/60)
  const soaked=wetDepth*greenHa*10,runoff=rain*100-soaked
  for(const t of [0,1,minutes/2,minutes,minutes+1,minutes+60]){
    const share=Math.min(1,t/minutes)
    const out=Math.min(share*runoff,t*limit)
    const h=rows[t]
    close(h.soaked,share*soaked,'面积法复算自然入渗')
    close(h.out,out,'历时与能力复算外排')
    close(h.ponded,share*runoff-out,'总径流扣除外排复算积水')
    manualCases++
  }
}
console.log({manualCases})
const residual={pattern:1,soil:2,park:true}
const parkAfter=run(residual,sponge,40)
const stripAfter=run({...residual,strip:true},sponge,40)
for(const [seq,key] of [[parkAfter,'park'],[stripAfter,'strip']]){
  const h=sample(seq,30)
  assert(h[key+'Inflow']>0&&seq[31][key+'Level']>h[key+'Level'],'雨停后仍有上游来水 '+key)
  assert.equal(sample(run(residual,ordinary,40),30)[key+'Inflow'],0)
}
const short=run({pattern:1}),long=run({pattern:2}),three=run({pattern:3,tide:2})
close(short[30].input,base[60].input,'短时雨量')
close(long[180].input,base[60].input,'持续雨量')
assert(metrics(short).peakCm>metrics(base).peakCm&&metrics(base).peakCm>metrics(long).peakCm)
assert.equal(metrics(short).clear,null)
assert.equal(metrics(base).clear,46)
assert.equal(metrics(long).clear,0)
assert.equal(metrics(three).clear,null)
for(const start of [0,1440,2880]){
  close(three[start+60].input-three[start].input,6000,'每日雨量')
  close(three[start+120].ponded,three[start+60].ponded,'闭闸且没有泵排，积水应保留')
  if(start){
    close(three[start].ponded,three[start-1380].ponded,'跨日积水被重置')
    assert(three[start+60].ponded-three[start].ponded>three[start-1380].ponded-three[start-1440].ponded,'后续湿润日未降低入渗')
  }
}
const multi=run({pattern:3},sponge)
assert(multi[1440].stored>0&&multi[1440].reused>0,'跨日未保留存水或累计回用')
for(const t of [0,59.9,60,60.1,1439.9,1440,1440.1,1500,1500.1,2880,2940,3000]){
  assert.deepEqual(sample(multi,t),sample(run({pattern:3},sponge),t),'跨日回拖结果不一致')
}
for(const key of ['soil','hard','tide']){
  assert(peak({[key]:0})<peak({[key]:1})&&peak({[key]:1})<peak({[key]:2}),key+' 对积水的影响')
}
assert(peak({drain:0})>peak({drain:1})&&peak({drain:1})>peak({drain:2}))
assert(peak({clog:true})>peak({}))
assert(peak({worn:true},sponge)>peak({},sponge))
for(const k of ['estate','park','vault','strip'])assert(peak({[k]:true})<peak({}),k+' 未减小积水峰值')
const mixed=run({tide:1,pump:true}),pumped=run({tide:2,pump:true})
assert(mixed[60].gravity>0&&mixed[60].pumped>0)
assert(pumped[60].gravity===0&&pumped[60].pumped>0)
assert(pumped[60].ponded<three[60].ponded)
const vault=run({vault:true}),blocked=run({vault:true,tide:2})
assert(vault[60].vaultLevel===1&&vault[120].vaultLevel<1&&vault[120].rate>0,'地下大池未蓄满或未缓排')
assert.equal(blocked[60].vaultLevel,blocked[120].vaultLevel,'无排水余量时释放了地下大池')
// 独立核算临界时刻。不可让浮点尾差误开道路或让没有积水的站口漫流。
const dry={drain:0,soil:0}
const bridgeLimit=run(dry,ordinary,35)
assert.equal(sample(bridgeLimit,66).passCm,20)
assert.equal(sample(bridgeLimit,66).roads,1)
assert.equal(sample(bridgeLimit,66.1).roads,0)
assert.equal(sample(run(dry,ordinary,40),91).metroCm,0)
assert.equal(sample(run({soil:0,drain:2,tide:1},ordinary,35),76).ponded,0)
assert.equal(sample(run({pattern:1},ordinary,50),90).rate,0)
assert.equal(sample(run({soil:2,vault:true,drain:0},ordinary,25),120).vaultFlow,0)
assert.equal(sample(run({pattern:1,soil:0,worn:true},sponge,50),90).pavingSeep,0)
for(const tide of [0,2]){
  const burst=run({pattern:1,drain:0,vault:true,clog:true,tide},ordinary,120)[1]
  close(burst.vaultFlow,20,'堵塞时调蓄进水上限')
  close(burst.ponded,397-20-(tide===0?15:0),'极端暴雨不能绕过支管和外排上限')
}
const atPass=run({strip:true,site:0}),atMetro=run({strip:true,site:1}),atEstate=run({strip:true,site:2})
assert(atPass[60].passCm<atMetro[60].passCm&&atMetro[60].metroCm<atEstate[60].metroCm)
assert(atPass[10].stripLevel>atMetro[10].stripLevel&&atMetro[10].stripLevel>atEstate[10].stripLevel)
assert.deepEqual(run({site:2}),base,'未设置滞留带时选址改变了结果')
const screened=run({filter:true}),protectedStation=run({board:true})
for(let i=0;i<base.length;i++){
  close(screened[i].outletSilt,base[i].outletSilt,'净化不能提前改变管口来水')
  close(screened[i].silt,base[i].silt*.3,'示范岸段过滤效果')
  for(const k of ['out','ponded','soaked','stored','reused','rate']){
    close(screened[i][k],base[i][k],'净化改变了水量')
    close(protectedStation[i][k],base[i][k],'挡板改变了街区总水量')
  }
}
// 独立核算屋面 8000 ㎡、回用池 480 m³。超过 60 mm 后分流，停雨即停止进水。
for(const pattern of [0,1,2])for(const worn of [true,false])for(const total of rains){
  const seq=run({pattern,worn},sponge,total)
  const spilled=seq.reduce((sum,h)=>sum+h.storageOverflow,0)
  close(spilled,Math.max(0,total*(worn?4:8)-480),'蓄满溢流总量')
  if(total<=60||worn)assert.equal(spilled,0,'浮点尾差误触发溢流')
  for(let t=0;t<=endTimes[pattern]*10;t++){
    const h=sample(seq,t/10)
    if(h.storageOverflow>0)assert(h.level.storage===1&&t<endTimes[pattern]*10)
  }
}
close(metrics(base).metroPeak,15.2,'默认门槛')
close(metrics(protectedStation).metroPeak,0,'挡板抬高进水门槛')
close(metrics(screened).meanSilt,.3*metrics(base).meanSilt,'净化结果不得以无外排时段稀释')
assert.equal(protectedStation[60].metroCm,0)
assert(base[60].metroCm>0&&run({board:true},ordinary,120)[60].metroCm>0,'站口门槛不能无限挡水')
assert(base[1].silt>base[60].silt&&green[45].silt<base[45].silt,'早期冲刷或设施净化未生效')
console.log({scenarios,extendedStates,extendedError})

// 交叉检验峰值方向。只检查改造有无加重最高水位，不假定缓排后每一刻都比原来低。
if(process.argv.includes('--matrix')){
  const grades=[0,1,2]
  let cases=0,steps=0,pairs=0,worst=0
  function measure(switches,c,rain){
    const rows=simulate(switches,rain,c)
    let peak=0,roads=0,station=0
    cases++
    steps+=rows.length
    for(const s of rows){
      worst=Math.max(worst,Math.abs(s.input-s.ponded-s.stored-s.out-s.reused-s.soaked))
      peak=Math.max(peak,s.ponded)
      station=Math.max(station,s.metroCm)
      roads=Math.max(roads,s.roads)
    }
    return {peak,roads,station}
  }
  for(const pattern of [0,1,2,3])for(const soil of grades)for(const hard of grades)
  for(const drain of grades)for(const tide of grades)for(const clog of [true,false])for(const rain of [10,60,120]){
    const c={...defaults,pattern,soil,hard,drain,tide,clog}
    const ref=measure(ordinary,c,rain)
    for(const [k,test] of [
      ['基础七项',measure(sponge,c,rain)],
      ['综合改造',measure(sponge,{...c,...fullExtras},rain)],
      ['地下调蓄',measure(ordinary,{...c,vault:true},rain)],
      ['泵排',measure(ordinary,{...c,pump:true},rain)],
    ]){
      pairs++
      if(test.peak>ref.peak+eps||test.roads>ref.roads||test.station>ref.station+eps)
        assert.fail(k+' 加重峰值风险 '+JSON.stringify({c,rain,ref,test}))
    }
  }
  assert(worst<eps,'交叉组合水量不守恒')
  console.log({cases,steps,pairs,worst})
}
