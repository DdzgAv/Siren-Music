import { afterEach, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { mount, enableAutoUnmount } from '@vue/test-utils'
import { defineComponent, h, reactive } from 'vue'
import { useSharedKaraoke } from '@/composables/useSharedKaraoke'
import { shareAudioTab, connectLiveBacking } from '@/adapters/audio/shared-tab'

const bus = vi.hoisted(() => ({
  destroy: vi.fn(),
  setVolume: vi.fn(),
  prepareKaraoke: vi.fn(async () => true),
  getKaraokeContext: () => ({}),
  getKaraokeInput: () => ({}),
  setKaraokeBackingVolume: vi.fn(),
  getKaraokeRecordDestination: () => ({ stream: 'mixed-stream' }),
}))
vi.mock('@/adapters/audio', () => ({
  AudioEngine: class {
    constructor() {
      Object.assign(this, bus)
    }
  },
}))
vi.mock('@/adapters/audio/shared-tab', () => ({
  shareAudioTab: vi.fn(async () => ({})),
  connectLiveBacking: vi.fn(() => ({ strength: vi.fn(), close: vi.fn() })),
}))

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function setup() {
  const tab = { postMessage: vi.fn(), closed: false } as unknown as Window
  const open = vi.spyOn(window, 'open').mockReturnValue(tab)
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia: vi.fn() } })
  let session!: ReturnType<typeof useSharedKaraoke>
  const view = mount(
    defineComponent({
      setup() {
        session = useSharedKaraoke()
        return () => h('div')
      },
    }),
    { global: { plugins: [createPinia()] } },
  )
  const live = reactive(session)
  live.open()
  const id = String(open.mock.calls[0][0]).split('#')[1]
  function ready(token = id) {
    window.dispatchEvent(
      new MessageEvent('message', {
        source: tab,
        origin: location.origin,
        data: {
          id: token,
          type: 'ready',
          title: '测试音',
          duration: 20,
          position: 0,
          ai: false,
        },
      }),
    )
  }
  return { live, view, ready, tab }
}

it('共享时只录音量调整后的混音，音源断开结束录制并释放麦克风', async () => {
  const { live, ready, tab } = setup()
  ready('stale')
  await live.start()
  expect(shareAudioTab).not.toHaveBeenCalled()
  ready()
  await live.start()
  expect(live.active).toBe(true)
  const input = vi.mocked(connectLiveBacking).mock.results[0].value
  live.volume = 0.4
  live.strength = 0.8
  await Promise.resolve()
  expect(input.strength).toHaveBeenLastCalledWith(0.8)
  expect(bus.setKaraokeBackingVolume).toHaveBeenLastCalledWith(0.4)
  live.mic.micEnabled = true
  const start = vi.spyOn(live.capture, 'start').mockImplementation(() => {
    live.capture.phase = 'recording'
  })
  const finish = vi.spyOn(live.capture, 'finish').mockImplementation(async () => {
    live.capture.phase = 'idle'
  })
  live.record()
  expect(start).toHaveBeenCalledWith(
    'mixed-stream',
    expect.objectContaining({ sourceId: 'shared', title: '测试音' }),
    'mix',
  )
  expect(vi.mocked(start).mock.calls[0]).toHaveLength(3)
  expect(tab.postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'play' }),
    location.origin,
  )
  vi.mocked(shareAudioTab).mock.calls[0][2]()
  expect(finish).toHaveBeenCalled()
  expect(live.active).toBe(false)
  expect(live.mic.micEnabled).toBe(false)
  expect(input.close).toHaveBeenCalledOnce()
})

it('拒绝共享后能重试，退出页面关闭专用标签和采集任务', async () => {
  const { live, view, ready, tab } = setup()
  ready()
  vi.mocked(shareAudioTab).mockRejectedValueOnce(new DOMException('cancel', 'NotAllowedError'))
  await live.start()
  expect(live.error).toContain('共享')
  expect(live.pending).toBe(false)
  await live.start()
  expect(live.active).toBe(true)
  view.unmount()
  expect(vi.mocked(shareAudioTab).mock.calls[1][1].aborted).toBe(true)
  expect(tab.postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'close' }),
    location.origin,
  )
  expect(bus.destroy).toHaveBeenCalledOnce()
})
