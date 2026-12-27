<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import VideoAxis from './VideoAxis.vue'
import BilibiliLogin from './BilibiliLogin.vue'
import { downloadBilibili, resolveBilibili } from '@/adapters/video/bilibili'
import { usePlayerStore } from '@/stores/player'
import { useVideoStore } from '@/stores/video'
import type { BilibiliVideo, BilibiliTrack } from '@/types/video'
import { formatDuration } from '@/utils/format'

const player = usePlayerStore()
const video = useVideoStore()
const linkInput = ref<HTMLInputElement>()
const download = ref<number>()
const track = ref<BilibiliTrack>()
const QUALITIES = [
  { id: 80, label: '1080P' },
  { id: 64, label: '720P' },
  { id: 32, label: '480P' },
  { id: 16, label: '360P' },
]
const quality = computed(() => QUALITIES.find((item) => item.id === track.value?.quality)?.label)
const fileInput = ref<HTMLInputElement | null>(null)
const selected = ref<File>()
const preview = ref('')
const online = ref<BilibiliVideo>()
const link = ref('')
const loading = ref(false)
const posterFailed = ref(false)
const error = ref('')
const start = ref(0)
const videoEnd = ref(0)
const videoDuration = ref(0)
const resolution = ref('')
const trackId = computed(() => player.current?.id ?? '')
const songDuration = computed(() => player.duration || player.current?.duration || 0)
const ready = computed(() =>
  Boolean(trackId.value && videoDuration.value && (preview.value || selected.value)),
)
const name = computed(
  () => online.value?.title || selected.value?.name || video.getBinding(trackId.value)?.fileName,
)
let controller: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined

function resetSource() {
  clearTimeout(timer)
  controller?.abort()
  loading.value = false
  download.value = undefined
  track.value = undefined
  if (selected.value && preview.value) URL.revokeObjectURL(preview.value)
  selected.value = undefined
  preview.value = ''
  online.value = undefined
  posterFailed.value = false
  resolution.value = ''
  error.value = ''
  videoDuration.value = 0
  videoEnd.value = 0
}

function clearSelection() {
  resetSource()
  link.value = ''
}

function setMetadata(duration: number, width: number, height: number) {
  if (!Number.isFinite(duration) || duration <= 0) {
    error.value = '无法读取视频时长，请重新选择视频'
    return
  }
  videoDuration.value = duration
  videoEnd.value = 0
  resolution.value = width && height ? width + ' × ' + height : ''
}

watch([() => video.dialogOpen, trackId], async ([open, id]) => {
  clearSelection()
  start.value = 0
  if (!open || !id) return
  preview.value = video.urlFor(id) ?? ''
  await nextTick()
  linkInput.value?.focus()
})
onBeforeUnmount(resetSource)

function parseLink() {
  return loadVideo()
}

async function loadVideo(requested?: number) {
  const cached = requested ? online.value : undefined
  if (!cached) resetSource()
  else {
    controller?.abort()
    download.value = undefined
    selected.value = undefined
    error.value = ''
  }
  if (!link.value.trim()) {
    error.value = '请先输入 B 站视频链接'
    return
  }
  const request = new AbortController()
  controller = request
  loading.value = true
  try {
    const info = cached ?? (await resolveBilibili(link.value, request.signal))
    if (request.signal.aborted) return
    online.value = info
    videoDuration.value = info.duration
    const file = await downloadBilibili(
      info,
      request.signal,
      (percent, stream) => {
        if (request.signal.aborted) return
        download.value = percent
        track.value = stream
        resolution.value = stream.width + ' × ' + stream.height
      },
      requested,
    )
    if (!request.signal.aborted) selected.value = file
  } catch (cause) {
    if (!request.signal.aborted)
      error.value =
        cause instanceof Error && !(cause instanceof TypeError)
          ? cause.message
          : '视频加载失败，请重新解析'
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}

function onInput(event: Event) {
  resetSource()
  link.value = (event.target as HTMLInputElement).value
  const value = link.value.trim()
  if (/bilibili\.com\/video\/|b23\.tv\/|^(BV[\da-z]{10}|av\d+)$/i.test(value)) {
    timer = setTimeout(parseLink, 400)
  }
}

function onMetadata(event: Event) {
  const element = event.target as HTMLVideoElement
  if (element.src === preview.value)
    setMetadata(element.duration, element.videoWidth, element.videoHeight)
}

function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file && trackId.value) {
    clearSelection()
    selected.value = file
    preview.value = URL.createObjectURL(file)
  }
  input.value = ''
}

