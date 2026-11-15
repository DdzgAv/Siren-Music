<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { usePlayerStore } from '@/stores/player'
import { useNotice } from '@/composables/useNotice'
import { findActiveLine } from '@/core/lyrics/parse'

const router = useRouter()
const player = usePlayerStore()
const { notify } = useNotice()

const track = computed(() => player.current)
const cover = computed(() => track.value?.coverUrl ?? '')
const activeIndex = computed(() => findActiveLine(player.lyrics, player.progress))
const progressPercent = computed(() =>
  player.duration > 0 ? Math.min((player.progress / player.duration) * 100, 100) : 0,
)
const recordName = computed(() => `K歌-${track.value?.title ?? '未命名'}.webm`)

const scroller = ref<HTMLElement | null>(null)
const accompaniment = ref(true)
const audioReady = ref(false)
const error = ref('')
const micEnabled = ref(false)
const micBusy = ref(false)
const monitorEnabled = ref(false)
const micLevel = ref(0)
const pitch = ref(0)
const score = ref(0)
const devices = ref<MediaDeviceInfo[]>([])
const selectedDevice = ref('')
const recording = ref(false)
const recordSeconds = ref(0)
const recordUrl = ref('')
const vocalVolume = ref(0.85)
const reverbAmount = ref(0.2)
const delayAmount = ref(0.12)
const recordingSupported = typeof MediaRecorder !== 'undefined'

let micStream: MediaStream | null = null
let micSource: MediaStreamAudioSourceNode | null = null
let micGain: GainNode | null = null
let monitorGain: GainNode | null = null
let analyser: AnalyserNode | null = null
let reverbNode: ConvolverNode | null = null
let reverbGain: GainNode | null = null
let delayNode: DelayNode | null = null
let delayGain: GainNode | null = null
let recordRecorder: MediaRecorder | null = null
let recordChunks: Blob[] = []
let recordTimer: number | null = null
let raf = 0
let levelData: Float32Array<ArrayBuffer> | null = null
let lastPitch = 0
let stableFrames = 0
let lastScoreTick = 0

watch(activeIndex, async () => {
  await nextTick()
  const line = scroller.value?.querySelector<HTMLElement>('.lyric-line.is-active')
  line?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}, { immediate: true })

watch(vocalVolume, (value) => {
  const ctx = player.getKaraokeContext()
  if (micGain && ctx) micGain.gain.setTargetAtTime(value, ctx.currentTime, 0.04)
})

watch(reverbAmount, (value) => {
  const ctx = player.getKaraokeContext()
  if (reverbGain && ctx) reverbGain.gain.setTargetAtTime(value, ctx.currentTime, 0.06)
})

watch(delayAmount, (value) => {
  const ctx = player.getKaraokeContext()
  if (delayGain && ctx) delayGain.gain.setTargetAtTime(value, ctx.currentTime, 0.06)
})

watch(monitorEnabled, (enabled) => {
  const ctx = player.getKaraokeContext()
  if (monitorGain && ctx) monitorGain.gain.setTargetAtTime(enabled ? 0.5 : 0, ctx.currentTime, 0.05)
})

function setMode(value: boolean) {
  accompaniment.value = value
  player.setKaraokeAccompaniment(value)
}

function onSeek(event: Event) {
  player.seek(Number((event.target as HTMLInputElement).value))
}

function formatTime(seconds: number): string {
  const value = Math.max(0, seconds)
  const min = Math.floor(value / 60)
  const sec = Math.floor(value % 60)
  return `${min}:${String(sec).padStart(2, '0')}`
}

function makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay)
    }
  }
  return buffer
}

function setupMicEffects(ctx: AudioContext, dest: MediaStreamAudioDestinationNode) {
  if (!micGain) return
  reverbNode = ctx.createConvolver()
  reverbNode.buffer = makeImpulse(ctx, 1.8, 2.8)
  reverbGain = ctx.createGain()
  reverbGain.gain.value = reverbAmount.value
  micGain.connect(reverbNode)
  reverbNode.connect(reverbGain)
  reverbGain.connect(dest)

  delayNode = ctx.createDelay(0.8)
  delayNode.delayTime.value = 0.22
  delayGain = ctx.createGain()
  delayGain.gain.value = delayAmount.value
  micGain.connect(delayNode)
  delayNode.connect(delayGain)
  delayGain.connect(dest)
}

