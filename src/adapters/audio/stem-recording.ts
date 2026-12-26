import { startAudioRecording } from './recording'
import type { RecordingStems, StemInputs } from './mix-types'

// 两个录音器接在同一 AudioContext 的增益之前。暂停、跳转产生的静音或片段也会同步保留。
export function startStems(inputs: StemInputs) {
  const ctx = inputs.voice.context as AudioContext
  const taps: { source: AudioNode; dest: MediaStreamAudioDestinationNode }[] = []
  const recorders: ReturnType<typeof startAudioRecording>[] = []

  function stop() {
    for (const recorder of recorders) recorder.stop()
  }

  function dispose() {
    for (const { source, dest } of taps) {
      try {
        source.disconnect(dest)
      } catch {
        // 麦克风被拔出时已断开所有节点。
      }
      dest.stream.getTracks().forEach((track) => track.stop())
    }
  }

  try {
    for (const source of [inputs.voice, inputs.backing]) {
      const dest = ctx.createMediaStreamDestination()
      taps.push({ source, dest })
      source.connect(dest)
      const recorder = startAudioRecording(dest.stream)
      recorders.push(recorder)
      void recorder.result.catch(stop)
    }
  } catch {
    stop()
    dispose()
    return
  }

  const result = Promise.all(recorders.map((rec) => rec.result))
    .then(([voice, backing]): RecordingStems => ({ voice, backing, levels: inputs.levels() }))
    .catch(() => undefined)
    .finally(dispose)
  return { stop, result }
}
