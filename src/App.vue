<script setup lang="ts">
import { RouterView } from 'vue-router'
import TopBar from '@/components/layout/TopBar.vue'
import PlayerBar from '@/components/layout/PlayerBar.vue'
import AppNotice from '@/components/common/AppNotice.vue'
</script>

<template>
  <div class="app-shell">
    <TopBar />
    <main class="app-main">
      <RouterView />
    </main>
    <PlayerBar />
    <AppNotice />
  </div>
</template>
