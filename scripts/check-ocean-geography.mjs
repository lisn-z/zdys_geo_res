// node scripts/check-ocean-geography.mjs [--coast]
// --coast 读取 Natural Earth 1:1000 万陆地与南极冰架多边形，仅用于开发核验。
// 离线可用 OCEAN_LAND_GEOJSON 与 OCEAN_ICE_GEOJSON 指定本地文件。
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
import { CatmullRomCurve3, Vector3 } from 'three'

// 同时查设计曲线和画面实际使用的折线，后者必须经过课件自己的经度展开和等距采样。
const module = buildSync({
  stdin: {
    resolveDir: fileURLToPath(new URL('../src/views/ocean-currents/', import.meta.url)),
    contents: `
      export { currents } from './currents'
      export { branches } from './branches'
      export { indianBranches } from './branches-indian'
      export { routes, branchRoutes } from './projection'
    `,
  },
  platform: 'node', format: 'esm', bundle: true, write: false,
})
const { currents, routes, branches, indianBranches, branchRoutes } = await import(
  'data:text/javascript;base64,' + Buffer.from(module.outputFiles[0].contents).toString('base64')
)
const arms = [...branches, ...indianBranches]

async function polygons(file, dataset) {
  if (file) return JSON.parse(await readFile(file, 'utf8'))
  if (!process.argv.includes('--coast')) return null
  const url = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_' + dataset + '.geojson'
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) })
  assert(response.ok, 'Natural Earth ' + dataset + ' ' + response.status)
  return response.json()
}
const [coast, shelves] = await Promise.all([
  polygons(process.env.OCEAN_LAND_GEOJSON, 'land'),
  polygons(process.env.OCEAN_ICE_GEOJSON, 'antarctic_ice_shelves_polys'),
])

// 把陆地边线按纬度分桶，每个采样点只与同一纬带的线段作射线相交判断。
// 闭合水域内环也参与奇偶判断。局部等距近似仅用于计算离岸余量。
function prepareCoast(data, margin = 0.6) {
  const buckets = Array.from({ length: 1800 }, () => [])
  const row = y => Math.min(1799, Math.max(0, Math.floor((y + 90) * 10)))
  for (const {geometry: g} of data.features) {
    assert(['Polygon', 'MultiPolygon'].includes(g.type))
    for (const polygon of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
      for (const ring of polygon) {
        for (let i = 1; i < ring.length; i++) {
          const [x0, y0] = ring[i - 1], [x1, y1] = ring[i]
          const edge = { x0, x1, y0, y1 }
          for (let k = row(Math.min(y0, y1) - margin); k <= row(Math.max(y0, y1) + margin); k++) buckets[k].push(edge)
        }
      }
    }
  }
  return (lon, lat) => {
    let land = false, clearance = margin
    const cos = Math.cos(lat * Math.PI / 180)
    for (const {x0, x1, y0, y1} of buckets[row(lat)]) {
      if ((y0 > lat) !== (y1 > lat) && lon < x0 + (lat - y0) * (x1 - x0) / (y1 - y0)) land = !land
      if (Math.abs(lon - x0) * cos > clearance + Math.abs(x1 - x0)) continue
      const dx = (x1 - x0) * cos, dy = y1 - y0
      const ox = (lon - x0) * cos, oy = lat - y0
      const t = Math.min(1, Math.max(0, (ox * dx + oy * dy) / (dx * dx + dy * dy || 1)))
      clearance = Math.min(clearance, Math.hypot(ox - t * dx, oy - t * dy))
    }
    return land ? -clearance : clearance
  }
}
const checkCoast = coast && prepareCoast(coast, 1.1)
const checkShelf = shelves && prepareCoast(shelves, 1.1)
if (checkCoast) {
  assert(checkCoast(115, 35) < 0 && checkCoast(140, 0) > 0, '海陆坐标系有误')
}

