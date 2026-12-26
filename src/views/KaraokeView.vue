<script setup lang="ts">
import { computed, reactive, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { getFileHandle } from '@/sources/local/file-index'
import { fileKey } from '@/sources/local/origins'
import { usePlayerStore } from '@/stores/player'
import { useKaraokeMicrophone } from '@/composables/useKaraokeMicrophone'
import { useDemucs } from '@/composables/useDemucs'
import { useMixPage } from '@/composables/useMixPage'
import { useKaraokeRecording } from '@/composables/useKaraokeRecording'
import PlaybackPanel from '@/components/player/PlaybackPanel.vue'
import SyncedLyrics from '@/components/player/SyncedLyrics.vue'
import KaraokeConsole from '@/components/karaoke/KaraokeConsole.vue'
import { useLyricsImport } from '@/composables/useLyricsImport'

const router = useRouter()
const player = usePlayerStore()
const track = computed(() => player.current)
const fileInput = ref<HTMLInputElement>()
const linkInput = ref<HTMLInputElement>()
const isOnline = computed(() => track.value?.sourceId === 'kugou')
const isLocal = computed(() => track.value?.sourceId === 'local')
const importLyrics = useLyricsImport()
const accompaniment = ref(false)
const demucs = reactive(useDemucs())
const aiActive = computed(() => accompaniment.value && !!demucs.url)
const mixReady = ref(false)
const backingVolume = ref(1)
const leaving = ref(false)
const error = ref('')
let closed = false
let pauseOnExit = false
const openMix = useMixPage()
const capture = reactive(
  useKaraokeRecording((take) => {
    if (player.isPlaying) void player.toggle()
    if (!leaving.value) openMix(take)
  }),
)
const hasBacking = computed(() => mixReady.value && player.hasKaraokeBacking())

async function prepareAudio(): Promise<boolean> {
  const ready = await player.prepareKaraoke()
  if (closed) return false
  const song = track.value
  if (
    ready &&
    song?.sourceId === 'local' &&
    !player.audioReady &&
    player.status === 'paused' &&
    getFileHandle(fileKey(song))
  ) {
    await player.loadCurrent(false)
    if (closed || song !== track.value) return false
  }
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
  track,
  () => {
    if (capture.active) void capture.finish()
    accompaniment.value = false
    player.setKaraokeAccompaniment(false)
  },
  { flush: 'sync' },
)

watch([track, mixReady], async ([song, ready]) => {
  if (!ready || song?.sourceId !== 'kugou' || demucs.url || closed) return
  await demucs.generate()
  if (track.value === song && demucs.url && !leaving.value && !closed && !capture.active)
    setMode(true)
})

function setMode(value: boolean) {
  if (isOnline.value) {
    if (value === accompaniment.value || (value && !demucs.url)) return
    const playing = player.isPlaying || player.status === 'loading'
    player.pendingSeek = player.status === 'ended' ? 0 : player.progress
    void player.loadCurrent(playing, value ? demucs.url : undefined)
    accompaniment.value = value
    return
  }
  accompaniment.value = value && hasBacking.value
  if (accompaniment.value && demucs.buffer) player.setKaraokeAccompaniment(true, demucs.buffer)
  else player.setKaraokeAccompaniment(accompaniment.value)
}

async function linkFile() {
  const input = linkInput.value
  const file = input?.files?.[0]
  if (!input || !file || capture.active) return
  input.value = ''
  await useBacking(file)
}

async function useBacking(file?: File) {
  const song = track.value
  if (player.isPlaying) await player.toggle()
  if (closed || leaving.value || track.value !== song) return
  await demucs.generate(file)
  if (song === track.value && demucs.url && !capture.active && !leaving.value && !closed)
    setMode(true)
}

async function deleteBacking() {
  const action = isOnline.value ? '解除关联并删除本机伴奏' : '删除这首歌的本地伴奏缓存'
  if (!window.confirm(action + '？已保存的录音不受影响。')) return
  setMode(false)
  await demucs.remove()
}

watch(
  hasBacking,
  (ready) => {
    if (ready && isLocal.value && !capture.active) void demucs.generate(undefined, true)
    if (ready || (isOnline.value && demucs.buffer)) return
    if (isOnline.value) accompaniment.value = false
    else if (accompaniment.value) setMode(false)
    if (capture.active) void capture.finish()
  },
  { flush: 'sync' },
)

function resetMix() {
  backingVolume.value = 1
  mic.resetEffects()
}

function submitRecording() {
  if (!capture.active) return
  void capture.submit()
  if (player.isPlaying) void player.toggle()
}

function startRecording() {
  const destination = player.getKaraokeRecordDestination()
  if (!track.value || !mic.micEnabled || !destination) return
  const voice = mic.getDryInput()
  const reference =
    voice && (isLocal.value || demucs.buffer)
      ? player.session.engine?.recordingSource(demucs.buffer)
      : undefined
  const backing = reference?.node ?? player.session.engine?.getKaraokeContext()?.createGain()
  const inputs =
    voice && backing
      ? {
          voice,
          backing,
          original: reference?.original,
          release: reference?.release,
          levels: () => ({
            voice: mic.vocalVolume,
            backing: reference ? backingVolume.value : 0,
            reverb: mic.reverbAmount,
            delay: mic.delayAmount,
          }),
        }
      : undefined
  capture.start(destination.stream, track.value, reference ? 'mix' : 'voice', inputs)
  if (capture.active && player.status === 'paused' && (player.audioReady || isOnline.value))
    void player.toggle()
}

function exitKaraoke() {
  if (window.history.state?.back === '/now-playing') router.back()
  else void router.replace('/now-playing')
}

function onKeydown(event: KeyboardEvent) {
  if (document.querySelector('dialog[open]')) return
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
  if (capture.phase === 'stopping') return false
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
  pauseOnExit = (to.name === 'recordings' || to.name === 'live-karaoke') && player.isPlaying
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('beforeunload', warnOnUnload)
  if (!player.current) {
    void router.replace('/library')
    return
  }
  player.session.onRecordingEnd = () => {
    if (!capture.active || leaving.value) return false
    player.status = 'ended'
    player.progress = player.duration
    player.pendingSeek = 0
    player.schedulePersist()
    submitRecording()
    return true
  }
  if (player.status === 'ended') {
    player.status = 'paused'
    player.seek(0)
  }
  player.queueOpen = false
  void prepareAudio()
})

