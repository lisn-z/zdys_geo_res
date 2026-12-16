/** Two accelerated day/night cycles for the mud-drying story, not an ephemeris. */
export function dryingDayNight(progress: number) {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0))
  const turns = p * 2
  const phase = turns % 1
  const angle = phase * Math.PI * 2
  const solarHeight = Math.cos(angle)
  const fade = Math.max(0, Math.min(1, (solarHeight + .12) / .5))
  const daylight = fade * fade * (3 - 2 * fade)
  const period = phase < .2 || phase >= .8 ? '白天曝晒' : phase < .25 ? '日落' : phase < .7 ? '夜间' : '日出'
  return {
    day: Math.min(3, Math.floor(turns) + 1), phase, period,
    label: `第${Math.min(3, Math.floor(turns) + 1)}天 · ${period}`,
    daylight, twilight: 1 - Math.abs(daylight * 2 - 1),
    solarHeight, azimuthOffset: Math.sin(angle) * .5,
  }
}
