import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { usePlaylistStore } from '@/stores/playlist'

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

  it('removes a playlist', () => {
    const store = usePlaylistStore()
    const id = store.createPlaylist('临时')
    if (!id) throw new Error('playlist not created')
    store.removePlaylist(id)
    expect(store.playlists).toHaveLength(0)
  })
})
