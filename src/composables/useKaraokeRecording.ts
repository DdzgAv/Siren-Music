import { renderInterruptedTake, type KaraokeTake } from '@/services/karaoke-take'
import { computed, ref, shallowRef } from 'vue'
import { recordingFileName, startAudioRecording } from '@/adapters/audio/recording'
import { startStems } from '@/adapters/audio/stem-recording'
import type { StemInputs } from '@/adapters/audio/mix-types'
import type { Track } from '@/core/source/types'
import { saveRecording, type RecordingInfo } from '@/services/recording-db'

const MAX_DURATION_SECONDS = 600

export function useKaraokeRecording(onSubmit?: (take: KaraokeTake) => void) {
  let submitted = false
  let take: KaraokeTake | undefined
  const phase = ref<'idle' | 'recording' | 'stopping'>('idle')
  const active = computed(() => phase.value === 'recording')
  const seconds = ref(0)
  const message = ref('')
  const preview = shallowRef<{ url: string; fileName: string; unsaved: boolean }>()
  const editableId = ref('')
  const supported = typeof MediaRecorder !== 'undefined'
  let current: { stop: () => void } | undefined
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
      submitted = false
      take = undefined
      // 录后调音只需要两路临时录音，绝不把耳机里的原唱当作成品。
      const temporary = !!onSubmit && !!inputs
      const live = temporary ? undefined : startAudioRecording(stream)
      const parts = inputs && startStems(inputs)
      const recording = live ?? parts
      if (!recording) throw new Error()
      const createdAt = Date.now()
      current = recording
      clearPreview()
      let stoppedAt: number | undefined
      stopTime = () => {
        stoppedAt = Date.now()
        if (live) parts?.stop()
      }
      seconds.value = 0
      phase.value = 'recording'
      timer = setInterval(() => {
        seconds.value = Math.floor((Date.now() - createdAt) / 1000)
        if (seconds.value >= MAX_DURATION_SECONDS) void submit()
      }, 500)
      done = recording.result
        .then(async (result) => {
          phase.value = 'stopping'
          const duration = Math.max(0, ((stoppedAt ?? Date.now()) - createdAt) / 1000)
          if (live) parts?.stop()
          const stems = parts ? await parts.result : undefined
          const audio = result instanceof Blob ? result : stems?.voice
          if (!audio) throw new Error('没有录到有效音频，请重试')
          const mimeType = audio.type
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
          let output = audio
          if (temporary && stems) {
            const draft = { info, stems, original: !!inputs.original }
            if (submitted) {
              take = draft
              return
            }
            output = await renderInterruptedTake(draft)
            info.size = output.size
            info.mimeType = output.type
          } else if (submitted && onSubmit && mode === 'voice') {
            take = {
              info,
              original: false,
              stems: {
                voice: audio,
                backing: audio,
                levels: { voice: 1, backing: 0, reverb: 0, delay: 0 },
              },
            }
            return
          }
          let unsaved = false
          if (stems && !temporary) {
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
              await saveRecording({ info, audio: output })
              message.value ||=
                inputs && !temporary ? '已保存现场混音，分轨录制失败' : '已保存到我的录音'
            } catch {
              unsaved = true
              message.value = '本地保存失败，请下载本次录音'
            }
          }
          if (!disposed)
            preview.value = {
              url: URL.createObjectURL(output),
              fileName: recordingFileName(title, info.mimeType),
              unsaved,
            }
        })
        .catch((error: unknown) => {
          parts?.stop()
          message.value = error instanceof Error ? error.message : '录音未能完成'
        })
        .finally(() => {
          clearInterval(timer)
          inputs?.release?.()
          current = undefined
          stopTime = undefined
          phase.value = 'idle'
        })
    } catch {
      inputs?.release?.()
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

  async function submit() {
    if (!active.value) return
    submitted = true
    await finish()
    if (take && !disposed) onSubmit?.(take)
    take = undefined
  }

  function dispose() {
    disposed = true
    clearPreview()
  }

  return {
    phase,
    active,
    seconds,
    message,
    preview,
    editableId,
    supported,
    start,
    finish,
    submit,
    dispose,
  }
}
