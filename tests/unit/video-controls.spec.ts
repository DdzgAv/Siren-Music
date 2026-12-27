import { afterEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import VideoDialog from '@/components/player/VideoDialog.vue'
import VideoLayer from '@/components/player/VideoLayer.vue'
import { usePlayerStore } from '@/stores/player'
import { useVideoStore } from '@/stores/video'

vi.mock('vue-router', () => ({ useRoute: () => ({ name: 'now-playing' }) }))

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

function setup() {
  vi.stubGlobal('requestAnimationFrame', vi.fn())
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('URL', { revokeObjectURL: vi.fn(), createObjectURL: vi.fn(() => 'blob:new') })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  setActivePinia(createPinia())
  const player = usePlayerStore()
  const video = useVideoStore()
  const track = {
    id: 'track',
    sourceId: 'local',
    nativeId: 'a',
    duration: 50,
    title: 'Test',
    artist: 'X',
    album: 'Y',
    format: 'wav',
  }
  player.restore({
    queue: [track],
    trackId: track.id,
    progress: 15,
    mode: 'repeat-all',
    volume: 0.5,
  })
  vi.spyOn(player, 'schedulePersist').mockImplementation(() => {})
  video.urls.track = 'blob:video'
  video.bindings.track = {
    enabled: false,
    fileName: 'sample.mp4',
    segments: [{ start: 0, end: 1, videoStart: 0 }],
  }
  return { player, video }
}

it('accepts two zeroes, replaces the one-second segment, re-enables and seeks to the start', async () => {
  const { player, video } = setup()
  const toggle = vi.spyOn(player, 'toggle').mockResolvedValue()
  const dialog = mount(VideoDialog, { global: { stubs: { teleport: true, BilibiliLogin: true } } })
  video.openDialog()
  await nextTick()
  const preview = dialog.get('video')
  Object.defineProperty(preview.element, 'duration', { value: 30 })
  await preview.trigger('loadedmetadata')
  expect(dialog.get<HTMLInputElement>('[aria-label=视频插入点]').element.value).toBe('0')
  for (const input of dialog.findAll('input[type=range]')) await input.setValue('0')
  await dialog.get('.add').trigger('click')
  expect(video.dialogOpen).toBe(false)
  expect(video.bindings.track).toMatchObject({
    enabled: true,
    segments: [{ start: 0, end: 30, videoStart: 0 }],
  })
  expect(player.progress).toBe(0)
  expect(player.pendingSeek).toBe(0)
  expect(toggle).toHaveBeenCalledOnce()
})

it('seeks relative to the insertion point and separates surface, progress and exit clicks', async () => {
  const { player, video } = setup()
  const toggle = vi.spyOn(player, 'toggle').mockResolvedValue()
  video.addSegment('track', { start: 10, end: 35, videoStart: 2 })
  const layer = mount(VideoLayer)
  expect(layer.findAll('.video-hud button')).toHaveLength(1)
  await layer.get('video').trigger('click')
  expect(toggle).toHaveBeenCalledOnce()
  const slider = layer.get('.hud-track')
  await slider.setValue('19')
  await slider.trigger('click')
  expect(player.progress).toBe(19)
  expect(layer.get('video').element.currentTime).toBe(11)
  expect(video.bindings.track.enabled).toBe(true)
  const details = layer.get('.hud-exit')
  expect(details.text()).toBe('')
  expect(details.classes()).toContain('hud-cover')
  await layer.get('.hud-title').trigger('dblclick')
  await details.trigger('click')
  await slider.trigger('dblclick')
  expect(layer.find('video').exists()).toBe(true)
  await details.trigger('dblclick')
  expect(layer.find('video').exists()).toBe(false)
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:video')
  expect(video.urlFor('track')).toBeUndefined()
  expect(toggle).toHaveBeenCalledOnce()
  expect(video.bindings.track.segments).toHaveLength(2)
})

it('requires a new video after Escape even when playback restarts in the previous segment', async () => {
  const { player, video } = setup()
  video.addSegment('track', { start: 10, end: 35, videoStart: 2 })
  const layer = mount(VideoLayer)
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await nextTick()
  expect(video.getBinding('track')?.enabled).toBe(false)
  player.status = 'playing'
  player.seek(15)
  await nextTick()
  expect(layer.find('video').exists()).toBe(false)

  const dialog = mount(VideoDialog, { global: { stubs: { teleport: true, BilibiliLogin: true } } })
  video.openDialog()
  await nextTick()
  expect(dialog.find('video').exists()).toBe(false)
  expect(dialog.get('.add').attributes('disabled')).toBeDefined()
  video.attachVideo('track', new File([], 'sample.mp4'))
  video.addSegment('track', { start: 15, end: 25, videoStart: 0 })
  await nextTick()
  expect(layer.get('video').attributes('src')).toBe('blob:new')
  expect(video.bindings.track.segments).toEqual([{ start: 15, end: 25, videoStart: 0 }])
})

it('keeps later segments available but releases the video after the final segment', async () => {
  const { player, video } = setup()
  video.addSegment('track', { start: 10, end: 20, videoStart: 0 })
  video.addSegment('track', { start: 30, end: 40, videoStart: 0 })
  const layer = mount(VideoLayer)
  player.progress = 21
  await nextTick()
  expect(layer.find('video').exists()).toBe(false)
  player.progress = 30
  await nextTick()
  expect(layer.find('video').exists()).toBe(true)
  player.progress = 40
  await nextTick()
  player.progress = 0
  await nextTick()
  expect(layer.find('video').exists()).toBe(false)
  expect(video.urlFor('track')).toBeUndefined()
})

it('keeps both ends of the HUD slider inside the active clip', async () => {
  const { player, video } = setup()
  player.status = 'playing'
  const pause = vi.spyOn(player, 'toggle').mockResolvedValue()
  video.addSegment('track', { start: 10, end: 20, videoStart: 2 })
  const layer = mount(VideoLayer)
  const slider = layer.get('.hud-track')
  expect(slider.attributes('min')).toBe('10')
  expect(slider.attributes('max')).toBe('20')
  await slider.setValue('20')
  expect(pause).toHaveBeenCalledOnce()
  expect(player.progress).toBeCloseTo(19.9)
  expect(layer.get('video').element.currentTime).toBeCloseTo(11.9)
  await slider.setValue('10')
  expect(layer.get('video').element.currentTime).toBe(2)
  expect(video.hasVideo('track')).toBe(true)
})

const info = {
  id: 'BV1234567890',
  cid: '42',
  page: 2,
  duration: 90,
  title: '视频片段',
  poster: 'https://i0.hdslb.com/bfs/archive/cover.jpg',
  author: '投稿者',
  width: 1280,
  height: 720,
}

function fileResponse() {
  return new Response(new Uint8Array([1, 2, 3]), {
    headers: {
      'content-type': 'video/mp4',
      'content-length': '3',
      'x-video-width': '852',
      'x-video-height': '480',
      'x-video-quality': '32',
      'x-video-options': '32,16',
    },
  })
}

it('starts the song at zero and shows the muted player at the configured insertion point', async () => {
  const { player, video } = setup()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => info })
    .mockResolvedValueOnce(fileResponse())
  vi.stubGlobal('fetch', fetch)
  player.status = 'playing'
  const toggle = vi.spyOn(player, 'toggle').mockResolvedValue()
  const layer = mount(VideoLayer)
  const dialog = mount(VideoDialog, { global: { stubs: { teleport: true, BilibiliLogin: true } } })
  video.openDialog()
  await nextTick()
  await dialog
    .get('.link-row input')
    .setValue('分享 https://www.bilibili.com/video/BV1234567890/?p=2')
  await dialog.get('form').trigger('submit')
  await flushPromises()
  expect(fetch.mock.calls[0][0]).toContain('link=https%3A%2F%2Fwww.bilibili.com')
  expect(dialog.text()).toContain(info.title)
  expect(dialog.text()).toContain('852 × 480')
  expect(dialog.find('header').exists()).toBe(false)
  expect(dialog.get('.poster img').attributes('src')).toBe(info.poster)
  expect(dialog.get('.details').text()).toContain(info.author)
  expect(dialog.text()).not.toContain('B 站外链静音播放')
  await dialog.get('[aria-label=视频插入点]').setValue('6')
  await dialog.get('.add').trigger('click')
  expect(toggle).not.toHaveBeenCalled()
  expect(player.progress).toBe(0)
  expect(video.urlFor('track')).toBe('blob:new')
  expect(video.bindings.track.fileName).toBe('BV1234567890-P2.mp4')
  expect(fetch.mock.calls[1][1].body).toBe(JSON.stringify({ id: info.id, cid: info.cid }))
  expect(layer.find('video').exists()).toBe(false)
  expect(layer.find('iframe').exists()).toBe(false)
  player.progress = 9
  await nextTick()
  const element = layer.get('video')
  expect(element.attributes('src')).toBe('blob:new')
  expect(element.element.muted).toBe(true)
  expect(layer.find('iframe').exists()).toBe(false)
  await layer.get('.hud-track').setValue('9')
  expect(element.element.currentTime).toBe(3)
  await layer.get('.hud-cover').trigger('dblclick')
  expect(video.hasVideo('track')).toBe(false)
})

