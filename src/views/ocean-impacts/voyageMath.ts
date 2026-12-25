import type {State} from './types'

// 两条航线用同一时钟。直航沿流轴，绕行避开流带，两端出入港时间忽略。
// 对水船速恒定且船速大于流速。油耗采用航速三次方的课堂近似，不代表实船性能。
export function trip(s: Pick<State,'east'|'route'|'knots'|'drift'|'t'>) {
  const distance = s.route === 0 ? 720 : 810
  const speed = s.knots + (s.route === 0 ? (s.east ? s.drift : -s.drift) : 0)
  const hours = distance / speed
  const fuel = hours * 1.2 * (s.knots / 16) ** 3
  const progress = Math.min(1, Math.max(0,s.t) * 90 / hours)
  return {hours, fuel, distance, speed, progress}
}
