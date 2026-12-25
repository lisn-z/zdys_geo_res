// 直接检查课件生成的 Three.js 几何，无需浏览器或 WebGL 上下文。
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const result = buildSync({
  stdin: {
    resolveDir: fileURLToPath(new URL('../src/views/sponge-city/', import.meta.url)),
    contents: `
      export { city } from './scene'
      export { cutZ } from './section'
      export { stops } from './lesson'
      export { simulate, features, sample, defaults, rainNow } from './hydrology'
      export { Vector3, Box3, Raycaster, Mesh } from 'three'
    `,
  },
  alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) },
  format: 'esm', bundle: true, write: false, platform: 'node',
})
const bundle = Buffer.from(result.outputFiles[0].contents).toString('base64')
const {city, cutZ, stops, simulate, features, sample, defaults, rainNow, Vector3, Box3, Raycaster, Mesh} =
  await import('data:text/javascript;base64,' + bundle)
const planFor = mask => Object.fromEntries(features.map((key, i) => [key, Boolean(mask & (1 << i))]))
const all = (1 << features.length) - 1
let current
const scene = city(() => current)
const { root } = scene
const get = name => {
  const obj = root.getObjectByName(name)
  assert(obj, '缺少场景对象 ' + name)
  return obj
}
function render(mask = all, minute = 60, view = 0, rain = 120, time = 0, conditions=defaults) {
  const plan = planFor(mask)
  const state = {view, stage:0, progress:minute / 120, built:true, motion:true, labels:true}
  current = {plan, rain, minute, conditions, currentRain:rainNow(conditions,rain,minute),
    water:sample(simulate(plan, rain, conditions), minute), paths:true, speed:1}
  scene.frame(state, time)
  root.updateMatrixWorld(true)
  return state
}
render()

function near(value, target, message, tolerance = 1e-4) {
  assert(Math.abs(value - target) <= tolerance, message + ' 实测 ' + value + '，应为 ' + target)
}
const bounds = obj => new Box3().setFromObject(obj)
// 只展开测量范围内的实例，以免每次求交扫描远郊的数千个实例。
const zone = new Box3(new Vector3(-50,-5,-36), new Vector3(50,9,56))
let probes = 0
function makeProbe(...names) {
  const solids = []
  for (const name of names) {
    const node = get(name)
    node.geometry.computeBoundingBox()
    for (let i = 0; i < (node.isInstancedMesh ? node.count : 1); i++) {
      const item = new Mesh(node.geometry, node.material)
      if (node.isInstancedMesh) node.getMatrixAt(i,item.matrixWorld)
      item.matrixWorld.premultiply(node.matrixWorld)
      const box = item.geometry.boundingBox.clone().applyMatrix4(item.matrixWorld)
      if (box.intersectsBox(zone)) solids.push({item, box})
    }
  }
  const ray = new Raycaster()
  return (x,z,y = 1.5,dy = -1,dz = 0) => {
    probes++
    const hits = []
    ray.set(new Vector3(x,y,z), new Vector3(0,dy,dz))
    for (const {item,box} of solids) if (ray.ray.intersectsBox(box)) item.raycast(ray,hits)
    assert(hits.length, '射线落空 ' + [x,y,z])
    return hits.sort((a,b) => a.distance - b.distance)[0].point
  }
}
const road = makeProbe('道路与跨江桥 · 方构件', '城区 · 路网与树池')
const bridge = makeProbe('过街高架与引道路面')
function checkLane(x,z) {
  const y = road(x,z).y
  assert(y >= .029 && y <= .068, '路面断开或被阻挡 ' + [x,y,z])
}
for (const offset of [-2.26,-1.1,0,1.1,2.26]) {
  for (const z of [-30,0,27]) for (let i = -490; i <= 490; i++) checkLane(i/10+.021,z+offset)
  for (const x of [-42,-14,14,42]) {
    for (let i = -350; i < (Math.abs(x) === 42 ? 550 : 270); i++) checkLane(x+offset,i/10+.021)
  }
}
// 连续测量引道和桥面，容许分段近似的高度误差及路面标线的厚度。
for (const offset of [-2.26,-1,1,2.26]) {
  for (let i = 0; i < 248; i++) {
    const z = -27.4 + (i+.5)/10
    const t = Math.min(1, (z+27.4)/9, (-2.6-z)/9)
    near(bridge(28+offset,z,4).y,.03+2.27*t*t*(3-2*t),'过街高架 ' + z,.006)
  }
}
// 车道中心线之外，再查路缘及两岸接缝，避免从侧面看穿路基。
for(const side of [-1,1]){
  for(const z of [-27.3,-24,-17.1,-15,-12.9,-2.7,2.7,8.1,24.3]){
    for(const x of [44.605,44.65,44.7,44.88])assert(road(side*x,z).y>=.029,'外侧路缘断开')
  }
  for(const x of [38.91,38.96,39,39.1,39.2,39.31]){
    assert(road(side*x,29.74).y>=-.001,'引桥和岸墙接缝穿空')
  }
}
const river = get('城市河道')
const water = makeProbe('城市河道')
const surface = water(0,40.5).y
near(surface,-2.64,'江面')
for (const x of [-48,-36,-8,0,27,48]) {
  for (const dir of [-1,1]) {
    const shore = road(x,40.5,surface,0,dir).z
    near(shore,40.5+dir*10.425,'江面与护岸衔接')
    near(water(x,shore).y,surface,'江面覆盖至岸墙')
  }
}
const arch = makeProbe('道路与跨江桥 · 连杆')
for (const x of [-42,42]) {
  for (const z of [31,50]) {
    assert(road(x,z,-4,1).y < surface, '桥墩未伸入水中')
    near(road(x,z,-1.1,1).y,-.77,'桥墩上方盖梁')
  }
  for (const d of [-2.75,2.75]) assert(arch(x+d,40.45,7).y > 5,'桥拱缺失')
}
console.log('主路、引道、两座跨江桥与两岸连续')

