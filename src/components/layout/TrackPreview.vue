<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { nextCursor } from '@/core/player/queue'
import { usePlayerStore } from '@/stores/player'

const player = usePlayerStore()
const upcoming = computed(() => {
  const cursor = nextCursor(player.cursor, player.order.length, player.mode)
  return player.queue[player.order[cursor]]
})
const preview = ref(false)
const label = computed(() =>
  preview.value ? '下一首' : player.isPlaying ? '正在播放' : '当前歌曲',
)
const title = computed(() => (preview.value ? upcoming.value : player.current)?.title ?? '')
const viewport = useTemplateRef<HTMLElement>('viewport')
const text = useTemplateRef<HTMLElement>('text')
const distance = ref(0)
const duration = computed(() => Math.max(3000, distance.value * 32))
let timer: ReturnType<typeof setTimeout> | undefined
let observer: ResizeObserver | undefined

function schedule() {
  clearTimeout(timer)
  distance.value = Math.max(0, (text.value?.scrollWidth ?? 0) - (viewport.value?.clientWidth ?? 0))
  if (!player.current || !upcoming.value || player.current.id === upcoming.value.id) return
  timer = setTimeout(() => {
    preview.value = !preview.value
  }, duration.value + 2000)
}

watch(
  [() => player.current?.id, () => player.cursor, () => upcoming.value?.id, () => player.mode],
  () => {
    preview.value = false
  },
  { flush: 'sync' },
)
watch(
  [
    title,
    preview,
    () => player.current?.id,
    () => upcoming.value?.id,
    () => player.mode,
    () => player.cursor,
  ],
  schedule,
  { flush: 'post' },
)
onMounted(() => {
  schedule()
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(schedule)
  if (viewport.value) observer.observe(viewport.value)
  if (text.value) observer.observe(text.value)
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  observer?.disconnect()
})
</script>

<template>
  <div v-show="player.current" class="track-preview" :title="label + ' · ' + title">
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M2 8v4m4-8v12m4-15v18m4-14v10m4-8v6" />
    </svg>
    <span class="phase">{{ label }}</span>
    <div ref="viewport" class="viewport">
      <span ref="text" class="track-text">
        <span
          :key="[player.cursor, preview, title].join(':')"
          :class="{ scrolling: distance > 0 }"
          :style="{ '--travel': -distance + 'px', '--duration': duration + 'ms' }"
          >{{ title }}</span
        >
      </span>
    </div>
  </div>
</template>

<style scoped>
.track-preview {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 260px;
  height: 34px;
  white-space: nowrap;
}
svg {
  width: 16px;
  flex: none;
  stroke: currentColor;
  stroke-width: 1.5;
  fill: none;
}
.phase {
  font-size: 11px;
  color: var(--muted);
  width: 4em;
  flex: none;
}
.viewport {
  min-width: 0;
  overflow: hidden;
  flex: 1;
}
.track-text,
.track-text span {
  display: block;
  width: max-content;
}
@media (prefers-reduced-motion: no-preference) {
  .scrolling {
    animation: slide var(--duration) linear 1s both;
  }
  @keyframes slide {
    to {
      transform: translateX(var(--travel));
    }
  }
}
@media (max-width: 640px) {
  .track-preview {
    width: clamp(112px, 40vw, 206px);
    gap: 6px;
    font-size: 12px;
  }
  svg {
    display: none;
  }
}
</style>
