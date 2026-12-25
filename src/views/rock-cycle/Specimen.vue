<template>
  <canvas ref="canvas" class="rock-specimen" :width="width" :height="height" aria-hidden="true" />
</template>

<script lang="ts">
type Kind = 'magma' | 'granite' | 'basalt' | 'sand' | 'sandstone' | 'quartzite' | 'gneiss' | 'amphibolite'
const width = 280
const height = 215
const cache = new Map<Kind, ImageData>()

// 固定种子，切换观察对象或打开对照卡时，标本的晶粒和轮廓保持一致。
function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const random = randomSource(179)
const field = Float32Array.from({ length: 65536 }, () => random() * 2 - 1)

function noise(x: number, y: number) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const a = x - i
  const b = y - j
  const n = i + j * 257
  return (1 - b) * ((1 - a) * field[n & 65535]! + a * field[(n + 1) & 65535]!)
    + b * ((1 - a) * field[(n + 257) & 65535]! + a * field[(n + 258) & 65535]!)
}

const clamp = (x: number) => Math.max(0, Math.min(1, x))
const offsets: Record<Kind, number> = {
  granite: 16, basalt: 74, sandstone: 108, quartzite: 187,
  gneiss: 222, amphibolite: 362, sand: 443, magma: 528,
}

function drawSample(kind: Kind) {
  const image = new ImageData(width, height)
  const pixels = image.data
  const seed = offsets[kind]
  const rand = randomSource(seed)
  const relief = new Float32Array(width * height)
  const beds = kind === 'sandstone' || kind === 'gneiss'
  const loose = kind === 'sand'
  const melt = kind === 'magma'
  const squat = beds ? 1.15 : 1.055
  const slope = noise(seed, 10) * .19

  // 在同一张深度图上切出顶面、断口和底棱，矿物纹理随断面弯折。
  for (let i = 0; i < relief.length; i++) {
    const x = (i % width) * .4 - 56
    const y = Math.floor(i / width) * .4 - 43
    const u = x + seed
    const rough = noise(u * .22, y * .22) + .48 * noise(u * .68, y * .68) + .24 * noise(u * 1.6, y * 1.6)
    const broad = noise(u * .073, y * .067)
    const a = x * 1.025 + 4.8 * broad + 1.35 * rough
    const b = y * squat + slope * x + 4.5 * noise(u * .08, y * .085 + 35) + 1.4 * rough
    let z = Math.min(
      32 + .12 * a - .15 * b, 36 - .44 * a - .04 * b, 38 + .43 * a + .18 * b,
      (35 + b + .12 * a) * 1.28, (35 - b - .07 * a) * 1.7,
      (47 - a + .16 * b) * 1.8, (46 + a + .27 * b) * 1.6,
      54 + .86 * a + .97 * b, 59 - .94 * a + b,
      79 - a - 1.54 * b, 75 + a - 1.58 * b,
    ) + 1.55 * broad + .65 * rough
    if (loose || melt) {
      const dx = (x + (melt ? 6 * broad : 0)) / 50
      const dy = (y - 11 + broad * 3) / 24
      z = 20 * (1 - dx * dx - dy * dy) + rough
      if (loose) z = Math.max(z, 25 - Math.abs(x + 4) * .52 - Math.abs(y + 1) * .83 + rough)
      else z = Math.max(z, 21 - (a + 7) ** 2 * .018 - (b + 4) ** 2 * .034)
    }
    relief[i] = z
  }

  for (let i = 0; i < relief.length; i++) {
    const x = (i % width) * .4 - 56
    const y = Math.floor(i / width) * .4 - 43
    const z = relief[i]!
    const p = i * 4
    if (z <= 0) {
      const d = (x - 3) ** 2 / 2170 + (y - (beds ? 27 : 29)) ** 2 / 99
      pixels[p] = 51
      pixels[p + 1] = 36
      pixels[p + 2] = 22
      pixels[p + 3] = 148 * clamp(1 - d * .68) ** 2
      continue
    }
    const dx = (relief[i + 2]! - relief[i - 2]!) / 1.6
    const dy = (relief[i + 2 * width]! - relief[i - 2 * width]!) / 1.6
    const sun = (.48 * dx + .7 * dy + .56) / Math.sqrt(1 + dx * dx + dy * dy)
    const u = x + seed
    const grain = rand() - .5
    const coarse = noise(u * .125, y * .15)
    const fine = noise(u * .84, y * .83)
    const crystal = noise(u * .31, y * .35) + fine * .36 + grain * .25
    const sediment = y + x * .14 - z * .29 + coarse * .5
    let light = (.69 + .53 * sun + .12 * coarse + .07 * fine + .22 * grain) * (.78 + .22 * clamp(z / 9))
    let color: number
    let gloss = 0
    switch (kind) {
      case 'granite':
        color = crystal < -.34 ? 0x342f31 : crystal < -.1 ? 0x9c918b
          : crystal < .18 ? 0xf7eee1 : crystal < .46 ? 0xd4907a : 0xf5bba0
        gloss = fine > .62 ? 46 : 0
        break
      case 'basalt': {
        // 气孔迎光一侧内壁较暗，背光一侧保留细亮边。
        const pit = noise(u * .27 + fine * .16, y * .32) + .35 * coarse
        color = pit > .57 ? 0x17181c : 0x50515a
        if (pit > .42 && pit < .59) gloss = noise(u * .27, y * .32 - .28) * 85
        light += crystal * .17
        break
      }
      case 'sandstone': {
        const line = sediment + 1.4 * Math.sin(u * .083) + fine * .21
        const layer = noise(line * .24, seed)
        color = layer < -.35 ? 0xac5831 : layer < .15 ? 0xd7864c : 0xedb777
        light += .19 * noise(line * .86, seed + 9) + grain * .23
        break
      }
      case 'quartzite':
        color = coarse + crystal * .34 < -.45 ? 0xd5b897 : crystal > .28 ? 0xfffcf4 : 0xe3dfd7
        light = light * .91 + .12 * crystal
        gloss = grain > .39 ? 95 : 0
        break
      case 'gneiss': {
        const fold = sediment + 3.6 * Math.sin(x * .116 + y * .07) + 1.1 * Math.sin(u * .32) + fine * .68
        const band = Math.sin(fold * .54) + .57 * Math.sin(fold * 1.33) + crystal * .6
        color = band < -.48 ? 0x353238 : band < .03 ? 0x786964 : band < .5 ? 0xc79879 : 0xece1d0
        light += .21 * noise(u * .16, fold * .91)
        break
      }
      case 'amphibolite': {
        const needle = noise(u * .165, (y + .51 * x) * .74) + crystal * .54
        color = needle > .71 ? 0xd8dcd2 : needle > .23 ? 0x58756a : needle > -.22 ? 0x344c49 : 0x1c2527
        gloss = fine > .56 ? 54 : 0
        break
      }
      case 'magma': {
        const flow = y + 4 * Math.sin(.12 * x + .13 * y) + 3 * coarse + .54 * fine
        const crust = Math.abs(noise(u * .064, flow * .14) + .18 * coarse + .12 * crystal)
        color = crust < .085 ? 0xffed87 : crust < .22 ? 0xff9d17 : crust < .4 ? 0xf14308
          : crust < .52 ? 0x9f230d : 0x362127
        light = crust < .4 ? 1 + grain * .13 : light
        gloss = 30 * clamp(1 - crust * 2)
        break
      }
      case 'sand':
        color = crystal > .3 ? 0xffdfa0 : 0xe4b571
        light = 1 + .13 * coarse - .007 * x + .68 * grain
        break
    }
    pixels[p] = (color >> 16) * light + gloss
    pixels[p + 1] = ((color >> 8) & 255) * light + gloss
    pixels[p + 2] = (color & 255) * light + gloss + 11 * clamp(1 - light)
    pixels[p + 3] = 255
  }
  if (loose) scatterGravel(image, rand)
  return image
}

