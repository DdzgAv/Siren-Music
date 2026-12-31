<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { usePlaylistStore } from '@/stores/playlist'
import { useLocalImport } from '@/composables/useLocalImport'
import { useNotice } from '@/composables/useNotice'
import LocalLibrary from '@/components/library/LocalLibrary.vue'
import PlaylistCard from '@/components/library/PlaylistCard.vue'
import NoneCanvas from '@/components/library/NoneCanvas.vue'
import type { Track } from '@/core/source/types'

type TabId = 'home' | 'playlists' | 'favorites' | 'local'

const library = useLibraryStore()
const player = usePlayerStore()
const playlist = usePlaylistStore()
const { notify } = useNotice()
const {
  restoring, menuOpen, scanning, scanToastVisible, scanned, chooseFolder, chooseFiles,
  refreshFolders, restoreAccess, deleteLocalTrack,
} = useLocalImport()

const route = useRoute()
const router = useRouter()
const tab = computed<TabId>({
  get: () => tabs.find((item) => '#' + item.id === route.hash)?.id ?? 'home',
  set: (id) => void router.replace({ path: '/library', hash: id === 'home' ? '' : '#' + id }),
})
const draggingTrack = ref<string | null>(null)
const dragOverTrack = ref<string | null>(null)
const freshPlaylistId = ref<string | null>(null)
const tabs: Array<{ id: TabId; label: string }> = [
  { id: 'home', label: '首页' },
  { id: 'playlists', label: '歌单' },
  { id: 'favorites', label: '收藏' },
  { id: 'local', label: '本地管理' },
]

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

function renamePlaylist(id: string, name: string) {
  playlist.updatePlaylist(id, { name })
}

function setPlaylistCover(id: string, coverUrl: string) {
  playlist.updatePlaylist(id, { coverUrl })
}

function togglePlaylistFavorite(id: string) {
  playlist.togglePlaylistFavorite(id)
}

function removePlaylist(id: string) {
  playlist.removePlaylist(id)
  notify('歌单已删除')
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
  tab.value = 'playlists'
  freshPlaylistId.value = id
  window.setTimeout(() => {
    if (freshPlaylistId.value === id) freshPlaylistId.value = null
  }, 900)
  notify('已创建歌单')
}
</script>

<template>
  <section class="music-page">
    <div v-if="library.needsAccess" class="restore">
      <p class="restore-text">本地曲库 · {{ library.trackCount }} 首</p>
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
    </div>

    <Transition name="page-zoom" mode="out-in">
      <div :key="tab" class="tab-panel">
        <template v-if="tab === 'home'">
          <div v-if="player.queue.length === 0" class="canvas canvas--home">
            <NoneCanvas />
          </div>

          <div v-else class="home-grid">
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
        </template>

        <template v-else-if="tab === 'playlists'">
          <div v-if="playlist.playlists.length === 0" class="canvas canvas--full">
            <NoneCanvas />
          </div>

          <div v-else class="playlist-grid playlist-grid--page">
            <PlaylistCard
              v-for="item in playlist.playlists"
              :key="item.id"
              :playlist="item"
              :fresh="freshPlaylistId === item.id"
              @play="playPlaylist"
              @favorite="togglePlaylistFavorite"
              @rename="renamePlaylist"
              @cover="setPlaylistCover"
              @remove="removePlaylist"
            />
          </div>
        </template>

        <template v-else-if="tab === 'favorites'">
          <div
            v-if="likedTracks.length === 0 && likedPlaylists.length === 0"
            class="canvas canvas--full"
          >
            <NoneCanvas />
          </div>

          <div v-else class="home">
            <section v-if="likedTracks.length" class="home-section">
              <header class="home-head">
                <h2 class="home-title">收藏的歌曲</h2>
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
                <h2 class="home-title">收藏的歌单</h2>
                <span class="home-count">{{ likedPlaylists.length }} 个</span>
              </header>

              <div class="playlist-grid">
                <PlaylistCard
                  v-for="item in likedPlaylists"
                  :key="item.id"
                  :playlist="item"
                  @play="playPlaylist"
                  @favorite="togglePlaylistFavorite"
                  @rename="renamePlaylist"
                  @cover="setPlaylistCover"
                  @remove="removePlaylist"
                />
              </div>
            </section>
          </div>
        </template>

        <LocalLibrary
          v-else
          :show-scan="scanToastVisible"
          :scanned="scanned"
          @remove="deleteLocalTrack"
          @refresh="refreshFolders"
        >
          <div class="import-wrap">
            <button class="btn" type="button" :disabled="scanning" @click="menuOpen = !menuOpen">
              {{ scanning ? '扫描中…' : '导入' }}
            </button>
            <div v-if="menuOpen" class="import-menu" @click.stop>
              <button type="button" :disabled="scanning" @click="chooseFolder">导入文件夹</button>
              <button type="button" :disabled="scanning" @click="chooseFiles">选择文件</button>
            </div>
          </div>
        </LocalLibrary>
      </div>
    </Transition>
  </section>
</template>

<style scoped src="./LibraryView.css"></style>
<style scoped src="./LibraryCards.css"></style>

<style scoped>
.canvas--home {
  min-height: max(230px, calc(100dvh - 268px));
}
</style>
