<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getSource } from '@/core/source/registry'
import { usePlayerStore } from '@/stores/player'
import { useNotice } from '@/composables/useNotice'
import TrackList from '@/components/library/TrackList.vue'
import LoginDialog from '@/components/player/LoginDialog.vue'
import type { Artist, Track } from '@/core/source/types'

const route = useRoute()
const player = usePlayerStore()
const { notify } = useNotice()

const songs = ref<Track[]>([])
const total = ref(0)
const page = ref(1)
const artists = ref<Artist[]>([])
const selectedArtist = ref<Artist | null>(null)
const artistSongs = ref<Track[]>([])
const loading = ref(false)
const loadingMore = ref(false)
const artistLoading = ref(false)
const error = ref('')
const loginOpen = ref(false)
const loggedIn = ref(false)
const onlineReady = ref(false)

const keyword = computed(() => String(route.query.q ?? '').trim())
const visibleTracks = computed(() => (selectedArtist.value ? artistSongs.value : songs.value))
const remaining = computed(() => Math.max(total.value - songs.value.length, 0))

async function checkHealth() {
  try {
    const response = await fetch('/api/health')
    const data = (await response.json()) as { ok?: boolean; loggedIn?: boolean }
    onlineReady.value = Boolean(data.ok)
    loggedIn.value = Boolean(data.loggedIn)
  } catch {
    onlineReady.value = false
  }
}

async function runSearch(query: string) {
  selectedArtist.value = null
  artistSongs.value = []
  songs.value = []
  artists.value = []
  total.value = 0
  page.value = 1
  error.value = ''

  if (!query) return

  loading.value = true
  try {
    const source = getSource('kugou')
    if (!source?.searchPage) throw new Error('在线音源未注册')

    const [result, artistList] = await Promise.all([
      source.searchPage(query, 1),
      source.searchArtists ? source.searchArtists(query) : Promise.resolve([]),
    ])

    songs.value = result.tracks
    total.value = result.total
    artists.value = artistList

    if (result.tracks.length === 0 && artistList.length === 0) error.value = '没有找到结果'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '搜索失败'
  } finally {
    loading.value = false
  }
}

async function loadMore() {
  if (loadingMore.value || remaining.value === 0) return
  loadingMore.value = true
  try {
    const source = getSource('kugou')
    if (!source?.searchPage) return
    const next = page.value + 1
    const result = await source.searchPage(keyword.value, next)
    songs.value = [...songs.value, ...result.tracks]
    total.value = result.total
    page.value = next
  } catch (cause) {
    notify(cause instanceof Error ? cause.message : '加载失败')
  } finally {
    loadingMore.value = false
  }
}

async function selectArtist(artist: Artist) {
  if (selectedArtist.value?.id === artist.id) {
    selectedArtist.value = null
    artistSongs.value = []
    return
  }

  selectedArtist.value = artist
  artistLoading.value = true
  artistSongs.value = []

  try {
    const source = getSource('kugou')
    if (!source?.getArtistSongs) throw new Error('音源不支持歌手歌曲')
    artistSongs.value = await source.getArtistSongs(artist.id)
  } catch (cause) {
    notify(cause instanceof Error ? cause.message : '歌手歌曲加载失败')
  } finally {
    artistLoading.value = false
  }
}

function clearArtist() {
  selectedArtist.value = null
  artistSongs.value = []
}

function play(index: number) {
  void player.playQueue(visibleTracks.value, index)
}

function onLoginSuccess() {
  loggedIn.value = true
  notify('已登录酷狗音乐')
}

watch(keyword, (value) => void runSearch(value), { immediate: true })

watch(loginOpen, (open) => {
  if (!open) void checkHealth()
})

let healthTimer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  void checkHealth()
  healthTimer = setInterval(() => void checkHealth(), 5000)
})

onBeforeUnmount(() => {
  if (healthTimer) clearInterval(healthTimer)
})
</script>

