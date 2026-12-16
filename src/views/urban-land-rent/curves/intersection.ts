import type { CurvePoint } from './document'

interface BinaryValue { integer: bigint; exponent: number }
interface ExactPoint { distance: BinaryValue; rent: BinaryValue }

const buffer = new DataView(new ArrayBuffer(8))
const pointValues = new WeakMap<CurvePoint, ExactPoint>()

/** Exact dyadic value of a finite, nonnegative input double. */
function binary(value: number): BinaryValue {
  buffer.setFloat64(0, value)
  const bits = buffer.getBigUint64(0)
  const exponent = Number((bits >> 52n) & 0x7ffn)
  const fraction = bits & ((1n << 52n) - 1n)
  return exponent === 0
    ? { integer: fraction, exponent: -1074 }
    : { integer: (1n << 52n) + fraction, exponent: exponent - 1075 }
}

function point(value: CurvePoint): ExactPoint {
  let exact = pointValues.get(value)
  if (!exact) {
    exact = { distance: binary(value.distance), rent: binary(value.rent) }
    pointValues.set(value, exact)
  }
  return exact
}

function subtract(a: BinaryValue, b: BinaryValue): BinaryValue {
  const exponent = Math.min(a.exponent, b.exponent)
  return { integer: (a.integer << BigInt(a.exponent - exponent))
    - (b.integer << BigInt(b.exponent - exponent)), exponent }
}

function multiply(a: BinaryValue, b: BinaryValue): BinaryValue {
  return { integer: a.integer * b.integer, exponent: a.exponent + b.exponent }
}

function line(a: ExactPoint, b: ExactPoint) {
  const width = subtract(b.distance, a.distance)
  const rise = subtract(b.rent, a.rent)
  const intercept = subtract(multiply(a.rent, width), multiply(a.distance, rise))
  return { width, rise, intercept }
}

/** Round a positive exact fraction once, including the subnormal range. */
function quotient(numerator: BinaryValue, denominator: BinaryValue): number | null {
  let top = numerator.integer
  let bottom = denominator.integer
  if (bottom === 0n) return null
  if (bottom < 0n) { top = -top; bottom = -bottom }
  if (top < 0n) return null
  if (top === 0n) return 0
  const shift = numerator.exponent - denominator.exponent
  if (shift >= 0) top <<= BigInt(shift)
  else bottom <<= BigInt(-shift)
  let exponent = top.toString(2).length - bottom.toString(2).length
  if (exponent >= 0 ? top < (bottom << BigInt(exponent))
    : (top << BigInt(-exponent)) < bottom) exponent -= 1
  const scale = Math.max(52 - exponent, 0)
  const limitedScale = Math.min(scale, 1074)
  top <<= BigInt(limitedScale)
  let rounded = top / bottom
  const remainder = top % bottom
  if (remainder * 2n > bottom || (remainder * 2n === bottom && (rounded & 1n) === 1n)) rounded += 1n
  return Number(rounded) * 2 ** -limitedScale
}

/**
 * Find the crossing of the original segments, without first interpolating at
 * other curves' vertices. Exact arithmetic gives a shared crossing one stable
 * double coordinate; it never merges nearby but distinct crossings by epsilon.
 */
export function exactSegmentIntersection(
  first: readonly [CurvePoint, CurvePoint], second: readonly [CurvePoint, CurvePoint],
): number | null {
  const a = line(point(first[0]), point(first[1]))
  const b = line(point(second[0]), point(second[1]))
  const numerator = subtract(multiply(b.intercept, a.width), multiply(a.intercept, b.width))
  const denominator = subtract(multiply(a.rise, b.width), multiply(b.rise, a.width))
  return quotient(numerator, denominator)
}