function addSegment() {
  const id = trackId.value
  if (!ready.value) return
  if (songDuration.value && start.value >= songDuration.value) {
    error.value = '请选择歌曲结束前的插入点'
    return
  }
  if (selected.value) video.attachVideo(id, selected.value)
  video.addSegment(id, {
    start: start.value,
    end: Math.min(
      start.value + (videoEnd.value || videoDuration.value),
      songDuration.value || Infinity,
    ),
    videoStart: 0,
  })
  video.closeDialog()
  // 插入点只控制何时显示曲绘，歌曲始终从头开始。
  player.seek(0)
  if (!player.isPlaying && player.status !== 'loading') void player.toggle()
}
</script>

<template>
  <Teleport to="body">
    <div v-if="video.dialogOpen" class="overlay" @click.self="video.closeDialog()">
      <section
        class="dialog"
        role="dialog"
        aria-label="添加视频"
        aria-modal="true"
        @keydown.esc.stop="video.closeDialog()"
      >
        <div class="body">
          <BilibiliLogin @change="link.trim() && parseLink()" />
          <form id="video-link" class="link-row" @submit.prevent="parseLink">
            <input
              ref="linkInput"
              :value="link"
              aria-label="B 站视频链接"
              placeholder="B 站视频链接 / BV 号"
              autocomplete="off"
              spellcheck="false"
              @input="onInput"
            />
          </form>
          <div class="source">
            <div class="info">
              <div class="caption">
                <div>
                  <b>视频信息</b>
                  <small>VIDEO INFO</small>
                </div>
                <div v-if="resolution" class="resolution">
                  <small>{{ online ? 'QUALITY' : 'RESOLUTION' }}</small>
                  <b>{{ quality || resolution }}</b>
                </div>
              </div>
              <div class="summary">
                <div class="poster">
                  <video
                    v-if="preview"
                    :key="preview"
                    :src="preview"
                    muted
                    playsinline
                    preload="metadata"
                    @loadedmetadata="onMetadata"
                    @error="error = '无法播放该视频，请尝试 MP4 或 WebM'"
                  ></video>
                  <img
                    v-else-if="online?.poster && !posterFailed"
                    :src="online.poster"
                    alt=""
                    referrerpolicy="no-referrer"
                    @error="posterFailed = true"
                  />
                  <svg
                    v-else
                    viewBox="0 0 40 32"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                  >
                    <path d="M11 7 6 2m23 5 5-5M2 7h36v23H2z" />
                    <path d="m17 13 9 5-9 5z" />
                  </svg>
                </div>
                <div class="details" aria-live="polite">
                  <b>{{
                    name && (online || preview) ? name : loading ? '解析中…' : '尚未选择视频'
                  }}</b>
                  <p v-if="online?.author" class="author">UP 主 · {{ online.author }}</p>
                  <p v-if="online">
                    P{{ online.page }} · {{ formatDuration(videoDuration) }}
                    <template v-if="resolution"> · {{ resolution }}</template>
                  </p>
                  <p v-else-if="preview">本地文件 · {{ formatDuration(videoDuration) }}</p>
                </div>
              </div>
              <div v-if="!preview" class="qualities" role="group" aria-label="视频画质">
                <button
                  v-for="option in QUALITIES"
                  :key="option.id"
                  type="button"
                  :aria-pressed="track?.quality === option.id"
                  :disabled="!track?.options.includes(option.id)"
                  @click="option.id !== track?.quality && loadVideo(option.id)"
                >
                  {{ option.label }}
                </button>
              </div>
            </div>
            <div class="actions">
              <button :disabled="loading" class="parse" type="submit" form="video-link">
                {{ loading && !online ? '解析中' : '解析' }}
              </button>
              <button
                class="picker"
                type="button"
                aria-label="选择本地视频"
                @click="fileInput?.click()"
              >
                本地视频
              </button>
              <button type="button" :disabled="!link && !preview" @click="clearSelection">
                清空
              </button>
            </div>
          </div>
          <p v-if="error" role="alert">{{ error }}</p>
          <VideoAxis v-model="start" label="视频插入点" axis="音频轴" :duration="songDuration" />
          <VideoAxis
            v-model="videoEnd"
            label="视频播放段"
            axis="视频轴"
            :duration="videoDuration"
            :disabled="!ready"
            full
          />
          <button class="add" type="button" :disabled="!ready" @click="addSegment">
            {{ loading && online ? '下载中 ' + (download ?? 0) + '%' : '添加该时间段' }}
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

<style scoped src="./VideoDialog.css"></style>
