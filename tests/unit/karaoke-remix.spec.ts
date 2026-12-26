import { describe, expect, it, vi } from 'vitest'
import { encodeWav, suppressCenter } from '@/adapters/audio/remix'
import { recordingFileName } from '@/adapters/audio/recording'
import { StemPlayer } from '@/adapters/audio/stem-player'
import { setGain } from '@/adapters/audio/gain'

describe('K 歌分轨和导出', () => {
  it('无法使用模型时移除中央声道，单声道不会把原唱当作伴奏', () => {
    const channels = [new Float32Array([1, 0.5]), new Float32Array([1, -0.5])]
    const buffer = { numberOfChannels: 2, getChannelData: (i: number) => channels[i] }
    expect(suppressCenter(buffer as AudioBuffer)).toBe(true)
    expect([...channels[0]]).toEqual([0, 0.5])
    expect([...channels[1]]).toEqual([0, 0.5])
    buffer.numberOfChannels = 1
    expect(suppressCenter(buffer as AudioBuffer)).toBe(false)
    expect([...channels[0]]).toEqual([0, 0])
  })
  it('WAV 写入正确的采样率、交错声道和限幅 PCM，按 WAV 格式下载', async () => {
    const audio = await encodeWav({
      sampleRate: 48000,
      length: 2,
      getChannelData: (channel: number) => (channel ? [-2, 1] : [0.5, -0.25]),
    } as unknown as AudioBuffer)
    const data = new DataView(await audio.arrayBuffer())
    expect(audio.size).toBe(52)
    expect(data.getUint32(24, true)).toBe(48000)
    expect(data.getUint16(22, true)).toBe(2)
    expect(data.getUint32(40, true)).toBe(8)
    expect([44, 46, 48, 50].map((i) => data.getInt16(i, true))).toEqual([
      16384, -32768, -8192, 32767,
    ])
    expect(recordingFileName('混音', audio.type)).toBe('K歌-混音.wav')
  })

  it('静音立即取消已有增益，其他音量平滑调整', () => {
    const gain = {
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
    }
    setGain(gain as unknown as AudioParam, 0.7, 1)
    setGain(gain as unknown as AudioParam, 0, 2)
    expect(gain.setTargetAtTime).toHaveBeenCalledWith(0.7, 1, 0.03)
    expect(gain.cancelScheduledValues).toHaveBeenLastCalledWith(2)
    expect(gain.setValueAtTime).toHaveBeenCalledWith(0, 2)
  })

  it('AI 伴奏跟随播放、跳转、暂停和时钟偏差，退出后解除绑定', () => {
    const audio = Object.assign(new EventTarget(), {
      paused: true,
      currentTime: 9,
      seeking: false,
      ended: false,
    })
    const start = vi.fn()
    const stop = vi.fn()
    const context = {
      currentTime: 1,
      createBufferSource: vi.fn(() => ({ start, stop, connect: vi.fn(), disconnect: vi.fn() })),
    }
    const stem = new StemPlayer(
      audio as unknown as HTMLAudioElement,
      { context } as unknown as GainNode,
    )
    stem.set({ duration: 30 } as AudioBuffer)
    expect(start).not.toHaveBeenCalled()
    audio.paused = false
    audio.dispatchEvent(new Event('playing'))
    expect(start).toHaveBeenCalledWith(0, 9)
    audio.dispatchEvent(new Event('seeking'))
    expect(stop).toHaveBeenCalledOnce()
    audio.currentTime = 18
    audio.dispatchEvent(new Event('seeked'))
    expect(start).toHaveBeenLastCalledWith(0, 18)
    audio.currentTime = 19
    context.currentTime = 2.02
    audio.dispatchEvent(new Event('timeupdate'))
    expect(start).toHaveBeenCalledTimes(2)
    context.currentTime = 3
    audio.dispatchEvent(new Event('timeupdate'))
    expect(start).toHaveBeenLastCalledWith(0, 19)
    audio.paused = true
    audio.dispatchEvent(new Event('pause'))
    expect(stop).toHaveBeenCalledTimes(3)
    stem.dispose()
    audio.paused = false
    audio.dispatchEvent(new Event('playing'))
    expect(start).toHaveBeenCalledTimes(3)
  })
})
