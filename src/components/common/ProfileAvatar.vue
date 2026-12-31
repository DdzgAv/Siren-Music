<script setup lang="ts">
import { avatar } from '@/composables/useAvatar'
</script>
<template>
  <img v-if="avatar" :src="avatar" class="avatar" alt="" />
  <svg v-else class="avatar" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </svg>
</template>
<style scoped>
.avatar {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: var(--ink);
}
svg {
  padding: 18%;
  stroke: white;
  stroke-width: 1.5;
  fill: none;
}
</style>
