<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { usePlaylistStore } from '@/stores/playlist'
import {
  isDirectoryPickerSupported,
  pickAudioFileHandles,
  pickAudioFiles,
  pickMusicDirectory,
} from '@/adapters/fs'
import { scanFiles, scanLocalDirectory } from '@/sources/local/scanner'
import { saveLibrarySnapshot } from '@/services/library-db'
import { getRoots } from '@/sources/local/roots'
import { getStandaloneFiles, rememberStandaloneFiles } from '@/sources/local/standalone'
import { getFileHandle, rememberFile } from '@/sources/local/file-index'
import {
  ensureReadPermission,
  rebuildFileIndex,
  restoreStandaloneHandles,
} from '@/sources/local/restore'
import { extractCoverDataUrl, withCoverDataUrls } from '@/services/cover-cache'
import { useNotice } from '@/composables/useNotice'
import TrackList from '@/components/library/TrackList.vue'
import PlaylistCard from '@/components/library/PlaylistCard.vue'
import NoneCanvas from '@/components/library/NoneCanvas.vue'
import type { Track } from '@/core/source/types'

type TabId = 'playlists' | 'favorites' | 'local'
type LocalView = 'all' | 'songs' | 'albums' | 'artists'

const library = useLibraryStore()
const player = usePlayerStore()
const playlist = usePlaylistStore()
const { notify } = useNotice()
const supported = isDirectoryPickerSupported()

const tab = ref<TabId>('playlists')
const restoring = ref(false)
const menuOpen = ref(false)
const draggingTrack = ref<string | null>(null)
const dragOverTrack = ref<string | null>(null)
const editorId = ref<string | null>(null)
const freshPlaylistId = ref<string | null>(null)
const coverInput = ref<HTMLInputElement | null>(null)
const editorDraft = ref({
  name: '',
  symbol: '',
  coverUrl: '',
  favorite: false,
})
const localView = ref<LocalView>('all')
const localFilter = ref<{ type: 'album' | 'artist'; value: string } | null>(null)
const scanToastVisible = ref(false)

const tabs: Array<{ id: TabId; label: string }> = [
  { id: 'playlists', label: '首页' },
  { id: 'favorites', label: '收藏' },
  { id: 'local', label: '本地管理' },
]

const scanning = computed(() => library.status === 'scanning')
const percent = computed(() => {
  const { total, parsed } = library.progress
  return total > 0 ? Math.round((parsed / total) * 100) : 0
})

const trackMap = computed(() => {
  const map = new Map<string, Track>()
  for (const track of library.tracks) map.set(track.id, track)
  for (const [id, track] of Object.entries(playlist.favoriteTracks)) map.set(id, track)
  for (const [id, track] of Object.entries(playlist.trackCache)) map.set(id, track)
  return map
})

const likedTracks = computed<Track[]>(() => {
  const result: Track[] = []
  for (const id of playlist.favorites) {
    const track = trackMap.value.get(id)
    if (track) result.push(track)
  }
  return result
})

const likedPlaylists = computed(() => playlist.favoritePlaylists)

const editorPlaylist = computed(() =>
  editorId.value ? playlist.getPlaylist(editorId.value) : undefined,
)

const localViews: Array<{ id: LocalView; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'albums', label: '专辑' },
  { id: 'artists', label: '歌手' },
  { id: 'songs', label: '歌曲' },
]

const localAlbums = computed(() => {
  const groups = new Map<string, { name: string; artist: string; coverUrl?: string; count: number }>()
  for (const track of library.tracks) {
    const name = track.album || '未知专辑'
    const group = groups.get(name) ?? {
      name,
      artist: track.artist || '未知艺术家',
      coverUrl: track.coverUrl,
      count: 0,
    }
    group.count += 1
    if (!group.coverUrl && track.coverUrl) group.coverUrl = track.coverUrl
    groups.set(name, group)
  }
  return [...groups.values()].sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'))
})

const localArtists = computed(() => {
  const groups = new Map<string, { name: string; avatar?: string; count: number }>()
  for (const track of library.tracks) {
    const name = track.artist || '未知艺术家'
    const group = groups.get(name) ?? { name, avatar: track.coverUrl, count: 0 }
    group.count += 1
    if (!group.avatar && track.coverUrl) group.avatar = track.coverUrl
    groups.set(name, group)
  }
  return [...groups.values()].sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'))
})

