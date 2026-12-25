// node scripts/check-ocean-impact-models.mjs
// 如需检查其他安装版本，将 OCEAN_THREE 指向对应 three/build/three.module.js 的绝对路径。
// 定性教学模型回归。检查逻辑状态和送入 Three 的几何与数据，着色、画面和点击另在浏览器验证。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

const bundle=buildSync({
  alias:{'@':fileURLToPath(new URL('../src/',import.meta.url)),
    ...(process.env.OCEAN_THREE ? {three:process.env.OCEAN_THREE} : {})},
  stdin:{
    resolveDir:fileURLToPath(new URL('../src/views/ocean-impacts/',import.meta.url)),
    contents:`
      export {Box3, Raycaster, Vector3, REVISION} from 'three'
      export {climate, rainfall, rainIntensity} from './climate'
      export {ground} from './climate-coast'
      export {metrics} from './lesson'
      export {voyage} from './voyage'
      export {trip} from './voyageMath'
      export {fish} from './fish'
      export {spill} from './spill'
      export {drift, beach, amount, startZ, stampRadius} from './drift'
    `
  },
  platform:'node',format:'esm',bundle:true,write:false
})
const modules=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const {Vector3,REVISION,climate,rainfall,rainIntensity,ground,metrics,voyage,trip,fish,spill,drift,beach,amount,startZ,stampRadius}=modules
const totals={climate:0,voyage:0,fish:0,spill:0,shoreSamples:0,replays:0}
const near=(a,b,title,tol=1e-5)=>assert(Math.abs(a-b)<tol,`${title} ${a} / ${b}`)
const levels=[0,1,2], signs=[-1,0,1], both=[false,true]
const finite=p=>p.length===3&&p.every(Number.isFinite)
function checkView(world,s){
  for(const view of levels){
    const {eye,target}=world.pose(view,s)
    assert(finite(eye)&&finite(target)&&new Vector3(...eye).distanceTo(new Vector3(...target))>0,'镜头坐标或视线错误')
  }
  const pins=world.pins(s)
  const onlyWinds=s.mode==='fish'&&s.peru&&!s.arrows&&s.t<=.24
  assert((pins.length||onlyWinds)&&pins.every(p=>p.name&&finite(p.at)),'标注位置无效')
  return pins.map(p=>p.name)
}
function matrixCount(mesh,underwater=false) {
  const a=mesh.instanceMatrix.array
  let total=0
  for(let i=0;i<mesh.count;i++) {
    const j=i*16
    const width=Math.hypot(a[j],a[j+1],a[j+2])
    assert(Number.isFinite(width+a[j+12]+a[j+13]+a[j+14]),'实例坐标或大小异常')
    if(width>1e-5){
      if(underwater)assert(a[j+13]<.02,'生物或营养盐越出水面')
      total++
    }
  }
  return total
}
function replay(read,s){
  const expected=read(s)
  read({...s,t:1})
  read({...s,t:0})
  assert.deepEqual(read(s),expected,'同一环境时刻回拖后状态发生变化')
  totals.replays++
}

