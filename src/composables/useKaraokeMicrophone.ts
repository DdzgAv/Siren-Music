import { onScopeDispose, ref, watch } from 'vue'
import { useNotice } from '@/composables/useNotice'
import { usePlayerStore } from '@/stores/player'
import {
  observeMicrophones,
  releaseMicrophone,
  requestMicrophone,
} from '@/adapters/audio/microphone'

export function useKaraokeMicrophone(prepareAudio: () => Promise<boolean>) {
  const player = usePlayerStore()
  const { notify } = useNotice()
  let pending: AbortController | null = null
  const error = ref('')
  const micEnabled = ref(false)
  const micBusy = ref(false)
  const monitorEnabled = ref(false)
  const micLevel = ref(0)
  const pitch = ref(0)
  const score = ref(0)
  const devices = ref<MediaDeviceInfo[]>([])
  const selectedDevice = ref('')
  const vocalVolume = ref(0.85)
  const reverbAmount = ref(0.2)
  const delayAmount = ref(0.12)

  let micStream: MediaStream | null = null
  let micSource: MediaStreamAudioSourceNode | null = null
  let micGain: GainNode | null = null
  let monitorGain: GainNode | null = null
  let analyser: AnalyserNode | null = null
  let reverbNode: ConvolverNode | null = null
  let reverbGain: GainNode | null = null
  let delayNode: DelayNode | null = null
  let delayGain: GainNode | null = null
  let raf = 0
  let levelData: Float32Array<ArrayBuffer> | null = null
  let lastPitch = 0
  let stableFrames = 0
  let lastScoreTick = 0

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
    if (monitorGain && ctx)
      monitorGain.gain.setTargetAtTime(enabled ? 0.5 : 0, ctx.currentTime, 0.05)
  })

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

  const inputs = observeMicrophones((list) => {
    devices.value = list
    if (selectedDevice.value && !list.some((device) => device.deviceId === selectedDevice.value)) {
      disconnectDevice()
    }
  })

  onScopeDispose(() => {
    inputs.dispose()
    stopMic()
  })

  function disconnectDevice() {
    stopMic()
    selectedDevice.value = ''
    error.value = '麦克风已断开，请选择输入设备后重新开启'
  }

  function stopMic() {
    pending?.abort()
    pending = null
    micBusy.value = false
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    if (micStream) releaseMicrophone(micStream)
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
    lastPitch = 0
    stableFrames = 0
    lastScoreTick = 0
    monitorEnabled.value = false
  }

  async function startMic() {
    if (micBusy.value || micEnabled.value) return
    const request = new AbortController()
    pending = request
    micBusy.value = true
    error.value = ''
    try {
      if (!(await prepareAudio()) || request.signal.aborted) return
      const ctx = player.getKaraokeContext()
      const dest = player.getKaraokeRecordDestination()
      if (!ctx || !dest) return

      const stream = await requestMicrophone(selectedDevice.value, request.signal)
      if (request.signal.aborted) {
        releaseMicrophone(stream)
        return
      }
      micStream = stream
      for (const track of stream.getAudioTracks()) {
        track.addEventListener(
          'ended',
          () => {
            if (micStream !== stream) return
            disconnectDevice()
            void inputs.refresh()
          },
          { once: true },
        )
      }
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
      startMeter()
      void inputs.refresh()
      notify('麦克风已开启，建议佩戴耳机')
    } catch (cause) {
      if (request.signal.aborted) return
      stopMic()
      if (
        cause instanceof DOMException &&
        ['NotFoundError', 'OverconstrainedError'].includes(cause.name)
      ) {
        error.value = selectedDevice.value
          ? '所选麦克风不可用，请重新选择'
          : '未找到麦克风，请连接设备后重试'
        selectedDevice.value = ''
        void inputs.refresh()
      } else if (cause instanceof DOMException && cause.name === 'NotAllowedError') {
        error.value = '麦克风权限被拒绝，可继续跟唱'
      } else {
        error.value =
          cause instanceof Error && !(cause instanceof DOMException)
            ? cause.message
            : '无法开启麦克风，请检查设备是否被占用'
      }
    } finally {
      if (pending === request) {
        pending = null
        micBusy.value = false
      }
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
      const level = Math.max(
        0,
        Math.min(100, Math.round(((20 * Math.log10(rms + 1e-6) + 60) / 60) * 100)),
      )
      micLevel.value = level

      const now = performance.now()
      if (now - lastScoreTick > 110) {
        lastScoreTick = now
        const detected = detectPitch(buffer, ctx.sampleRate)
        if (detected > 60 && detected < 1000 && level > 18) {
          pitch.value = Math.round(detected)
          stableFrames =
            lastPitch && Math.abs(detected - lastPitch) < 8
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
    error.value = ''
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

  return {
    error,
    micEnabled,
    micBusy,
    monitorEnabled,
    micLevel,
    pitch,
    score,
    devices,
    selectedDevice,
    vocalVolume,
    reverbAmount,
    delayAmount,
    startMic,
    stopMic,
    changeDevice,
    resetEffects,
  }
}
