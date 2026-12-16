import type { Process } from '@/components/common/landform-lab/types'
export const processes: Process[] = [
  { id: 'sediments', name: '砂砾逐层沉积', title: '红层也有来处：先堆积砂砾', body: '浅色砂粒与深色砾石随河水进入盆地，在展宽的河段减速、停积。较粗颗粒先停下，细砂继续向前；沉积物累积成层。颗粒与运动作了放大示意。', view: 'genesis', from: 0, to: .17, duration: 22 },
  { id: 'lithification', name: '压实胶结与红层', title: '松散沉积物怎样成为红色岩层', body: '在颗粒放大示意中，颗粒逐渐靠拢，孔隙缩小；浅色矿物胶结物在颗粒之间生长、连接颗粒。含铁矿物形成赤铁矿（Fe₂O₃）等，为颗粒着色。压实、胶结与变红是不同过程，时间可重叠。', view: 'redbeds', from: .12, to: .25, duration: 12 },
  { id: 'uplift', name: '区域抬升与出露', title: '地壳抬升，让红层成为高地', body: '区域抬升改变岩层与侵蚀基准面的相对高度，地表剥蚀使岩层出露；构造裂隙又给流水与风化提供通道。上升箭头是方向示意，不代表真实速度。', view: 'genesis', from: .25, to: .38, duration: 12 },
  { id: 'rain-runoff', name: '降雨与沟谷汇流', title: '雨水落下，顺坡汇入沟谷', body: '降水落在红层高地上，沿坡面和节理汇集。先看雨点落地、坡面水膜向低处汇集，再看沟道逐渐有水和碎屑随流向下游移动。相同时间内，有效径流强弱影响切割程度。', view: 'runoff', rain: true, from: .335, to: .58, duration: 20 },
  { id: 'incision', name: '流水下切与沟谷扩大', title: '河床降低，两侧高地相对保留', body: '有一定坡降的流水侵蚀河床、搬走物质，沟谷加深并扩大。旁侧的节理也为流水提供较易进入的部位，连续高地逐渐被分割；不把所有变化都归为风吹。', view: 'gorge', rain: true, from: .48, to: .90, duration: 18 },
  { id: 'weathering', name: '风化与岩片松动', title: '先松动，才更容易被搬走', body: '温度变化、干湿交替以及水沿裂隙进入等过程可使岩体逐渐破碎。这里放大裂隙与松动岩片，观察裂口变宽、岩片外移；风化发生在原地，与流水把物质搬走不同。', view: 'weathering', rain: true, from: .64, to: .83, duration: 16 },
  { id: 'cliff-collapse', name: '重力崩塌与崖脚堆积', title: '岩块沿裂隙崩落，堆积在崖脚', body: '先看裂隙张开、细屑掉落。被节理分割的岩块失稳后，在重力作用下相继崩落。撞击使部分岩块破碎，碎石在崖脚堆积，崖壁局部后退。', view: 'collapse', from: .83, to: .93, duration: 10, event: true }
]
