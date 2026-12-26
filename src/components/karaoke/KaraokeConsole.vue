<script setup lang="ts">
import { computed, toRefs, type UnwrapRef } from 'vue'
import type { useKaraokeMicrophone } from '@/composables/useKaraokeMicrophone'
import type { useKaraokeRecording } from '@/composables/useKaraokeRecording'
import { formatDuration } from '@/utils/format'
import MixSlider from './MixSlider.vue'

const props = defineProps<{
  mic: UnwrapRef<ReturnType<typeof useKaraokeMicrophone>>
  capture: UnwrapRef<ReturnType<typeof useKaraokeRecording>>
  hasBacking: boolean
  aiActive: boolean
  separating: boolean
  leaving: boolean
}>()
defineEmits<{ record: []; reset: []; preview: [] }>()
const backingVolume = defineModel<number>('backingVolume', { required: true })
const { selectedDevice, monitorEnabled, vocalVolume, reverbAmount, delayAmount } = toRefs(props.mic)

const recordingDisabled = computed(() => {
  const { leaving, capture, mic } = props
  return (
    leaving ||
    props.separating ||
    capture.phase === 'stopping' ||
    (!capture.active && (!mic.micEnabled || !capture.supported || capture.preview?.unsaved))
  )
})
const recordingHint = computed(() => {
  const { capture, mic, hasBacking } = props
  if (capture.message) return capture.message
  if (!capture.supported) return '当前浏览器不支持录音'
  if (props.separating) return '等待伴奏分离完成或取消后录音'
  if (!mic.micEnabled) return '开启麦克风后可录音'
  if (props.aiActive) return '人声与 AI 伴奏分轨保存，静音仍会录制'
  return hasBacking ? '人声与底轨分轨保存，静音仍会录制' : '仅录制人声，保存到本机'
})
</script>

<template>
  <aside class="karaoke-console" aria-label="K 歌设置">
    <section class="console-block">
      <div class="section-head">
        <h2>麦克风 <span>MIC</span></h2>
        <button
          class="monitor"
          type="button"
          :aria-pressed="monitorEnabled"
          :disabled="!mic.micEnabled"
          @click="monitorEnabled = !monitorEnabled"
        >
          监听
        </button>
      </div>
      <button
        class="btn mic-button"
        :class="{ 'btn--ghost': mic.micEnabled }"
        type="button"
        :disabled="mic.micBusy || capture.active || leaving"
        @click="mic.micEnabled ? mic.stopMic() : mic.startMic()"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="7" y="2" width="6" height="10" rx="3" />
          <path d="M4 9a6 6 0 0 0 12 0M10 15v3M7 18h6" />
        </svg>
        {{ mic.micEnabled ? '关闭麦克风' : mic.micBusy ? '连接中…' : '开启麦克风' }}
      </button>
      <select
        v-model="selectedDevice"
        :disabled="mic.micBusy || capture.active || leaving"
        aria-label="麦克风设备"
        @change="mic.changeDevice"
        @keydown.stop
      >
        <option value="">默认输入</option>
        <option v-for="(device, i) in mic.devices" :key="device.deviceId" :value="device.deviceId">
          {{ device.label || '麦克风 ' + (i + 1) }}
        </option>
      </select>
      <div
        class="level-meter"
        role="meter"
        aria-label="输入电平"
        :aria-valuenow="mic.micLevel"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <span :style="{ width: mic.micLevel + '%' }"></span>
      </div>
      <div v-if="mic.micEnabled" class="feedback">
        <span>{{ mic.pitch ? mic.pitch + ' Hz' : '等待人声' }}</span>
        <span>人声稳定度 {{ mic.pitch ? mic.score + ' / 100' : '—' }}</span>
      </div>
      <p role="status" :class="{ error: mic.error }">
        {{ mic.error || '建议戴耳机，避免监听时啸叫' }}
      </p>
    </section>

    <section class="console-block">
      <div class="section-head">
        <h2>音效 <span>MIX</span></h2>
        <button type="button" aria-label="重置音效" @click="$emit('reset')">重置</button>
      </div>
      <MixSlider v-model="vocalVolume" label="人声" />
      <MixSlider
        v-model="backingVolume"
        :label="aiActive ? '伴奏' : '底轨'"
        :disabled="!hasBacking"
      />
      <MixSlider v-model="reverbAmount" label="混响" />
      <MixSlider v-model="delayAmount" label="延迟" />
    </section>

    <section class="console-block">
      <div class="section-head">
        <h2>录音 <span>REC</span></h2>
        <span v-if="capture.active" class="timer">{{ formatDuration(capture.seconds) }}</span>
        <a
          v-else-if="capture.preview"
          :href="capture.preview.url"
          :download="capture.preview.fileName"
          >下载本次录音</a
        >
      </div>
      <button
        class="btn record"
        :class="{ 'btn--ghost': !capture.active, 'is-recording': capture.active }"
        type="button"
        :disabled="recordingDisabled"
        @click="$emit('record')"
      >
        {{ capture.phase === 'stopping' ? '正在保存…' : capture.active ? '停止录音' : '开始录音' }}
      </button>
      <p role="status" :class="{ error: capture.preview?.unsaved }">{{ recordingHint }}</p>
      <RouterLink
        v-if="capture.editableId"
        class="edit-link"
        :to="{ path: '/recordings', query: { edit: capture.editableId } }"
      >
        调整人声和伴奏 · 另存混音 →
      </RouterLink>
      <audio
        v-if="capture.preview && !leaving"
        :src="capture.preview.url"
        controls
        @play="$emit('preview')"
        @keydown.stop
      ></audio>
    </section>
  </aside>
</template>

<style scoped src="@/styles/karaoke/console.css"></style>
