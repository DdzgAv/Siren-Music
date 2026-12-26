<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { prepareTake, type KaraokeTake } from '@/services/karaoke-take'
import { createRemix } from '@/adapters/audio/remix'
import { recordingFileName } from '@/adapters/audio/recording'
import { loadStems, saveRecording, type RecordingInfo } from '@/services/recording-db'
import { usePlayerStore } from '@/stores/player'
import { formatDuration } from '@/utils/format'
import MixSlider from './MixSlider.vue'

const props = defineProps<{ info: RecordingInfo; take?: KaraokeTake }>()
const emit = defineEmits<{ saved: [info: RecordingInfo]; close: []; dirty: [dirty: boolean] }>()
const player = usePlayerStore()
const levels = ref({ voice: 1, backing: 1, reverb: 0, delay: 0 })
let initial = { ...levels.value }
let mix: Awaited<ReturnType<typeof createRemix>> | undefined
const position = ref(0)
const duration = ref(0)
const playing = ref(false)
const saving = ref(false)
const status = ref('正在读取人声和底轨…')
const detail = ref('')
const hasBacking = ref(props.info.mode !== 'voice')
const job = new AbortController()
const dryUrl = ref('')
const dryName = ref('')
const download = ref('')
let closed = false
let timer: ReturnType<typeof setInterval> | undefined

onMounted(async () => {
  try {
    const stems = props.take?.stems ?? (await loadStems(props.info.id))
    if (!stems || closed) throw new Error()
    initial = stems.levels
    levels.value = { ...initial }
    if (props.take) {
      status.value = props.take.original ? '正在本机提取伴奏，请保留此页面…' : '正在合成人声和伴奏…'
      const ready = await prepareTake(props.take, job.signal)
      mix = ready.mix
      detail.value = ready.detail
      hasBacking.value = ready.hasBacking
    } else {
      dryName.value = recordingFileName(props.info.title + '-干声', stems.voice.type)
      dryUrl.value = URL.createObjectURL(stems.voice)
      mix = await createRemix(stems)
    }
    if (closed) return mix.dispose()
    duration.value = mix.duration
    status.value = ''
    if (props.take) await save()
  } catch {
    status.value = props.take
      ? '无法解码录音，请返回 K 歌重新录制'
      : '无法读取分轨，仍可回放现场录音'
  }
})

function stop() {
  clearInterval(timer)
  playing.value = false
  mix?.stop()
}

async function play() {
  if (!mix) return
  if (position.value >= duration.value) position.value = 0
  try {
    if (player.isPlaying) await player.toggle()
    if (closed) return
    await mix.play(position.value, levels.value)
    if (closed) return
    playing.value = true
    clearInterval(timer)
    timer = setInterval(() => {
      position.value = Math.min(duration.value, mix?.time() ?? 0)
      if (position.value >= duration.value) stop()
    }, 100)
  } catch {
    status.value = '试听失败，请重试'
  }
}

watch(
  levels,
  (value) => {
    mix?.adjust(value)
    if (props.take && duration.value) {
      emit('dirty', true)
      status.value = '调音已更改，保存或导出即可更新作品'
    }
    if (download.value) {
      URL.revokeObjectURL(download.value)
      download.value = ''
      if (!props.take) status.value = '设置已更改，另存后可下载新混音'
    }
  },
  { deep: true },
)
watch(
  () => player.isPlaying,
  (active) => {
    if (active) stop()
  },
)

function downloadWav() {
  const link = document.createElement('a')
  link.href = download.value
  link.download = recordingFileName(props.info.title + '-混音', 'audio/wav')
  link.click()
}

async function save(exportFile = false) {
  if (!mix || saving.value) return
  if (exportFile && download.value) {
    downloadWav()
    return
  }
  stop()
  saving.value = true
  status.value = '正在合成 WAV…'
  if (download.value) URL.revokeObjectURL(download.value)
  download.value = ''
  try {
    const audio = await mix.render({ ...levels.value })
    if (closed) return
    download.value = URL.createObjectURL(audio)
    if (exportFile) downloadWav()
    const info: RecordingInfo = {
      ...props.info,
      id: props.take ? props.info.id : crypto.randomUUID(),
      title: props.info.title + ' · 混音',
      createdAt: Date.now(),
      duration: duration.value,
      mimeType: audio.type,
      size: audio.size,
      editable: false,
      mode: hasBacking.value ? 'mix' : 'voice',
    }
    await saveRecording({ info, audio })
    if (!closed) emit('saved', info)
    emit('dirty', false)
    status.value = props.take
      ? '混音已保存到「我的录音」，离开后将释放临时音轨'
      : '已另存到我的录音，原始分轨仍可编辑'
  } catch {
    status.value = download.value ? '本地存储空间不足，请直接下载 WAV' : '混音生成失败，请重试'
  } finally {
    saving.value = false
  }
}

