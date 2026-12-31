import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import TrackPreview from '@/components/layout/TrackPreview.vue'
import SourceSettings from '@/components/settings/SourceSettings.vue'
import { usePlayerStore } from '@/stores/player'
import { loggedIn, loginOpen, loginSuccess } from '@/composables/useKugouAccount'
import { restoreSources, selected } from '@/composables/useSources'
import { avatar, saveAvatar } from '@/composables/useAvatar'
import { makeCoverDataUrl } from '@/services/cover-cache'

vi.mock('@/services/cover-cache', () => ({ makeCoverDataUrl: vi.fn() }))
enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  loggedIn.value = false
  loginOpen.value = false
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  avatar.value = ''
  selected.value = 'kugou'
})

function setup() {
  const player = usePlayerStore()
  const queue = ['一', '二', '三'].map((title) => ({
    title,
    id: title,
    nativeId: title,
    sourceId: 'local',
    format: 'wav',
    duration: 100,
    artist: '',
    album: '',
  }))
  player.restore({ queue, trackId: '一', volume: 1, progress: 0, mode: 'sequential' })
  player.status = 'playing'
  const panel = mount(TrackPreview)
  return { player, panel }
}

it('轮换当前和下一首，切歌立即复位，顺序末尾不预告', async () => {
  const { player, panel } = setup()
  expect(panel.text()).toBe('正在播放一')
  await vi.advanceTimersByTimeAsync(5000)
  expect(panel.text()).toBe('下一首二')
  player.cursor = 2
  player.current = player.queue[2]
  await nextTick()
  await vi.advanceTimersByTimeAsync(5000)
  expect(panel.text()).toBe('正在播放三')
  player.mode = 'repeat-all'
  await nextTick()
  await vi.advanceTimersByTimeAsync(5000)
  expect(panel.text()).toBe('下一首一')
})
it('按随机队列预告，单曲循环不重复提示，卸载释放定时器', async () => {
  const { player, panel } = setup()
  player.mode = 'shuffle'
  player.order = [0, 2, 1]
  await nextTick()
  await vi.advanceTimersByTimeAsync(5000)
  expect(panel.text()).toBe('下一首三')
  player.mode = 'repeat-one'
  await nextTick()
  await vi.advanceTimersByTimeAsync(5000)
  expect(panel.text()).toBe('正在播放一')
  player.mode = 'shuffle'
  await nextTick()
  panel.unmount()
  expect(vi.getTimerCount()).toBe(0)
})
it('未登录点酷狗打开原扫码弹窗，登录成功后选用酷狗', async () => {
  selected.value = 'local'
  const settings = mount(SourceSettings)
  expect(settings.text()).not.toContain('本地曲库')
  expect(settings.get('.choice').text()).toBe('扫码登录')
  await settings.get('.choice').trigger('click')
  expect(loginOpen.value).toBe(true)
  loginSuccess()
  await nextTick()
  expect(selected.value).toBe('kugou')
  expect(settings.get('.choice').text()).toContain('当前音源')
})
it('旧版在线环境记录的本地选择不再锁定搜索', () => {
  localStorage.setItem('siren:sources:v1', JSON.stringify({ selected: 'local', scripts: [] }))
  restoreSources()
  expect(selected.value).toBe('kugou')
})
it('头像使用本地缩略图，重置时清除缓存，失败时保留原头像', async () => {
  const revoke = vi.fn()
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:avatar', revokeObjectURL: revoke })
  const file = new File(['image'], 'a.png', { type: 'image/png' })
  const data = 'data:image/jpeg;base64,AA=='
  vi.mocked(makeCoverDataUrl).mockResolvedValueOnce(data).mockResolvedValueOnce(undefined)
  await saveAvatar(file)
  expect(localStorage.getItem('siren:avatar:v1')).toBe(data)
  await expect(saveAvatar(file)).rejects.toThrow('无法读取')
  expect(avatar.value).toBe(data)
  expect(revoke).toHaveBeenCalledTimes(2)
  await saveAvatar()
  expect(avatar.value).toBe('')
  expect(localStorage.getItem('siren:avatar:v1')).toBeNull()
})
