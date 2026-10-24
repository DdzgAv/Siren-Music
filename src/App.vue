<script setup lang="ts">
import { RouterView } from 'vue-router'
import TopBar from '@/components/layout/TopBar.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import PlayerBar from '@/components/layout/PlayerBar.vue'
import AppNotice from '@/components/common/AppNotice.vue'
</script>

<template>
  <div class="app-shell">
    <TopBar />
    <div class="app-body">
      <AppSidebar />
      <main class="app-main">
        <RouterView />
      </main>
    </div>
    <PlayerBar />
    <AppNotice />
  </div>
</template>
