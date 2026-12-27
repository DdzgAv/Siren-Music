<script setup lang="ts">
import { computed } from 'vue'
import { MODE_LABELS, PLAY_MODES } from '@/core/player/queue'
import PlayModeIcon from './PlayModeIcon.vue'
import { usePlayerStore } from '@/stores/player'
import { formatDuration } from '@/utils/format'

const player = usePlayerStore()
const mode = computed({
  get: () => player.mode,
  set: (value) => player.setMode(value),
})
</script>

<template>
  <Transition name="queue">
    <aside v-if="player.queueOpen" class="queue-panel">
      <header class="q-head">
        <span class="q-title">播放队列</span>
        <span class="q-count">{{ player.queue.length }}</span>
        <label class="q-mode">
          <PlayModeIcon :mode="mode" />
          <select v-model="mode" aria-label="播放模式">
            <option v-for="key in PLAY_MODES" :key="key" :value="key">{{ MODE_LABELS[key] }}</option>
          </select>
        </label>
        <button class="q-close" type="button" aria-label="关闭队列" @click="player.toggleQueue()">
          ×
        </button>
      </header>

      <p v-if="!player.queue.length" class="q-empty">队列是空的</p>

      <ul v-else class="q-list">
        <li
          v-for="(track, i) in player.queue"
          :key="track.id"
          class="q-item"
          :class="{ 'is-active': i === player.index }"
          @click="player.playAt(i)"
        >
          <span class="q-idx">{{ i + 1 }}</span>
          <span class="q-meta">
            <span class="q-name">{{ track.title }}</span>
            <span class="q-artist">{{ track.artist }}</span>
          </span>
          <span class="q-time">{{ formatDuration(track.duration) }}</span>
          <button
            class="q-remove"
            type="button"
            aria-label="移出队列"
            @click.stop="player.removeAt(i)"
          >
            ×
          </button>
        </li>
      </ul>

      <footer class="q-foot">
        <button type="button" @click="player.stop()">清空队列</button>
      </footer>
    </aside>
  </Transition>
</template>

<style scoped>
.queue-panel {
  position: fixed;
  top: 76px;
  right: 0;
  bottom: 120px;
  z-index: 25;
  display: flex;
  flex-direction: column;
  width: 320px;
  border-left: 1px solid var(--line);
  background: var(--bg);
  box-shadow: -12px 0 32px rgb(17 24 39 / 6%);
}

.q-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 18px;
  border-bottom: 1px solid var(--line);
}

.q-title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.q-count {
  font-family: var(--font-display);
  font-size: 10px;
  color: var(--muted);
}

.q-mode {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--steel);
}
.q-mode svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.q-mode select {
  padding: 5px 0;
  font: inherit;
  font-size: 12px;
  color: inherit;
  background: white;
  border: 0;
  cursor: pointer;
}
.q-close {
  width: 24px;
  height: 24px;
  color: var(--muted);
  font-size: 16px;
  line-height: 1;
}

.q-close:hover {
  color: var(--ink);
}

.q-empty {
  padding: 24px 18px;
  color: var(--muted);
  font-size: 12px;
}

.q-list {
  flex: 1;
  margin: 0;
  padding: 6px 0;
  overflow-y: auto;
  list-style: none;
}

.q-item {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) auto 24px;
  gap: 8px;
  align-items: center;
  padding: 8px 14px;
  cursor: pointer;
}

.q-item:hover {
  background: var(--soft);
}

.q-item.is-active {
  background: #eef1f4;
}

.q-idx {
  font-family: var(--font-display);
  font-size: 10px;
  color: var(--muted);
}

.q-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.q-name {
  overflow: hidden;
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.q-artist {
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.q-time {
  font-family: var(--font-display);
  font-size: 10px;
  color: var(--muted);
}

.q-remove {
  width: 20px;
  height: 20px;
  color: #9ca3af;
  font-size: 14px;
  line-height: 1;
}

.q-remove:hover {
  color: var(--ink);
}

.q-foot {
  padding: 12px 18px;
  border-top: 1px solid var(--line);
}

.q-foot button {
  width: 100%;
  height: 32px;
  border: 1px solid var(--line);
  color: var(--steel);
  font-size: 11px;
}

.q-foot button:hover {
  border-color: var(--ink);
  color: var(--ink);
}

.queue-enter-active,
.queue-leave-active {
  transition: transform 0.2s ease;
}

.queue-enter-from,
.queue-leave-to {
  transform: translateX(100%);
}
</style>
