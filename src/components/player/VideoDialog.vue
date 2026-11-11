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
const videoStart = ref(0)
const videoEnd = ref(30)

const track = computed(() => player.current)
const trackId = computed(() => track.value?.id ?? '')
const binding = computed(() => (trackId.value ? video.getBinding(trackId.value) : undefined))
const url = computed(() => (trackId.value ? video.urlFor(trackId.value) : undefined))
const songDuration = computed(() => player.duration || track.value?.duration || 0)

watch(
  () => video.dialogOpen,
  (open) => {
    if (!open) return
    start.value = Number(player.progress.toFixed(1))
    videoStart.value = 0
    videoEnd.value = Math.min(30, videoDuration.value || 30)
    if (url.value) loadDuration(url.value)
  },
)

watch(videoStart, (value) => {
  if (videoEnd.value < value + 1) {
    videoEnd.value = Math.min(videoDuration.value || value + 1, value + 1)
  }
})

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

function loadDuration(src: string) {
  const probe = document.createElement('video')
  probe.preload = 'metadata'
  probe.src = src
  probe.onloadedmetadata = () => {
    const duration = Number.isFinite(probe.duration) ? probe.duration : 0
    videoDuration.value = duration
    if (duration > 0) {
      videoStart.value = 0
      videoEnd.value = Math.min(30, duration)
    }
    probe.removeAttribute('src')
    probe.load()
  }
  probe.load()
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
  if (!track.value) return
  const from = Math.max(0, Number(start.value) || 0)
  const videoFrom = Math.max(0, Number(videoStart.value) || 0)
  const videoTo = Math.max(videoFrom + 1, Number(videoEnd.value) || videoFrom + 1)
  const length = videoTo - videoFrom

  video.addSegment(track.value.id, {
    start: from,
    end: from + length,
    videoStart: videoFrom,
  })
}

function removeSegment(index: number) {
  if (track.value) video.removeSegment(track.value.id, index)
}

function toggleEnabled() {
  if (!track.value || !binding.value) return
  video.setEnabled(track.value.id, !binding.value.enabled)
}

function clearVideo() {
  if (track.value) video.clearVideo(track.value.id)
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
            <p class="sub">{{ track?.artist ?? '先播放一首歌再绑定视频' }}</p>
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

          <div class="axis">
            <div class="axis-head">
              <span class="axis-label">视频插入点</span>
              <span class="axis-time">{{ formatTime(start) }}</span>
            </div>
            <input
              v-model.number="start"
              class="slider"
              type="range"
              min="0"
              :max="songDuration || 0"
              step="0.1"
              aria-label="视频插入点"
            />
            <div class="axis-foot">
              <span class="axis-chip">{{ formatTime(start) }}</span>
              <span class="axis-caption">音频轴</span>
            </div>
          </div>

          <div class="axis">
            <div class="axis-head">
              <span class="axis-label">视频播放段</span>
              <span class="axis-time">{{ formatTime(videoStart) }} – {{ formatTime(videoEnd) }}</span>
            </div>
            <input
              v-model.number="videoStart"
              class="slider"
              type="range"
              min="0"
              :max="videoDuration || 0"
              step="0.1"
              aria-label="视频起点"
            />
            <input
              v-model.number="videoEnd"
              class="slider"
              type="range"
              :min="videoStart"
              :max="videoDuration || 0"
              step="0.1"
              aria-label="视频终点"
            />
            <div class="axis-foot">
              <span class="axis-chip">{{ formatTime(videoStart) }}</span>
              <span class="axis-chip">{{ formatTime(videoEnd) }}</span>
              <span class="axis-caption">视频轴</span>
            </div>
          </div>

          <button class="add" type="button" :disabled="!url" @click="addSegment">
            添加该时间段
          </button>

          <ul v-if="binding?.segments.length" class="segments">
            <li v-for="(segment, index) in binding.segments" :key="`${segment.start}-${index}`">
              <span class="seg-time">
                {{ formatTime(segment.start) }} – {{ formatTime(segment.end) }}
              </span>
              <span class="seg-arrow">→</span>
              <span class="seg-video">视频 {{ formatTime(segment.videoStart) }}</span>
              <button class="seg-remove" type="button" aria-label="删除时间段" @click="removeSegment(index)">
                ×
              </button>
            </li>
          </ul>
          <p v-else class="empty">选择视频后，拖动滑杆并添加时间段。</p>
        </div>

        <footer class="foot">
          <div class="foot-left">
            <button v-if="binding && url" class="link" type="button" @click="toggleEnabled">
              显示视频：{{ binding.enabled ? '开' : '关' }}
            </button>
            <button v-if="binding" class="link danger" type="button" @click="clearVideo">
              清除视频
            </button>
          </div>
          <button class="done" type="button" @click="video.closeDialog()">完成</button>
        </footer>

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
  background: rgb(0 0 0 / 72%);
}

