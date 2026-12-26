<script setup lang="ts">
import { computed, reactive, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { usePlayerStore } from '@/stores/player'
import { useKaraokeMicrophone } from '@/composables/useKaraokeMicrophone'
import { useDemucs } from '@/composables/useDemucs'
import { useKaraokeRecording } from '@/composables/useKaraokeRecording'
import PlaybackPanel from '@/components/player/PlaybackPanel.vue'
import SyncedLyrics from '@/components/player/SyncedLyrics.vue'
import KaraokeConsole from '@/components/karaoke/KaraokeConsole.vue'
import { useNotice } from '@/composables/useNotice'

const router = useRouter()
const player = usePlayerStore()
const track = computed(() => player.current)
const fileInput = ref<HTMLInputElement>()
const isLocal = computed(() => track.value?.sourceId === 'local')
const { notify } = useNotice()
const accompaniment = ref(false)
const demucs = reactive(useDemucs())
const aiActive = computed(() => accompaniment.value && !!demucs.buffer)
const mixReady = ref(false)
const backingVolume = ref(1)
const leaving = ref(false)
const error = ref('')
let closed = false
let pauseOnExit = false
const capture = reactive(useKaraokeRecording())
const hasBacking = computed(() => mixReady.value && player.hasKaraokeBacking())

async function prepareAudio(): Promise<boolean> {
  const ready = await player.prepareKaraoke()
  if (closed) return false
  mixReady.value = ready
  error.value = ready ? '' : '当前浏览器无法启动混音，可继续原唱练习'
  return ready
}

const mic = reactive(useKaraokeMicrophone(prepareAudio))

watch(backingVolume, (value) => player.setKaraokeBackingVolume(value))
watch(
  () => mic.micEnabled,
  (enabled) => {
    if (!enabled) void capture.finish()
  },
)
watch(
  () => [track.value?.sourceId, track.value?.id],
  () => {
    if (capture.active) void capture.finish()
    setMode(false)
  },
  { flush: 'sync' },
)

function setMode(value: boolean) {
  accompaniment.value = value && hasBacking.value
  if (accompaniment.value && demucs.buffer) player.setKaraokeAccompaniment(true, demucs.buffer)
  else player.setKaraokeAccompaniment(accompaniment.value)
}

async function useBacking() {
  // 长曲分离期间避免自动切歌取消当前任务。
  if (player.isPlaying) await player.toggle()
  if (closed || leaving.value) return
  await demucs.generate()
  if (demucs.buffer && !capture.active && !leaving.value) setMode(true)
}

async function deleteBacking() {
  if (!window.confirm('删除这首歌的本地伴奏缓存？已保存的录音不受影响。')) return
  setMode(false)
  await demucs.remove()
}

watch(
  hasBacking,
  (ready) => {
    if (ready) return
    if (accompaniment.value) setMode(false)
    if (capture.active) void capture.finish()
  },
  { flush: 'sync' },
)

async function importLyrics() {
  const input = fileInput.value
  const file = input?.files?.[0]
  if (!input || !file) return
  input.value = ''
  try {
    await player.importLyrics(file)
  } catch {
    notify('无法读取歌词文件，请重新选择')
  }
}

function resetMix() {
  backingVolume.value = 1
  mic.resetEffects()
}

function toggleRecording() {
  if (capture.active) {
    void capture.finish()
    return
  }
  const destination = player.getKaraokeRecordDestination()
  if (!track.value || !mic.micEnabled || !destination) return
  const voice = mic.getDryInput()
  const backing = hasBacking.value && player.getKaraokeInput()
  const inputs =
    voice && backing
      ? {
          voice,
          backing,
          levels: () => ({
            voice: mic.vocalVolume,
            backing: backingVolume.value,
            reverb: mic.reverbAmount,
            delay: mic.delayAmount,
          }),
        }
      : undefined
  capture.start(destination.stream, track.value, hasBacking.value ? 'mix' : 'voice', inputs)
  if (aiActive.value && capture.active && !player.isPlaying && player.status === 'paused')
    void player.toggle()
}

function exitKaraoke() {
  if (window.history.state?.back === '/now-playing') router.back()
  else void router.replace('/now-playing')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !leaving.value && !event.defaultPrevented) exitKaraoke()
}

function warnOnUnload(event: BeforeUnloadEvent) {
  if (capture.phase === 'idle' && !capture.preview?.unsaved) return
  event.preventDefault()
  event.returnValue = ''
}

async function pauseForPreview() {
  if (player.isPlaying && !capture.active) await player.toggle()
}