const east = ['north-pacific', 'pacific-counter', 'atlantic-counter', 'guinea', 'indian-counter', 'acc']
const west = ['pacific-nec', 'pacific-sec', 'atlantic-nec', 'atlantic-sec', 'indian-sec', 'antarctic-coastal']
const north = ['kuroshio', 'alaska', 'peru', 'gulf-stream', 'north-atlantic', 'norway', 'guiana', 'benguela', 'falkland', 'east-africa', 'west-australia']
const south = ['california', 'oyashio', 'east-australia', 'canary', 'labrador', 'east-greenland', 'brazil', 'mozambique', 'east-madagascar', 'agulhas']
const mainIds = [...east, ...west, ...north, ...south, 'monsoon', 'somali']
const cold = ['california', 'oyashio', 'peru', 'canary', 'labrador', 'east-greenland', 'benguela', 'falkland', 'west-australia', 'acc', 'antarctic-coastal']
// 细箭头按教材的主方向分组，回旋和转弯另查沿途的流向。仅查位移较大的经纬轴会误判高纬流向。
const armDirections = {
  east: `new-guinea kuril-offshore hokkaido-offshore kuroshio-extension panama-bight counter-east-arm
    azores biscay barents kara laptev east-siberia algeria levant gulf-loop brazil-return
    south-atlantic-drift agulhas-edge indian-drift south-of-australia tasman-drift south-of-nz
    central-south-pacific chile-drift patagonia drake-south scotia
    ind-w-bengal-north ind-w-counter-north ind-w-sumatra ind-w-java-return ind-s-arabia-north
    ind-s-arabia-south ind-s-bengal-cross ind-s-eastward ind-s-equatorial ind-drift-north`,
  west: `costa-rica nec-north-arm nec-south-arm mindanao-turn sec-north-arm sec-equatorial sec-central sec-southwest coral-sea
    peru-equator peru-middle peru-offshore beaufort ligurian caribbean antilles atlantic-equatorial benguela-offshore
    benguela-north ind-w-arabia-north ind-w-arabia-south ind-w-bengal-arc ind-w-equatorial
    ind-sec-java ind-sec-east ind-sec-north ind-sec-northwest ind-sec-turn-west ind-sec-south
    ind-sec-southwest ind-madagascar-link ind-agulhas-leak ind-agulhas-spur ind-wa-west`,
  north: `west-kamchatka tsushima yellow-sea luzon gulf-of-alaska chile-coast west-greenland irminger spitsbergen
    chukchi tyrrhenian benguela-shelf queen-maud enderby mac-robertson wilhelm adelie ross amundsen
    bellingshausen ind-w-ceylon-east ind-w-counter-return ind-sec-turn-east ind-sec-turn-mid ind-wa-coast`,
  south: `east-kamchatka okhotsk primorye china-coast karimata west-recirculation central-recirculation
    east-recirculation california-offshore baja east-tasmania baffin fram morocco cape-verde guinea-shelf
    brazil-offshore brazil-south ind-w-bengal-east ind-w-turn-west ind-w-turn-east ind-s-sumatra`,
}
for (const [dir, ids] of Object.entries(armDirections)) {
  const group = { east, west, north, south }[dir]
  group.push(...ids.split(/\s+/))
}
const armIds = Object.values(armDirections).join(' ').split(/\s+/)
assert.deepEqual(arms.map(c => c.id).sort(), armIds.sort(), '分支流向检查有缺漏')
assert.equal(new Set(armIds).size, arms.length, '分支 ID 重复')
const expectedSeason = id => id.startsWith('ind-s-') ? 'summer'
  : id.startsWith('ind-w-') || ['yellow-sea', 'china-coast', 'karimata', 'new-guinea'].includes(id) ? 'winter' : undefined
