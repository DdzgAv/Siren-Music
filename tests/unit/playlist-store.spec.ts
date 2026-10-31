import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { usePlaylistStore } from '@/stores/playlist'
import type { Track } from '@/core/source/types'

describe('playlist store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('creates a playlist and ignores blank names', () => {
    const store = usePlaylistStore()
    expect(store.createPlaylist('   ')).toBeNull()

    const id = store.createPlaylist('通勤')
    expect(id).toBeTypeOf('string')
    expect(store.playlists[0]?.name).toBe('通勤')
  })

  it('adds tracks without duplicates and removes them', () => {
    const store = usePlaylistStore()
    const id = store.createPlaylist('通勤')
    if (!id) throw new Error('playlist not created')

    store.addTracks(id, ['a', 'b'])
    store.addTracks(id, ['b', 'c'])
    expect(store.getPlaylist(id)?.trackIds).toEqual(['a', 'b', 'c'])

    store.removeTrack(id, 'b')
    expect(store.getPlaylist(id)?.trackIds).toEqual(['a', 'c'])
  })

  it('toggles favorites', () => {
    const store = usePlaylistStore()
    store.toggleFavorite('a')
    expect(store.isFavorite('a')).toBe(true)
    store.toggleFavorite('a')
    expect(store.isFavorite('a')).toBe(false)
  })

  it('persists to localStorage and restores', () => {
    const store = usePlaylistStore()
    const id = store.createPlaylist('通勤')
    if (!id) throw new Error('playlist not created')
    store.addTracks(id, ['a'])
    store.toggleFavorite('a')

    setActivePinia(createPinia())
    const restored = usePlaylistStore()
    expect(restored.playlists[0]?.name).toBe('通勤')
    expect(restored.favorites).toContain('a')
  })

  it('keeps metadata for an online favorite so it can be rendered', () => {
    const store = usePlaylistStore()
    const track: Track = {
      id: 'kugou:abc',
      sourceId: 'kugou',
      nativeId: 'abc',
      title: 'Online',
      artist: 'Singer',
      album: 'Album',
      duration: 200,
      format: 'mp3',
      coverUrl: 'https://example.com/a.jpg',
    }
    store.toggleFavorite(track)
    expect(store.isFavorite(track.id)).toBe(true)
    expect(store.favoriteTracks[track.id]?.title).toBe('Online')

    store.toggleFavorite(track)
    expect(store.isFavorite(track.id)).toBe(false)
    expect(store.favoriteTracks[track.id]).toBeUndefined()
  })

  it('merges tracks into a playlist and caches their metadata', () => {
    const store = usePlaylistStore()
    const tracks: Track[] = [
      { id: 'a', sourceId: 'kugou', nativeId: 'a', title: 'A', artist: 'X', album: 'Y', duration: 1, format: 'mp3' },
      { id: 'b', sourceId: 'kugou', nativeId: 'b', title: 'B', artist: 'X', album: 'Y', duration: 1, format: 'mp3' },
    ]
    const id = store.mergeTracks(['a', 'b'], tracks)
    expect(store.getPlaylist(id)?.trackIds).toEqual(['a', 'b'])
    expect(store.getPlaylist(id)?.name).toBe('')
    expect(store.getPlaylist(id)?.symbol).toBeUndefined()
    expect(store.trackCache.a?.title).toBe('A')
  })

  it('removes a playlist', () => {
    const store = usePlaylistStore()
    const id = store.createPlaylist('临时')
    if (!id) throw new Error('playlist not created')
    store.removePlaylist(id)
    expect(store.playlists).toHaveLength(0)
  })
})
