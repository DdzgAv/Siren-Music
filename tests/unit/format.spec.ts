import { describe, expect, it } from 'vitest'
import { formatDuration, formatFileSize } from '@/utils/format'

describe('formatDuration', () => {
  it('formats seconds under a minute', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(9)).toBe('0:09')
  })

  it('formats minutes', () => {
    expect(formatDuration(65)).toBe('1:05')
    expect(formatDuration(600)).toBe('10:00')
  })

  it('formats hours', () => {
    expect(formatDuration(3661)).toBe('1:01:01')
  })

  it('guards invalid input', () => {
    expect(formatDuration(Number.NaN)).toBe('0:00')
    expect(formatDuration(-3)).toBe('0:00')
  })

  it('formats file sizes in MB', () => {
    expect(formatFileSize(undefined)).toBe('—')
    expect(formatFileSize(0)).toBe('—')
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB')
  })
})
