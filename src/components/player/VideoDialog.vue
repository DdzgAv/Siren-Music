<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { useVideoStore } from '@/stores/video'

const player = usePlayerStore()
const video = useVideoStore()

const fileInput = ref<HTMLInputElement | null>(null)
const previewEl = ref<HTMLVideoElement | null>(null)
const videoDuration = ref(0)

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
  },
)

watch(videoStart, (value) => {
  if (videoEnd.value < value + 1) {
    videoEnd.value = Math.min(videoDuration.value || value + 1, value + 1)
  }
})

function pickFile() {
  fileInput.value?.click()
}

function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file && track.value) video.attachVideo(track.value.id, file)
  input.value = ''
}

function onLoaded() {
  const duration = previewEl.value?.duration ?? 0
  videoDuration.value = duration
  if (duration > 0) {
    videoStart.value = 0
    videoEnd.value = Math.min(30, duration)
  }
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
          <div>
            <p class="label">MUSIC VIDEO</p>
            <h2 class="title">{{ track?.title ?? '未在播放' }}</h2>
            <p class="sub">{{ track?.artist ?? '先播放一首歌再绑定视频' }}</p>
          </div>
          <button class="close" type="button" aria-label="关闭" @click="video.closeDialog()">×</button>
        </header>

        <div class="body">
          <div class="preview">
            <video
              v-if="url"
              ref="previewEl"
              :src="url"
              controls
              muted
              playsinline
              @loadedmetadata="onLoaded"
            ></video>
            <div v-else class="preview-empty">
              <p>还没有绑定视频</p>
              <button class="btn" type="button" :disabled="!track" @click="pickFile">
                选择视频文件
              </button>
              <p class="hint">mp4 / webm 最稳；mkv 可能无法解码</p>
            </div>
          </div>

          <div v-if="url" class="file-row">
            <span class="file-name">{{ binding?.fileName }}</span>
            <span class="file-meta">{{ videoDuration ? formatTime(videoDuration) : '' }}</span>
            <button class="link" type="button" @click="pickFile">重新选择</button>
          </div>

          <div class="timeline">
            <div class="timeline-head">
              <span class="timeline-label">视频插入点（歌曲时间轴）</span>
              <span class="timeline-value">{{ formatTime(start) }}</span>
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

            <div class="timeline-head">
              <span class="timeline-label">视频播放段（视频时间轴）</span>
              <span class="timeline-value">
                {{ formatTime(videoStart) }} – {{ formatTime(videoEnd) }}
              </span>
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

            <button class="btn add" type="button" :disabled="!url" @click="addSegment">
              添加该时间段
            </button>
          </div>

          <ul v-if="binding?.segments.length" class="segments">
            <li v-for="(segment, index) in binding.segments" :key="`${segment.start}-${index}`">
              <span class="seg-time">
                {{ formatTime(segment.start) }} – {{ formatTime(segment.end) }}
              </span>
              <span class="seg-arrow">→</span>
              <span class="seg-video">视频 {{ formatTime(segment.videoStart) }}</span>
              <button class="seg-remove" type="button" @click="removeSegment(index)">×</button>
            </li>
          </ul>
          <p v-else class="empty">还没有时间段：拖动上面的滑杆，再点「添加该时间段」</p>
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
          <button class="btn btn--ghost" type="button" @click="video.closeDialog()">完成</button>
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
  background: rgb(17 24 39 / 35%);
}

.dialog {
  display: flex;
  flex-direction: column;
  width: min(680px, 100%);
  max-height: min(780px, calc(100vh - 48px));
  border: 1px solid var(--line);
  background: var(--bg);
  box-shadow: 0 24px 64px rgb(17 24 39 / 18%);
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px 20px 0;
}

.label {
  margin: 0;
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.18em;
  color: var(--muted);
}

.title {
  margin: 4px 0 0;
  font-size: 18px;
}

.sub {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 11px;
}

.close {
  width: 28px;
  height: 28px;
  color: var(--muted);
  font-size: 18px;
  line-height: 1;
}

.body {
  padding: 16px 20px 8px;
  overflow-y: auto;
}

.preview {
  display: grid;
  place-items: center;
  min-height: 220px;
  border: 1px solid var(--line);
  background: #000;
}

.preview video {
  width: 100%;
  max-height: 300px;
}

.preview-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 32px;
  color: #9ca3af;
  font-size: 12px;
}

.hint {
  margin: 0;
  color: #6b7280;
  font-size: 11px;
}

.file-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  font-size: 11px;
}

.file-name {
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.file-meta {
  color: var(--muted);
}

.link {
  padding: 2px 0;
  border-bottom: 1px solid var(--ink);
  font-size: 11px;
}

.link.danger {
  border-color: var(--accent);
  color: var(--accent);
}

.timeline {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 0;
  border-top: 1px solid var(--line);
}

.timeline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
}

.timeline-label {
  color: var(--muted);
  font-size: 11px;
}

.timeline-value {
  font-family: var(--font-display);
  font-size: 11px;
}

.slider {
  width: 100%;
  height: 6px;
  accent-color: var(--ink);
  cursor: pointer;
}

.add {
  align-self: flex-start;
  height: 32px;
  margin-top: 8px;
  padding: 0 14px;
  font-size: 11px;
}

.segments {
  margin: 0;
  padding: 0;
  list-style: none;
}

.segments li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-top: 1px solid var(--line);
  font-size: 12px;
}

.seg-time {
  font-family: var(--font-display);
}

.seg-arrow {
  color: var(--muted);
}

.seg-video {
  flex: 1;
  color: var(--steel);
}

.seg-remove {
  width: 22px;
  height: 22px;
  color: #9ca3af;
  font-size: 15px;
  line-height: 1;
}

.empty {
  margin: 0;
  padding: 12px 0;
  color: #9ca3af;
  font-size: 11px;
}

.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 20px;
  border-top: 1px solid var(--line);
}

.foot-left {
  display: flex;
  gap: 16px;
}

.btn:disabled {
  cursor: default;
  opacity: 0.45;
}
</style>
