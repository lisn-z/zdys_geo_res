// node scripts/check-river-flow.mjs
// 载入课件本身的月序列、流速积分器和 Three 网格，无需启动开发服务器。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

const result=buildSync({
  stdin:{
    resolveDir:fileURLToPath(new URL('../src/views/river-recharge/',import.meta.url)),
    contents:`
      export {Group,DataTexture} from 'three'
      export {atMonth,baseline,hydrograph,visual,sources} from './model'
      export {flowTravel} from './visual'
      export {effects} from './effects'
      export {makeWater} from './valley-water'
      export {waterY,riverStart,zs,visibleInValley} from './terrain'
    `,
  },
  platform:'node',format:'esm',bundle:true,write:false,
})
const {Group,DataTexture,atMonth,baseline,hydrograph,visual,sources,flowTravel,effects,makeWater,waterY,riverStart,zs,visibleInValley}=
  await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
const root=new Group(),animate=effects(root),water=makeWater(root,new DataTexture())
const main=root.getObjectByName('高山干流与河湖交换水道').material
// 仅雨水情景下曾在汇流口前出现逆坡。干湿掩码可裁剪水面，不能乘进顶点高程。
assert.doesNotMatch(main.vertexShader,/p\.y\s*=[^;]*\bwet\b/)
const lines={rain:'降雨汇流',snow:'季节性积雪融水',ice:'冰川融水',lake:'河湖双向水流',infiltration:'地表水入渗',ground:'地下水经河床排泄'}
const steps={rain:0,snow:0,ice:0,river:0,lake:0,infiltration:0,ground:0}
const advance=flowTravel()
const pathVersions=new Map()
let previous={...steps},frames=0,inward=0,segments=0,clock=0

function checkFrame(series,month,focus,dt,motion=true){
  const s=visual(atMonth(series,month),focus,motion)
  const current=advance(s,dt),section=focus==='ground'
  const flow={rain:s.rain,snow:s.melt,ice:s.ice,river:s.discharge,lake:s.lake,ground:s.ground,infiltration:s.infiltration}
  for(const key in steps){
    const below=key==='ground'||key==='infiltration'
    const moving=motion&&dt>0&&below===section&&Math.abs(flow[key])>(below?.002:0)
    const direction=moving?Math.sign(flow[key]):0
    if(Math.sign(current[key]-previous[key])!==direction)assert.fail(`${month} 月 ${key} 位移与流向不符`)
    if(direction>0)steps[key]++
    if(direction<0)inward++
  }
  previous={...current}
  frames++
  if(motion)clock+=dt
  animate(s,clock,current)
  if(!section){
    assert.equal(root.getObjectByName('降水雨幕').visible,s.precipitation>0,'微雨和标注必须同步')
    assert.equal(root.getObjectByName('高处降雪').visible,s.snowfall>0,'降雪可见性')
    water(s,current)
    assert.equal(main.uniforms.riverTravel.value,current.river)
    assert.equal(main.uniforms.lakeTravel.value,current.lake)
  }
  for(const [key,name] of Object.entries(lines)){
    if(section!==(key==='ground'||key==='infiltration'))continue
    const mesh=root.getObjectByName(name)
    assert.equal(mesh.visible,Math.abs(flow[key])>(section?.002:0),name)
    if(!mesh.visible)continue
    const u=mesh.material.uniforms
    assert.equal(u.travel.value,current[key],name)
    // 水位变动不能重置箭头用的沿程坐标，否则相位前进时仍会看到箭头倒退。
    const {position,along,trunk}=mesh.geometry.attributes
    if(!pathVersions.has(key))pathVersions.set(key,along.version)
    assert.equal(along.version,pathVersions.get(key),name)
    if(section)continue
    assert.equal(u.direction.value,Math.sign(flow[key]),name)
    // 以真实支流网格的沿程坐标为序。湖道由湖向河建模，入湖时沿程方向相反。
    for(let i=2;i<position.count&&trunk.getX(i);i+=2){
      const rise=(position.getY(i)-position.getY(i-2))*u.direction.value
      if(!(along.getZ(i)>along.getZ(i-2)&&rise<=1e-5))assert.fail(`${month} 月 ${name} 逆坡，顶点 ${i}`)
      segments++
    }
  }
  if(section||!s.discharge)return
  let last=Infinity
  for(const z of zs){
    if(z<riverStart)continue
    const y=waterY(z,s.discharge)
    if(!(y<=last+1e-5))assert.fail(`${month} 月干流逆坡，z=${z}`)
    last=y
    segments++
  }
}

assert(visibleInValley([-34,5,13],{x:18,y:88,z:145}),'默认视角应看见湖泊')
assert(!visibleInValley([-34,5,13],{x:0,y:55,z:-196}),'背山视角不应透过雪岭标记湖泊')
const normal=hydrograph(baseline())
// 逐百分之一月跨越所有起涨、退水拐点，再反向拖动整年。前后帧持续时间故意不同。
for(const focus of ['all','ground']){
  for(let i=0;i<=1100;i++)checkFrame(normal,1+i/100,focus,.02)
  for(let i=1100;i>=0;i--)checkFrame(normal,1+i/100,focus,i%2?.016:.083)
}
// 不重置累计位移，模拟改变条件、近看、切换剖面、关掉动效和再次打开。
for(const only of [...sources,'all','none']){
  const settings=baseline()
  for(const key of sources)settings.active[key]=only==='all'||key===only
  for(const [temp,precip] of [[-4,40],[0,100],[4,160]]){
    const series=hydrograph({...settings,temp,precip})
    for(const month of [1,7,7.51,8,11,4,4.25,12,1]){
      const focus=only==='none'?'all':only
      checkFrame(series,month,focus,0)
      checkFrame(series,month,focus,.05,false)
      checkFrame(series,month,focus,.05)
    }
  }
}
assert(inward>0&&Object.values(steps).every(n=>n>0),'需覆盖每一路来水及河湖双向交换')
console.log('river-recharge PASS',{frames,segments,forward:steps,intoLake:inward})