const localTracks = computed(() => {
  const filter = localFilter.value
  if (!filter) return library.tracks
  if (filter.type === 'album') {
    return library.tracks.filter((track) => (track.album || '未知专辑') === filter.value)
  }
  return library.tracks.filter((track) => (track.artist || '未知艺术家') === filter.value)
})

const localTitle = computed(() => localFilter.value?.value ?? '全部歌曲')


async function chooseFolder() {
  menuOpen.value = false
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
    await persistLibrary()
    const skipped = Math.max(total - tracks.length, 0)
    notify(
      added > 0
        ? `已添加 ${added} 首歌曲${skipped > 0 ? `，跳过 ${skipped} 个文件` : ''}`
        : '没有新的歌曲（可能已经导入过）',
    )
  } catch {
    library.setStatus('idle')
    notify('扫描失败，请重试')
  }
}

async function scanAndAdd(files: File[]) {
  if (files.length === 0) return

  library.beginScan()
  try {
    const tracks = await scanFiles(files, (progress) => library.updateScan(progress))
    const added = library.addTracks(tracks)
    await persistLibrary()
    notify(added > 0 ? `已添加 ${added} 首歌曲` : '没有新的歌曲（可能已经导入过）')
  } catch {
    library.setStatus('idle')
    notify('解析文件失败，请重试')
  }
}

async function chooseFiles() {
  if (scanning.value) return
  menuOpen.value = false

  try {
    const handles = await pickAudioFileHandles()

    // 不支持文件句柄的浏览器回退到 input，刷新后无法恢复授权
    if (handles === null) {
      await scanAndAdd(await pickAudioFiles())
      return
    }
    if (handles.length === 0) return

    const files: File[] = []
    const valid: typeof handles = []
    for (const handle of handles) {
      try {
        files.push(await handle.getFile())
        valid.push(handle)
        rememberFile(handle.name, handle)
      } catch {
        // 单个文件读取失败不影响其他文件
      }
    }

    rememberStandaloneFiles(valid)
    await scanAndAdd(files)
  } catch {
    notify('选择文件失败，请重试')
  }
}

function onDocumentClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (!target?.closest('.import-wrap')) menuOpen.value = false
}

let scanToastTimer: ReturnType<typeof setTimeout> | null = null

watch(
  scanning,
  (value) => {
    if (scanToastTimer) {
      clearTimeout(scanToastTimer)
      scanToastTimer = null
    }
    if (value) {
      scanToastVisible.value = true
      return
    }
    if (!scanToastVisible.value) return
    scanToastTimer = setTimeout(() => {
      scanToastVisible.value = false
      scanToastTimer = null
    }, 650)
  },
  { immediate: true },
)

onMounted(() => document.addEventListener('click', onDocumentClick))
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  if (scanToastTimer) clearTimeout(scanToastTimer)
})

async function persistLibrary() {
  const tracks = await withCoverDataUrls(library.tracks)
  try {
    await saveLibrarySnapshot({
      tracks,
      roots: getRoots(),
      files: getStandaloneFiles(),
      savedAt: Date.now(),
    })
  } catch {
    // 隐私模式等场景下写入失败，不影响当前会话
  }
}

async function recoverMissingCovers() {
  const missing = library.tracks.filter((track) => !track.coverUrl)
  if (missing.length === 0) return

  const covers = new Map<string, string>()
  let cursor = 0

  const worker = async () => {
    while (cursor < missing.length) {
      const track = missing[cursor]
      cursor += 1
      const handle = getFileHandle(track.nativeId)
      if (!handle) continue
      try {
        const dataUrl = await extractCoverDataUrl(await handle.getFile())
        if (dataUrl) covers.set(track.id, dataUrl)
      } catch {
        // 单个封面失败不影响恢复
      }
    }
  }

  await Promise.all(Array.from({ length: 4 }, worker))
  if (covers.size > 0) {
    library.applyCovers(covers)
    await persistLibrary()
  }
}

async function restoreAccess() {
  if (restoring.value) return
  const roots = getRoots()
  const files = getStandaloneFiles()
  if (roots.length === 0 && files.length === 0) {
    notify('没有可恢复的文件，请重新导入')
    return
  }

  restoring.value = true
  try {
    let granted = 0
    for (const root of roots) {
      if (await ensureReadPermission(root)) granted += 1
    }
    const fileCount = await restoreStandaloneHandles(files)
    if (granted === 0 && fileCount === 0) {
      notify('未获得文件访问权限')
      return
    }
    const count = await rebuildFileIndex(roots, library.tracks)
    await recoverMissingCovers()
    library.setNeedsAccess(false)
    notify(`已恢复 ${granted} 个文件夹、${count + fileCount} 个文件`)
  } catch {
    notify('恢复访问失败，请重新导入')
  } finally {
    restoring.value = false
  }
}

