<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { usePlaylistStore } from '@/stores/playlist'
import { useVideoStore } from '@/stores/video'
import { useNotice } from '@/composables/useNotice'
import { findActiveLine } from '@/core/lyrics/parse'
import { formatDuration } from '@/utils/format'

const player = usePlayerStore()
const playlist = usePlaylistStore()
const video = useVideoStore()
const { notify } = useNotice()

const scroller = ref<HTMLElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

const cover = computed(() => player.current?.coverUrl)
const activeIndex = computed(() => findActiveLine(player.lyrics, player.progress))
const isFavorite = computed(() =>
  player.current ? playlist.isFavorite(player.current.id) : false,
)
const videoOn = computed(() => {
  const id = player.current?.id
  if (!id) return false
  const binding = video.getBinding(id)
  return Boolean(binding?.enabled && video.urlFor(id))
})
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

function onSeek(event: Event) {
  player.seek(Number((event.target as HTMLInputElement).value))
}

function scrollToActive(behavior: 'auto' | 'smooth' = 'smooth') {
  const container = scroller.value
  const index = activeIndex.value
  if (!container || index < 0) return

  const line = container.querySelectorAll<HTMLElement>('.line')[index]
  if (!line) return

  const top = line.offsetTop - container.clientHeight / 2 + line.clientHeight / 2
  container.scrollTo({ top, behavior })
}

watch(activeIndex, () => {
  if (player.lyricsOpen) scrollToActive(player.seeking ? 'auto' : 'smooth')
})

watch(
  () => player.lyricsOpen,
  async (open) => {
    if (!open) return
    await nextTick()
    scrollToActive('auto')
  },
)

watch(
  () => player.lyrics,
  async () => {
    await nextTick()
    scrollToActive('auto')
  },
)

function seekTo(index: number) {
  const line = player.lyrics[index]
  if (line) player.seek(line.time)
}

function pickFile() {
  fileInput.value?.click()
}

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) await player.importLyrics(file)
  input.value = ''
}

function toggleFavorite() {
  if (!player.current) return
  playlist.toggleFavorite(player.current.id)
  notify(isFavorite.value ? '已加入收藏' : '已取消收藏')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && player.lyricsOpen) player.toggleLyrics()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Transition name="lyrics">
    <section v-if="player.lyricsOpen" class="lyrics-page">
      <header class="ly-head">
        <span class="ly-label">LYRICS</span>
        <button class="ly-close" type="button" aria-label="关闭歌词" @click="player.toggleLyrics()">
          ×
        </button>
      </header>

      <div class="ly-body">
        <aside class="ly-panel">
          <div class="cover-frame">
            <span class="frame-corner tl"></span>
            <span class="frame-corner tr"></span>
            <span class="frame-corner bl"></span>
            <span class="frame-corner br"></span>
            <div class="cover">
              <img v-if="cover" :src="cover" alt="" />
              <span v-else>NO COVER</span>
            </div>
          </div>

          <h2 class="song-title">
            <span class="title-bar"></span>
            {{ player.current?.title ?? '未在播放' }}
          </h2>
          <p class="song-artist">{{ player.current?.artist ?? '' }}</p>

          <div class="progress-row">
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

          <div class="controls">
            <button class="big-ctrl" type="button" aria-label="上一首" @click="player.prev()">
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
            <button class="big-ctrl" type="button" aria-label="下一首" @click="player.next()">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M15 4v12M4 4l8.5 6L4 16z" />
              </svg>
            </button>
          </div>

          <div class="volume-row">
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
          </div>

          <button class="import" type="button" @click="pickFile">导入 LRC</button>
          <input ref="fileInput" type="file" accept=".lrc,.txt,text/plain" hidden @change="onFile" />
        </aside>

        <nav class="rail" aria-label="播放操作">
          <button
            class="rail-btn diamond"
            :class="{ 'is-on': videoOn }"
            type="button"
            aria-label="视频"
            @click="video.openDialog()"
          >
            <span class="diamond-box"><span class="diamond-inner"></span></span>
          </button>

          <button
            class="rail-btn"
            :class="{ 'is-on': isFavorite }"
            type="button"
            aria-label="收藏"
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
            class="rail-btn"
            :class="{ 'is-on': player.mode !== 'sequential' }"
            type="button"
            :title="player.modeLabel"
            aria-label="播放模式"
            @click="player.cycleMode()"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="10" cy="10" r="7" />
              <circle cx="10" cy="10" r="2.2" />
            </svg>
          </button>

          <button
            class="rail-btn"
            :class="{ 'is-on': player.queueOpen }"
            type="button"
            aria-label="播放队列"
            @click="player.toggleQueue()"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 6h12M4 10h12M4 14h7" />
            </svg>
          </button>
        </nav>

        <div class="ly-main">
          <div v-if="player.lyrics.length" ref="scroller" class="ly-scroller">
            <p
              v-for="(line, index) in player.lyrics"
              :key="`${line.time}-${index}`"
              class="line"
              :class="{ 'is-active': index === activeIndex }"
              @click="seekTo(index)"
            >
              {{ line.text }}
            </p>
            <div class="ly-spacer" aria-hidden="true"></div>
          </div>

          <div v-else class="ly-empty">
            <p class="ly-empty-title">暂无歌词</p>
            <p class="ly-empty-text">
              把同名 <code>.lrc</code> 放在歌曲旁边，重新导入时会自动读取；也可以手动导入。
            </p>
            <button class="btn" type="button" @click="pickFile">导入 LRC 文件</button>
          </div>
        </div>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.lyrics-page {
  position: fixed;
  top: 76px;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 24;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.ly-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 28px 0;
}

