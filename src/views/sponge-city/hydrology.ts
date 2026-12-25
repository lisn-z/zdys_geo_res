// 街区教学水量平衡。各小区独立集水，共用一个排水出口。
// 所有面积、容量和流量都是情景假设，不用于工程设计或实际积水预报。
export type Feature = 'roof' | 'garden' | 'bridge' | 'wetland' | 'paving' | 'plaza' | 'storage'
export const features: Feature[] = ['roof', 'garden', 'bridge', 'wetland', 'paving', 'plaza', 'storage']
export type Plan = Record<Feature, boolean>
type Grade = 0 | 1 | 2
export type Conditions = {
  pattern: Grade | 3 // 均匀、短时、持续、连续三日
  soil: Grade        // 前期土壤湿度
  hard: Grade        // 改造前硬化率
  drain: Grade       // 管网输水能力
  tide: Grade        // 江面水位
  clog: boolean      // 雨水口堵塞
  worn: boolean      // 海绵设施失养
  estate: boolean
  park: boolean
  vault: boolean
  pump: boolean
  board: boolean
  filter: boolean
  strip: boolean
  site: Grade        // 增设生物滞留带的位置，下穿、站口、小区
}
export const defaults: Conditions = {
  pattern: 0, soil: 1, hard: 1, drain: 1, tide: 0,
  clog: false, worn: false, estate: false, park: false, vault: false,
  pump: false, board: false, filter: false, strip: false, site: 1,
}
export const hardPercent = [65, 88, 96] as const
export const pipeCapacity = [30, 55, 85] as const // m³/min
export const seaHeight = [-2.64, -1.40, -.44] as const
export const pumpCapacity = 40
// 调蓄支管在外排瓶颈之前接入，单独设定分流和缓排上限，单位 m³/min。
export const vaultInlet = 40
export const vaultOutlet = 20

export function rainEnd(c: Conditions): number {
  return ([60, 30, 180, 2940] as const)[c.pattern]
}

// rain 为一场或每日的雨量（mm）。整点停雨，下一场开始时进入新的降雨时段。
export function rainNow(c: Conditions, rain: number, minute: number): number {
  if (minute <= 0 || minute >= rainEnd(c)) return 0
  if (c.pattern === 3) return minute % 1440 < 60 ? rain : 0
  return rain * 60 / rainEnd(c)
}

export type Hydro = {
  input: number   // 累计降雨量，水量统一用 m³
  soaked: number  // 已渗入原土的水，不包含仍留在种植层或碎石层内的水
  stored: number  // 设施中本场雨的当前存量，湿地常水位以下的水不计入
  reused: number  // 累计回用
  out: number     // 累计外排
  ponded: number  // 当前低洼路面积水，不含有计划的广场调蓄
  rate: number    // 刚结束的这一分钟的外排流量，m³/min
  level: Record<Feature, number> // 各设施已占用的有效库容比例
  streetCm: number
  passCm: number
  metroOutsideCm: number
  metroCm: number
  sill: number
  parkInflow: number  // 公园接纳的径流，含上游设施的缓排，m³/min
  stripInflow: number // 滞留带接纳的径流，m³/min
  parkLevel: number
  estateLevel: number
  vaultLevel: number
  vaultFlow: number // 地下大池进出流量，入池为正、出池为负（m³/min）
  stripLevel: number
  stripSite: Conditions['site']
  pipeLevel: number
  overflow: number // 本分钟新增地面积水，m³/min，不重复累计原有积水
  drawdown: number // 本分钟地面积水减少量，m³/min
  sea: number
  gravity: number
  pumped: number
  capacity: number // 当前可用外排能力，m³/min
  reuseRate: number
  storageOverflow: number // 满池溢流，失养导致未进入回用设施的水不计入，m³/min
  pavingSeep: number // 当下由透水步道渗入原土的流量，m³/min
  outletSilt: number // 刚流出管口时的相对含沙量
  silt: number     // 流经示范岸段后的相对含沙量
  areaFlood: number
  roads: number
}

