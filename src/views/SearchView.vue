<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useOnlineSearch } from '@/composables/useOnlineSearch'
import { usePlayerStore } from '@/stores/player'
import { useNotice } from '@/composables/useNotice'
import TrackList from '@/components/library/TrackList.vue'
import LoginDialog from '@/components/player/LoginDialog.vue'

const route = useRoute()
const player = usePlayerStore()
const { notify } = useNotice()

const loginOpen = ref(false)
const loggedIn = ref(false)
const onlineReady = ref(false)

const keyword = computed(() => String(route.query.q ?? '').trim())
const {
  songs, total, artists, selectedArtist, artistSongs, loading, loadingMore, artistLoading, error,
  visibleTracks, remaining, loadMore, selectArtist, clearArtist,
} = useOnlineSearch(keyword)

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

function play(index: number) {
  void player.playQueue(visibleTracks.value, index)
}

function onLoginSuccess() {
  loggedIn.value = true
  notify('已登录酷狗音乐')
}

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