async function refreshDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return
  try {
    const list = await navigator.mediaDevices.enumerateDevices()
    devices.value = list.filter((item) => item.kind === 'audioinput')
    if (!selectedDevice.value && devices.value[0]) selectedDevice.value = devices.value[0].deviceId
  } catch {
    devices.value = []
  }
}

function stopMic() {
  if (recording.value) stopRecording()
  if (raf) cancelAnimationFrame(raf)
  raf = 0
  micStream?.getTracks().forEach((track) => track.stop())
  micStream = null
  micSource?.disconnect()
  micSource = null
  micGain?.disconnect()
  micGain = null
  monitorGain?.disconnect()
  monitorGain = null
  reverbNode?.disconnect()
  reverbNode = null
  reverbGain?.disconnect()
  reverbGain = null
  delayNode?.disconnect()
  delayNode = null
  delayGain?.disconnect()
  delayGain = null
  analyser = null
  micEnabled.value = false
  micLevel.value = 0
  pitch.value = 0
  score.value = 0
  monitorEnabled.value = false
}

async function startMic() {
  if (micBusy.value || micEnabled.value) return
  micBusy.value = true
  error.value = ''
  try {
    const ctx = player.getKaraokeContext()
    const dest = player.getKaraokeRecordDestination()
    if (!ctx || !dest) throw new Error('K 歌音频尚未就绪，请重试')

    micStream = await new Promise<MediaStream>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('麦克风连接超时，请重试')), 8000)
      navigator.mediaDevices
        .getUserMedia({
          audio: {
            ...(selectedDevice.value ? { deviceId: { exact: selectedDevice.value } } : {}),
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        })
        .then((stream) => {
          window.clearTimeout(timer)
          resolve(stream)
        })
        .catch((cause: unknown) => {
          window.clearTimeout(timer)
          reject(cause instanceof Error ? cause : new Error('无法访问麦克风'))
        })
    })
    micSource = ctx.createMediaStreamSource(micStream)
    analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    levelData = new Float32Array(analyser.fftSize)
    micSource.connect(analyser)

    micGain = ctx.createGain()
    micGain.gain.value = vocalVolume.value
    micSource.connect(micGain)
    micGain.connect(dest)

    monitorGain = ctx.createGain()
    monitorGain.gain.value = monitorEnabled.value ? 0.5 : 0
    micGain.connect(monitorGain)
    monitorGain.connect(ctx.destination)

    setupMicEffects(ctx, dest)
    micEnabled.value = true
    await refreshDevices()
    startMeter()
    notify('麦克风已开启，建议佩戴耳机')
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '无法访问麦克风'
    error.value = /denied|permission/i.test(message)
      ? '麦克风权限被拒绝，可继续使用伴奏模式'
      : message
    notify(error.value)
  } finally {
    micBusy.value = false
  }
}

function startMeter() {
  const ctx = player.getKaraokeContext()
  if (!analyser || !ctx || !levelData) return
  const buffer = levelData
  const detector = () => {
    if (!analyser) return
    analyser.getFloatTimeDomainData(buffer)
    let sum = 0
    for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i]
    const rms = Math.sqrt(sum / buffer.length)
    const level = Math.max(0, Math.min(100, Math.round(((20 * Math.log10(rms + 1e-6) + 60) / 60) * 100)))
    micLevel.value = level

    const now = performance.now()
    if (now - lastScoreTick > 110) {
      lastScoreTick = now
      const detected = detectPitch(buffer, ctx.sampleRate)
      if (detected > 60 && detected < 1000 && level > 18) {
        pitch.value = Math.round(detected)
        stableFrames = lastPitch && Math.abs(detected - lastPitch) < 8
          ? Math.min(24, stableFrames + 1)
          : Math.max(0, stableFrames - 1)
        lastPitch = detected
        const target = Math.min(98, Math.round(level * 0.45 + stableFrames * 2.2))
        score.value = Math.round(score.value * 0.82 + target * 0.18)
      } else {
        pitch.value = 0
        stableFrames = Math.max(0, stableFrames - 1)
        lastPitch = 0
        score.value = Math.max(0, Math.round(score.value * 0.97))
      }
    }
    raf = requestAnimationFrame(detector)
  }
  raf = requestAnimationFrame(detector)
}

