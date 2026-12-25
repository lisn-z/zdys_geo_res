// node scripts/check-water-geometry.mjs
// 从课件源码在内存中加载真实三维模型，检查路面、车辆和水位，不依赖浏览器截图。
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

const result=buildSync({
  stdin:{
    resolveDir:fileURLToPath(new URL('../src/views/',import.meta.url)),
    contents:`
      export * as T from 'three'
      export {reach} from './river-ice-jam/scene'
      export {sample,defaults} from './river-ice-jam/model'
      export {surface,damZ,gateZ,tail,poolLevel,ground,axisX,channelX} from './river-ice-jam/terrain'
      export {pondX,pondZ,flatBase,inletFloor,inletZ,cutBank} from './river-ice-jam/terrain'
      export {town} from './three-gorges/town'
      export {middleLayout,eastLayout} from './south-north-water/reach-layout'
      export {works} from './south-north-water/scene'
      export {eastPosition} from './south-north-water/east'
    `,
  },
  platform:'node',format:'esm',bundle:true,write:false,
})
const {T,reach,sample,defaults,surface,damZ,gateZ,tail,poolLevel,ground,axisX,channelX,pondX,pondZ,flatBase,inletFloor,inletZ,cutBank,town,works,eastPosition,middleLayout,eastLayout}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))

function checkRoad(){
  const group=new T.Group(),update=town(group)
  const get=name=>{const obj=group.getObjectByName(name);assert(obj,name);return obj}
  const high=get('新镇沿江高架环路'),ramp=get('临时搬迁便道'),old=get('沿江旧路')
  const rail=get('便道拆除后复原的护栏和边线'),piers=get('落地桥墩与盖梁'),van=get('搬家车辆')
  const level=group.children.find(o=>o.material?.uniforms?.waterline).material.uniforms.waterline
  high.geometry.computeBoundingBox()
  const bottom=high.geometry.boundingBox.min.y
  const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0),states=[]
  group.updateMatrixWorld(true)
  update(1,true,0)
  const permanent=piers.count
  assert(permanent>0&&level.value>1&&bottom>level.value)
  for(let i=0;i<=10000;i++){
    const p=i/10000
    update(p,true,0)
    if(van.visible){
      assert(ramp.visible&&level.value===1)
      if(states.at(-1)?.car)assert(van.position.distanceTo(states.at(-1).car)<.16,'车辆跳动 '+p)
      if(i%8===0){
        ray.set(van.position,down)
        assert(ray.intersectObjects([old,ramp,high],false)[0]?.distance<.042,'车身离开路面 '+p)
      }
    }
    if(p>=.60){
      assert(!ramp.visible&&rail.visible&&piers.count===permanent,'蓄水后仍留有施工构件 '+p)
      assert(bottom>level.value&&high.parent.visible)
    }
    states.push({start:ramp.geometry.drawRange.start,count:piers.count,car:van.visible?van.position.clone():null})
  }
  for(let i=10000;i>=0;i--){
    update(i/10000,true,0)
    assert.equal(ramp.geometry.drawRange.start,states[i].start)
    assert.equal(piers.count,states[i].count)
    assert.equal(van.visible,!!states[i].car)
    if(van.visible)assert(van.position.equals(states[i].car))
  }
  update(1,false,0)
  assert(!van.visible&&!high.parent.visible&&level.value===1)
}