onBeforeUnmount(() => {
  closed = true
  job.abort()
  stop()
  mix?.dispose()
  if (dryUrl.value) URL.revokeObjectURL(dryUrl.value)
  if (download.value) URL.revokeObjectURL(download.value)
})
</script>

<template>
  <section class="remix" :class="{ mixing: take }" aria-label="录后调音" @keydown.space.stop>
    <header v-if="!take">
      <h2>{{ info.title }} · 录后调音</h2>
      <button type="button" :disabled="saving" @click="$emit('close')">关闭调音</button>
    </header>
    <p v-if="detail" class="detail">{{ detail }}</p>
    <template v-if="duration">
      <div class="transport">
        <button type="button" class="btn" :disabled="saving" @click="playing ? stop() : play()">
          {{ playing ? '暂停试听' : '试听混音' }}
        </button>
        <input
          v-model.number="position"
          type="range"
          min="0"
          :max="duration"
          step="0.01"
          aria-label="试听进度"
          :style="{ '--played': (position / duration) * 100 + '%' }"
          @input="playing && play()"
        />
        <span>{{ formatDuration(position) }} / {{ formatDuration(duration) }}</span>
      </div>
      <div class="sliders">
        <div>
          <h3 v-if="take">音量 <span>LEVEL</span></h3>
          <MixSlider v-model="levels.voice" label="人声" :disabled="saving" />
          <MixSlider
            v-model="levels.backing"
            :label="take ? '背景伴奏' : '伴奏'"
            :disabled="saving || !hasBacking"
          />
        </div>
        <div>
          <h3 v-if="take">人声音效 <span>FX</span></h3>
          <MixSlider v-model="levels.reverb" label="混响" :disabled="saving" />
          <MixSlider v-model="levels.delay" label="延迟" :disabled="saving" />
        </div>
      </div>
      <div class="tools">
        <button v-if="take" type="button" class="btn" :disabled="saving" @click="save(true)">
          导出 WAV ↓
        </button>
        <button
          type="button"
          class="btn"
          :class="{ 'btn--ghost': take }"
          :disabled="saving"
          @click="save()"
        >
          {{ take ? '保存作品' : '另存混音' }}
        </button>
        <button type="button" :disabled="saving" @click="levels = { ...initial }">
          恢复录制设置
        </button>
        <a
          v-if="download && !take"
          :href="download"
          :download="recordingFileName(info.title + '-混音', 'audio/wav')"
          >下载混音 WAV</a
        >
      </div>
    </template>
    <a v-if="dryUrl" :href="dryUrl" :download="dryName">下载个人干声</a>
    <p role="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.remix {
  padding: 22px 0;
  border-block: 1px solid var(--line);
  font-size: 13px;
}
header,
.transport,
.tools {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}
header {
  justify-content: space-between;
}
h2 {
  margin: 0;
  font-size: 18px;
  overflow-wrap: anywhere;
}
header button {
  flex: none;
}
.transport input {
  min-width: 0;
  flex: 1;
  appearance: none;
  background: linear-gradient(to right, var(--ink) var(--played), var(--line) var(--played))
    center / 100% 3px no-repeat;
  height: 28px;
  cursor: pointer;
  accent-color: var(--ink);
}
.transport input::-webkit-slider-thumb {
  appearance: none;
  width: 7px;
  height: 16px;
  background: var(--ink);
}
.tools {
  flex-wrap: wrap;
  margin-top: 20px;
}
.sliders {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 36px;
}
a {
  text-decoration: underline;
  text-underline-offset: 4px;
}
p {
  margin: 8px 0 0;
  color: var(--steel);
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.mixing .transport {
  margin-block: 24px;
}
.mixing .sliders {
  padding-block: 22px 28px;
  border-block: 1px solid var(--line);
  gap: 24px 64px;
}
.mixing .sliders :deep(label) {
  grid-template-columns: 62px minmax(0, 1fr) 36px;
  min-height: 44px;
  font-size: 14px;
}
.mixing .tools {
  margin-top: 28px;
}
.mixing h3 {
  margin: 0 0 12px;
  font-size: 18px;
}
.mixing h3 span {
  color: var(--muted);
  font: 11px var(--font-display);
  letter-spacing: 0.15em;
  margin-left: 6px;
}
.mixing .detail {
  margin: 0;
  color: var(--steel);
}
@media (max-width: 650px) {
  .sliders {
    grid-template-columns: 1fr;
  }
}
</style>
