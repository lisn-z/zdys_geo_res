// 上海《地理 必修第一册》图 2-7、图 2-8 与主题练习 2（第 43–47 页）。
// 中纬度示意。本课把热层顶简化为 500 km，真实高度随太阳活动等条件变化，3000 km 只是本次飞行的终点。
export const layers = [
  {
    name: '对流层', bottom: 0, top: 12, stop: 2.2,
    clue: '穿过云层，观察气温和气压。',
    explain: '近地空气主要从地面获得热量，向上通常变冷。这一层集中了约四分之三的大气质量和几乎全部水汽，云雨天气多发生在这里。',
  },
  {
    name: '平流层', bottom: 12, top: 50, stop: 25,
    clue: '进入臭氧集中的区域，气温还会下降吗？',
    explain: '臭氧吸收太阳紫外线，使上部空气增温。这一层下部气温变化小，上部随高度增加而升高。空气较稳定，水汽较少。',
  },
  {
    name: '中间层', bottom: 50, top: 85, stop: 76,
    clue: '留意流星划过时，气温曲线朝哪边转。',
    explain: '这里吸收的太阳辐射少，越往上越冷。流星体高速进入大气时会烧蚀发光。高纬地区夏季在这一层顶部附近偶尔可见夜光云。',
  },
  {
    name: '热层', bottom: 85, top: 500, stop: 160,
    clue: '高纬上空可能出现极光。比较气温和密度的变化。',
    explain: '稀薄的气体吸收太阳高能辐射，粒子运动加快，温度迅速上升。高能带电粒子与大气粒子碰撞，能激发出绚丽的极光。',
  },
  {
    name: '散逸层', bottom: 500, top: 3000, stop: 2200,
    clue: '飞向更稀薄的高空，找找大气的边界。',
    explain: '气温只略有上升，粒子相隔很远，很少碰撞。部分高速轻粒子能逃逸到太空，大气逐渐过渡到外层空间。',
  },
]

// 与五个主层重叠的观察区域。色条只标出本示例的范围，电离层上缘用渐隐表示。
export const regions = {
  ion: {
    name:'电离层', bottom:60, top:1000, stop:120, span:'约 60 km 至 1000 km 以上',
    description:'太阳紫外线、X 射线等使一部分气体电离。这个区域从中间层延伸到热层和散逸层，能影响无线电波的传播。',
  },
  ozone: {
    name:'臭氧层', bottom:15, top:40, stop:25, span:'约 15–40 km',
    description:'平流层中臭氧较集中的区域。臭氧吸收大量有害的太阳紫外线，保护地面生物，也使平流层上部增温。试着比较 25 km 和 45 km 的气温。',
  },
  inverse: {
    name:'逆温层', bottom:0, top:.6, stop:.1, span:'本例 0–0.6 km',
    description:'晴朗微风的夜里，地面辐射冷却使下层空气降温更快。近地面下冷上暖，抑制垂直混合。切换条件，比较示踪粒子能扩散到多高。',
  },
} as const
export type Region=keyof typeof regions

// 分界高度归入较高的一层（例如 12 km 归入平流层），终点仍属于散逸层。
export function layerAt(km: number): number {
  if (Number.isNaN(km)) return 0
  const index = layers.findIndex(layer => km < layer.top)
  return index < 0 ? layers.length - 1 : index
}

// 取 U.S. Standard Atmosphere 1976 的典型量级，按教材将温度转折简化到 12、50、85 km。
// https://www.pdas.com/bigtables.html 表 1，几何高度 km、温度 ℃、压强 hPa、密度 kg/m³。
// 这里是模拟探测值，非上海实测。高空受昼夜、太阳活动等影响很大，只宜比较趋势。
const transition = nearSurface(10, false)
const profile: [number, number, number, number][] = [
  [10, transition.temperature, transition.pressure, transition.density],
  [12, -56.5, 194, 0.312],
  [20, -56.5, 55.29, 0.08891],
  [25, -51.6, 25.49, 0.04008],
  [30, -46.6, 11.97, 0.01841],
  [35, -36.6, 5.746, 8.463e-3],
  [40, -22.8, 2.871, 3.996e-3],
  [45, -9, 1.491, 1.966e-3],
  [50, -2.5, 0.7978, 1.027e-3],
  [60, -26.1, 0.2196, 3.097e-4],
  [70, -53.6, 0.05221, 8.283e-5],
  [75, -64.8, 0.02388, 3.992e-5],
  [80, -74.5, 0.01053, 1.846e-5],
  [85, -85, 0.004457, 8.22e-6],
  [95, -84.7, 7.578e-4, 1.387e-6],
  [100, -78.1, 3.201e-4, 5.604e-7],
  [110, -33.2, 7.149e-5, 9.673e-8],
  [120, 86.9, 2.537e-5, 2.22e-8],
  [140, 286.5, 7.203e-6, 3.831e-9],
  [160, 423.1, 3.039e-6, 1.234e-9],
  [200, 581.4, 8.474e-7, 2.541e-10],
  [250, 668.2, 2.476e-7, 6.071e-11],
  [300, 702.9, 8.77e-8, 1.916e-11],
  [400, 722.7, 1.452e-8, 2.803e-12],
  [500, 726.1, 3.024e-9, 5.215e-13],
  [600, 726.7, 8.213e-10, 1.137e-13],
  [700, 726.82, 3.191e-10, 3.07e-14],
  [800, 726.84, 1.704e-10, 1.136e-14],
  [1000, 726.85, 7.514e-11, 3.561e-15],
]