function checkTransfer(){
  const v={built:true,pump:true,amount:1,motion:false,stage:0,progress:0,cut:false,view:0}
  const scene=works(()=>v)
  for(const [route,layout] of [['middle',middleLayout],['east',eastLayout]]){
    v.route=route
    for(let i=-2000;i<=2000;i++){
      const z=i/10
      assert(Math.abs(layout.station(layout.world(z))-z)<1e-6)
      assert(layout.world(z+.1)>layout.world(z))
    }
    for(const z of route==='middle'?[75,-5,-45,-85]:[66,39,14,-19,-50,-84]){
      assert.equal(layout.world(z+3)-layout.world(z-3),6,'工程被拉伸 '+z)
    }
    scene.frame(v,0,0)
    const pins=scene.pins(v)
    assert(pins.find(p=>p.stage===0).at[2]-pins.find(p=>p.stage===4).at[2]>280)
  }
  v.cut=true
  const ring=scene.root.getObjectByName('当前巡查点')
  ring.geometry.computeBoundingBox()
  const size=ring.geometry.boundingBox.getSize(new T.Vector3())
  assert(Math.abs(size.x-size.z)<.001,'巡查环被拉伸')
  for(let i=0;i<=1000;i++){
    v.progress=i/1000
    scene.frame(v,i,0)
    const z=eastPosition(v.progress)
    assert(Math.abs(ring.position.z-eastLayout.world(z+Math.max(0,z-68)*1.75))<1e-5)
  }
}

