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

it('目录历史能展开折叠的父节点，另选目录会替换前进记录', () => {
  const nav = useLocalNavigation()
  nav.toggle('legacy/目录/')
  nav.visit('legacy/目录/专辑/')
  nav.toggle('legacy/目录/')
  nav.visit('legacy/目录/')
  nav.move(-1)
  expect(nav.rows.value.some((row) => row.group.key === nav.active.value?.key)).toBe(true)
  expect(nav.canForward.value).toBe(true)
  nav.visit('legacy/')
  expect(nav.canForward.value).toBe(false)
  expect(nav.active.value?.name).toBe('旧曲库')
})

it('删除历史分组的最后一首后，后退显示空态', async () => {
  const nav = useLocalNavigation()
  nav.visit('legacy/目录/')
  nav.visit('legacy/')
  useLibraryStore().setTracks([{ ...song, id: 'local:second', nativeId: 'second.wav' }])
  nav.move(-1)
  await nextTick()
  expect(nav.active.value).toBeUndefined()
  expect(nav.canForward.value).toBe(true)
})

it('刷新时保留目录和选择，右侧暂显 NONE 和本次扫描数', async () => {
  const panel = mount(LocalLibrary, { props: { showScan: false, scanned: 0 } })
  expect(panel.find('.categories').exists()).toBe(false)
  expect(panel.findAll('.choose')).toHaveLength(1)
  expect(panel.get('.none-word').text()).toBe('NONE')
  await panel.get('.expand').trigger('click')
  expect(panel.findAll('.choose')).toHaveLength(2)
  expect(panel.find('.row').exists()).toBe(false)
  await panel.get('.choose').trigger('click')
  expect(panel.get('h2').text()).toBe('旧曲库')
  useLibraryStore().beginScan()
  await panel.setProps({ showScan: true })
  expect(panel.get('.scan-toast').text()).toContain('正在扫描')
  await panel.setProps({ scanned: 8 })
  expect(panel.find('.entry.active').exists()).toBe(false)
  expect(panel.findAll('.choose')).toHaveLength(2)
  expect(panel.find('.row').exists()).toBe(false)
  expect(panel.get('.none-word').text()).toBe('NONE')
  expect(panel.get('.scan-toast strong').text()).toBe('8')
  useLibraryStore().setStatus('ready')
  await nextTick()
  expect(panel.get('.scan-toast').text()).toContain('扫描完毕')
  await panel.setProps({ showScan: false })
  expect(panel.get('.entry.active').text()).toContain('旧曲库')
  expect(panel.get('h2').text()).toBe('旧曲库')
  expect(panel.get('.name').text()).toBe('曲目')
})
