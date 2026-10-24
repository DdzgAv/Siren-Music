import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { scanFiles } from '@/sources/local/scanner'

const fixture = fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures/tone.flac'))

describe('scanFiles', () => {
  it('parses selected flac files', async () => {
    const file = new File([fixture], 'tone.flac', { type: 'audio/flac' })
    const tracks = await scanFiles([file])

    expect(tracks).toHaveLength(1)
    expect(tracks[0]?.format).toBe('flac')
    expect(tracks[0]?.title).toBe('tone')
    expect(tracks[0]?.duration).toBeGreaterThan(0)
  })

  it('ignores unsupported files', async () => {
    const txt = new File(['hello'], 'note.txt', { type: 'text/plain' })
    const flac = new File([fixture], 'tone.flac', { type: 'audio/flac' })
    const tracks = await scanFiles([txt, flac])
    expect(tracks).toHaveLength(1)
  })

  it('dedupes duplicated file names', async () => {
    const a = new File([fixture], 'tone.flac', { type: 'audio/flac' })
    const b = new File([fixture], 'tone.flac', { type: 'audio/flac' })
    const tracks = await scanFiles([a, b])
    expect(tracks).toHaveLength(2)
    expect(new Set(tracks.map((track) => track.id)).size).toBe(2)
  })
})
