import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ParsedMetadata } from '@/services/metadata'
import type { PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'
import { createMetadataSession } from '@/adapters/wasm'
import { scanFiles, scanLocalDirectory } from '@/sources/local/scanner'
import {
  clearFileIndex,
  fileIndexSize,
  getFileHandle,
  rememberFile,
} from '@/sources/local/file-index'
import { restoreRoots } from '@/sources/local/roots'
import { getStandaloneFiles, restoreStandaloneFiles } from '@/sources/local/standalone'

vi.mock('@/adapters/wasm', () => ({ createMetadataSession: vi.fn() }))

const parse = vi.fn<(file: File) => Promise<ParsedMetadata>>()
const close = vi.fn()
const revoke = vi.fn()

function handle(name: string): PickedFileHandle {
  return { kind: 'file', name, getFile: async () => new File(['sample'], name) }
}
function directory(...entries: PickedFileHandle[]): PickedDirectoryHandle {
  return {
    kind: 'directory',
    name: 'music',
    async *values() {
      yield* entries
    },
  }
}
beforeEach(() => {
  vi.resetAllMocks()
  clearFileIndex()
  restoreRoots([])
  restoreStandaloneFiles([])
  vi.stubGlobal(
    'URL',
    class extends URL {
      static revokeObjectURL = revoke
    },
  )
  vi.mocked(createMetadataSession).mockReturnValue({ parse, close })
})
afterEach(() => vi.unstubAllGlobals())

it('同一目录共享一次会话，四路乱序解析后按枚举顺序返回，损坏文件不影响后续歌曲', async () => {
  let peak = 0
  let running = 0
  parse.mockImplementation(async (file) => {
    peak = Math.max(peak, ++running)
    await new Promise((resolve) => setTimeout(resolve, file.name === '0.wav' ? 15 : 0))
    running--
    if (file.name === '1.wav') throw Error('文件损坏')
    return { duration: 2, coverUrl: 'blob:' + file.name }
  })
  const progress = vi.fn()
  const songs = await scanLocalDirectory(
    directory(...Array.from({ length: 6 }, (_, i) => handle(i + '.wav'))),
    { onProgress: progress },
  )
  expect(peak).toBe(4)
  expect(songs.map((song) => song.title)).toEqual(['0', '2', '3', '4', '5'])
  expect(progress).toHaveBeenCalledTimes(6)
  expect(createMetadataSession).toHaveBeenCalledTimes(1)
  expect(close).toHaveBeenCalledTimes(1)
  expect(revoke).not.toHaveBeenCalled()
})

it('取消后丢弃已完成和在途结果，释放两类封面，不覆盖原音频与歌词', async () => {
  const controller = new AbortController()
  const root = directory(handle('a.wav'), handle('b.wav'), handle('a.lrc'))
  restoreRoots([root], ['/old/'])
  const old = handle('a.wav')
  rememberFile('/old/a.wav', old)
  let finish!: () => void
  const late = new Promise<void>((resolve) => {
    finish = resolve
  })
  parse.mockImplementation(async (file) => {
    if (file.name === 'b.wav') await late
    return { duration: 1, coverUrl: 'blob:' + file.name }
  })
  const onProgress = vi.fn(() => {
    controller.abort()
    finish()
  })
  expect(await scanLocalDirectory(root, { signal: controller.signal, onProgress })).toEqual([])
  expect(onProgress).toHaveBeenCalledTimes(1)
  expect(createMetadataSession).toHaveBeenCalledWith(controller.signal)
  expect(close).toHaveBeenCalledTimes(1)
  expect(revoke.mock.calls.flat().sort()).toEqual(['blob:a.wav', 'blob:b.wav'])
  expect(fileIndexSize()).toBe(1)
  expect(getFileHandle('/old/a.wav')).toBe(old)
})

it('直接选文件复用一次会话，取消后停止领取文件且不登记来源', async () => {
  const controller = new AbortController()
  const entries = [handle('a.mp3'), handle('b.mp3')]
  parse.mockResolvedValue({ duration: 1, coverUrl: 'blob:first' })
  const files = await Promise.all(entries.map((entry) => entry.getFile()))
  expect(await scanFiles(files, () => controller.abort(), entries, controller.signal)).toEqual([])
  expect(parse).toHaveBeenCalledTimes(1)
  expect(createMetadataSession).toHaveBeenCalledTimes(1)
  expect(close).toHaveBeenCalledTimes(1)
  expect(revoke).toHaveBeenCalledWith('blob:first')
  expect(fileIndexSize()).toBe(0)
  expect(getStandaloneFiles()).toEqual([])
})

it('直接选文件时跳过非音频，保持输入顺序和原句柄', async () => {
  const entries = [handle('a.wav'), handle('x.txt'), handle('b.flac')]
  parse.mockResolvedValue({ duration: 1 })
  const songs = await scanFiles(
    await Promise.all(entries.map((entry) => entry.getFile())),
    undefined,
    entries,
  )
  expect(songs.map((track) => track.title)).toEqual(['a', 'b'])
  expect(getStandaloneFiles()).toEqual([entries[0], entries[2]])
  expect(createMetadataSession).toHaveBeenCalledTimes(1)
  expect(close).toHaveBeenCalledTimes(1)
})

it('进度回调失败也关闭会话并回收未交付的封面', async () => {
  parse.mockResolvedValue({ duration: 1, coverUrl: 'blob:unused' })
  await expect(
    scanLocalDirectory(directory(handle('a.wav')), {
      onProgress() {
        throw Error('回调异常')
      },
    }),
  ).rejects.toThrow('回调异常')
  expect(close).toHaveBeenCalledTimes(1)
  expect(revoke).toHaveBeenCalledWith('blob:unused')
  expect(fileIndexSize()).toBe(0)
})

it('读取文件时取消，不再解析、通知进度或写入索引', async () => {
  const controller = new AbortController()
  const entry = handle('late.wav')
  entry.getFile = async () => {
    controller.abort()
    return new File(['sample'], entry.name)
  }
  const onProgress = vi.fn()
  const tracks = await scanLocalDirectory(directory(entry), {
    signal: controller.signal,
    onProgress,
  })
  expect(tracks).toEqual([])
  expect(parse).not.toHaveBeenCalled()
  expect(onProgress).not.toHaveBeenCalled()
  expect(fileIndexSize()).toBe(0)
  expect(close).toHaveBeenCalledTimes(1)
})

it('单独选文件时在途解析被取消，回收迟到的封面', async () => {
  const controller = new AbortController()
  parse.mockImplementation(async () => {
    controller.abort()
    return { duration: 1, coverUrl: 'blob:late' }
  })
  const onProgress = vi.fn()
  expect(
    await scanFiles([await handle('late.wav').getFile()], onProgress, undefined, controller.signal),
  ).toEqual([])
  expect(onProgress).not.toHaveBeenCalled()
  expect(revoke).toHaveBeenCalledWith('blob:late')
  expect(close).toHaveBeenCalledTimes(1)
})
