<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { findActiveLine } from '@/core/lyrics/parse'
import { formatDuration } from '@/utils/format'

const player = usePlayerStore()
const scroller = ref<HTMLElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

const cover = computed(() => player.current?.coverUrl)
const activeIndex = computed(() => findActiveLine(player.lyrics, player.progress))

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
        <aside class="ly-side">
          <div class="ly-cover">
            <img v-if="cover" :src="cover" alt="" />
            <span v-else>NO COVER</span>
          </div>
          <h2 class="ly-title">{{ player.current?.title ?? '未在播放' }}</h2>
          <p class="ly-artist">{{ player.current?.artist ?? '' }}</p>
          <p class="ly-album">{{ player.current?.album ?? '' }}</p>
          <p class="ly-time">
            {{ formatDuration(player.progress) }} / {{ formatDuration(player.duration) }}
          </p>
          <button class="ly-import" type="button" @click="pickFile">导入 LRC</button>
          <input
            ref="fileInput"
            type="file"
            accept=".lrc,.txt,text/plain"
            hidden
            @change="onFile"
          />
        </aside>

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
  bottom: 116px;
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
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 44px;
  flex: 1;
  min-height: 0;
  padding: 8px 44px 32px;
}

.ly-side {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 4px;
}

.ly-cover {
  display: grid;
  place-items: center;
  width: 260px;
  height: 260px;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
}

.ly-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ly-cover span {
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.14em;
  color: #9ca3af;
}

.ly-title {
  margin: 12px 0 0;
  font-size: 22px;
  line-height: 1.3;
}

.ly-artist {
  margin: 0;
  color: var(--steel);
  font-size: 13px;
}

.ly-album {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}

.ly-time {
  margin: 10px 0 0;
  font-family: var(--font-display);
  font-size: 11px;
  color: var(--muted);
}

.ly-import {
  width: fit-content;
  margin-top: 10px;
  padding: 4px 0;
  border-bottom: 1px solid var(--ink);
  font-size: 11px;
  color: var(--ink);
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

@media (max-width: 900px) {
  .ly-body {
    grid-template-columns: 1fr;
    gap: 16px;
    padding: 8px 20px 24px;
  }

  .ly-side {
    display: none;
  }

  .line {
    font-size: 17px;
  }
}
</style>
