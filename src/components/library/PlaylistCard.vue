<script setup lang="ts">
import type { Playlist } from '@/stores/playlist'

defineProps<{ playlist: Playlist; fresh?: boolean }>()

defineEmits<{
  play: [id: string]
  favorite: [id: string]
  edit: [id: string]
}>()
</script>

<template>
  <article class="pl-card" :class="{ 'is-fresh': fresh }" @click="$emit('play', playlist.id)">
    <div class="pl-card-cover">
      <img v-if="playlist.coverUrl" :src="playlist.coverUrl" alt="" />
      <span v-else class="pl-card-symbol">
        {{ playlist.symbol || playlist.name.slice(0, 1) || '合' }}
      </span>
      <span class="pl-card-count">{{ playlist.trackIds.length }}</span>
    </div>

    <div class="pl-card-info">
      <span class="pl-card-name">{{ playlist.name }}</span>
      <span class="pl-card-meta">{{ playlist.trackIds.length }} 首 · 拖歌合并</span>
    </div>

    <div class="pl-card-actions" @click.stop>
      <button
        class="pl-card-btn heart"
        :class="{ 'is-on': playlist.favorite }"
        type="button"
        :aria-label="playlist.favorite ? '取消收藏歌单' : '收藏歌单'"
        @click="$emit('favorite', playlist.id)"
      >
        ♥
      </button>
      <button
        class="pl-card-btn"
        type="button"
        aria-label="编辑歌单封面与名称"
        @click="$emit('edit', playlist.id)"
      >
        ▣
      </button>
    </div>
  </article>
</template>

<style scoped>
.pl-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  cursor: pointer;
}

.pl-card-cover {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
  transition:
    border-color 0.15s ease,
    transform 0.2s ease;
}

.pl-card-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.pl-card-symbol {
  font-family: var(--font-display);
  font-size: 38px;
  line-height: 1;
  color: var(--steel);
}

.pl-card-count {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 2px 6px;
  background: var(--ink);
  color: #fff;
  font-family: var(--font-display);
  font-size: 9px;
}

.pl-card-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  margin-top: 8px;
}

.pl-card-name {
  overflow: hidden;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.pl-card-meta {
  overflow: hidden;
  color: var(--muted);
  font-size: 10px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.pl-card-actions {
  display: flex;
  gap: 8px;
  margin-top: 5px;
}

.pl-card-btn {
  width: 24px;
  height: 22px;
  border: 1px solid var(--line);
  color: var(--steel);
  font-size: 11px;
  line-height: 1;
}

.pl-card-btn:hover {
  border-color: var(--ink);
  color: var(--ink);
}

.pl-card-btn.heart.is-on {
  border-color: var(--accent);
  color: var(--accent);
}

.pl-card:hover .pl-card-cover {
  border-color: var(--ink);
}

.pl-card.is-fresh .pl-card-cover {
  animation: merge-pop 0.42s cubic-bezier(0.22, 0.61, 0.36, 1);
}

@keyframes merge-pop {
  0% {
    opacity: 0;
    transform: scale(0.55) rotate(-5deg);
  }

  65% {
    transform: scale(1.06) rotate(1deg);
  }

  100% {
    opacity: 1;
    transform: scale(1) rotate(0);
  }
}
</style>
