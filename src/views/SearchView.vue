<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getSource } from '@/core/source/registry'
import { usePlayerStore } from '@/stores/player'
import { useNotice } from '@/composables/useNotice'
import TrackList from '@/components/library/TrackList.vue'
import LoginDialog from '@/components/player/LoginDialog.vue'
import type { Track } from '@/core/source/types'

const route = useRoute()
const player = usePlayerStore()
const { notify } = useNotice()

const results = ref<Track[]>([])
const loading = ref(false)
const error = ref('')
const loginOpen = ref(false)
const loggedIn = ref(false)
const onlineReady = ref(false)

const keyword = computed(() => String(route.query.q ?? '').trim())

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
  if (!query) {
    results.value = []
    error.value = ''
    return
  }

  loading.value = true
  error.value = ''
  try {
    const source = getSource('kugou')
    if (!source?.search) throw new Error('在线音源未注册')
    const tracks = await source.search(query)
    results.value = tracks
    if (tracks.length === 0) error.value = '没有找到结果'
  } catch (cause) {
    results.value = []
    error.value = cause instanceof Error ? cause.message : '搜索失败'
  } finally {
    loading.value = false
  }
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

function play(index: number) {
  void player.playQueue(results.value, index)
}

function onLoginSuccess() {
  loggedIn.value = true
  notify('已登录酷狗音乐')
}
</script>

<template>
  <section>
    <header class="head">
      <div>
        <p class="page-label">SEARCH / 在线搜索</p>
        <h1 class="page-title">{{ keyword ? `“${keyword}”` : '在线搜索' }}</h1>
        <p class="page-desc">
          {{ results.length }} 个结果 · 音源：酷狗音乐
          <template v-if="!onlineReady"> · BFF 未连接</template>
        </p>
      </div>
      <button class="btn btn--ghost" type="button" @click="loginOpen = true">
        {{ loggedIn ? '已登录' : '登录酷狗' }}
      </button>
    </header>

    <p v-if="!onlineReady" class="notice">
      在线服务未启动：先运行 <code>pnpm server</code>，并确保 KuGouMusicApi 在 3000 端口。
    </p>
    <p v-else-if="!loggedIn" class="notice">
      未登录只能搜索；播放需要扫码登录（酷狗风控），播放失败会自动跳过。
    </p>

    <div v-if="loading" class="panel">
      <p class="panel-title">搜索中…</p>
    </div>

    <div v-else-if="error" class="panel">
      <p class="panel-title">{{ error }}</p>
      <p v-if="error.includes('登录')" class="panel-text">扫码登录后重试。</p>
    </div>

    <TrackList v-else-if="results.length" :tracks="results" @play="play" />

    <div v-else class="panel">
      <p class="panel-title">输入关键词开始搜索</p>
      <p class="panel-text">在顶部 SEARCH 里输入歌曲、歌手或专辑，回车。</p>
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
</style>
