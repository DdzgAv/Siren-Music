<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { usePlayerStore } from '@/stores/player'
import { usePlaylistStore } from '@/stores/playlist'
import { useNotice } from '@/composables/useNotice'

const router = useRouter()
const player = usePlayerStore()
const playlist = usePlaylistStore()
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
const volumeStyle = computed(() => ({
  background: `linear-gradient(to right, var(--ink) ${volume.value}%, #fff ${volume.value}%)`,
}))
const isFavorite = computed(() =>
  player.current ? playlist.isFavorite(player.current.id) : false,
)
function onSeek(event: Event) {
  player.seek(Number((event.target as HTMLInputElement).value))
}

function toggleFavorite() {
  if (!player.current) {
    notify('先播放一首歌再收藏')
    return
  }
  const next = !isFavorite.value
  playlist.toggleFavorite(player.current)
  notify(next ? '已加入收藏' : '已取消收藏')
}

function openLyrics() {
  if (!player.current) return
  void router.push('/now-playing')
}

async function openKaraoke() {
  if (!player.current) {
    notify('先播放一首歌再进入 K 歌')
    return
  }
  const ready = await player.prepareKaraoke()
  if (!ready) {
    notify('当前浏览器不支持 K 歌音频处理')
    return
  }
  void router.push('/karaoke')
}
</script>

<template>
  <footer class="player-bar" @click="openLyrics">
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

    <div class="controls" @click.stop>
      <button class="ctrl" aria-label="上一首" @click="player.prev()">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M5 4v12M16 4 7.5 10 16 16z" />
        </svg>
      </button>
      <button class="play" :aria-label="player.isPlaying ? '暂停' : '播放'" @click="player.toggle()">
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

    <div class="extras" @click.stop>
      <label class="volume">
        <span class="vol-label">VOLUME</span>
        <input
          v-model.number="volume"
          type="range"
          min="0"
          max="100"
          aria-label="音量"
          :style="volumeStyle"
        />
        <span class="vol-value">{{ volume }}</span>
      </label>

      <button
        class="ctrl"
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

      <button class="ctrl" type="button" aria-label="K歌" title="K歌" @click="openKaraoke">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="8" y="3" width="4" height="9" rx="2" />
          <path d="M5 10a5 5 0 0 0 10 0M10 15v4M7 19h6" />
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
          <circle cx="10" cy="10" r="7" />
          <circle cx="10" cy="10" r="2.2" />
        </svg>
      </button>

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

    <input
      class="bar-progress"
      type="range"
      min="0"
      :max="player.duration || 0"
      step="0.1"
      :value="player.progress"
      :disabled="!player.duration"
      :style="seekStyle"
      aria-label="播放进度"
      @click.stop
      @input="onSeek"
    />
  </footer>
</template>

<style scoped>
.player-bar {
  position: fixed;
  bottom: 16px;
  left: 50%;
  z-index: 30;
  display: grid;
  grid-template-columns: minmax(220px, 1.2fr) auto minmax(320px, 1.4fr);
  align-items: center;
  gap: 28px;
  width: min(1020px, calc(100vw - 48px));
  height: 84px;
  padding: 0 24px;
  border: 1px solid var(--line);
  background: rgb(255 255 255 / 96%);
  box-shadow: 0 12px 32px rgb(17 24 39 / 10%);
  cursor: pointer;
  transform: translateX(-50%);
  backdrop-filter: blur(10px);
}

.now-playing {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.cover {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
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
  font-size: 15px;
  font-weight: 700;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.artist {
  margin: 2px 0 0;
  overflow: hidden;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.controls {
  display: flex;
  align-items: center;
  gap: 18px;
  cursor: default;
}

.ctrl {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  color: var(--steel);
  transition: color 0.15s ease;
}

.ctrl:hover,
.ctrl.is-on {
  color: var(--ink);
}

.ctrl svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.play {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  color: var(--ink);
  transition: transform 0.15s ease;
}

.play:hover {
  transform: scale(1.06);
}

.play svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.play svg path {
  fill: currentColor;
  stroke: none;
}

.extras {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 14px;
  cursor: default;
}

.volume {
  display: flex;
  align-items: center;
  gap: 6px;
}

.vol-label {
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.12em;
  color: var(--muted);
}

.vol-value {
  width: 18px;
  font-family: var(--font-display);
  font-size: 10px;
  color: var(--muted);
  text-align: right;
}

.volume input {
  width: 84px;
  height: 6px;
  appearance: none;
  border: 1px solid var(--ink);
  background: #fff;
}

.volume input::-webkit-slider-thumb {
  width: 0;
  height: 0;
  appearance: none;
}

.bar-progress {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 2px;
  appearance: none;
  cursor: pointer;
}

.bar-progress::-webkit-slider-thumb {
  width: 6px;
  height: 6px;
  appearance: none;
  background: var(--ink);
  border-radius: 0;
}

.bar-progress:disabled {
  cursor: default;
}

@media (max-width: 900px) {
  .player-bar {
    grid-template-columns: 1fr auto;
    gap: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
    height: 72px;
    padding: 0 14px;
  }

  .controls {
    display: none;
  }

  .volume {
    display: none;
  }
}
</style>