onBeforeUnmount(() => {
  player.session.onRecordingEnd = undefined
  closed = true
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('beforeunload', warnOnUnload)
  void capture.finish()
  capture.dispose()
  player.setKaraokeAccompaniment(false)
  player.setKaraokeBackingVolume(1)
  if (isOnline.value && accompaniment.value) {
    player.pendingSeek = player.status === 'ended' ? 0 : player.progress
    if (player.isPlaying && !pauseOnExit) void player.loadCurrent(true)
    else {
      // 进入录音页或暂停退出时，延迟到下次播放才重新请求原唱。
      player.session.cancel()
      player.audioReady = false
      player.status = 'paused'
    }
  } else if (pauseOnExit && player.isPlaying) void player.toggle()
})
</script>

<template>
  <section class="karaoke" @keydown.space.stop>
    <header class="karaoke-top">
      <h1 class="page-label">Karaoke</h1>
      <RouterLink to="/karaoke/live" class="archive">共享伴唱</RouterLink>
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
            :disabled="demucs.busy"
            :aria-pressed="!accompaniment"
            @click="setMode(false)"
          >
            原唱
          </button>
          <button
            type="button"
            :aria-pressed="accompaniment"
            :disabled="(isOnline ? !demucs.url : !hasBacking) || demucs.busy"
            @click="setMode(true)"
          >
            伴奏
          </button>
        </div>
        <div v-if="(isLocal && hasBacking) || (isOnline && mixReady)" class="ai-actions">
          <input
            v-if="isOnline"
            :key="track?.id"
            ref="linkInput"
            type="file"
            accept=".wav,.mp3,.flac"
            hidden
            aria-label="选择本地歌曲"
            @change="linkFile"
          />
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
              {{ isOnline ? '解除关联' : '删除缓存' }}
            </button>
          </template>
          <button v-else-if="demucs.busy" type="button" @click="demucs.clear">取消分离</button>
          <button
            v-else-if="isOnline"
            type="button"
            :disabled="capture.active"
            @click="linkInput?.click()"
          >
            关联本地音频并生成伴奏
          </button>
          <button v-else type="button" :disabled="capture.active" @click="useBacking()">
            Demucs · 预先生成 AI 伴奏
          </button>
        </div>
        <p class="track-note" role="status">
          {{
            error ||
            (isOnline && demucs.cached && !accompaniment && !hasBacking
              ? '耳机播放原唱，作品使用已关联的 AI 伴奏'
              : demucs.message) ||
            (isOnline && mixReady
              ? '请选择同版本 WAV、MP3 或 FLAC，仅在本机分离'
              : hasBacking
                ? '切换只影响跟唱，提交后自动提取伴奏'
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
          @change="importLyrics(fileInput)"
        />
      </section>

      <KaraokeConsole
        v-model:backing-volume="backingVolume"
        :mic="mic"
        :capture="capture"
        :leaving="leaving"
        :has-backing="hasBacking || !!demucs.buffer"
        :ai-active="aiActive"
        :separating="demucs.busy"
        :loading="player.status === 'loading' || (aiActive && !hasBacking)"
        @record="startRecording"
        @submit="submitRecording"
        @reset="resetMix"
        @preview="pauseForPreview"
      />
    </div>
  </section>
</template>

<style scoped src="@/styles/karaoke/stage.css"></style>