function setLocalView(view: LocalView) {
  localView.value = view
  if (view === 'all' || view === 'songs') localFilter.value = null
}

function selectLocalAll() {
  localFilter.value = null
  localView.value = 'all'
}

function selectAlbum(name: string) {
  localFilter.value = { type: 'album', value: name }
  localView.value = 'all'
}

function selectArtist(name: string) {
  localFilter.value = { type: 'artist', value: name }
  localView.value = 'all'
}

function playLocal(index: number) {
  void player.playQueue(localTracks.value, index)
}

function deleteLocalTrack(index: number) {
  const track = localTracks.value[index]
  if (!track) return
  library.removeTrack(track.id)
  void persistLibrary()
  notify(`已从曲库移除「${track.title}」`)
}

function playLiked(index: number) {
  void player.playQueue(likedTracks.value, index)
}

function playPlaylist(id: string) {
  const target = playlist.getPlaylist(id)
  if (!target) return
  const tracks = target.trackIds
    .map((trackId) => trackMap.value.get(trackId))
    .filter((track): track is Track => Boolean(track))
  if (tracks.length === 0) {
    notify('这个歌单里还没有歌曲')
    return
  }
  void player.playQueue(tracks, 0)
}

function removeLiked(track: Track) {
  playlist.toggleFavorite(track)
}

function openEditor(id: string) {
  const target = playlist.getPlaylist(id)
  if (!target) return
  editorId.value = id
  editorDraft.value = {
    name: target.name,
    symbol: target.symbol || '合',
    coverUrl: target.coverUrl || '',
    favorite: Boolean(target.favorite),
  }
}

function closeEditor() {
  editorId.value = null
}

function saveEditor() {
  const id = editorId.value
  if (!id) return
  playlist.updatePlaylist(id, {
    name: editorDraft.value.name,
    symbol: editorDraft.value.symbol,
    coverUrl: editorDraft.value.coverUrl,
    favorite: editorDraft.value.favorite,
  })
  editorId.value = null
  notify('歌单已更新')
}

function pickCover() {
  coverInput.value?.click()
}

function onCoverChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    editorDraft.value.coverUrl = String(reader.result || '')
  }
  reader.readAsDataURL(file)
  input.value = ''
}

function togglePlaylistFavorite(id: string) {
  playlist.togglePlaylistFavorite(id)
}

function resetDrag() {
  draggingTrack.value = null
  dragOverTrack.value = null
}

function onDragStart(track: Track, event: DragEvent) {
  draggingTrack.value = track.id
  dragOverTrack.value = null
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
    event.dataTransfer.setData('text/plain', track.id)
  }
}

function onDragOver(track: Track, event: DragEvent) {
  if (!draggingTrack.value || draggingTrack.value === track.id) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  dragOverTrack.value = track.id
}

function onDragLeave(track: Track) {
  if (dragOverTrack.value === track.id) dragOverTrack.value = null
}

function onDrop(target: Track, event: DragEvent) {
  event.preventDefault()
  const sourceId = draggingTrack.value
  const source = player.queue.find((track) => track.id === sourceId)
  resetDrag()
  if (!source || source.id === target.id) return

  const id = playlist.mergeTracks([source.id, target.id], [source, target])
  freshPlaylistId.value = id
  window.setTimeout(() => {
    if (freshPlaylistId.value === id) freshPlaylistId.value = null
  }, 900)
  openEditor(id)
  notify('已合并为新歌单，可以改名和换封面')
}
</script>

