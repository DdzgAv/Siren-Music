<script setup lang="ts">
import { computed } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { formatDuration } from '@/utils/format'

defineProps<{ lockTrack?: boolean; practice?: boolean }>()
const player = usePlayerStore()
const cover = computed(() => player.current?.coverUrl)
const seekPercent = computed(() =>
  player.duration > 0 ? Math.min((player.progress / player.duration) * 100, 100) : 0,
)
const seekStyle = computed(() => ({
  backgroundImage: `linear-gradient(to right, var(--ink) ${seekPercent.value}%, var(--line) ${seekPercent.value}%)`,
}))
function onSeek(event: Event) {
  player.seek(Number((event.target as HTMLInputElement).value))
}
</script>

<template>
  <aside class="playback-panel" :class="{ practice }">
    <div class="cover-frame">
      <span class="frame-corner tl"></span>
      <span class="frame-corner tr"></span>
      <span class="frame-corner bl"></span>
      <span class="frame-corner br"></span>
      <div class="cover">
        <img v-if="cover" :src="cover" alt="" />
        <slot v-else name="placeholder"><span>NO COVER</span></slot>
      </div>
    </div>

    <h2 class="song-title">
      <span v-if="practice" class="title-bar"></span>
      <span class="track-name" :title="player.current?.title">{{
        player.current?.title ?? '未在播放'
      }}</span>
    </h2>
    <p class="song-artist">{{ player.current?.artist ?? '' }}</p>

    <div class="progress-row" :class="{ long: player.duration >= 3600 }">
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
        :aria-label="practice ? 'K 歌进度' : '播放进度'"
        @input="onSeek"
      />
      <span class="time">{{ formatDuration(player.duration) }}</span>
    </div>

    <div class="controls">
      <button
        class="big-ctrl"
        type="button"
        aria-label="上一首"
        :disabled="lockTrack"
        @click="player.prev()"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M5 4v12M16 4 7.5 10 16 16z" />
        </svg>
      </button>
      <button
        class="big-play"
        type="button"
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
      <button
        class="big-ctrl"
        type="button"
        aria-label="下一首"
        :disabled="lockTrack"
        @click="player.next()"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M15 4v12M4 4l8.5 6L4 16z" />
        </svg>
      </button>
    </div>

    <slot />
  </aside>
</template>

<style scoped>
.playback-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.track-name,
.song-artist {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.big-ctrl:disabled {
  opacity: 0.3;
  cursor: default;
}
.cover-frame {
  align-self: center;
  position: relative;
  width: var(--cover-size, 300px);
  aspect-ratio: 1;
  flex: none;
  padding: 10px;
}

.frame-corner {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 2px solid var(--ink);
}

.frame-corner.tl {
  top: 0;
  left: 0;
  border-right: 0;
  border-bottom: 0;
}

.frame-corner.tr {
  top: 0;
  right: 0;
  border-left: 0;
  border-bottom: 0;
}

.frame-corner.bl {
  bottom: 0;
  left: 0;
  border-top: 0;
  border-right: 0;
}

.frame-corner.br {
  right: 0;
  bottom: 0;
  border-top: 0;
  border-left: 0;
}

.cover {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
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
  font-size: 9px;
  letter-spacing: 0.14em;
  color: #9ca3af;
}

.song-title {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 16px 0 2px;
  font-size: 22px;
  line-height: 1.3;
}

.title-bar {
  width: 4px;
  height: 20px;
  flex: 0 0 auto;
  background: var(--ink);
}

.song-artist {
  margin: 0 0 14px;
  color: var(--muted);
  font-size: 11px;
}

.progress-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.time {
  font-family: var(--font-display);
  font-size: 10px;
  color: var(--muted);
}

.seek {
  min-width: 0;
  flex: 1;
  height: 8px;
  appearance: none;
  border: 1px solid var(--ink);
  cursor: pointer;
}

.seek:disabled {
  cursor: default;
  opacity: 0.6;
}

.seek::-webkit-slider-thumb {
  width: 0;
  height: 0;
  appearance: none;
}

.controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 34px;
  margin: 20px 0;
}

.big-ctrl {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  color: var(--ink);
}

.big-ctrl svg {
  width: 26px;
  height: 26px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.big-play {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  color: var(--ink);
}

.big-play svg {
  width: 30px;
  height: 30px;
  fill: currentColor;
  stroke: none;
}

.big-ctrl:hover,
.big-play:hover {
  transform: scale(1.05);
}

@media (max-width: 1100px) {
  .playback-panel:not(.practice) {
    --cover-size: 250px;
  }
}

.practice .controls {
  margin: 10px 0 16px;
}
.practice .song-artist,
.practice .time {
  font-size: 12px;
  color: var(--steel);
}
.playback-panel:not(.practice) .song-title {
  justify-content: center;
}
.playback-panel:not(.practice) .song-artist {
  text-align: center;
}
.playback-panel:not(.practice) .time {
  font-variant-numeric: tabular-nums;
}
.playback-panel:not(.practice) .time:last-child {
  text-align: right;
}
.playback-panel:not(.practice) .progress-row {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) 26px;
}
.playback-panel:not(.practice) .progress-row.long {
  grid-template-columns: 44px minmax(0, 1fr) 44px;
}
.practice .seek {
  border: none;
  margin: 0;
  height: 6px;
  padding-block: 8px;
  box-sizing: content-box;
  background-clip: content-box;
}
.practice .seek::-webkit-slider-thumb {
  width: 4px;
  height: 14px;
  background: var(--ink);
}

@media (max-width: 700px) {
  .practice {
    display: grid;
    grid-template-columns: 62px minmax(0, 1fr) auto;
    gap: 0 10px;
    align-items: center;
  }
  .practice .cover-frame {
    grid-row: 1 / 3;
    width: 62px;
    padding: 5px;
  }
  .practice .frame-corner {
    width: 7px;
    height: 7px;
    border-width: 1px;
  }
  .practice .song-title {
    font-size: 17px;
    margin: 0;
  }
  .practice .title-bar {
    display: none;
  }
  .practice .song-artist {
    grid-column: 2;
    margin: 0;
  }
  .practice .controls {
    grid-area: 1 / 3 / 3 / 4;
    gap: 0;
    margin: 0;
  }
  .practice .big-ctrl,
  .practice .big-play {
    width: 34px;
  }
  .practice .progress-row {
    grid-column: 1 / -1;
    margin: 10px 0;
  }
}
</style>
