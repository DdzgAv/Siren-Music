<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { usePlaylistStore } from '@/stores/playlist'
import { isDirectoryPickerSupported, pickAudioFiles, pickMusicDirectory } from '@/adapters/fs'
import { scanFiles, scanLocalDirectory } from '@/sources/local/scanner'
import { useNotice } from '@/composables/useNotice'
import { formatDuration, formatFileSize } from '@/utils/format'

type TabId = 'playlists' | 'favorites' | 'local'
type SubTabId = 'created' | 'saved'

const library = useLibraryStore()
const player = usePlayerStore()
const playlist = usePlaylistStore()
const { notify } = useNotice()
const supported = isDirectoryPickerSupported()

const tab = ref<TabId>('playlists')
const subTab = ref<SubTabId>('created')
const selectedPlaylist = ref<string | null>('liked')

const tabs: Array<{ id: TabId; label: string }> = [
  { id: 'playlists', label: '歌单' },
  { id: 'favorites', label: '收藏' },
  { id: 'local', label: '本地管理' },
]

const scanning = computed(() => library.status === 'scanning')
const percent = computed(() => {
  const { total, parsed } = library.progress
  return total > 0 ? Math.round((parsed / total) * 100) : 0
})
const likedCount = computed(() => playlist.favorites.length)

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

    const total = library.progress.total
    const tracks = await scanLocalDirectory(handle, {
      onProgress: (progress) => library.updateScan(progress),
    })

    const added = library.addTracks(tracks)
    const skipped = Math.max(total - tracks.length, 0)
    notify(
      added > 0
        ? `已添加 ${added} 首歌曲${skipped > 0 ? `，跳过 ${skipped} 个文件` : ''}`
        : '没有新的歌曲（可能已经导入过）',
    )
  } catch (error) {
    library.setStatus('idle')
    if (error instanceof DOMException && error.name === 'AbortError') return
    notify('扫描失败，请重试')
  }
}

async function chooseFiles() {
  if (scanning.value) return

  const files = await pickAudioFiles()
  if (files.length === 0) return

  library.beginScan()
  try {
    const tracks = await scanFiles(files, (progress) => library.updateScan(progress))
    const added = library.addTracks(tracks)
    notify(added > 0 ? `已添加 ${added} 首歌曲` : '没有新的歌曲（可能已经导入过）')
  } catch {
    library.setStatus('idle')
    notify('解析文件失败，请重试')
  }
}

function play(index: number) {
  void player.playQueue(library.tracks, index)
}
</script>

<template>
  <section class="music-page">
    <div class="tabs" role="tablist">
      <button
        v-for="item in tabs"
        :key="item.id"
        class="tab"
        :class="{ 'is-active': tab === item.id }"
        type="button"
        role="tab"
        :aria-selected="tab === item.id"
        @click="tab = item.id"
      >
        {{ item.label }}
      </button>
      <span class="tab-mark" aria-hidden="true"></span>
    </div>

    <template v-if="tab === 'playlists'">
      <div class="subtabs">
        <button
          class="subtab"
          :class="{ 'is-active': subTab === 'created' }"
          type="button"
          @click="subTab = 'created'"
        >
          我创建的
        </button>
        <button
          class="subtab"
          :class="{ 'is-active': subTab === 'saved' }"
          type="button"
          @click="subTab = 'saved'"
        >
          我收藏的
        </button>
      </div>

      <div class="playlist-layout">
        <aside class="playlist-side">
          <button
            class="pl-item"
            :class="{ 'is-active': selectedPlaylist === 'liked' }"
            type="button"
            @click="selectedPlaylist = 'liked'"
          >
            <span class="pl-cover liked">♥</span>
            <span class="pl-info">
              <span class="pl-name">我喜欢的音乐</span>
              <span class="pl-count">{{ likedCount }}首</span>
            </span>
          </button>

          <button
            v-for="item in subTab === 'created' ? playlist.playlists : []"
            :key="item.id"
            class="pl-item"
            :class="{ 'is-active': selectedPlaylist === item.id }"
            type="button"
            @click="selectedPlaylist = item.id"
          >
            <span class="pl-cover">{{ item.name.slice(0, 1).toUpperCase() }}</span>
            <span class="pl-info">
              <span class="pl-name">{{ item.name }}</span>
              <span class="pl-count">{{ item.trackIds.length }}首</span>
            </span>
          </button>

          <p v-if="subTab === 'created' && playlist.playlists.length === 0" class="pl-empty">
            还没有创建歌单
          </p>
          <p v-if="subTab === 'saved'" class="pl-empty">还没有收藏歌单</p>
        </aside>

        <div class="canvas">
          <span class="corner c-tl"></span>
          <span class="corner c-tr"></span>
          <span class="corner c-bl"></span>
          <span class="corner c-br"></span>
          <span class="diagonal"></span>
          <span class="canvas-none"><span>NONE</span></span>
        </div>
      </div>
    </template>

    <template v-else-if="tab === 'favorites'">
      <div class="canvas canvas--full">
        <span class="corner c-tl"></span>
        <span class="corner c-tr"></span>
        <span class="corner c-bl"></span>
        <span class="corner c-br"></span>
        <span class="diagonal"></span>
        <span class="canvas-none"><span>NONE</span></span>
      </div>
    </template>

    <template v-else>
      <header class="local-head">
        <div>
          <p class="page-label">LOCAL / 本地管理</p>
          <h1 class="page-title">全部歌曲</h1>
          <p class="page-desc">本地音乐优先。文件只在本机读取，不上传。</p>
        </div>
        <div class="head-actions">
          <button class="btn btn--ghost" type="button" :disabled="scanning" @click="chooseFiles">
            选择文件
          </button>
          <button class="btn" type="button" :disabled="scanning" @click="chooseFolder">
            {{ scanning ? '扫描中…' : '导入文件夹' }}
          </button>
        </div>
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

      <div v-if="scanning && !library.tracks.length" class="panel">
        <p class="panel-title">正在扫描…</p>
        <p class="panel-text">
          {{ library.progress.parsed }} / {{ library.progress.total || '…' }} 首
          <template v-if="library.progress.current"> · {{ library.progress.current }}</template>
        </p>
        <div class="progress">
          <div class="progress-fill" :style="{ width: `${percent}%` }"></div>
        </div>
      </div>

      <template v-else-if="library.tracks.length">
        <div v-if="scanning" class="progress progress--inline">
          <div class="progress-fill" :style="{ width: `${percent}%` }"></div>
        </div>

        <div class="rows">
          <button
            v-for="(track, index) in library.tracks"
            :key="track.id"
            class="row"
            type="button"
            @click="play(index)"
          >
            <span class="idx">{{ index + 1 }}</span>
            <span class="song">
              <span class="cover">
                <img v-if="track.coverUrl" :src="track.coverUrl" alt="" loading="lazy" />
                <span v-else class="cover-ph">{{ track.format.slice(0, 3).toUpperCase() }}</span>
              </span>
              <span class="names">
                <span class="name">{{ track.title }}</span>
                <span class="sub">
                  {{ track.format.toUpperCase() }} · {{ formatFileSize(track.fileSize) }}
                </span>
              </span>
            </span>
            <span class="cell">{{ track.artist }}</span>
            <span class="cell">{{ track.album }}</span>
            <span class="time">{{ formatDuration(track.duration) }}</span>
          </button>
        </div>
      </template>

      <div v-else class="panel">
        <p class="panel-title">还没有音乐</p>
        <p class="panel-text">
          选择一个文件夹，把里面的 WAV / MP3 / FLAC
          加入曲库。曲库索引保存在本机，刷新后重新授权即可恢复。
        </p>
        <button class="btn" type="button" @click="chooseFolder">选择音乐文件夹</button>
        <p class="hint">支持 Chrome / Edge · 不上传文件</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.music-page {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 76px - 150px);
}

