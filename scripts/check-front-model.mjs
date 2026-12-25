// node scripts/check-front-model.mjs
// FRONT_THREE 可指定另一个 three/build/three.module.js，供隔离生产版本复测。
// 检查教学模型、气团几何和天气纹理。最终像素、镜头及点击另在浏览器检查。
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const { outputFiles } = buildSync({
  absWorkingDir: root,
  alias: { '@': root, ...(process.env.FRONT_THREE ? { three: process.env.FRONT_THREE } : {}) },
  stdin: {
    resolveDir: fileURLToPath(new URL('../src/views/frontal-system/', import.meta.url)),
    contents: `
      export * from './model'
      export { stormAt, soundAt } from './storm'
      export { briefing, series, milestones, passageTicks, tasks, taskFor, features } from './lesson'
      export { createAir } from './airflow'
      export { createAtmosphere } from './atmosphere'
      export { weatherStations } from './land-station'
      export { REVISION,Group,Vector3 } from 'three'
    `,
  },
  platform: 'node', format: 'esm', bundle: true, write: false,
})
const model = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
const { initial, frontX, warmX, coldDepth, center, weatherAt, observe, windName } = model
const modes = ['cold', 'warm', 'stationary', 'cyclone', 'high', 'frontal']
const stations = [-38, 0, 38]
const hemispheres = mode => ['cyclone', 'high', 'frontal'].includes(mode) ? [false, true] : [false]
const times = [0, .001, .249, .25, .251, .499, .5, .501, .749, .75, .751, .999, 1]
const totals = { three: model.REVISION, stations: 0, layers: 0, replays: 0, wind: 0, fronts: 0, crossings: 0, graphics: 0, graphPoints: 0, vanes: 0, calm: 0, streamSegments: 0, mirroredSamples: 0, mirroredFrames: 0 }

function observation(s, x) {
  const w = weatherAt(s, x)
  const label = [s.mode, s.t, s.humidity, s.strength, s.south, x].join('/')
  for (const key of ['temp', 'pressure', 'windX', 'windZ', 'cloud', 'rain']) {
    assert(Number.isFinite(w[key]), label + ' 非法气象值 ' + key)
  }
  assert(w.pressure > 0, label + ' 气压应为正')
  assert(w.rain >= 0 && w.rain <= 1 && w.cloud >= 0 && w.cloud <= 1, label + ' 降水或云量超出范围')
  if (w.rain > .01) assert(w.cloud > 0, label + ' 有雨无云')
  totals.stations++
  return w
}

function checkStations() {
  assert.deepEqual(model.modes, modes)
  assert.deepEqual(model.stations, stations)
  for (const mode of modes) {
    const base = initial(mode)
    assert.equal(base.mode, mode)
    assert.equal(model.hasHemisphere(mode), hemispheres(mode).includes(true), mode + ' 半球切换范围不对')
    assert(base.t >= 0 && base.t <= 1 && stations[base.station] !== undefined)
    for (const south of [false, true]) for (const strength of [0, .5, 1]) {
      for (const t of times) for (const [station, x] of stations.entries()) {
        const s = Object.freeze({ ...base, t, station, strength, south })
        const reading = observation(s, x)
        assert.deepEqual(observe(s), reading, mode + ' 面板读数与所选站点不一致')
        assert.deepEqual(weatherAt(s, x, 0), reading, '默认观测线应为 z=0')
        for (const layer of ['clouds', 'rain', 'flow', 'air', 'labels']) {
          assert.deepEqual(weatherAt({ ...s, [layer]: !s[layer] }, x), reading, mode + ' 开关图层改变了气象值 ' + layer)
          totals.layers++
        }
        for (const view of ['world', 'section', 'top']) {
          assert.deepEqual(weatherAt({ ...s, view }, x), reading, mode + ' 切换视角改变了气象值')
        }
        let prev = observation({ ...s, humidity: 0 }, x)
        assert.equal(prev.rain, 0, mode + ' 完全干燥的实验仍有降水')
        for (const humidity of [.25, .5, .75, 1]) {
          const wetter = observation({ ...s, humidity }, x)
          assert(wetter.rain >= prev.rain && wetter.cloud >= prev.cloud, mode + ' 增加水汽反而减少云量或降水')
          prev = wetter
        }
        weatherAt({ ...s, t: 1 }, x)
        weatherAt({ ...s, t: 0 }, x)
        assert.deepEqual(weatherAt(s, x), reading, mode + ' 进度回拖无法复现原观测值')
        totals.replays++
      }
    }
  }
}

