import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { usePlayerStore } from '@/stores/player'
import { useDemucs } from '@/composables/useDemucs'
import { loadBacking, saveBacking, removeBacking } from '@/services/recording-db'
import { readAudioDuration } from '@/adapters/audio/duration'
import { getSeparationInput, separateBacking, onlineBackingKey } from '@/services/demucs'
import { clearFileIndex, rememberFile } from '@/sources/local/file-index'
import type { Track } from '@/core/source/types'

vi.mock('@/adapters/audio/duration', () => ({ readAudioDuration: vi.fn(async () => 12) }))
vi.mock('@/services/recording-db', () => ({
  loadBacking: vi.fn(async () => undefined),
  saveBacking: vi.fn(async () => {}),
  removeBacking: vi.fn(async () => {}),
}))

const song: Track = {
  id: 'local:test.wav',
  nativeId: 'test.wav',
  sourceId: 'local',
  title: '测试',
  artist: '',
  album: '',
  duration: 12,
  format: 'wav',
}
const file = (bytes: string) => new File([bytes], 'test.wav')
function selectFile(bytes: string) {
  rememberFile('test.wav', { kind: 'file', name: 'test.wav', getFile: async () => file(bytes) })
}

function session() {
  setActivePinia(createPinia())
  const player = usePlayerStore()
  player.current = song
  player.audioReady = true
  const decoded = { duration: 12 } as AudioBuffer
  vi.spyOn(player, 'getKaraokeContext').mockReturnValue({
    decodeAudioData: vi.fn(async () => decoded),
  } as unknown as AudioContext)
  vi.spyOn(player, 'hasKaraokeBacking').mockReturnValue(true)
  selectFile('a')
  const owner = effectScope()
  const state = owner.run(useDemucs)!
  const fetcher = vi.fn(
    async () => new Response(new Uint8Array([0]), { headers: { 'content-type': 'audio/wav' } }),
  )
  vi.stubGlobal('fetch', fetcher)
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:wav'), revokeObjectURL: vi.fn() })
  return { player, state, owner, fetcher }
}

afterEach(() => {
  clearFileIndex()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('本地 AI 伴奏', () => {
  it('同名文件按内容区分，不接受在线来源', async () => {
    selectFile('a')
    const a = await getSeparationInput(song)
    selectFile('b')
    expect((await getSeparationInput(song)).key).not.toBe(a.key)
    await expect(getSeparationInput({ ...song, sourceId: 'kugou' })).rejects.toThrow('本地')
  })
  it('不向外部地址发送音频，不跟随重定向', async () => {
    const { fetcher, owner } = session()
    await separateBacking(file('a'), new AbortController().signal)
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:8787/api/karaoke/separate',
      expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
    )
    vi.stubGlobal('location', { hostname: 'example.invalid' })
    await expect(separateBacking(file('a'), new AbortController().signal)).rejects.toThrow('本机')
    expect(fetcher).toHaveBeenCalledOnce()
    owner.stop()
  })
  it('命中缓存时不调用模型，删除时释放 URL', async () => {
    const { state, owner, fetcher } = session()
    vi.mocked(loadBacking).mockResolvedValueOnce(new Blob(['cached']))
    await state.generate()
    expect(fetcher).not.toHaveBeenCalled()
    expect(state.cached.value).toBe(true)
    expect(state.url.value).toBe('blob:wav')
    await state.remove()
    expect(removeBacking).toHaveBeenCalledWith(vi.mocked(loadBacking).mock.calls[0][0])
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:wav')
    expect(state.buffer.value).toBeUndefined()
    owner.stop()
  })
  it('缓存写入失败仍提供伴奏下载，退出时释放', async () => {
    const { state, owner } = session()
    vi.mocked(saveBacking).mockRejectedValueOnce(new Error('quota'))
    await state.generate()
    expect(state.cached.value).toBe(false)
    expect(state.message.value).toContain('请下载')
    expect(state.url.value).toBe('blob:wav')
    owner.stop()
    expect(URL.revokeObjectURL).toHaveBeenCalledOnce()
  })
  it('切歌时取消分离并忽略迟到返回', async () => {
    const { state, owner, player, fetcher } = session()
    let finish!: (response: Response) => void
    fetcher.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finish = resolve
      }),
    )
    const job = state.generate()
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
    player.current = { ...song, id: 'other' }
    finish(new Response(new Uint8Array([2]), { headers: { 'content-type': 'audio/wav' } }))
    await job
    await flushPromises()
    expect(saveBacking).not.toHaveBeenCalled()
    expect(state.url.value).toBe('')
    expect(state.busy.value).toBe(false)
    owner.stop()
  })
})

