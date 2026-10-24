import { describe, expect, it } from 'vitest'
import { findActiveLine, parseLrc } from '@/core/lyrics/parse'

describe('parseLrc', () => {
  it('parses timestamps and text', () => {
    const lines = parseLrc('[00:01.00]第一句\n[00:03.50]第二句')
    expect(lines).toEqual([
      { time: 1, text: '第一句' },
      { time: 3.5, text: '第二句' },
    ])
  })

  it('supports multiple timestamps on one line', () => {
    const lines = parseLrc('[00:01.00][00:05.00]副歌')
    expect(lines).toHaveLength(2)
    expect(lines[0]?.text).toBe('副歌')
    expect(lines[1]?.time).toBe(5)
  })

  it('ignores metadata and empty lines', () => {
    const lines = parseLrc('[ti:标题]\n[ar:歌手]\n\n[00:02.00]')
    expect(lines).toEqual([])
  })

  it('applies positive offset by shifting earlier', () => {
    const lines = parseLrc('[offset:+500]\n[00:02.00]歌词')
    expect(lines[0]?.time).toBe(1.5)
  })

  it('handles milliseconds precision', () => {
    const lines = parseLrc('[01:02.345]测试')
    expect(lines[0]?.time).toBeCloseTo(62.345, 3)
  })

  it('sorts out-of-order lines', () => {
    const lines = parseLrc('[00:05.00]B\n[00:01.00]A')
    expect(lines.map((line) => line.text)).toEqual(['A', 'B'])
  })
})

describe('findActiveLine', () => {
  const lines = [
    { time: 1, text: 'a' },
    { time: 3, text: 'b' },
    { time: 5, text: 'c' },
  ]

  it('returns the last line that has started', () => {
    expect(findActiveLine(lines, 0)).toBe(-1)
    expect(findActiveLine(lines, 1)).toBe(0)
    expect(findActiveLine(lines, 4)).toBe(1)
    expect(findActiveLine(lines, 9)).toBe(2)
  })

  it('allows a small lead-in', () => {
    expect(findActiveLine(lines, 0.9)).toBe(0)
  })
})