const wrap = lon => (lon + 540) % 360 - 180
// 对相邻纬带中的实际折线线段求交。只允许在端点附近分流或汇合，防止中途穿过另一股海流。
function checkIntersections(lines) {
  const bands = new Map()
  for (const { current: { id }, points } of lines) {
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1], q = points[i]
      const x = q.lon - p.lon, y = q.lat - p.lat
      for (let row = Math.floor(Math.min(p.lat, q.lat)); row <= Math.floor(Math.max(p.lat, q.lat)); row++) {
        if (!bands.has(row)) bands.set(row, [])
        const segments = bands.get(row)
        for (const other of segments) {
          if (other.id === id) continue
          const dx = wrap(other.p.lon - p.lon), dy = other.p.lat - p.lat
          if (Math.abs(dx) > Math.abs(x) + Math.abs(other.x)) continue
          const det = x * other.y - y * other.x
          if (!det) continue
          const t = (dx * other.y - dy * other.x) / det, u = (dx * y - dy * x) / det
          if (t < 0 || t > 1 || u < 0 || u > 1) continue
          const end = Math.min(i - 1 + t, points.length - i - t, other.i - 1 + u, other.size - other.i - u)
          assert(end < 1.5, id + ' 和 ' + other.id + ' 在中途交叉')
        }
        segments.push({ id, p, x, y, i, size: points.length })
      }
    }
  }
}
// 图 4-18 两季的三支短箭。从正北向东量角，取实际折线最后 10% 的弦，
// 放宽读图误差，同时区分向北收尾、向东北偏东收尾、向东北收尾。
function checkIndianTurns(path, season) {
  const label = season + ' 图 4-18 南赤道暖流'
  function branch(key) {
    const line = path('ind-sec-turn-' + key), n = line.length - 1
    const start = line[0], tip = line[n], tail = line[Math.round(n * .9)]
    const bearing = Math.atan2(tip.lon - tail.lon, tip.lat - tail.lat) * 180 / Math.PI
    const bend = line.reduce((m, p, i) => p.lon < line[m].lon ? i : m, 0)
    assert(line.every((p, i) => p.lat < 0 && (!i || p.lat > line[i-1].lat)),
      label + ' ' + key + ' 应在赤道以南持续北移')
    assert(line.every((p, i) => !i || (i <= bend ? p.lon <= line[i-1].lon : p.lon >= line[i-1].lon)),
      label + ' ' + key + ' 出现额外折返')
    return { line, tip, bearing, westward: start.lon - line[bend].lon, delta: tip.lon - start.lon }
  }
  const w = branch('west'), m = branch('mid'), e = branch('east')
  assert(w.westward > 6 && Math.abs(w.bearing) < 20, label + ' 西支应先向西北弯、末段近正北')
  assert(m.westward > .7 && m.westward < 1.7 && m.delta > 2 && m.delta < 4,
    label + ' 中支应先浅弯向西，再向东越过起点经线')
  assert(e.westward > m.westward + .5 && e.westward < 3.3 && e.delta > 0 && e.delta < 1.7,
    label + ' 东支应比中支向西弯得更深，末端仅略偏东')
  assert(m.bearing > 56 && m.bearing < 76 && e.bearing > 34 && e.bearing < 59 && m.bearing > e.bearing + 5,
    label + ' 中、东两支末段均向东北，中支应更偏东')
  assert(e.tip.lat > m.tip.lat && e.tip.lat > w.tip.lat, label + ' 东支箭头应更靠北')
  if (season === 'winter') {
    // 末段允许与逆流相接，不能在靠近端点处越过它。按同一经度插值以消除采样错位。
    const counter = path('indian-counter')
    for (const p of e.line) {
      const i = counter.findIndex(q => q.lon >= p.lon)
      assert(i > 0, label + ' 东支超出冬季逆流经度范围')
      const a = counter[i-1], b = counter[i]
      const lat = a.lat + (p.lon - a.lon) / (b.lon - a.lon) * (b.lat - a.lat)
      assert(p.lat <= lat + .001, label + ' 东支穿过冬季逆流')
      if (p === e.tip) assert(lat - p.lat < .05, label + ' 东支末端应汇入冬季逆流')
    }
  }
  return [w, m, e].map(b => Math.round(b.bearing))
}
// 图 4-16 取亚速尔洋流在大西洋中部南折的支流。以首尾各 15% 的弦检查转弯，
// 防止把它改成经约 34°N 一直向东补给加那利寒流的另一支。
function checkAzores({ current, points }, gulf, season) {
  const label = season + ' 图 4-16 亚速尔分支'
  assert(current.parent === 'gulf-stream' && current.kind === 'warm' && !current.local,
    label + ' 应随墨西哥湾暖流联动')
  const n = points.length - 1, start = points[0], tip = points[n], fork = gulf[gulf.length - 1]
  assert(Math.hypot(start.lon - fork.lon, start.lat - fork.lat) < .05,
    label + ' 应从墨西哥湾暖流末端分出')
  const head = points[Math.round(n * .15)], tail = points[Math.round(n * .85)]
  assert(Math.abs(head.lat - start.lat) < .35 * (head.lon - start.lon),
    label + ' 起段应接近向东')
  assert(Math.abs(tip.lon - tail.lon) < .5 * (tail.lat - tip.lat),
    label + ' 末段应转向南')
  assert(tip.lon > -35 && tip.lon < -28 && tip.lat > 29 && tip.lat < 34,
    label + ' 应在中大西洋结束')
}
const seasons = {}, branchSeasons = {}, indianTurnBearings = {}
const rendered = new Map()
let junctions = 0, crossings = 0
assert.equal(currents.find(c => c.id === 'antarctic-coastal')?.name, '南极环流', '图 4-16 南极近岸洋流名称')
assert.equal(currents.find(c => c.id === 'acc')?.name, '西风漂流', '图 4-16 南大洋外海洋流名称')
for (const season of ['winter', 'summer']) {
  const summer = season === 'summer'
  const active = routes[season].map(({ current, points }) => {
    assert(!current.season || current.season === season)
    assert(points.length > 1)
    rendered.set(current, points)
    return current
  })
  const expected = mainIds.filter(id => id !== (summer ? 'indian-counter' : 'atlantic-counter'))
  assert.deepEqual(active.map(c => c.id).sort(), expected.sort(), '主流与支流或季节切换有遗漏或重复')
  assert.equal(new Set(active.map(c => c.name)).size, active.length)
  for (const {id, kind} of active) {
    assert.equal(kind, cold.includes(id) || (summer && id === 'somali') ? 'cold' : 'warm', id)
  }
  const layer = branchRoutes[season]
  assert.deepEqual(layer.map(r => r.current.id).sort(),
    armIds.filter(id => !expectedSeason(id) || expectedSeason(id) === season), season + ' 分支季节有误')
  branchSeasons[season] = layer.length
  for (const { current, points } of layer) {
    assert.equal(current.season, expectedSeason(current.id), current.id + ' 季节有误')
    const parent = active.find(c => c.id === current.parent)
    assert(parent, season + ' ' + current.id + ' 所属主流未启用')
    if (!current.local) assert.equal(current.kind, parent.kind, current.id + ' 寒暖属性与图层不一致')
    else assert(['cold','warm'].includes(current.kind), current.id + ' 未指定局地海流寒暖属性')
    assert(points.length > 1)
    rendered.set(current, points)
  }
  const lines = [...routes[season], ...layer]
  checkIntersections(lines)
  const path = id => lines.find(r => r.current.id === id).points
  // 对支流检查其分流或汇合端是否落在干流上。折线重采样会略过原始控制点。
  function joins(branch, end, trunk) {
    const line = path(branch), p = end ? line[line.length - 1] : line[0]
    assert(path(trunk).some(q => Math.hypot(wrap(q.lon - p.lon), q.lat - p.lat) < .4),
      season + ' ' + branch + ' 与 ' + trunk + ' 脱节')
    junctions++
  }
  joins('alaska', true, 'oyashio')
  joins('pacific-counter', false, 'pacific-nec')
  joins('kuroshio', false, 'pacific-nec')
  joins('canary', false, 'north-atlantic')
  joins('canary', true, 'atlantic-nec')
  joins('atlantic-nec', true, 'gulf-stream')
  joins('benguela', true, 'atlantic-sec')
  joins('somali', summer, 'monsoon')
  joins('somali', !summer, 'east-africa')
  if (summer) joins('atlantic-counter', false, 'guiana')
  else joins('indian-counter', false, 'somali')
  joins('east-kamchatka', true, 'oyashio')
  joins('gulf-of-alaska', true, 'alaska')
  joins('nec-north-arm', false, 'california-offshore')
  joins('luzon', false, 'nec-north-arm')
  joins('nec-south-arm', false, 'baja')
  joins('nec-south-arm', true, 'pacific-nec')
  joins('panama-bight', false, 'pacific-counter')
  joins('east-tasmania', false, 'east-australia')
  joins('peru-equator', false, 'peru')
  joins('peru-middle', false, 'peru')
  joins('peru-offshore', false, 'peru')
  joins('chile-drift', true, 'peru')
  joins('patagonia', false, 'acc')
  joins('azores', false, 'gulf-stream')
  checkAzores(layer.find(r => r.current.id === 'azores'), path('gulf-stream'), season)
  joins('spitsbergen', false, 'norway')
  joins('barents', false, 'norway')
  joins('fram', true, 'east-greenland')
  joins('caribbean', false, 'guiana')
  joins('caribbean', true, 'gulf-stream')
  joins('morocco', false, 'canary')
  joins('cape-verde', false, 'canary')
  joins('cape-verde', true, 'atlantic-nec')
  joins('guinea-shelf', true, 'guinea')
  joins('atlantic-equatorial', true, 'guiana')
  joins('brazil-return', false, 'brazil')
  joins('brazil-offshore', false, 'brazil')
  joins('brazil-south', false, 'brazil')
  joins('benguela-offshore', false, 'benguela')
  joins('south-atlantic-drift', true, 'benguela')
  joins('indian-drift', true, 'west-australia')
  joins('ind-drift-north', false, 'indian-drift')
  joins('ind-sec-east', true, 'indian-sec')
  joins('ind-sec-northwest', true, 'indian-sec')
  joins('ind-sec-turn-west', false, 'ind-sec-northwest')
  joins('ind-sec-turn-mid', false, 'ind-sec-northwest')
  joins('ind-sec-turn-east', false, 'ind-sec-north')
  indianTurnBearings[season] = checkIndianTurns(path, season)
  if (!summer) joins('ind-sec-turn-east', true, 'indian-counter')
  joins('ind-madagascar-link', false, 'east-madagascar')
  joins('ind-madagascar-link', true, 'agulhas')
  joins('ind-wa-west', false, 'west-australia')
  joins('ind-wa-coast', false, 'west-australia')
  if (summer) joins('ind-s-bengal-cross', false, 'monsoon')
  else {
    joins('karimata', false, 'china-coast')
    joins('ind-w-bengal-arc', true, 'monsoon')
    joins('ind-w-ceylon-east', false, 'monsoon')
    joins('ind-w-turn-east', true, 'ind-w-counter-north')
    joins('ind-w-turn-west', true, 'ind-w-counter-north')
    joins('ind-w-java-return', false, 'indian-counter')
  }

  // 仅看首尾净位移不能排除中途反向。核对折线在指定经线或纬线窗口内的局部流向。
  function crosses(id, axis, value, low, high, direction) {
    const line = path(id), other = axis === 'lon' ? 'lat' : 'lon'
    const cuts = line.slice(1).filter((q,i) => {
      const p = line[i]
      return (p[axis] < value) !== (q[axis] < value) && q[other] >= low && q[other] <= high
        && (q[axis] - p[axis]) * direction > 0
    })
    assert.equal(cuts.length, 1, season + ' ' + id + ' ' + axis + '=' + value + ' 处流向错误')
    crossings++
  }
  crosses('alaska', 'lon', -180, 47, 52, -1)
  crosses('pacific-counter', 'lat', 10, 125, 130, -1)
  crosses('pacific-counter', 'lon', 160, 3, 8, 1)
  crosses('canary', 'lat', 40, -20, -10, -1)
  crosses('canary', 'lat', 25, -25, -16, -1)
  crosses('azores', 'lon', -40, 39, 43, 1)
  crosses('azores', 'lat', 35, -35, -30, -1)
  crosses('monsoon', 'lon', 80, 2, 5.7, summer ? 1 : -1)
  crosses('monsoon', 'lat', 11, 82, 90, summer ? 1 : -1)
  crosses('somali', 'lat', 0, 41, 48, summer ? 1 : -1)
  // 沿岸西行支在巴勒尼群岛以南通过，沿普里兹湾南弯后转向西北。
  crosses('antarctic-coastal', 'lon', 164, -70, -68, -1)
  crosses('antarctic-coastal', 'lon', 98, -65, -63, -1)
  crosses('antarctic-coastal', 'lon', 75, -68.5, -67, -1)
  crosses('antarctic-coastal', 'lon', 55, -66, -64, -1)
  crosses('tsushima', 'lat', 34, 128, 131, 1)
  crosses('west-kamchatka', 'lat', 54, 153, 156, 1)
  crosses('luzon', 'lat', 21, 127, 131, 1)
  crosses('counter-east-arm', 'lon', 180, 1, 4, 1)
  crosses('sec-equatorial', 'lon', -180, -4, -1, -1)
  crosses('sec-north-arm', 'lon', -180, .5, 2, -1)
  // 图 4-16 太平洋中部从北到南的箭头。统计穿过经线的所有折线，防止东端短支延伸成第三排。
  for (const westDeg of [140, 155, 170]) {
    const rows = []
    for (const { current, points } of lines) {
      for (let i = 1; i < points.length; i++) {
        const p = points[i - 1], q = points[i]
        const x = wrap(p.lon + westDeg), y = wrap(q.lon + westDeg)
        if ((x < 0) === (y < 0) || Math.abs(x - y) > 180) continue
        const lat = p.lat + x / (x - y) * (q.lat - p.lat)
        if (lat > -4 && lat < 20) rows.push({ lat, id: current.id, dir: Math.sign(y - x) })
      }
    }
    rows.sort((a, b) => b.lat - a.lat)
    const label = season + ' 图 4-16 ' + westDeg + '°W'
    assert.deepEqual(rows.map(r => [r.id, r.dir]), [
      ['nec-north-arm', -1], ['pacific-nec', -1], ['pacific-counter', 1],
      ['counter-east-arm', 1], ['sec-north-arm', -1], ['sec-equatorial', -1],
    ], label + ' 洋流排数、次序或方向错误')
    assert(rows[4].lat > 0 && rows[5].lat < 0, label + ' 南赤道暖流两支应分居赤道南北')
    crossings += rows.length
  }
  crosses('sec-north-arm', 'lon', -140, .5, 2, -1)
  crosses('counter-east-arm', 'lon', 220, 3, 4, 1)
  crosses('caribbean', 'lat', 21, -87, -84, 1)
  crosses('gulf-loop', 'lat', 26, -88, -86, 1)
  crosses('gulf-loop', 'lat', 26, -85, -84, -1)
  crosses('levant', 'lon', 32, 31, 34, 1)
  crosses('levant', 'lon', 32, 35, 37, -1)
  crosses('ind-sec-turn-west', 'lat', -9, 54, 57, 1)
  crosses('ind-sec-turn-mid', 'lat', -9, 67, 70, 1)
  crosses('ind-sec-turn-east', 'lat', -9, 83, 87, 1)
  if (summer) {
    crosses('ind-s-equatorial', 'lon', 80, 0, 2, 1)
    crosses('ind-s-sumatra', 'lat', -2, 92, 96, -1)
  } else {
    crosses('karimata', 'lat', 0, 106, 110, -1)
    crosses('karimata', 'lon', 113, -7, -4, 1)
    crosses('ind-w-equatorial', 'lon', 80, 0, 2, -1)
    crosses('ind-w-counter-north', 'lon', 80, -4, -1, 1)
  }
  seasons[season] = active.length
}
assert.equal(rendered.size, currents.length + arms.length)

