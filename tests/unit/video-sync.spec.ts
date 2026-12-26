import { describe, expect, it } from 'vitest'
import { needsCorrection, resolveVideoTime, type VideoSegment } from '@/core/player/video'

const segments: VideoSegment[] = [
  { start: 10, end: 20, videoStart: 0 },
  { start: 40, end: 50, videoStart: 30 },
]

describe('resolveVideoTime', () => {
  it('maps audio time to video time inside a segment', () => {
    expect(resolveVideoTime(segments, 10)).toEqual({ active: true, videoTime: 0 })
    expect(resolveVideoTime(segments, 15)).toEqual({ active: true, videoTime: 5 })
    expect(resolveVideoTime(segments, 19.5)).toEqual({ active: true, videoTime: 9.5 })
  })

  it('is inactive outside segments', () => {
    expect(resolveVideoTime(segments, 5).active).toBe(false)
    expect(resolveVideoTime(segments, 30).active).toBe(false)
    expect(resolveVideoTime([], 10).active).toBe(false)
  })

  it('handles the segment end boundary as inactive', () => {
    expect(resolveVideoTime(segments, 20).active).toBe(false)
  })

  it('uses each segment video start', () => {
    expect(resolveVideoTime(segments, 45)).toEqual({ active: true, videoTime: 35 })
  })
})

describe('needsCorrection', () => {
  it('only corrects beyond 150ms by default', () => {
    expect(needsCorrection(1, 1.1)).toBe(false)
    expect(needsCorrection(1, 1.2)).toBe(true)
    expect(needsCorrection(1, 0.84)).toBe(true)
  })

  it('accepts a custom threshold', () => {
    expect(needsCorrection(1, 1.05, 0.01)).toBe(true)
  })
})

it('starts a later inserted video at its own offset when segments overlap', () => {
  const clips = [...segments, { start: 45, end: 52, videoStart: 0 }]
  expect(resolveVideoTime(clips, 45)).toEqual({ active: true, videoTime: 0 })
})
