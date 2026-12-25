<template>
  <section ref="cardRef" class="floating-feature-card"
    :class="[`variant-${variant}`, { collapsed, resizing, lowered: !!lowered, 'theme-light': light, 'resize-from-right': resizeFromRight }]"
    :style="{
      left: `${position.x}px`,
      top: `${position.y}px`,
      width: !collapsed && size.width ? `${size.width}px` : undefined,
      height: !collapsed && size.height ? `${size.height}px` : undefined,
      maxHeight: !collapsed && lowered ? `${lowered.visible}px` : !collapsed && manualHeight ? `calc(100dvh - ${62 + bottomInset}px)` : undefined,
      minHeight: !collapsed && (lowered || manualHeight) ? '0' : undefined,
      zIndex: cardZIndex,
    }" @pointerdown.capture="bringToFront">
    <header class="feature-card-head" :class="{ draggable }" @pointerdown.stop.prevent="startDrag">
      <div class="feature-card-title">
        <div class="feature-card-title-line">
          <slot name="title-prefix"></slot>
          <span class="feature-card-title-label" :title="title">{{ title }}</span>
        </div>
        <strong v-if="subtitle">{{ subtitle }}</strong>
      </div>

      <div class="feature-card-actions">
        <slot v-if="!collapsed" name="header-meta"></slot>
        <button type="button" class="collapse-btn" :aria-label="toggleLabel" :aria-expanded="!collapsed && !lowered?.atLimit"
          :title="toggleLabel" @pointerdown.stop @touchend="restoreAfterSlide" @click.stop="toggleCollapsed">
          {{ collapsed || lowered?.atLimit ? '+' : '−' }}
        </button>
        <button v-if="closable" type="button" class="collapse-btn close-btn" :aria-label="`关闭${title}`"
          :title="`关闭${title}`" @pointerdown.stop @click.stop="emit('close')">
          <svg class="feature-close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </header>

    <div v-show="!collapsed && !lowered?.atLimit" class="feature-card-content">
      <slot></slot>
    </div>

    <template v-if="resizable && !collapsed && !lowered?.atLimit">
      <div class="feature-height-grip" title="上下拖动调整高度"
        @pointerdown.stop.prevent="startResize($event, true)"></div>
      <button v-if="!lowered" type="button" class="feature-resize-handle" title="拖动调整卡片大小"
        aria-label="拖动调整卡片大小" @pointerdown.stop.prevent="startResize($event)">
        <i></i>
      </button>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'

type CardVariant = 'control' | 'data' | 'track'

const props = withDefaults(defineProps<{
  title: string
  subtitle?: string
  variant: CardVariant
  initialTop?: number
  initialBottom?: number
  initialLeft?: number
  initialRight?: number
  initialCenterY?: boolean
  bottomInset?: number
  collapsed?: boolean
  initialCollapsed?: boolean
  closable?: boolean
  draggable?: boolean
  mobileSlide?: boolean
  resizable?: boolean
  minWidth?: number
  minHeight?: number
  light?: boolean
}>(), {
  subtitle: '',
  initialTop: 76,
  initialRight: 18,
  initialCenterY: false,
  bottomInset: 10,
  initialCollapsed: false,
  closable: false,
  draggable: true,
  resizable: true,
  light: false,
})

const emit = defineEmits<{
  'update:collapsed': [value: boolean]
  'slide-end': [visibleHeight: number | undefined]
  close: []
}>()