<template>
  <section class="music-page">
    <div v-if="library.needsAccess" class="restore">
      <p class="restore-text">
        已从本地缓存恢复 {{ library.trackCount }} 首歌曲。浏览器需要重新授权文件访问，才能播放。
      </p>
      <button class="btn" type="button" :disabled="restoring" @click="restoreAccess">
        {{ restoring ? '恢复中…' : '恢复访问' }}
      </button>
    </div>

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

    <Transition name="page-zoom" mode="out-in">
      <div :key="tab" class="tab-panel">
        <template v-if="tab === 'playlists'">
          <div
            v-if="player.queue.length === 0 && playlist.playlists.length === 0"
            class="canvas canvas--home"
          >
            <NoneCanvas />
          </div>

          <div v-else class="home">
            <section v-if="player.queue.length" class="home-section">
              <header class="home-head">
                <div>
                  <p class="page-label">NOW PLAYING</p>
                  <h2 class="home-title">播放队列</h2>
                </div>
                <span class="home-count">{{ player.queue.length }} 首</span>
              </header>

              <div class="queue-grid">
                <button
                  v-for="(track, index) in player.queue"
                  :key="track.id"
                  class="queue-card"
                  :class="{
                    'is-active': index === player.index,
                    'is-dragging': draggingTrack === track.id,
                    'is-drop-target': dragOverTrack === track.id,
                  }"
                  type="button"
                  draggable="true"
                  @dragstart="onDragStart(track, $event)"
                  @dragover="onDragOver(track, $event)"
                  @dragleave="onDragLeave(track)"
                  @drop="onDrop(track, $event)"
                  @click="player.playAt(index)"
                >
                  <span class="queue-cover">
                    <img v-if="track.coverUrl" :src="track.coverUrl" alt="" loading="lazy" />
                    <span v-else>{{ track.format?.slice(0, 3).toUpperCase() || 'MUSIC' }}</span>
                    <span v-if="index === player.index" class="queue-badge">PLAYING</span>
                  </span>
                  <span class="queue-info">
                    <span class="queue-name">{{ track.title }}</span>
                    <span class="queue-artist">{{ track.artist }}</span>
                  </span>
                </button>
              </div>

              <p class="home-hint">拖动一张封面到另一张上，可合并成歌单</p>
            </section>

            <section v-if="playlist.playlists.length" class="home-section">
              <header class="home-head">
                <div>
                  <p class="page-label">PLAYLISTS</p>
                  <h2 class="home-title">我的歌单</h2>
                </div>
                <span class="home-count">{{ playlist.playlists.length }} 个</span>
              </header>

              <div class="playlist-grid">
                <PlaylistCard
                  v-for="item in playlist.playlists"
                  :key="item.id"
                  :playlist="item"
                  :fresh="freshPlaylistId === item.id"
                  @play="playPlaylist"
                  @favorite="togglePlaylistFavorite"
                  @edit="openEditor"
                />
              </div>
            </section>
          </div>
        </template>

        <template v-else-if="tab === 'favorites'">
          <header class="pl-head pl-head--block">
            <div>
              <p class="page-label">FAVORITES</p>
              <h2 class="pl-title">我的收藏</h2>
              <p class="pl-sub">
                {{ likedTracks.length }} 首歌曲 · {{ likedPlaylists.length }} 个歌单
              </p>
            </div>
          </header>

          <div
            v-if="likedTracks.length === 0 && likedPlaylists.length === 0"
            class="canvas canvas--full"
          >
            <NoneCanvas />
          </div>

          <div v-else class="home">
            <section v-if="likedTracks.length" class="home-section">
              <header class="home-head">
                <div>
                  <p class="page-label">SONGS</p>
                  <h2 class="home-title">收藏的歌曲</h2>
                </div>
                <span class="home-count">{{ likedTracks.length }} 首</span>
              </header>

              <div class="queue-grid">
                <button
                  v-for="(track, index) in likedTracks"
                  :key="track.id"
                  class="queue-card"
                  type="button"
                  @click="playLiked(index)"
                >
                  <span class="queue-cover">
                    <img v-if="track.coverUrl" :src="track.coverUrl" alt="" loading="lazy" />
                    <span v-else>{{ track.format?.slice(0, 3).toUpperCase() || 'MUSIC' }}</span>
                  </span>
                  <span class="queue-info">
                    <span class="queue-name">{{ track.title }}</span>
                    <span class="queue-artist">{{ track.artist }}</span>
                  </span>
                  <span class="liked-heart" role="button" aria-label="取消收藏" @click.stop="removeLiked(track)">
                    ♥
                  </span>
                </button>
              </div>
            </section>

            <section v-if="likedPlaylists.length" class="home-section">
              <header class="home-head">
                <div>
                  <p class="page-label">PLAYLISTS</p>
                  <h2 class="home-title">收藏的歌单</h2>
                </div>
                <span class="home-count">{{ likedPlaylists.length }} 个</span>
              </header>

              <div class="playlist-grid">
                <PlaylistCard
                  v-for="item in likedPlaylists"
                  :key="item.id"
                  :playlist="item"
                  @play="playPlaylist"
                  @favorite="togglePlaylistFavorite"
                  @edit="openEditor"
                />
              </div>
            </section>
          </div>
        </template>

    <template v-else>
      <header class="local-head">
        <div>
          <p class="page-label">LOCAL / 本地管理</p>
          <h1 class="page-title">{{ localTitle }}</h1>
          <p class="page-desc">本地音乐优先。文件只在本机读取，不上传。</p>
        </div>
        <div class="head-actions">
          <div class="import-wrap">
            <button class="btn" type="button" :disabled="scanning" @click="menuOpen = !menuOpen">
              {{ scanning ? '扫描中…' : '导入' }}
            </button>
            <div v-if="menuOpen" class="import-menu" @click.stop>
              <button type="button" :disabled="scanning" @click="chooseFolder">导入文件夹</button>
              <button type="button" :disabled="scanning" @click="chooseFiles">选择文件</button>
            </div>
          </div>
        </div>
      </header>

      <div class="local-filters" role="tablist" aria-label="本地管理视图">
        <button
          v-for="view in localViews"
          :key="view.id"
          class="local-filter"
          :class="{ 'is-active': localView === view.id }"
          type="button"
          role="tab"
          :aria-selected="localView === view.id"
          @click="setLocalView(view.id)"
        >
          {{ view.label }}
        </button>
        <span class="filter-spacer"></span>
        <span v-if="localFilter" class="filter-current">
          {{ localFilter.type === 'album' ? '专辑' : '歌手' }} / {{ localFilter.value }}
        </span>
      </div>

      <div class="local-layout">
        <aside class="local-side">
          <p class="side-label">音乐库</p>
          <button
            class="side-entry"
            :class="{ 'is-active': !localFilter }"
            type="button"
            @click="selectLocalAll"
          >
            <span class="side-icon">≡</span>
            <span class="side-name">全部歌曲</span>
            <span class="side-count">{{ library.trackCount }}</span>
          </button>

          <template v-if="localAlbums.length">
            <p class="side-label">专辑</p>
            <button
              v-for="album in localAlbums"
              :key="album.name"
              class="side-entry side-entry--album"
              :class="{
                'is-active': localFilter?.type === 'album' && localFilter.value === album.name,
              }"
              type="button"
              @click="selectAlbum(album.name)"
            >
              <span class="side-cover">
                <img v-if="album.coverUrl" :src="album.coverUrl" alt="" loading="lazy" />
                <span v-else>{{ album.name.slice(0, 1) }}</span>
              </span>
              <span class="side-name">{{ album.name }}</span>
              <span class="side-count">{{ album.count }}</span>
            </button>
          </template>
        </aside>

        <div class="local-main">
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

            <div v-if="localView === 'albums'" class="local-grid">
              <button
                v-for="album in localAlbums"
                :key="album.name"
                class="album-card"
                type="button"
                @click="selectAlbum(album.name)"
              >
                <span class="album-cover">
                  <img v-if="album.coverUrl" :src="album.coverUrl" alt="" loading="lazy" />
                  <span v-else>{{ album.name.slice(0, 1) }}</span>
                </span>
                <span class="album-name">{{ album.name }}</span>
                <span class="album-meta">{{ album.artist }} · {{ album.count }} 首</span>
              </button>
            </div>

            <div v-else-if="localView === 'artists'" class="local-grid local-grid--artists">
              <button
                v-for="artist in localArtists"
                :key="artist.name"
                class="album-card artist-card"
                type="button"
                @click="selectArtist(artist.name)"
              >
                <span class="artist-avatar">
                  <img v-if="artist.avatar" :src="artist.avatar" alt="" loading="lazy" />
                  <span v-else>{{ artist.name.slice(0, 1) }}</span>
                </span>
                <span class="album-name">{{ artist.name }}</span>
                <span class="album-meta">{{ artist.count }} 首</span>
              </button>
            </div>

            <template v-else>
              <div v-if="localTracks.length" class="list-head" aria-hidden="true">
                <span>#</span>
                <span>标题</span>
                <span>艺术家</span>
                <span>专辑</span>
                <span>时长</span>
              </div>

              <TrackList
                v-if="localTracks.length"
                :tracks="localTracks"
                swipe-delete
                @play="playLocal"
                @delete="deleteLocalTrack"
              />

              <div v-else class="panel">
                <p class="panel-title">这个筛选下还没有歌曲</p>
                <p class="panel-text">点左侧「全部歌曲」回到完整曲库。</p>
              </div>
            </template>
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
        </div>
      </div>
        </template>
      </div>
    </Transition>

    <Transition name="scan-toast">
      <div v-if="scanToastVisible" class="scan-toast" role="status">
        <span class="scan-pulse" aria-hidden="true"></span>
        <span>已扫描 <strong :key="library.progress.parsed">{{ library.progress.parsed }}</strong> 首</span>
      </div>
    </Transition>

    <Teleport to="body">
      <div v-if="editorPlaylist" class="editor-overlay" @click.self="closeEditor">
        <section class="editor" role="dialog" aria-modal="true">
          <header class="editor-head">
            <div>
              <p class="page-label">PLAYLIST</p>
              <h2 class="editor-title">编辑歌单</h2>
            </div>
            <button class="editor-close" type="button" aria-label="关闭" @click="closeEditor">×</button>
          </header>

          <div class="editor-body">
            <button class="editor-cover" type="button" @click="pickCover">
              <img v-if="editorDraft.coverUrl" :src="editorDraft.coverUrl" alt="" />
              <span v-else>{{ editorDraft.symbol || '合' }}</span>
              <span class="editor-cover-hint">换封面</span>
            </button>

            <div class="editor-fields">
              <label class="editor-field">
                <span>歌单名</span>
                <input v-model="editorDraft.name" type="text" maxlength="24" />
              </label>
              <label class="editor-field">
                <span>占位字符（最多 2 个）</span>
                <input v-model="editorDraft.symbol" type="text" maxlength="2" />
              </label>
              <div class="editor-actions">
                <button
                  class="btn btn--ghost"
                  type="button"
                  :class="{ 'is-favorite': editorDraft.favorite }"
                  @click="editorDraft.favorite = !editorDraft.favorite"
                >
                  ♥ {{ editorDraft.favorite ? '已收藏歌单' : '收藏歌单' }}
                </button>
                <button class="btn btn--ghost" type="button" @click="pickCover">▣ 选择图片</button>
              </div>
            </div>
          </div>

          <footer class="editor-foot">
            <button class="btn btn--ghost" type="button" @click="closeEditor">取消</button>
            <button class="btn" type="button" @click="saveEditor">保存</button>
          </footer>

          <input
            ref="coverInput"
            type="file"
            accept="image/*"
            hidden
            @change="onCoverChange"
          />
        </section>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.music-page {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 76px - 150px);
}

