import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { clearPlayerSnapshot, loadPlayerSnapshot } from '@/services/player-storage'
import LocalLibrary from '@/components/library/LocalLibrary.vue'
import QueuePanel from '@/components/player/QueuePanel.vue'
import { useLocalNavigation } from '@/composables/useLocalNavigation'
import { PLAY_MODES } from '@/core/player/queue'

const song = {
  id: 'local:目录/专辑/1.wav',
  nativeId: '目录/专辑/1.wav',
  sourceId: 'local',
  title: '曲目',
  album: '专辑',
  artist: '歌手',
  format: 'wav',
  duration: 60,
}

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  useLibraryStore().setTracks([song])
})
afterEach(() => clearPlayerSnapshot())

it('播放队列切换四种模式，保持当前歌曲和进度并更新快照', async () => {
  const player = usePlayerStore()
  player.restore({
    queue: [{ ...song, id: 'other' }, song],
    trackId: song.id,
    progress: 22,
    volume: 0.5,
    mode: 'sequential',
  })
  player.toggleQueue()
  const panel = mount(QueuePanel)
  const select = panel.get('select[aria-label="播放模式"]')
  expect(select.findAll('option')).toHaveLength(4)
  for (const mode of [...PLAY_MODES].reverse()) {
    await select.setValue(mode)
    expect(player.index).toBe(1)
    expect(player.queueOpen).toBe(true)
    expect(loadPlayerSnapshot()).toMatchObject({ mode, progress: 22, trackId: song.id })
  }
})

it('目录历史能展开折叠的父节点，另选分类会替换前进记录', () => {
  const nav = useLocalNavigation()
  nav.toggle('legacy/目录/')
  nav.visit('folder', 'legacy/目录/专辑/')
  nav.toggle('legacy/目录/')
  nav.visit('album', 'album:专辑')
  nav.move(-1)
  expect(nav.rows.value.some((row) => row.group.key === nav.active.value?.key)).toBe(true)
  expect(nav.canForward.value).toBe(true)
  nav.visit('artist', 'artist:歌手')
  expect(nav.canForward.value).toBe(false)
  expect(nav.active.value?.name).toBe('歌手')
})

it('删除历史分组的最后一首后，后退显示全部歌曲', async () => {
  const nav = useLocalNavigation()
  nav.visit('album', 'album:专辑')
  nav.visit('folder')
  useLibraryStore().setTracks([{ ...song, id: 'second', album: '其他' }])
  nav.move(-1)
  await nextTick()
  expect(nav.active.value).toBeUndefined()
  expect(nav.mode.value).toBe('album')
})

it('刷新时保留目录和选择，右侧暂显 NONE 和本次扫描数', async () => {
  const panel = mount(LocalLibrary, { props: { showScan: false, scanned: 0 } })
  await panel.get('.choose').trigger('click')
  expect(panel.get('h2').text()).toBe('旧曲库')
  await panel.setProps({ showScan: true, scanned: 8 })
  expect(panel.get('.entry.active').text()).toContain('旧曲库')
  expect(panel.find('.row').exists()).toBe(false)
  expect(panel.get('.none-word').text()).toBe('NONE')
  expect(panel.get('.scan-toast strong').text()).toBe('8')
  await panel.setProps({ showScan: false })
  expect(panel.get('h2').text()).toBe('旧曲库')
  expect(panel.get('.name').text()).toBe('曲目')
})