function checkIce(){
  let state=sample(defaults(),0)
  const scene=reach(()=>state)
  const get=name=>{const o=scene.root.getObjectByName(name);assert(o,name);return o}
  const reservoir=get('水库调度'),sluice=get('应急分凌'),gate=get('分凌闸门叶')
  const basin=get('分凌渠与滞蓄水面'),river=get('河道与滩地水面')
  const pos=get('冬季河床、低滩与雪岭').geometry.getAttribute('position')
  const water=river.geometry.getAttribute('position')
  function findVertex(attr,x,z){
    for(let i=0;i<attr.count;i++)if(attr.getX(i)===x&&attr.getZ(i)===z)return i
    assert.fail('缺少顶点 '+[x,z])
  }
  const mouth=findVertex(pos,0,gateZ),head=findVertex(water,0,damZ),foot=findVertex(water,0,damZ-1)
  const near=(a,b)=>assert(Math.abs(a-b)<1e-5,`高程或开度不符 ${a} / ${b}`)
  // 防止自然情景出现陡壁深坑，检查半格网格的实际地形高差和分凌渠纵坡。
  near(ground(pondX,pondZ),flatBase)
  for(let z=10;z<=43;z+=.5)for(let x=-40;x<=-6;x+=.5){
    const bed=ground(x,z)
    assert(bed>=flatBase&&Math.abs(bed-ground(x+.5,z))<.5&&Math.abs(bed-ground(x,z+.5))<.5,
      '滩地突变 '+[x,z])
  }
  for(let x=0;x>=pondX;x-=.5){
    const z=Math.round(inletZ(x)*2)/2
    assert(cutBank(x,z,ground(x,z))<=inletFloor(x)+1e-5,'分凌渠尾被岸坡截断')
    assert(inletFloor(x)<inletFloor(x+.5))
  }
  const plain=basin.geometry.getAttribute('position')
  const centerPoint=findVertex(plain,pondX,pondZ)
  const posts=get('分凌区界桩')
  const orientation={view:4,stage:2}
  for(const channel of ['wide','straight','narrow']){
    for(const p of [0,.41,.65,.98,.41,0]){
      state=sample({...defaults(),defense:'divert',channel,runoff:2},p)
      scene.frame(orientation,0,0)
      assert(posts.count>=18)
      const u=basin.material.uniforms
      assert.equal(basin.visible,p>0)
      assert.equal(u.pond.value-plain.getY(centerPoint)>.005,p>.43,'滩地在水头到达前积水或关闸后失水')
      for(let k=0;k<plain.count;k++){
        const x=k%81*.5-40,z=plain.getZ(k)
        near(plain.getX(k),channelX(x,z,channel))
        // 除闸口外蓄水边界应在网格内，滩地水位不能越过网格截断处。
        if(x===-40||x<=-7&&(z===6||z===46)||x===-7&&Math.abs(z-gateZ)>=8.5||
          x>=-7&&(z===23||z===40.5))assert(plain.getY(k)>u.pond.value,'分凌水面超出岸线')
      }
    }
  }
  // 改向时检查世界坐标。各河形往返后河床和水面仍须对齐，箭头沿主槽指向下游。
  const arrows=get('河水流向'),matrix=new T.Matrix4()
  const vertices=[-53,-25,-14,-5,0,6,15,19].flatMap(z=>[-21,-8,0,8,21].map(x=>
    ({x,z,bed:findVertex(pos,x,z),river:findVertex(water,x,z)})))
  for(const channel of ['wide','straight','narrow'])for(const direction of ['south','north']){
    const sign=direction==='north'?1:-1
    const camera={view:1,stage:2}
    state=sample({...defaults(),channel,direction},.5)
    scene.frame(camera,0,0)
    scene.root.updateMatrixWorld(true)
    for(const v of vertices){
      near(pos.getX(v.bed),channelX(v.x,v.z,channel))
      near(water.getX(v.river),pos.getX(v.bed))
      near(water.getY(v.river),surface(v.z,state))
    }
    for(let i=0;i<arrows.count;i++){
      arrows.getMatrixAt(i,matrix)
      matrix.premultiply(arrows.matrixWorld)
      const p=new T.Vector3().setFromMatrixPosition(matrix)
      const z=sign*p.z
      near(p.x,axisX(z,channel))
      assert(p.y>surface(z,state))
      const vector=new T.Vector3(0,0,-1).transformDirection(matrix)
      const tangent=new T.Vector3(axisX(z-1,channel)-axisX(z+1,channel),0,-2*sign).normalize()
      assert(vector.dot(tangent)>.999,'箭头没有顺着主槽指向下游')
    }
    const pins=scene.pins(camera)
    for(const [label,lat,z] of [['上游',state.upLat,19],['下游',state.downLat,-25]]){
      const pin=pins.find(a=>a.name.startsWith(label+' '+lat+'°N'))
      assert(pin,'气温站纬度读数不符')
      near(pin.at[2],sign*z)
    }
  }
  for(const season of ['open','freeze'])for(const delay of [true,false])for(const runoff of [0,1,2]){
    const scenario={...defaults(),season,delay,runoff}
    let pond=0,storage=0
    for(let i=0;i<=1000;i++){
      const natural=sample({...scenario,defense:'none'},i/1000)
      const store=sample({...scenario,defense:'store'},i/1000)
      const divert=sample({...scenario,defense:'divert'},i/1000)
      assert(store.level<=natural.level&&divert.level<=natural.level)
      assert(store.storage>=storage-1e-9&&divert.retained>=pond-1e-9)
      assert(poolLevel(store)>tail(damZ-1,store))
      if(!delay)assert.equal(divert.gateOpen+divert.retained,0)
      if(i===640&&delay){
        assert(store.release<store.inflow&&divert.gateOpen===1)
        assert(store.level<natural.level&&divert.level<natural.level)
        if(season==='open'&&runoff===1)assert(natural.flooded&&!store.flooded&&!divert.flooded)
      }
      pond=divert.retained;storage=store.storage
    }
    // 同一视角来回切换，包括涨幅都为零的首、末帧，防止缓存沿用上一次的水面或岸坡。
    for(const p of [0,.36,.46,.64,1,.82,0]){
      const camera={view:4,stage:Math.round(p*4)}
      const pose=scene.pose(camera)
      for(const defense of ['store','divert','none']){
        state=sample({...scenario,defense},p)
        scene.frame(camera,0,0)
        assert.deepEqual(scene.pose(camera),pose)
        assert.equal(reservoir.visible,defense==='store')
        assert.equal(sluice.visible,defense==='divert')
        near(water.getY(head),surface(damZ,state))
        near(water.getY(foot),surface(damZ-1,state))
        if(sluice.visible){
          assert(pos.getY(mouth)<tail(gateZ,state))
          assert.equal(gate.position.y>0,state.gateOpen>0)
          assert.equal(basin.visible,state.retained>0)
          near(basin.material.uniforms.opening.value,state.gateOpen)
        }else near(pos.getY(mouth),ground(0,gateZ))
      }
    }
  }
}

checkRoad()
checkTransfer()
checkIce()
console.log('三峡迁建道路、南水北调沿线与凌汛防凌场景几何检查通过')