it('ignores late video metadata once the input has been cleared', async () => {
  const { video } = setup()
  let finish!: (value: unknown) => void
  vi.stubGlobal(
    'fetch',
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const dialog = mount(VideoDialog, { global: { stubs: { teleport: true, BilibiliLogin: true } } })
  video.openDialog()
  await nextTick()
  await dialog.get('.link-row input').setValue('BV1234567890')
  await dialog.get('form').trigger('submit')
  await dialog.get('.link-row input').setValue('')
  finish({ ok: true, json: async () => info })
  await flushPromises()
  expect(dialog.text()).not.toContain(info.title)
  expect(dialog.get('.add').attributes('disabled')).toBeDefined()
})

it('keeps actionable errors and clears them on a successful retry without a guide paragraph', async () => {
  const { video } = setup()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: '视频不存在' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => info })
    .mockResolvedValueOnce(fileResponse())
  vi.stubGlobal('fetch', fetch)
  const dialog = mount(VideoDialog, { global: { stubs: { teleport: true, BilibiliLogin: true } } })
  video.openDialog()
  await nextTick()
  expect(dialog.text()).not.toContain('歌曲从头播放')
  await dialog.get('.link-row input').setValue(info.id)
  await dialog.get('form').trigger('submit')
  await flushPromises()
  expect(dialog.get('[role=alert]').text()).toBe('视频不存在')
  expect(dialog.get('.add').attributes('disabled')).toBeDefined()
  await dialog.get('form').trigger('submit')
  await flushPromises()
  expect(dialog.find('[role=alert]').exists()).toBe(false)
  await dialog.get('.poster img').trigger('error')
  expect(dialog.find('.poster img').exists()).toBe(false)
  expect(dialog.get('.details').text()).toContain(info.title)
  expect(dialog.get('.add').attributes('disabled')).toBeUndefined()
})

it('only enables available qualities and rejects truncated files after switching', async () => {
  const { video } = setup()
  const partial = fileResponse()
  partial.headers.set('content-length', '12')
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(info))
    .mockResolvedValueOnce(fileResponse())
    .mockResolvedValueOnce(partial)
  vi.stubGlobal('fetch', fetch)
  const dialog = mount(VideoDialog, { global: { stubs: { teleport: true, BilibiliLogin: true } } })
  video.openDialog()
  await nextTick()
  await dialog.get('.link-row input').setValue(info.id)
  await dialog.get('form').trigger('submit')
  await flushPromises()
  const options = dialog.findAll('.qualities button')
  expect(options[0]?.attributes('disabled')).toBeDefined()
  expect(options[2]?.attributes('aria-pressed')).toBe('true')
  await dialog.get('.qualities button:last-child').trigger('click')
  await flushPromises()
  expect(JSON.parse(fetch.mock.calls[2][1].body).quality).toBe(16)
  expect(dialog.get('[role=alert]').text()).toContain('下载不完整')
  expect(dialog.get('.add').attributes('disabled')).toBeDefined()
})
