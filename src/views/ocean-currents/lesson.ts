import { currents, type Season, type Basin, type Current } from './currents'

export type View = 'globe' | 'map' | 'peru'
export const basins: Record<Basin, string> = { pacific: '太平洋', atlantic: '大西洋', indian: '印度洋', southern: '南大洋' }
export const defaults: Record<Basin, string> = { pacific: 'peru', atlantic: 'gulf-stream', indian: 'monsoon', southern: 'acc' }
export const centers: Record<Basin, [number, number]> = {
  pacific: [-140, 0], atlantic: [-29, 10], indian: [74, -8], southern: [100, -69],
}
export function initial() {
  return {
    view: 'globe' as View, basin: 'pacific' as Basin, season: 'winter' as Season,
    id: 'peru', names: true, fishing: false, parallels: true, winds: false, upwelling: true,
    moving: true, wind: 1, progress: 0, playing: false, speed: 1,
  }
}
export type State = ReturnType<typeof initial>
export function available(season: Season) {
  return currents.filter(c => !c.season || c.season === season)
}
export function compact(c: Current) {
  return c.name.replace(/^(太平洋|大西洋|印度洋)(?=[南北]?赤道)/, '')
}
export const steps = [
  { name: '沿岸风', title: '风往哪里吹？', body: '东南信风从东南吹向西北。看紫色箭头，风有沿岸向北的分量，能通过摩擦带动上层海水。', weak: '东南信风仍吹向西北，沿岸向北的分量减弱，风对海面的拖曳作用也随之减弱。' },
  { name: '表水离岸', title: '水为什么向左走？', body: '受地转偏向力影响，南半球风生水层的净输运偏向风的左侧。图中展示沿岸向北的风力分量带来的向西离岸输运。', weak: '风的方向不变，但向西离岸的海水量减少。观察海面的离岸箭头。' },
  { name: '冷水上涌', title: '海面下怎样补水？', body: '近岸表水离开后，下层冷水上升补充，把有机物分解释放的硝酸盐、磷酸盐等营养盐带到透光的表层。', weak: '表水离岸减少，需要下层水补充的量也减少。进入透光层的营养盐随之减少。' },
  { name: '浮游生物', title: '营养盐怎样变成饵料？', body: '浮游植物利用光和营养盐生长繁殖。以浮游植物为食的浮游动物也获得了充足的食物。', weak: '在光照等条件相同时，营养盐供应减少会限制浮游植物生长，浮游动物的食物也会减少。' },
  { name: '鱼群聚集', title: '为什么这里渔船多？', body: '丰富的浮游生物为秘鲁鳀等鱼类提供饵料。鱼群集中，形成重要渔场，吸引渔船前来作业。', weak: '上升流持续减弱，饵料减少，部分鱼群会迁移或分散。近岸可供捕捞的鱼可能减少。' },
]
export function stepAt(p: number) { return Math.min(4, Math.floor(p * 5)) }
export const questions = [
  { title: '秘鲁渔场的饵料为何丰富？', choices: ['两支寒暖流在岸边交汇', '上升流把营养盐带到表层', '水温越低，鱼就一定越多'], answer: 1, why: '关键在营养盐的补给。浮游植物利用阳光和营养盐生长，支持食物网。', id: 'peru' },
  { title: '北太平洋副热带环流怎样转？', choices: ['顺时针', '逆时针', '每半年反向一次'], answer: 0, why: '从北赤道暖流向西出发，接着看日本暖流、北太平洋暖流和加利福尼亚寒流。作为对照，北半球副极地环流和南半球副热带环流大体呈逆时针方向。', id: 'pacific-nec' },
  { title: '北半球夏季，索马里洋流怎样变化？', choices: ['向西南流，呈暖流性质', '向东北流，呈暖流性质', '向东北流，呈寒流性质'], answer: 2, why: '西南季风推动海水向东北流，强烈的沿岸上升流使表层水温降低。', id: 'somali' },
]
export const winterMonsoonQuestion = {
  ...questions[2]!,
  title: '北半球冬季，索马里洋流怎样变化？',
  answer: 0,
  why: '东北季风推动较暖的表层海水沿索马里海岸向西南流，沿岸上升流比夏季弱。',
}