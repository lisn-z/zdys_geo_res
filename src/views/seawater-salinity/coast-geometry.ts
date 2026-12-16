// Shared geometry rules, kept independent of WebGL for boundary checks.
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
export function smoothRange(a: number, b: number, x: number) {
  const u = clamp((x - a) / (b - a), 0, 1)
  return u * u * (3 - 2 * u)
}
export const straitCenter = (x: number) => 2.4 + 0.2 * Math.sin((x - 8.5) * 0.65)
export const straitHalfWidth = (x: number, opening: number) =>
  0.6 + 4.8 * clamp(opening, 0, 1) + 0.12 * (x - 8.5) ** 2

// Two opposing headlands create an east-west throat. Opening changes its
// shoreline width; zero joins the banks with a solid, gently rounded isthmus.
export function shapeStrait(x: number, z: number, original: number, opening: number) {
  const blend =
    smoothRange(2.5, 5.8, x) *
    (1 - smoothRange(12.5, 17, x)) *
    smoothRange(-8.5, -5.5, z) *
    (1 - smoothRange(11, 14, z))
  if (blend === 0) return original
  const distance = Math.abs(z - straitCenter(x)) - straitHalfWidth(x, opening)
  let profile = 2.8 * Math.tanh(distance * 0.64)
  profile += smoothRange(0.25, 1.5, profile) * (0.18 * Math.sin(x * 2.1 + z) + 0.12 * Math.sin(z * 2.7 - x))
  // An open coast cuts back the headlands without building a ring of land.
  profile += (Math.min(original, profile) - profile) * smoothRange(0.05, 1, opening)
  // A broad, curved coastal saddle joins the opposing shores. Its beach
  // slopes continue under water, instead of lifting a thin vertical wall.
  const closing = 1 - smoothRange(0, 0.08, opening)
  const axis = 8.5 + 0.42 * Math.sin(z * 0.7) + 0.16 * Math.sin(z * 1.8)
  const crest = 1.42 + 0.18 * Math.sin(z * 0.85 + 0.6) + 0.1 * Math.sin(z * 2.1)
  const saddle = crest - (x - axis) ** 2 * 0.24
  profile += (Math.max(profile, saddle) - profile) * closing
  return original + (profile - original) * blend
}

export function riverHalfWidth(fraction: number, flow: number, index = 0) {
  return (0.105 + 0.14 * fraction) * (0.45 + 0.85 * Math.sqrt(clamp(flow, 0, 20) / 20)) * (index ? 0.9 : 1)
}
export function riverSurfaceHeight(
  baseHeight: number,
  fraction: number,
  seaLevel: number,
  mouthFraction = 1,
) {
  const estuary = smoothRange(Math.max(0.35, mouthFraction - 0.18), mouthFraction, fraction)
  return Math.max(baseHeight, seaLevel) * (1 - estuary) + seaLevel * estuary + 0.06
}
export function riverBedHeight(baseHeight: number, fraction: number) {
  // Keep the freshwater channel above sea level until the actual estuary.
  // Deep excavation upstream lets the global ocean plane flood the river.
  return baseHeight - 0.075 - smoothRange(0.9, 1, fraction) * 0.1
}

// Outside circulation is present regardless of whether water can enter the bay.
export function currentVisibility(opening: number, selected: boolean) {
  return {
    offshore: selected ? 1.25 : 0,
    exchange: selected && opening > 0 ? 0.65 + Math.sqrt(opening) * 0.65 : 0,
  }
}
