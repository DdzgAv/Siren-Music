import { afterEach, describe, expect, it, vi } from 'vitest'
import { consumeTake } from '@/services/karaoke-take'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { startAudioRecording } from '@/adapters/audio/recording'
import { loadBacking, saveRecording } from '@/services/recording-db'
import { usePlayerStore } from '@/stores/player'
import { useNotice } from '@/composables/useNotice'
import KaraokeView from '@/views/KaraokeView.vue'

vi.mock('@/services/recording-db', () => ({ loadBacking: vi.fn(), saveRecording: vi.fn() }))
vi.mock('@/adapters/audio/recording', () => ({
  startAudioRecording: vi.fn(),
  recordingFileName: () => 'sample.webm',
}))

enableAutoUnmount(afterEach)
afterEach(() => {
  useNotice().clear()
  vi.restoreAllMocks()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

function deferred<T>() {
  let resolve!: (result: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function mockRecorder() {
  const { promise, resolve } = deferred<Blob>()
  const stop = vi.fn(() => resolve(new Blob(['sample'], { type: 'audio/webm' })))
  vi.mocked(startAudioRecording).mockReturnValue({ result: promise, stop })
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:test', revokeObjectURL: vi.fn() })
  return stop
}

function fakeContext() {
  const node = () => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: { setTargetAtTime: vi.fn() },
    delayTime: {},
  })
  return {
    sampleRate: 100,
    decodeAudioData: vi.fn(async () => ({ duration: 30 })),
    createMediaStreamSource: node,
    createAnalyser: node,
    createGain: node,
    createDelay: node,
    createConvolver: node,
    createBuffer: () => ({ getChannelData: () => new Float32Array(180) }),
  } as unknown as AudioContext
}

async function setup() {
  const track = Object.assign(new EventTarget(), { stop: vi.fn() })
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  const getUserMedia = vi.fn(async () => stream)
  const inputs = (ids: string[]) => ids.map((deviceId) => ({ kind: 'audioinput', deviceId }))
  const enumerateDevices = vi.fn(async () => inputs(['external', 'internal']))
  const devices = Object.assign(new EventTarget(), { getUserMedia, enumerateDevices })
  vi.stubGlobal('navigator', { mediaDevices: devices })
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('MediaRecorder', class {})
  const pinia = createPinia()
  const player = usePlayerStore(pinia)
  player.current = {
    id: 'local:test',
    sourceId: 'local',
    nativeId: 'test.wav',
    title: '样曲',
    artist: '测试',
    album: '',
    duration: 30,
    format: 'wav',
  }
  player.duration = 30
  player.audioReady = true
  vi.spyOn(player, 'prepareKaraoke').mockResolvedValue(true)
  vi.spyOn(player, 'getKaraokeContext').mockReturnValue(fakeContext())
  vi.spyOn(player, 'getKaraokeRecordDestination').mockReturnValue({
    stream,
  } as unknown as MediaStreamAudioDestinationNode)
  vi.spyOn(player, 'hasKaraokeBacking').mockReturnValue(true)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/karaoke', component: KaraokeView },
      { path: '/karaoke/mix', component: { template: '<div />' } },
      { path: '/now-playing', component: { template: '<div />' } },
      { path: '/recordings', component: { template: '<div />' } },
    ],
  })
  await router.push('/karaoke')
  const view = mount(RouterView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  async function changeInputs(ids: string[]) {
    enumerateDevices.mockResolvedValue(inputs(ids))
    devices.dispatchEvent(new Event('devicechange'))
    await flushPromises()
  }
  async function openMic() {
    await view.get('.mic-button').trigger('click')
    await flushPromises()
  }
  return {
    player,
    router,
    view,
    track,
    devices,
    getUserMedia,
    enumerateDevices,
    changeInputs,
    openMic,
  }
}