// 低空按干空气静力平衡近似。晴朗微风夜地面散热，逆温只改变底部 600 m。
// 以逆温层顶为锚点向下积分，使开关前后上方大气一致。
function nearSurface(km: number, inversion: boolean) {
  const gas = 287.05
  const gravity = 9.80665
  const inInversion = inversion && km < 0.6
  const base = inInversion ? 0.6 : 0
  const baseK = 288.15 - 6.5 * base
  const baseP = 1013.25 * (baseK / 288.15) ** (gravity / (gas * 0.0065))
  const slope = inInversion ? 10 : -6.5
  const kelvin = baseK + slope * (km - base)
  const pressure = baseP * (kelvin / baseK) ** (-1000 * gravity / (gas * slope))
  return { temperature: kelvin - 273.15, pressure, density: pressure * 100 / (gas * kelvin) }
}

export function reading(km: number, inversion: boolean) {
  const z = Number.isNaN(km) ? 0 : Math.max(0, Math.min(3000, km))
  if (z <= 10) return nearSurface(z, inversion)
  const last = profile[profile.length - 1]!
  if (z > last[0]) {
    // 标准表到 1000 km。其上只延续稀薄趋势，不用该近似给出定量读数。
    const thin = (last[0] / z) ** 3
    return { temperature: last[1], pressure: last[2] * thin, density: last[3] * thin }
  }

  const upper = profile.findIndex(row => row[0] >= z)
  const [z0, t0, p0, d0] = profile[upper - 1]!
  const [z1, t1, p1, d1] = profile[upper]!
  const fraction = (z - z0) / (z1 - z0)
  // 温度线性插值，跨多个数量级的压强和密度在对数坐标中插值。
  return {
    temperature: t0 + (t1 - t0) * fraction,
    pressure: p0 * (p1 / p0) ** fraction,
    density: d0 * (d1 / d0) ** fraction,
  }
}

// 前五次探测使用常规剖面，最后一次开启近地逆温。correct 为从 0 开始的选项下标。
export const missions: {
  title: string
  question: string
  points: [number, number]
  options: string[]
  correct: number
  reason: string
}[] = [
  {
    title: '穿过云层', question: '这段航程中，每升高 1 千米，气温平均怎样变化？',
    points: [2.2, 6.2], options: ['升高约 6.5 ℃', '降低约 6.5 ℃', '降低约 26 ℃'], correct: 1,
    reason: '升高 4 千米，气温共降低 26 ℃。把温差除以高度差，平均每千米降温 6.5 ℃。',
  },
  {
    title: '穿过臭氧层', question: '继续上升，气温和气压怎样变化？',
    points: [25, 45], options: ['气温和气压都下降', '气温和气压都上升', '气温升高，气压降低'], correct: 2,
    reason: '上方空气柱变轻，气压降低。平流层的臭氧吸收紫外线，使上部空气增温。',
  },
  {
    title: '追踪流星', question: '这段航程的观测结果与对流层有什么相似之处？',
    points: [60, 76], options: ['越高越冷', '空气一样稠密', '气压随高度升高'], correct: 0,
    reason: '气温从约 −26 ℃ 降到 −67 ℃。中间层也往上变冷，空气却比对流层稀薄得多。',
  },
  {
    title: '飞入极光区', question: '气体粒子运动加快，空气也变得更稠密了吗？',
    points: [110, 160], options: ['气温和密度都上升', '气温上升，密度下降', '气温和密度都下降'], correct: 1,
    reason: '热层粒子吸收高能辐射，运动加快。温度高，单位体积内的粒子却很少。',
  },
  {
    title: '接近太空', question: '两次测得的气温很接近，空气的密度呢？',
    points: [550, 950], options: ['继续减小', '保持不变', '逐渐增大'], correct: 0,
    reason: '散逸层气温变化很小，空气仍在变稀。越往外，粒子之间越难相遇。',
  },
  {
    title: '晴夜的逆温', question: '夜间近地空气怎样分布？烟尘容易向上扩散吗？',
    points: [0.1, 0.6], options: ['下暖上冷，容易扩散', '下冷上暖，容易扩散', '下冷上暖，难以扩散'], correct: 2,
    reason: '夜间地面散热，近地空气先冷却。上升 500 米反而升温 5 ℃，冷空气在下，垂直交换受阻。',
  },
]