.restore {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  background: var(--soft);
}

.restore-text {
  margin: 0;
  color: var(--steel);
  font-size: 12px;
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

.subtabs-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}

.subtabs {
  display: flex;
  align-items: center;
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

.new-playlist {
  margin-left: auto;
}

.new-btn {
  color: var(--muted);
  font-size: 11px;
}

.new-btn:hover {
  color: var(--ink);
}

.new-input {
  width: 180px;
  height: 26px;
  padding: 0 8px;
  border: 1px solid var(--ink);
  outline: 0;
  font-size: 11px;
}

.playlist-layout.is-blank {
  display: block;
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

.pl-empty--main {
  padding: 32px 0;
}

.canvas {
  position: relative;
  min-height: 560px;
  height: 100%;
}

.canvas--full {
  margin-top: 20px;
  min-height: 560px;
}









.playlist-main {
  min-width: 0;
  padding-top: 4px;
}

.pl-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding-bottom: 16px;
}

.pl-head--block {
  padding-top: 20px;
}

.pl-title {
  margin: 6px 0 2px;
  font-size: 24px;
  line-height: 1.2;
}

.pl-sub {
  margin: 0;
  color: var(--muted);
  font-size: 11px;
}

.pl-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pl-actions .btn {
  height: 32px;
  padding: 0 14px;
  font-size: 11px;
}

.import-wrap {
  position: relative;
}

.import-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 20;
  min-width: 150px;
  border: 1px solid var(--line);
  background: #fff;
  box-shadow: 0 10px 28px rgb(17 24 39 / 12%);
}

