import { nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import type FloatingFeatureCard from '../FloatingFeatureCard.vue'

// 仅在跨过单栏断点时换位，给标题和场景留出空间。缩放不改开合状态，仍可手动拖动。
export function useGuidePosition(visible: Ref<boolean>, top: number, bottom: number,
  media?: string) {
  return useGuideLayout(visible, top, bottom, bottom, media).guideCard
}

// 单栏时，初始位置和拖动下限都要给「视角 + 播放」两行留出空间。
export function useGuideLayout(visible: Ref<boolean>, top: number, bottom: number, desktopInset: number,
  media = '(max-width: 640px) and (min-height: 540px)') {
  const guideCard = ref<InstanceType<typeof FloatingFeatureCard>>()
  const guideInset = ref(desktopInset)
  let narrow: MediaQueryList | undefined
  let pending = false
  function position() {
    guideInset.value = narrow?.matches ? bottom : desktopInset
    pending = !visible.value
    if (pending) return
    nextTick(() => {
      const card = guideCard.value
      const bounds = card?.getBounds()
      if (!bounds?.height) return
      const stacked = narrow?.matches
      card?.moveTo({ right: stacked ? 12 : 22, top: stacked ? innerHeight - bottom - bounds.height : top })
    })
  }
  watch(visible, shown => { if (shown && pending) position() })
  onMounted(() => {
    narrow = window.matchMedia(media)
    narrow.addEventListener('change', position)
    if (narrow.matches) position()
  })
  onUnmounted(() => narrow?.removeEventListener('change', position))
  return { guideCard, guideInset }
}
