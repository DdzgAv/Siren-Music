<script setup lang="ts">
import { computed } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { usePlaylistStore } from '@/stores/playlist'
import { useVideoStore } from '@/stores/video'
import { useNotice } from '@/composables/useNotice'
import { formatDuration } from '@/utils/format'

const player = usePlayerStore()
const playlist = usePlaylistStore()
const video = useVideoStore()
const { notify } = useNotice()

const title = computed(() => player.current?.title ?? '未在播放')
const artist = computed(() => player.current?.artist ?? '选择一首歌开始')
const cover = computed(() => player.current?.coverUrl)
const seekPercent = computed(() =>
  player.duration > 0 ? Math.min((player.progress / player.duration) * 100, 100) : 0,
)
const seekStyle = computed(() => ({
  background: `linear-gradient(to right, var(--ink) ${seekPercent.value}%, var(--line) ${seekPercent.value}%)`,
}))
const volume = computed({
  get: () => Math.round(player.volume * 100),
  set: (value: number) => player.setVolume(value / 100),
})

function onSeek(event: Event) {
  player.seek(Number((event.target as HTMLInputElement).value))
}

const videoOn = computed(() => {
  const id = player.current?.id
  if (!id) return false
  const binding = video.getBinding(id)
  return Boolean(binding?.enabled && video.urlFor(id))
})

const isFavorite = computed(() => (player.current ? playlist.isFavorite(player.current.id) : false))

function toggleFavorite() {
  if (!player.current) {
    notify('先播放一首歌再收藏')
    return
  }
  const next = !isFavorite.value
  playlist.toggleFavorite(player.current.id)
  notify(next ? '已加入收藏' : '已取消收藏')
}
</script>

<template>
  <footer class="player-bar">
    <div class="now-playing">
      <div class="cover" aria-hidden="true">
        <img v-if="cover" :src="cover" alt="" />
        <span v-else>NO COVER</span>
      </div>
      <div class="meta">
        <p class="title">{{ title }}</p>
        <p class="artist">{{ artist }}</p>
      </div>
    </div>

    <div class="transport">
      <div class="buttons">
        <button class="ctrl" aria-label="上一首" @click="player.prev()">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M5 4v12M16 4 7.5 10 16 16z" />
          </svg>
        </button>
        <button
          class="play"
          :aria-label="player.isPlaying ? '暂停' : '播放'"
          @click="player.toggle()"
        >
          <svg v-if="player.isPlaying" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M6 4h3v12H6zM11 4h3v12h-3z" />
          </svg>
          <svg v-else viewBox="0 0 20 20" aria-hidden="true">
            <path d="M6 4l10 6-10 6z" />
          </svg>
        </button>
        <button class="ctrl" aria-label="下一首" @click="player.next()">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M15 4v12M4 4l8.5 6L4 16z" />
          </svg>
        </button>
      </div>

      <div class="progress">
        <span class="time">{{ formatDuration(player.progress) }}</span>
        <input
          class="seek"
          type="range"
          min="0"
          :max="player.duration || 0"
          step="0.1"
          :value="player.progress"
          :disabled="!player.duration"
          :style="seekStyle"
          aria-label="播放进度"
          @input="onSeek"
        />
        <span class="time">{{ formatDuration(player.duration) }}</span>
      </div>
    </div>

    <div class="extras">
      <button
        class="ctrl"
        :class="{ 'is-on': videoOn }"
        aria-label="视频"
        @click="video.openDialog()"
      >
        <span class="lyric-icon">视频</span>
      </button>

      <button
        class="ctrl"
        :class="{ 'is-on': player.lyricsOpen }"
        aria-label="歌词"
        @click="player.toggleLyrics()"
      >
        <span class="lyric-icon">词</span>
      </button>

      <button
        class="ctrl heart"
        :class="{ 'is-on': isFavorite }"
        :aria-label="isFavorite ? '取消收藏' : '收藏'"
        @click="toggleFavorite"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M10 16s-6-3.8-6-8a3.2 3.2 0 0 1 6-1.6A3.2 3.2 0 0 1 16 8c0 4.2-6 8-6 8Z"
            :fill="isFavorite ? 'currentColor' : 'none'"
          />
        </svg>
      </button>

      <button
        class="ctrl"
        :class="{ 'is-on': player.mode !== 'sequential' }"
        :title="player.modeLabel"
        :aria-label="`播放模式：${player.modeLabel}`"
        @click="player.cycleMode()"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 7h11l-2.5-2.5M16 13H5l2.5 2.5" />
        </svg>
      </button>

      <label class="volume">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 8v4h3l4 3V5L7 8z" />
        </svg>
        <input v-model.number="volume" type="range" min="0" max="100" aria-label="音量" />
      </label>

      <button
        class="ctrl"
        :class="{ 'is-on': player.queueOpen }"
        aria-label="播放队列"
        @click="player.toggleQueue()"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 6h12M4 10h12M4 14h7" />
        </svg>
      </button>
    </div>
  </footer>