// 同一高度比例下，冷锋锋面向后倾且较陡，暖锋锋面向前倾且较缓。
// 位置与降水的关系针对本课东移案例，实际冷锋两侧都可能出现降水。
// https://www.weather.gov/media/zhu/ZHU_Training_Page/Miscellaneous/fronts/fronts.pdf#page=4
function checkSections() {
  for (const t of times) for (const strength of [0, .5, 1]) for (const z of [-30, 0, 30]) {
    const common = { ...initial(), t, strength, humidity: 1 }
    const cold = { ...common, mode: 'cold' }, warm = { ...common, mode: 'warm' }
    const x = frontX(cold, z), y = warmX(warm, z)
    assert.equal(coldDepth(cold, x, z), 0)
    assert.equal(coldDepth(warm, y, z), 0)
    for (const d of [1, 5, 10, 20]) {
      const behind = coldDepth(cold, x - d, z), ahead = coldDepth(warm, y + d, z)
      assert(behind > ahead && ahead > 0, '冷暖锋坡度错误')
      assert.equal(coldDepth(cold, x + d, z), 0, '冷锋前的暖区被冷空气覆盖')
      assert.equal(coldDepth(warm, y - d, z), 0, '暖锋后的暖区被冷空气覆盖')
    }
    const pair = { ...common, mode: 'frontal' }
    const west = frontX(pair, z), east = warmX(pair, z)
    const core = center(pair)
    assert(west < core.x && core.x < east, '锋面气旋暖区两侧锋线交错')
    assert.equal(frontX(pair, core.z), core.x, '冷锋与低压中心脱节')
    assert.equal(warmX(pair, core.z), core.x, '暖锋与低压中心脱节')
    const mid = (west + east) / 2
    assert(coldDepth(pair, west - 10, z) > 0 && coldDepth(pair, east + 10, z) > 0)
    assert.equal(coldDepth(pair, mid, z), 0, '两锋之间的地面暖区丢失')
    const temp = weatherAt(pair, mid, z).temp
    assert(temp > Math.max(weatherAt(pair, west - 10, z).temp, weatherAt(pair, east + 10, z).temp))
    totals.fronts++
  }
}

// 观测线固定为 z=0。换半球只沿南北方向镜像，不能倒转锋系东移、
// 交换冷暖锋，或仅改变箭头而让暖区、雨带仍留在原地。
function checkFrontalMirror() {
  for (const strength of [0, .65, 1]) for (const humidity of [0, .8, 1]) {
    let lastX = -Infinity
    for (const t of times) {
      const north = { ...initial('frontal'), t, strength, humidity, south: false }
      const south = { ...north, south: true }
      const c = center(north)
      assert.equal(c.z, -35, '北半球低压应从三站以北经过')
      assert.deepEqual(center(south), { x: c.x, z: 35 }, '南半球低压应从三站以南经过')
      assert(c.x > lastX, '低压中心未持续东移')
      lastX = c.x
      for (const z of [-75, -45, -35, -30, -14, 0, 20, 50, 80]) {
        const west = frontX(north, z), east = warmX(north, z)
        assert.equal(frontX(south, -z), west, '冷锋未镜像')
        assert.equal(warmX(south, -z), east, '暖锋未镜像')
        if (z > c.z) assert(west < c.x && c.x < east, '暖区应向赤道一侧张开')
        if (z < c.z) assert(coldDepth(south, c.x, -z) > 0, '极地一侧不应出现暖区')
        for (const x of [...stations, c.x, west - 7, west, (west + east) / 2, east, east + 19]) {
          const a = weatherAt(north, x, z), b = weatherAt(south, x, -z)
          const label = '进度 ' + t + ' / (' + x + ', ±' + Math.abs(z) + ') '
          assert.equal(coldDepth(north, x, z), coldDepth(south, x, -z), label + '冷空气厚度未镜像')
          for (const k of ['temp', 'pressure', 'rain', 'cloud', 'windX']) {
            assert(Math.abs(a[k] - b[k]) < 1e-9, label + k + ' 未镜像')
          }
          assert(Math.abs(a.windZ + b.windZ) < 1e-9, label + '南北风分量未反向')
          totals.mirroredSamples++
        }
      }
    }
  }
}

