import { describe, expect, it } from 'vitest'
import {
  buildOrder,
  cycleMode,
  MODE_LABELS,
  nextCursor,
  prevCursor,
} from '@/core/player/queue'

describe('play queue helpers', () => {
  it('keeps natural order for non-shuffle modes', () => {
    expect(buildOrder(3, 'sequential', 1)).toEqual([0, 1, 2])
    expect(buildOrder(3, 'repeat-all', 2)).toEqual([0, 1, 2])
  })

  it('puts the current track first in shuffle mode', () => {
    const order = buildOrder(5, 'shuffle', 3, () => 0.5)
    expect(order).toHaveLength(5)
    expect(order[0]).toBe(3)
    expect(new Set(order).size).toBe(5)
  })

  it('stops at the end in sequential mode', () => {
    expect(nextCursor(2, 3, 'sequential')).toBe(-1)
    expect(nextCursor(0, 3, 'sequential')).toBe(1)
  })

  it('wraps in repeat modes', () => {
    expect(nextCursor(2, 3, 'repeat-all')).toBe(0)
    expect(nextCursor(0, 3, 'repeat-all')).toBe(1)
  })

  it('keeps the cursor for repeat-one', () => {
    expect(nextCursor(1, 3, 'repeat-one')).toBe(1)
  })

  it('handles previous at the start', () => {
    expect(prevCursor(0, 3, 'sequential')).toBe(0)
    expect(prevCursor(0, 3, 'repeat-all')).toBe(2)
    expect(prevCursor(2, 3, 'sequential')).toBe(1)
  })

  it('cycles modes and exposes labels', () => {
    expect(cycleMode('sequential')).toBe('repeat-all')
    expect(cycleMode('repeat-all')).toBe('repeat-one')
    expect(cycleMode('repeat-one')).toBe('shuffle')
    expect(cycleMode('shuffle')).toBe('sequential')
    expect(MODE_LABELS.shuffle).toBe('随机播放')
  })
})
