import { beforeEach, describe, expect, it } from 'vitest'
import type { Track } from '@/core/source/types'
import {
  clearPlayerSnapshot,
  loadPlayerSnapshot,
  savePlayerSnapshot,
} from '@/services/player-storage'

const track: Track = {
  id: 'local:a.mp3',
  sourceId: 'local',
  nativeId: 'a.mp3',
  title: 'a',
  artist: 'x',
  album: 'y',
  duration: 100,
  format: 'mp3',
  coverUrl: 'blob:stale',
}

describe('player storage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('saves and restores a snapshot without cover urls', () => {
    savePlayerSnapshot({
      queue: [track],
      trackId: track.id,
      progress: 42.5,
      mode: 'repeat-all',
      volume: 0.6,
      updatedAt: Date.now(),
    })

    const snapshot = loadPlayerSnapshot()
    expect(snapshot?.trackId).toBe(track.id)
    expect(snapshot?.progress).toBeCloseTo(42.5)
    expect(snapshot?.mode).toBe('repeat-all')
    expect(snapshot?.queue[0]?.coverUrl).toBeUndefined()
  })

  it('returns null for empty or missing snapshots', () => {
    expect(loadPlayerSnapshot()).toBeNull()
    savePlayerSnapshot({
      queue: [],
      trackId: null,
      progress: 0,
      mode: 'sequential',
      volume: 1,
      updatedAt: Date.now(),
    })
    expect(loadPlayerSnapshot()).toBeNull()
  })

  it('clears the snapshot', () => {
    savePlayerSnapshot({
      queue: [track],
      trackId: track.id,
      progress: 1,
      mode: 'sequential',
      volume: 1,
      updatedAt: Date.now(),
    })
    clearPlayerSnapshot()
    expect(loadPlayerSnapshot()).toBeNull()
  })
})
