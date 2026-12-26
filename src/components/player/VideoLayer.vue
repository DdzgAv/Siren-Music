<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatDuration } from '@/utils/format'
import { useRoute } from 'vue-router'
import { needsCorrection, resolveVideoTime } from '@/core/player/video'
import { usePlayerStore } from '@/stores/player'
import { useVideoStore } from '@/stores/video'

const route = useRoute()
const player = usePlayerStore()
const video = useVideoStore()
const videoEl = ref<HTMLVideoElement | null>(null)

const dragging = ref(false)
const duration = computed(() => player.duration || player.current?.duration || 0)
const trackId = computed(() => player.current?.id ?? '')
const binding = computed(() => (trackId.value ? video.getBinding(trackId.value) : undefined))
const url = computed(() => (trackId.value ? video.urlFor(trackId.value) : undefined))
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
  if (trackId.value) video.setEnabled(trackId.value, false)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !visible.value) return
  event.stopPropagation()
  closeVideo()
}

function onSeek(event: Event) {
  player.seek((event.target as HTMLInputElement).valueAsNumber)
  if (videoEl.value && resolution.value.active) {
    videoEl.value.currentTime = resolution.value.videoTime
  }
}

watch(visible, (shown) => {
  if (!shown) videoEl.value?.pause()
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
        <video ref="videoEl" :src="url" muted playsinline preload="auto"></video>
      </button>
      <div class="video-hud">
        <button
          type="button"
          class="hud-exit"
          aria-label="退出视频模式"
          title="退出视频模式"
          @keydown.space.stop
          @click="closeVideo"
        >
          <span aria-hidden="true">×</span>
        </button>
        <div class="hud-cover">
          <img v-if="player.current?.coverUrl" :src="player.current.coverUrl" alt="" />
          <span v-else aria-hidden="true">NO COVER</span>
        </div>
        <div class="hud-info">
          <p class="hud-title">{{ player.current?.title }}</p>
          <div class="hud-line">
            <input
              aria-label="歌曲和视频进度"
              type="range"
              class="hud-track"
              min="0"
              :max="duration"
              step="0.01"
              :value="player.progress"
              :aria-valuetext="formatDuration(player.progress)"
              @pointerdown="dragging = true"
              @pointerup="dragging = false"
              @pointercancel="dragging = false"
              @lostpointercapture="dragging = false"
              @input="onSeek"
            />
            <span class="hud-time">{{ formatDuration(player.progress) }}</span>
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

.video-surface,
.hud-exit {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.hud-exit {
  z-index: 1;
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
  padding: 7px 12px;
  color: inherit;
  font-size: 20px;
  line-height: 1;
}

.video-layer video {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.video-hud {
  position: absolute;
  top: 28px;
  left: 28px;
  display: flex;
  align-items: center;
  gap: 14px;
  width: min(372px, calc(100vw - 56px));
  padding: 12px 14px 12px 12px;
  background: rgb(255 255 255 / 85%);
  box-shadow: 0 10px 30px rgb(0 0 0 / 12%);
  color: #0a0a0a;
  -webkit-backdrop-filter: blur(28px) saturate(1.4) brightness(1.28);
  backdrop-filter: blur(28px) saturate(1.4) brightness(1.28);
}

.hud-cover {
  display: grid;
  place-items: center;
  width: 68px;
  height: 68px;
  flex: 0 0 auto;
  border: 1px solid rgb(255 255 255 / 58%);
  background: rgb(255 255 255 / 28%);
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 7px;
  color: rgb(10 10 10 / 55%);
  text-align: center;
}

.hud-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.hud-info {
  min-width: 0;
  flex: 1;
}

.hud-title {
  margin: 0 20px 0 0;
  overflow: hidden;
  color: #0a0a0a;
  font-family: var(--font-sans);
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.hud-line {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}

.hud-track {
  position: relative;
  z-index: 2;
  flex: 1;
  min-width: 0;
  height: 20px;
  margin: 0;
  cursor: pointer;
  accent-color: #0a0a0a;
  touch-action: none;
}

.hud-time {
  flex: 0 0 auto;
  color: #0a0a0a;
  font-family: var(--font-display);
  font-size: 12px;
  line-height: 1;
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
