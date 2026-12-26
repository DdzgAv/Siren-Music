<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { formatDuration } from '@/utils/format'
import { useRoute } from 'vue-router'
import SavedBackings from '@/components/karaoke/SavedBackings.vue'
import RemixEditor from '@/components/karaoke/RemixEditor.vue'
import { recordingFileName } from '@/adapters/audio/recording'
import {
  deleteRecording,
  listRecordings,
  loadRecordingAudio,
  type RecordingInfo,
} from '@/services/recording-db'
import { usePlayerStore } from '@/stores/player'

const player = usePlayerStore()
const route = useRoute()
const editing = shallowRef<RecordingInfo>()
const items = shallowRef<RecordingInfo[]>([])
const preview = shallowRef<{ info: RecordingInfo; url: string }>()
const loading = ref(true)
const error = ref('')
const busy = ref(false)
let closed = false
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })

onMounted(async () => {
  try {
    items.value = await listRecordings()
    editing.value = items.value.find((item) => item.editable && item.id === route.query.edit)
  } catch {
    error.value = '无法读取本地录音'
  } finally {
    loading.value = false
  }
})

function closePreview() {
  if (preview.value) URL.revokeObjectURL(preview.value.url)
  preview.value = undefined
}

onBeforeUnmount(() => {
  closed = true
  closePreview()
})

async function openPreview(info: RecordingInfo) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const blob = await loadRecordingAudio(info.id)
    if (!blob) throw new Error('找不到录音文件')
    if (closed) return
    closePreview()
    editing.value = undefined
    preview.value = { info, url: URL.createObjectURL(blob) }
  } catch {
    error.value = '无法打开这段录音'
  } finally {
    busy.value = false
  }
}

async function remove(info: RecordingInfo) {
  if (busy.value || !window.confirm(`删除《${info.title}》的这段录音？删除后无法恢复。`)) return
  busy.value = true
  error.value = ''
  try {
    await deleteRecording(info.id)
    if (editing.value?.id === info.id) editing.value = undefined
    if (preview.value?.info.id === info.id) closePreview()
    items.value = items.value.filter((item) => item.id !== info.id)
  } catch {
    error.value = '删除失败，请重试'
  } finally {
    busy.value = false
  }
}

async function pausePlayer() {
  if (player.isPlaying) await player.toggle()
}

function edit(info: RecordingInfo) {
  closePreview()
  editing.value = info
}
</script>

<template>
  <section class="recordings">
    <p class="page-label">KARAOKE</p>
    <h1 class="page-title">我的录音</h1>
    <p class="page-desc">录音保存在当前浏览器。可下载音频作为备份。</p>
    <nav class="recordings-nav" aria-label="页面导航">
      <RouterLink to="/library">返回曲库</RouterLink>
      <RouterLink v-if="player.current" to="/karaoke">返回 K 歌</RouterLink>
    </nav>

    <SavedBackings v-if="!editing && !preview" />
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="loading" role="status">正在读取录音…</p>
    <p v-else-if="!error && !items.length">还没有录音。播放一首歌，进入 K 歌后即可录制。</p>

    <RemixEditor
      v-if="editing"
      :key="editing.id"
      :info="editing"
      @saved="items = [$event, ...items]"
      @close="editing = undefined"
    />
    <section v-if="preview" class="preview" aria-label="录音回放">
      <h2>{{ preview.info.title }}</h2>
      <audio :key="preview.url" :src="preview.url" controls @play="pausePlayer"></audio>
      <div class="actions">
        <a
          :href="preview.url"
          :download="recordingFileName(preview.info.title, preview.info.mimeType)"
          >下载</a
        >
        <button type="button" @click="closePreview">关闭回放</button>
      </div>
    </section>

    <ul v-if="items.length" class="recording-list">
      <li v-for="item in items" :key="item.id">
        <div class="recording-info">
          <h2>{{ item.title }}</h2>
          <p>
            {{ item.artist || '未知歌手' }} · {{ dateFormatter.format(item.createdAt) }} ·
            {{ formatDuration(item.duration) }} · {{ item.mode === 'mix' ? '混音' : '仅人声' }}
          </p>
        </div>
        <div class="actions">
          <button v-if="item.editable" type="button" :disabled="busy" @click="edit(item)">
            调音
          </button>
          <button type="button" :disabled="busy" @click="openPreview(item)">回放</button>
          <button type="button" :disabled="busy" @click="remove(item)">删除</button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.recordings {
  max-width: 860px;
}
.recordings-nav,
.actions {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}
.recordings-nav {
  margin: 24px 0;
}
.recording-list {
  list-style: none;
  padding: 0;
}
.recording-list li,
.preview {
  border-top: 1px solid var(--line);
  padding: 16px 0;
}
.recording-list li {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}
.recording-info {
  min-width: 0;
  overflow-wrap: anywhere;
}
.recording-list h2,
.preview h2 {
  margin: 0;
  font-size: 16px;
}
.recording-list p {
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.preview audio {
  display: block;
  width: min(100%, 420px);
  margin: 12px 0;
}
.actions button,
.actions a {
  border: 1px solid var(--line);
  padding: 6px 12px;
  color: var(--ink);
}
.actions button:disabled {
  opacity: 0.5;
}
.recordings-nav a {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
