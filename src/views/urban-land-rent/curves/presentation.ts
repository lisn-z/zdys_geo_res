import type { PreferredRange } from './placement'

/** Keep a small positive advantage visible instead of displaying a false zero. */
export function formatBidGap(gap: number): string {
  if (gap > 0 && gap < 0.001) return '小于 0.001'
  if (gap > 0 && gap < 0.1) return String(Number(gap.toPrecision(2)))
  return gap.toFixed(1)
}

/** A point-only winning location must not be rounded to a different distance. */
export function formatPreferredRange(range: PreferredRange): string {
  if (range.from === range.to) return `${range.from} km（仅此点）`
  const suffix = !range.includeFrom && !range.includeTo ? '（不含两端）'
    : !range.includeFrom ? '（不含左端）' : !range.includeTo ? '（不含右端）' : ''
  return formatZoneRange(range.from, range.to) + suffix
}

/** Keep narrow districts legible without rounding their two edges together. */
export function formatZoneRange(from: number, to: number): string {
  const span = Math.abs(to - from)
  const precision = span > 0
    ? Math.min(15, Math.max(2, Math.ceil(-Math.log10(span))))
    : 2
  const left = from.toFixed(precision)
  const right = to.toFixed(precision)
  // At floating-point limits, the shortest exact number strings still preserve
  // distinct boundaries even when fifteen decimal places are insufficient.
  if (from !== to && left === right) return `${from}—${to} km`
  if (precision > 2) return `${left}—${right} km`
  return `${Number(left)}—${Number(right)} km`
}
