import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioEngine } from '@/adapters/audio'

function gain() {
  return {
    connect: vi.fn(),
    gain: { value: 1, cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() },
  }
}

class TestAudio extends EventTarget {
  src = ''
  currentTime = 0
  duration = 60
  load = vi.fn()
  play = vi.fn()
  pause = vi.fn()
  removeAttribute() {
    this.src = ''
  }
}

const attach = vi.fn((_audio: TestAudio) => gain())
class TestAudioContext {
  state = 'running'
  currentTime = 0
  destination = gain()
  createGain = gain
  createMediaElementSource = attach
  createChannelSplitter = gain
  createMediaStreamDestination = gain
  resume = vi.fn(async () => {})
  close = vi.fn(async () => {})
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('K 歌音频路径', () => {
  it('切换声道不重载；在线曲目在本地混音之后仍走独立播放元素', async () => {
    vi.stubGlobal('Audio', TestAudio)
    vi.stubGlobal('AudioContext', TestAudioContext)
    const audio = new AudioEngine()
    audio.load('blob:karaoke-local')
    audio.seek(12)
    expect(await audio.prepareKaraoke()).toBe(true)
    expect(audio.hasKaraokeBacking()).toBe(true)
    audio.setKaraokeAccompaniment(true)
    audio.setKaraokeAccompaniment(false)
    expect(audio.currentTime).toBe(12)
    const local = attach.mock.calls[0]?.[0] as unknown as TestAudio
    expect(local.load).toHaveBeenCalledOnce()

    audio.load('https://example.invalid/online-song.mp3')
    expect(audio.hasKaraokeBacking()).toBe(false)
    expect(local.src).toBe('')
    await audio.prepareKaraoke()
    expect(attach).toHaveBeenCalledOnce()

    audio.load('blob:another-local-track')
    expect(audio.hasKaraokeBacking()).toBe(true)
    expect(local.src).toBe('blob:another-local-track')
    audio.destroy()
  })

  it('在线曲目直接进入 K 歌也不会接到混音节点', async () => {
    vi.stubGlobal('Audio', TestAudio)
    vi.stubGlobal('AudioContext', TestAudioContext)
    const audio = new AudioEngine()
    audio.load('https://example.invalid/online-song.mp3')
    await audio.prepareKaraoke()
    expect(attach).not.toHaveBeenCalled()
    expect(audio.hasKaraokeBacking()).toBe(false)
    audio.destroy()
  })
})
