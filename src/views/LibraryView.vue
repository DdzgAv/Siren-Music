<script setup lang="ts">
import { computed } from 'vue'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { isDirectoryPickerSupported, pickMusicDirectory } from '@/adapters/fs'
import { scanLocalDirectory } from '@/sources/local/scanner'
import { useNotice } from '@/composables/useNotice'
import { formatDuration, formatFileSize } from '@/utils/format'
import type { Track } from '@/core/source/types'

const library = useLibraryStore()
const player = usePlayerStore()
const { notify } = useNotice()
const supported = isDirectoryPickerSupported()

const scanning = computed(() => library.status === 'scanning')
const percent = computed(() => {
  const { total, parsed } = library.progress
  return total > 0 ? Math.round((parsed / total) * 100) : 0
})

async function chooseFolder() {
  if (scanning.value) return
  if (!supported) {
    notify('当前浏览器不支持文件夹选择，请使用 Chrome 或 Edge')
    return
  }

  try {
    const handle = await pickMusicDirectory()
    if (!handle) return
    library.addFolder(handle.name)
    library.beginScan()

    const tracks = await scanLocalDirectory(handle, {
      onProgress: (progress) => library.updateScan(progress),
    })

    library.setTracks(tracks)
    notify(tracks.length ? `已导入 ${tracks.length} 首歌曲` : '这个文件夹里没有可播放的音频')
  } catch (error) {
    library.setStatus('idle')
    if (error instanceof DOMException && error.name === 'AbortError') return
    notify('扫描失败，请重试')
  }
}

function play(track: Track) {
  player.setCurrent(track)
  notify(`已选中「${track.title}」，播放将在 M3 接入`)
}
</script>

<template>
  <section>
    <header class="head">
      <div>
        <p class="page-label">LIBRARY / 本地曲库</p>
        <h1 class="page-title">全部歌曲</h1>
        <p class="page-desc">本地音乐优先。文件只在本机读取，不上传。</p>
      </div>
      <button class="btn" type="button" :disabled="scanning" @click="chooseFolder">
        {{ scanning ? '扫描中…' : '导入文件夹' }}
      </button>
    </header>

    <div class="stats">
      <div>
        <div class="stat-value">{{ library.trackCount }}</div>
        <div class="stat-label">Songs</div>
      </div>
      <div>
        <div class="stat-value">{{ library.albumCount }}</div>
        <div class="stat-label">Albums</div>
      </div>
      <div>
        <div class="stat-value">{{ library.artistCount }}</div>
        <div class="stat-label">Artists</div>
      </div>
    </div>

    <div class="list-head" aria-hidden="true">
      <span>#</span>
      <span>标题</span>
      <span>艺术家</span>
      <span>专辑</span>
      <span>时长</span>
    </div>

    <div v-if="scanning" class="panel">
      <p class="panel-title">正在扫描…</p>
      <p class="panel-text">
        {{ library.progress.parsed }} / {{ library.progress.total || '…' }} 首
        <template v-if="library.progress.current"> · {{ library.progress.current }}</template>
      </p>
      <div class="progress"><div class="progress-fill" :style="{ width: `${percent}%` }"></div></div>
    </div>

    <div v-else-if="library.tracks.length" class="rows">
      <button
        v-for="(track, index) in library.tracks"
        :key="track.id"
        class="row"
        type="button"
        @click="play(track)"
      >
        <span class="idx">{{ index + 1 }}</span>
        <span class="song">
          <span class="cover">
            <img v-if="track.coverUrl" :src="track.coverUrl" alt="" loading="lazy" />
            <span v-else class="cover-ph">{{ track.format.slice(0, 3).toUpperCase() }}</span>
          </span>
          <span class="names">
            <span class="name">{{ track.title }}</span>
            <span class="sub">{{ track.format.toUpperCase() }} · {{ formatFileSize(track.fileSize) }}</span>
          </span>
        </span>
        <span class="cell">{{ track.artist }}</span>
        <span class="cell">{{ track.album }}</span>
        <span class="time">{{ formatDuration(track.duration) }}</span>
      </button>
    </div>

    <div v-else class="panel">
      <p class="panel-title">还没有音乐</p>
      <p class="panel-text">
        选择一个文件夹，把里面的 WAV / MP3 / FLAC 加入曲库。曲库索引保存在本机，刷新后重新授权即可恢复。
      </p>
      <button class="btn" type="button" @click="chooseFolder">选择音乐文件夹</button>
      <p class="hint">支持 Chrome / Edge · 不上传文件 · 当前为 M1 骨架</p>
    </div>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
}

.list-head {
  display: grid;
  grid-template-columns: 40px minmax(0, 2.2fr) minmax(0, 1.2fr) minmax(0, 1.2fr) 60px;
  gap: 16px;
  padding: 0 12px 8px;
  border-bottom: 1px solid var(--line);
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--muted);
  text-transform: uppercase;
}

.list-head span:last-child {
  text-align: right;
}

.progress {
  width: min(420px, 100%);
  height: 2px;
  margin: 0 auto;
  background: var(--line);
}

.progress-fill {
  height: 100%;
  background: var(--ink);
  transition: width 0.2s ease;
}

.rows {
  display: flex;
  flex-direction: column;
}

.row {
  display: grid;
  grid-template-columns: 40px minmax(0, 2.2fr) minmax(0, 1.2fr) minmax(0, 1.2fr) 60px;
  gap: 16px;
  align-items: center;
  width: 100%;
  padding: 7px 12px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  transition: background 0.12s ease;
}

.row:hover {
  background: var(--soft);
}

.idx {
  font-family: var(--font-display);
  font-size: 11px;
  color: var(--muted);
}

.song {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.cover {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
}

.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-ph {
  font-family: var(--font-display);
  font-size: 7px;
  letter-spacing: 0.06em;
  color: #9ca3af;
}

.names {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sub {
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--muted);
}

.cell {
  overflow: hidden;
  font-size: 12px;
  color: var(--steel);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.time {
  font-family: var(--font-display);
  font-size: 11px;
  color: var(--muted);
  text-align: right;
}

.btn:disabled {
  cursor: default;
  opacity: 0.5;
}

.btn:disabled:hover {
  background: var(--ink);
  color: #fff;
}

@media (max-width: 900px) {
  .head {
    align-items: flex-start;
    flex-direction: column;
  }

  .list-head,
  .row {
    grid-template-columns: 32px minmax(0, 2fr) minmax(0, 1.4fr) 50px;
  }

  .list-head span:nth-child(4),
  .row .cell:nth-of-type(2) {
    display: none;
  }
}
</style>