describe('酷狗曲目关联本地音频', () => {
  const online = { ...song, sourceId: 'kugou', id: 'ABC', nativeId: 'ABC' }

  it('同名不同歌曲分开保存，Hash 的大小写不影响匹配', () => {
    expect(onlineBackingKey(online)).toBe(onlineBackingKey({ ...online, id: 'abc' }))
    expect(onlineBackingKey(online)).not.toBe(onlineBackingKey({ ...online, id: 'def' }))
  })

  it('首次未关联不取音频，只分离手选文件，重新进入直接复用 WAV', async () => {
    const { player, state, owner, fetcher } = session()
    player.current = online
    vi.mocked(player.hasKaraokeBacking).mockReturnValue(false)
    await state.generate()
    expect(state.url.value).toBe('')
    expect(fetcher).not.toHaveBeenCalled()
    const chosen = file('chosen')
    await state.generate(chosen)
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:8787/api/karaoke/separate',
      expect.objectContaining({ body: chosen }),
    )
    expect(saveBacking).toHaveBeenCalledWith(
      expect.objectContaining({ key: onlineBackingKey(online) }),
      expect.any(Blob),
    )
    player.audioReady = false
    expect(state.url.value).toBe('blob:wav')
    owner.stop()

    const next = effectScope()
    const restored = next.run(useDemucs)!
    vi.mocked(loadBacking).mockResolvedValueOnce(new Blob(['cached']))
    await restored.generate()
    expect(restored.url.value).toBe('blob:wav')
    expect(fetcher).toHaveBeenCalledOnce()
    await restored.remove()
    expect(removeBacking).toHaveBeenCalledWith(onlineBackingKey(online))
    expect(restored.url.value).toBe('')
    next.stop()
  })

  it('时长不一致或文件类型不支持时不启动分离', async () => {
    const { player, state, owner, fetcher } = session()
    player.current = online
    vi.mocked(readAudioDuration).mockResolvedValueOnce(15)
    await state.generate(file('wrong'))
    expect(state.message.value).toContain('时长')
    await state.generate(new File(['unknown'], 'unrelated.txt'))
    expect(state.message.value).toContain('WAV')
    expect(fetcher).not.toHaveBeenCalled()
    owner.stop()
  })

  it('切到同名歌曲后丢弃旧缓存的延迟响应', async () => {
    const { player, state, owner } = session()
    player.current = online
    let finish!: (blob: Blob) => void
    vi.mocked(loadBacking).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const job = state.generate()
    player.current = { ...online, id: 'def' }
    finish(new Blob(['old']))
    await job
    expect(state.url.value).toBe('')
    expect(state.busy.value).toBe(false)
    owner.stop()
  })
})

it('HTTPS 远程分离仅经确认发送至本站，取消不发送', async () => {
  const { fetcher, owner } = session()
  const origin = 'https://sing.example:8443'
  vi.stubGlobal('location', { protocol: 'https:', hostname: 'sing.example', origin })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  const signal = new AbortController().signal
  const music = file('music')
  await expect(separateBacking(music, signal)).rejects.toThrow('取消')
  expect(fetcher).not.toHaveBeenCalled()
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining(origin))
  await separateBacking(music, signal)
  expect(fetcher).toHaveBeenCalledWith(
    origin + '/api/karaoke/separate',
    expect.objectContaining({
      body: music,
      mode: 'same-origin',
      redirect: 'error',
      credentials: 'same-origin',
    }),
  )
  owner.stop()
})
