import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Track } from '@/core/source/types'
import { useLibraryStore } from '@/stores/library'

function track(id: string, title = id): Track {
  return {
    id,
    sourceId: 'local',
    nativeId: `${id}.mp3`,
    title,
    artist: '未知艺术家',
    album: '未知专辑',
    duration: 1,
    format: 'mp3',
  }
}

describe('library store imports', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('appends new tracks instead of replacing', () => {
    const store = useLibraryStore()
    store.addTracks([track('a')])
    store.addTracks([track('b')])

    expect(store.tracks.map((item) => item.id)).toEqual(['a', 'b'])
    expect(store.trackCount).toBe(2)
  })

  it('merges duplicated ids without growing the list', () => {
    const store = useLibraryStore()
    store.addTracks([track('a', 'old')])
    const added = store.addTracks([track('a', 'new')])

    expect(added).toBe(0)
    expect(store.trackCount).toBe(1)
    expect(store.tracks[0]?.title).toBe('new')
  })

  it('keeps existing tracks when a new scan begins', () => {
    const store = useLibraryStore()
    store.addTracks([track('a')])
    store.beginScan()
    expect(store.trackCount).toBe(1)
    expect(store.status).toBe('scanning')
  })
})