// 以千分之一进度采样，独立追踪锋线到站和实测序列峰谷，不从场景说明推算。
function checkPassages() {
  for (const mode of ['cold', 'warm', 'frontal', 'stationary']) for (const south of hemispheres(mode)) for (const strength of [0, .5, 1]) {
    let lastArrival = -1
    for (const [station, x] of stations.entries()) {
      const s = { ...initial(mode), station, strength, humidity: 1, south }
      const trace = Array.from({ length: 1001 }, (_, i) => {
        const step = { ...s, t: i / 1000 }
        return { front: frontX(step), warm: warmX(step), ...observation(step, x) }
      })
      const label = mode + (south ? ' 南半球' : '') + ' 站点 ' + x + ' 强度 ' + strength
      for (let i = 1; i < trace.length; i++) {
        const a = trace[i - 1], b = trace[i]
        if (mode !== 'stationary') assert(b.front > a.front && b.warm > a.warm, label + ' 锋线倒退')
        assert(Math.abs(b.temp - a.temp) < 1 && Math.abs(b.pressure - a.pressure) < 1 &&
          Math.abs(b.rain - a.rain) < .1 && Math.abs(b.cloud - a.cloud) < .1, label + ' 观测值跳变 ' + i)
      }
      const before = trace[0], after = trace.at(-1)
      if (mode === 'stationary') {
        const positions = trace.map(p => p.front)
        assert(Math.min(...positions) > stations[0] && Math.max(...positions) < stations[2], '准静止锋移出中央地带')
        assert(Math.min(...positions) < 0 && Math.max(...positions) > 0, '准静止锋未在中站附近往返')
        if (station === 1) assert(trace.every(p => p.rain > .05), '湿润的准静止锋在中央雨带出现间断')
        continue
      }
      const arrival = trace.findIndex(p => p.front >= x)
      assert(arrival > lastArrival && arrival > 0 && arrival < trace.length - 1, label + ' 过站次序错误')
      lastArrival = arrival
      totals.crossings++
      if (mode === 'frontal') {
        const first = trace.findIndex(p => p.warm >= x)
        assert(first > 0 && first < arrival, label + ' 应先过暖锋再过冷锋')
        const sector = trace[Math.floor((first + arrival) / 2)]
        assert(sector.temp > Math.max(before.temp, after.temp), label + ' 未经历暖区')
        assert(sector.pressure < Math.min(before.pressure, after.pressure), label + ' 低压靠近时气压未降低')
        assert(trace[first].rain > sector.rain && trace[arrival].rain > sector.rain, label + ' 双锋雨带不清晰')
        continue
      }
      const sign = mode === 'cold' ? 1 : -1
      assert(sign * (before.temp - after.temp) > 0, label + ' 过境温度方向错误')
      assert(sign * (after.pressure - before.pressure) > 0, label + ' 过境气压方向错误')
      const peak = trace.reduce((a, b) => a.rain > b.rain ? a : b)
      assert(peak.rain > .1 && (peak.front - x) * sign > 0, label + ' 降雨峰值没有落在本例的冷空气一侧')
    }
  }
}