.dialog {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(720px, 100%);
  max-height: min(780px, calc(100vh - 48px));
  border: 1px solid #2c2c2c;
  background: #111;
  color: #f5f5f5;
  box-shadow: 0 24px 64px rgb(0 0 0 / 45%);
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 22px 24px 0;
}

.head-copy {
  min-width: 0;
}

.label {
  margin: 0;
  color: #8d8d8d;
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.2em;
}

.title {
  margin: 6px 0 0;
  overflow-wrap: anywhere;
  color: #fff;
  font-family: var(--font-display);
  font-size: 18px;
  line-height: 1.35;
  letter-spacing: 0.03em;
}

.sub {
  margin: 4px 0 0;
  color: #777;
  font-size: 11px;
}

.close {
  flex: none;
  width: 28px;
  height: 28px;
  color: #fff;
  font-size: 20px;
  line-height: 1;
}

.body {
  padding: 18px 24px 10px;
  overflow-y: auto;
}

.picker {
  display: block;
  width: 100%;
  max-height: 260px;
  aspect-ratio: 16 / 9;
  border: 1px solid #262626;
  background: #000;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    background 0.16s ease,
    transform 0.12s ease;
}

.picker:hover:not(:disabled) {
  border-color: #fff;
  background: #050505;
}

.picker:focus-visible {
  outline: 1px solid #fff;
  outline-offset: 3px;
}

.picker.is-picking {
  border-color: #fff;
  box-shadow: inset 0 0 0 1px #fff;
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
    background: #232323;
  }

  100% {
    transform: scale(1);
  }
}

.axis {
  margin-top: 18px;
}

.axis-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.axis-label {
  color: #ddd;
  font-size: 11px;
}

.axis-time {
  color: #aaa;
  font-family: var(--font-display);
  font-size: 11px;
}

.slider {
  width: 100%;
  height: 4px;
  margin: 8px 0 4px;
  accent-color: #fff;
  cursor: pointer;
}

.axis-foot {
  display: flex;
  align-items: center;
  gap: 8px;
}

.axis-chip {
  min-width: 48px;
  padding: 2px 6px;
  border: 1px solid #2c2c2c;
  background: #000;
  color: #fff;
  font-family: var(--font-display);
  font-size: 10px;
  text-align: center;
}

.axis-caption {
  color: #6f6f6f;
  font-size: 10px;
}

.add {
  width: 100%;
  height: 38px;
  margin-top: 18px;
  border: 1px solid #333;
  background: #191919;
  color: #fff;
  font-size: 12px;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.add:hover:not(:disabled) {
  border-color: #fff;
  background: #222;
}

.add:disabled {
  cursor: default;
  opacity: 0.38;
}

.segments {
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}

.segments li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0;
  border-top: 1px solid #262626;
  color: #ddd;
  font-size: 11px;
}

.seg-time {
  font-family: var(--font-display);
}

.seg-arrow {
  color: #666;
}

.seg-video {
  flex: 1;
  color: #999;
}

.seg-remove {
  width: 22px;
  height: 22px;
  color: #888;
  font-size: 15px;
  line-height: 1;
}

.seg-remove:hover {
  color: #fff;
}

.empty {
  margin: 0;
  padding: 14px 0 4px;
  color: #666;
  font-size: 11px;
}

.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 24px;
  border-top: 1px solid #262626;
}

.foot-left {
  display: flex;
  gap: 16px;
}

.link {
  padding: 2px 0;
  border-bottom: 1px solid #555;
  color: #ccc;
  font-size: 11px;
}

.link.danger {
  border-color: var(--accent);
  color: var(--accent);
}

.done {
  height: 34px;
  padding: 0 20px;
  border: 1px solid #555;
  color: #fff;
  font-size: 11px;
  transition: border-color 0.15s ease;
}

.done:hover {
  border-color: #fff;
}
</style>
