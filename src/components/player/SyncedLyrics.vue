<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { findActiveLine } from '@/core/lyrics/parse'
import { usePlayerStore } from '@/stores/player'

defineProps<{ practice?: boolean }>()
const player = usePlayerStore()
const scroller = ref<HTMLElement>()
const index = computed(() => findActiveLine(player.lyrics, player.progress))
let observer: ResizeObserver | undefined

function centerLine(smooth = false) {
  const container = scroller.value
  if (!container) return
  const line = container.querySelector<HTMLElement>('.is-active')
  // 只滚动歌词，窄屏时保留页面和设置面板的滚动位置。
  const top = line ? line.offsetTop + (line.offsetHeight - container.clientHeight) / 2 : 0
  container.scrollTo?.({
    top,
    behavior:
      smooth && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'smooth'
        : 'auto',
  })
}

watch(
  [index, () => player.lyrics],
  ([, lyrics], [, previous]) => {
    centerLine(lyrics === previous && !player.seeking)
  },
  { flush: 'post' },
)

onMounted(() => {
  centerLine()
  if (scroller.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => centerLine())
    observer.observe(scroller.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div
    ref="scroller"
    class="ly-scroller"
    :class="{ practice, seeking: player.seeking }"
    aria-label="同步歌词"
  >
    <button
      v-for="(line, i) in player.lyrics"
      :key="`${line.time}-${i}`"
      type="button"
      class="line"
      :class="{ 'is-active': i === index }"
      :aria-current="i === index ? 'true' : undefined"
      :tabindex="i === Math.max(index, 0) ? 0 : -1"
      @keydown.space.stop
      @click="player.seek(line.time)"
    >
      {{ line.text }}
    </button>
  </div>
</template>

<style scoped>
.ly-scroller {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding-right: 12px;
  scrollbar-width: thin;
  scrollbar-color: var(--line) transparent;
}
.ly-scroller::after,
.practice::before {
  content: '';
  display: block;
  height: 50%;
}
.line {
  display: block;
  width: 100%;
  text-align: left;
  margin: 2px 0;
  padding: 10px 14px;
  color: var(--muted);
  font-size: 20px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.line:hover {
  color: var(--ink);
}
.line.is-active {
  background: var(--ink);
  color: var(--bg);
  font-weight: 700;
}
.practice {
  mask-image: linear-gradient(transparent, black 9%, black 91%, transparent);
  scrollbar-width: none;
  padding: 0;
}
.practice .line {
  font-size: clamp(18px, 1.65vw, 26px);
}
.practice .is-active {
  font-size: clamp(22px, 2.15vw, 36px);
}
@media (prefers-reduced-motion: no-preference) {
  .ly-scroller:not(.seeking) .line {
    transition:
      color 0.18s,
      background-color 0.18s;
  }
}
@media (max-width: 900px) {
  .line {
    font-size: 17px;
    padding: 7px 10px;
  }
}
</style>
