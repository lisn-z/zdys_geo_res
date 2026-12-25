import { onMounted, onUnmounted, ref } from 'vue'

// 竖屏与矮横屏共用视角栏和时间轴的预留高度。变化时不改面板开合状态。
export function useMobilePanels() {
  const query = typeof window === 'undefined' ? undefined
    : window.matchMedia('(max-width: 640px), (max-width: 940px) and (max-height: 540px)')
  const mobile = ref(query?.matches ?? false)
  function update() { mobile.value = !!query?.matches }
  onMounted(() => query?.addEventListener('change', update))
  onUnmounted(() => query?.removeEventListener('change', update))
  return mobile
}