const facilities = {
  roof:['住宅庭院 · 海绵设施','住宅庭院 · 硬质设施'],
  garden:['钟楼商街 · 海绵设施','钟楼商街 · 硬质设施'],
  bridge:['高架绿廊 · 海绵设施','高架绿廊 · 硬质设施'],
  wetland:['滨河湿地','普通街心公园'],
  paving:['透水砖与砾石层','普通石板'],
  plaza:['下沉广场','平地广场'],
  storage:['落水管与回用喷头'],
}
function shown(name,expected) {
  let item = get(name)
  while (item && item.visible) item = item.parent
  assert.equal(!item,expected, name + ' 显隐与方案不符')
}
// 混合方案也要核对，防止相邻设施共用开关或旧水面残留。
for (let mask = 0; mask <= all; mask++) {
  const state = render(mask)
  const {plan,water:h} = current
  near(h.input,h.soaked+h.stored+h.reused+h.out+h.ponded,'场景用水量守恒')
  for (const key of features) {
    const [after,before] = facilities[key]
    shown(after,plan[key])
    if (before) shown(before,!plan[key])
    assert(h.level[key] >= 0 && h.level[key] <= 1)
    if (!plan[key]) near(h.level[key],0,key+' 未启用时蓄量')
  }
  shown('广场蓄水面',plan.plaza)
  shown('雨水花园暂存水面',plan.garden)
  shown('桥下绿带滞水',plan.bridge)
  shown('街区土层剖面',false)
  assert.deepEqual(scene.pins(state).map(pin => pin.name),
    stops.map(stop => stop.key === 'outlet' || plan[stop.key] ? stop.name : stop.old))
  render(mask,60,3)
  assert.equal(scene.clippingPlanes[0].constant,cutZ)
  shown('街区土层剖面',true)
  shown('城市河道',false)
  shown('地下回用设施',plan.storage)
  shown('步道蓄渗层',plan.paving)
  shown('广场路基',!plan.plaza)
  shown('公园地基',!plan.wetland)
}
console.log(all+1, '种方案的设施、标注和剖面切换一致')