function climateChecks(){
  const w=climate(), nodes=w.root.children
  const flow=nodes.find(o=>o.material?.uniforms?.ink)
  const rain=nodes.find(o=>o.isLineSegments)
  const wind=w.root.getObjectByName('climate-airflow')
  const airPaths=onshore=>wind.getObjectByName(onshore?'onshore':'offshore')
  const evaporation=onshore=>airPaths(onshore).getObjectByName('evaporation')
  const transport=onshore=>airPaths(onshore).getObjectByName('transport')
  for(const onshore of both){
    for(const mesh of [evaporation(onshore),transport(onshore)]){
      const rising=mesh===evaporation(onshore)
      const {position,flowDir,uv}=mesh.geometry.attributes
      const speed=mesh.material.uniforms
      assert.equal(speed.tint.value.getHex(),rising?0xffc461:0x8034e8,'过程色应与水循环一致')
      let paths=0
      for(let i=0;i<position.count;i+=2){
        if(uv.getX(i)===0){paths++;continue}
        assert(uv.getX(i)>uv.getX(i-2),'沿程坐标倒退')
        if(rising){
          assert(position.getY(i)>position.getY(i-2)&&flowDir.getY(i)>0,'蒸发应自海面向上')
        }else{
          const sign=onshore?-1:1
          assert((position.getZ(i)-position.getZ(i-2))*sign>0&&flowDir.getZ(i)*sign>0,'风向与水汽路径不符')
        }
      }
      assert.equal(paths,rising?6:3,'过程流带数量错误')
      const state={mode:'climate',t:1,current:1,onshore,arrows:true}
      w.update({...state,time:1})
      const before=speed.travel.value
      w.update({...state,time:2})
      assert(speed.travel.value>before,'流纹箭头没有向前运动')
    }
  }
  const forest=nodes.filter(o=>o.isInstancedMesh).slice(-2)
  function measure(s){
    w.update(s)
    const pins=checkView(w,s)
    const wet=rainfall(s)
    assert(wet>=0&&wet<=1,'降水指数越界')
    const intensity=rainIntensity(s),indicator=metrics(s)[1]
    assert(intensity>=0&&intensity<=1,'演示雨量越界')
    near(indicator.ratio,intensity,'坡地降水条与场景不符')
    assert.equal(indicator.value,String(Math.round(intensity*100)),'坡地降水读数错误')
    const drops=Math.round(rain.geometry.attributes.position.count/2*intensity**1.7)
    assert.equal(rain.geometry.drawRange.count,2*drops,'雨丝数量与降水指数不符')
    assert.equal(rain.visible,drops>0,'雨丝显示与雨量不符')
    if(s.t<=.5)near(intensity,0,'水汽输送前不应提前降雨')
    if(s.t>=.6)near(intensity,wet,'背景降水形成后，降雨和地表响应应同步')
    assert.equal(pins.includes('海面蒸发'),s.arrows&&s.t>.31,'蒸发标注不同步')
    assert.equal(pins.includes(s.onshore?'向岸风':'离岸风'),s.arrows&&s.t>.43,'风向标注不同步')
    if(s.t>.68){
      const slope=w.pins(s).find(p=>p.name===(s.onshore?'迎风坡':'沿海山地'))
      const [x,y,z]=slope.at
      near(y,ground(x,z)+.5,'坡地标注悬空')
    }
    assert.equal(flow.visible,s.current!==0,'无洋流对照应关掉流带')
    assert.equal(wind.visible,s.arrows,'风向开关不同步')
    assert(airPaths(s.onshore).visible&&!airPaths(!s.onshore).visible,'风带方向未切换')
    const gold=evaporation(s.onshore),purple=transport(s.onshore)
    assert.equal(gold.visible,s.t>.24,'蒸发流带起始进度错误')
    assert.equal(purple.visible,s.t>.38,'风带起始进度错误')
    assert.equal(forest[0].count,forest[1].count,'冠层树干数量不同步')
    if(s.t===0)near(wet,.6,'起点不同')
    if(s.t===1&&s.arrows){
      assert(pins.includes(s.onshore?'向岸风':'离岸风'))
      near(gold.material.uniforms.opacity.value,.8+.20*s.current,'蒸发强弱与海温不符')
      assert(purple.material.uniforms.opacity.value>0,'气流不可见')
    }
    totals.climate++
    return [wet,forest[0].count,rain.visible?rain.geometry.drawRange.count:0]
  }
  for(const onshore of both){
    const last=signs.map(current=>{
      const s={mode:'climate',current,onshore,time:2.5,arrows:true}
      let previous=measure({...s,t:0})
      assert.equal(previous[2],0)
      for(let k=1;k<=200;k++){
        const next=measure({...s,t:k/200})
        const dir=onshore?current:-1
        assert((next[0]-previous[0])*dir>=-1e-8&&(next[1]-previous[1])*dir>=0,'湿度响应方向错误')
        if(k<=120)assert(next[2]>=previous[2],'基准降水建立时雨丝减少')
        else if(!dir)assert.equal(next[2],previous[2],'无流基准雨量不稳定')
        else assert((next[2]-previous[2])*dir>=0,'雨丝与地表湿度变化相反')
        previous=next
      }
      replay(measure,{...s,t:.75})
      assert.deepEqual(measure({...s,t:1,arrows:false}),previous,'隐藏箭头不能改变实验结果')
      return previous
    })
    if(onshore)for(const i of levels)assert(last[0][i]<last[1][i]&&last[1][i]<last[2][i],'向岸风下暖流增湿、寒流减湿未体现在地表和雨丝')
    else assert(last[2][0]<rainfall({onshore:true,current:1,t:1}),'离岸风下水汽输入应受限')
  }
}

