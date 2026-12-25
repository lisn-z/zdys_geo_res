import type { Branch } from './currents'

// 图 4-16 的细箭头。parent 供同一流系联动，local 仅随相邻海区显示，不参与高亮。
// 跨日界线按经度短弧连续展开。
export const branches: Branch[] = [
  // 西北太平洋、鄂霍次克海、日本海、东海及冬季南海。
  { id: 'east-kamchatka', parent: 'oyashio', kind: 'cold', path: [[175,60],[169,58.5],[165,55]] },
  { id: 'west-kamchatka', local: true, parent: 'oyashio', kind: 'warm', path: [[146.3,47.2],[148,48.75],[152,51],[154.2,54],[154.7,57.3]] },
  { id: 'okhotsk', local: true, parent: 'oyashio', kind: 'cold', path: [[154,57.3],[149.5,56.1],[146,55],[145.3,52],[145.4,48]] },
  { id: 'primorye', local: true, parent: 'oyashio', kind: 'cold', path: [[139.5,44.8],[135,42.3],[131,40.5],[130.1,37.6]] },
  { id: 'tsushima', parent: 'kuroshio', kind: 'warm', path: [[126,28.3],[127.5,31],[129.08,33.75],[130.53,34.7],[132.5,36.6],[136.4,38.2],[138.6,41.5]] },
  { id: 'yellow-sea', local: true, parent: 'kuroshio', kind: 'warm', season: 'winter', path: [[125.5,28],[125.6,31.5],[124.4,34],[123.5,36.5]] },
  { id: 'china-coast', local: true, parent: 'oyashio', kind: 'cold', season: 'winter', path: [[123.2,31],[122.1,27.5],[119.6,24.1],[117.8,22],[113,19.3],[110.1,14],[110.4,10.5]] },
  { id: 'karimata', local: true, parent: 'oyashio', kind: 'cold', season: 'winter', path: [[110.4,10.5],[108.7,7.4],[107.42,3],[108.1,.4],[108.55,-2],[109.55,-4.8],[113,-5.6],[117.4,-6]] },
  { id: 'new-guinea', local: true, parent: 'pacific-counter', kind: 'warm', season: 'winter', path: [[131,2],[136.5,1],[142,-.7],[146,-2.8]] },

  // 亲潮向东的回流与黑潮延伸体分开。中纬度三支暖水向低纬度回转。
  { id: 'kuril-offshore', parent: 'oyashio', kind: 'cold', path: [[157,48],[160,45.8],[166,44.9],[174,45.5]] },
  { id: 'hokkaido-offshore', parent: 'oyashio', kind: 'cold', path: [[151,44],[152.8,41.7],[157,40.7]] },
  { id: 'kuroshio-extension', parent: 'kuroshio', kind: 'warm', path: [[145,35.8],[151,35],[160,34.8],[167,35.5]] },
  { id: 'west-recirculation', parent: 'north-pacific', kind: 'warm', path: [[145,35.7],[151,31.9],[162,29.8],[169,26.5],[172,22]] },
  { id: 'central-recirculation', parent: 'north-pacific', kind: 'warm', path: [[-174,39.8],[-163,36],[-157,30],[-156,24]] },
  { id: 'east-recirculation', parent: 'north-pacific', kind: 'warm', path: [[-153,42],[-142,38],[-136,32],[-137,26],[-140,23]] },
  { id: 'gulf-of-alaska', parent: 'alaska', kind: 'warm', path: [[-150,42.5],[-143,46.2],[-137.6,50.1],[-135,53]] },
  { id: 'california-offshore', parent: 'california', kind: 'cold', path: [[-132,45],[-131,38],[-128,32],[-124,24],[-125,20],[-133,18]] },
  { id: 'baja', parent: 'california', kind: 'cold', path: [[-119,28],[-114.2,23],[-108,18.5],[-107,14],[-110,11]] },
  { id: 'costa-rica', parent: 'pacific-counter', kind: 'warm', path: [[-95,5.3],[-94,9],[-98,10.8],[-104,10.2]] },
  { id: 'panama-bight', parent: 'pacific-counter', kind: 'warm', path: [[-88,6],[-83,5.6],[-80.5,3.4],[-82,1.8]] },

  // 赤道两侧的平行箭头及珊瑚海、塔斯曼海分支。
  { id: 'nec-north-arm', parent: 'pacific-nec', kind: 'warm', path: [[-133,18],[-157,15.95],[-179,16.55],[163,17.6],[146,16.1],[134,18.5]] },
  { id: 'luzon', parent: 'kuroshio', kind: 'warm', path: [[134,18.5],[130.1,19.4],[128.4,22.4],[129.6,25.3]] },
  // 图 4-16：下加利福尼亚外海的南支转西后汇入主流，中太平洋保留两排西向箭头。
  { id: 'nec-south-arm', parent: 'pacific-nec', kind: 'warm', path: [[-110,11],[-114,10.3],[-119,10.8],[-124,12.1],[-128,13]] },
  { id: 'mindanao-turn', local: true, parent: 'pacific-sec', kind: 'warm', path: [[144,5.3],[138,4.65],[132,3.55],[129.6,2.45]] },
  { id: 'counter-east-arm', parent: 'pacific-counter', kind: 'warm', path: [[135,2.2],[157,2.6],[176,2.8],[-161,3.2],[-143,3.4],[-123,3.5],[-102,3.4]] },
  // 图 4-16：赤道逆流的南侧、赤道略北，另有一支向西的南赤道暖流。
  { id: 'sec-north-arm', parent: 'pacific-sec', kind: 'warm', path: [[-102,1.5],[-125,1.45],[-147,1.4],[-163,1.35],[-173,1.35],[178,1.05],[173,.68],[167,.96],[160,1.05],[151,1.2]] },
  { id: 'sec-equatorial', parent: 'pacific-sec', kind: 'warm', path: [[-101,-1.4],[-125,-1.7],[-147,-2.2],[-163,-2.18],[-177,-2.62],[167,-1.6],[151,-1.8]] },
  { id: 'sec-central', parent: 'pacific-sec', kind: 'warm', path: [[-110,-9.7],[-122,-11],[-138,-11.7],[-148,-14.1]] },
  { id: 'sec-southwest', parent: 'pacific-sec', kind: 'warm', path: [[-148,-9.6],[-159,-12.8],[-170,-17],[-179,-19.5],[174,-19.6],[169,-17.2]] },
  { id: 'coral-sea', parent: 'pacific-sec', kind: 'warm', path: [[165,-19.4],[157,-18.6],[151,-16],[148,-12.9],[146.8,-10.8]] },
  { id: 'east-tasmania', parent: 'east-australia', kind: 'warm', path: [[155,-32],[153.5,-36.6],[151.3,-40.6],[151.9,-44.2]] },
  { id: 'peru-equator', parent: 'peru', kind: 'cold', path: [[-80.5,-11],[-81.85,-6.5],[-85,.2],[-94,.7],[-100,.3]] },
  { id: 'peru-middle', parent: 'peru', kind: 'cold', path: [[-76,-16],[-82.3,-11.9],[-89,-8.4],[-97,-7.9]] },
  { id: 'peru-offshore', parent: 'peru', kind: 'cold', path: [[-75,-28],[-80,-23],[-84.6,-16.2],[-92,-11.6],[-100,-10.3]] },
  { id: 'chile-coast', parent: 'peru', kind: 'cold', path: [[-83,-49],[-78,-44],[-75,-39],[-73.8,-34],[-73,-30]] },

  // 北大西洋和北冰洋。高纬箭头表达表层水或海冰的平均输送方向。
  { id: 'baffin', parent: 'labrador', kind: 'cold', path: [[-75,75],[-68,72],[-61.5,68.3],[-60,65]] },
  { id: 'west-greenland', local: true, parent: 'north-atlantic', kind: 'warm', path: [[-43,58.5],[-49,60],[-54.7,63.8],[-56,68],[-59.8,72.5]] },
  { id: 'irminger', parent: 'north-atlantic', kind: 'warm', path: [[-35,50],[-30,54],[-28,60],[-25,63.5]] },
  // 图 4-16 取纽芬兰外海分出后在大洋中部南折的支流，不延伸到非洲西北岸。
  { id: 'azores', parent: 'gulf-stream', kind: 'warm', path: [[-48,42],[-43,41.6],[-38,40.2],[-34.5,38],[-32.3,35],[-31.5,31.6]] },
  { id: 'biscay', parent: 'north-atlantic', kind: 'warm', path: [[-20,49.5],[-14,49.4],[-10,47],[-6,45.2]] },
  { id: 'spitsbergen', parent: 'norway', kind: 'warm', path: [[8,68],[10,72.3],[7.8,77.2],[9,80.4]] },
  { id: 'barents', parent: 'norway', kind: 'warm', path: [[32,73],[42,72.3],[49,74.1],[50.5,77.8]] },
  { id: 'fram', parent: 'east-greenland', kind: 'cold', path: [[27,84],[10,83],[-3,81],[-7,78]] },
  { id: 'kara', local: true, parent: 'east-greenland', kind: 'cold', path: [[61,73.5],[67,75.5],[82,77],[94,78.8]] },
  { id: 'laptev', local: true, parent: 'east-greenland', kind: 'cold', path: [[110,78],[123,77],[137,77.5],[147,78]] },
  { id: 'east-siberia', local: true, parent: 'east-greenland', kind: 'cold', path: [[151,75.4],[167,74.5],[179,72],[-171,71.5]] },
  { id: 'chukchi', local: true, parent: 'east-greenland', kind: 'cold', path: [[-168.8,66.2],[-168.5,69.2],[-164,73],[-164,77.5]] },
  { id: 'beaufort', local: true, parent: 'east-greenland', kind: 'cold', path: [[-126,73.5],[-137,72.8],[-148,73.5],[-157,75.5]] },

  // 地中海的表层流。分别表示北非岸向东流、北岸回流及东部局地回旋。
  { id: 'algeria', local: true, parent: 'north-atlantic', kind: 'warm', path: [[-4.8,35.9],[-1,36.5],[2,37.3],[6,37.6],[10.9,37.6],[12.18,35.92],[14,35.45]] },
  { id: 'levant', local: true, parent: 'north-atlantic', kind: 'warm', path: [[15.3,35.5],[19.6,34],[23,33.4],[29,32.5],[33.7,33],[34.7,33.9],[35.25,35.35],[34.9,35.95],[32.7,35.65],[29.6,35.6]] },
  { id: 'ligurian', local: true, parent: 'north-atlantic', kind: 'warm', path: [[8.5,43.4],[6.7,42.8],[4.2,42.2],[2.9,40.75],[.65,38.95]] },
  { id: 'tyrrhenian', local: true, parent: 'north-atlantic', kind: 'warm', path: [[13.8,38.7],[13.1,40],[11.3,41],[10.3,42.1]] },

  // 墨西哥湾、加勒比海与东部边界转向。
  { id: 'caribbean', parent: 'guiana', kind: 'warm', path: [[-60,11.8],[-62.24,11.74],[-63,12.8],[-70,14.1],[-77,16],[-82,18.1],[-85,20.4],[-86,22.2],[-86,24]] },
  { id: 'antilles', parent: 'atlantic-nec', kind: 'warm', path: [[-47,14],[-55,13.2],[-61.28,14.34],[-68,16],[-74.5,17.1]] },
  { id: 'gulf-loop', parent: 'gulf-stream', kind: 'warm', path: [[-86,22.2],[-87.6,25.2],[-87,27],[-85,27.1],[-84.3,25.1],[-84,24]] },
  { id: 'morocco', parent: 'canary', kind: 'cold', path: [[-13.5,35],[-11.4,31],[-15.25,26.3],[-18,22],[-20.4,18.7]] },
  { id: 'cape-verde', parent: 'canary', kind: 'cold', path: [[-21.5,23],[-27,21],[-31,18.5],[-34,15.6]] },
  { id: 'guinea-shelf', parent: 'guinea', kind: 'warm', path: [[-18.4,13],[-17,9.6],[-14,5.8],[-11,3.5]] },

  // 南大西洋副热带环流与分叉，区分东侧上升流和远岸向西北转向。
  { id: 'atlantic-equatorial', parent: 'atlantic-sec', kind: 'warm', path: [[3,-2.8],[-10,-1.6],[-23,-1.8],[-34,-2.2],[-42,.5]] },
  { id: 'brazil-offshore', parent: 'brazil', kind: 'warm', path: [[-44,-26],[-43,-30.2],[-39.6,-33.5],[-35.7,-35.1]] },
  { id: 'brazil-south', parent: 'brazil', kind: 'warm', path: [[-48,-30],[-47.8,-34],[-44.4,-37.1],[-40.3,-38.2]] },
  { id: 'brazil-return', parent: 'brazil', kind: 'warm', path: [[-48,-40],[-39,-41.4],[-27,-41],[-17,-39],[-8,-36.7]] },
  { id: 'benguela-offshore', parent: 'benguela', kind: 'cold', path: [[14,-36],[7,-30],[-1,-26],[-13,-23.6]] },
  { id: 'benguela-north', parent: 'benguela', kind: 'cold', path: [[9,-21],[2,-19],[-7,-16.5],[-17,-14.6]] },
  { id: 'benguela-shelf', parent: 'benguela', kind: 'cold', path: [[16.7,-34],[14.5,-29],[12.1,-23],[10.7,-17.7]] },

  // 西风漂流北缘及向各大洋的分支。南极附近的短弧线按图 4-16 单独表示离岸流向。
  { id: 'south-atlantic-drift', parent: 'acc', kind: 'cold', path: [[-38,-48],[-27,-45.8],[-12,-43],[1,-41],[9,-40]] },
  { id: 'agulhas-edge', parent: 'acc', kind: 'cold', path: [[-1,-46],[11,-43.6],[21,-43.4],[31,-42.8]] },
  { id: 'indian-drift', parent: 'acc', kind: 'cold', path: [[36,-45],[56,-44.2],[74,-42],[87,-41],[96,-40]] },
  { id: 'south-of-australia', parent: 'acc', kind: 'cold', path: [[72,-48],[92,-44.8],[111,-42],[128,-40.5]] },
  { id: 'tasman-drift', parent: 'acc', kind: 'cold', path: [[129,-45.4],[142,-46.7],[156,-46.4],[164,-44.4]] },
  { id: 'south-of-nz', parent: 'acc', kind: 'cold', path: [[149,-51.6],[165,-50.3],[179,-51],[-169,-46.2]] },
  { id: 'central-south-pacific', parent: 'acc', kind: 'cold', path: [[-172,-54.9],[-154,-50.6],[-138,-47],[-126,-42]] },
  { id: 'chile-drift', parent: 'acc', kind: 'cold', path: [[-134,-49.6],[-117,-47],[-105,-46.7],[-91,-47]] },
  { id: 'patagonia', parent: 'acc', kind: 'cold', path: [[-103,-51],[-91,-50.6],[-83,-51.2],[-78.5,-48.1]] },
  { id: 'drake-south', parent: 'acc', kind: 'cold', path: [[-85,-57.6],[-72,-60.2],[-62,-60.7],[-55,-59.1],[-46,-57.7]] },
  { id: 'scotia', parent: 'acc', kind: 'cold', path: [[-52.5,-61.6],[-45,-60],[-34,-58.8],[-28,-59.1]] },
  { id: 'queen-maud', local: true, parent: 'antarctic-coastal', kind: 'cold', path: [[14,-67.6],[16.6,-63.5],[20.4,-61]] },
  { id: 'enderby', local: true, parent: 'antarctic-coastal', kind: 'cold', path: [[41,-66],[44,-61.7],[49,-59.3]] },
  { id: 'mac-robertson', local: true, parent: 'antarctic-coastal', kind: 'cold', path: [[65,-65],[67,-61.9],[73,-59.2]] },
  { id: 'wilhelm', local: true, parent: 'antarctic-coastal', kind: 'cold', path: [[92,-63.5],[94.8,-60.3],[101,-58.4]] },
  { id: 'adelie', local: true, parent: 'antarctic-coastal', kind: 'cold', path: [[134,-63.7],[137,-60.2],[144,-58.9]] },
  { id: 'ross', local: true, parent: 'antarctic-coastal', kind: 'cold', path: [[-176,-67],[-172,-63.2],[-166,-62.2]] },
  { id: 'amundsen', local: true, parent: 'antarctic-coastal', kind: 'cold', path: [[-133,-69],[-131,-65.2],[-125,-62.6]] },
  { id: 'bellingshausen', local: true, parent: 'antarctic-coastal', kind: 'cold', path: [[-99,-68.6],[-93,-65.3],[-85,-63]] },
]