function detectPitch(buffer: Float32Array, sampleRate: number): number {
  let rms = 0
  for (let i = 0; i < buffer.length; i += 1) rms += buffer[i] * buffer[i]
  rms = Math.sqrt(rms / buffer.length)
  if (rms < 0.008) return 0

  let bestLag = -1
  let bestCorrelation = 0
  const minLag = Math.floor(sampleRate / 1000)
  const maxLag = Math.min(Math.floor(sampleRate / 70), buffer.length - 1)
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let correlation = 0
    for (let i = 0; i < buffer.length - lag; i += 1) {
      correlation += buffer[i] * buffer[i + lag]
    }
    correlation /= buffer.length - lag
    if (correlation > bestCorrelation) {
      bestCorrelation = correlation
      bestLag = lag
    }
  }
  if (bestLag < 0 || bestCorrelation < 0.001) return 0
  return sampleRate / bestLag
}

async function changeDevice() {
  if (!micEnabled.value) return
  stopMic()
  await startMic()
}

function resetEffects() {
  vocalVolume.value = 0.85
  reverbAmount.value = 0.2
  delayAmount.value = 0.12
  notify('已恢复默认音效')
}

function startRecording() {
  if (!micEnabled.value) {
    notify('先开启麦克风再录音')
    return
  }
  const stream = player.getKaraokeRecordStream()
  if (!stream || !recordingSupported) {
    notify('当前浏览器不支持录音')
    return
  }
  recordChunks = []
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  const mimeType = types.find((type) => MediaRecorder.isTypeSupported(type))
  try {
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    recordRecorder = recorder
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) recordChunks.push(event.data)
    }
    recorder.onstop = () => {
      const blob = new Blob(recordChunks, { type: recorder.mimeType || 'audio/webm' })
      if (recordUrl.value) URL.revokeObjectURL(recordUrl.value)
      recordUrl.value = URL.createObjectURL(blob)
      recording.value = false
      if (recordTimer) window.clearInterval(recordTimer)
      recordTimer = null
    }
    recorder.start()
    recording.value = true
    recordSeconds.value = 0
    recordTimer = window.setInterval(() => {
      recordSeconds.value += 1
    }, 1000)
  } catch {
    notify('录音启动失败')
  }
}

function stopRecording() {
  if (recordRecorder && recordRecorder.state !== 'inactive') recordRecorder.stop()
  recordRecorder = null
  recording.value = false
  if (recordTimer) window.clearInterval(recordTimer)
  recordTimer = null
}

async function exitKaraoke() {
  player.setKaraokeAccompaniment(false)
  stopMic()
  if (recordUrl.value) {
    URL.revokeObjectURL(recordUrl.value)
    recordUrl.value = ''
  }
  await router.push('/now-playing')
}

onMounted(async () => {
  if (!player.current) {
    await router.replace('/library')
    return
  }
  if (player.queueOpen) player.queueOpen = false
  audioReady.value = await player.prepareKaraoke()
  if (!audioReady.value) {
    error.value = '当前浏览器不支持 K 歌音频处理'
    return
  }
  player.setKaraokeAccompaniment(true)
  if (!player.isPlaying) await player.toggle()
})

onBeforeUnmount(() => {
  player.setKaraokeAccompaniment(false)
  stopMic()
  if (recordTimer) window.clearInterval(recordTimer)
})
</script>

