import type { MixLevels, RecordingStems } from './mix-types'
import { makeImpulse } from './impulse'

interface Tracks {
  voice: AudioBuffer
  backing: AudioBuffer
  impulse: AudioBuffer
}

function graph(ctx: BaseAudioContext, tracks: Tracks, levels: MixLevels) {
  const voice = ctx.createBufferSource()
  const backing = ctx.createBufferSource()
  const vocal = ctx.createGain()
  const music = ctx.createGain()
  const reverb = ctx.createGain()
  const echo = ctx.createGain()
  const convolver = ctx.createConvolver()
  const delay = ctx.createDelay()
  convolver.buffer = tracks.impulse
  delay.delayTime.value = 0.22
  voice.buffer = tracks.voice
  backing.buffer = tracks.backing
  voice.connect(vocal).connect(ctx.destination)
  voice.connect(convolver).connect(reverb).connect(vocal)
  voice.connect(delay).connect(echo).connect(vocal)
  backing.connect(music).connect(ctx.destination)

  function adjust(next: MixLevels) {
    vocal.gain.value = next.voice
    music.gain.value = next.backing
    reverb.gain.value = next.reverb
    echo.gain.value = next.delay
  }
  adjust(levels)

  return {
    adjust,
    start(offset: number) {
      const at = ctx.currentTime
      voice.start(at, offset)
      backing.start(at, offset)
      return at
    },
    stop() {
      voice.stop()
      backing.stop()
      for (const node of [voice, backing, vocal, music, reverb, echo, convolver, delay])
        node.disconnect()
    },
  }
}

// 分块写 PCM16，避免长录音编码时阻塞整页。
export async function encodeWav(buffer: AudioBuffer): Promise<Blob> {
  const header = new DataView(new ArrayBuffer(44))
  function tag(offset: number, value: string) {
    for (let i = 0; i < value.length; i++) header.setUint8(offset + i, value.charCodeAt(i))
  }
  const bytes = buffer.length * 4
  tag(0, 'RIFF')
  header.setUint32(4, bytes + 36, true)
  tag(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 2, true)
  header.setUint32(24, buffer.sampleRate, true)
  header.setUint32(28, buffer.sampleRate * 4, true)
  header.setUint16(32, 4, true)
  header.setUint16(34, 16, true)
  tag(36, 'data')
  header.setUint32(40, bytes, true)
  const chunks: BlobPart[] = [header.buffer]
  const left = buffer.getChannelData(0)
  const right = buffer.numberOfChannels === 1 ? left : buffer.getChannelData(1)
  const chunkSize = 262144
  const pcm = (sample: number) => Math.max(-32768, Math.min(32767, Math.round(sample * 32768)))
  for (let start = 0; start < buffer.length; start += chunkSize) {
    const end = Math.min(buffer.length, start + chunkSize)
    const data = new DataView(new ArrayBuffer((end - start) * 4))
    for (let i = start; i < end; i++) {
      data.setInt16((i - start) * 4, pcm(left[i]), true)
      data.setInt16((i - start) * 4 + 2, pcm(right[i]), true)
    }
    chunks.push(data.buffer)
    if (end < buffer.length) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return new Blob(chunks, { type: 'audio/wav' })
}

export function suppressCenter(buffer: AudioBuffer) {
  const left = buffer.getChannelData(0)
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left
  let peak = 0
  for (let i = 0; i < left.length; i++) {
    const side = (left[i] - right[i]) / 2
    peak = Math.max(peak, Math.abs(side))
    left[i] = right[i] = side
  }
  return peak > 0.0001
}

export async function createRemix(
  stems: RecordingStems,
  prepare?: (original: AudioBuffer, ctx: AudioContext) => Promise<AudioBuffer>,
) {
  const ctx = new AudioContext()
  const decode = async (blob: Blob) => ctx.decodeAudioData(await blob.arrayBuffer())
  try {
    const [voice, reference] = await Promise.all([decode(stems.voice), decode(stems.backing)])
    const backing = prepare ? await prepare(reference, ctx) : reference
    const tracks = { voice, backing, impulse: makeImpulse(ctx, 1.8, 2.8) }
    const length = Math.max(voice.length, backing.length)
    let current: ReturnType<typeof graph> | undefined
    let base = 0

    function stop() {
      current?.stop()
      current = undefined
    }

    return {
      duration: length / ctx.sampleRate,
      time: () => ctx.currentTime - base,
      adjust: (levels: MixLevels) => current?.adjust(levels),
      async play(offset: number, levels: MixLevels) {
        await ctx.resume()
        stop()
        current = graph(ctx, tracks, levels)
        base = current.start(offset) - offset
      },
      stop,
      async render(levels: MixLevels) {
        const offline = new OfflineAudioContext(2, length, ctx.sampleRate)
        graph(offline, tracks, levels).start(0)
        return encodeWav(await offline.startRendering())
      },
      dispose() {
        stop()
        void ctx.close()
      },
    }
  } catch (error) {
    void ctx.close()
    throw error
  }
}