.tabs {
  display: flex;
  align-items: center;
  gap: 26px;
}

.tab {
  position: relative;
  padding: 2px 0 6px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 600;
  transition: color 0.12s ease;
}

.tab:hover,
.tab.is-active {
  color: var(--ink);
}

.tab.is-active::after {
  content: '';
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 2px;
  background: var(--ink);
}

.tab-mark {
  width: 10px;
  height: 10px;
  margin-left: auto;
  border: 1px solid var(--ink);
}

.subtabs {
  display: flex;
  gap: 18px;
  padding: 8px 0 6px;
}

.subtab {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 0.04em;
}

.subtab.is-active {
  color: var(--ink);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.playlist-layout {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 36px;
  flex: 1;
  min-height: 0;
}

.playlist-side {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 0;
}

.pl-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px;
  text-align: left;
  transition: background 0.12s ease;
}

.pl-item:hover {
  background: var(--soft);
}

.pl-item.is-active {
  background: #eef1f4;
}

.pl-cover {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  background: var(--soft);
  font-family: var(--font-display);
  font-size: 18px;
}

.pl-cover.liked {
  color: var(--accent);
  font-size: 22px;
}

.pl-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.pl-name {
  overflow: hidden;
  font-size: 13px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.pl-count {
  margin-top: 2px;
  font-size: 11px;
  color: var(--muted);
}

.pl-empty {
  margin: 0;
  padding: 10px 6px;
  color: #9ca3af;
  font-size: 11px;
}

.canvas {
  position: relative;
  min-height: 560px;
  height: 100%;
}

.canvas--full {
  margin-top: 24px;
  min-height: 620px;
}

.corner {
  position: absolute;
  width: 12px;
  height: 12px;
  border: 1px solid #cbd5e1;
}

.c-tl {
  top: 0;
  left: 0;
  border-right: 0;
  border-bottom: 0;
}

.c-tr {
  top: 0;
  right: 0;
  border-left: 0;
  border-bottom: 0;
}

.c-bl {
  bottom: 0;
  left: 0;
  border-top: 0;
  border-right: 0;
}

.c-br {
  right: 0;
  bottom: 0;
  border-top: 0;
  border-left: 0;
}

.diagonal {
  position: absolute;
  top: 50%;
  left: 4%;
  width: 92%;
  height: 1px;
  background: #cbd5e1;
  transform: rotate(-30deg);
}

.canvas-none {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
  font-family: var(--font-display);
  font-size: 12px;
  letter-spacing: 0.22em;
}

.canvas-none span {
  padding: 0 16px;
  background: var(--bg);
}

.local-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  padding-top: 24px;
}

.head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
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

.progress--inline {
  width: 100%;
  margin: 10px 0 6px;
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
  .playlist-layout {
    grid-template-columns: 1fr;
  }

  .canvas {
    min-height: 280px;
  }

  .local-head {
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