<template>
  <section class="karaoke">
    <header class="karaoke-top">
      <button class="back" type="button" @click="exitKaraoke">← 退出 K 歌</button>
      <div class="karaoke-brand">
        <span>KARAOKE / 声场练习室</span>
        <strong>{{ track?.title ?? '未在播放' }}</strong>
      </div>
      <span class="karaoke-status">{{ audioReady ? 'AUDIO READY' : 'AUDIO OFFLINE' }}</span>
    </header>

    <div class="karaoke-stage">
      <aside class="track-panel">
        <div class="karaoke-cover">
          <img v-if="cover" :src="cover" alt="" />
          <span v-else>NO COVER</span>
        </div>
        <h1>{{ track?.title ?? '先播放一首歌' }}</h1>
        <p class="artist">{{ track?.artist ?? 'K 歌模式需要当前曲目' }}</p>

        <div class="mode-switch" role="group" aria-label="音轨模式">
          <button :class="{ active: !accompaniment }" type="button" @click="setMode(false)">原唱</button>
          <button :class="{ active: accompaniment }" type="button" @click="setMode(true)">伴奏</button>
        </div>

        <div class="seek-line">
          <input
            class="seek"
            type="range"
            min="0"
            :max="player.duration || 0"
            step="0.1"
            :value="player.progress"
            :disabled="!player.duration"
            :style="{ background: `linear-gradient(to right, #f5f5f5 ${progressPercent}%, #333 ${progressPercent}%)` }"
            aria-label="K 歌进度"
            @input="onSeek"
          />
        </div>
        <div class="time-line">
          <span>{{ formatTime(player.progress) }}</span>
          <span>{{ formatTime(player.duration) }}</span>
        </div>

        <div class="transport">
          <button type="button" aria-label="上一首" @click="player.prev()">‹</button>
          <button class="transport-main" type="button" :aria-label="player.isPlaying ? '暂停' : '播放'" @click="player.toggle()">
            {{ player.isPlaying ? '暂停' : '播放' }}
          </button>
          <button type="button" aria-label="下一首" @click="player.next()">›</button>
        </div>

        <p v-if="error" class="karaoke-error">{{ error }}</p>
        <p class="karaoke-tip">建议佩戴耳机 · 伴奏通过中置声道抵消生成</p>
      </aside>

      <section class="lyrics-panel">
        <div class="lyrics-head">
          <span>LYRICS / 歌词</span>
          <span>{{ player.lyrics.length ? `${player.lyrics.length} 行` : 'NO LYRICS' }}</span>
        </div>
        <div v-if="player.lyrics.length" ref="scroller" class="lyrics-scroller">
          <p
            v-for="(line, index) in player.lyrics"
            :key="`${line.time}-${index}`"
            class="lyric-line"
            :class="{ 'is-active': index === activeIndex }"
          >
            {{ line.text }}
          </p>
        </div>
        <div v-else class="lyrics-empty">
          <p>暂无歌词</p>
          <span>播放带歌词的在线歌曲，或在播放页为本地歌曲导入 LRC。</span>
        </div>
      </section>

      <aside class="score-panel">
        <p>SCORE / 即时评分</p>
        <strong>{{ String(score).padStart(2, '0') }}</strong>
        <span>/ 100</span>
        <small>{{ pitch ? `${pitch} Hz` : micEnabled ? '等待人声…' : '麦克风未开启' }}</small>
      </aside>
    </div>

    <footer class="karaoke-console">
      <section class="console-block">
        <p class="console-label">MIC / 麦克风</p>
        <div class="console-row">
          <button class="console-btn" type="button" :disabled="micBusy" @click="micEnabled ? stopMic() : startMic()">
            {{ micEnabled ? '关闭麦克风' : micBusy ? '连接中…' : '开启麦克风' }}
          </button>
          <button
            class="console-btn"
            :class="{ active: monitorEnabled }"
            type="button"
            :disabled="!micEnabled"
            @click="monitorEnabled = !monitorEnabled"
          >
            监听
          </button>
          <select v-model="selectedDevice" class="device-select" :disabled="!micEnabled" @change="changeDevice">
            <option v-if="!devices.length" value="">默认输入</option>
            <option v-for="device in devices" :key="device.deviceId" :value="device.deviceId">
              {{ device.label || '麦克风' }}
            </option>
          </select>
        </div>
        <div class="level-meter"><span :style="{ width: `${micLevel}%` }"></span></div>
        <small class="console-hint">监听可能啸叫，请戴耳机</small>
      </section>

      <section class="console-block">
        <p class="console-label">MIX / 音效</p>
        <label class="effect-row">人声 <input v-model.number="vocalVolume" type="range" min="0" max="1" step="0.01" /></label>
        <label class="effect-row">混响 <input v-model.number="reverbAmount" type="range" min="0" max="1" step="0.01" /></label>
        <label class="effect-row">延迟 <input v-model.number="delayAmount" type="range" min="0" max="1" step="0.01" /></label>
        <button class="text-btn" type="button" @click="resetEffects">重置音效</button>
      </section>

      <section class="console-block">
        <p class="console-label">REC / 录音</p>
        <button class="console-btn" type="button" :disabled="!micEnabled || !recordingSupported" @click="recording ? stopRecording() : startRecording()">
          {{ recording ? '停止录音' : '开始录音' }}
        </button>
        <small class="console-hint">{{ recording ? `录音中 · ${recordSeconds}s` : '人声 + 伴奏混合录制' }}</small>
        <audio v-if="recordUrl" class="record-audio" :src="recordUrl" controls></audio>
        <a v-if="recordUrl" class="download-link" :href="recordUrl" :download="recordName">保存录音</a>
      </section>
    </footer>
  </section>
