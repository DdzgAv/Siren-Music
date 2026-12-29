import { computed, nextTick, ref, useTemplateRef, watch, type Ref } from 'vue'
import type { Track } from '@/core/source/types'

const LIMIT = 100
const BUFFER = 6

export function useTrackWindow(
  props: { tracks: Track[]; local?: boolean },
  dragging: Ref<number>,
  removing: Ref<number>,
) {
  const list = useTemplateRef<HTMLElement>('list')
  const enabled = computed(() => props.local && props.tracks.length > LIMIT)
  const height = ref(56)
  const start = ref(0)
  const count = ref(24)
  const focused = ref(-1)
  const pendingFocus = ref(-1)
  const style = computed(() =>
    enabled.value
      ? {
          height: props.tracks.length * height.value + 'px',
          position: 'relative' as const,
          overflowAnchor: 'none' as const,
        }
      : undefined,
  )

  const items = computed(() => {
    if (!enabled.value)
      return props.tracks.map((track, index) => ({ track, index, top: undefined }))
    const length = props.tracks.length
    const first = Math.min(start.value, Math.max(0, length - count.value))
    const indices = Array.from({ length: Math.min(length, count.value) }, (_, i) => first + i)
    // 键盘焦点和指针捕获必须留在原节点上，即使滚动到了窗口外。
    for (const index of [focused.value, pendingFocus.value, dragging.value, removing.value]) {
      if (index >= 0 && index < length && !indices.includes(index)) indices.push(index)
    }
    return indices
      .sort((a, b) => a - b)
      .map((index) => ({
        index,
        track: props.tracks[index],
        top: index * height.value + 'px',
      }))
  })

  watch(
    [list, enabled],
    ([element, active], _, cleanup) => {
      if (!element || !active) return
      const detail = element.closest<HTMLElement>('.detail')
      const header = detail?.querySelector('header')
      let scroller: HTMLElement | null = null
      function update() {
        if (!element) return
        const offset =
          (scroller?.getBoundingClientRect().top ?? 0) - element.getBoundingClientRect().top
        const viewport = scroller?.clientHeight || window.innerHeight
        start.value = Math.max(0, Math.floor(offset / height.value) - BUFFER)
        count.value = Math.ceil(viewport / height.value) + 1 + BUFFER * 2
      }
      function measure() {
        if (!element) return
        scroller = detail && getComputedStyle(detail).overflowY === 'auto' ? detail : null
        const row = element.querySelector('.row')
        // 过渡动画会缩放整个面板，读取布局高度以免误差随行数累积。
        if (row) height.value = parseFloat(getComputedStyle(row).height) || height.value
        update()
      }
      const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
      if (detail) observer?.observe(detail)
      if (header) observer?.observe(header)
      window.addEventListener('resize', measure)
      window.addEventListener('scroll', update, { passive: true })
      detail?.addEventListener('scroll', update, { passive: true })
      measure()
      cleanup(() => {
        observer?.disconnect()
        window.removeEventListener('resize', measure)
        window.removeEventListener('scroll', update)
        detail?.removeEventListener('scroll', update)
      })
    },
    { flush: 'post' },
  )

  async function navigate(event: KeyboardEvent, index: number) {
    if (!enabled.value || event.altKey || event.ctrlKey || event.metaKey) return
    const last = props.tracks.length - 1
    const targets: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: last,
      Tab: index + (event.shiftKey ? -1 : 1),
    }
    const next = targets[event.key]
    if (next === undefined || next < 0 || next > last) return
    event.preventDefault()
    pendingFocus.value = next
    await nextTick()
    const target = list.value?.querySelector<HTMLElement>(`[data-index="${next}"]`)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'nearest' })
    pendingFocus.value = -1
  }
  return { items, style, focused, navigate }
}
