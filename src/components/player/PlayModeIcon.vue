<script setup lang="ts">
import type { PlayMode } from '@/core/player/queue'

defineProps<{ mode: PlayMode }>()
</script>

<template>
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path v-if="mode === 'sequential'" d="M3 4h14M3 9h10M3 14h14m-3-3 3 3-3 3" />
    <path
      v-else-if="mode === 'shuffle'"
      d="M2 5h2c5 0 6 10 11 10h3m-3-3 3 3-3 3M2 15h2q2 0 4-3m4-4q2-3 4-3h2m-3-3 3 3-3 3"
    />
    <g v-else>
      <path d="M2 11V8a3 3 0 0 1 3-3h11l-3-3m3 3-3 3M18 9v3a3 3 0 0 1-3 3H4l3 3m-3-3 3-3" />
      <path v-if="mode === 'repeat-one'" d="M9 9l1.5-1V12" />
    </g>
  </svg>
</template>
