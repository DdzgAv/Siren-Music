<script setup lang="ts">
import { useNotice } from '@/composables/useNotice'

const { message } = useNotice()
</script>

<template>
  <Transition name="notice">
    <div v-if="message" class="notice" role="status">{{ message }}</div>
  </Transition>
</template>

<style scoped>
.notice {
  position: fixed;
  bottom: 104px;
  left: 50%;
  z-index: 40;
  transform: translateX(-50%);
  max-width: min(560px, calc(100vw - 48px));
  padding: 10px 18px;
  background: var(--ink);
  color: #fff;
  font-size: 12px;
  letter-spacing: 0.02em;
  text-align: center;
}

.notice-enter-active,
.notice-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.notice-enter-from,
.notice-leave-to {
  opacity: 0;
  transform: translate(-50%, 6px);
}
</style>
