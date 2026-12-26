import { computed, ref, shallowRef } from 'vue'
import { recordingFileName, startAudioRecording } from '@/adapters/audio/recording'
import { startStems } from '@/adapters/audio/stem-recording'
import type { StemInputs } from '@/adapters/audio/mix-types'
import type { Track } from '@/core/source/types'
import { saveRecording, type RecordingInfo } from '@/services/recording-db'

const MAX_DURATION_SECONDS = 600

export function useKaraokeRecording() {
  const phase = ref<'idle' | 'recording' | 'stopping'>('idle')
  const active = computed(() => phase.value === 'recording')
  const seconds = ref(0)
  const message = ref('')
  const preview = shallowRef<{ url: string; fileName: string; unsaved: boolean }>()
  const editableId = ref('')
  const supported = typeof MediaRecorder !== 'undefined'
  let current: ReturnType<typeof startAudioRecording> | undefined
  let done: Promise<void> | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let disposed = false
  let stopTime: (() => void) | undefined

  function clearPreview() {
    if (preview.value) URL.revokeObjectURL(preview.value.url)
    preview.value = undefined
    editableId.value = ''
  }

  function start(
    stream: MediaStream,
    track: Track,
    mode: RecordingInfo['mode'],
    inputs?: StemInputs,
  ) {
    if (!supported || phase.value !== 'idle' || preview.value?.unsaved) return
    message.value = ''
    try {
      const id = crypto.randomUUID()
      const { id: trackId, sourceId, title, artist } = track
      const recording = startAudioRecording(stream)
      const parts = inputs && startStems(inputs)
      const createdAt = Date.now()
      current = recording
      clearPreview()
      let stoppedAt: number | undefined
      stopTime = () => {
        stoppedAt = Date.now()
        parts?.stop()
      }
      seconds.value = 0
      phase.value = 'recording'
      timer = setInterval(() => {
        seconds.value = Math.floor((Date.now() - createdAt) / 1000)
        if (seconds.value >= MAX_DURATION_SECONDS) void finish()
      }, 500)
      done = recording.result
        .then(async (audio) => {
          phase.value = 'stopping'
          const duration = Math.max(0, ((stoppedAt ?? Date.now()) - createdAt) / 1000)
          const mimeType = audio.type
          parts?.stop()
          const stems = parts ? await parts.result : undefined
          const info: RecordingInfo = {
            id,
            trackId,
            sourceId,
            title,
            artist,
            createdAt,
            duration,
            mimeType,
            size: audio.size,
            mode,
          }
          let unsaved = false
          if (stems) {
            try {
              await saveRecording({ info: { ...info, editable: true }, audio, stems })
              editableId.value = id
              message.value = '已保存混音和分轨，可继续调音'
            } catch {
              // 空间不足时尝试仅保存体积更小的现场混音。
              message.value = '分轨保存失败，已保留现场混音'
            }
          }
          if (!editableId.value) {
            try {
              await saveRecording({ info, audio })
              message.value ||= inputs ? '已保存现场混音，分轨录制失败' : '已保存到我的录音'
            } catch {
              unsaved = true
              message.value = '本地保存失败，请下载本次录音'
            }
          }
          if (!disposed)
            preview.value = {
              url: URL.createObjectURL(audio),
              fileName: recordingFileName(title, mimeType),
              unsaved,
            }
        })
        .catch((error: unknown) => {
          parts?.stop()
          message.value = error instanceof Error ? error.message : '录音未能完成'
        })
        .finally(() => {
          clearInterval(timer)
          current = undefined
          stopTime = undefined
          phase.value = 'idle'
        })
    } catch {
      message.value = '录音启动失败'
    }
  }

  async function finish() {
    if (phase.value === 'recording') {
      phase.value = 'stopping'
      clearInterval(timer)
      stopTime?.()
      current?.stop()
    }
    await done
  }

  function dispose() {
    disposed = true
    clearPreview()
  }

  return { phase, active, seconds, message, preview, editableId, supported, start, finish, dispose }
}