.import-menu button {
  display: block;
  width: 100%;
  padding: 10px 12px;
  font-size: 12px;
  text-align: left;
}

.import-menu button:hover {
  background: var(--soft);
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

.progress {
  width: min(420px, 100%);
  height: 2px;
  margin: 0 auto;
  background: var(--line);
}

.progress--inline {
  width: 100%;
  margin: 10px 0 6px;
}

.progress-fill {
  height: 100%;
  background: var(--ink);
  transition: width 0.2s ease;
}

.btn:disabled {
  cursor: default;
  opacity: 0.5;
}

.btn:disabled:hover {
  background: var(--ink);
  color: #fff;
}

.tab-panel {
  min-width: 0;
}

.page-zoom-enter-active,
.page-zoom-leave-active {
  transition:
    opacity 0.24s ease,
    transform 0.3s cubic-bezier(0.22, 0.61, 0.36, 1),
    filter 0.3s ease;
}

.page-zoom-enter-from {
  opacity: 0;
  filter: blur(10px);
  transform: scale(0.965);
}

.page-zoom-leave-to {
  opacity: 0;
  filter: blur(10px);
  transform: scale(1.035);
}

.local-filters {
  display: flex;
  align-items: center;
  gap: 22px;
  margin-top: 18px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
}

.local-filter {
  position: relative;
  padding: 2px 0 7px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
}

.local-filter:hover,
.local-filter.is-active {
  color: var(--ink);
}

.local-filter.is-active::after {
  content: '';
  position: absolute;
  right: 0;
  bottom: -9px;
  left: 0;
  height: 2px;
  background: var(--ink);
}

.filter-spacer {
  flex: 1;
}

.filter-current {
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.08em;
  color: var(--muted);
}

.local-layout {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 30px;
  align-items: start;
  margin-top: 16px;
}

.local-side {
  position: sticky;
  top: 96px;
  max-height: calc(100vh - 260px);
  padding-right: 6px;
  overflow-y: auto;
  scrollbar-width: thin;
}

.side-label {
  margin: 16px 0 6px;
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.16em;
  color: var(--muted);
  text-transform: uppercase;
}

.side-label:first-child {
  margin-top: 0;
}

.side-entry {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 7px 9px;
  color: var(--steel);
  font-size: 12px;
  text-align: left;
  transition:
    background 0.12s ease,
    color 0.12s ease;
}

.side-entry:hover {
  color: var(--ink);
  background: var(--soft);
}

.side-entry.is-active {
  color: var(--ink);
  background: var(--soft);
  box-shadow: inset 2px 0 0 var(--ink);
}

.side-icon {
  width: 18px;
  font-family: var(--font-display);
  font-size: 14px;
  text-align: center;
}

.side-cover {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 9px;
  color: var(--muted);
}

.side-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.side-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.side-count {
  font-family: var(--font-display);
  font-size: 9px;
  color: var(--muted);
}

.local-main {
  min-width: 0;
}

.local-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 22px 18px;
  padding: 8px 0 24px;
}

