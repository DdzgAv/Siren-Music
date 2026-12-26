import type { RecordingStems } from '@/adapters/audio/mix-types'
import { createRemix, encodeWav, suppressCenter } from '@/adapters/audio/remix'
import { separateBacking } from './demucs'
import type { RecordingInfo } from './recording-db'

export interface KaraokeTake {
  info: RecordingInfo
  stems: RecordingStems
  original: boolean
}

// 路由交接只传递一次内存引用，原曲片段和麦克风干声均不写入历史记录或数据库。
let pending: KaraokeTake | undefined
export function stageTake(take: KaraokeTake) {
  pending = take
}
export function consumeTake() {
  const take = pending
  pending = undefined
  return take
}

export async function prepareTake(take: KaraokeTake, signal?: AbortSignal) {
  let hasBacking = take.info.mode !== 'voice'
  let detail = take.info.mode === 'voice' ? '仅人声 · 当前歌曲没有可用伴奏' : '已使用 AI 伴奏'
  const mix = await createRemix(take.stems, async (reference, ctx) => {
    if (!take.original) return reference
    // 只分离跟随实际暂停、跳转录到的音乐。麦克风始终留在浏览器。
    if (signal) {
      try {
        const wav = await encodeWav(reference)
        signal.throwIfAborted()
        const result = await separateBacking(new File([wav], 'reference.wav'), signal)
        signal.throwIfAborted()
        const backing = await ctx.decodeAudioData(await result.arrayBuffer())
        detail = '已在本机提取 AI 伴奏'
        return backing
      } catch {
        signal.throwIfAborted()
      }
    }
    hasBacking = suppressCenter(reference)
    detail = hasBacking ? '已使用声道消音，可能有原唱残留' : '未提取到立体声伴奏，当前仅有人声'
    return reference
  })
  return { mix, detail, hasBacking }
}

export async function renderInterruptedTake(take: KaraokeTake) {
  const { mix } = await prepareTake(take)
  try {
    return await mix.render(take.stems.levels)
  } finally {
    mix.dispose()
  }
}
