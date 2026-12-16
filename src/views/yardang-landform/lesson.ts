import type { Conditions } from './types'

export const DEFAULTS: Conditions = { wind: 2, sand: 1, layers: 1, direction: 0, runoff: 1, weathering: 1, collapse: 1 }
export const PROCESSES = [
  { key: 'wind' as const, label: '风力侵蚀', short: '风蚀', text: '近看气流方向和近地面的风沙搬运。返回全景播放整体演变，再观察沟槽扩大、残丘退缩。' },
  { key: 'runoff' as const, label: '降雨径流', short: '流水', text: '雨水沿岩壁向下流，在坡脚汇入沟道，携带泥沙并冲刷沟床。雨停后水流逐渐退去，留下冲沟；再次点击“流水”可重看。' },
  { key: 'weathering' as const, label: '风化破碎', short: '风化', text: '观察昼夜温差怎样使岩面反复胀缩。裂隙延伸、分叉，岩片逐渐松动，仍留在原处。' },
  { key: 'collapse' as const, label: '重力崩塌', short: '崩塌', text: '岩块从陡壁脱落，下坠、碰撞并翻滚，最终停在有支撑的台阶或坡脚，岩壁留下剥落缺口。再次点击“崩塌”可重看。' },
]
export const WIND = ['无风', '弱', '中', '强']
export const SAND = ['少', '中', '多']
export const LAYERS = ['差异较小', '软硬相间']
export const DIRECTIONS = [
  { value: 0, label: '北风', flow: '向南' },
  { value: 45, label: '西北风', flow: '向东南' },
  { value: 90, label: '西风', flow: '向东' },
]
export const SOURCES = [
  { label: '中科院亚热带农业生态研究所 · 风蚀地貌与风城', url: 'https://www.isa.cas.cn/kxcb/kpzw/202012/t20201221_5831471.html' },
  { label: 'USGS · 风的吹蚀、磨蚀与粗颗粒残留', url: 'https://pubs.usgs.gov/gip/deserts/eolian/' },
  { label: '上海高中地理必修第一册 · 第 102 页「风成地貌」', url: 'https://r3-ndr.ykt.cbern.com.cn/edu_product/esp/assets_document/7a8797ab-dcee-4bb8-88f8-c6b67f0ac667.pkg/pdf.pdf' },
  { label: '上海高中地理选择性必修 1 · 第 41—44 页「外力作用」', url: 'https://r1-ndr.ykt.cbern.com.cn/edu_product/esp/assets/416cedfa-fac4-439e-a69c-e74404cf92f2.pkg/pdf.pdf' },
  { label: '《地理学报》· 罗布泊地区雅丹形态特征及演化过程', url: 'https://www.geog.com.cn/CN/abstract/article/0375-5444/50472' },
  { label: '敦煌文旅 · 雅丹的演化过程与地貌实景', url: 'https://m.thepaper.cn/baijiahao_4176024' },
  { label: 'UNESCO · 敦煌世界地质公园', url: 'https://www.unesco.org/en/iggp/dunhuang-unesco-global-geopark' },
  { label: 'Pelletier 等（2018）· 雅丹形态的野外观测与测量', url: 'https://agupubs.onlinelibrary.wiley.com/doi/10.1002/2017JF004461' },
  { label: '美国国家公园管理局 · 风成地貌与雅丹', url: 'https://www.nps.gov/subjects/geology/aeolian-landforms.htm' },
  { label: '联合国教科文组织 · 中国丹霞', url: 'https://whc.unesco.org/en/list/1335/' },
]
export const QUESTIONS = [
  { question: '雅丹的沟槽和垄脊为什么常沿主导风向延伸？', answer: '在定向风长期作用下，较薄弱的部位不断被侵蚀，碎屑被搬走，沟槽逐步扩大。相对抗蚀的地层保留下来，形成与沟槽相间的垄脊。实际走向还可能受原有沟谷、裂隙和流水影响。' },
  { question: '雅丹是不是风把沙堆成的一座座小山？', answer: '不是。雅丹的残丘主要是原有地层被侵蚀后留下的部分；沙丘则主要由风搬运来的沙粒堆积而成。沉积阶段地表升高；在随后的侵蚀阶段，与沉积完成的地表对照，可见较软部位降低、残丘相对保留。' },
  { question: '怎样比较一个条件的影响？', answer: '先保留一组条件作对照，再只改风力、沙源或地层中的一项。观察同一进度下的剖面差异，结合风沙运动说明原因。对照剖面始终与当前场景使用同一演变进度。' },
  { question: '关掉风，地表就一定不再变化吗？', answer: '不一定。降雨径流仍可冲刷地表；风化可使岩体在原地破碎。重力崩塌还需要陡壁或失稳条件。关掉风和径流后，本模型中不会出现由它们造成的物质搬运。' },
]
export function describe(c: Conditions) {
  return `${c.wind === 0 ? '无风' : WIND[c.wind] + '风'} · 沙源${SAND[c.sand]} · ${LAYERS[c.layers]} · ${DIRECTIONS.find(d => d.value === c.direction)?.label || '北风'} · 径流${c.runoff?'开':'关'}/风化${c.weathering?'开':'关'}/崩塌${c.collapse?'开':'关'}`
}