.album-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  text-align: left;
}

.album-cover {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 22px;
  color: var(--muted);
}

.album-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.25s ease;
}

.album-card:hover .album-cover img {
  transform: scale(1.035);
}

.album-name {
  margin-top: 8px;
  overflow: hidden;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.album-meta {
  margin-top: 2px;
  overflow: hidden;
  color: var(--muted);
  font-size: 10px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.artist-avatar {
  display: grid;
  place-items: center;
  width: 78%;
  aspect-ratio: 1;
  margin: 0 auto;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: var(--soft);
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 24px;
  color: var(--muted);
}

.artist-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.artist-card {
  text-align: center;
}

.artist-card .album-name,
.artist-card .album-meta {
  text-align: center;
}

.scan-toast {
  position: fixed;
  top: 45%;
  left: 52%;
  z-index: 32;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 18px;
  background: var(--ink);
  color: #fff;
  font-size: 12px;
  letter-spacing: 0.06em;
  box-shadow: 6px 8px 0 rgb(17 24 39 / 12%);
  transform: translate(-50%, -50%) rotate(-3deg);
  pointer-events: none;
}

.scan-toast strong {
  display: inline-block;
  min-width: 2ch;
  font-weight: 700;
  text-align: right;
  animation: scan-count-pop 0.18s ease;
}

.scan-pulse {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #fff;
  animation: scan-pulse 0.9s ease-in-out infinite;
}

.scan-toast-enter-active,
.scan-toast-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.28s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.scan-toast-enter-from,
.scan-toast-leave-to {
  opacity: 0;
  transform: translate(-50%, -50%) rotate(-8deg) scale(0.86);
}

@keyframes scan-count-pop {
  0% {
    transform: translateY(-4px);
    opacity: 0.4;
  }

  100% {
    transform: translateY(0);
    opacity: 1;
  }
}

@keyframes scan-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }

  50% {
    opacity: 0.35;
    transform: scale(0.7);
  }
}

@media (max-width: 1100px) {
  .local-layout {
    grid-template-columns: 190px minmax(0, 1fr);
    gap: 20px;
  }
}

.canvas--home {
  min-height: calc(100vh - 260px);
}