const cardRef = ref<HTMLElement | null>(null)
const internalCollapsed = ref(props.initialCollapsed)
const instance = getCurrentInstance()
const isCollapsedControlled = Object.prototype.hasOwnProperty.call(
  instance?.vnode.props ?? {},
  'collapsed'
)
const collapsed = computed({
  get: () => isCollapsedControlled
    ? (props.collapsed ?? internalCollapsed.value)
    : internalCollapsed.value,
  set: (value: boolean) => {
    internalCollapsed.value = value
    emit('update:collapsed', value)
  },
})
const resizing = ref(false)
const manualHeight = ref(false)
function isMobilePanel() {
  return props.mobileSlide && window.matchMedia('(max-width: 640px), (max-width: 940px) and (max-height: 540px)').matches
}
const cardZIndex = ref(44)
const position = reactive({ x: 10, y: 76 })
const size = reactive({ width: 0, height: 0 })
// 拉满屏宽时中心可能只越过中线 1px。连续缩放期间保持原来的把手，
// 仅在用户移动面板或重新布局后再判断左右。
const resizeEdge = ref<boolean>()
const resizeFromRight = computed(() => {
  if (typeof window === 'undefined') return props.initialLeft !== undefined
  if (resizeEdge.value !== undefined) return resizeEdge.value
  const width = size.width || cardRef.value?.offsetWidth || getVariantDefaults().width
  return position.x + width * 0.5 <= window.innerWidth * 0.5
})
const relativePosition = reactive({
  x: 1,
  y: props.initialBottom === undefined ? 0 : 1,
})
// 手机主动下拖时仅收短可滚动的正文。保留原有尺寸，拉回时恢复，不改变折叠状态。
const lowered = ref<{ full: number; visible: number; atLimit: boolean } | null>(null)
const toggleLabel = computed(() => (collapsed.value || lowered.value?.atLimit ? '展开' : '收起') + props.title)
let dragState: {
  pointerId: number; startX: number; startY: number; x: number; y: number
  width: number; full: number; minVisible: number
} | null = null
let resizeState: {
  pointerId: number
  mobile: boolean
  heightOnly: boolean
  priorHeight: number
  y: number
  widthLimit: number
  startX: number
  startY: number
  x: number
  width: number
  height: number
  fromRight: boolean
} | null = null

function bringToFront() {
  const highestZIndex = Array.from(
    document.querySelectorAll<HTMLElement>('.floating-feature-card')
  ).filter(card => card !== cardRef.value).reduce((highest, card) => {
    const value = Number.parseInt(window.getComputedStyle(card).zIndex, 10)
    return Number.isFinite(value) ? Math.max(highest, value) : highest
  }, 44)

  if (cardZIndex.value <= highestZIndex) {
    cardZIndex.value = highestZIndex + 1
  }
}

function getMinimumSize() {
  const defaults = getVariantDefaults()
  return {
    width: props.minWidth ?? defaults.minWidth,
    height: props.minHeight ?? defaults.minHeight,
  }
}

function getVariantDefaults() {
  if (props.variant === 'track') {
    return { width: 620, height: 360, minWidth: 420, minHeight: 260 }
  }
  if (props.variant === 'control') {
    return { width: 380, height: 640, minWidth: 300, minHeight: 320 }
  }
  return { width: 360, height: 250, minWidth: 280, minHeight: 190 }
}

function getCardSize() {
  const defaults = getVariantDefaults()
  return {
    // 课件可以通过 max-width / max-height 限制手动缩放后的实际尺寸。
    width: cardRef.value?.offsetWidth || (!collapsed.value && size.width) || defaults.width,
    height: cardRef.value?.offsetHeight || (!collapsed.value && size.height) || defaults.height,
  }
}

function getPositionBounds(width: number, height: number) {
  const margin = 10
  return {
    minX: margin,
    maxX: Math.max(margin, window.innerWidth - width - margin),
    minY: 62,
    maxY: Math.max(62, window.innerHeight - height - props.bottomInset),
  }
}

function clampPosition(x: number, y: number) {
  const { width, height } = getCardSize()
  const bounds = getPositionBounds(width, height)
  return {
    x: Math.max(bounds.minX, Math.min(x, bounds.maxX)),
    y: Math.max(bounds.minY, Math.min(y, bounds.maxY)),
  }
}

function updateRelativePosition(cardSize = getCardSize()) {
  const { width, height } = cardSize
  const bounds = getPositionBounds(width, height)
  const rangeX = bounds.maxX - bounds.minX
  const rangeY = bounds.maxY - bounds.minY
  if (rangeX > 0) relativePosition.x = Math.max(0, Math.min(1, (position.x - bounds.minX) / rangeX))
  if (rangeY > 0) relativePosition.y = Math.max(0, Math.min(1, (position.y - bounds.minY) / rangeY))
}

/** Optional layout coordination for pages that contain several floating cards. */
function getBounds(): { x: number; y: number; width: number; height: number } | null {
  const rect = cardRef.value?.getBoundingClientRect()
  return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null
}

/** Left takes precedence over right; omitted coordinates keep their current position. */
function moveTo(target: { left?: number; top?: number; right?: number }) {
  if (!cardRef.value || typeof window === 'undefined') return
  resizeEdge.value = undefined
  // Page-level layout limits may cap an explicitly resized card in CSS.
  const { width, height: rendered } = cardRef.value.getBoundingClientRect()
  const height = lowered.value?.full ?? rendered
  lowered.value = null
  const bounds = getPositionBounds(width, height)
  const x = target.left ?? (target.right === undefined ? position.x : window.innerWidth - width - target.right)
  const y = target.top ?? position.y
  position.x = Math.max(bounds.minX, Math.min(x, bounds.maxX))
  position.y = Math.max(bounds.minY, Math.min(y, bounds.maxY))
  updateRelativePosition({ width, height })
}

