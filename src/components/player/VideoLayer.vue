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
const fullBleed = computed(() => Boolean(route.meta.immersive))
const visible = computed(() =>
  Boolean(binding.value?.enabled && url.value && resolution.value.active),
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

onMounted(() => {
  raf = requestAnimationFrame(tick)
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <Transition name="video">
    <section v-if="visible" class="video-layer" :class="{ 'is-full': fullBleed }">
      <video ref="videoEl" :src="url" muted playsinline preload="auto"></video>
      <div class="video-bar">
        <span class="video-label">MUSIC VIDEO</span>
        <span class="video-name">{{ binding?.fileName }}</span>
        <button class="video-close" type="button" @click="closeVideo">关闭视频</button>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.video-layer {
  position: fixed;
  top: 76px;
  right: 0;
  bottom: 116px;
  left: 0;
  z-index: 18;
  background: #000;
}

.video-layer.is-full {
  top: 0;
  bottom: 0;
}

.video-layer video {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.video-bar {
  position: absolute;
  right: 16px;
  bottom: 12px;
  left: 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  color: #fff;
}

.video-label {
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.18em;
  opacity: 0.7;
}

.video-name {
  flex: 1;
  overflow: hidden;
  font-size: 11px;
  white-space: nowrap;
  text-overflow: ellipsis;
  opacity: 0.85;
}

.video-close {
  padding: 4px 10px;
  border: 1px solid rgb(255 255 255 / 60%);
  color: #fff;
  font-size: 11px;
}

.video-close:hover {
  background: #fff;
  color: #000;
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
