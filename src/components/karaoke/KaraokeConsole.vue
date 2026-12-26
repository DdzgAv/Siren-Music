<script setup lang="ts">
import { computed, ref, toRefs, type UnwrapRef } from 'vue'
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
  loading?: boolean
  leaving: boolean
  live?: boolean
}>()
defineEmits<{ record: []; submit: []; reset: []; preview: [] }>()
const dialog = ref<HTMLDialogElement>()
const backingVolume = defineModel<number>('backingVolume', { required: true })
const { selectedDevice, monitorEnabled, vocalVolume } = toRefs(props.mic)

const recordingDisabled = computed(() => {
  const { leaving, capture, mic } = props
  return (
    leaving ||
    (!capture.active && (props.separating || props.loading)) ||
    (props.live && !props.hasBacking && !capture.active) ||
    capture.phase === 'stopping' ||
    (!capture.active && (!mic.micEnabled || !capture.supported || capture.preview?.unsaved))
  )
})
const recordingHint = computed(() => {
  const { capture, mic, hasBacking } = props
  if (capture.message) return capture.message
  if (!capture.supported) return '当前浏览器不支持录音'
  if (props.loading && !capture.active) return '等待歌曲加载完成'
  if (props.separating) return '等待伴奏分离完成或取消后录音'
  if (props.live && !hasBacking) return '先共享授权音源标签页'
  if (!mic.micEnabled) return '开启麦克风后可录音'
  if (!hasBacking) return '当前仅录人声，提交后可调音并导出 WAV'
  return capture.active
    ? '歌曲结束后自动进入调音，也可提前提交'
    : '提交后自动合成人声与伴奏，可调音并导出 WAV'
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
        <h2>跟唱音量 <span>MONITOR</span></h2>
        <button type="button" aria-label="重置音效" @click="$emit('reset')">重置</button>
      </div>
      <MixSlider v-model="vocalVolume" label="人声" />
      <MixSlider
        v-model="backingVolume"
        :label="aiActive || live ? '伴奏' : '底轨'"
        :disabled="!hasBacking"
      />
      <p>原唱与伴奏只切换跟唱声音，录后可单独调音。</p>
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
        @click="capture.active ? dialog?.showModal() : $emit('record')"
      >
        {{ capture.phase === 'stopping' ? '正在收尾…' : capture.active ? '确认提交' : '开始录音' }}
      </button>
      <dialog v-if="capture.active" ref="dialog" aria-labelledby="finish-title" @keydown.stop>
        <h2 id="finish-title">确认提前结束演唱？</h2>
        <p>歌曲尚未结束。提交后将停止录音，进入调音页。</p>
        <div>
          <button type="button" class="btn btn--ghost" @click="dialog?.close()">继续演唱</button>
          <button type="button" class="btn" @click="$emit('submit')">结束并提交</button>
        </div>
      </dialog>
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
