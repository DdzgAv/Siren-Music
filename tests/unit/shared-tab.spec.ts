import { afterEach, describe, expect, it, vi } from 'vitest'
import { publishAudioTab, shareAudioTab } from '@/adapters/audio/shared-tab'

function session() {
  const config = vi.fn()
  const video = Object.assign(new EventTarget(), {
    readyState: 'live',
    stop: vi.fn(),
    getSettings: vi.fn(() => ({ displaySurface: 'browser' })),
    getCaptureHandle: vi.fn(() => ({ origin: location.origin, handle: 'source' })),
  })
  const audio = Object.assign(new EventTarget(), { readyState: 'live', stop: vi.fn() })
  const display = {
    getVideoTracks: () => [video],
    getAudioTracks: vi.fn(() => [audio]),
    getTracks: () => [video, audio],
  }
  const share = vi.fn(async () => display)
  vi.stubGlobal('navigator', {
    mediaDevices: { setCaptureHandleConfig: config, getDisplayMedia: share },
  })
  vi.stubGlobal(
    'MediaStream',
    class {
      constructor(private tracks: MediaStreamTrack[]) {}
      getTracks() {
        return this.tracks
      }
    },
  )
  const controller = new AbortController()
  const end = vi.fn()
  return {
    config,
    video,
    audio,
    display,
    share,
    controller,
    end,
    start: () => shareAudioTab('source', controller.signal, end),
  }
}
afterEach(() => vi.unstubAllGlobals())

describe('授权音源标签页', () => {
  it('只允许同源会话，混音只接收音频，退出同时释放画面与声音', async () => {
    const { config, video, audio, controller, start, end } = session()
    publishAudioTab('source')
    expect(config).toHaveBeenCalledWith({
      handle: 'source',
      exposeOrigin: true,
      permittedOrigins: [location.origin],
    })
    const stream = await start()
    expect(stream.getTracks()).toEqual([audio])
    controller.abort()
    video.dispatchEvent(new Event('ended'))
    expect(video.stop).toHaveBeenCalledOnce()
    expect(audio.stop).toHaveBeenCalledOnce()
    expect(end).not.toHaveBeenCalled()
  })
  it.each(['other-tab', 'window', 'origin', 'missing-audio', 'stopped'])(
    '拒绝不可用来源 %s 并释放设备',
    async (reason) => {
      const { video, audio, display, start } = session()
      if (reason === 'window') video.getSettings.mockReturnValue({ displaySurface: 'window' })
      if (reason === 'origin')
        video.getCaptureHandle.mockReturnValue({
          origin: 'https://example.invalid',
          handle: 'source',
        })
      if (reason === 'other-tab')
        video.getCaptureHandle.mockReturnValue({ origin: location.origin, handle: 'old' })
      if (reason === 'missing-audio') display.getAudioTracks.mockReturnValue([])
      if (reason === 'stopped') audio.readyState = 'ended'
      await expect(start()).rejects.toThrow(
        reason === 'missing-audio' || reason === 'stopped' ? '音频' : 'Siren Music 授权音源',
      )
      expect(video.stop).toHaveBeenCalledOnce()
      expect(audio.stop).toHaveBeenCalledOnce()
    },
  )
  it.each(['navigation', 'video', 'audio'])('断开后只结束一次 %s', async (reason) => {
    const { video, audio, start, end } = session()
    await start()
    if (reason === 'navigation') {
      video.getCaptureHandle.mockReturnValue({ origin: location.origin, handle: 'other' })
      video.dispatchEvent(new Event('capturehandlechange'))
    } else if (reason === 'audio') audio.dispatchEvent(new Event('ended'))
    else video.dispatchEvent(new Event('ended'))
    expect(end).toHaveBeenCalledOnce()
    audio.dispatchEvent(new Event('ended'))
    expect(end).toHaveBeenCalledOnce()
    expect(video.stop).toHaveBeenCalledOnce()
    expect(audio.stop).toHaveBeenCalledOnce()
  })
  it('离开后用户才同意共享也不会遗留采集', async () => {
    const { video, audio, start, controller } = session()
    const job = start()
    controller.abort()
    await expect(job).rejects.toThrow()
    expect(audio.stop).toHaveBeenCalledOnce()
    expect(video.stop).toHaveBeenCalledOnce()
  })
})