render()
assert(scene.clippingPlanes[0].constant > 51)
const stairs = makeProbe('多级台阶 · 方构件')
const steps = []
for (let i=0; i<=5; i++) {
  const y = .07 - .263*i
  for (const sign of [-1,1]) {
    near(stairs(5+sign*(5.5-.47*(i+.5)),13.6).y,y,'广场横向台阶')
    near(stairs(5,13.6+sign*(5-.47*(i+.5))).y,y,'广场纵向台阶')
  }
  steps.push(y)
}
const ground = makeProbe('湿地岸坡')
for(const x of [-39.39,-16.61])for(const z of [2.61,24.39])near(ground(x,z).y,.13,'湿地街角缺口',.002)
const bank = []
for (let i=0; i<20; i++) {
  const angle = i*Math.PI/10
  for (let r=.2; r<=8.8; r+=.2) bank.push(ground(-28+r*Math.cos(angle),13.5+r*Math.sin(angle)).y)
}
let maxFlooded = 0
let dry = 0, peak = 0
for (const minute of [0,2,7,12.5,20,40,59.9,60,61,85,120]) {
  render(all,minute)
  const {level} = current.water
  shown('街区降雨',minute>0 && minute<60)
  shown('雨后灌溉',minute>=60 && level.storage>0)
  shown('广场蓄水面',level.plaza>.0001)
  if (level.plaza>.0001) {
    const waterY = bounds(get('广场蓄水面')).max.y
    near(waterY,-1.238+1.181*level.plaza,'广场水位')
    assert(waterY > steps[5] && waterY < steps[0])
    maxFlooded = Math.max(maxFlooded,steps.filter(y => y < waterY).length)
  }
  const lake = bounds(get('湿地水面'))
  near(lake.max.y,-.928+.78*level.wetland,'湿地水位')
  const submerged = bank.filter(y => y < lake.max.y).length
  if (minute===0) dry = submerged
  if (minute===60) peak = submerged
  near(get('雨水花园暂存水面').position.y,-.402+.387*level.garden,'雨水花园水位')
  near(get('桥下绿带滞水').position.y,.365+.11*level.bridge,'桥下绿带水位')
  render(all,minute,3)
  for (const [name,bottom,height,levelKey] of [['孔隙含水',-1.61,1.56,'paving'],['回用池存水',-5.89,5.16,'storage']]) {
    const box = bounds(get(name))
    shown(name,level[levelKey]>0)
    assert(box.max.z <= cutZ,name+' 位于裁切面之外')
    near(box.min.y,bottom,name+' 底面应固定')
    near(box.max.y,bottom+height*level[levelKey],name+' 水位随蓄量变化')
    if (levelKey==='storage') near(get('回用池水位').position.y,box.max.y,'水位线应贴合水面')
  }
}
assert.equal(maxFlooded,5)
assert(peak>dry && peak<bank.length,'湿地水面应向岸坡展开')
// 从剖切面向内发射光线，确认观测到的是孔隙水和水池，而非前方的基底或土层。
for (const mask of [all,0]) {
  render(mask,60,3)
  const samples = [
    [-14,-1.71,'雨水管水位'],
    [14,-1.71,'雨水管水位'],
    ...(mask ? [[5,-.88,'广场剖面水体'],[-28,-1.21,'湿地剖面水体'],[-6.4,-.88,'孔隙含水'],[27.6,-3.6,'回用池存水'],[27.6,-5.8,'回用池存水']] :
      [[5,-.4,'广场路基'],[-28,-.35,'公园地基']]),
  ]
  for (const [x,y,expected] of samples) {
    probes++
    const ray = new Raycaster(new Vector3(x,y,cutZ),new Vector3(0,0,-1),0,1.4)
    const hits = []
    root.traverseVisible(obj => { if (obj.isMesh) obj.raycast(ray,hits) })
    assert.equal(hits.sort((a,b) => a.distance-b.distance)[0]?.object.name,expected,'剖面遮挡 '+[x,y])
  }
}
console.log('台阶淹没、湿地岸坡、剖面蓄水高度及可见性符合预期')

