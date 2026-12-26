import { afterEach, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { registerSource, clearSources } from '@/core/source/registry'
import { kugouSource } from '@/sources/http'
import App from '@/App.vue'
import LibraryView from '@/views/LibraryView.vue'
import { useNotice } from '@/composables/useNotice'
import type { Track } from '@/core/source/types'
import { loadLibrarySnapshot } from '@/services/library-db'
import { loadPlayerSnapshot, savePlayerSnapshot } from '@/services/player-storage'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'

vi.mock('@/services/library-db', () => ({ loadLibrarySnapshot: vi.fn() }))

enableAutoUnmount(afterEach)
afterEach(() => {
  useNotice().clear()
  localStorage.clear()
  clearSources()
})

const song: Track = {
  id: 'local:a',
  sourceId: 'local',
  nativeId: 'a.mp3',
  title: 'a',
  artist: 'x',
  album: 'y',
  format: 'mp3',
  duration: 100,
}
const other = { ...song, id: 'local:b', nativeId: 'b.mp3' }
const cover = 'data:image/jpeg;base64,AA=='

async function restart(tracks: Track[]) {
  savePlayerSnapshot({
    queue: [other, song, { ...song, sourceId: 'http' }],
    trackId: song.id,
    progress: 42,
    mode: 'repeat-all',
    volume: 0.6,
    updatedAt: Date.now(),
  })
  vi.mocked(loadLibrarySnapshot).mockResolvedValueOnce({ tracks, roots: [], savedAt: Date.now() })
  const pinia = createPinia()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: LibraryView }],
  })
  await router.push('/')
  const app = mount(App, {
    global: {
      plugins: [pinia, router],
      stubs: {
        TopBar: true,
        QueuePanel: true,
        VideoLayer: true,
        VideoDialog: true,
        NoneCanvas: true,
      },
    },
  })
  await flushPromises()
  return { app, player: usePlayerStore(pinia), library: useLibraryStore(pinia) }
}

it('restores home and player bar covers by source and ID without resetting playback', async () => {
  const secondCover = 'data:image/jpeg;base64,AQ=='
  const { app, player } = await restart([
    { ...song, coverUrl: cover },
    { ...other, coverUrl: secondCover },
  ])
  expect(app.findAll('.queue-cover img').map((img) => img.attributes('src'))).toEqual([
    secondCover,
    cover,
  ])
  expect(app.get('.player-bar .cover img').attributes('src')).toBe(cover)
  expect(player).toMatchObject({
    index: 1,
    progress: 42,
    pendingSeek: 42,
    mode: 'repeat-all',
    volume: 0.6,
    status: 'paused',
  })
  player.persistNow()
  expect(loadPlayerSnapshot()?.queue.every((track) => !track.coverUrl)).toBe(true)
})

it('fills both placeholders when access recovery supplies a missing thumbnail', async () => {
  const { app, library } = await restart([song])
  expect(app.find('.queue-cover img').exists()).toBe(false)
  expect(app.get('.player-bar .cover').text()).toBe('NO COVER')
  library.applyCovers(new Map([[song.id, cover]]))
  await nextTick()
  expect(app.get('.queue-card.is-active img').attributes('src')).toBe(cover)
  expect(app.get('.player-bar .cover img').attributes('src')).toBe(cover)
  expect(app.findAll('.queue-cover img')).toHaveLength(1)
})

it('recovers old Kugou covers by ID, ignores same-title mismatches and saves remote URLs', async () => {
  const old = { ...song, sourceId: 'kugou', id: 'ABCD' }
  const url = 'https://example.test/cover.jpg'
  const search = vi.fn(async () => [
    { ...old, id: 'unrelated', coverUrl: 'https://example.test/wrong.jpg' },
    { ...old, id: 'abcd', coverUrl: url },
  ])
  registerSource({ ...kugouSource, search })
  const { app, player } = await restart([])
  player.restore({
    queue: [old, { ...old, id: 'missing' }, { ...old, id: 'live', coverUrl: 'blob:temporary' }],
    trackId: old.id,
    progress: 12,
    mode: 'repeat-one',
    volume: 0.4,
  })
  await flushPromises()
  expect(search).toHaveBeenCalledTimes(1)
  expect(app.get('.queue-card.is-active img').attributes('src')).toBe(url)
  expect(app.get('.player-bar .cover img').attributes('src')).toBe(url)
  player.persistNow()
  expect(loadPlayerSnapshot()?.queue.map((item) => item.coverUrl)).toEqual([
    url,
    undefined,
    undefined,
  ])
})

it('does not apply a late lookup after replacing the queue', async () => {
  const old = { ...song, sourceId: 'kugou', id: 'old' }
  let finish!: (tracks: Track[]) => void
  const pending = new Promise<Track[]>((resolve) => {
    finish = resolve
  })
  registerSource({ ...kugouSource, search: () => pending })
  const { player } = await restart([])
  player.queue = [old]
  await nextTick()
  player.queue = [song]
  await nextTick()
  finish([{ ...old, coverUrl: 'https://example.test/late.jpg' }])
  await flushPromises()
  expect(old.coverUrl).toBeUndefined()
  expect(player.queue[0].coverUrl).toBeUndefined()
})