.home {
  display: flex;
  flex-direction: column;
  gap: 34px;
  padding-top: 18px;
}

.home-section {
  min-width: 0;
}

.home-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 14px;
}

.home-title {
  margin: 2px 0 0;
  font-size: 20px;
  line-height: 1.3;
}

.home-count {
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--muted);
}

.home-hint {
  margin: 14px 0 0;
  font-size: 10px;
  color: var(--muted);
}

.queue-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 24px 18px;
}

.queue-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  text-align: left;
}

.queue-cover {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
  transition:
    border-color 0.15s ease,
    transform 0.2s ease,
    outline-color 0.15s ease;
}

.queue-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.queue-cover > span:not(.queue-badge) {
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.1em;
  color: var(--muted);
}

.queue-card:hover .queue-cover {
  border-color: var(--ink);
  transform: translateY(-2px);
}

.queue-card.is-active .queue-cover {
  outline: 2px solid var(--ink);
  outline-offset: 3px;
}

.queue-card.is-drop-target .queue-cover {
  outline: 2px dashed var(--ink);
  outline-offset: 3px;
  transform: scale(1.06);
}

.queue-card.is-dragging {
  opacity: 0.4;
}

.queue-badge {
  position: absolute;
  bottom: 6px;
  left: 6px;
  padding: 2px 5px;
  background: var(--ink);
  color: #fff;
  font-family: var(--font-display);
  font-size: 8px;
  letter-spacing: 0.1em;
}

.queue-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  margin-top: 8px;
}

.queue-name {
  overflow: hidden;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.queue-artist {
  overflow: hidden;
  color: var(--muted);
  font-size: 10px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.liked-heart {
  position: absolute;
  top: 6px;
  right: 6px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line);
  background: rgb(255 255 255 / 92%);
  color: var(--accent);
  font-size: 12px;
  line-height: 1;
}

.playlist-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
  gap: 24px 18px;
}

.editor-overlay {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgb(17 24 39 / 35%);
}

.editor {
  width: min(540px, 100%);
  border: 1px solid var(--line);
  background: var(--bg);
  box-shadow: 0 24px 64px rgb(17 24 39 / 18%);
}

.editor-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px 20px 0;
}

.editor-title {
  margin: 4px 0 0;
  font-size: 18px;
}

.editor-close {
  width: 28px;
  height: 28px;
  color: var(--muted);
  font-size: 18px;
  line-height: 1;
}

.editor-body {
  display: flex;
  gap: 22px;
  padding: 18px 20px;
}

.editor-cover {
  position: relative;
  display: grid;
  place-items: center;
  width: 160px;
  height: 160px;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
}

.editor-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.editor-cover > span:first-child {
  font-family: var(--font-display);
  font-size: 54px;
  line-height: 1;
  color: var(--steel);
}

.editor-cover-hint {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 4px 0;
  background: rgb(17 24 39 / 72%);
  color: #fff;
  font-size: 9px;
  text-align: center;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.editor-cover:hover .editor-cover-hint {
  opacity: 1;
}

.editor-fields {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.editor-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 10px;
  color: var(--muted);
}

.editor-field input {
  height: 34px;
  padding: 0 9px;
  border: 1px solid var(--line);
  outline: 0;
  font-size: 12px;
}

.editor-field input:focus {
  border-color: var(--ink);
}

.editor-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.editor-actions .btn {
  height: 30px;
  padding: 0 10px;
  font-size: 10px;
}

.editor-actions .btn.is-favorite {
  border-color: var(--accent);
  color: var(--accent);
}

.editor-foot {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 20px;
  border-top: 1px solid var(--line);
}

@media (max-width: 900px) {
  .editor-body {
    flex-direction: column;
    align-items: center;
  }

  .editor-fields {
    width: 100%;
  }

  .queue-grid,
  .playlist-grid {
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  }
}

@media (max-width: 900px) {
  .playlist-layout {
    grid-template-columns: 1fr;
  }

  .canvas {
    min-height: 280px;
  }

  .local-head,
  .pl-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .local-layout {
    grid-template-columns: 1fr;
  }

  .local-side {
    position: static;
    max-height: none;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
  }

  .side-label {
    width: 100%;
    margin-top: 8px;
  }

  .side-entry {
    width: auto;
    max-width: 180px;
  }

  .local-grid {
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  }

  .list-head {
    grid-template-columns: 32px minmax(0, 2fr) minmax(0, 1.4fr) 50px;
  }

  .list-head span:nth-child(4) {
    display: none;
  }
}
</style>
