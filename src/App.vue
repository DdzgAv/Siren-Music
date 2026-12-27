<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import TopBar from '@/components/layout/TopBar.vue'
import PlayerBar from '@/components/layout/PlayerBar.vue'
import QueuePanel from '@/components/player/QueuePanel.vue'
import VideoLayer from '@/components/player/VideoLayer.vue'
import VideoDialog from '@/components/player/VideoDialog.vue'
import { bilibiliAccount } from '@/adapters/video/bilibili'
import AppNotice from '@/components/common/AppNotice.vue'
import { usePlayerShortcuts } from '@/composables/usePlayerShortcuts'
import { useQueueCovers } from '@/composables/useQueueCovers'
import { loadLibrarySnapshot } from '@/services/library-db'
import { restoreRoots } from '@/sources/local/roots'
import { restoreStandaloneFiles } from '@/sources/local/standalone'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { loadPlayerSnapshot } from '@/services/player-storage'
import { useNotice } from '@/composables/useNotice'

const route = useRoute()
const immersive = computed(() => Boolean(route.meta.immersive))
const library = useLibraryStore()
const player = usePlayerStore()
const { notify } = useNotice()

usePlayerShortcuts()
useQueueCovers()

const loginCheck = new AbortController()
let persistTimer: ReturnType<typeof setInterval> | null = null

function onPageHide() {
  player.persistNow()
}

onBeforeUnmount(() => {
  loginCheck.abort()
  if (persistTimer) clearInterval(persistTimer)
  window.removeEventListener('pagehide', onPageHide)
})

onMounted(async () => {
  // 即使只听歌也续期本机登录标识，网关离线时不阻塞本地播放。
  void bilibiliAccount('session', loginCheck.signal).catch(() => {})
  const snapshot = loadPlayerSnapshot()
  if (snapshot) player.restore(snapshot)

  persistTimer = setInterval(() => {
    if (player.current) player.persistNow()
  }, 5000)
  window.addEventListener('pagehide', onPageHide)

  try {
    const snapshot = await loadLibrarySnapshot()
    if (!snapshot?.tracks?.length) return
    restoreRoots(snapshot.roots ?? [], snapshot.rootKeys)
    restoreStandaloneFiles(snapshot.files ?? [], snapshot.fileKeys)
    const restorable = (snapshot.roots?.length ?? 0) + (snapshot.files?.length ?? 0)
    library.setRestored(snapshot.tracks, restorable > 0)
    if (restorable === 0) {
      notify('曲库已恢复，但旧快照没有文件授权，请重新导入一次')
    }
  } catch {
    // 首次启动或 IndexedDB 不可用时忽略
  }
})
</script>

<template>
  <div class="app-shell">
    <TopBar v-if="!immersive" />
    <main class="app-main" :class="{ 'is-immersive': immersive }">
      <RouterView />
    </main>
    <PlayerBar v-if="!immersive" />
    <QueuePanel />
    <VideoLayer />
    <VideoDialog />
    <AppNotice />
  </div>
</template>