onBeforeRouteLeave(async (to) => {
  leaving.value = true
  await capture.finish()
  if (
    capture.preview?.unsaved &&
    !window.confirm('这段录音未能保存。离开会丢失录音，是否继续离开？')
  ) {
    leaving.value = false
    return false
  }
  // 进入录音列表时暂停，避免与回放叠音。
  pauseOnExit = to.name === 'recordings' && player.isPlaying
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('beforeunload', warnOnUnload)
  if (!player.current) {
    void router.replace('/library')
    return
  }
  player.queueOpen = false
  void prepareAudio()
})

onBeforeUnmount(() => {
  closed = true
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('beforeunload', warnOnUnload)
  void capture.finish()
  capture.dispose()
  player.setKaraokeAccompaniment(false)
  player.setKaraokeBackingVolume(1)
  if (pauseOnExit && player.isPlaying) void player.toggle()
})
</script>

<template>
  <section class="karaoke" @keydown.space.stop>
    <header class="karaoke-top">
      <h1 class="page-label">Karaoke</h1>
      <RouterLink to="/recordings" class="archive">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M2 5h6l2 2h8v10H2zM6 10v4m4-5v6m4-5v4" />
        </svg>
        我的录音
      </RouterLink>
      <button type="button" :disabled="leaving" @click="exitKaraoke">
        退出 K 歌 <span aria-hidden="true">×</span>
      </button>
    </header>

    <div class="karaoke-stage">
      <PlaybackPanel practice :lock-track="capture.active">
        <template #placeholder>
          <div class="vinyl" aria-hidden="true"></div>
        </template>
        <div class="track-mode" role="group" aria-label="音轨模式">
          <button
            type="button"
            :disabled="capture.active"
            :aria-pressed="!accompaniment"
            @click="setMode(false)"
          >
            原唱
          </button>
          <button
            type="button"
            :aria-pressed="accompaniment"
            :disabled="!hasBacking || capture.active"
            @click="setMode(true)"
          >
            {{ demucs.buffer ? 'AI 伴奏' : '估算伴奏' }}
          </button>
        </div>
        <div v-if="isLocal && hasBacking" class="ai-actions">
          <template v-if="demucs.url">
            <a :href="demucs.url" :download="(track?.title || '歌曲') + '-伴奏.wav'"
              >下载伴奏 WAV</a
            >
            <button
              v-if="demucs.cached"
              type="button"
              :disabled="capture.active"
              @click="deleteBacking"
            >
              删除缓存
            </button>
          </template>
          <button v-else-if="demucs.busy" type="button" @click="demucs.clear">取消分离</button>
          <button v-else type="button" :disabled="capture.active" @click="useBacking">
            Demucs · 生成或加载 AI 伴奏
          </button>
        </div>
        <p class="track-note" role="status">
          {{
            error ||
            demucs.message ||
            (hasBacking
              ? '估算伴奏可能保留人声，AI 分离仅在本机运行'
              : player.audioReady
                ? '仅支持原唱练习，录音仅含人声'
                : '播放歌曲后可检测伴奏')
          }}
        </p>
      </PlaybackPanel>

      <section class="lyrics-panel" aria-label="歌词">
        <div class="lyrics-head">
          <span>LYRICS</span>
          <span v-if="player.lyrics.length">{{ player.lyrics.length }} 行</span>
          <button v-if="isLocal && player.lyrics.length" type="button" @click="fileInput?.click()">
            更换歌词
          </button>
        </div>
        <SyncedLyrics v-if="player.lyrics.length" practice />
        <div v-else class="lyrics-empty">
          <h2>暂无歌词</h2>
          <button v-if="isLocal" class="btn btn--ghost" type="button" @click="fileInput?.click()">
            ＋ 导入 LRC
          </button>
          <span v-else>这首歌可以直接跟唱</span>
        </div>
        <input
          v-if="isLocal"
          ref="fileInput"
          type="file"
          accept=".lrc,.txt,text/plain"
          hidden
          @change="importLyrics"
        />
      </section>

      <KaraokeConsole
        v-model:backing-volume="backingVolume"
        :mic="mic"
        :capture="capture"
        :leaving="leaving"
        :has-backing="hasBacking"
        :ai-active="aiActive"
        :separating="demucs.busy"
        @record="toggleRecording"
        @reset="resetMix"
        @preview="pauseForPreview"
      />
    </div>
  </section>
</template>

<style scoped src="@/styles/karaoke/stage.css"></style>