defineExpose({ getBounds, moveTo })

function applyRelativePosition() {
  if (size.width) size.width = Math.min(size.width, Math.max(1, window.innerWidth - 20))
  if (size.height) size.height = Math.min(size.height, Math.max(1, window.innerHeight - 62 - props.bottomInset))
  const { width, height } = getCardSize()
  const bounds = getPositionBounds(width, height)
  position.x = bounds.minX + (bounds.maxX - bounds.minX) * relativePosition.x
  position.y = bounds.minY + (bounds.maxY - bounds.minY) * relativePosition.y
}

function setInitialPosition() {
  const defaults = getVariantDefaults()
  const width = cardRef.value?.offsetWidth || defaults.width
  const height = cardRef.value?.offsetHeight || defaults.height
  const x = props.initialLeft === undefined
    ? window.innerWidth - width - props.initialRight
    : props.initialLeft
  const y = props.initialCenterY
    ? (window.innerHeight - height) * 0.5
    : props.initialBottom === undefined
      ? props.initialTop
      : window.innerHeight - height - props.initialBottom
  Object.assign(position, clampPosition(x, y))
  updateRelativePosition()
}

function toggleCollapsed() {
  if (lowered.value?.atLimit) {
    // 拖到仅剩标题时，点一次 + 也能复原，不需要先折叠再展开。
    moveTo({top: position.y})
    emit('slide-end', undefined)
    return
  }
  collapsed.value = !collapsed.value
}

