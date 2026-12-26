<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { publishAudioTab } from '@/adapters/audio/shared-tab'
import { separateBacking } from '@/services/demucs'

const id = location.hash.slice(1)
const host = window.opener as Window | null
const input = ref<HTMLInputElement>()
const media = ref<HTMLAudioElement>()
const title = ref('')
const error = ref('')
const loading = ref(false)
const shared = ref(false)
const ai = ref(false)
let original: File | undefined
let url = ''
let pending: AbortController | undefined

function send(type: string) {
  const audio = media.value
  host?.postMessage(
    {
      type,
      id,
      title: title.value,
      ai: ai.value,
      original: type === 'ready' ? original : undefined,
      position: audio?.currentTime || 0,
      duration: audio?.duration || 0,
      playing: !!audio && !audio.paused,
    },
    location.origin,
  )
}

function release() {
  pending?.abort()
  if (media.value) {
    media.value.pause()
    media.value.removeAttribute('src')
    media.value.load()
  }
  if (url) URL.revokeObjectURL(url)
  url = ''
  original = undefined
  shared.value = false
  title.value = ''
  send('loading')
}

function invalid() {
  title.value = ''
  error.value = '无法播放此文件，请更换音频'
  send('invalid')
}
function choose(file: File, reference?: File) {
  if (shared.value || loading.value || !media.value) return
  release()
  error.value = ''
  if (!/\.(mp3|wav|flac|m4a|ogg|webm)$/i.test(file.name)) {
    error.value = '请选择 WAV、MP3、FLAC、M4A、OGG 或 WebM 音频'
    return
  }
  title.value = file.name.replace(/\.[^.]+$/, '') || '授权音频'
  original = reference
  url = URL.createObjectURL(file)
  media.value.src = url
}

async function pick() {
  const field = input.value
  const file = field?.files?.[0]
  if (!field || !file) return
  field.value = ''
  await prepare(file)
}

async function prepare(file: File) {
  if (loading.value || shared.value) return
  if (!ai.value) return choose(file)
  release()
  if (file.size > 128 * 1024 * 1024 || !/\.(mp3|wav|flac)$/i.test(file.name)) {
    error.value = 'AI 增强支持 128 MB 内的 WAV、MP3、FLAC'
    return
  }
  const job = (pending = new AbortController())
  loading.value = true
  try {
    const blob = await separateBacking(file, job.signal)
    if (job.signal.aborted) return
    loading.value = false
    pending = undefined
    choose(new File([blob], file.name.replace(/\.[^.]+$/, '.wav'), { type: 'audio/wav' }), file)
  } catch (e) {
    if (!job.signal.aborted) error.value = e instanceof Error ? e.message : '分离失败，请重试'
  } finally {
    loading.value = false
  }
}

async function play() {
  if (!shared.value || !media.value) return
  try {
    await media.value.play()
    error.value = ''
  } catch {
    send('blocked')
    error.value = '请在此页点击播放'
  }
}

function message(event: MessageEvent) {
  if (!host || event.source !== host || event.origin !== location.origin || event.data?.id !== id)
    return
  const audio = media.value
  if (!audio) return
  const { type, position, file } = event.data
  if (type === 'close') {
    release()
    window.close()
    return
  }
  if (type === 'file' && file instanceof File && !title.value) void prepare(file)
  if (type === 'connect' && title.value) shared.value = true
  if (type === 'stop') {
    audio.pause()
    shared.value = false
  }
  if (!shared.value) return
  if (type === 'play') void play()
  if (type === 'pause') audio.pause()
  if (type === 'seek' && Number.isFinite(position)) audio.currentTime = position
}
function leave() {
  release()
  send('closed')
}
onMounted(() => {
  document.title = 'Hydrogen 授权音源'
  if (!host || !/^[a-f0-9-]{36}$/.test(id)) {
    error.value = '请从「共享伴唱」重新打开此页'
    return
  }
  try {
    publishAudioTab(id)
  } catch {
    error.value = '当前环境无法验证音源页，请使用桌面版 Chrome 或 Edge'
    return
  }
  window.addEventListener('message', message)
  window.addEventListener('pagehide', leave)
  send('open')
})
onBeforeUnmount(() => {
  leave()
  window.removeEventListener('message', message)
  window.removeEventListener('pagehide', leave)
})
</script>

<template>
  <main>
    <span class="page-label">Hydrogen / Source</span>
    <h1 class="page-title">授权音源</h1>
    <p>仅使用本人创作或获准消音、混音和录制的音频。</p>
    <section class="panel">
      <h2 class="panel-title">{{ title || (loading ? '本机 Demucs 正在分离…' : '选择一首歌') }}</h2>
      <p v-if="title && !shared" class="panel-text">
        返回「共享伴唱」，选择此标签页并勾选分享音频。演唱时请保持本页打开。
      </p>
      <p v-if="shared" class="panel-text">已连接，回到伴唱台即可调节音量并录音。</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <audio
        ref="media"
        preload="auto"
        @loadedmetadata="send('ready')"
        @timeupdate="send('time')"
        @playing="send('time')"
        @pause="send('time')"
        @ended="send('ended')"
        @error="invalid"
      ></audio>
      <template v-if="!shared && !loading">
        <button v-if="title" class="btn btn--ghost" @click="release">清除音源</button>
        <label v-if="!title"
          ><input v-model="ai" type="checkbox" /> 使用本机 Demucs
          预处理（需等待，仅本次有效）</label
        >
        <input
          ref="input"
          type="file"
          accept=".wav,.mp3,.flac,.m4a,.ogg,.webm"
          hidden
          @change="pick"
        />
        <button class="btn" @click="input?.click()">
          {{ title ? '更换文件' : '选择授权音频' }}
        </button>
      </template>
      <button v-if="loading" class="btn" @click="pending?.abort()">取消分离</button>
      <button v-if="shared" class="btn" @click="media?.paused ? play() : media?.pause()">
        播放 / 暂停
      </button>
      <button v-if="host" class="btn btn--ghost" @click="host.focus()">返回伴唱台</button>
    </section>
  </main>
</template>

<style scoped>
main {
  width: min(600px, 90%);
  margin: 12vh auto;
}
section {
  margin-top: 36px;
  overflow-wrap: anywhere;
}
label {
  display: block;
  margin-bottom: 20px;
}
button {
  margin: 5px;
}
[role='alert'] {
  color: #b21c30;
}
</style>
