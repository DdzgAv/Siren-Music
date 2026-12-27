<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatDuration } from '@/utils/format'
import { useRoute } from 'vue-router'
import { activeSegment, needsCorrection, resolveVideoTime } from '@/core/player/video'
import { usePlayerStore } from '@/stores/player'
import { useVideoStore } from '@/stores/video'

const route = useRoute()
const player = usePlayerStore()
const video = useVideoStore()
const videoEl = ref<HTMLVideoElement | null>(null)

const dragging = ref(false)
const trackId = computed(() => player.current?.id ?? '')
const binding = computed(() => (trackId.value ? video.getBinding(trackId.value) : undefined))
const url = computed(() => (trackId.value ? video.urlFor(trackId.value) : undefined))
const segment = computed(() => activeSegment(binding.value?.segments ?? [], player.progress))
const start = computed(() => segment.value?.start ?? 0)
const end = computed(() => Math.min(segment.value?.end ?? 0, player.duration || Infinity))
const fill = computed(() => {
  const length = end.value - start.value
  return length > 0 ? ((player.progress - start.value) / length) * 100 + '%' : '0%'
})
const resolution = computed(() =>
  binding.value
    ? resolveVideoTime(binding.value.segments, player.progress)
    : { active: false, videoTime: 0 },
)
const visible = computed(() =>
  Boolean(
    route.name !== 'karaoke' &&
    binding.value?.enabled &&
    url.value &&
    (resolution.value.active || dragging.value),
  ),
)

let raf = 0
let lastTick = 0

function tick(now: number) {
  raf = requestAnimationFrame(tick)
  if (document.hidden || !visible.value || now - lastTick < 80) return
  lastTick = now

  const element = videoEl.value
  if (!element) return

  const target = resolution.value.videoTime
  if (needsCorrection(element.currentTime, target)) element.currentTime = target

  if (player.isPlaying && resolution.value.active) {
    if (element.paused) void element.play().catch(() => {})
  } else if (!element.paused) {
    element.pause()
  }
}

function onVisibility() {
  if (document.hidden) videoEl.value?.pause()
}

function closeVideo() {
  dragging.value = false
  if (trackId.value) video.setEnabled(trackId.value, false)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !visible.value) return
  event.stopPropagation()
  closeVideo()
}

function onSeek(event: Event) {
  const target = (event.target as HTMLInputElement).valueAsNumber
  // 片段右端是开区间。点到尽头时停在最后一帧，避免误触发自然结束。
  const last = Math.max(start.value, end.value - 0.1)
  if (target >= last && player.isPlaying) void player.toggle()
  player.seek(Math.max(start.value, Math.min(target, last)))
  if (videoEl.value && resolution.value.active) {
    videoEl.value.currentTime = resolution.value.videoTime
  }
}