// 快速滑动后浏览器可能吞掉第一次合成 click。只对停在底部的 + 处理轻触，
// 并取消本次合成点击，避免展开后又触发下方的场景或按钮。
function restoreAfterSlide(event: TouchEvent) {
  if (!lowered.value?.atLimit || !event.cancelable || event.touches.length) return
  const touch = event.changedTouches[0]
  const button = event.currentTarget as HTMLElement
  if (!touch || !button.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return
  event.preventDefault()
  toggleCollapsed()
}

function startDrag(event: PointerEvent) {
  if (!props.draggable || !event.isPrimary || event.button !== 0 || dragState || resizeState) return
  if (event.target instanceof Element && event.target.closest('button, input, select, a')) return
  const head = event.currentTarget as HTMLElement
  const { width, height } = getCardSize()
  const full = lowered.value?.full ?? height
  const phone = isMobilePanel()
  head.setPointerCapture(event.pointerId)
  dragState = {
    pointerId: event.pointerId, width, full,
    minVisible: phone && !collapsed.value ? Math.min(full, head.offsetHeight + 2) : full,
    startX: event.clientX,
    startY: event.clientY,
    x: position.x,
    y: position.y,
  }
  document.body.classList.add('geo-panel-resizing')
  document.body.style.cursor = 'grabbing'
  document.body.style.userSelect = 'none'
  window.addEventListener('pointermove', moveDrag)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}

function moveDrag(event: PointerEvent) {
  if (!dragState || event.pointerId !== dragState.pointerId) return
  resizeEdge.value = undefined
  const { width, full, minVisible, x, y, startX, startY } = dragState
  const bounds = getPositionBounds(width, minVisible)
  position.x = Math.max(bounds.minX, Math.min(x + event.clientX - startX, bounds.maxX))
  position.y = Math.max(bounds.minY, Math.min(y + event.clientY - startY, bounds.maxY))
  const visible = window.innerHeight - props.bottomInset - position.y
  lowered.value = minVisible < full && visible < full - .5
    ? { full, visible: Math.max(minVisible, visible), atLimit: visible <= minVisible + .5 } : null
}

function endDrag(event?: PointerEvent) {
  if (!dragState || (event && event.pointerId !== dragState.pointerId)) return
  dragState = null
  updateRelativePosition()
  if (props.mobileSlide) emit('slide-end', lowered.value?.visible)
  document.body.classList.remove('geo-panel-resizing')
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
  window.removeEventListener('pointermove', moveDrag)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
}

function startResize(event: PointerEvent, heightOnly = false) {
  if (!event.isPrimary || event.button !== 0 || dragState || resizeState) return
  const rect = cardRef.value?.getBoundingClientRect()
  if (!rect || !cardRef.value) return
  const limit = getComputedStyle(cardRef.value).maxWidth
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  resizeEdge.value = resizeFromRight.value
  // 先锁住实测尺寸，避免拉宽时正文重排或课件解除初始高度限制导致纵向跳变。
  const priorHeight = size.height
  if (!heightOnly) size.width = rect.width
  // 下拖过的面板仍保留展开高度，轻触蓝条不应覆盖它。
  if (!lowered.value) size.height = rect.height
  resizeState = {
    pointerId: event.pointerId,
    mobile: isMobilePanel() || heightOnly,
    heightOnly,
    priorHeight,
    y: position.y,
    widthLimit: limit.endsWith('px') ? Number.parseFloat(limit) : Infinity,
    startX: event.clientX,
    startY: event.clientY,
    x: position.x,
    width: rect.width,
    height: rect.height,
    fromRight: resizeFromRight.value,
  }
  resizing.value = true
  document.body.classList.add('geo-panel-resizing')
  document.body.style.cursor = heightOnly ? 'ns-resize' : resizeState.fromRight ? 'nwse-resize' : 'nesw-resize'
  document.body.style.userSelect = 'none'
  window.addEventListener('pointermove', moveResize)
  window.addEventListener('pointerup', endResize)
  window.addEventListener('pointercancel', endResize)
}

function moveResize(event: PointerEvent) {
  if (!resizeState || resizeState.pointerId !== event.pointerId) return
  const minimum = getMinimumSize()
  const { mobile, fromRight, width, height, x, y, startX, startY, widthLimit, heightOnly } = resizeState
  const dx = (event.clientX - startX) * (fromRight ? 1 : -1)
  const dy = event.clientY - startY
  if (lowered.value) {
    if (!dy) return
    // 从当前可见高度开始调整，解除下拖时的高度上限。
    lowered.value = null
    emit('slide-end', undefined)
  }
  // 手机 max-height 只决定初始占屏比例。触及宽度边界后仍独立处理纵向位移。
  if (dy || manualHeight.value || !mobile) {
    manualHeight.value = mobile
    const minHeight = mobile ? Math.min(height, minimum.height, 112) : minimum.height
    // 首次打开时面板下沿已经贴着时间轴。允许向下拉高时将上沿相应上移。
    const bottom = window.innerHeight - props.bottomInset
    const maxHeight = Math.max(minHeight, bottom - (mobile ? 62 : y))
    size.height = Math.max(minHeight, Math.min(height + dy, maxHeight))
    if (mobile) position.y = Math.max(62, Math.min(y, bottom - size.height))
  }
  if (heightOnly) return
  const minWidth = mobile ? Math.min(minimum.width, width) : minimum.width
  const available = fromRight ? window.innerWidth - x - 10 : x + width - 10
  size.width = Math.max(minWidth, Math.min(width + dx, available, widthLimit))
  position.x = fromRight ? x : x + width - size.width
}

function endResize(event?: PointerEvent) {
  if (!resizeState || (event && event.pointerId !== resizeState.pointerId)) return
  if (resizeState.mobile && !manualHeight.value) size.height = resizeState.priorHeight
  resizeState = null
  resizing.value = false
  updateRelativePosition()
  document.body.classList.remove('geo-panel-resizing')
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
  window.removeEventListener('pointermove', moveResize)
  window.removeEventListener('pointerup', endResize)
  window.removeEventListener('pointercancel', endResize)
}

let portrait = false
onMounted(() => {
  portrait = window.innerHeight >= window.innerWidth
  nextTick(() => {
    setInitialPosition()
    bringToFront()
  })
  window.addEventListener('resize', handleViewportResize)
})

function handleViewportResize() {
  if (dragState) endDrag()
  if (resizeState) endResize()
  resizeEdge.value = undefined
  const nextPortrait = window.innerHeight >= window.innerWidth
  if (manualHeight.value && (portrait !== nextPortrait || !isMobilePanel())) {
    manualHeight.value = false
    size.height = 0
  }
  portrait = nextPortrait
  lowered.value = null
  nextTick(applyRelativePosition)
}

watch(() => props.bottomInset, handleViewportResize)

watch(collapsed, (isCollapsed, wasCollapsed) => {
  lowered.value = null
  nextTick(() => {
    const currentY = position.y
    const { width, height } = getCardSize()
    const bounds = getPositionBounds(width, height)
    position.x = bounds.minX + (bounds.maxX - bounds.minX) * relativePosition.x
    position.y = Math.max(bounds.minY, Math.min(currentY, bounds.maxY))
    updateRelativePosition()
    if (wasCollapsed && !isCollapsed) bringToFront()
  })
})

onUnmounted(() => {
  if (dragState) endDrag()
  if (resizeState) endResize()
  window.removeEventListener('resize', handleViewportResize)
  window.removeEventListener('pointermove', moveDrag)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  window.removeEventListener('pointermove', moveResize)
  window.removeEventListener('pointerup', endResize)
  window.removeEventListener('pointercancel', endResize)
})
</script>

<style scoped>
/* Vue scoped 会额外添加属性选择器。用 :where 包住默认类，让课件主题
   在 Astro 拆包后仍能覆盖默认值。按钮保留父元素以优先于页面的 button 重置。 */
section:where(.floating-feature-card) {
  --feature-bg: linear-gradient(145deg, rgba(3, 14, 27, 0.91), rgba(5, 23, 38, 0.76));
  --feature-head-bg: linear-gradient(90deg, rgba(5, 41, 64, 0.72), rgba(4, 23, 39, 0.28));
  --feature-border: rgba(82, 206, 255, 0.28);
  --feature-divider: rgba(95, 210, 255, 0.15);
  --feature-title: #62d6ff;
  --feature-text: rgba(238, 249, 255, 0.92);
  --feature-muted: rgba(181, 220, 238, 0.58);
  --feature-button-bg: rgba(21, 88, 118, 0.24);
  --feature-button-border: rgba(99, 212, 255, 0.24);
  position: fixed;
  z-index: 44;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  overflow: hidden;
  color: var(--feature-text);
  pointer-events: auto;
  border: 1px solid var(--feature-border);
  border-radius: 14px;
  background: var(--feature-bg);
  box-shadow: 0 20px 52px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(64, 181, 232, 0.05) inset;
  backdrop-filter: blur(18px) saturate(135%);
  -webkit-backdrop-filter: blur(18px) saturate(135%);
  touch-action: none;
}

.floating-feature-card.resizing {
  transition: none !important;
}

section:where(.floating-feature-card.theme-light) {
  --feature-bg: linear-gradient(145deg, rgba(248, 253, 255, 0.93), rgba(229, 243, 249, 0.84));
  --feature-head-bg: linear-gradient(90deg, rgba(216, 240, 249, 0.92), rgba(244, 250, 253, 0.72));
  --feature-border: rgba(33, 133, 174, 0.30);
  --feature-divider: rgba(34, 131, 168, 0.18);
  --feature-title: #087aa5;
  --feature-text: #173b52;
  --feature-muted: rgba(47, 91, 113, 0.68);
  --feature-button-bg: rgba(47, 151, 189, 0.10);
  --feature-button-border: rgba(26, 132, 173, 0.28);
  box-shadow: 0 18px 42px rgba(44, 86, 112, 0.18), 0 1px 0 rgba(255, 255, 255, 0.95) inset;
}

section:where(.variant-data) {
  width: clamp(310px, 18vw, 420px);
}

section:where(.variant-control) {
  width: clamp(320px, 20vw, 410px);
  height: min(720px, calc(100vh - 88px));
}

section:where(.variant-track) {
  width: min(clamp(460px, 26vw, 600px), calc(100vw - 28px));
}

header:where(.feature-card-head) {
  min-height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 13px;
  border-bottom: 1px solid var(--feature-divider);
  background: var(--feature-head-bg);
  user-select: none;
}

.feature-card-head.draggable {
  cursor: grab;
}

.feature-card-head.draggable:active {
  cursor: grabbing;
}

.feature-card-title {
  display: grid;
  gap: 4px;
  min-width: 0;
}

div:where(.feature-card-title-line) {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}

span:where(.feature-card-title-label) {
  display: block;
  min-width: 0;
  overflow: hidden;
  color: var(--feature-title);
  font-size: clamp(13px, 0.65vw, 18px);
  font-weight: 800;
  letter-spacing: 0.08em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:where(.feature-card-title) > strong {
  color: var(--feature-text);
  font-size: clamp(12px, 0.56vw, 15px);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

div:where(.feature-card-actions) {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--feature-muted);
  font-size: clamp(10px, 0.46vw, 13px);
}

div:where(.feature-card-content) {
  min-width: 0;
  min-height: 0;
  padding-bottom: 34px;
  overflow: auto;
}

.drag-hint {
  padding: 4px 7px;
  border: 1px solid var(--feature-button-border);
  border-radius: 999px;
  color: var(--feature-muted);
  font-size: clamp(9px, 0.42vw, 11px);
  letter-spacing: 0.06em;
  background: var(--feature-button-bg);
}

header button:where(.collapse-btn) {
  display: grid;
  place-items: center;
  width: 27px;
  height: 27px;
  padding: 0;
  border: 1px solid var(--feature-button-border);
  border-radius: 8px;
  color: var(--feature-title);
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
  background: var(--feature-button-bg);
}

.feature-close-icon {
  width: 1em;
  height: 1em;
}

.feature-resize-handle {
  position: absolute;
  touch-action: none;
  left: 7px;
  bottom: 7px;
  z-index: 20;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--feature-button-border);
  border-radius: 9px;
  cursor: nesw-resize;
  background: color-mix(in srgb, var(--feature-button-bg) 82%, transparent);
  box-shadow: 0 5px 15px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.12);
}

