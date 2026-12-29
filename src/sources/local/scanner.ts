import { createMetadataSession } from '@/adapters/wasm'
import type { Track } from '@/core/source/types'
import type { ParsedMetadata } from '@/services/metadata'
import type { PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'
import { buildTrackId, getExtension, isSupportedAudio, stripExtension } from './audio-file'
import { indexedPath, rememberFile } from './file-index'
import { rememberStandalone } from './standalone'
import { rememberRoot } from './roots'
import { audioSpecs } from './quality'

const PARSE_CONCURRENCY = 4

export interface ScanProgress {
  total: number
  parsed: number
  current: string
}

export interface ScanOptions {
  recursive?: boolean
  onProgress?: (progress: ScanProgress) => void
  signal?: AbortSignal
}

interface FoundFile {
  handle: PickedFileHandle
  path: string
}

interface Batch {
  files: FoundFile[]
  lyrics: FoundFile[]
}

async function collectFiles(
  dir: PickedDirectoryHandle,
  base: string,
  batch: Batch,
  options: ScanOptions,
): Promise<void> {
  for await (const entry of dir.values()) {
    if (options.signal?.aborted) return
    const path = base ? `${base}/${entry.name}` : entry.name
    if (entry.kind === 'directory') {
      if (options.recursive !== false) await collectFiles(entry, path, batch, options)
    } else if (getExtension(entry.name) === 'lrc') {
      batch.lyrics.push({ handle: entry, path })
    } else if (isSupportedAudio(entry.name)) {
      batch.files.push({ handle: entry, path })
    }
  }
}

function makeTrack(path: string, size: number, meta: ParsedMetadata, key: string): Track {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return {
    id: buildTrackId(key),
    sourceId: 'local',
    nativeId: path,
    title: meta.title ?? stripExtension(name),
    artist: meta.artist ?? '未知艺术家',
    album: meta.album ?? '未知专辑',
    duration: meta.duration,
    format: getExtension(name),
    coverUrl: meta.coverUrl,
    fileSize: size,
    meta: audioSpecs(meta),
  }
}

function release(url?: string) {
  if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
}

export async function scanLocalDirectory(
  root: PickedDirectoryHandle,
  options: ScanOptions = {},
): Promise<Track[]> {
  const { onProgress, signal } = options
  if (signal?.aborted) return []
  const batch: Batch = { files: [], lyrics: [] }
  const session = createMetadataSession(signal)
  const results: Array<{ size: number; meta: ParsedMetadata } | undefined> = []
  let cursor = 0
  let parsed = 0
  let stopped = false
  let published = false

  async function worker() {
    while (!stopped && !signal?.aborted && cursor < batch.files.length) {
      const index = cursor++
      const item = batch.files[index]
      try {
        const file = await item.handle.getFile()
        if (stopped || signal?.aborted) return
        const meta = await session.parse(file)
        if (stopped || signal?.aborted) {
          release(meta.coverUrl)
          return
        }
        results[index] = { size: file.size, meta }
      } catch {
        // 单个文件损坏或权限失效时继续扫描。
        if (stopped || signal?.aborted) return
      }
      parsed++
      onProgress?.({ total: batch.files.length, parsed, current: item.path })
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }

  try {
    await collectFiles(root, '', batch, options)
    const count = Math.min(PARSE_CONCURRENCY, batch.files.length)
    await Promise.all(Array.from({ length: count }, worker))
    if (signal?.aborted) return []

    // 完整批次通过取消检查后再发布句柄，避免覆盖先前仍可播放的歌曲和歌词。
    const prefix = await rememberRoot(root)
    if (signal?.aborted) return []
    const tracks: Track[] = []
    results.forEach((result, index) => {
      if (!result) return
      const { path, handle } = batch.files[index]
      const key = indexedPath(prefix, path)
      tracks.push(makeTrack(path, result.size, result.meta, key))
      rememberFile(key, handle)
    })
    for (const { path, handle } of batch.lyrics) rememberFile(indexedPath(prefix, path), handle)
    published = true
    return tracks
  } finally {
    stopped = true
    session.close()
    if (!published) results.forEach((result) => release(result?.meta.coverUrl))
  }
}

export async function scanFiles(
  input: File[],
  onProgress?: (progress: ScanProgress) => void,
  handles?: PickedFileHandle[],
  signal?: AbortSignal,
): Promise<Track[]> {
  if (signal?.aborted) return []
  const session = createMetadataSession(signal)
  const pending: Array<{ index: number; meta: ParsedMetadata }> = []
  let published = false
  try {
    for (const [index, file] of input.entries()) {
      if (signal?.aborted) return []
      if (!isSupportedAudio(file.name)) continue
      const meta = await session.parse(file)
      pending.push({ index, meta })
      if (signal?.aborted) return []
      onProgress?.({ total: input.length, parsed: pending.length, current: file.name })
      await new Promise((resolve) => setTimeout(resolve, 0))
    }

    const tracks: Track[] = []
    const entries: FoundFile[] = []
    for (const { index, meta } of pending) {
      if (signal?.aborted) return []
      const file = input[index]
      const handle = handles?.[index]
      const prefix = handle ? await rememberStandalone(handle) : '/' + crypto.randomUUID() + '/'
      const path = indexedPath(prefix, file.name)
      entries.push({
        path,
        handle: handle ?? { kind: 'file', name: file.name, getFile: async () => file },
      })
      tracks.push(makeTrack(file.name, file.size, meta, path))
    }
    if (signal?.aborted) return []
    for (const { path, handle } of entries) rememberFile(path, handle)
    published = true
    return tracks
  } catch (error) {
    if (signal?.aborted) return []
    throw error
  } finally {
    session.close()
    if (!published) pending.forEach(({ meta }) => release(meta.coverUrl))
  }
}
