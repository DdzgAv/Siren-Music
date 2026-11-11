<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { useVideoStore } from '@/stores/video'

const player = usePlayerStore()
const video = useVideoStore()

const fileInput = ref<HTMLInputElement | null>(null)
const videoDuration = ref(0)
const picking = ref(false)

const start = ref(0)
const videoEnd = ref(0)

const track = computed(() => player.current)
const trackId = computed(() => track.value?.id ?? '')
const url = computed(() => (trackId.value ? video.urlFor(trackId.value) : undefined))
const songDuration = computed(() => player.duration || track.value?.duration || 0)

watch(
  () => video.dialogOpen,
  (open) => {
    if (!open) return
    start.value = Number(player.progress.toFixed(1))
    videoEnd.value = 0
    videoDuration.value = 0
    if (url.value) loadDuration(url.value)
  },
)

function loadDuration(src: string) {
  const probe = document.createElement('video')
  probe.preload = 'metadata'
  probe.src = src
  probe.onloadedmetadata = () => {
    const duration = Number.isFinite(probe.duration) ? probe.duration : 0
    videoDuration.value = duration
    videoEnd.value = Math.min(30, duration)
    probe.removeAttribute('src')
    probe.load()
  }
  probe.load()
}

function pickFile() {
  if (!track.value || picking.value) return
  picking.value = true
  window.setTimeout(() => {
    fileInput.value?.click()
  }, 140)
  window.setTimeout(() => {
    picking.value = false
  }, 320)
}

function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file && track.value) {
    video.attachVideo(track.value.id, file)
    const src = video.urlFor(track.value.id)
    if (src) loadDuration(src)
  }
  input.value = ''
}

function addSegment() {
  if (!track.value || !videoDuration.value) return
  const from = Math.max(0, Number(start.value) || 0)
  const length = Math.max(1, Number(videoEnd.value) || 1)
  video.addSegment(track.value.id, {
    start: from,
    end: from + length,
    videoStart: 0,
  })
  video.closeDialog()
}

function formatTime(seconds: number): string {
  const value = Math.max(0, seconds)
  const min = Math.floor(value / 60)
  const sec = Math.floor(value % 60)
  return `${min}:${String(sec).padStart(2, '0')}`
}
</script>

<template>
  <Teleport to="body">
    <div v-if="video.dialogOpen" class="overlay" @click.self="video.closeDialog()">
      <section class="dialog" role="dialog" aria-modal="true">
        <header class="head">
          <div class="head-copy">
            <p class="label">添加视频</p>
            <h2 class="title">ADD VIDEO FOR {{ track?.title ?? '未在播放' }}</h2>
          </div>
          <button class="close" type="button" aria-label="关闭" @click="video.closeDialog()">×</button>
        </header>

        <div class="body">
          <button
            class="picker"
            :class="{ 'is-picking': picking }"
            type="button"
            :disabled="!track"
            aria-label="选择本地视频"
            @click="pickFile"
          ></button>

          <div class="axis-row">
            <span class="axis-label">视频插入点</span>
            <input
              v-model.number="start"
              class="slider"
              type="range"
              min="0"
              :max="songDuration || 0"
              step="0.1"
              aria-label="视频插入点"
            />
            <span class="axis-value">{{ formatTime(start) }}</span>
          </div>

          <div class="axis-row">
            <span class="axis-label">视频播放段</span>
            <input
              v-model.number="videoEnd"
              class="slider"
              type="range"
              min="0"
              :max="videoDuration || 0"
              step="0.1"
              aria-label="视频播放段"
            />
            <span class="axis-value">{{ formatTime(videoEnd) }}</span>
          </div>

          <button
            class="add"
            type="button"
            :disabled="!url || !videoDuration"
            @click="addSegment"
          >
            添加该时间段
          </button>
        </div>

        <input
          ref="fileInput"
          type="file"
          accept="video/mp4,video/webm,video/*"
          hidden
          @change="onFile"
        />
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgb(10 10 10 / 28%);
}

.dialog {
  width: min(660px, 100%);
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  border: 1px solid var(--line);
  background: #fff;
  color: var(--ink);
  font-family: 'Heiti SC', 'SimHei', '黑体', 'Microsoft YaHei', sans-serif;
  box-shadow: 0 24px 64px rgb(10 10 10 / 14%);
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 26px 28px 0;
}

.head-copy {
  min-width: 0;
}

.label {
  margin: 0;
  color: var(--ink);
  font-family: inherit;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0.01em;
}

.title {
  margin: 6px 0 0;
  overflow-wrap: anywhere;
  color: var(--ink);
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0.05em;
}

.close {
  flex: none;
  width: 30px;
  height: 30px;
  color: var(--ink);
  font-size: 24px;
  font-weight: 700;
  line-height: 1;
}

.body {
  padding: 22px 28px 28px;
}

.picker {
  display: block;
  width: 100%;
  aspect-ratio: 2.05 / 1;
  border: 1px solid #0a0a0a;
  background: #000;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.12s ease;
}

.picker:hover:not(:disabled) {
  box-shadow: inset 0 0 0 1px #0a0a0a;
}

.picker:focus-visible {
  outline: 1px solid var(--ink);
  outline-offset: 3px;
}

.picker.is-picking {
  box-shadow: inset 0 0 0 2px #fff;
  animation: picker-press 0.24s ease;
}

.picker:disabled {
  cursor: default;
}

@keyframes picker-press {
  0% {
    transform: scale(1);
  }

  45% {
    transform: scale(0.985);
    background: #1c1c1c;
  }

  100% {
    transform: scale(1);
  }
}

.axis-row {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr) 48px;
  align-items: center;
  gap: 14px;
  margin-top: 20px;
}

.axis-label {
  color: var(--ink);
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
}

.axis-value {
  color: var(--ink);
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  text-align: right;
}

.slider {
  width: 100%;
  height: 14px;
  margin: 0;
  background: transparent;
  appearance: none;
  cursor: pointer;
}

.slider::-webkit-slider-runnable-track {
  height: 1px;
  background: #c9ced6;
}

.slider::-webkit-slider-thumb {
  width: 10px;
  height: 10px;
  margin-top: -4.5px;
  border: 0;
  border-radius: 0;
  background: #0a0a0a;
  appearance: none;
}

.slider::-moz-range-track {
  height: 1px;
  background: #c9ced6;
}

.slider::-moz-range-thumb {
  width: 10px;
  height: 10px;
  border: 0;
  border-radius: 0;
  background: #0a0a0a;
}

.add {
  width: 100%;
  height: 46px;
  margin-top: 24px;
  border: 0;
  background: #0a0a0a;
  color: #fff;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  transition: background 0.15s ease;
}

.add:hover:not(:disabled) {
  background: #2a2a2a;
}

.add:disabled {
  cursor: default;
  opacity: 0.28;
}
</style>