describe('K 歌练习页', () => {
  it('录音时仍可切换监听，提前提交需要确认，取消后继续演唱', async () => {
    const { view, router, openMic, player } = await setup()
    await openMic()
    const stop = mockRecorder()
    const mode = vi.spyOn(player, 'setKaraokeAccompaniment')
    await view.get('.record').trigger('click')
    await view.get('.track-mode button:last-child').trigger('click')
    expect(mode).toHaveBeenCalledWith(true)
    await view.get('.track-mode button:first-child').trigger('click')
    expect(mode).toHaveBeenLastCalledWith(false)
    const dialog = view.get('dialog').element as HTMLDialogElement
    dialog.showModal = vi.fn()
    dialog.close = vi.fn()
    await view.get('.record').trigger('click')
    expect(dialog.showModal).toHaveBeenCalledOnce()
    await view.get('dialog button:first-child').trigger('click')
    expect(dialog.close).toHaveBeenCalledOnce()
    expect(stop).not.toHaveBeenCalled()
    await view.get('.record').trigger('click')
    await view.get('dialog button:last-child').trigger('click')
    await flushPromises()
    expect(stop).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).toBe('/karaoke/mix')
    expect(consumeTake()?.info.title).toBe('样曲')
    expect(consumeTake()).toBeUndefined()
  })

  it('自然结束只提交一次，阻止连播并在离开后移除结束处理', async () => {
    const { view, router, openMic, player } = await setup()
    expect(player.session.onRecordingEnd?.()).toBe(false)
    await openMic()
    const stop = mockRecorder()
    await view.get('.record').trigger('click')
    const dialog = view.get('dialog').element as HTMLDialogElement
    dialog.showModal = vi.fn()
    expect(player.session.onRecordingEnd?.()).toBe(true)
    await flushPromises()
    expect(dialog.showModal).not.toHaveBeenCalled()
    expect(stop).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).toBe('/karaoke/mix')
    expect(player.session.onRecordingEnd).toBeUndefined()
    expect(consumeTake()?.info.title).toBe('样曲')
    clearTimeout(player.persistTimer)
  })

  it('切到已关联酷狗曲目时自动加载，未关联曲目不沿用伴奏', async () => {
    const { player, view } = await setup()
    const load = vi.spyOn(player, 'loadCurrent').mockResolvedValue()
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:ai', revokeObjectURL: vi.fn() })
    vi.mocked(loadBacking).mockResolvedValueOnce(new Blob(['cached']))
    player.status = 'playing'
    player.progress = 5
    const song = { ...player.current!, sourceId: 'kugou', id: 'A', nativeId: 'A' }
    player.current = song
    await flushPromises()
    expect(load).toHaveBeenCalledWith(true, 'blob:ai')
    expect(player.pendingSeek).toBe(5)
    expect(view.get('.track-mode button:last-child').attributes('aria-pressed')).toBe('true')
    expect(view.get('input[aria-label="伴奏"]').attributes('disabled')).toBeUndefined()
    player.current = { ...song, id: 'B', nativeId: 'B' }
    await flushPromises()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:ai')
    expect(load).toHaveBeenCalledOnce()
    expect(view.text()).toContain('关联本地音频并生成伴奏')
    expect(view.get('.track-mode button:last-child').attributes('disabled')).toBeDefined()
  })

  it('录音期间设备拔出时停止并保存录音，清除失效选择，允许切到内置设备', async () => {
    const { view, track, changeInputs, openMic, getUserMedia } = await setup()
    const select = view.get('select')
    await select.setValue('external')
    expect(getUserMedia).not.toHaveBeenCalled()
    await openMic()
    await view.get('.monitor').trigger('click')
    const stop = mockRecorder()
    await view.get('.record').trigger('click')
    expect(select.attributes('disabled')).toBeDefined()
    expect(view.get('[aria-label="下一首"]').attributes('disabled')).toBeDefined()
    await changeInputs(['internal'])
    expect(track.stop).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
    expect(saveRecording).toHaveBeenCalledOnce()
    expect(view.text()).toContain('麦克风已断开')
    expect(view.get('.monitor').attributes('aria-pressed')).toBe('false')
    expect(select.element.value).toBe('')
    expect(select.attributes('disabled')).toBeUndefined()
    await select.setValue('internal')
    await openMic()
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: expect.objectContaining({ deviceId: { exact: 'internal' } }),
    })
    expect(view.text()).toContain('关闭麦克风')
  })

  it('录音中退出时不加载即将释放的预览，保存失败取消离开后仍可回放下载', async () => {
    const { view, router, openMic } = await setup()
    await openMic()
    mockRecorder()
    vi.mocked(saveRecording).mockRejectedValueOnce(new Error('quota'))
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await view.get('.record').trigger('click')
    await router.push('/now-playing')
    await flushPromises()
    expect(view.get('audio').attributes('src')).toBe('blob:test')
    expect(view.get('[download]').attributes('href')).toBe('blob:test')
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.mocked(window.confirm).mockReturnValue(true)
    await router.push('/now-playing')
    await flushPromises()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
  })

  it('录音保存后直接离开，无需发起回放请求', async () => {
    const { view, router, openMic } = await setup()
    await openMic()
    mockRecorder()
    await view.get('.record').trigger('click')
    const create = vi.spyOn(document, 'createElement')
    await router.push('/now-playing')
    await flushPromises()
    expect(saveRecording).toHaveBeenCalledOnce()
    expect(create.mock.calls.some(([name]) => name === 'audio')).toBe(false)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
  })

  it('采集轨先结束时仍可重选，重新插入不会自动采集，退出释放设备和监听', async () => {
    const { view, track, changeInputs, openMic, getUserMedia, enumerateDevices, router } =
      await setup()
    await view.get('select').setValue('external')
    await openMic()
    track.dispatchEvent(new Event('ended'))
    await changeInputs([])
    expect(view.get('select').element.value).toBe('')
    expect(view.findAll('option')).toHaveLength(1)
    await changeInputs(['external'])
    expect(view.findAll('option')).toHaveLength(2)
    expect(getUserMedia).toHaveBeenCalledOnce()
    await openMic()
    await router.push('/now-playing')
    await flushPromises()
    expect(track.stop).toHaveBeenCalledTimes(2)
    enumerateDevices.mockClear()
    await changeInputs([])
    expect(enumerateDevices).not.toHaveBeenCalled()
  })

  it('忽略过期的设备枚举结果', async () => {
    const { view, devices, enumerateDevices, changeInputs } = await setup()
    const old = deferred<[]>()
    enumerateDevices.mockReturnValueOnce(old.promise)
    devices.dispatchEvent(new Event('devicechange'))
    await changeInputs(['internal'])
    await view.get('select').setValue('internal')
    old.resolve([])
    await flushPromises()
    expect(view.get('select').element.value).toBe('internal')
  })

  it('设备失效、无可用输入和拒绝授权均可重试，并保留原唱和伴奏切换', async () => {
    const { view, getUserMedia, openMic, player } = await setup()
    const setMode = vi.spyOn(player, 'setKaraokeAccompaniment')
    await view.get('select').setValue('external')
    getUserMedia
      .mockRejectedValueOnce(new DOMException('', 'OverconstrainedError'))
      .mockRejectedValueOnce(new DOMException('', 'NotFoundError'))
      .mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    await openMic()
    expect(view.get('select').element.value).toBe('')
    await openMic()
    expect(view.text()).toContain('未找到麦克风')
    await openMic()
    expect(view.text()).toContain('权限被拒绝')
    expect(view.get('.record').attributes('disabled')).toBeDefined()
    await view.get('.track-mode button:last-child').trigger('click')
    expect(setMode).toHaveBeenCalledWith(true)
    await openMic()
    expect(view.text()).toContain('关闭麦克风')
  })

  it('按歌词跳转和拖动共用播放器进度，重置音效、退出时恢复底轨', async () => {
    const { view, router, player } = await setup()
    const setVolume = vi.spyOn(player, 'setKaraokeBackingVolume')
    const setMode = vi.spyOn(player, 'setKaraokeAccompaniment')
    player.audioReady = false
    player.lyrics = [
      { time: 0, text: '第一句' },
      { time: 10, text: '第二句' },
    ]
    await flushPromises()
    await view.findAll('.line')[1].trigger('click')
    expect(player.progress).toBe(10)
    expect(view.get('.is-active').text()).toBe('第二句')
    await view.get('[aria-label="K 歌进度"]').setValue('2')
    expect(view.get('.is-active').text()).toBe('第一句')
    clearTimeout(player.seekTimer)
    clearTimeout(player.persistTimer)
    await view.get('[aria-label="底轨"]').setValue('0.4')
    expect(setVolume).toHaveBeenLastCalledWith(0.4)
    await view.get('[aria-label="重置音效"]').trigger('click')
    expect(setVolume).toHaveBeenLastCalledWith(1)
    await view.get('[aria-label="底轨"]').setValue('0.3')
    await router.push('/now-playing')
    await flushPromises()
    expect(setVolume).toHaveBeenLastCalledWith(1)
    expect(setMode).toHaveBeenLastCalledWith(false)
  })
})
