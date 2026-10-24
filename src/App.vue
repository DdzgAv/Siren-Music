<script setup lang="ts">
import { RouterView } from 'vue-router'
import TopBar from '@/components/layout/TopBar.vue'
import PlayerBar from '@/components/layout/PlayerBar.vue'
import QueuePanel from '@/components/player/QueuePanel.vue'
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
    <AppNotice />
  </div>
</template>
