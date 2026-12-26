<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { formatFileSize } from '@/utils/format'
import { recordingFileName } from '@/adapters/audio/recording'
import { listBackings, loadBacking, removeBacking, type BackingInfo } from '@/services/recording-db'

const items = shallowRef<BackingInfo[]>([])
const error = ref('')
let closed = false

onMounted(async () => {
  try {
    items.value = await listBackings()
  } catch {
    error.value = '无法读取已保存的伴奏'
  }
})
onBeforeUnmount(() => {
  closed = true
})

async function download(item: BackingInfo) {
  error.value = ''
  try {
    const audio = await loadBacking(item.key)
    if (!audio) throw new Error()
    if (closed) return
    const a = document.createElement('a')
    const url = URL.createObjectURL(audio)
    a.href = url
    a.download = recordingFileName(item.title + '-伴奏', 'audio/wav')
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    error.value = '未找到伴奏，请重新分离'
  }
}

async function remove(item: BackingInfo) {
  if (!window.confirm(`删除《${item.title}》的本地伴奏？已保存的录音不受影响。`)) return
  error.value = ''
  try {
    await removeBacking(item.key)
    items.value = items.value.filter((other) => other.key !== item.key)
  } catch {
    error.value = '删除伴奏失败，请重试'
  }
}
</script>

<template>
  <details v-if="items.length">
    <summary>
      已保存的伴奏 <span>{{ items.length }}</span>
    </summary>
    <div v-for="item in items" :key="item.key" class="row">
      <div>
        <strong>{{ item.title }}</strong>
        <small>{{ item.artist || '未知歌手' }} · WAV · {{ formatFileSize(item.size) }}</small>
      </div>
      <button type="button" @click="download(item)">下载伴奏</button>
      <button type="button" @click="remove(item)">删除</button>
    </div>
  </details>
  <p v-if="error" role="alert">{{ error }}</p>
</template>

<style scoped>
summary {
  cursor: pointer;
  font-weight: 700;
  padding: 12px 0;
  border-top: 1px solid var(--ink);
}
summary span {
  font-family: var(--font-display);
  margin-left: 8px;
}
.row {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 14px 0;
  border-top: 1px solid var(--line);
}
.row div {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
small {
  display: block;
  color: var(--steel);
}
button {
  padding: 6px 10px;
  border: 1px solid var(--line);
  font-size: 13px;
}
button:hover {
  border-color: var(--ink);
}
</style>
