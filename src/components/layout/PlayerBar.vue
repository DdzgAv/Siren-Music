<script setup lang="ts">
import { computed } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { useNotice } from '@/composables/useNotice'

const player = usePlayerStore()
const { notify } = useNotice()

const title = computed(() => player.current?.title ?? '未在播放')
const artist = computed(() => player.current?.artist ?? '选择一首歌开始')

const volume = computed({
  get: () => Math.round(player.volume * 100),
  set: (value: number) => player.setVolume(value / 100),
})

function toggle() {
  player.toggle()
  notify('播放器内核将在 M3 接入，这里先做交互占位')
}
</script>

<template>
  <footer class="player-bar">
    <div class="now-playing">
      <div class="cover" aria-hidden="true">
        <span>NO COVER</span>
      </div>
      <div class="meta">
        <p class="title">{{ title }}</p>
        <p class="artist">{{ artist }}</p>
      </div>
    </div>

    <div class="transport">
      <div class="buttons">
        <button class="ctrl" aria-label="上一首" @click="notify('播放队列将在 M3 接入')">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M5 4v12M16 4 7.5 10 16 16z" />
          </svg>
        </button>
        <button class="play" :aria-label="player.playing ? '暂停' : '播放'" @click="toggle">
          <svg v-if="player.playing" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M6 4h3v12H6zM11 4h3v12h-3z" />
          </svg>
          <svg v-else viewBox="0 0 20 20" aria-hidden="true">
            <path d="M6 4l10 6-10 6z" />
          </svg>
        </button>
        <button class="ctrl" aria-label="下一首" @click="notify('播放队列将在 M3 接入')">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M15 4v12M4 4l8.5 6L4 16z" />
          </svg>
        </button>
      </div>

      <div class="progress">
        <span class="time">0:00</span>
        <div class="rail"><div class="fill"></div></div>
        <span class="time">0:00</span>
      </div>
    </div>

    <div class="extras">
      <button class="ctrl" aria-label="播放模式" @click="notify('播放模式：顺序播放')">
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

      <button class="ctrl" aria-label="播放队列" @click="notify('队列面板将在 M3 接入')">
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
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 20;
  display: grid;
  grid-template-columns: 1fr minmax(320px, 1.4fr) 1fr;
  align-items: center;
  gap: 32px;
  height: 84px;
  padding: 0 32px;
  border-top: 1px solid var(--line);
  background: var(--bg);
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
  width: 52px;
  height: 52px;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  background: var(--soft);
}

.cover span {
  font-family: var(--font-display);
  font-size: 8px;
  letter-spacing: 0.12em;
  color: #9ca3af;
}

.meta {
  min-width: 0;
}

.title {
  margin: 0;
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.artist {
  margin: 2px 0 0;
  overflow: hidden;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.transport {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.buttons {
  display: flex;
  align-items: center;
  gap: 18px;
}

.ctrl {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  color: var(--steel);
  transition: color 0.15s ease;
}

.ctrl:hover {
  color: var(--ink);
}

.ctrl svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.play {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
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
  width: 16px;
  height: 16px;
  fill: currentColor;
  stroke: none;
}

.progress {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.time {
  font-family: var(--font-display);
  font-size: 10px;
  color: var(--muted);
}

.rail {
  position: relative;
  flex: 1;
  height: 2px;
  background: var(--line);
}

.fill {
  position: absolute;
  inset: 0 auto 0 0;
  width: 0;
  background: var(--ink);
}

.extras {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 14px;
}

.volume {
  display: flex;
  align-items: center;
  gap: 8px;
}

.volume svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: var(--steel);
  stroke-width: 1.4;
  stroke-linejoin: round;
}

.volume input {
  width: 84px;
  accent-color: var(--ink);
}

@media (max-width: 900px) {
  .player-bar {
    grid-template-columns: 1fr auto;
    gap: 16px;
    padding: 0 20px;
  }

  .transport {
    display: none;
  }
}
</style>