</template>

<style scoped>
.karaoke {
  position: fixed;
  inset: 0;
  z-index: 55;
  display: flex;
  flex-direction: column;
  background: #080808;
  color: #f5f5f5;
  font-family: var(--font-sans);
}

.karaoke-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  height: 72px;
  flex: 0 0 auto;
  padding: 0 32px;
  border-bottom: 1px solid #262626;
}

.back {
  color: #d4d4d4;
  font-size: 12px;
}

.back:hover {
  color: #fff;
}

.karaoke-brand {
  display: flex;
  align-items: baseline;
  gap: 18px;
  min-width: 0;
}

.karaoke-brand span {
  color: #777;
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.16em;
}

.karaoke-brand strong {
  overflow: hidden;
  max-width: 52vw;
  font-size: 16px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.karaoke-status {
  color: #777;
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.karaoke-stage {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr) 180px;
  gap: 34px;
  min-height: 0;
  flex: 1;
  padding: 30px 32px 22px;
}

.track-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.karaoke-cover {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  border: 1px solid #333;
  background: #111;
  overflow: hidden;
  color: #666;
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.karaoke-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.track-panel h1 {
  margin: 18px 0 0;
  overflow: hidden;
  color: #fff;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.artist {
  margin: 6px 0 0;
  color: #777;
  font-size: 12px;
}

.mode-switch {
  display: flex;
  gap: 0;
  margin-top: 22px;
  border: 1px solid #333;
}

.mode-switch button {
  flex: 1;
  height: 32px;
  color: #777;
  font-size: 11px;
}

.mode-switch button.active {
  background: #f5f5f5;
  color: #080808;
  font-weight: 700;
}

.seek-line {
  margin-top: 20px;
}

.seek {
  width: 100%;
  height: 3px;
  appearance: none;
  cursor: pointer;
}

.seek::-webkit-slider-thumb {
  width: 9px;
  height: 9px;
  border-radius: 0;
  background: #fff;
  appearance: none;
}

.seek:disabled {
  cursor: default;
  opacity: 0.4;
}

.time-line {
  display: flex;
  justify-content: space-between;
  margin-top: 7px;
  color: #777;
  font-family: var(--font-display);
  font-size: 10px;
}

.transport {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 18px;
}

.transport button {
  height: 32px;
  min-width: 34px;
  border: 1px solid #333;
  color: #aaa;
  font-size: 18px;
}

.transport .transport-main {
  flex: 1;
  border-color: #f5f5f5;
  color: #fff;
  font-size: 11px;
}

.transport button:hover {
  border-color: #fff;
  color: #fff;
}

.karaoke-error {
  margin: 16px 0 0;
  color: var(--accent);
  font-size: 11px;
}

.karaoke-tip {
  margin: auto 0 0;
  color: #555;
  font-size: 10px;
  line-height: 1.6;
}

.lyrics-panel {
  position: relative;
  min-height: 0;
  overflow: hidden;
}

.lyrics-head {
  display: flex;
  justify-content: space-between;
  padding-bottom: 12px;
  border-bottom: 1px solid #262626;
  color: #666;
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.14em;
}

.lyrics-scroller {
  height: calc(100% - 30px);
  padding: 12vh 0;
  overflow-y: auto;
  scrollbar-width: none;
}

.lyrics-scroller::-webkit-scrollbar {
  display: none;
}

.lyric-line {
  margin: 0;
  padding: 7px 18px;
  color: #555;
  font-size: 22px;
  line-height: 1.45;
  transition:
    color 0.2s ease,
    font-size 0.2s ease,
    background 0.2s ease;
}

.lyric-line.is-active {
  border-left: 3px solid var(--accent);
  padding-left: 15px;
  background: #181818;
  color: #fff;
  font-size: 30px;
  font-weight: 700;
  line-height: 1.35;
}

.lyrics-empty {
  display: flex;
  height: 70%;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #777;
}

.lyrics-empty p {
  margin: 0;
  color: #ddd;
  font-size: 22px;
}

.lyrics-empty span {
  font-size: 11px;
}

.score-panel {
  align-self: start;
  padding: 16px;
  border: 1px solid #262626;
}

.score-panel p {
  margin: 0;
  color: #666;
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.score-panel strong {
  display: inline-block;
  margin-top: 10px;
  color: #fff;
  font-family: var(--font-display);
  font-size: 54px;
  font-weight: 500;
  line-height: 1;
}

.score-panel > span {
  color: #555;
  font-size: 11px;
}

.score-panel small {
  display: block;
  margin-top: 12px;
  color: #777;
  font-size: 10px;
}

.karaoke-console {
  display: grid;
  grid-template-columns: 1.1fr 1fr 0.9fr;
  gap: 0;
  flex: 0 0 188px;
  border-top: 1px solid #262626;
  background: #0d0d0d;
}

.console-block {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 18px 24px;
  border-right: 1px solid #262626;
}

.console-block:last-child {
  border-right: 0;
}

.console-label {
  margin: 0 0 10px;
  color: #666;
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.14em;
}

.console-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.console-btn,
.text-btn {
  height: 30px;
  padding: 0 12px;
  border: 1px solid #3a3a3a;
  color: #ccc;
  font-size: 11px;
  white-space: nowrap;
}

.console-btn:hover,
.text-btn:hover,
.console-btn.active {
  border-color: #fff;
  color: #fff;
}

.console-btn:disabled {
  cursor: default;
  opacity: 0.35;
}

.device-select {
  min-width: 0;
  flex: 1;
  height: 30px;
  padding: 0 6px;
  border: 1px solid #3a3a3a;
  outline: 0;
  background: #0d0d0d;
  color: #aaa;
  font-size: 10px;
}

.level-meter {
  height: 2px;
  margin-top: 12px;
  background: #292929;
}

.level-meter span {
  display: block;
  height: 100%;
  background: #f5f5f5;
  transition: width 0.1s linear;
}

.console-hint {
  margin-top: 7px;
  overflow: hidden;
  color: #555;
  font-size: 10px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.effect-row {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  margin-bottom: 3px;
  color: #888;
  font-size: 10px;
}

.effect-row input {
  width: 100%;
  height: 2px;
  accent-color: #f5f5f5;
}

.text-btn {
  align-self: flex-start;
  height: 24px;
  margin-top: 4px;
  padding: 0 8px;
  border-color: transparent;
  color: #666;
  font-size: 10px;
}

.record-audio {
  width: 100%;
  height: 28px;
  margin-top: 7px;
}

.download-link {
  margin-top: 5px;
  color: #ccc;
  font-size: 10px;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.download-link:hover {
  color: #fff;
}

@media (max-width: 1100px) {
  .karaoke-stage {
    grid-template-columns: 260px minmax(0, 1fr);
  }

  .score-panel {
    display: none;
  }
}

@media (max-width: 760px) {
  .karaoke-stage {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }

  .track-panel {
    display: none;
  }

  .karaoke-console {
    grid-template-columns: 1fr;
    flex-basis: auto;
    max-height: 40vh;
    overflow-y: auto;
  }
}
</style>
