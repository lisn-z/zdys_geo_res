import type { PartId, Phase } from './types'

export const PARTS: { id: PartId; name: string; description: string; instruction: string }[] = [
  { id: 'base', name: '水平底座', description: '放在开阔、平坦处，使容器竖直、承雨口水平。', instruction: '先安放底座，检查仪器是否稳固。' },
  { id: 'cylinder', name: '敞口直筒', description: '教材方案：上下同样粗的直筒。承雨口与储水段面积相同。', instruction: '把直筒放到底座上；接雨时保持口沿水平。' },
  { id: 'scale', name: '降雨量刻度', description: '直筒内的水深就是降雨量；读数单位是毫米。', instruction: '贴好刻度，零点对齐内底；视线与液面相平。' },
  { id: 'bottle', name: '小口储水瓶', description: '拓展设计：用较小瓶口减缓水汽交换。本模型的直储水段面积为承雨口的四分之一。', instruction: '安装小口瓶。瓶中水柱更高，需按承雨面积重新标定刻度。' },
  { id: 'funnel', name: '同口径漏斗', description: '拓展设计：把雨水引入小口瓶。两种装置的承雨口直径都为20厘米。', instruction: '将漏斗插接到瓶口，保持通畅、无缝漏水，并与敞口筒同高。' },
  { id: 'shield', name: '储水瓶遮光套', description: '拓展设计：遮挡储水瓶侧面的直射阳光，进一步减小蒸发损失。', instruction: '为瓶身装上遮光套；承雨口上方保持无遮挡。' },
]

export const STEPS: { id: Phase; title: string; subtitle: string }[] = [
  { id: 'build', title: '组装雨量计', subtitle: '认识教材中的敞口刻度容器' },
  { id: 'measure', title: '观测降雨量', subtitle: '接雨并亲自读取刻度' },
  { id: 'improve', title: '设计改进方案', subtitle: '拓展：漏斗、小口瓶与遮光套' },
  { id: 'week', title: '记录一周', subtitle: '累计7天降雨，与同周站点数据比较' },
]

export const TEXTBOOK_NOTE = '依据七上第43页“降水观测”活动：用带刻度的敞口容器观测并统计一周降水量，与当地气象站同期一周累计量比较，再设计能减少蒸发误差的雨量计。教材图示为敞口直筒；右侧漏斗、小口瓶和遮光套是本课件的拓展方案。'

export const MODEL_NOTE = '课堂示意模型：先接完一场雨，再计算雨停后等待读数期间的蒸发。两承雨口直径均为20厘米；改进瓶直储水段内径10厘米，水柱深度为雨量的4倍，刻度需换算。蒸发系数仅用于演示趋势，不是实测值或天气预报；未计入飞溅、渗漏、风致漏接与溢出。日照和风速控制表示雨停后的条件。'

export const QUESTIONS: { id: string; question: string; answer: string }[] = [
  {
    id: 'depth',
    question: '直筒里10毫米深的雨水，代表多少降雨量？',
    answer: '代表10毫米。直筒的承雨口面积与储水段横截面积相等，雨水没有流失时，水深就等于降雨量；读数时视线与液面相平。',
  },
  {
    id: 'delay',
    question: '同一场雨，为什么等很久再读数，结果可能偏小？',
    answer: '雨停后，一部分水会蒸发离开容器，剩余水量减少。本模型中，等待越久、雨后越晴朗或风速越大，损失越多；真实损失还与湿度、温度和装置条件有关。',
  },
  {
    id: 'calibration',
    question: '小口瓶水柱高40毫米，为什么不能直接记为40毫米降雨？',
    answer: '本模型的承雨口面积是瓶内直储水段面积的4倍。接到10毫米降雨，水汇入较细的瓶身后升高到40毫米。因此降雨量=水柱深度÷4；也可预先标定降雨量刻度。瓶颈的变截面部分不能沿用这组等距刻度。',
  },
  {
    id: 'week',
    question: '怎样比较自己测得的一周降雨与气象站数据？',
    answer: '每天按固定观测时段记录，读数后倒空，再把7天记录相加；与当地气象站相同起止时段的累计量比较。缺测留空，不能当作0。真实差异除蒸发外，还可能来自两地降雨不同、安装环境、读数或时段不同；不能全部归因于蒸发。',
  },
]

export const SOURCES = [
  { title: '深圳市气象局：人工雨量筒（结构、观测与减少蒸发）', url: 'https://weather.sz.gov.cn/qixiangfuwu/qixiangjiance/jidishebe/content/post_8650968.html' },
]