// 加长航线后，沿弧长采样两舷及艏艉。测试船体包围矩形，比实际尖艏更宽。
function shipClearance(w,paths){
  w.root.updateMatrixWorld(true)
  const barriers=[]
  for(const part of w.root.children){
    if(!part.isGroup || part.children.some(o=>o.isGroup))continue
    // 第二条航线的白色对照船也在同一时刻移动，不作为固定障碍。
    if(part.children.length===1 && !part.children[0].material?.uniforms)continue
    part.traverse(o=>{
      if(!o.isMesh||o.isInstancedMesh||o.material.transparent) return
      const box=new modules.Box3().setFromObject(o)
      barriers.push({box,o})
    })
  }
  assert(barriers.length>10,'未加载码头和岛礁')
  const ray=new modules.Raycaster(new Vector3(),new Vector3(0,-1,0),0,9.2)
  const points=[]
  let probes=0
  for(const route of paths){
    const curve=route.userData.curve
    for(let i=0;i<=320;i++){
      const center=curve.getPointAt(i/320),axis=curve.getTangentAt(i/320)
      for(const along of [-6,0,6])for(const side of [-1.1,0,1.1]){
        const x=center.x+axis.x*along-axis.z*side,z=center.z+axis.z*along+axis.x*side
        ray.ray.origin.set(x,9,z)
        for(const {box,o} of barriers){
          if(!ray.ray.intersectsBox(box))continue
          points.length=0
          ray.intersectObject(o,false,points)
          assert(!points.length,'航线与陆地或码头相交，位置 '+x+' / '+z)
        }
        probes++
      }
    }
  }
  totals.hullSamples=probes
}
// 只取货轮实体，排除泡沫和投影。按船艏方向做二维分离轴检测，覆盖两船不同速进出港。
function hullShape(ship){
  const box=new modules.Box3().setFromObject(ship.children[0])
  const x=Math.max(Math.abs(box.min.x),Math.abs(box.max.x))
  const z=Math.max(Math.abs(box.min.z),Math.abs(box.max.z))
  assert(x>5&&z>.9,'货轮船身包围盒缺失')
  return [x,z]
}
function shipGap(a,b,ha,hb){
  const dx=b.position.x-a.position.x,dz=b.position.z-a.position.z
  const relative=b.rotation.y-a.rotation.y
  const c=Math.abs(Math.cos(relative)),s=Math.abs(Math.sin(relative))
  const gap=(ship,h,k)=>{
    const u=Math.cos(ship.rotation.y),v=Math.sin(ship.rotation.y)
    return Math.max(Math.abs(dx*u-dz*v)-h[0]-k[0]*c-k[1]*s,
      Math.abs(dx*v+dz*u)-h[1]-k[0]*s-k[1]*c)
  }
  return Math.max(gap(a,ha,hb),gap(b,hb,ha))
}
function voyageChecks(){
  const w=voyage(), nodes=w.root.children
  const ship=w.root.getObjectByName('selected-cargo'),other=w.root.getObjectByName('comparison-cargo')
  const hull=hullShape(ship),otherHull=hullShape(other)
  let leastGap=Infinity
  const arrows=nodes.find(o=>o.isGroup&&o.children.some(p=>p.material?.uniforms?.marks))
  const paths=nodes.filter(o=>o.name==='route-solid')
  const dashed=nodes.filter(o=>o.name==='route-dashed')
  assert(paths.length===2&&dashed.length===2,'未加载两条航线及对照')
  paths.forEach((path,i)=>{
    assert.equal(path.geometry,dashed[i].geometry,'同一航线的实线与虚线几何不一致')
    assert.equal(path.userData.curve,dashed[i].userData.curve,'同一航线的实线与虚线路径不一致')
    const {position,uv}=path.geometry.attributes
    const curve=path.userData.curve,half=position.count/2
    for(let k=0;k<half;k++){
      const center=curve.getPointAt(k/(half-1))
      near((position.getX(k)+position.getX(k+half))/2,center.x,'航线带偏离船舶横坐标',.0001)
      near((position.getZ(k)+position.getZ(k+half))/2,center.z,'航线带偏离船舶纵坐标',.0001)
      assert(uv.getY(k)*uv.getY(k+half)<0,'线带未跨过中线')
    }
  })
  shipClearance(w,paths)
  near(paths[1].userData.curve.getLength()/paths[0].userData.curve.getLength(),810/720,'绕行与直航的几何长度比',.002)
  function measure(s){
    const r=trip(s)
    w.update(s)
    const speed=s.knots+(s.route?0:(s.east?1:-1)*s.drift)
    near(r.speed,speed,'船速与洋流合成')
    near(r.distance,s.route?810:720,'航线长度')
    near(r.speed*r.hours,r.distance,'航程守恒')
    near(r.fuel,r.hours*1.2*(s.knots/16)**3,'燃油量')
    near(r.progress,Math.min(1,s.t*90*speed/r.distance),'实际位置与用时')
    assert(r.hours<=90&&r.hours>0&&r.fuel>0)
    assert.equal(arrows.visible,Boolean(s.drift))
    for(const band of arrows.children){
      const a=band.geometry.attributes.position
      assert(a.getX(120)>a.getX(0),'航线洋流应朝东')
      assert.equal(band.material.uniforms.arrows.value,+s.arrows)
      near(band.material.uniforms.speed.value,s.drift*.114,'流带速度')
    }
    assert.equal(paths.filter(o=>o.visible).length,1)
    assert(paths[s.route].visible,'实线没有跟随所选航线')
    assert(!dashed[s.route].visible&&dashed[1-s.route].visible,'虚线没有跟随对照航线')
    const curve=paths[s.route].userData.curve
    const point=curve.getPointAt(s.east?r.progress:1-r.progress)
    near(ship.position.x,point.x,'船的横向位置')
    near(ship.position.z,point.z,'船的纵向位置')
    assert(Math.cos(ship.rotation.y)*(s.east?1:-1)>0,'船艏反向')
    const alt=s.route?0:1,comparison=trip({...s,route:alt})
    const q=paths[alt].userData.curve.getPointAt(s.east?comparison.progress:1-comparison.progress)
    near(other.position.x,q.x,'对照船的横向位置')
    near(other.position.z,q.z,'对照船的纵向位置')
    assert(Math.cos(other.rotation.y)*(s.east?1:-1)>0,'对照船船艏反向')
    assert(ship.visible&&other.visible,'对照航行时两艘船均应可见')
    for(const [vessel,leg] of [[ship,r],[other,comparison]]){
      const wake=vessel.children.find(o=>o.isGroup)
      assert.equal(wake.visible,leg.progress>0&&leg.progress<1,'在泊位时不能出现尾流')
    }
    const gap=shipGap(ship,other,hull,otherHull)
    if(gap<=0)assert.fail('两艘货轮船身重叠 '+JSON.stringify({s,gap}))
    leastGap=Math.min(leastGap,gap)
    if(!s.t||s.t===1){
      near(ship.position.x,other.position.x,'同港靠泊的两船应在同一港口')
      assert(Math.abs(ship.position.z-other.position.z)>hull[1]+otherHull[1],'两船共用同一泊位')
    }
    const target=w.pose(2,s).target
    near(target[0],point.x,'跟拍中心偏离船舶')
    near(target[2],point.z,'跟拍中心偏离船舶')
    totals.voyage++
    return [...ship.position.toArray(),ship.rotation.y,r.progress]
  }
  for(const east of both)for(let knots=12;knots<=20;knots++)for(let drift=0;drift<=4;drift++){
    const start={mode:'voyage',east,knots,drift,time:2.5,arrows:true}
    const direct=trip({...start,route:0,t:1}),bypass=trip({...start,route:1,t:1})
    if(east||!drift)assert(direct.hours<bypass.hours,'顺流或无流时直航更快')
    if(!east&&drift>knots/9)assert(bypass.hours<direct.hours&&bypass.fuel<direct.fuel,'逆流足够强时绕行反而更快')
    for(const route of [0,1]){
      const s={...start,route,t:.25}
      let last=(east?-104:104)
      for(let k=0;k<=360;k++){
        const [x]=measure({...s,t:k/360})
        assert((x-last)*(east?1:-1)>=-1e-5,'船舶倒退')
        last=x
      }
      near(last,east?104:-104,'未到终港')
      for(const arrival of [direct.hours,bypass.hours])measure({...s,t:arrival/90})
      replay(measure,{...s,t:.25})
      checkView(w,s)
      measure({...s,t:.5,arrows:false})
    }
  }
  totals.minimumHullGap=Number(leastGap.toFixed(3))
}

