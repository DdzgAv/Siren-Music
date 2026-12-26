import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestMicrophone } from '@/adapters/audio/microphone'

function setup() {
  let grant!: (stream: MediaStream) => void
  const deviceResult = new Promise<MediaStream>((resolve) => {
    grant = resolve
  })
  const stop = vi.fn()
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream
  const getUserMedia = vi.fn(() => deviceResult)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  return { grant, stop, stream, getUserMedia }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('K 歌麦克风', () => {
  it('请求所选设备，成功时把流交给会话', async () => {
    const { grant, stream, stop, getUserMedia } = setup()
    const result = requestMicrophone('device-2', new AbortController().signal)
    grant(stream)
    await expect(result).resolves.toBe(stream)
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: expect.objectContaining({ deviceId: { exact: 'device-2' } }),
    })
    expect(stop).not.toHaveBeenCalled()
  })

  it('离开时取消等待，并关闭随后才授权的设备流', async () => {
    const { grant, stream, stop } = setup()
    const controller = new AbortController()
    const result = requestMicrophone('', controller.signal)
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    grant(stream)
    await Promise.resolve()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('授权超时后仍会关闭迟到的设备流', async () => {
    vi.useFakeTimers()
    const { grant, stream, stop } = setup()
    const result = requestMicrophone('', new AbortController().signal, 50)
    const rejected = expect(result).rejects.toThrow('连接超时')
    await vi.advanceTimersByTimeAsync(50)
    await rejected
    grant(stream)
    await Promise.resolve()
    expect(stop).toHaveBeenCalledOnce()
  })
})