export const area = 100_000
export const pondArea = 10_000 // 低洼道路的等效积水面积，ponded / pondArea 得平均水深（m）
export const outletCapacity = pipeCapacity[1] // m³/min

// 每行独占一片汇水区。调蓄深度和入渗能力均折算到该汇水区，非设施实体深度。
// 屋顶有防水层，湿地和广场在本例中防渗，蓄水池只回用或溢流。
type Cell = { catchment: number; depth: number; infiltration: number; delay: number }
const cells: Record<Feature, Cell> = {
  //           面积（m²）          调蓄（mm） 入渗（mm/h）         缓排时间常数（min）
  roof:    { catchment: 10_000, depth: 20, infiltration: 0, delay: 145 },
  garden:  { catchment: 13_000, depth: 48, infiltration: 8, delay: 145 },
  bridge:  { catchment:  8_000, depth: 45, infiltration: 6, delay: 120 },
  wetland: { catchment: 15_000, depth: 55, infiltration: 0, delay: 200 },
  paving:  { catchment: 11_000, depth: 44, infiltration: 9, delay: 150 },
  plaza:   { catchment: 13_000, depth: 58, infiltration: 0, delay: 95 },
  storage: { catchment:  8_000, depth: 60, infiltration: 0, delay: Infinity },
}
// 余下的 2.2 公顷由老小区与普通绿地共享。低硬化率时，另有 1.3 公顷
// 绿地分布在街角、滨水和广场片区，各片区先扣自然入渗，再收集剩余径流。
const districtArea = area - features.reduce((sum, k) => sum + cells[k].catchment, 0)
// 老小区仍有住宅屋面与硬质通道，不可把整个片区视为能直接入渗的绿地。
export const districtHardFloor = 8_000 // m²，教学假设
const greenDistricts: Feature[] = ['garden', 'wetland', 'paving', 'plaza']
const greenCatchment = greenDistricts.reduce((sum, k) => sum + cells[k].catchment, 0)
const empty = () => ({ roof: 0, garden: 0, bridge: 0, wetland: 0, paving: 0, plaza: 0, storage: 0 })
export const extraCapacity = { estate: 360, park: 1000, vault: 1800, strip: 260 } // m³
const retention = { roof: .3, garden: .72, bridge: .62, wetland: .68, paving: .55, plaza: .12, storage: .5 }

// 含沙量采用相对尺度。接纳的径流先截留部分泥沙，再与存水充分混合。
// 排水、下渗或回用均按混合后的含沙量带走泥沙。净化不扣水量。
type Flow = { volume: number; load: number }
const pool = (): Flow => ({ volume: 0, load: 0 })
const concentration = (f: Flow) => f.volume > 0 ? Math.min(1, f.load / f.volume) : 0
function transfer(from: Flow, to: Flow, volume: number, removed = 0) {
  const load = volume * concentration(from)
  to.volume += volume
  to.load += load * (1 - removed)
  from.volume -= volume
  from.load = from.volume > 0 ? Math.max(0, from.load - load) : 0
}

function detain(runoff: Flow, tank: Flow, share: number, cap: number, delay: number,
                seepLimit: number, removal: number, reuseLimit = 0) {
  const inflow = runoff.volume * share
  transfer(runoff, tank, inflow, removal)
  const silt = concentration(tank)
  const seep = Math.min(tank.volume, seepLimit)
  const use = Math.min(tank.volume - seep, reuseLimit)
  const left = tank.volume - seep - use
  // 有缓排口的设施按时间常数泄流，超出有效库容的部分立即溢流。
  tank.volume = left < 1e-9 ? 0 : Math.min(cap, left - left / delay)
  tank.load = tank.volume * silt
  runoff.volume += left - tank.volume
  runoff.load += (left - tank.volume) * silt
  return { seep, use, inflow, spill: left - cap > 1e-9 ? left - cap : 0 }
}