<template>
  <section>
    <header class="head">
      <div>
        <p class="page-label">SEARCH / 在线搜索</p>
        <h1 class="page-title">{{ keyword ? `“${keyword}”` : '在线搜索' }}</h1>
        <p class="page-desc">
          <template v-if="selectedArtist">
            歌手：{{ selectedArtist.name }} · {{ artistSongs.length }} 首
          </template>
          <template v-else>
            共 {{ total }} 首 · 已显示 {{ songs.length }} 首 · 音源：酷狗音乐
          </template>
          <template v-if="!onlineReady"> · BFF 未连接</template>
        </p>
      </div>
      <button class="btn btn--ghost" type="button" @click="loginOpen = true">
        {{ loggedIn ? '已登录' : '登录酷狗' }}
      </button>
    </header>

    <section v-if="artists.length" class="artists">
      <p class="section-label">歌手</p>
      <div class="artist-row">
        <button
          v-for="artist in artists"
          :key="artist.id"
          class="artist-card"
          :class="{ 'is-active': selectedArtist?.id === artist.id }"
          type="button"
          @click="selectArtist(artist)"
        >
          <span class="artist-avatar">
            <img v-if="artist.avatar" :src="artist.avatar" alt="" loading="lazy" />
            <span v-else>{{ artist.name.slice(0, 1) }}</span>
          </span>
          <span class="artist-name">{{ artist.name }}</span>
          <span class="artist-meta">{{ artist.audioCount ?? 0 }} 首</span>
        </button>
      </div>
    </section>

    <div v-if="selectedArtist" class="selected">
      <span class="selected-avatar">
        <img v-if="selectedArtist.avatar" :src="selectedArtist.avatar" alt="" />
        <span v-else>{{ selectedArtist.name.slice(0, 1) }}</span>
      </span>
      <div class="selected-info">
        <p class="section-label">ARTIST</p>
        <h2 class="selected-name">{{ selectedArtist.name }}</h2>
        <p class="selected-meta">
          {{ selectedArtist.audioCount ?? 0 }} 首歌曲 · {{ selectedArtist.albumCount ?? 0 }} 张专辑
        </p>
      </div>
      <button class="btn btn--ghost" type="button" @click="clearArtist">返回搜索</button>
    </div>

    <p v-if="!onlineReady" class="notice">
      在线服务未启动：先运行 <code>pnpm server</code>，并确保 KuGouMusicApi 在 3000 端口。
    </p>
    <p v-else-if="!loggedIn" class="notice">
      未登录只能搜索；播放需要扫码登录（酷狗风控），播放失败会自动跳过。
    </p>

    <div v-if="loading || artistLoading" class="panel">
      <p class="panel-title">加载中…</p>
    </div>

    <div v-else-if="error && visibleTracks.length === 0" class="panel">
      <p class="panel-title">{{ error }}</p>
      <p v-if="error.includes('登录')" class="panel-text">扫码登录后重试。</p>
    </div>

    <TrackList v-else-if="visibleTracks.length" :tracks="visibleTracks" @play="play" />

    <div v-else class="panel">
      <p class="panel-title">输入关键词开始搜索</p>
      <p class="panel-text">在顶部 SEARCH 里输入歌曲、歌手或专辑，回车。</p>
    </div>

    <div v-if="!selectedArtist && remaining > 0" class="more">
      <button class="btn btn--ghost" type="button" :disabled="loadingMore" @click="loadMore">
        {{ loadingMore ? '加载中…' : `加载更多（还有 ${remaining} 首）` }}
      </button>
    </div>

    <LoginDialog :open="loginOpen" @close="loginOpen = false" @success="onLoginSuccess" />
  </section>
</template>

<style scoped>
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
}

.artists {
  margin-top: 24px;
}

.section-label {
  margin: 0 0 10px;
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.18em;
  color: var(--muted);
}

.artist-row {
  display: flex;
  gap: 22px;
  padding-bottom: 6px;
  overflow-x: auto;
  scrollbar-width: thin;
}

.artist-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  width: 92px;
  padding: 4px;
  text-align: center;
}

.artist-avatar {
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: var(--soft);
  overflow: hidden;
  transition:
    box-shadow 0.15s ease,
    transform 0.15s ease;
}

.artist-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.artist-avatar span {
  font-family: var(--font-display);
  font-size: 22px;
  color: var(--steel);
}

.artist-card:hover .artist-avatar {
  transform: translateY(-2px);
}

.artist-card.is-active .artist-avatar {
  box-shadow: 0 0 0 2px var(--ink);
}

.artist-name {
  width: 100%;
  overflow: hidden;
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.artist-meta {
  font-family: var(--font-display);
  font-size: 10px;
  color: var(--muted);
}

.selected {
  display: flex;
  align-items: center;
  gap: 18px;
  margin: 22px 0 6px;
  padding: 14px 16px;
  border: 1px solid var(--line);
}

.selected-avatar {
  display: grid;
  place-items: center;
  width: 84px;
  height: 84px;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: var(--soft);
  overflow: hidden;
}

.selected-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.selected-avatar span {
  font-family: var(--font-display);
  font-size: 26px;
  color: var(--steel);
}

.selected-info {
  flex: 1;
  min-width: 0;
}

.selected-name {
  margin: 2px 0;
  font-size: 22px;
}

.selected-meta {
  margin: 0;
  color: var(--muted);
  font-size: 11px;
}

.notice {
  margin: 18px 0 0;
  padding: 10px 12px;
  border-left: 2px solid var(--ink);
  background: var(--soft);
  color: var(--steel);
  font-size: 12px;
}

.notice code {
  padding: 1px 4px;
  background: #fff;
  font-size: 11px;
}

.more {
  display: flex;
  justify-content: center;
  padding: 20px 0 8px;
}
</style>