function fishChecks(){
  const w=fish(), nodes=w.root.children
  const [north,south]=nodes
  const food=nodes.filter(o=>o.isInstancedMesh)
  assert.equal(food.length,4,'缺少营养盐、浮游植物、浮游动物或鱼群')
  const vessels=nodes.filter(o=>o.isGroup&&o!==north&&o!==south)
  const wind=south.getObjectByName('peru-coastal-wind')
  const directions=wind.geometry.attributes.flowDir
  for(let i=0;i<directions.count;i++)assert(directions.getZ(i)<0,'秘鲁沿岸风应向北吹')
  const water=(region)=>{
    const surfaces=[]
    region.traverse(o=>{if(o.material?.uniforms?.bloom)surfaces.push(o.material.uniforms)})
    assert(surfaces.length,'渔场缺少水色模型')
    return surfaces
  }
  const oceans=[water(north),water(south)]
  function measure(s){
    w.update(s)
    const labels=checkView(w,s)
    assert.equal(north.visible,!s.peru)
    assert.equal(south.visible,s.peru)
    const region=s.peru?south:north
    const [nutrition,plankton,school]=metrics(s)
    const power=.42+.29*s.power,feed=.23+.385*s.power
    for(const surface of oceans[Number(s.peru)]){
      near(surface.bloom.value,plankton.ratio,'浮游植物与水色进度不同步')
      near(surface.front.value/power,nutrition.ratio/feed,'营养补给与锋区变化不同步')
      assert.equal(surface.northern.value,+!s.peru,'渔场剖面未切换')
      vessels.forEach((v,i)=>near(surface.wakes.value[i].w,v.visible?v.scale.x:0,'渔船与尾迹脱节'))
    }
    assert.equal(wind.visible&&south.visible,s.peru&&s.arrows,'秘鲁风带显示错误')
    assert.equal(labels.includes('沿岸风'),s.peru&&s.arrows,'沿岸风标注未同步')
    assert.equal(labels.includes('表水离岸'),s.peru&&s.arrows&&s.t>.12,'离岸输送标注未同步')
    assert.equal(labels.includes('富营养冷水上涌'),s.peru&&s.t>.24,'上涌标注未同步')
    assert.equal(labels.includes('锋区混合'),!s.peru&&s.t>.24,'锋区标注未同步')
    const ribbons=region.children.filter(o=>o.material?.uniforms?.fade)
    assert(ribbons.length>0,'没有流向示意')
    if(!s.arrows)assert(ribbons.every(o=>o.material.uniforms.fade.value===0),'隐藏流向失效')
    if(s.t===1){
      if(s.peru)assert(labels.some(l=>l.includes('上涌'))&&labels.includes('表水离岸')===s.arrows)
      else assert(labels.includes('日本暖流')&&labels.includes('千岛寒流'))
      assert(labels.includes('鱼群')&&labels.includes('浮游生物'))
      if(s.arrows){
        const ends=ribbons.map(o=>{
          const a=o.geometry.attributes.position
          return [a.getX(a.count-1)-a.getX(0),a.getY(a.count-1)-a.getY(0),a.getZ(a.count-1)-a.getZ(0)]
        })
        if(s.peru){
          assert(ends.some(([x,y])=>x<0&&Math.abs(y)<.1),'近岸表水应向外海流')
          assert(ends.some(([,y])=>y>1.5),'缺少深水上升')
        }else{
          assert(ends.some(([x,,z])=>x>3&&z>1)&&ends.some(([x,,z])=>x< -3&&z>1),'寒暖流未从相对两侧汇入锋区')
        }
      }
    }
    totals.fish++
    const counts=food.map(o=>matrixCount(o,true))
    for(const [metric,i] of [[nutrition,0],[plankton,1],[school,3]]){
      if(!metric.ratio)assert.equal(counts[i],0,metric.name+'提前出现')
      if(metric.ratio>.05)assert(counts[i]>0,metric.name+'有读数但无实体')
    }
    return [...counts,vessels.filter(o=>o.visible).length]
  }
  for(const peru of both){
    const finals=levels.map(power=>{
      const s={mode:'fish',peru,power,arrows:true,time:3}
      const seen=[Infinity,Infinity,Infinity,Infinity]
      let prev=measure({...s,t:0})
      assert(prev.every(n=>n===0),'渔场形成前已有鱼群或渔船')
      assert.deepEqual(measure({...s,t:0,arrows:false}),prev,'隐藏风带后形成起点变化')
      for(let i=1;i<=40;i++){
        const now=measure({...s,t:i/40})
        seen.forEach((_,j)=>{
          if(now[j])seen[j]=Math.min(i,seen[j])
          assert(now[j]>=prev[j],'同一时相推进时集聚量不应后退')
        })
        prev=now
      }
      assert(seen[0]<seen[1]&&seen[1]<seen[2]&&seen[2]<seen[3]&&seen[3]<Infinity,'检查食物链出现顺序')
      assert.deepEqual(measure({...s,t:1,arrows:false}),prev,'隐藏箭头不应影响食物网')
      replay(measure,{...s,t:.68})
      return prev
    })
    finals[2].forEach((_,j)=>assert(finals[0][j]<finals[1][j]&&finals[1][j]<finals[2][j],'强度与生物/船舶数量不符'))
  }
}

