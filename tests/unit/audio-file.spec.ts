import { describe, expect, it } from 'vitest'
import {
  buildTrackId,
  getExtension,
  isSupportedAudio,
  stripExtension,
} from '@/sources/local/audio-file'

describe('audio file helpers', () => {
  it('extracts lowercase extensions', () => {
    expect(getExtension('song.MP3')).toBe('mp3')
    expect(getExtension('a.b.FLAC')).toBe('flac')
    expect(getExtension('no-extension')).toBe('')
  })

  it('only accepts wav/mp3/flac', () => {
    expect(isSupportedAudio('a.mp3')).toBe(true)
    expect(isSupportedAudio('a.WAV')).toBe(true)
    expect(isSupportedAudio('a.flac')).toBe(true)
    expect(isSupportedAudio('a.txt')).toBe(false)
    expect(isSupportedAudio('cover.jpg')).toBe(false)
    expect(isSupportedAudio('README')).toBe(false)
  })

  it('strips the last extension', () => {
    expect(stripExtension('01 - song.mp3')).toBe('01 - song')
    expect(stripExtension('no-extension')).toBe('no-extension')
  })

  it('builds stable track ids from relative paths', () => {
    expect(buildTrackId('album/song.mp3')).toBe('local:album/song.mp3')
  })
})