.feature-resize-handle::before,
.feature-resize-handle::after,
.feature-resize-handle i {
  content: '';
  position: absolute;
  left: 6px;
  bottom: 6px;
  border-left: 2px solid var(--feature-title);
  border-bottom: 2px solid var(--feature-title);
  border-bottom-left-radius: 3px;
  opacity: 0.86;
}

.feature-resize-handle::before {
  width: 14px;
  height: 14px;
}

.feature-resize-handle::after {
  width: 9px;
  height: 9px;
}

.feature-resize-handle i {
  width: 4px;
  height: 4px;
}

.feature-resize-handle:hover {
  border-color: var(--feature-title);
  filter: drop-shadow(0 0 7px color-mix(in srgb, var(--feature-title) 45%, transparent));
}

/* 底边独占一行，颜色与各课主题解耦，触摸和鼠标都可直接调整高度。 */
.floating-feature-card > .feature-height-grip {
  display: grid;
  place-items: center;
  height: 20px;
  flex: none;
  touch-action: none;
  cursor: ns-resize;
  user-select: none;
}
.feature-height-grip::before {
  content: '';
  width: 46px;
  height: 4px;
  border-radius: 4px;
  background: #368ace;
}
.feature-height-grip:is(:hover, :active)::before { background: #1475bf }

@media (max-width: 640px), (max-width: 940px) and (max-height: 540px) {
  .feature-height-grip + .feature-resize-handle::after {
    content: '';
    position: absolute;
    inset: -8px -12px -10px;
  }
}

.floating-feature-card.resize-from-right .feature-resize-handle {
  right: 7px;
  left: auto;
  cursor: nwse-resize;
}

.floating-feature-card.resize-from-right .feature-resize-handle::before,
.floating-feature-card.resize-from-right .feature-resize-handle::after,
.floating-feature-card.resize-from-right .feature-resize-handle i {
  right: 6px;
  left: auto;
  border-right: 2px solid var(--feature-title);
  border-bottom: 2px solid var(--feature-title);
  border-left: 0;
  border-bottom-right-radius: 3px;
  border-bottom-left-radius: 0;
}

.collapsed header:where(.feature-card-head) {
  min-height: 48px;
  padding: 8px 10px;
  border-bottom-color: transparent;
}

.collapsed .feature-card-title strong {
  display: none;
}

.collapsed .feature-card-title {
  flex: 1 1 auto;
  overflow: hidden;
}

section.collapsed:where(.variant-data) {
  width: 158px;
}

section.collapsed:where(.variant-control) {
  width: 178px;
  height: auto;
}

section.collapsed:where(.variant-track) {
  width: 224px;
}

@media (min-width: 1800px) and (min-height: 900px) {
  header:where(.feature-card-head) {
    min-height: 66px;
    padding: 12px 16px;
  }

  header button:where(.collapse-btn) {
    width: 32px;
    height: 32px;
    font-size: 20px;
  }

  section.collapsed:where(.variant-data) {
    width: 188px;
  }

  section.collapsed:where(.variant-control) {
    width: 208px;
  }

  section.collapsed:where(.variant-track) {
    width: 268px;
  }
}

@media (max-width: 1100px) {
  section:where(.variant-data) {
    width: 292px;
  }

  section:where(.variant-control) {
    width: min(320px, calc(100vw - 22px));
  }

  section:where(.variant-track) {
    width: min(460px, calc(100vw - 22px));
  }

  section.collapsed:where(.variant-data) {
    width: 158px;
  }

  section.collapsed:where(.variant-control) {
    width: 178px;
  }

  section.collapsed:where(.variant-track) {
    width: 224px;
  }
}
</style>