// 记录送到画布上的印章中心，核对与模型坐标的一致性，不模拟浏览器渲染。
function spillChecks(){
  const stamps=[]
  const context={createRadialGradient:()=>({addColorStop(){}}),fillRect(){},
    clearRect(){stamps.length=0},drawImage(img,x,y){stamps.push([x+img.width/2,y+img.height/2])}}
  const old=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>context})}
  let w
  try{w=spill()}finally{if(old===undefined)delete globalThis.document;else globalThis.document=old}
  const film=w.root.children.find(o=>o.material?.uniforms?.mask)
  const mask=film.material.uniforms.mask.value
  const flow=w.root.getObjectByName('drift-current'),wind=w.root.getObjectByName('drift-wind')
  // PlaneGeometry 转到水平面以后，北端的 uv.y=1；只允许一次翻转。
  const inverse=/1\.\s*-\s*v\.y/.test(film.material.fragmentShader)
  assert.notEqual(mask.flipY,inverse,'漂移贴图南北反向')
  function measure(s){
    const r=drift(s)
    w.update(s)
    checkView(w,s)
    const target=w.pose(2,s).target
    near(target[0],r.trackX,'油膜追踪点横向位置')
    near(target[2],r.trackZ,'油膜追踪点纵向位置')
    const labels=w.pins(s)
    const source=labels.find(p=>p.name==='泄漏点')
    near(source.at[0],-2,'泄漏点应留在油轮')
    near(source.at[2],startZ,'泄漏点应留在起始海域')
    const track=labels.find(p=>p.name==='油膜追踪点')
    assert.equal(Boolean(track),s.t>.16,'追踪点标注与进度不符')
    if(track){
      near(track.at[0],target[0],'追踪点标注偏离镜头')
      near(track.at[2],target[2],'追踪点标注偏离镜头')
    }
    const data=metrics(s)
    for(const [metric,count] of [[data[0],r.near],[data[1],r.landed]]){
      near(metric.ratio,count/amount,'累计触岸或源区留存比例错误')
      assert.equal(metric.value==='0%',count===0,'尚有示踪物却显示 0%')
      assert.equal(metric.value==='100%',count===amount,'尚未全部到达却显示 100%')
    }
    assert.equal(flow.visible,Boolean(s.currentSpeed))
    assert.equal(flow.children[0].material.uniforms.arrows.value,+s.arrows)
    assert.equal(wind.visible,Boolean(s.wind&&s.arrows))
    if(flow.visible)assert(new Vector3(1,0,0).applyQuaternion(flow.quaternion).x*s.currentSpeed>.99,'洋流箭头错误')
    if(wind.visible){
      const a=wind.geometry.attributes.flowDir
      for(let i=0;i<a.count;i++)assert(a.getZ(i)<0,'风向应向岸')
      near(wind.material.uniforms.travel.value,s.time*2.2*s.wind,'风带推进速度')
    }
    assert.equal(stamps.length,amount,'送入画布的示踪物数目')
    const {width,height}=film.geometry.parameters
    stamps.forEach(([x,z],i)=>{
      near((x/mask.image.width-.5)*width+film.position.x,r.points[2*i],'膜面横坐标')
      near((z/mask.image.height-.5)*height+film.position.z,r.points[2*i+1],'膜面纵坐标')
    })
    return r
  }
  for(const currentSpeed of signs)for(const spread of both){
    let last=0
    for(const wind of levels){
      const s={mode:'spill',currentSpeed,spread,wind,time:2,arrows:true}
      const first=measure({...s,t:0})
      assert(first.near===amount&&first.landed===0&&Math.abs(first.x)<.1&&Math.abs(first.z-startZ)<.1,'油膜起点错误')
      const stuck=new Map()
      let prev=0, ahead=first
      for(let k=0;k<=384;k++){
        const r=ahead
        ahead=k===384?r:drift({...s,t:(k+1)/384})
        assert.equal(r.landed,r.west+r.central+r.east)
        assert(r.landed>=prev&&r.landed<=amount,'搁浅总量不守恒')
        prev=r.landed
        assert(r.trackZ>beach(r.trackX)+.2,'追踪点落在岸内或岸线裁切带')
        assert(Math.hypot(r.trackX-ahead.trackX,r.trackZ-ahead.trackZ)<.3,'跟踪镜头突然跳动')
        let central=0,west=0,east=0,close=0,xSum=0,zSum=0,nearest=Infinity
        for(let i=0;i<amount;i++){
          const x=r.points[2*i],z=r.points[2*i+1],gap=z-beach(x)
          nearest=Math.min(nearest,(x-r.trackX)**2+(z-r.trackZ)**2)
          assert(gap>=-1e-5,'示踪物越过岸线')
          if(stuck.has(i))near(x,stuck.get(i),'已搁浅示踪物再次移动')
          // Float32 误差内的极近岸点，需再看下一时刻是否静止才能判定搁浅。
          if(Math.abs(gap)<4e-6&&x===ahead.points[2*i]&&z===ahead.points[2*i+1]){
            if(x< -13)west++;else if(x>13)east++;else central++
            stuck.set(i,x)
          }
          if(x*x+(z-startZ)**2<=36)close++
          xSum+=x;zSum+=z
        }
        near(xSum/amount,r.x,'漂移中心 x')
        near(zSum/amount,r.z,'漂移中心 z')
        assert(nearest<(stampRadius*.45)**2,'追踪位置没有可见油膜')
        if(k%96===0&&k>0&&k<384)measure({...s,t:k/384})
        if(west!==r.west||central!==r.central||east!==r.east){
          assert.fail('岸段搁浅计数 '+JSON.stringify({s,k,west,central,east,expected:[r.west,r.central,r.east]}))
        }
        assert.equal(close,r.near,'泄漏区剩余量')
        totals.spill++
        totals.shoreSamples+=amount
      }
      const end=measure({...s,t:1})
      if(!currentSpeed&&wind===2&&spread){
        assert(end.z<beach(end.x),'回归用例应包含岸内统计质心')
        assert(end.trackZ>beach(end.trackX),'不能误将岸内统计质心作为海上追踪点')
      }
      assert(end.landed>=last,'向岸风增强，搁浅数量未增加')
      last=end.landed
      if(currentSpeed!==0){
        assert(end.x*currentSpeed>20,'油膜漂移方向不符')
        if(wind>0)assert(currentSpeed>0?end.east>end.west:end.west>end.east,'下游受影响岸段错误')
      }else if(!wind){
        assert(Math.abs(end.x)<1&&Math.abs(end.z-startZ)<1,'无风无流时系统性漂移')
        if(spread)assert(end.near<drift({...s,spread:false,t:1}).near,'增强扩散未降低近区剩余量')
      }
      replay(measure,{...s,t:.69})
      assert.deepEqual(measure({...s,t:1,arrows:false}),end,'流向开关不应改变搁浅和漂移')
    }
  }
}

climateChecks()
voyageChecks()
fishChecks()
spillChecks()
console.log(JSON.stringify({three:REVISION,...totals},null,2))

