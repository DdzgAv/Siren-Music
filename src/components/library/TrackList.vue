<script setup lang="ts">
import type { Track } from '@/core/source/types'
import { formatDuration, formatFileSize } from '@/utils/format'

withDefaults(defineProps<{ tracks: Track[]; removable?: boolean }>(), { removable: false })

defineEmits<{
  play: [index: number]
  remove: [index: number]
}>()
</script>

<template>
  <div class="rows">
    <div
      v-for="(track, index) in tracks"
      :key="track.id"
      class="row"
      role="button"
      tabindex="0"
      @click="$emit('play', index)"
      @keydown.enter="$emit('play', index)"
    >
      <span class="idx">{{ index + 1 }}</span>
      <span class="song">
        <span class="cover">
          <img v-if="track.coverUrl" :src="track.coverUrl" alt="" loading="lazy" />
          <span v-else class="cover-ph">{{ track.format.slice(0, 3).toUpperCase() }}</span>
        </span>
        <span class="names">
          <span class="name">{{ track.title }}</span>
          <span class="sub">
            {{ track.format.toUpperCase() }}
            <template v-if="track.fileSize"> · {{ formatFileSize(track.fileSize) }}</template>
          </span>
        </span>
      </span>
      <span class="cell">{{ track.artist }}</span>
      <span class="cell">{{ track.album }}</span>
      <span class="time">{{ formatDuration(track.duration) }}</span>

      <button
        v-if="removable"
        class="remove"
        type="button"
        aria-label="移出列表"
        @click.stop="$emit('remove', index)"
      >
        ×
      </button>
    </div>
  </div>
</template>

<style scoped>
.rows {
  display: flex;
  flex-direction: column;
}

.row {
  position: relative;
  display: grid;
  grid-template-columns: 40px minmax(0, 2.2fr) minmax(0, 1.2fr) minmax(0, 1.2fr) 60px;
  gap: 16px;
  align-items: center;
  width: 100%;
  padding: 7px 12px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease;
}

.row:hover {
  background: var(--soft);
}

.idx {
  font-family: var(--font-display);
  font-size: 11px;
  color: var(--muted);
}

.song {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.cover {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
}

.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-ph {
  font-family: var(--font-display);
  font-size: 7px;
  letter-spacing: 0.06em;
  color: #9ca3af;
}

.names {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sub {
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--muted);
}

.cell {
  overflow: hidden;
  font-size: 12px;
  color: var(--steel);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.time {
  font-family: var(--font-display);
  font-size: 11px;
  color: var(--muted);
  text-align: right;
}

.remove {
  position: absolute;
  right: 8px;
  top: 50%;
  width: 22px;
  height: 22px;
  color: #9ca3af;
  font-size: 15px;
  line-height: 1;
  opacity: 0;
  transform: translateY(-50%);
}

.row:hover .remove {
  opacity: 1;
}

.row:hover .time {
  opacity: 0;
}

@media (max-width: 900px) {
  .row {
    grid-template-columns: 32px minmax(0, 2fr) minmax(0, 1.4fr) 50px;
  }

  .row .cell:nth-of-type(2) {
    display: none;
  }
}
</style>
