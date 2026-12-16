import type { Process, Conditions } from '@/components/common/landform-lab/types'
import { DEFAULTS, dissolution, progressForDissolution } from './model'

// Close-up demonstrations follow the same physical state under every condition.
// The panorama time axis remains unscaled for comparisons at equal relative time.
export function processRange(p: Process, c: Conditions) {
  if (c.rock === 1) return { from: p.from, to: p.to }
  return { from: progressForDissolution(dissolution(p.from, DEFAULTS), c), to: progressForDissolution(dissolution(p.to, DEFAULTS), c) }
}
export const processes: Process[] = [
  { id: 'rain-soil', name: '降水与土壤', title: '一滴水先经过哪里？', body: '雨水落到地表，一部分沿坡流动，一部分进入土壤。根系呼吸和有机质分解使土壤中富含二氧化碳；水吸收二氧化碳后，溶蚀石灰岩的能力增强。浅色裸岩显示石灰岩，深色细缝显示裂隙；橙色 CO₂ 符号先汇入蓝色雨滴，雨滴随后沿裂隙渗入。', view: 'limestone', rain: true, from: .025, to: .15, duration: 12 },
  { id: 'joints', name: '裂隙导水与溶蚀', title: '沿裂隙进入，沿通道带走', body: '裂隙和层理为水提供通路。含二氧化碳的水与碳酸钙反应，形成溶解物，随水继续流走；通道逐渐变宽，又能通过更多新鲜水。剖面裂口随溶蚀扩大，蓝色水滴向下流动，浅黄色符号代表被带走的溶解离子；它们不是砂粒。', view: 'infiltration', section: true, rain: true, from: .12, to: .36, duration: 15 },
  { id: 'doline', name: '汇水入渗与洼地', title: '水向低处汇集，洼地逐渐加深', body: '雨水沿周边坡面流向低处，也从土壤和裂隙渗入。含二氧化碳的水溶解石灰岩，带走溶解物，局部凹地逐渐加深、扩大。观察围合的缓坡、低处的汇水与入渗位置；这是溶蚀洼地，区别于顶板崩塌形成的陡壁天坑。', view: 'doline', rain: true, from: .04, to: .72, duration: 16 },
  { id: 'surface', name: '溶沟、洼地与峰体', title: '凹处加深，相对保留的岩体成峰', body: '水沿岩面沟槽和裂隙集中溶蚀，沟槽加深、凹地扩展。先在全景中看凹地加深与峰体显露，再点击溶沟与石芽、峰丛、峰林观察局部和基部连接方式；两者受构造、水文和长期演变共同影响，不是规定的先后步骤。', view: 'surface', rain: true, from: .10, to: .80, duration: 17 },
  { id: 'stone-forest', name: '溶沟加深与石林', title: '沟槽加深，石柱逐渐显露', body: '水沿裂隙、层理和岩面集中溶蚀，沟槽逐渐加深、拓宽。周围岩体被溶解并随水带走，相对保留的石柱与石脊逐步显露。石林、峰丛和峰林并非各地都依次经历的固定步骤。', view: 'stone-forest', rain: true, from: .12, to: .94, duration: 18 },
  { id: 'water-table', name: '地下水位与扩洞', title: '水位降低，洞腔逐渐露出', body: '这里选择“地下水先扩洞、后随排水基准面降低而退水”的一种情形。谷地下切或地壳抬升可改变排水条件，上部洞腔转为含气空间，较低处仍有水流。地下水位与岩体裂隙共同控制洞穴所在的位置。', view: 'cave', section: true, rain: true, from: .08, to: .36, duration: 18 },
  { id: 'transport', name: '地下河、搬运与泉', title: '水要有来路，也要有去处', body: '跟随浅黄色离子符号：它们沿裂隙入渗，进入洞内地下水，再随水向出口移动；这是溶解物搬运的放大示意。棕色颗粒另表示被水搬运的固体碎屑，两者不是同一种物质。点击“地下水出露”可观察水流重新来到地表。', view: 'river', section: true, rain: true, from: .30, to: .44, duration: 12 },
  { id: 'collapse', name: '顶板崩塌与天坑', title: '先有洞腔，后有局部失稳', body: '地下洞腔扩大、顶板承载减弱，局部岩块受重力向下崩落，逐步形成深陡开口。崩落物会暂时留在坑底，也可继续被破碎、搬走。这里展示崩塌型天坑，并不是每个溶洞都会发展成天坑。', view: 'pit', from: .43, to: 1, duration: 19 },
  { id: 'natural-bridge', name: '洞顶残留与天生桥', title: '洞顶局部崩塌，保留的岩体跨过河谷', body: '地下水沿裂隙溶蚀，通道逐渐扩大。洞顶较薄弱的两段先后崩塌，地下河逐渐露出；中间较完整的岩层仍连接两岸，成为天生桥。看岩块向下落、桥下水流通过：桥体是原有洞顶的残留，不是后来长出的石拱。这里演示洞顶残留型天生桥。', view: 'natural-bridge', rain: true, from: .29, to: 1, duration: 22 },
  { id: 'deposits', name: '滴水与碳酸钙沉积', title: '从溶在水里，到重新成为固体', body: '含溶解碳酸盐的水进入含气洞穴，二氧化碳逸出可促使碳酸钙沉淀。橙色三点符号从滴水处向洞内空气散开，示意 CO₂ 逸出，并非真实可见的气泡。石钟乳向下延伸，滴水落点的石笋向上生长；少数相接形成石柱。沿壁流水还可形成石幔和流石。', view: 'cave', section: true, rain: true, from: .37, to: 1, duration: 21 }
]
