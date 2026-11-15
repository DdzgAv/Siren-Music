<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { needsCorrection, resolveVideoTime } from '@/core/player/video'
import { usePlayerStore } from '@/stores/player'
import { useVideoStore } from '@/stores/video'

const route = useRoute()
const player = usePlayerStore()
const video = useVideoStore()
const videoEl = ref<HTMLVideoElement | null>(null)

const trackId = computed(() => player.current?.id ?? '')
const binding = computed(() => (trackId.value ? video.getBinding(trackId.value) : undefined))
const url = computed(() => (trackId.value ? video.urlFor(trackId.value) : undefined))
const resolution = computed(() =>
  binding.value ? resolveVideoTime(binding.value.segments, player.progress) : { active: false, videoTime: 0 },
)
const visible = computed(() =>
  Boolean(
    route.name !== 'karaoke' &&
      binding.value?.enabled &&
      url.value &&
      resolution.value.active,
  ),
)

let raf = 0
let lastTick = 0

function tick(now: number) {
  raf = requestAnimationFrame(tick)
  if (!visible.value || now - lastTick < 80) return
  lastTick = now

  const element = videoEl.value
  if (!element) return

  const target = resolution.value.videoTime
  if (needsCorrection(element.currentTime, target)) element.currentTime = target

  if (player.isPlaying) {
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
  if (event.key === 'Escape' && visible.value) closeVideo()
}

function formatTime(seconds: number): string {
  const value = Math.max(0, seconds)
  const min = Math.floor(value / 60)
  const sec = Math.floor(value % 60)
  return `${min}:${String(sec).padStart(2, '0')}`
}

const progressPercent = computed(() =>
  player.duration > 0 ? Math.min((player.progress / player.duration) * 100, 100) : 0,
)
const hudTitle = computed(() => player.current?.title ?? '')
const hudCover = computed(() => player.current?.coverUrl ?? '')
const hudTime = computed(() => formatTime(player.progress))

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
      <video ref="videoEl" :src="url" muted playsinline preload="auto"></video>
      <div class="video-hud">
        <div class="hud-cover">
          <img v-if="hudCover" :src="hudCover" alt="" />
          <span v-else aria-hidden="true">NO COVER</span>
        </div>
        <div class="hud-info">
          <p class="hud-title">{{ hudTitle }}</p>
          <div class="hud-line">
            <span class="hud-track">
              <span class="hud-fill" :style="{ width: `${progressPercent}%` }"></span>
            </span>
            <span class="hud-time">{{ hudTime }}</span>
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
  background: linear-gradient(135deg, rgb(255 255 255 / 28%), rgb(255 255 255 / 12%));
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
  margin: 0;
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
  display: block;
  flex: 1;
  height: 3px;
  background: rgb(10 10 10 / 24%);
}

.hud-fill {
  position: absolute;
  inset: 0 auto 0 0;
  display: block;
  background: #0a0a0a;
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
