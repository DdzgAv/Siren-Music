import { describe, expect, it, vi } from 'vitest'
import type { PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'
import { scanLocalDirectory } from '@/sources/local/scanner'

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i))
  }
}

function createWavFile(name: string, seconds = 1): File {
  const sampleRate = 8000
  const samples = sampleRate * seconds
  const dataSize = samples * 2
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  return new File([buffer], name, { type: 'audio/wav' })
}

function createDirectory(files: File[], name = 'music'): PickedDirectoryHandle {
  return {
    kind: 'directory',
    name,
    async *values() {
      for (const file of files) {
        const handle: PickedFileHandle = {
          kind: 'file',
          name: file.name,
          getFile: async () => file,
        }
        yield handle
      }
    },
  }
}

describe('scanLocalDirectory', () => {
  it('parses a wav file into a track', async () => {
    const onProgress = vi.fn()
    const tracks = await scanLocalDirectory(createDirectory([createWavFile('demo.wav')]), {
      onProgress,
    })

    expect(tracks).toHaveLength(1)
    expect(tracks[0]?.title).toBe('demo')
    expect(tracks[0]?.format).toBe('wav')
    expect(tracks[0]?.artist).toBe('未知艺术家')
    expect(tracks[0]?.duration).toBeGreaterThan(0.8)
    expect(tracks[0]?.meta).toMatchObject({ sampleRate: 8000, bitsPerSample: 16 })
    expect(onProgress).toHaveBeenCalled()
  })

  it('ignores unsupported files and nested folders when not recursive', async () => {
    const nested = createDirectory([createWavFile('nested.wav')], 'nested')
    const root: PickedDirectoryHandle = {
      kind: 'directory',
      name: 'root',
      async *values() {
        yield { kind: 'file', name: 'note.txt', getFile: async () => new File(['x'], 'note.txt') }
        yield nested
        yield { kind: 'file', name: 'song.flac', getFile: async () => new File(['x'], 'song.flac') }
      },
    }

    const tracks = await scanLocalDirectory(root, { recursive: false })
    expect(tracks.map((track) => track.nativeId)).toEqual(['song.flac'])
  })
})
