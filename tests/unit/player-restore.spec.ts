import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Track } from '@/core/source/types'
import { usePlayerStore } from '@/stores/player'
import { loadPlayerSnapshot } from '@/services/player-storage'

const track: Track = {
  id: 'local:a.mp3',
  sourceId: 'local',
  nativeId: 'a.mp3',
  title: 'a',
  artist: 'x',
  album: 'y',
  duration: 120,
  format: 'mp3',
}

describe('player restore', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('restores queue, current track and progress as paused', () => {
    const store = usePlayerStore()
    store.restore({
      queue: [track],
      trackId: track.id,
      progress: 42,
      mode: 'repeat-all',
      volume: 0.5,
    })

    expect(store.queue).toHaveLength(1)
    expect(store.current?.id).toBe(track.id)
    expect(store.progress).toBe(42)
    expect(store.duration).toBe(120)
    expect(store.mode).toBe('repeat-all')
    expect(store.volume).toBe(0.5)
    expect(store.status).toBe('paused')
    expect(store.audioReady).toBe(false)
  })

  it('persists the snapshot and clears it on stop', () => {
    const store = usePlayerStore()
    store.restore({
      queue: [track],
      trackId: track.id,
      progress: 12,
      mode: 'sequential',
      volume: 1,
    })
    store.persistNow()

    const snapshot = loadPlayerSnapshot()
    expect(snapshot?.trackId).toBe(track.id)
    expect(snapshot?.progress).toBe(12)

    store.stop()
    expect(loadPlayerSnapshot()).toBeNull()
  })
})