// +x 为东，+z 为南，北半球气旋东侧气流吹向北方，反气旋相反。风向名称取来向。
// https://forecast.weather.gov/glossary.php?word=LOW+PRESSURE+SYSTEM
function checkWind() {
  for (const [i, dir] of '北 东北 东 东南 南 西南 西 西北'.split(' ').entries()) {
    const angle = i * Math.PI / 4
    assert.equal(windName(-Math.sin(angle), Math.cos(angle)), dir + '风', '风向误用了去向')
  }
  assert.equal(windName(0, 0), '静风')
  for (const mode of ['cyclone', 'high', 'frontal']) for (const strength of [0, .5, 1]) {
    for (const south of hemispheres(mode)) for (const t of times) {
      const s = { ...initial(mode), south, t, strength, humidity: 1 }
      const c = center(s), core = weatherAt(s, c.x, c.z)
      const low = mode !== 'high', sign = low ? 1 : -1
      for (const radius of [1, 5, 10, 15, 30, 60]) for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8, dx = Math.cos(angle), dz = Math.sin(angle)
        const edge = weatherAt(s, c.x + radius * dx, c.z + radius * dz)
        const radial = dx * edge.windX + dz * edge.windZ
        const rotation = dz * edge.windX - dx * edge.windZ
        const label = mode + (south ? ' 南半球' : ' 北半球') + ' 方位 ' + i
        assert(radial * sign < 0, label + ' 近地面辐合辐散方向错误')
        assert(rotation * sign * (south ? -1 : 1) > 0, label + ' 水平旋向错误')
        assert((edge.pressure - core.pressure) * sign > 0, label + ' 中心气压极性错误')
        if (!low) assert.equal(edge.rain, 0, '本例高压控制下应少云无雨')
        if (mode === 'cyclone' && radius === 15) {
          const peak=Math.hypot(edge.windX,edge.windZ)
          assert(peak>32 && peak<55, '本例风眼外的成熟眼墙应有强风')
          assert(edge.rain > core.rain && edge.cloud > core.cloud, '本例成熟热带气旋的风眼与眼墙未区分')
        }
        totals.wind++
      }
    }
  }
}

function checkSymbols(s, geometry) {
  const { position, color, frame } = geometry.attributes, n = geometry.drawRange.count
  assert(n > 0 && n <= position.count && n % 3 === 0, '地面符号顶点越界')
  const c = center(s), branches = new Set(), symbols = [], junction = new Set()
  for (let i = 0; i < n; i++) {
    const x = position.getX(i), z = position.getZ(i)
    if (model.vortex(s.mode)) {
      const r = Math.hypot(x - c.x, z - c.z)
      assert([15, 30, 48].some(radius => Math.abs(radius - r) < .2), '等压圈中心与气压中心错位')
      continue
    }
    const red = color.getX(i) > color.getZ(i), lineX = red ? warmX : frontX
    const tx = frame.getX(i), tz = frame.getY(i), u = frame.getZ(i), v = frame.getW(i)
    const bx = x - tx*u - tz*v, bz = z - tz*u + tx*v
    assert(tz > 0 && Math.abs(Math.hypot(tx,tz)-1)<1e-5, '锋线切向不规范')
    assert(Math.abs(lineX(s,bz)-bx)<.0001, '符号基点脱离了锋线')
    if (s.mode === 'frontal') {
      assert((z - c.z) * (s.south ? -1 : 1) >= -.0001, '锋线符号展开到了低压中心的极地方向')
      if (Math.abs(z-c.z)<.0001 && Math.abs(x-c.x)<.5) junction.add(red ? 'warm' : 'cold')
    }
    if (Math.abs(v)<.5 && u===0) continue
    const slope=(lineX(s,bz+.05)-lineX(s,bz-.05))/.1
    assert(Math.abs(tx - slope*tz)<1e-4, '符号底边没有沿锋线摆正')
    const west = s.mode==='stationary' && red
    if (Math.abs(v)>.01) {
      assert((x-lineX(s,z))*(west?-1:1)>0, s.mode+' 地面锋线符号朝向错误')
      branches.add(red ? 'warm' : 'cold')
    }
    // 从实际网格量出半圆半径和三角形的三条边。
    if(red) {
      assert(Math.abs(Math.hypot(x-bx,z-bz)-2.65)<.0001, '暖锋半圆半径不等')
    } else if(v>0) {
      for (const [a,b] of [[i-2,i-1],[i-1,i],[i,i-2]]) {
        const d=Math.hypot(position.getX(a)-position.getX(b),position.getZ(a)-position.getZ(b))
        assert(Math.abs(d-4.5)<.0001,'冷锋符号不是等边三角形')
      }
    }
    if(s.mode==='stationary' && Math.abs(v)>1) {
      if(!symbols.length||Math.abs(symbols.at(-1).z-bz)>.01) symbols.push({z:bz,red})
    }
  }
  if (!model.vortex(s.mode)) {
    const required = ['stationary','frontal'].includes(s.mode) ? ['cold','warm'] : [s.mode]
    assert.deepEqual(branches, new Set(required), '缺少地面冷锋或暖锋符号')
    if (s.mode === 'frontal') assert.deepEqual(junction, branches, '地面双锋没有相接于低压中心')
  }
  if (s.mode === 'stationary') {
    assert(symbols.length > 2 && symbols.every((p, i) => !i || p.red !== symbols[i - 1].red), '准静止锋两侧的三角与半圆未交替')
  }
}

