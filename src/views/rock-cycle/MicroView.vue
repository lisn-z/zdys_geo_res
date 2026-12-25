<template>
  <figure v-if="caption" class="rc-micro">
    <canvas ref="canvas" :width="width" :height="height" aria-hidden="true" />
    <figcaption>{{ caption }}</figcaption>
  </figure>
</template>

<script setup lang="ts">
import { computed, ref, watchPostEffect } from 'vue'
import type { Kind, Step } from './cycle'
import { melting } from './cycle'

const props = defineProps<{ step: Step, p: number }>()
const width = 420
const height = 126
const canvas = ref<HTMLCanvasElement>()
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const phase = computed(() => {
  const { action, from } = props.step
  const start = action === 'intrude' ? .53 : action === 'erupt' ? .74
    : action === 'melt' ? melting(from.place).arrival : action === 'metamorph' ? .44 : 0
  return clamp((props.p - start) / (1 - start))
})
const caption = computed(() => {
  const t = phase.value
  switch (props.step.action) {
    case 'intrude':
      return !t ? '岩浆侵入地下，橙色部分是熔体。' : t < .92 ? '地下缓慢冷却，晶粒逐渐长大。' : '地下缓冷，花岗岩晶粒较粗。'
    case 'erupt':
      if (props.p < .46) return '岩浆正在上升，橙色部分是熔体。'
      return !t ? '熔岩喷出地表，沿坡面流动。' : t < .92 ? '熔岩快速冷却，晶粒来不及长大。' : '地表快冷，玄武岩晶粒细小。'
    case 'bury':
      return t < .13 ? '砂粒松散，深色部分是孔隙。' : t < .56 ? '砂粒靠拢，深色孔隙变小。' : '浅色矿物在孔隙中析出，胶结砂粒。'
    case 'metamorph':
      if (!t) return '温压条件改变，原岩仍为固态。'
      return props.step.to.kind === 'quartzite' ? '石英重结晶，晶粒紧密镶嵌。'
        : props.step.to.kind === 'gneiss' ? '深浅色矿物逐渐分带，形成片麻岩。' : '深色角闪石与浅色斜长石交错。'
    case 'melt':
      if (!t) return '岩石位于地下，尚未熔融。'
      return props.p < melting(props.step.from.place).release ? '部分矿物熔化，晶粒间出现熔体。' : '熔体逐渐汇集，仍有晶粒没有熔化。'
    default: return ''
  }
})

// 相同倍率下比较不同岩石。晶粒的形状、解理和晶界在回拖时保持不变。
type Rock = Exclude<Kind, 'sand' | 'magma'>
const sizes: Record<Rock, [number, number]> = {
  granite: [27, 23], basalt: [5, 4], sandstone: [24, 22],
  quartzite: [20, 20], gneiss: [26, 8], amphibolite: [19, 6],
}
const palettes: Record<Rock, number[]> = {
  granite: [0xe8b597, 0x2d2b31, 0xf3e5d7, 0xaeaaa7, 0xf6ecdb, 0x494149, 0xca866d],
  basalt: [0x43464b, 0x30333b, 0x848589, 0x383643, 0x20232a, 0x525158, 0x5f6367],
  sandstone: [0xf6ca89, 0xb47543, 0xd99458, 0xecba73, 0xb49378, 0xf2cf9c],
  quartzite: [0xfef9ea, 0xd4c7b4, 0xf3e4cd, 0xddd9d5, 0xf1ece4, 0xb7b9b5],
  gneiss: [0x373138, 0x4d4548, 0x726061, 0xc3967c, 0xe6d3b6, 0xf2e5d6],
  amphibolite: [0x253632, 0x4f6663, 0x172324, 0x34463e, 0x23302f, 0xc7cec5, 0x778883],
}
function hash(i: number) {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b)
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b)
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296
}
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), k = i + j * 631
  const a = x - i, b = y - j
  return ((1 - a) * hash(k) + a * hash(k + 1)) * (1 - b)
    + ((1 - a) * hash(k + 631) + a * hash(k + 632)) * b - .5
}