let samples = 0, renderedSamples = 0, maxStep = 0
const near = [], failed = []
const antarctic = { samples: 0, land: null, iceShelf: null }
const branchChecks = { records: arms.length, samples: 0, renderedSamples: 0, iceShelf: null }
for (const current of [...currents, ...arms]) {
  const { id, name, note, season, path } = current
  const label = season ? id + '-' + season : id
  const arm = 'parent' in current
  assert(path.length >= 3, label)
  if (!arm) assert(name && note.length >= 35 && note.length <= 65, label)
  const pts = []
  let x = path[0][0]
  for (const [lon, lat] of path) {
    assert(Math.abs(lon) <= 180 && Math.abs(lat) < 90)
    const dx = wrap(lon - x)
    assert(Math.abs(dx) < 40, label + ' 经度跳跃')
    x += dx
    pts.push(new Vector3(x, lat, 0))
  }
  const net = pts[pts.length - 1].clone().sub(pts[0])
  if (east.includes(id)) assert(net.x > 0, label)
  if (west.includes(id)) assert(net.x < 0, label)
  if (north.includes(id)) assert(net.y > 0, label)
  if (south.includes(id)) assert(net.y < 0, label)
  if (id === 'acc') assert(net.x === 360 && net.y === 0, '绕极流首尾需闭合')
  if (id === 'monsoon' || id === 'somali') {
    const dir = season === 'summer' ? 1 : -1
    assert(net.x * dir > 0 && (id !== 'somali' || net.y * dir > 0), label)
  }

  const curve = new CatmullRomCurve3(pts, false, 'centripetal')
  curve.arcLengthDivisions = (pts.length - 1) * 100
  const count = Math.ceil(curve.getLength() / 0.02)
  let closest = 1, at, landSamples = 0
  function check(lon, lat) {
    lon = wrap(lon)
    const polar = id === 'antarctic-coastal'
    if (arm && checkShelf && lat < -58) {
      const d = checkShelf(lon, lat)
      branchChecks.iceShelf = Math.min(branchChecks.iceShelf ?? Infinity, d)
      assert(d > 0, label + ' 与冰架重叠')
    }
    if (polar) {
      antarctic.samples++
      assert(lat < -63 && lat > -71, '南极环流纬度超出东南极示意段')
      if (checkShelf) {
        const d = checkShelf(lon, lat)
        antarctic.iceShelf = Math.min(antarctic.iceShelf ?? Infinity, d)
        assert(d > .7, '南极环流距冰架前缘余量不足 ' + lon + ',' + lat)
      }
    }
    if (checkCoast) {
      const distance = checkCoast(lon, lat)
      if (polar) {
        antarctic.land = Math.min(antarctic.land ?? Infinity, distance)
        assert(distance > (coast.name === 'ne_10m_land' ? .7 : .3), '南极环流离岸余量不足 ' + lon + ',' + lat)
      }
      if (distance <= 0) landSamples++
      if (distance < closest) {
        closest = distance
        at = [lon.toFixed(3), lat.toFixed(3)]
      }
    }
  }
  let prev = pts[0]
  for (let i = 0; i <= count; i++) {
    const v = curve.getPointAt(i / count)
    maxStep = Math.max(maxStep, v.distanceTo(prev))
    if (id === 'acc') assert(v.x >= prev.x && v.y < -40 && v.y > -62, '西风漂流方向或纬度有误')
    if (id === 'antarctic-coastal') assert(v.x <= prev.x, '南极环流应向西')
    check(v.x, v.y)
    prev = v
    if (arm) branchChecks.samples++
    else samples++
  }
  const line = rendered.get(current)
  assert(Math.abs(line[0].lon - pts[0].x) < 1e-6 && Math.abs(line[0].lat - pts[0].y) < 1e-6)
  assert(Math.abs(line[line.length - 1].lon - line[0].lon - net.x) < 1e-6, label + ' 日界线方向')
  assert(Math.abs(line[line.length - 1].lat - line[0].lat - net.y) < 1e-6)
  for (let j = 1; j < line.length; j++) {
    const p = line[j - 1], q = line[j]
    const dx = q.lon - p.lon, dy = q.lat - p.lat
    if (id === 'antarctic-coastal') assert(dx < 0, '南极环流实际折线转向异常')
    const d = Math.hypot(dx, dy)
    assert(d > 0 && d < 1, label + ' 绘制断点')
    const steps = Math.ceil(d / 0.02)
    for (let i = 1; i <= steps; i++) {
      check(p.lon + dx * i / steps, p.lat + dy * i / steps)
      if (arm) branchChecks.renderedSamples++
      else renderedSamples++
    }
  }
  if (closest < 0.5) near.push({label, closest: +closest.toFixed(3), at: at.join(', '), landSamples})
  if (landSamples) failed.push(label)
}
console.log({ seasons, records: currents.length, branchSeasons, branchChecks, indianTurnBearings, junctions, crossings, samples, renderedSamples, maxStep, coast: coast?.name || Boolean(coast), antarctic })
if (near.length) console.table(near)
assert(maxStep < 0.025)
assert.equal(failed.length, 0, '曲线经过陆地 ' + failed.join('、'))