// 在同一帧只切换半球，检验缓存失效及实际上传到 GPU 的数据。
function checkFrontalLayers(sky) {
  const geo = sky.root.getObjectByName('weather-clouds').geometry
  const rain = sky.root.getObjectByName('weather-raindrops')
  const field = rain.material.uniforms.field.value.image, shade = sky.shadowMap.image
  for (const t of [0, .25, .5, .75, 1]) for (const strength of [0, 1]) {
    const s = { ...initial('frontal'), t, strength, humidity: 1, view: 'top' }
    sky.update(s, t * model.duration)
    const count = geo.instanceCount, { hub, extent } = geo.attributes
    assert(count && rain.visible, '湿润条件下未生成锋面气旋云雨')
    const clouds = hub.array.slice(0, 4 * count), sizes = extent.array.slice(0, 4 * count)
    const drops = field.data.slice(), shadows = shade.data.slice()
    sky.update({ ...s, south: true }, t * model.duration)
    assert.equal(geo.instanceCount, count, '换半球后云团数量异常')
    assert(rain.visible, '换半球后降水消失')
    for (let i = 0; i < clouds.length; i++) {
      const expected = i % 4 === 2 ? -clouds[i] : clouds[i]
      assert(Math.abs(hub.array[i] - expected) < .0001, '云团未随双锋镜像')
      assert.equal(extent.array[i], sizes[i], '换半球改变了镜像点的云团大小或浓度')
    }
    for (let row = 0; row < shade.height; row++) {
      const a = row * shade.width, b = (shade.height - 1 - row) * shade.width
      assert.deepEqual(shadows.subarray(a, a + shade.width), shade.data.subarray(b, b + shade.width), '云影位置未镜像')
    }
    for (let row = 0; row < field.height; row++) for (let x = 0; x < field.width; x++) {
      const a = 4 * (row * field.width + x), b = 4 * ((field.height - 1 - row) * field.width + x)
      assert.equal(drops[a], field.data[b], '雨带位置未镜像')
      assert.equal(drops[a + 1], field.data[b + 1], '雨丝东西分量应保持不变')
      // 两个方向各自编码到 8 位无符号整数，允许取整导致的一档误差。
      assert(Math.abs(drops[a + 2] + field.data[b + 2] - 255) <= 1, '雨丝南北分量未反向')
    }
    totals.mirroredFrames++
  }
}