// 同一时间轴依次推进至两艘船经过各自前方桥跨的时刻。
const boats = root.children.filter(obj => obj.name==='滨江渡船')
const outlets = root.children.filter(obj => obj.name==='排口水舌')
assert.equal(boats.length,2)
assert.equal(outlets.length,2)
for (const [i,x,time] of [[1,42,64/1.44],[0,-42,64/1.1]]) {
  render(0,42,0,120,time)
  const boat = boats[i]
  assert(boat.visible)
  near(boat.position.x,x,'渡船过桥位置')
  const hull = bounds(boat)
  assert(hull.min.y < surface && hull.max.y > surface,'船身必须部分浸没')
  for (const z of [hull.min.z,boat.position.z,hull.max.z]) {
    const underside = road(x,z,-1.8,1).y
    near(underside,-.63,'桥底净高')
    assert(underside - hull.max.y > .1,'桅杆碰桥')
  }
  for (const stream of outlets) {
    assert(stream.visible)
    const box = new Box3().setFromObject(stream,true)
    near(Math.abs((box.min.x+box.max.x)/2),14,'水舌与排口横向对齐')
    assert(box.max.y < -.29 && box.max.y > -1.13 && box.min.z <= 30.34,'排口水舌脱离格栅')
    assert(box.min.y < surface && box.max.z > 30.4,'排口未落入江面')
  }
}
render(all,60,0,0,60)
for (const stream of outlets) assert(!stream.visible,'无降雨且无积水时仍在排水')
shown('街区降雨',false)
assert(river.visible)
console.log('渡船净高与两处排口检查通过，共', probes,'次射线测量')

