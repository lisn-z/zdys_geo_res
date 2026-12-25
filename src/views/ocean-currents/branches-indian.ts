import type { Branch } from './currents'

// 图4-18的粉色细箭头按北半球季节切换。两季中向西的南赤道暖流及其北分支保留。
// 用平行短支表现同向水流；斯里兰卡以南、索马里近岸和马达加斯加岛两侧沿用主线。
export const indianBranches: Branch[] = [
  // 冬季：阿拉伯海北部向西南；赤道北侧另一支向西后转南。
  {
    id: 'ind-w-arabia-north', parent: 'monsoon', kind: 'warm', season: 'winter',
    path: [[72, 13.7], [69.4, 17.3], [65.8, 18.6], [61.2, 17.6], [57.7, 15.3], [55.4, 12.4]],
  },
  {
    id: 'ind-w-arabia-south', parent: 'monsoon', kind: 'warm', season: 'winter',
    path: [[69.5, 3.3], [64.6, 5.5], [59.8, 5.1], [56.5, 2.6], [55.1, -.6], [56, -3.2]],
  },
  // 孟加拉湾北侧东行，海湾东侧回折；南端分向西北和斯里兰卡岛以南。
  {
    id: 'ind-w-bengal-north', parent: 'monsoon', kind: 'warm', season: 'winter',
    path: [[82.8, 13.2], [84.4, 15.9], [86.6, 17.8], [89.1, 18.5]],
  },
  {
    id: 'ind-w-bengal-east', parent: 'monsoon', kind: 'warm', season: 'winter',
    path: [[90.2, 18.3], [91.2, 15.6], [90.9, 12.7], [88.8, 10.1]],
  },
  {
    id: 'ind-w-bengal-arc', parent: 'monsoon', kind: 'warm', season: 'winter',
    path: [[95.3, 8.2], [94.9, 9.9], [92.5, 10.05], [90.2, 8.2], [87.3, 6.5], [83.5, 5.8]],
  },
  {
    id: 'ind-w-ceylon-east', parent: 'monsoon', kind: 'warm', season: 'winter',
    path: [[83.5, 5.8], [83, 7.4], [82.8, 9.6], [81.9, 11.6]],
  },
  // 冬季赤道附近的西行支，分别向南汇入逆流；逆流本身并排东行。
  {
    id: 'ind-w-equatorial', parent: 'monsoon', kind: 'warm', season: 'winter',
    path: [[94.5, 5.2], [91.8, 5.3], [86.3, 2.8], [81.3, 1.3], [76.2, 1.4], [73.8, 2.1]],
  },
  {
    id: 'ind-w-turn-west', parent: 'monsoon', kind: 'warm', season: 'winter',
    path: [[72, 2.1], [70.1, 1], [69.6, -.7], [71.5, -2.1]],
  },
  {
    id: 'ind-w-turn-east', parent: 'monsoon', kind: 'warm', season: 'winter',
    path: [[86.3, 2.8], [84.1, 1], [83.8, -1.2], [86.2, -2.7]],
  },
  {
    id: 'ind-w-counter-north', parent: 'indian-counter', kind: 'warm', season: 'winter',
    path: [[55.1, -.6], [63, -1.35], [71.5, -2.1], [78.4, -2.4], [86.2, -2.7], [92.6, -3], [96.6, -2.9]],
  },
  {
    id: 'ind-w-counter-return', parent: 'indian-counter', kind: 'warm', season: 'winter',
    path: [[92.6, -3], [94, -1.4], [94, .9], [92.6, 3.1]],
  },
  {
    id: 'ind-w-sumatra', parent: 'indian-counter', kind: 'warm', season: 'winter',
    path: [[96.6, -2.9], [98.1, -5.6], [100.6, -7.7], [103.1, -8.7], [106, -9.2]],
  },
  {
    id: 'ind-w-java-return', parent: 'indian-counter', kind: 'warm', season: 'winter',
    path: [[97, -6.1], [98.9, -8.1], [101.2, -10], [100.6, -10.8]],
  },

  // 夏季：北印度洋改为向东。湾内分支从斯里兰卡岛东侧北上后向东分流。
  {
    id: 'ind-s-arabia-north', parent: 'monsoon', kind: 'warm', season: 'summer',
    path: [[55.8, 14.2], [59.4, 17.8], [64.1, 19.5], [68.9, 17.6], [71.8, 13.4]],
  },
  {
    id: 'ind-s-arabia-south', parent: 'monsoon', kind: 'warm', season: 'summer',
    path: [[53.6, -.8], [55.2, 3.6], [58.9, 5.8], [64.7, 5.6], [70.3, 2.8]],
  },
  {
    id: 'ind-s-bengal-cross', parent: 'monsoon', kind: 'warm', season: 'summer',
    path: [[85, 9.8], [87.2, 11.1], [89.4, 10.9], [91.1, 9.1]],
  },
  {
    id: 'ind-s-eastward', parent: 'monsoon', kind: 'warm', season: 'summer',
    path: [[75.5, 4.1], [79.7, 2.6], [85.6, 4.1], [89.8, 4.4], [93.7, 1.8]],
  },
  {
    id: 'ind-s-equatorial', parent: 'monsoon', kind: 'warm', season: 'summer',
    path: [[74.2, 1.1], [78, .58], [83, .81], [87.5, 2]],
  },
  {
    id: 'ind-s-sumatra', parent: 'monsoon', kind: 'warm', season: 'summer',
    path: [[90.5, 1.6], [93.5, -.4], [94.7, -3.4], [94, -6.3], [90.8, -8.6]],
  },

  // 图 4-18 冬夏两幅都标出的南赤道暖流北缘。按回归线和赤道间距校准，
  // 西支末段近北向，中支转向偏东，东支先深向西弯再转东北，均在赤道以南。
  {
    id: 'ind-sec-java', parent: 'indian-sec', kind: 'warm',
    path: [[115.3, -12.1], [110.5, -11.7], [105, -10.9], [100.6, -10.8]],
  },
  {
    id: 'ind-sec-east', parent: 'indian-sec', kind: 'warm',
    path: [[115.1, -15.4], [111.4, -15.7], [107.8, -15.1], [105, -14]],
  },
  {
    id: 'ind-sec-north', parent: 'indian-sec', kind: 'warm',
    path: [[98.3, -11], [93.8, -10.6], [90.4, -10.8], [86.2, -11.5], [82.8, -11.6], [77.6, -10.7]],
  },
  {
    id: 'ind-sec-northwest', parent: 'indian-sec', kind: 'warm',
    path: [[74.6, -11.25], [69.4, -12.15], [66.1, -12.85], [63.1, -13.9]],
  },
  {
    id: 'ind-sec-turn-east', parent: 'indian-sec', kind: 'warm',
    path: [[86.2, -11.5], [84.85, -10.9], [84.05, -9.85], [84.18, -8.62], [85.15, -7.25], [87, -5.8]],
  },
  {
    id: 'ind-sec-turn-mid', parent: 'indian-sec', kind: 'warm',
    path: [[69.4, -12.15], [68.52, -11], [68.23, -9.94], [68.6, -8.86], [69.85, -7.65], [72.15, -6.55]],
  },
  {
    id: 'ind-sec-turn-west', parent: 'indian-sec', kind: 'warm',
    path: [[63.1, -13.9], [60.6, -13.03], [58.1, -11.8], [55.9, -9.9], [55.2, -8.6], [54.9, -6.65]],
  },
  {
    id: 'ind-sec-south', parent: 'indian-sec', kind: 'warm',
    path: [[105, -14], [99.5, -15.2], [93.7, -15.5], [87.3, -15.6]],
  },
  {
    id: 'ind-sec-southwest', parent: 'indian-sec', kind: 'warm',
    path: [[84.6, -15.2], [79, -15.1], [73.1, -15.5], [67, -17.4]],
  },

  // 图4-16 南印度洋环流。马达加斯加东岸暖水续向西，非洲南端的一小支向西北。
  {
    id: 'ind-madagascar-link', parent: 'east-madagascar', kind: 'warm',
    path: [[41, -28.5], [38.1, -28.5], [36, -28.9], [33, -30]],
  },
  {
    id: 'ind-agulhas-leak', parent: 'agulhas', kind: 'warm',
    path: [[21, -37], [18.7, -37.2], [16.9, -36.9], [15.3, -36.2]],
  },
  {
    id: 'ind-agulhas-spur', parent: 'agulhas', kind: 'warm',
    path: [[18.5, -39], [17.4, -40], [15.5, -40.5]],
  },
  {
    id: 'ind-drift-north', parent: 'acc', kind: 'cold',
    path: [[56, -44.2], [62, -41.4], [76, -39.7], [86, -37.2], [92, -35.9]],
  },
  // 澳大利亚西岸外海：一支偏西进入副热带，一支在北上后折向东北。
  {
    id: 'ind-wa-west', parent: 'west-australia', kind: 'cold',
    path: [[110, -26], [106.9, -23.9], [103.8, -22], [99.8, -21.2], [95.4, -22.6]],
  },
  {
    id: 'ind-wa-coast', parent: 'west-australia', kind: 'cold',
    path: [[110.5, -32], [112.4, -28.3], [112.4, -23.6], [114.2, -20.9], [117.9, -17]],
  },
]