function checkGraphics() {
  const air = model.createAir(() => 0), sky = model.createAtmosphere()
  checkFrontalLayers(sky)
  const lines = air.root.children.find(m => m.geometry.attributes.axis)
  const slice = air.root.children.find(m => m.geometry.attributes.depthAtX)
  const footprint = air.root.children.find(m => m !== lines && m !== slice)
  const drops = sky.root.getObjectByName('weather-raindrops')
  const curtain = sky.root.getObjectByName('weather-rain-curtain')
  const clouds = sky.root.getObjectByName('weather-clouds')
  const field = drops.material.uniforms.field.value.image
  const shade = sky.shadowMap.image
  assert.equal(curtain.material.uniforms.field.value.image, field, '雨帘与近处雨滴没有共用气象场')
  for (const mode of modes) for (const view of ['world', 'section', 'top']) {
    for (const south of hemispheres(mode)) {
      for (const t of [0, .25, .5, .75, 1]) for (const humidity of [0, .5, 1]) {
        const s = { ...initial(mode), t, south, view, humidity }
        air.update(s, t)
        sky.update(s, t)
        assert(footprint.visible)
        checkSymbols(s, footprint.geometry)
        assert.equal(slice.visible, !model.vortex(mode) && view === 'section')
        if (slice.visible) {
          const { position, depthAtX } = slice.geometry.attributes
          for (let i = 0; i < position.count; i++) {
            const expected = coldDepth(s, position.getX(i), position.getZ(i))
            assert(Math.abs(depthAtX.getX(i) - expected) < .00002, mode + ' 剖面顶点未跟随锋线')
          }
        }
        assert(lines.visible && lines.geometry.drawRange.count > 0)
        assert.equal(lines.material.uniforms.clock.value, t)
        assert.equal(drops.visible, curtain.visible, '雨滴和雨帘状态不一致')
        for (const x of stations) {
          const w = weatherAt(s, x)
          // 两侧观测站恰在相邻两个云影像素之间，检查两侧采样。
          for(const dx of [Math.floor(x/4),Math.ceil(x/4)]){
            const shadowPos=(shade.width*shade.height-1)/2+dx
            assert.equal(shade.data[shadowPos],Math.round(weatherAt(s,dx*4).cloud*255),'云影与采样位置云量不符')
          }
          // 雨场每格东西向两单位，南北向四单位，中心节点恰在中站。
          const pos = 4 * ((field.width * field.height - 1) / 2 + x / 2)
          assert.equal(drops.visible ? field.data[pos] : 0, Math.round(w.rain * 255), mode + ' 站点雨强和纹理不符')
          if (drops.visible) {
            for (const [i, wind] of [w.windX, w.windZ].entries()) {
              const encoded = Math.round(Math.max(0, Math.min(255, 127.5 + wind * (127.5/(16+.75*Math.hypot(w.windX,w.windZ))))))
              assert.equal(field.data[pos + i + 1], encoded, '纹理风向与站点不符')
            }
          }
        }
        assert(clouds.visible && clouds.geometry.instanceCount <= clouds.geometry.attributes.hub.count, '云层实例溢出')
        const off = { ...s, clouds: false, rain: false, air: false, flow: false }
        air.update(off, t)
        sky.update(off, t)
        assert(!lines.visible && !slice.visible && !footprint.visible && !drops.visible && !clouds.visible && !curtain.visible)
        assert(!shade.data.some(v=>v!==0),'云层已关但仍在投下阴影')
        totals.graphics++
      }
    }
  }
}

function checkLesson() {
  for (const south of [false, true]) {
    const profile = model.features('frontal', south)
    const text = profile.notes.flat().join(' ')
    const side = south ? '南侧' : '北侧'
    const [question, options, answer] = model.taskFor('frontal', south)
    assert(profile.summary.includes(south ? '顺时针' : '逆时针'), '特点页的气旋旋向有误')
    assert(profile.summary.includes(south ? '北侧' : '南侧'), '特点页的暖区方位有误')
    assert(text.includes(south ? '南半球' : '北半球') && text.includes(side), '特点页的低压路径有误')
    assert(text.includes(south ? '西北' : '西南') && text.includes(south ? '东北' : '东南'), '双锋延伸方向有误')
    assert(question.includes(side) && /暖锋.*暖区.*冷锋/.test(options[answer]), '探究题与过站过程不符')
    for (const station of stations.keys()) for (const t of times) {
      const s = { ...initial('frontal'), t, station, south }
      assert(model.briefing(s).join(' ').includes(side), '站点说明中的低压路径没有随半球切换')
    }
  }
  for (const mode of modes) {
    const [title, options, answer, explanation] = model.tasks[mode]
    assert(title && explanation && options.length === 3 && options[answer], '探究题选项或答案不完整')
    assert.equal(model.milestones[mode].length, 5, '时间轴缺少刻度')
    for (const south of hemispheres(mode)) for (const station of stations.keys()) {
      for (const humidity of [0, .8, 1]) for (const strength of [0, .65, 1]) {
        const curves = model.series(mode, station, humidity, strength, south)
        const frames = Array.from({ length: 101 }, (_, i) => {
          const s = { ...initial(mode), t: i / 100, station, humidity, strength, south }
          assert(model.briefing(s).every(v => v.trim() && !/undefined|NaN|Infinity/.test(v)), '讲解内容不完整')
          return observe(s)
        })
        for (const key of ['temp', 'pressure', 'rain']) {
          const values = frames.map(f => f[key])
          const lo = key === 'rain' ? 0 : Math.floor(Math.min(...values)) - 1
          const hi = key === 'rain' ? 1 : Math.ceil(Math.max(...values)) + 1
          const points = curves[key].trim().split(/\s+/)
          assert.equal(points.length, frames.length)
          points.forEach((point, i) => {
            const [x, y] = point.split(',').map(Number)
            assert(Math.abs(x / 280 - i / 100) < 1e-5, '曲线横坐标与进度不符')
            assert(Math.abs((55 - y) / 49 - (values[i] - lo) / (hi - lo)) < .00011, '曲线与本站气象读数不符 ' + key)
            totals.graphPoints++
          })
        }
      }
    }
  }
}