function scatterGravel(image: ImageData, rand: () => number) {
  const colors = [0xad7140, 0xf8d292, 0x827670, 0xe9b465, 0xc58559, 0xe7dacf]
  for (let i = 0; i < 760; i++) {
    const x = 10 + 260 * rand()
    const floor = 192 - .00138 * (x - 140) ** 2
    const y = floor - rand() * (145 - .0074 * (x - 130) ** 2)
    const radius = 1.1 + 10 * rand() ** 4
    const color = colors[Math.floor(rand() * colors.length)]!
    const stretch = 1.1 + rand() * .62
    for (let j = Math.floor(y - radius); j <= y + radius; j++) {
      for (let k = Math.floor(x - radius); k <= x + radius; k++) {
        const u = (k - x) / radius
        const v = (j - y) * stretch / radius
        const d = u * u + v * v
        if (d > 1) continue
        const light = .68 + .3 * Math.sqrt(1 - d) - .32 * u - .49 * v + .13 * rand()
        const p = (k + j * width) * 4
        image.data[p] = (color >> 16) * light
        image.data[p + 1] = ((color >> 8) & 255) * light
        image.data[p + 2] = (color & 255) * light
        image.data[p + 3] = 255
      }
    }
  }
}
</script>

<script setup lang="ts">
import { ref, watchPostEffect } from 'vue'

const props = defineProps<{ kind: Kind }>()
const canvas = ref<HTMLCanvasElement>()
watchPostEffect(() => {
  const context = canvas.value?.getContext('2d')
  if (!context) return
  const kind = props.kind
  const image = cache.get(kind) ?? drawSample(kind)
  cache.set(kind, image)
  context.putImageData(image, 0, 0)
})
</script>

<style scoped>
canvas.rock-specimen {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}
</style>
