import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Track } from '@/core/source/types'
import { rememberFile } from '@/sources/local/file-index'
import { usePlayerStore } from '@/stores/player'

const track: Track = {
  id: 'local:song.flac',
  sourceId: 'local',
  nativeId: 'song.flac',
  title: 'song',
  artist: '未知艺术家',
  album: '未知专辑',
  duration: 10,
  format: 'flac',
}

describe('player lyrics', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('loads a sibling lrc file', async () => {
    const content = '[00:01.00]第一句\n[00:03.00]第二句'
    rememberFile('song.lrc', {
      kind: 'file',
      name: 'song.lrc',
      getFile: async () => new File([content], 'song.lrc', { type: 'text/plain' }),
    })

    const store = usePlayerStore()
    await store.loadLyrics(track)

    expect(store.lyrics).toHaveLength(2)
    expect(store.lyrics[0]?.text).toBe('第一句')
  })

  it('leaves lyrics empty when there is no lrc', async () => {
    const store = usePlayerStore()
    await store.loadLyrics({ ...track, nativeId: 'missing.flac' })
    expect(store.lyrics).toHaveLength(0)
  })

  it('imports lyrics from a file', async () => {
    const store = usePlayerStore()
    await store.importLyrics(new File(['[00:02.00]手动导入'], 'x.lrc', { type: 'text/plain' }))

    expect(store.lyrics).toHaveLength(1)
    expect(store.lyricsOpen).toBe(true)
  })
})
