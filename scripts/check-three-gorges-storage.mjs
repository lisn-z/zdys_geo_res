// node scripts/check-three-gorges-storage.mjs
// 直接读取课件调洪和四季调度公式，核对逐时 / 逐日收支及时间轴连续读数。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

const result=buildSync({
  entryPoints:[fileURLToPath(new URL('../src/views/three-gorges/model.ts',import.meta.url))],
  platform:'node',format:'esm',bundle:true,write:false
})
const {annualCycle,autumnLevels,levels,peaks,routeFlood,readReservoir,levelReading,spaceReading,floodExplanation}=
  await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))

const near=(a,b,tol=1e-7)=>assert(Math.abs(a-b)<tol,`${a} 与 ${b} 不符`)
const capacity=221.5e8
let samples=0
function check(series,unit,initial,upper,built=true){
  const seconds=unit==='hour'?3600:86400
  const last=series.length-1
  const read=t=>readReservoir(series,t,unit)
  // 原始记录是每一时段结束时的库容。首日以前取示意年的终值。
  let previous=unit==='day'?series[last].height:initial
  for(const r of series){
    near((r.height-previous)*capacity/30,(r.incoming-r.release)*seconds,1e-3)
    previous=r.height
  }
  for(let i=0;i<last;i++){
    const a=read(i),b=read(i+1)
    near(a.incoming,series[i].incoming)
    near(a.release,series[i].release)
    for(const t of [0,1e-8,.125,.5,.875,1-1e-8,1]){
      const r=read(i+t)
      near(r.incoming,a.incoming+(b.incoming-a.incoming)*t)
      near(r.release,a.release+(b.release-a.release)*t)
      // 读数与流量图两条折线围出的带符号面积相等。
      const integral=(a.incoming-a.release+r.incoming-r.release)*t*seconds/2
      near((r.height-a.height)*capacity/30,integral,1e-3)
      near(a.free-r.free,integral,1e-3)
      // 四季水位曲线的二次 Bézier 控制点为上一时段的末水位。
      near(r.height,(1-t)**2*a.height+2*t*(1-t)*series[i].height+t*t*b.height)
      assert(r.height>=initial-1e-8&&r.height<=upper+1e-8&&r.free>=0)
      if(!built)near(r.incoming,r.release)
      samples++
    }
  }
  for(let k=1000;k>=0;k--){
    const r=read(last*k/1000)
    if(r.free<=1)assert.equal(r.net,0,'满库时不得继续蓄水')
    if(r.height<=initial+1e-8)assert(r.net>=0,'达起始水位后不得再动用本轮蓄水')
    if(r.net>0)assert.notEqual(levelReading(r.height,upper,initial),upper.toFixed(1))
    if(r.net<0)assert.notEqual(levelReading(r.height,upper,initial),initial.toFixed(1))
    if(r.free>1&&r.free<5e6)assert.equal(spaceReading(r.free),'< 0.1')
    samples++
  }
}

for(const h of levels)for(const q of peaks)for(const built of [true,false])
  check(routeFlood(h,q,built),'hour',h,175,built)
for(const h of autumnLevels)check(annualCycle(h),'day',145,h)

const flood=routeFlood(160,85000,true)
for(const p of [.494,.495,.496]){
  const r=readReservoir(flood,p*288,'hour')
  assert(r.free>0&&r.net>0)
  assert.equal(levelReading(r.height),'< 175')
  assert.equal(spaceReading(r.free),'< 0.1')
  assert.match(floodExplanation(r,true),/接近用完/)
}
for(const t of [143,144,145]){
  const r=readReservoir(flood,t,'hour')
  assert.equal(r.free,0)
  assert.equal(r.incoming,r.release)
  assert.match(floodExplanation(r,true),/已用完/)
}
console.log(`三峡调洪 18 组、四季调度 3 组，共 ${samples} 个采样点通过收支、边界和曲线检查。`)
