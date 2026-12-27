<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { usePlayerStore } from '@/stores/player'
import { usePlaylistStore } from '@/stores/playlist'
import { useVideoStore } from '@/stores/video'
import { useNotice } from '@/composables/useNotice'
import PlaybackPanel from '@/components/player/PlaybackPanel.vue'
import SyncedLyrics from '@/components/player/SyncedLyrics.vue'

const router = useRouter()
const player = usePlayerStore()
const playlist = usePlaylistStore()
const video = useVideoStore()
const { notify } = useNotice()

const fileInput = ref<HTMLInputElement | null>(null)

const isFavorite = computed(() => (player.current ? playlist.isFavorite(player.current.id) : false))
const videoOn = computed(() => {
  const id = player.current?.id
  if (!id) return false
  const binding = video.getBinding(id)
  return Boolean(binding?.enabled && video.hasVideo(id))
})
const isLocal = computed(() => player.current?.sourceId === 'local')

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
  playlist.toggleFavorite(player.current)
  notify(isFavorite.value ? '已加入收藏' : '已取消收藏')
}

function openKaraoke() {
  if (!player.current) return
  if (player.queueOpen) player.queueOpen = false
  void router.push('/karaoke')
}

function close() {
  if (window.history.state?.back) router.back()
  else void router.push('/library')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  // 重启后直接打开歌曲详情时，音频还未装载，不会触发 ready。
  if (player.current && player.status === 'paused' && !player.audioReady && !player.lyrics.length) {
    void player.loadLyrics(player.current)
  }
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <section class="lyrics-page">
    <header class="ly-head">
      <button class="ly-close" type="button" aria-label="关闭歌词" @click="close">×</button>
    </header>

    <div class="ly-body">
      <PlaybackPanel class="ly-panel">
        <input ref="fileInput" type="file" accept=".lrc,.txt,text/plain" hidden @change="onFile" />
      </PlaybackPanel>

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
          type="button"
          aria-label="K歌"
          title="K歌"
          :disabled="!player.current"
          @click="openKaraoke"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <rect x="8" y="3" width="4" height="9" rx="2" />
            <path d="M5 10a5 5 0 0 0 10 0M10 15v4M7 19h6" />
          </svg>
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

        <button
          v-if="isLocal"
          class="rail-btn lrc-import"
          type="button"
          aria-label="导入 LRC"
          title="导入 LRC"
          @click="pickFile"
        >
          <span class="rings" aria-hidden="true"><span></span></span>
        </button>
      </nav>

      <div class="ly-main">
        <SyncedLyrics v-if="player.lyrics.length" />
        <div v-else-if="!isLocal" class="ly-empty">
          <p class="ly-empty-title">暂无歌词</p>
          <p class="ly-empty-text">这首歌暂时没有歌词。</p>
        </div>

        <div v-else class="ly-blank" aria-hidden="true"></div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.lyrics-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  background: var(--bg);
}

.ly-head {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 14px 40px 0;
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
  padding: 10px 40px 24px;
}

.rings {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 1px solid var(--ink);
  border-radius: 50%;
}

.rings span {
  width: 9px;
  height: 9px;
  border: 1px solid var(--ink);
  border-radius: 50%;
}

.lrc-import {
  margin-top: 2px;
}

.ly-blank {
  flex: 1;
  min-height: 0;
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

@media (max-width: 1100px) {
  .ly-body {
    grid-template-columns: 280px 40px minmax(0, 1fr);
    gap: 18px;
    padding: 10px 24px 24px;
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
}
</style>