export const streetLimits = [15,30] as const
export const passLimit = 20 // 下穿通行中断的教学判据（cm）
export const metroSill = (board: boolean) => board ? 45 : 10
// 下穿、站口是同一片积水区的观测点，不能把局部水深另算一份水量。
// 受淹面积由平均积水程度估算，三条道路的中断判据属于情景设定。
// 清除逐分钟累加留下的浮点尾差，显示时的 0.1 cm 舍入不参与封路和越槛。
const depthCm = (cm: number) => Math.round(cm * 1e9) / 1e9
function affected(meanCm: number, stripLevel: number, site: Conditions['site'], sill: number) {
  const streetCm = depthCm(meanCm)
  // 同一条滞留带对邻近低点的额外削峰不能超过其实际存水量折算的水深。
  // 设受益片区为低洼道路的 1/5。全区水账已计入暂存，此处只分配局部水深。
  const relief = stripLevel * extraCapacity.strip * 100 / (pondArea / 5)
  const passCm = depthCm(meanCm * 1.6 - (site === 0 ? Math.min(meanCm * .4, relief) : 0))
  const metroOutsideCm = depthCm(meanCm - (site === 1 ? Math.min(meanCm * .25, relief) : 0))
  return {
    streetCm, passCm, metroOutsideCm, sill,
    metroCm: Math.max(0, metroOutsideCm - sill),
    areaFlood: pondArea * Math.min(1, Math.sqrt(streetCm / 35)),
    roads: Number(passCm >= passLimit) + Number(streetCm >= streetLimits[0]) + Number(streetCm >= streetLimits[1]),
  }
}