function checkStorm(){
  const sky=model.createAtmosphere()
  const bolt=sky.root.getObjectByName('weather-lightning')
  const flash=sky.root.getObjectByName('weather-clouds').material.uniforms.flash.value
  for (const mode of modes) for (const south of hemispheres(mode)) {
    const s={...initial(mode),humidity:1,strength:1,south}
    const seen=new Set()
    for(let i=0;i<=1000;i++){
      s.t=i/1000
      const now=s.t*model.duration
      const strike=model.stormAt(s,now)
      if(!strike||seen.has(strike.id)||strike.age<.08)continue
      seen.add(strike.id)
      if (mode === 'frontal' && south) {
        const other = model.stormAt({ ...s, south: false }, now)
        assert(other && other.x === strike.x && other.z === -strike.z && other.energy === strike.energy, '雷暴未随锋线镜像')
      }
      sky.update(s,now)
      assert(bolt.visible && flash.w>0 && bolt.position.x===flash.x && bolt.position.z===flash.z)
      assert(weatherAt(s,strike.x,strike.z).rain>.5,'闪电应落在强降水带内')
      for(const off of [{rain:false},{clouds:false},{humidity:.2},{strength:.25}]){
        sky.update({...s,...off},now)
        assert(!bolt.visible && !flash.w && !model.stormAt({...s,...off},now))
      }
    }
    assert.equal(seen.size,['cold','frontal'].includes(mode)?8:0)
  }
  const near=model.soundAt(0,0,0),far=model.soundAt(0,0,38)
  assert(near.delay>0 && near.delay<far.delay && near.gain>far.gain && near.cutoff>far.cutoff)
}

function checkVanes() {
  const root = new model.Group()
  const update = model.weatherStations(root, () => {})
  const heads = stations.map((_, i) => root.getObjectByName('wind-vane-' + i))
  const point = new model.Vector3()
  for (const mode of modes) for (const south of hemispheres(mode)) {
    for (const strength of [0, .5, 1]) {
      const s = { ...initial(mode), south, strength }
      for (let j = 0; j <= 100; j++) {
        s.t = j / 100
        update(s.t * model.duration, s)
        for (const [i,x] of stations.entries()) {
          const head = heads[i]
          const { windX, windZ } = weatherAt(s, x)
          const speed = Math.hypot(windX, windZ)
          const bearing = model.windBearing(windX, windZ)
          if (speed < .3) {
            assert(!head.visible && bearing === null, '静风不应指示来向')
            totals.calm++
            continue
          }
          const cone = head.children.find(c => c.geometry.type === 'ConeGeometry')
          assert(head.visible && cone.visible && Number.isFinite(bearing))
          // 几何箭尖指向地理来风。相机旋转不参与计算。
          cone.updateWorldMatrix(true, false)
          point.set(0,1,0).transformDirection(cone.matrixWorld)
          assert(Math.abs(point.x + windX/speed) < 1e-6 && Math.abs(point.z + windZ/speed) < 1e-6, '站杆指向与近地风不符')
          const a = bearing*Math.PI/180
          assert(Math.abs(Math.sin(a)-point.x) < 1e-6 && Math.abs(Math.cos(a)+point.z) < 1e-6, '盘面与杆上风向不一致')
          totals.vanes++
        }
      }
    }
  }
  assert(totals.calm && totals.vanes)
}