// 来回切换时间和环境，直接核对可见网格，不以面板数值替代场景检查。
let combinations=0
for (const tide of [0,1,2]) for (const pump of [true,false]) for (const clog of [false,true]) {
  for(const pattern of [0,1,2,3]){
    const conditions={...defaults,tide,pump,clog,pattern,filter:pump,worn:clog}
    for(const minute of [0,21,60,10,pattern===3?2930:90]){
      render(0,minute,0,120,60,conditions)
      const h=current.water
      near(river.position.y,h.sea,'江面高程')
      near(get('对岸浮码头').position.y,h.sea,'浮码头水位')
      near(get('防倒灌闸板').position.y,tide===2?-.18:.92,'高潮闭闸')
      shown('泵排水舌',h.pumped>0)
      shown('泵排方向',h.pumped>0)
      shown('生态岸线',conditions.filter)
      for(const stream of outlets) assert.equal(stream.visible,h.gravity>0)
      shown('雨水篦子堵塞',clog)
      shown('检查井冒溢',h.overflow>0&&!clog)
      shown('篦子周边积水',h.overflow>0&&clog)
      shown('街区降雨',current.currentRain>0)
      shown('下穿临时封路',h.passCm>=20)
      shown('门外积水',h.metroOutsideCm>0)
      shown('漫过门槛的水',h.metroOutsideCm>10)
      shown('站内平台积水',h.metroCm>0)
      combinations++
    }
  }
}
const plots=[[-61.4,-7.3],[-61.4,18.8],[47,-11.7]]
// 最低硬化率同时显示两组草地。树池和草地不得侵占任一滞留带的开口。
render(all,45,0,60,0,{...defaults,hard:0,strip:true})
const plots3D=plots.map(([x,z])=>new Box3(new Vector3(x-1.05,.08,z-3.6),new Vector3(x+1.05,.25,z+3.6)))
let lawn=0,planters=0
root.traverseVisible(node=>{
  if(!node.isInstancedMesh)return
  const grass=node.name==='植被与自然土 · 方构件'
  if(!grass&&node.name!=='建筑、道路与行道树 · 方构件')return
  node.geometry.computeBoundingBox()
  const matrix=node.matrixWorld.clone()
  for(let i=0;i<node.count;i++){
    node.getMatrixAt(i,matrix)
    const box=node.geometry.boundingBox.clone().applyMatrix4(matrix.premultiply(node.matrixWorld))
    if(grass)lawn++
    else {
      const size=box.getSize(new Vector3())
      if(Math.abs(size.x-1.26)>.01||Math.abs(size.z-1.26)>.01)continue
      planters++
    }
    for(const plot of plots3D)assert(!plot.intersectsBox(box),node.name+' 盖住滞留带 '+box.min.toArray())
  }
})
assert(lawn&&planters,'未采集到草地与树池')
for(const site of [0,1,2]) for(const wet of [true,false]){
  const c={...defaults,site,strip:true,board:true,estate:true,park:true,worn:true,tide:2}
  for(const minute of [0,60,1,36,12]){
    render(all,minute,0,wet?120:0,60,c)
    const h=current.water
    shown('生物滞留带',true)
    const bed=get('生物滞留带')
    near(bed.position.x,plots[site][0],'选址 x')
    near(bed.position.z,plots[site][1],'选址 z')
    shown('滞留带存水',h.stripLevel>0)
    shown('地铁防汛挡板',true)
    shown('漫过门槛的水',h.metroOutsideCm>45)
    shown('花园入口淤积',true)
    shown('下沉活动场',true)
    shown('平地公园',false)
    shown('小区硬地',false)
    shown('改造庭院',true)
    shown('庭院静蓄水',h.estateLevel>0)
    shown('公园调蓄水面',h.parkLevel>0)
    shown('晴天活动',!current.currentRain&&!h.parkLevel&&!h.roads)
    combinations++
  }
}
const flow=new Set()
for(const minute of [60,0,12,61,90,120,40]){
  render(0,minute,3,60,60,{...defaults,vault:true})
  const h=current.water
  shown('调蓄池存水',h.vaultLevel>0)
  shown('分流与缓排',h.vaultFlow!==0)
  shown('调蓄支管水流',h.vaultFlow!==0)
  flow.add(Math.sign(h.vaultFlow))
  const box=bounds(get('调蓄池存水'))
  near(box.min.y,-7.87,'池底')
  near(box.max.y,-7.87+h.vaultLevel*5.35,'调蓄池水深')
  near(get('调蓄池水位').position.y,box.max.y,'调蓄池水面线')
  assert(box.max.z<cutZ,'调蓄池被裁掉')
  for(const arrow of get('地下调蓄池').children.filter(o=>o.name==='分流与缓排')){
    if(arrow.visible)assert(Math.cos(arrow.rotation.z)*arrow.position.x*h.vaultFlow<0,'调蓄支管流向相反')
  }
  combinations++
}
assert.equal(flow.size,3,'需覆盖进水、持平、退水')
// 先推过每一处临界点，再往回拖，检查路障、挡板、冒水、回用和排口是否滞留。
for(const minute of [0,.1,23.8,23.9,29.7,29.8,35.7,35.8,59.9,60,60.1,105.9,106,106.1,120,60,59.9,35.8,35.7,29.8,29.7,23.9,23.8,0]){
  render(0,minute,0,60,minute)
  const cm=minute<=60?.42*minute:minute<106?Math.max(0,25.2-.55*(minute-60)):0
  // 末分钟用剩余体积计算退水，最后 0.1 分钟仍有少量积水。
  const wet=minute>0&&minute<106
  shown('街区降雨',minute>0&&minute<60)
  shown('检查井冒溢',minute>0&&minute<60)
  shown('低洼路面积水',wet)
  shown('排口水舌',wet)
  shown('漫过门槛的水',cm>10)
  shown('下穿临时封路',1.6*cm>=20)
  shown('西侧低洼路封闭',cm>=15)
  shown('东侧低洼路封闭',cm>=30)
  combinations++
}
for(const minute of [0,59.9,60,60.1,91.9,92,92.1,120,91.9,59.9]){
  const on=minute>=60&&minute<92
  render(all,minute,0,10,minute)
  shown('雨后灌溉',on)
  render(all,minute,3,10,minute)
  shown('回用方向',on)
  shown('回用池存水',minute>0&&minute<92)
  combinations+=2
}
// 强降雨下各档必然满负荷。检查管径和自排水舌，不让额定能力更高时外观仍封顶在中档。
let oldDiameter=0,oldReach=0,oldWidth=0
for(const drain of [0,1,2]){
  const c={...defaults,drain}
  render(0,45,0,120,10,c)
  const box=new Box3().setFromObject(outlets[0],true),width=box.max.x-box.min.x
  assert(box.max.z>oldReach&&width>oldWidth,'排口射程或宽度没有随能力增加')
  oldReach=box.max.z;oldWidth=width
  render(0,45,3,120,10,c)
  const pipe=get('雨水管水位'),diameter=pipe.scale.x
  assert(diameter>oldDiameter,'切换管网能力时断面大小未变化')
  near(diameter,get('雨水管断面').scale.x,'断面与水面不同步')
  oldDiameter=diameter
  shown('低洼路面积水',true)
  near(get('低洼路面积水').material.uniforms.sectionZ.value,cutZ,'剖面水层裁切错误')
  combinations+=2
}
for(const soil of [0,1,2]){
  render(all,45,3,60,15,{...defaults,soil})
  const seep=root.children.filter(o=>o.name==='步道下渗'&&o.visible)
  assert.equal(seep.length,3-soil,'下渗箭头与土壤湿度不符')
  near(current.water.pavingSeep,1.65*[1.5,1,.3][soil],'原土入渗速率')
  for(const hard of [0,2,1,0]){
    render(all,45,0,60,15,{...defaults,soil,hard})
    shown('街旁草地 1',hard===0)
    shown('街旁草地 2',hard!==2)
    combinations++
  }
  combinations++
}
for(const tide of [0,1,2])for(const vault of [true,false])for(const board of [false,true])for(const clog of [true,false]){
  const c={...defaults,tide,vault,board,clog}
  for(const minute of [59.9,60,60.1,119.9,25,2,0,35,15,55]){
    render(0,minute,0,120,minute,c)
    const h=current.water
    const blocks=['下穿临时封路','西侧低洼路封闭','东侧低洼路封闭']
    const closures=[h.passCm>=20,h.streetCm>=15,h.streetCm>=30]
    blocks.forEach((name,i)=>shown(name,closures[i]))
    assert.equal(blocks.reduce((sum,k)=>sum+Number(get(k).visible),0),h.roads,'场景封路数与水深判据不符')
    shown('漫过门槛的水',h.metroOutsideCm>(board?45:10))
    shown('地铁防汛挡板',board)
    render(0,minute,3,120,minute,c)
    shown('雨水管水位',h.pipeLevel>0)
    shown('调蓄支管水流',vault&&h.vaultFlow!==0)
    shown('调蓄池存水',vault&&h.vaultLevel>0)
    shown('步道下渗',false)
    combinations+=2
  }
}
// 同一剖切位置有无地下池时均须保持入渗终点在原土内。
for(const vault of [false,true,false,true]){
  render(all,45,3,95,45,{...defaults,vault,soil:0})
  const arrows=root.children.filter(o=>o.name==='步道下渗'&&o.visible)
  assert.equal(arrows.length,3)
  for(const arrow of arrows){
    const box=bounds(arrow)
    near(box.min.y,vault?-2.05:-4.1,'步道箭头终点')
    if(vault)assert(box.min.y>-2.18,'入渗箭头穿入密闭池')
  }
  combinations++
}
for(const minute of [0,10,59.9,60,60.1,90,120,0])for(const mask of [all,0]){
  render(mask,minute,0,120,minute)
  const wet=minute>0&&minute<60
  shown('普通屋面直排',!mask&&wet)
  shown('绿屋面汇流',!!mask&&wet)
  shown('绿屋顶落水管缓排',!!mask&&minute>0)
  shown('广场临时围栏',!!mask&&minute>0)
  combinations++
}
for(const [t,rain,mask,c,object] of [
  [90,50,0,{pattern:1},'排口水舌'],
  [120,25,0,{drain:0,vault:true,soil:2},'调蓄支管水流'],
  [90,50,all,{pattern:1,soil:0,worn:true},'步道下渗'],
]){
  for(const minute of [t-.1,t,t-.1,t]){
    render(mask,minute,object==='排口水舌'?0:3,rain,minute,{...defaults,...c})
    shown(object,minute<t)
    combinations++
  }
}
for(const t of [65.9,66,66.1,66,67]){
  render(0,t,0,35,t,{...defaults,soil:0,drain:0})
  shown('下穿临时封路',t<=66)
  render(0,t+25,0,40,t,{...defaults,soil:0,drain:0})
  shown('漫过门槛的水',t<66)
  combinations+=2
}
// 停雨不等于上游停止来水。穿插剖切、回拖、关闭路径与移除上游设施。
for(const mask of [all,0])for(const site of [0,1,2]){
  for(const [minute,view] of [[0,0],[28,0],[30,0],[35,3],[44,0],[60,0],[30,0],[0,0]]){
    const state=render(mask,minute,view,40,minute,{...defaults,site,park:true,strip:true,pattern:1,soil:2})
    const flowing=minute>0&&(minute<30||mask===all)
    for(const paths of [true,false,true]){
      current.paths=paths
      scene.frame(state,minute)
      shown('滞留带进水方向',paths&&view===0&&flowing)
      // 未改造屋面时，滞留带自身的存水仍会缓排至下游公园。
      if(minute===30&&mask===0)assert(current.water.parkInflow>0&&current.water.stripInflow===0)
      shown('公园进水方向',paths&&view===0&&current.water.parkInflow>0)
      combinations++
    }
  }
}
render(all,12,3,10)
shown('晴天活动',false)
for(const tide of [0,2])for(const minute of [0,1026,1426.2,1440,2466,2866.2,0]){
  render(all,minute,0,60,minute,{...defaults,tide,pattern:3,pump:true})
  const h=current.water
  if(minute%1440>1000)assert(h.rate>0&&h.rate<.05)
  shown('泵排方向',tide===2&&minute>0)
  shown('泵排水舌',tide===2&&minute>0)
  shown('自排方向',!tide&&minute>0)
  combinations++
}
// 回用池进水箭头不能提前变成溢流；停雨后回用支管单独工作。
for(const [pattern,rain,minute,spill] of [
  [0,120,29.9,false],[0,120,30,true],[0,120,45,true],[0,120,60,false],
  [2,60,179.7,false],[0,95,37.6,false],[0,95,38,true],[0,95,37.6,false],
  [1,100,17.95,false],[1,100,18,true],[1,100,0,false],
]){
  const state=render(all,minute,3,rain,350,{...defaults,pattern})
  const wet=current.currentRain>0
  shown('回用池溢流水',spill)
  shown('回用池溢流方向',spill)
  shown('回用池进水方向',wet&&!spill)
  shown('回用池落水管',wet)
  current.paths=false
  scene.frame(state,350)
  shown('回用池溢流水',spill)
  shown('回用池溢流方向',false)
  combinations++
}
render(0,45,3)
for(const obj of ['广场剖面水体','湿地剖面水体','回用池溢流管','回用池溢流水'])shown(obj,false)

