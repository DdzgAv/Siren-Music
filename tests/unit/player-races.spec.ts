import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { clearSources, registerSource } from '@/core/source/registry'
import type { StreamHandle, Track } from '@/core/source/types'
import { localSource } from '@/sources/local'
import { usePlayerStore } from '@/stores/player'

function deferred<T>() {
  let resolve!: (item: T) => void
  let reject!: (cause: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

const media: { audio?: TestAudio } = {}
class TestAudio extends EventTarget {
  duration = 200
  currentTime = 0
  src = ''
  paused = true
  constructor() {
    super()
    media.audio = this
  }
  removeAttribute() {
    this.src = ''
  }
  load() {
    this.currentTime = 0
    if (this.src) this.dispatchEvent(new Event('loadedmetadata'))
  }
  pause() {
    this.paused = true
    this.dispatchEvent(new Event('pause'))
  }
  async play() {
    this.paused = false
    this.dispatchEvent(new Event('play'))
    if (this.src !== 'blob:buffer') this.dispatchEvent(new Event('playing'))
  }
}

function song(id: string, sourceId = 'demo'): Track {
  return {
    id,
    nativeId: id,
    sourceId,
    artist: '',
    album: '',
    title: id,
    duration: 200,
    format: 'wav',
  }
}
const a = song('A')
const b = song('B')
const stream = (track: Track) => ({
  url: 'blob:' + track.id,
  mimeType: 'audio/wav',
  revoke: vi.fn(),
})
const snapshot = {
  queue: [a, b],
  trackId: a.id,
  progress: 83,
  mode: 'sequential' as const,
  volume: 1,
}

describe('播放请求、断点和歌词的所有权', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    vi.stubGlobal('Audio', TestAudio)
    registerSource({ ...localSource, id: 'demo', getStream: async (t) => stream(t) })
  })
  afterEach(() => {
    usePlayerStore().stop()
    clearSources()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('酷狗伴奏使用临时本地流并保留进度，切回原唱和切歌恢复正常取流', async () => {
    const getStream = vi.fn(async (t: Track) => stream(t))
    registerSource({ ...localSource, id: 'kugou', getStream })
    const p = usePlayerStore()
    const queue = [song('A', 'kugou'), song('B', 'kugou')]
    p.restore({ ...snapshot, queue })
    await p.loadCurrent(false, 'blob:backing')
    expect(getStream).not.toHaveBeenCalled()
    expect(media.audio?.src).toBe('blob:backing')
    expect(media.audio?.currentTime).toBe(83)
    expect(p.current).toEqual(queue[0])
    await p.loadCurrent(true)
    expect(media.audio?.src).toBe('blob:A')
    await p.loadCurrent(true, 'blob:backing')
    await p.next()
    expect(media.audio?.src).toBe('blob:B')
    expect(getStream).toHaveBeenCalledTimes(2)
  })

  it.each(['late', 'failed', 'stop', 'remove'])('切换或取消后忽略迟到的请求 %s', async (action) => {
    const p = usePlayerStore()
    const wait = deferred<StreamHandle>()
    const old = stream(a)
    let signal: AbortSignal | undefined
    registerSource({
      ...localSource,
      getStream: (_, input) => {
        signal = input
        return wait.promise
      },
    })
    const loading = p.playQueue([song('A', 'local')])
    if (action === 'stop') p.stop()
    else if (action === 'remove') await p.removeAt(0)
    else await p.playQueue([b])
    expect(signal?.aborted).toBe(true)
    if (action === 'failed') wait.reject(new Error('late'))
    else wait.resolve(old)
    await loading
    if (action !== 'failed') expect(old.revoke).toHaveBeenCalledOnce()
    if (action === 'stop' || action === 'remove') {
      expect(p.status).toBe('idle')
      expect(p.session.engine).toBeUndefined()
    } else {
      expect(media.audio?.src).toBe('blob:B')
      expect(p.status).toBe('playing')
      expect(p.failures).toBe(0)
    }
  })

  it('正在播放时切歌立即停止旧音频，超时后跳过，旧流单独释放', async () => {
    const wait = deferred<StreamHandle>()
    registerSource({ ...localSource, getStream: () => wait.promise })
    const p = usePlayerStore()
    await p.playQueue([a, song('slow', 'local'), b])
    const pending = p.next()
    expect(p.status).toBe('loading')
    expect(media.audio?.paused).toBe(true)
    await vi.advanceTimersByTimeAsync(10001)
    expect(media.audio?.src).toBe('blob:B')
    const late = stream(a)
    wait.resolve(late)
    await pending
    expect(late.revoke).toHaveBeenCalledOnce()
    expect(media.audio?.src).toBe('blob:B')
  })

  it('仅收到元数据和 play，仍按超时处理，连续三次失败停止', async () => {
    const p = usePlayerStore()
    await p.playQueue([song('buffer'), song('buffer'), song('buffer'), b])
    await vi.advanceTimersByTimeAsync(30010)
    expect(p.failures).toBe(3)
    expect(p.status).toBe('error')
    expect(p.index).toBe(2)
    expect(media.audio?.paused).toBe(true)
  })

  it('跳过需要登录的同源曲目，继续本地播放', async () => {
    const online = vi.fn(async () => {
      throw new Error('需要登录酷狗账号')
    })
    registerSource({ ...localSource, id: 'online', getStream: online })
    registerSource({ ...localSource, getStream: async (t) => stream(t) })
    const p = usePlayerStore()
    await p.playQueue([...['a', 'b', 'c'].map((id) => song(id, 'online')), song('local', 'local')])
    await vi.advanceTimersByTimeAsync(1)
    expect(online).toHaveBeenCalledOnce()
    expect(media.audio?.src).toBe('blob:local')
    expect(p.status).toBe('playing')
  })

  it('恢复位置只属于原曲，播放前调进度覆盖旧断点', async () => {
    const p = usePlayerStore()
    p.restore(snapshot)
    await p.next()
    expect(media.audio?.currentTime).toBe(0)
    p.restore(snapshot)
    p.seek(12)
    await p.toggle()
    expect(media.audio?.currentTime).toBe(12)
    p.restore({ ...snapshot, trackId: 'missing' })
    await p.toggle()
    expect(media.audio?.currentTime).toBe(0)
  })

  it('手动导入优先，切歌后忽略迟到的手动歌词', async () => {
    const p = usePlayerStore()
    const result = deferred<string>()
    registerSource({ ...localSource, getLyrics: () => result.promise })
    const automatic = p.loadLyrics(song('test', 'local'))
    const file = new File(['[00:00]manual'], 'manual.lrc')
    await p.importLyrics(file)
    result.resolve('[00:00]auto')
    await automatic
    expect(p.lyrics[0]?.text).toBe('manual')
    const late = deferred<string>()
    vi.spyOn(file, 'text').mockReturnValue(late.promise)
    const manual = p.importLyrics(file)
    await p.playQueue([b])
    late.resolve('[00:00]previous')
    await manual
    expect(p.lyrics).toEqual([])
  })
})
