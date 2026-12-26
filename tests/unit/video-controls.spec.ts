import { afterEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { enableAutoUnmount, mount } from '@vue/test-utils'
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
  const dialog = mount(VideoDialog, { global: { stubs: { teleport: true } } })
  video.openDialog()
  await nextTick()
  const preview = dialog.get('video')
  Object.defineProperty(preview.element, 'duration', { value: 30 })
  await preview.trigger('loadedmetadata')
  for (const input of dialog.findAll('input[type=range]')) await input.setValue('0')
  await dialog.get('.add').trigger('click')
  expect(video.dialogOpen).toBe(false)
  expect(video.bindings.track).toMatchObject({
    enabled: true,
    segments: [{ start: 0, end: 30, videoStart: 0 }],
  })
  expect(player.progress).toBe(0)
  expect(player.pendingSeek).toBe(0)
})

it('seeks relative to the insertion point and separates surface, progress and exit clicks', async () => {
  const { player, video } = setup()
  vi.stubGlobal('requestAnimationFrame', vi.fn())
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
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
  await layer.get('.hud-exit').trigger('click')
  expect(layer.find('video').exists()).toBe(false)
  expect(toggle).toHaveBeenCalledOnce()
  expect(video.bindings.track.segments).toHaveLength(2)
})