function checkEvents(){
  const air=model.createAir(()=>0)
  const mesh=air.root.children.find(m=>m.geometry.attributes.axis)
  for(const mode of modes) for(const south of hemispheres(mode)) for(const station of stations.keys()){
    for(const strength of [0,.25,.65,1]){
      const ticks=model.passageTicks(mode,station,strength)
      assert(ticks.length===5 && ticks[0]===0 && ticks[4]===1000 && ticks.every((v,i)=>!i||v>ticks[i-1]))
      const frames=ticks.map(t=>({...initial(mode),south,station,strength,t:t/1000}))
      const [start,a,b,c,end]=frames, x=stations[station]
      const near=(n,v)=>assert(Math.abs(n-v)<.11,mode+' '+station+' 时间轴节点偏离实际位置')
      if(mode==='stationary'){
        near(frontX(a),6+6*strength);near(frontX(b),-6-6*strength);near(frontX(c),6+6*strength)
      }else if(mode==='frontal'){
        near(warmX(a),x);near(frontX(c),x)
        assert(frontX(b)<x && warmX(b)>x && model.briefing(b)[0].includes('暖区'))
      }else if(model.vortex(mode)){
        near(center(b).x,x)
        if(mode==='cyclone'){
          near(center(a).x,x-16);near(center(c).x,x+16)
          assert(model.briefing(a)[0].includes('眼墙') && model.briefing(c)[0].includes('眼墙'))
        }
      }else near(frontX(b),x)
      if(mode!=='cold'&&mode!=='frontal')continue
      for(const view of ['world','section']){
        air.update({...b,view},b.t*model.duration)
        const rate=mesh.material.uniforms.rate.value
        assert(rate*.56*13>(frontX(end)-frontX(start))/model.duration,'暖空气箭头被东移的锋线带着逆向运动')
        assert(rate*.56*model.maxFrameTicks*model.duration/1000<.4,'暖空气箭头快放时跨帧过大')
      }
    }
  }
}

function checkSpirals(){
  const air=model.createAir(()=>0)
  const mesh=air.root.children.find(m=>m.geometry.attributes.axis)
  const {position:p,info,axis,lineOpacity}=mesh.geometry.attributes
  for(const mode of ['cyclone','high','frontal']) for(const south of hemispheres(mode)){
    const low=mode!=='high', ccw=low!==south
    for(const view of mode==='frontal'?['top']:['world','top']) for(const strength of [0,.5,1]){
      const s={...initial(mode),south,t:.5,strength,view}
      air.update(s,0)
      const c=center(s)
      let vertical=0
      const speed=mesh.material.uniforms.rate.value*13*.56
      const maxRate=mesh.material.uniforms.rate.value
      assert(maxRate*.56*model.maxFrameTicks*model.duration/1000<.4,'快放时箭头跨越过多，可能视觉倒转')
      assert(speed>(mode==='frontal'?204:148)/model.duration,'箭头传播跟不上气压中心')
      // 每段占六个索引，相邻两段共用端点。各条曲线末端没有下一段。
      for(let i=0,indices=0;indices<mesh.geometry.drawRange.count;i+=2){
        assert(i<p.count)
        if(info.getX(i)===1)continue
        indices+=6
        const height=p.getY(i)
        const rising=Math.abs(axis.getY(i))>.4
        if(rising)vertical++
        assert.equal(lineOpacity.getX(i),rising?.75:1,'垂直气流调淡范围不对')
        if(height>7 || rising)continue
        const x=p.getX(i),z=p.getZ(i)
        const dx=p.getX(i+2)-x,dz=p.getZ(i+2)-z
        assert((dx*(z-c.z)-dz*(x-c.x)>0)===ccw,'俯视旋向不符')
        assert((dx*(x-c.x)+dz*(z-c.z)<0)===low,'近地面辐合或辐散不符')
        assert(info.getW(i+2)>info.getW(i),'沿流线的相位倒转')
        const w=weatherAt(s,x,z)
        const dot=(w.windX*dx+w.windZ*dz)/(Math.hypot(w.windX,w.windZ)*Math.hypot(dx,dz))
        assert(dot>.999,'近地流线与当地风向有明显偏差')
        totals.streamSegments++
      }
      assert.equal(vertical>0,view!=='top')
    }
  }
}

checkFrontalMirror()
checkEvents()
checkSpirals()
checkVanes()
checkStorm()
checkStations()
checkSections()
checkPassages()
checkWind()
checkGraphics()
checkLesson()
console.log(JSON.stringify(totals))
