<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterView } from 'vue-router'
import TopBar from '@/components/layout/TopBar.vue'
import PlayerBar from '@/components/layout/PlayerBar.vue'
import QueuePanel from '@/components/player/QueuePanel.vue'
import LyricsView from '@/components/player/LyricsView.vue'
import VideoLayer from '@/components/player/VideoLayer.vue'
import VideoDialog from '@/components/player/VideoDialog.vue'
import AppNotice from '@/components/common/AppNotice.vue'
import { usePlayerShortcuts } from '@/composables/usePlayerShortcuts'
import { loadLibrarySnapshot } from '@/services/library-db'
import { restoreRoots } from '@/sources/local/roots'
import { useLibraryStore } from '@/stores/library'

const library = useLibraryStore()

usePlayerShortcuts()

onMounted(async () => {
  try {
    const snapshot = await loadLibrarySnapshot()
    if (!snapshot?.tracks?.length) return
    restoreRoots(snapshot.roots ?? [])
    library.setRestored(snapshot.tracks)
  } catch {
    // 首次启动或 IndexedDB 不可用时忽略
  }
})
</script>

<template>
  <div class="app-shell">
    <TopBar />
    <main class="app-main">
      <RouterView />
    </main>
    <PlayerBar />
    <QueuePanel />
    <LyricsView />
    <VideoLayer />
    <VideoDialog />
    <AppNotice />
  </div>
</template>
