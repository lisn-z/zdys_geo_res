import { createRouter, createWebHistory } from 'vue-router'

export const routes = [


  {
    path: '/',
    name: '/',
    meta: {
      title: '首页',
    },
    component: () => import('@/App.vue'),
  },
  {
    path: '/apparent-motion-of-the-sun',
    name: 'apparent-motion-of-the-sun',
    meta: {
      title: '太阳视运动',
      tags: ['第一批'],
    },
    component: () => import('@/views/apparent-motion-of-the-sun/index.vue'),
  },
  {
    path: '/earth-motion',
    name: 'earth-motion',
    meta: {
      title: '地球运动',
      tags: ['第一批'],
    },
    component: () => import('@/views/earth-motion/index.vue'),
  },
  {
    path: '/grid-system-mini-game',
    name: 'grid-system-mini-game',
    meta: {
      title: '经纬网小游戏',
      tags: ['第一批'],
    },
    component: () => import('@/views/grid-system-mini-game/index.vue'),
  },
  {
    path: '/zdys-calculator',
    name: 'zdys-calculator',
    meta: {
      title: '智地有申计算器',
      tags: ['第一批'],
    },
    component: () => import('@/views/zdys-calculator/index.vue'),
  },
  {
    path: '/solar-system',
    name: 'solar-system',
    meta: {
      title: '太阳系',
      tags: ['第一批'],
    },
    component: () => import('@/views/solar-system/index.vue'),
  },
  {
    path: '/put-it-together',
    name: 'put-it-together',
    meta: {
      title: '拼一拼（中国省级行政区）',
      tags: ['第一批'],
    },
    component: () => import('@/views/put-it-together/index.vue'),
  },

  {
    path: '/threeD-terrain',
    name: '3D-terrain',
    meta: {
      title: '等高线地形图 · 三维投影',
      tags: ['第一批'],
    },
    component: () => import('@/views/threeD-terrain/index.vue'),
  },
  {
    path: '/topo-builder',
    name: 'topo-builder',
    meta: {
      title: '智构地形',
      tags: ['暂时不上'],
    },
    component: () => import('@/views/topo-builder/index.vue'),
  },
  {
    path: '/earth-rotation',
    name: 'earth-rotation',
    meta: {
      title: '地球自转与时区',
      tags: ['第一批'],
    },
    component: () => import('@/views/earth-rotation/index.vue'),
  },
  {
    path: '/moon-phase',
    name: 'moon-phase',
    meta: {
      title: '月相模拟',
      tags: ['第一批'],
    },
    component: () => import('@/views/moon-phase/index.vue'),
  },
  {
    path: '/soil-profile',
    name: 'soil-profile',
    meta: {
      title: '土壤剖析',
      tags: ['第二批'],
    },
    component: () => import('@/views/soil-profile/index.vue'),
  },
  {
    path: '/skeleton',
    name: 'skeleton',
    meta: {
      title: '骨架屏（非课件）',
      tags: ['禁用'],
    },
    component: () =>
      import('@/views/skeleton/index.vue'),
  },
  {
    path: '/temperature-and-precipitation',
    name: 'temperature-and-precipitation',
    meta: {
      title: '气温和降水量',
      tags: ['第一批'],
    },
    component: () => import('@/views/temperature-and-precipitation/index.vue'),
  },
  {
    path: '/general-atmospheric-circulation',
    name: 'general-atmospheric-circulation',
    meta: {
      title: '大气环流',
      tags: ['第一批'],
    },
    component: () =>
      import('@/views/general-atmospheric-circulation/index.vue'),
  },
  {
    path: '/soil-erosion',
    name: 'soil-erosion',
    meta: {
      title: '水土流失',
      tags: ['第一批'],
    },
    component: () =>
      import('@/views/soil-erosion/index.vue'),
  },
  {
    path: '/earth-evolution',
    name: 'earth-evolution',
    meta: {
      title: '地球的演化',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/earth-evolution/index.vue'),
  },
  {
    path: '/find-terrain',
    name: 'find-terrain',
    meta: {
      title: '找地形',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/find-terrain/index.vue'),
  },
  {
    path: '/find-neighborhood',
    name: 'find-neighborhood',
    meta: {
      title: '找邻居',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/find-neighborhood/index.vue'),
  },
  {
    path: '/the-twenty-four-solar-term',
    name: 'the-twenty-four-solar-term',
    meta: {
      title: '二十四节气 · 地球公转',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/the-twenty-four-solar-term/index.vue'),
  },
  {
    path: '/sunshine',
    name: 'sunshine',
    meta: {
      title: '不同纬度的太阳辐射差异',
      tags: ['暂时不上'],
    },
    component: () =>
      import('@/views/sunshine/index.vue'),
  },
  {
    path: '/earth-ball',
    name: 'earth-ball',
    meta: {
      title: '观察：地球是球形的',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/earth-ball/index.vue'),
  },
  {
    path: '/layers-inside-the-earth',
    name: 'layers-inside-the-earth',
    meta: {
      title: '地球内部圈层与地震波',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/layers-inside-the-earth/index.vue'),
  },
  {
    path: '/solar-and-lunar-eclipses',
    name: 'solar-and-lunar-eclipses',
    meta: {
      title: '日食和月食',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/solar-and-lunar-eclipses/index.vue'),
  },
  {
    path: '/tidal-phenomenon',
    name: 'tidal-phenomenon',
    meta: {
      title: '潮汐现象',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/tidal-phenomenon/index.vue'),
  },
  {
    path: '/runoff-simulation',
    name: 'runoff-simulation',
    meta: {
      title: '径流模拟',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/runoff-simulation/index.vue'),
  },
  {
    path: '/foehn-effect',
    name: 'foehn-effect',
    meta: {
      title: '焚风效应',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/foehn-effect/index.vue'),
  },

  {
    path: '/shijing-shanhe',
    name: 'shijing-shanhe',
    meta: {
      title: '诗境·山河',
      tags: ['第二批'],
    },
    component: () =>
      import('@/views/shijing-shanhe/index.vue'),
  },
  {
    path: '/karst-landform',
    name: 'karst-landform',
    meta: {
      title: '喀斯特地貌',
      tags: ['第三批'],
    },
    component: () =>
      import('@/views/karst-landform/index.vue'),
  },
  {
    path: '/thermal-circulation',
    name: 'thermal-circulation',
    meta: {
      title: '热力环流',
      tags: ['第三批'],
    },
    component: () =>
      import('@/views/thermal-circulation/index.vue'),
  },
  {
    path: '/sea-and-land-breezes',
    name: 'sea-and-land-breezes',
    meta: {
      title: '海陆风',
      tags: ['第三批'],
    },
    component: () =>
      import('@/views/sea-and-land-breezes/index.vue'),
  },
  {
    path: '/valley-breeze',
    name: 'valley-breeze',
    meta: {
      title: '山谷风',
      tags: ['第三批'],
    },
    component: () =>
      import('@/views/valley-breeze/index.vue'),
  },
  {
    path: '/city-breezes',
    name: 'city-breezes',
    meta: {
      title: '城市风 · 城市热岛环流',
      tags: ['第三批'],
    },
    component: () =>
      import('@/views/city-breezes/index.vue'),
  },

  {
    path: '/thermal-circulation-laboratory',
    name: 'thermal-circulation-laboratory',
    meta: {
      title: '热力环流实验室',
      tags: ['第三批'],
    },
    component: () =>
      import('@/views/thermal-circulation-laboratory/index.vue'),
  },
  {
    path: '/narrowing-effect',
    name: 'narrowing-effect',
    meta: {
      title: '狭管效应',
      tags: ['第三批'],
    },
    component: () =>
      import('@/views/narrowing-effect/index.vue'),
  },
  {
    path: '/three-feature-of-map',
    name: 'three-feature-of-map',
    meta: {
      title: '地图三要素',
      tags: ['第三批'],
    },
    component: () =>
      import('@/views/three-feature-of-map/index.vue'),
  },
  {
    path: '/the-process-of-atmospheric-heating',
    name: 'the-process-of-atmospheric-heating',
    meta: {
      title: '大气受热过程',
      tags: ['第四批'],
    },
    component: () =>
      import('@/views/the-process-of-atmospheric-heating/index.vue'),
  },
  {
    path: '/flying-into-space',
    name: 'flying-into-space',
    meta: {
      title: '飞向太空',
      tags: ['第四批'],
    },
    component: () =>
      import('@/views/flying-into-space/index.vue'),
  },
  {
    path: '/making-a-globe',
    name: 'making-a-globe',
    meta: {
      title: '制作地球仪',
      tags: ['第四批'],
    },
    component: () =>
      import('@/views/making-a-globe/index.vue'),
  },
  {
    path: '/geological-time',
    name: 'geological-time',
    meta: {
      title: '地质年代的划分',
      tags: ['第四批'],
    },
    component: () => import('@/views/geological-time/index.vue'),
  },

  {
    path: '/find-capitals',
    name: 'find-capitals',
    meta: {
      title: '找省会 · 识首府',
      tags: ['第四批'],
    },
    component: () => import('@/views/find-capitals/index.vue'),
  },
  {
    path: '/continental-drift',
    name: 'continental-drift',
    meta: {
      title: '海陆变迁 · 大陆漂移',
      tags: ['第五批'],
    },
    component: () => import('@/views/continental-drift/index.vue'),
  },
  {
    path: '/earthquake-house',
    name: 'earthquake-house',
    meta: {
      title: '抗震小屋的启示',
      tags: ['第五批'],
    },
    component: () => import('@/views/earthquake-house/index.vue'),
  },
  {
    path: '/seafloor-topography',
    name: 'seafloor-topography',
    meta: {
      title: '海底地形',
      tags: ['第五批'],
    },
    component: () =>
      import('@/views/seafloor-topography/index.vue'),
  },
  {
    path: '/weather-observation',
    name: 'weather-observation',
    meta: {
      title: '气象观测活动',
      tags: ['第五批']
    },
    component: () => import('@/views/weather-observation/index.vue'),
  },
  {
    path: '/ocean-atmosphere-interaction',
    name: 'ocean-atmosphere-interaction',
    meta: {
      title: '海—气相互作用',
      tags: ['第五批'],
    },
    component: () => import('@/views/ocean-atmosphere-interaction/index.vue'),
  },
  {
    path: '/mineral-resources-house',
    name: 'mineral-resources-house',
    meta: { title: '矿产资源与我们的生活', tags: ['第五批'] },
    component: () => import('@/views/mineral-resources-house/index.vue'),
  },
  {
    path: '/yellow-river-perched-channel',
    name: 'yellow-river-perched-channel',
    meta: { title: '黄河地上河', tags: ['第五批'] },
    component: () => import('@/views/yellow-river-perched-channel/index.vue'),
  },
  {
    path: '/deep-sea-hydrates',
    name: 'deep-sea-hydrates',
    meta: { title: '深海可燃冰开采', tags: ['第五批'] },
    component: () => import('@/views/deep-sea-hydrates/index.vue'),
  },
  {
    path: '/settlement-morphology',
    name: 'settlement-morphology',
    meta: { title: '聚落选址与形态', tags: ['第五批'] },
    component: () => import('@/views/settlement-morphology/index.vue'),
  },
  {
    path: '/machu-picchu-guardian',
    name: 'machu-picchu-guardian',
    meta: { title: '马丘比丘·古城守护者', tags: ['暂时不上'] },
    component: () => import('@/views/machu-picchu-guardian/index.vue'),
  },
  {
    path: '/landslide-debris-flow',
    name: 'landslide-debris-flow',
    meta: { title: '滑坡泥石流与避险', tags: ['第五批'] },
    component: () => import('@/views/landslide-debris-flow/index.vue'),
  },
  {
    path: '/storm-surge',
    name: 'storm-surge',
    meta: { title: '风暴潮与沿岸淹没', tags: ['第六批'] },
    component: () => import('@/views/storm-surge/index.vue'),
  },
  {
    path: '/simple-seismograph',
    name: 'simple-seismograph',
    meta: { title: '制作简易地震仪', tags: ['第六批'] },
    component: () => import('@/views/simple-seismograph/index.vue'),
  },
  {
    path: '/simple-photovoltaic',
    name: 'simple-photovoltaic',
    meta: { title: '制作简易光伏发电装置', tags: ['第六批'] },
    component: () => import('@/views/simple-photovoltaic/index.vue'),
  },
  {
    path: '/roof-and-rainfall',
    name: 'roof-and-rainfall',
    meta: { title: '民居屋顶与降水', tags: ['第六批'] },
    component: () => import('@/views/roof-and-rainfall/index.vue'),
  },
  {
    path: '/solar-salt-making',
    name: 'solar-salt-making',
    meta: { title: '模拟古法晒盐', tags: ['第六批'] },
    component: () => import('@/views/solar-salt-making/index.vue'),
  },
  {
    path: '/simple-rain-gauge',
    name: 'simple-rain-gauge',
    meta: { title: '制作与改进雨量计', tags: ['第六批'] },
    component: () => import('@/views/simple-rain-gauge/index.vue'),
  },
  {
    path: '/seawater-properties',
    name: 'seawater-properties',
    meta: { title: '海水的性质', tags: ['第六批'] },
    component: () => import('@/views/seawater-properties/index.vue'),
  },
  {
    path: '/yardang-landform',
    name: 'yardang-landform',
    meta: { title: '雅丹地貌的形成与演变', tags: ['第七批'] },
    component: () => import('@/views/yardang-landform/index.vue'),
  },
  {
    path: '/coastal-erosion',
    name: 'coastal-erosion',
    meta: { title: '海蚀地貌的形成与演变', tags: ['第七批'] },
    component: () => import('@/views/coastal-erosion/index.vue'),
  },
  {
    path: '/coastal-deposition',
    name: 'coastal-deposition',
    meta: { title: '海积地貌的形成与演变', tags: ['第七批'] },
    component: () => import('@/views/coastal-deposition/index.vue'),
  },
  {
    path: '/loess-landform',
    name: 'loess-landform',
    meta: { title: '黄土地貌的形成与演变', tags: ['第七批'] },
    component: () => import('@/views/loess-landform/index.vue'),
  },
  {
    path: '/glacial-landform',
    name: 'glacial-landform',
    meta: { title: '冰川地貌的形成与演变', tags: ['第七批'] },
    component: () => import('@/views/glacial-landform/index.vue'),
  },
  {
    path: '/sand-dune-migration',
    name: 'sand-dune-migration',
    meta: { title: '沙丘的形成与演变', tags: ['第七批'] },
    component: () => import('@/views/sand-dune-migration/index.vue'),
  },
  {
    path: '/wind-erosion',
    alias: '/wind-eroded-mushroom',
    name: 'wind-erosion',
    meta: { title: '风蚀地貌的形成与演变', tags: ['第七批'] },
    component: () => import('@/views/wind-erosion/index.vue'),
  },
  {
    path: '/danxia-landform',
    name: 'danxia-landform',
    meta: { title: '丹霞地貌的形成与演变', tags: ['第七批'] },
    component: () => import('@/views/danxia-landform/index.vue'),
  },
  {
    path: '/karst-evolution',
    name: 'karst-evolution',
    meta: { title: '喀斯特地貌的形成与演变', tags: ['第七批'] },
    component: () => import('@/views/karst-evolution/index.vue'),
  },
  {
    path: '/river-landforms',
    name: 'river-landforms',
    meta: { title: '河流地貌的形成与演变', tags: ['第七批', '重构'] },
    component: () => import('@/views/river-landforms/index.vue'),
  },
  {
    path: '/urban-land-rent',
    name: 'urban-land-rent',
    meta: { title: '城市地租递减与土地利用分布', tags: ['第七批'] },
    component: () => import('@/views/urban-land-rent/index.vue'),
  },
  {
    path: '/seawater-salinity',
    name: 'seawater-salinity',
    meta: { title: '海水盐度的影响因素', tags: ['第七批'] },
    component: () => import('@/views/seawater-salinity/index.vue'),
  },
  // 第八批按制作顺序放在目录末尾，重构课件沿用原路径。
  {
    path: '/volcano',
    name: 'volcano',
    meta: {
      title: '火山地貌的形成与演变',
      tags: ['第八批', '重构'],
    },
    component: () =>
      import('@/views/volcano/index.vue'),
  },
  {
    path: '/fold-fault',
    name: 'fold-fault',
    meta: {
      title: '构造地貌——褶皱与断层',
      tags: ['第八批', '重构'],
    },
    component: () =>
      import('@/views/fold-fault/index.vue'),
  },
  {
    path: '/atmosphere-vertical-layers',
    name: 'atmosphere-vertical-layers',
    meta: {
      title: '大气垂直分层',
      tags: ['第八批', '重构'],
    },
    component: () =>
      import('@/views/atmosphere-vertical-layers/index.vue'),
  },
  {
    path: '/rock-cycle',
    name: 'rock-cycle',
    meta: { title: '岩石圈的物质循环', tags: ['第八批'] },
    component: () => import('@/views/rock-cycle/index.vue'),
  },
  {
    path: '/coastal-engineering',
    name: 'coastal-engineering',
    meta: { title: '海岸工程与岸线变化', tags: ['第八批'] },
    component: () => import('@/views/coastal-engineering/index.vue'),
  },
  {
    path: '/mountain-zonation',
    name: 'mountain-zonation',
    meta: { title: '山地垂直自然带', tags: ['第八批'] },
    component: () => import('@/views/mountain-zonation/index.vue'),
  },
  {
    path: '/dujiangyan',
    name: 'dujiangyan',
    meta: { title: '都江堰水利工程', tags: ['第八批'] },
    component: () => import('@/views/dujiangyan/index.vue'),
  },
  {
    path: '/karez',
    name: 'karez',
    meta: { title: '坎儿井水利工程', tags: ['第八批'] },
    component: () => import('@/views/karez/index.vue'),
  },
  {
    path: '/three-gorges',
    name: 'three-gorges',
    meta: { title: '长江三峡工程', tags: ['第八批'] },
    component: () => import('@/views/three-gorges/index.vue'),
  },
  {
    path: '/river-recharge',
    name: 'river-recharge',
    meta: { title: '河流补给与流量的季节变化', tags: ['第八批'] },
    component: () => import('@/views/river-recharge/index.vue'),
  },
  {
    path: '/south-north-water',
    name: 'south-north-water',
    meta: { title: '南水北调工程', tags: ['第八批'] },
    component: () => import('@/views/south-north-water/index.vue'),
  },
  {
    path: '/river-ice-jam',
    name: 'river-ice-jam',
    meta: { title: '河流凌汛的形成与防治', tags: ['第八批'] },
    component: () => import('@/views/river-ice-jam/index.vue'),
  },
  {
    path: '/yangtze-salt-tide',
    name: 'yangtze-salt-tide',
    meta: { title: '长江口咸潮入侵与上海供水', tags: ['第八批'] },
    component: () => import('@/views/yangtze-salt-tide/index.vue'),
  },
  {
    path: '/qiantang-bore',
    name: 'qiantang-bore',
    meta: { title: '钱塘江涌潮的形成与传播', tags: ['第八批'] },
    component: () => import('@/views/qiantang-bore/index.vue'),
  },
  {
    path: '/water-recycle',
    name: 'water-recycle',
    meta: { title: '水循环', tags: ['第八批', '重构'] },
    component: () => import('@/views/water-recycle/index.vue'),
  },
  {
    path: '/sponge-city',
    name: 'sponge-city',
    meta: { title: '海绵城市', tags: ['第八批', '重构'] },
    component: () => import('@/views/sponge-city/index.vue'),
  },
  {
    path: '/ocean-currents',
    name: 'ocean-currents',
    meta: { title: '洋流的形成与全球分布', tags: ['第八批'] },
    component: () => import('@/views/ocean-currents/index.vue'),
  },
  {
    path: '/ocean-impacts',
    name: 'ocean-impacts',
    meta: { title: '洋流对地理环境和人类活动的影响', tags: ['第八批'] },
    component: () => import('@/views/ocean-impacts/index.vue'),
  },
  {
    path: '/frontal-system',
    name: 'frontal-system',
    meta: { title: '锋面系统与气旋', tags: ['第八批', '重构'] },
    component: () => import('@/views/frontal-system/index.vue'),
  },
]

export const routesNav = routes.map((route) => {
  return {
    path: route.path,
    name: route.name,
    meta: route.meta,
  }
})

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

export default router
