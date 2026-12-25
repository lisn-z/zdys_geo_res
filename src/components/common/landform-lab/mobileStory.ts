import type { ObjectDirective } from 'vue'
import './mobileStory.css'

const grips = 'h2,h3,.ws-over,.l-eyebrow,.d-eyebrow,.m-eyebrow,[data-story-grip]'
const dispose = new WeakMap<HTMLElement, () => void>()

// 描述卡的正文仍能滚动。用标题移动卡片，按钮、图表、滑轨保留原本的操作。
export const vMobileStory: ObjectDirective<HTMLElement> = {
  mounted(el) {
    el.dataset.mobileStory = ''
    const media = matchMedia('(max-width: 640px), (max-width: 940px) and (max-height: 540px)')
    let drag: { id: number; x: number; y: number } | undefined
    let dx = 0, dy = 0
    function move(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return
      const r = el.getBoundingClientRect()
      const x = Math.max(8, Math.min(e.clientX - drag.x, innerWidth - r.width - 8))
      const y = Math.max(60, Math.min(e.clientY - drag.y, innerHeight - r.height - 110))
      dx += x - r.left
      dy += y - r.top
      el.style.translate = `${dx}px ${dy}px`
    }
    function start(e: PointerEvent) {
      if (!media.matches || !e.isPrimary || e.button !== 0 || drag) return
      const target = e.target
      if (!(target instanceof Element) || target.closest('a,button,input,select,canvas,svg,summary')) return
      if (e.pointerType !== 'mouse' && !target.closest(grips)) return
      const r = el.getBoundingClientRect()
      drag = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top }
      el.setPointerCapture(e.pointerId)
      e.preventDefault()
    }
    function end() { drag = undefined }
    function reset() {
      end()
      dx = dy = 0
      el.style.removeProperty('translate')
    }
    el.addEventListener('pointerdown', start)
    el.addEventListener('pointermove', move)
    el.addEventListener('lostpointercapture', end)
    window.addEventListener('resize', reset)
    dispose.set(el, () => {
      el.removeEventListener('pointerdown', start)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('lostpointercapture', end)
      window.removeEventListener('resize', reset)
    })
  },
  unmounted(el) {
    dispose.get(el)?.()
    dispose.delete(el)
  },
}