</template>

<style scoped>
.player-bar {
  position: fixed;
  bottom: 20px;
  left: 50%;
  z-index: 30;
  display: grid;
  grid-template-columns: minmax(180px, 1fr) minmax(300px, 1.5fr) auto;
  align-items: center;
  gap: 24px;
  width: min(920px, calc(100vw - 48px));
  height: 76px;
  padding: 0 20px;
  border: 1px solid var(--line);
  background: rgb(255 255 255 / 96%);
  box-shadow: 0 12px 32px rgb(17 24 39 / 10%);
  transform: translateX(-50%);
  backdrop-filter: blur(10px);
}

.now-playing {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.cover {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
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

.cover span {
  font-family: var(--font-display);
  font-size: 7px;
  letter-spacing: 0.12em;
  color: #9ca3af;
}

.meta {
  min-width: 0;
}

.title {
  margin: 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.artist {
  margin: 1px 0 0;
  overflow: hidden;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.transport {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.buttons {
  display: flex;
  align-items: center;
  gap: 16px;
}

.ctrl {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  color: var(--steel);
  transition: color 0.15s ease;
}

.ctrl:hover,
.ctrl.is-on {
  color: var(--ink);
}

.ctrl.heart.is-on {
  color: var(--accent);
}

.lyric-icon {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.ctrl svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.play {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--ink);
  background: var(--ink);
  color: #fff;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.play:hover {
  background: #fff;
  color: var(--ink);
}

.play svg {
  width: 14px;
  height: 14px;
  fill: currentColor;
  stroke: none;
}

.progress {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.time {
  font-family: var(--font-display);
  font-size: 9px;
  color: var(--muted);
}

.seek {
  flex: 1;
  height: 2px;
  appearance: none;
  background: var(--line);
  cursor: pointer;
}

.seek:disabled {
  cursor: default;
  opacity: 0.6;
}

.seek::-webkit-slider-thumb {
  width: 8px;
  height: 8px;
  appearance: none;
  background: var(--ink);
  border-radius: 0;
}

.extras {
  display: flex;
  align-items: center;
  gap: 10px;
}

.volume {
  display: flex;
  align-items: center;
  gap: 6px;
}

.volume svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: var(--steel);
  stroke-width: 1.4;
  stroke-linejoin: round;
}

.volume input {
  width: 68px;
  height: 2px;
  appearance: none;
  background: var(--line);
}

.volume input::-webkit-slider-thumb {
  width: 8px;
  height: 8px;
  appearance: none;
  background: var(--ink);
  border-radius: 0;
}

@media (max-width: 900px) {
  .player-bar {
    grid-template-columns: 1fr auto;
    gap: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
    padding: 0 14px;
  }

  .transport {
    display: none;
  }
}
</style>