function makeRock(kind: Rock) {
  const [w, h] = sizes[kind]
  const palette = palettes[kind]
  const color = new Uint8ClampedArray(width * height * 3)
  const front = new Float32Array(width * height)
  const margin = new Float32Array(width * height)
  const offsetY = kind === 'sandstone' ? new Float32Array(width * height) : undefined
  const meltOnset = new Float32Array(width * height)
  for (let i = 0; i < margin.length; i++) {
    const x = i % width, y = Math.floor(i / width)
    const rough = noise(x * .28, y * .28)
    const fine = hash(i + 469) - .5
    const fold = kind === 'gneiss' ? 11 * Math.sin(x * .039 + y * .021) + 3 * Math.sin(x * .1)
      : kind === 'amphibolite' ? .41 * x + 3 * Math.sin(x * .08) : 0
    const u = (x + 3 * rough + .8 * fine + 3 * noise(x / 9, y / 11)) / w
    const v = (y + fold + 2 * noise(x / 3, y / 4) + 1.6 * rough + .6 * fine) / h
    // 最近的两个晶核决定晶界。叠加非周期扰动，保留矿物之间的咬合关系。
    let first = Infinity, second = Infinity, key = 0, dx = 0, dy = 0
    for (let b = Math.floor(v) - 1; b <= Math.floor(v) + 1; b++) {
      for (let a = Math.floor(u) - 1; a <= Math.floor(u) + 1; a++) {
        const seed = a + b * 173 + 252
        const du = u - a - .5 - (hash(seed) - .5) * .83
        const dv = v - b - .5 - (hash(seed + 411) - .5) * .83
        const distance = du * du + dv * dv
        if (distance < first) {
          second = first
          first = distance
          key = seed
          dx = du
          dy = dv
        } else second = Math.min(second, distance)
      }
    }
    const radius = Math.sqrt(first)
    const edge = Math.sqrt(second) - radius
    const id = hash(key + 733)
    const band = Math.sin((v - dy) * 1.32 + .32 * Math.sin(x / 13))
    const tint = kind === 'gneiss' ? clamp(.5 + .43 * band + (id - .5) * .46) : id
    const rgb = palette[Math.min(palette.length - 1, Math.floor(tint * palette.length))]!
    const facet = noise((dx + dy * (id - .5) * 3) * 7, key)
    const light = 1 + .17 * rough + .22 * fine + .27 * facet - .25 * clamp(1 - 11 * edge)
      - (kind === 'sandstone' ? .3 * dx + .47 * dy + .45 * radius * radius : .13 * (dx + dy))
    const shine = fine > .45 && rough > .1 ? 48 : 0
    color[i * 3] = (rgb >> 16) * light + shine
    color[i * 3 + 1] = ((rgb >> 8) & 255) * light + shine
    color[i * 3 + 2] = (rgb & 255) * light + shine
    front[i] = .11 * hash(key + 104) + .88 * radius + .16 * (1 - Math.min(1, edge))
    margin[i] = kind === 'sandstone' ? Math.min(edge - .034, .52 - radius) : edge
    if (offsetY) offsetY[i] = dy
    meltOnset[i] = edge + .16 * (noise(x / 25, y / 22) + .5)
  }
  return { color, front, margin, offsetY, meltOnset }
}
const rocks = new Map<Rock, ReturnType<typeof makeRock>>()
function rock(kind: Kind) {
  const name = kind as Rock
  if (!rocks.has(name)) rocks.set(name, makeRock(name))
  return rocks.get(name)!
}

let image: ImageData | undefined
watchPostEffect(() => {
  const context = canvas.value?.getContext('2d')
  if (!context || !caption.value) return
  const { action, from, to } = props.step
  const t = phase.value, drift = props.p * 2.5
  const solid = rock(action === 'melt' ? from.kind : to.kind)
  const original = action === 'metamorph' ? rock(from.kind) : solid
  const loose = action === 'bury' ? clamp(1 - t / .58) : 0
  const cement = action === 'bury' ? clamp((t - .5) * 2) : 1
  image ??= context.createImageData(width, height)
  const pixels = image.data
  for (let i = 0; i < width * height; i++) {
    // 压实过程中下部位置固定，上部颗粒下移。还原颗粒自身高度，避免把砂粒压扁。
    const x = i % width, y = Math.floor(i / width)
    let j = i, gap = false
    if (loose && solid.offsetY) {
      const row = height - 1 - (height - 1 - y) / (1 + loose * .48)
      const center = Math.round(row) * width + x
      const dy = solid.offsetY[center]!
      j = Math.max(0, Math.min(height - 1, Math.round(row + dy * loose * .48 * sizes.sandstone[1]))) * width + x
      gap = Math.abs(solid.offsetY[j]! - dy) > .35
    }
    const boundary = gap ? -.5 : solid.margin[j]!
    const onset = Math.min(.94, solid.front[j]!)
    const change = action === 'metamorph' ? clamp((t - onset) * 18) : 0
    const hole = original === solid ? boundary : original.margin[i]!
    const pore = from.kind === 'sandstone' || action === 'bury' ? clamp(-hole * 32) : 0
    const glue = clamp((cement * .32 + hole) * 20)
    const hot = action === 'intrude' || action === 'erupt' ? clamp((onset - t) * 22 + 1)
      : action === 'melt' ? clamp((t * .27 - solid.meltOnset[i]!) * 24) : 0
    const grain = hash(i + 31) - .5
    const glow = hot ? .5 + noise(x / 25, y / 12 + drift) + .28 * noise(x / 6, y / 4) : 0
    for (let c = 0; c < 3; c++) {
      const base = original.color[3 * j + c]!
      const filler = (c === 0 ? 44 + 201 * glue : c === 1 ? 45 + 185 * glue : 43 + 154 * glue) + grain * 32
      const source = base + (filler - base) * pore
      const mineral = source + (solid.color[3 * j + c]! - source) * change
      const liquid = (c === 0 ? 179 + 130 * glow : c === 1 ? 26 + 150 * glow : 9 + 34 * glow) + grain * 17
      pixels[4 * i + c] = mineral + (liquid - mineral) * hot
    }
    pixels[4 * i + 3] = 255
  }
  context.putImageData(image, 0, 0)
})
</script>

<style scoped>
figure.rc-micro {
  width: min(100%, 280px);
  margin: 0 auto;
  color: var(--ocean, #11645f);
  text-align: center;
  font-size: 12px;
  line-height: 1.5;
}
.rc-micro canvas {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 7px;
  margin-bottom: 4px;
}
</style>
