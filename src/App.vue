<script setup lang="ts">
import { RouterView } from 'vue-router'
import TopBar from '@/components/layout/TopBar.vue'
import PlayerBar from '@/components/layout/PlayerBar.vue'
import QueuePanel from '@/components/player/QueuePanel.vue'
import LyricsView from '@/components/player/LyricsView.vue'
import VideoLayer from '@/components/player/VideoLayer.vue'
import VideoDialog from '@/components/player/VideoDialog.vue'
import AppNotice from '@/components/common/AppNotice.vue'
import { usePlayerShortcuts } from '@/composables/usePlayerShortcuts'

usePlayerShortcuts()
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