.ly-label {
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.2em;
  color: var(--muted);
}

.ly-close {
  width: 28px;
  height: 28px;
  color: var(--muted);
  font-size: 20px;
  line-height: 1;
}

.ly-close:hover {
  color: var(--ink);
}

.ly-body {
  display: grid;
  grid-template-columns: 330px 44px minmax(0, 1fr);
  gap: 28px;
  flex: 1;
  min-height: 0;
  padding: 10px 40px 120px;
}

.ly-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.cover-frame {
  position: relative;
  width: 300px;
  height: 300px;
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
  width: 280px;
  height: 280px;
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

.volume-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.vol-label {
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.14em;
  color: var(--muted);
}

.vol-value {
  width: 18px;
  font-family: var(--font-display);
  font-size: 10px;
  color: var(--muted);
  text-align: right;
}

.volume-row input {
  flex: 1;
  height: 6px;
  appearance: none;
  border: 1px solid var(--ink);
}

.volume-row input::-webkit-slider-thumb {
  width: 0;
  height: 0;
  appearance: none;
}

.import {
  width: fit-content;
  margin-top: 14px;
  padding: 4px 0;
  border-bottom: 1px solid var(--ink);
  font-size: 11px;
}

.rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding-top: 6px;
  border-left: 1px solid var(--line);
}

.rail-btn {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  color: var(--steel);
}

.rail-btn:hover,
.rail-btn.is-on {
  color: var(--ink);
}

.rail-btn svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.diamond-box {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border: 1px solid var(--ink);
  transform: rotate(45deg);
}

.diamond-inner {
  width: 5px;
  height: 5px;
  background: var(--ink);
}

.diamond.is-on .diamond-box {
  background: var(--ink);
}

.diamond.is-on .diamond-inner {
  background: #fff;
}

.ly-main {
  display: flex;
  min-height: 0;
}

.ly-scroller {
  flex: 1;
  overflow-y: auto;
  padding: 0 12px 0 0;
  scrollbar-width: thin;
  scrollbar-color: var(--line) transparent;
}

.line {
  margin: 2px 0;
  padding: 10px 14px;
  color: #9ca3af;
  font-size: 20px;
  line-height: 1.5;
  cursor: pointer;
  transition:
    color 0.2s ease,
    background 0.2s ease,
    transform 0.2s ease;
}

.line:hover {
  color: var(--steel);
}

.line.is-active {
  background: var(--ink);
  color: #fff;
  font-weight: 700;
  transform: scale(1.01);
  transform-origin: left center;
}

.line.is-active:hover {
  color: #fff;
}

.ly-spacer {
  height: 40vh;
}

.ly-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  text-align: center;
}

.ly-empty-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.ly-empty-text {
  margin: 0 0 12px;
  max-width: 380px;
  color: var(--muted);
  font-size: 12px;
}

.ly-empty-text code {
  padding: 1px 4px;
  background: var(--soft);
  font-size: 11px;
}

.lyrics-enter-active,
.lyrics-leave-active {
  transition: opacity 0.2s ease;
}

.lyrics-enter-from,
.lyrics-leave-to {
  opacity: 0;
}

@media (max-width: 1100px) {
  .ly-body {
    grid-template-columns: 280px 40px minmax(0, 1fr);
    gap: 18px;
    padding: 10px 24px 120px;
  }

  .cover-frame {
    width: 250px;
    height: 250px;
  }

  .cover {
    width: 230px;
    height: 230px;
  }
}

@media (max-width: 900px) {
  .ly-body {
    grid-template-columns: 1fr;
  }

  .ly-panel,
  .rail {
    display: none;
  }

  .line {
    font-size: 17px;
  }
}
</style>