watch([visible, trackId], ([shown, id], [wasShown, previousId]) => {
  if (shown || !wasShown) return
  videoEl.value?.pause()
  // 片段之间的空档仍需保留视频，最后一段结束后避免重播时自动进入。
  if (
    id === previousId &&
    url.value &&
    binding.value?.segments.every((segment) => player.progress >= segment.end)
  ) {
    closeVideo()
  }
})
watch(trackId, () => {
  dragging.value = false
})
onMounted(() => {
  raf = requestAnimationFrame(tick)
  document.addEventListener('visibilitychange', onVisibility)
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  document.removeEventListener('visibilitychange', onVisibility)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Transition name="video">
    <section v-if="visible" class="video-layer">
      <button
        class="video-surface"
        type="button"
        :aria-label="player.isPlaying ? '暂停视频' : '继续播放视频'"
        @keydown.space.stop
        @click="player.toggle()"
      >
        <video v-if="url" ref="videoEl" :src="url" muted playsinline preload="auto"></video>
      </button>
      <div class="video-hud">
        <button
          class="hud-cover hud-exit"
          type="button"
          aria-label="双击歌曲封面退出曲绘"
          title="双击封面退出曲绘"
          @keydown.space.prevent
          @keydown.enter.prevent="closeVideo"
          @dblclick.stop="closeVideo"
        >
          <img
            v-if="player.current?.coverUrl"
            :src="player.current.coverUrl"
            alt=""
            draggable="false"
          />
          <svg v-else viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="16" cy="16" r="13" />
            <circle cx="16" cy="16" r="4" />
          </svg>
        </button>
        <div class="hud-info">
          <p class="hud-title">{{ player.current?.title }}</p>
          <div class="hud-line">
            <input
              aria-label="歌曲和视频进度"
              type="range"
              class="hud-track"
              :min="start"
              :max="end"
              step="0.01"
              :value="player.progress"
              :style="{ '--fill': fill }"
              :aria-valuetext="formatDuration(player.progress)"
              @pointerdown="dragging = true"
              @pointerup="dragging = false"
              @pointercancel="dragging = false"
              @lostpointercapture="dragging = false"
              @input="onSeek"
            />
            <span class="hud-time">{{ formatDuration(player.progress).padStart(5, '0') }}</span>
          </div>
        </div>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.video-layer {
  position: fixed;
  inset: 0;
  z-index: 45;
  overflow: hidden;
  background: #000;
}
.video-surface {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.video-surface video {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.video-hud {
  position: absolute;
  top: clamp(12px, 2.5vh, 28px);
  left: clamp(12px, 2.6vw, 40px);
  display: flex;
  align-items: center;
  gap: 10px;
  width: min(clamp(310px, 23vw, 380px), calc(100vw - 24px));
  padding: 10px 16px 10px 10px;
  /* 收窄画面明暗范围，给亮部留出层次，也让暗部的黑字可读。 */
  --glass: blur(18px) saturate(1.15) contrast(0.74) brightness(0.9);
  background: linear-gradient(115deg, rgb(242 246 250 / 60%), rgb(210 219 228 / 53%));
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 50%),
    inset 0 0 0 1px rgb(255 255 255 / 18%),
    0 0 0 1px rgb(15 22 32 / 10%),
    0 8px 24px rgb(15 22 32 / 12%);
  color: #0a0a0a;
  -webkit-backdrop-filter: var(--glass);
  backdrop-filter: var(--glass);
  user-select: none;
}
.hud-cover {
  flex: none;
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  touch-action: manipulation;
  background: rgb(255 255 255 / 28%);
}
.hud-cover img {
  width: 58px;
  height: 58px;
  object-fit: cover;
  pointer-events: none;
}
.hud-cover svg {
  width: 65%;
  pointer-events: none;
}
.hud-info {
  flex: 1;
  min-width: 0;
}
.hud-title {
  margin: 4px 0 0;
  overflow: hidden;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.3;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.hud-line {
  display: flex;
  align-items: center;
  gap: 8px;
}
.hud-track {
  flex: 1;
  min-width: 0;
  width: 100%;
  height: 24px;
  padding: 0;
  margin: 0;
  cursor: pointer;
  touch-action: none;
  appearance: none;
  background: transparent;
  --rail: linear-gradient(to right, currentColor var(--fill), transparent var(--fill));
}
.hud-track::-webkit-slider-runnable-track {
  box-sizing: border-box;
  height: 6px;
  border: 1px solid rgb(10 10 10 / 54%);
  background: var(--rail);
}
.hud-track::-moz-range-track {
  box-sizing: border-box;
  height: 6px;
  border: 1px solid rgb(10 10 10 / 54%);
  background: var(--rail);
}
.hud-track::-webkit-slider-thumb {
  appearance: none;
  width: 1px;
  height: 4px;
  background: currentColor;
}
.hud-track::-moz-range-thumb {
  width: 1px;
  height: 6px;
  border: 0;
  background: currentColor;
}
.hud-time {
  font: 600 13px/1 var(--font-display);
  font-variant-numeric: tabular-nums;
}
.video-enter-active,
.video-leave-active {
  transition: opacity 0.2s ease;
}
.video-enter-from,
.video-leave-to {
  opacity: 0;
}
</style>