// 打开生态岸线只能让水流经过岸段后的颗粒沉降，不能改变管内和浮岛上游的水质。
const captureSediment=filter=>{
  render(0,15,0,60,351,{...defaults,filter})
  const grains=[]
  root.traverseVisible(node=>{
    if(node.name==='随水沉降的泥沙'){
      for(let i=0;i<node.count;i++){
        const matrix=node.matrixWorld.clone()
        node.getMatrixAt(i,matrix);matrix.premultiply(node.matrixWorld)
        grains.push(Array.from(matrix.elements))
      }
    }
  })
  return {grains,outlet:get('排口水舌').material.uniforms.silt.value}
}
const raw=captureSediment(false),filtered=captureSediment(true)
assert.equal(raw.outlet,filtered.outlet)
assert.equal(filtered.grains.length,raw.grains.length)
let upstream=0,downstream=0
raw.grains.forEach((g,i)=>{
  const next=filtered.grains[i]
  if(g[12]<=16.65){assert.deepEqual(next,g);upstream++}
  else if(g[12]>17&&next[13]<g[13]&&next[0]<g[0])downstream++
})
assert(upstream&&downstream,'缺少上游对照或下游沉降')
assert.deepEqual(captureSediment(false),raw,'岸线撤除后泥沙未恢复')
console.log({upstream,downstream})
console.log('街区积水、挡水、选址、泵闸与调蓄检查通过，共',combinations,'组场景')
