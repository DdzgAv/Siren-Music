import { describe, expect, it } from 'vitest'
import { transition } from '@/core/player/machine'

describe('player state machine', () => {
  it('loads from idle', () => {
    expect(transition('idle', 'LOAD')).toBe('loading')
  })

  it('plays after loading', () => {
    expect(transition('loading', 'PLAY')).toBe('playing')
  })

  it('pauses only from playing', () => {
    expect(transition('playing', 'PAUSE')).toBe('paused')
    expect(transition('idle', 'PAUSE')).toBe('idle')
  })

  it('ends from playing', () => {
    expect(transition('playing', 'ENDED')).toBe('ended')
  })

  it('errors from any state', () => {
    expect(transition('loading', 'ERROR')).toBe('error')
    expect(transition('playing', 'ERROR')).toBe('error')
  })

  it('resets to idle', () => {
    expect(transition('error', 'RESET')).toBe('idle')
  })
})