export function simulate(plan: Plan, rain: number, c: Conditions = defaults) {
  const end = rainEnd(c)
  const sea = seaHeight[c.tide]
  const inletFactor = c.clog ? .5 : 1
  const pipe = pipeCapacity[c.drain] * inletFactor
  const diversion = vaultInlet * inletFactor
  const gravityMax = pipe * (1 - c.tide / 2) // 高潮闭闸防倒灌，泵排与自排共用上游管网
  const capacity = Math.min(pipe, gravityMax + (c.pump ? pumpCapacity : 0))
  const sill = metroSill(c.board)
  const stripSite = c.strip ? c.site : defaults.site
  const samples: Hydro[] = [{
    input: 0, soaked: 0, stored: 0, reused: 0, out: 0, ponded: 0, rate: 0, level: empty(),
    parkInflow: 0, stripInflow: 0, parkLevel: 0, estateLevel: 0, stripLevel: 0, stripSite, vaultLevel: 0, vaultFlow: 0, pipeLevel: 0,
    overflow: 0, drawdown: 0, sea, gravity: 0, pumped: 0, capacity, reuseRate: 0, storageOverflow: 0, pavingSeep: 0, outletSilt: 0, silt: 0,
    ...affected(0, 0, stripSite, sill),
  }]
  const tanks = Object.fromEntries(features.map(k => [k, pool()])) as Record<Feature, Flow>
  const road = pool(), estate = pool(), strip = pool(), park = pool(), vault = pool()
  const green = area * (100 - hardPercent[c.hard]) / 100
  const sharedGreen = Math.min(green, districtArea - districtHardFloor)
  const greenArea = empty()
  for (const k of greenDistricts) greenArea[k] = (green - sharedGreen) * cells[k].catchment / greenCatchment
  const intake = c.worn ? .5 : 1
  const soil = ([1.5, 1, .3] as const)[c.soil]
  let input = 0, soaked = 0, reused = 0, out = 0
  // 多算一步，单独保留终点之后的瞬时流向。统计、曲线只到雨后第 60 分钟。
  for (let minute = 1; minute <= end + 61; minute++) {
    const depth = rainNow(c, rain, minute - .5) / 60_000 // mm/h → m/min
    const day = Math.floor((minute - 1) / 1440)
    // 跨日保留地面和设施存水。用前几日降雨量估计湿润对后续入渗能力的影响。
    const infiltration = .25 + (soil - .25) * Math.exp(-day * rain / 90)
    const natural = Math.min(depth, 15 * infiltration / 60_000)
    const districtLoss = sharedGreen * natural
    const direct = depth * districtArea - districtLoss
    // 同一场雨早期的冲刷较强。连续三日每天有少量新泥沙补充。
    const dailyInput = Math.max(0, input - day * rain * area / 1000)
    const siltIn = (.22 + .78 * Math.exp(-dailyInput / 1500)) / (1 + .25 * day)
    const runoff: Flow = { volume: direct, load: direct * siltIn }
    input += depth * area
    soaked += districtLoss
    if (c.estate) {
      soaked += detain(runoff, estate, intake * .55, extraCapacity.estate, 130, 1.5 * infiltration, .55).seep
    }

    let stored = 0, reuseRate = 0, storageOverflow = 0, pavingSeep = 0
    const level = empty()
    for (const k of features) {
      const cell = cells[k]
      const loss = greenArea[k] * natural
      const volume = depth * cell.catchment - loss
      soaked += loss
      const local: Flow = { volume, load: volume * siltIn }
      if (plan[k]) {
        const cap = cell.depth * cell.catchment / 1000
        const seepLimit = cell.infiltration * cell.catchment * infiltration / 60_000
        const useLimit = k === 'storage' && !depth ? 2.5 : 0
        const result = detain(local, tanks[k], intake, cap, cell.delay, seepLimit, retention[k], useLimit)
        if (k === 'storage') storageOverflow = result.spill
        if (k === 'paving') pavingSeep = result.seep
        soaked += result.seep
        reuseRate += result.use
        stored += tanks[k].volume
        level[k] = cap - tanks[k].volume < 1e-9 ? 1 : tanks[k].volume / cap
      }
      runoff.volume += local.volume
      runoff.load += local.load
    }
    reused += reuseRate

    // 增设的滞留带与公园分流上游剩余径流，不能重复接收同一份降雨。
    let stripInflow = 0, parkInflow = 0
    if (c.strip) {
      const share = ([.18, .12, .08] as const)[c.site]
      const detained = detain(runoff, strip, intake * share, extraCapacity.strip, 90, 1.2 * infiltration, .7)
      soaked += detained.seep
      stripInflow = detained.inflow
    }
    if (c.park) {
      const detained = detain(runoff, park, intake * .3, extraCapacity.park, 150, 1.8 * infiltration, .5)
      soaked += detained.seep
      parkInflow = detained.inflow
    }
    const previous = road.volume
    road.volume += runoff.volume
    road.load += runoff.load
    // 地下大池与屋面回用池分开。来水超过可排能力的七成即分流，低于该值时用余量缓排。
    const previousVault = vault.volume
    if (c.vault) {
      const excess = road.volume - .7 * capacity
      if (excess > 0) transfer(road, vault, Math.min(excess, diversion, extraCapacity.vault - vault.volume))
      else transfer(vault, road, Math.min(-excess, vault.volume, vaultOutlet))
    }
    stored += estate.volume + strip.volume + park.volume + vault.volume
    // 主干管和分流支管并联，分流本身不消耗主干管的外排能力。
    const vaultFlow = vault.volume - previousVault
    const mainLoad = capacity ? road.volume / capacity : Number(road.volume > 0)
    const pipeLevel = Math.min(1, Math.max(mainLoad, vaultFlow / diversion))
    const rate = Math.min(road.volume, capacity)
    const gravity = Math.min(rate, gravityMax), pumped = rate - gravity
    const mixed = concentration(road)
    const outletSilt = rate > 0 ? mixed : 0
    const silt = outletSilt * (c.filter ? .3 : 1)
    out += rate
    road.volume -= rate
    if (road.volume < 1e-9) road.volume = 0
    road.load = road.volume * mixed
    const ponded = road.volume, streetCm = ponded * 100 / pondArea
    const stripLevel = strip.volume / extraCapacity.strip
    samples.push({
      input, soaked, stored, reused, out, ponded, rate, level,
      parkInflow, stripInflow, parkLevel: park.volume / extraCapacity.park, estateLevel: estate.volume / extraCapacity.estate,
      stripLevel, stripSite, vaultLevel: vault.volume / extraCapacity.vault,
      vaultFlow, pipeLevel, overflow: Math.max(0, ponded - previous), drawdown: Math.max(0, previous - ponded),
      sea, gravity, pumped, capacity, reuseRate, storageOverflow, pavingSeep, outletSilt, silt,
      ...affected(streetCm, stripLevel, stripSite, sill),
    })
  }
  const following = samples.pop()!
  return Object.assign(samples, { following })
}

// 插值各项水量和占用率，阈值判据再按插值水深计算，不能出现半条道路中断。
export function sample(series: ReturnType<typeof simulate>, minute: number): Hydro {
  const t = Math.max(0, Math.min(series.length - 1, minute))
  const i = Math.floor(t), a = series[i]!
  if (t === 0) return a
  const b = series[i + 1] ?? series.following
  const mix = (x: number, y: number) => x + (y - x) * (t - i)
  const level = empty()
  for (const k of features) level[k] = mix(a.level[k], b.level[k])
  const stripLevel = mix(a.stripLevel, b.stripLevel)
  // 存量按时刻插值。流量取该段累计量的斜率，整分换段时立即使用新方向。
  // 例如 60 分钟停雨，不能把上一分钟的井口冒水延续到退水过程。
  return {
    input: mix(a.input, b.input), soaked: mix(a.soaked, b.soaked),
    stored: mix(a.stored, b.stored), reused: mix(a.reused, b.reused),
    out: mix(a.out, b.out), ponded: mix(a.ponded, b.ponded), rate: b.rate, level,
    parkInflow: b.parkInflow, stripInflow: b.stripInflow,
    estateLevel: mix(a.estateLevel, b.estateLevel), parkLevel: mix(a.parkLevel, b.parkLevel),
    stripLevel, stripSite: a.stripSite, vaultLevel: mix(a.vaultLevel, b.vaultLevel),
    vaultFlow: b.vaultFlow, // 当前插值段的库容斜率，避免进出方向与水位升降相反
    pipeLevel: b.pipeLevel, overflow: b.overflow, drawdown: b.drawdown,
    sea: a.sea, capacity: a.capacity, gravity: b.gravity, pumped: b.pumped,
    // 分钟总量可能含有蓄满后的溢流，不能提前到插值水面还未到达溢流口的时刻。
    storageOverflow: level.storage === 1 ? b.storageOverflow : 0,
    reuseRate: b.reuseRate, pavingSeep: b.pavingSeep,
    outletSilt: b.outletSilt, silt: b.silt,
    ...affected(mix(a.ponded, b.ponded) * 100 / pondArea, stripLevel, a.stripSite, a.sill),
  }
}

export function metrics(series: Hydro[]) {
  const last = series.length - 1, final = series[last]!, rainStop = last - 60
  let peakCm = 0, metroPeak = 0, siltLoad = 0, area = 0, roads = 0, clear: number | null = 0
  for (let i = 0; i <= last; i++) {
    const s = series[i]!
    peakCm = Math.max(peakCm, s.streetCm)
    metroPeak = Math.max(metroPeak, s.metroCm)
    // 每行代表一分钟的排水。按外排水量加权，停排的时段不稀释平均值。
    siltLoad += s.silt * s.rate
    area = Math.max(area, s.areaFlood)
    roads = Math.max(roads, s.roads)
    if (i >= rainStop && s.ponded > 1e-7) clear = i === last ? null : i + 1 - rainStop
  }
  const meanSilt = final.out > 0 ? siltLoad / final.out : null
  return { peakCm, metroPeak, meanSilt, area, roads, clear, use: final.input ? 100 * final.reused / final.input : 0 }
}
