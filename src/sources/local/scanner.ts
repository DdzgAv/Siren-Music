import type { Track } from '@/core/source/types'
import type { PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'
import { parseTrackMetadata } from '@/services/metadata'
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

async function collectFiles(
  dir: PickedDirectoryHandle,
  base: string,
  out: FoundFile[],
  recursive: boolean,
  prefix: string,
  signal?: AbortSignal,
): Promise<void> {
  for await (const entry of dir.values()) {
    if (signal?.aborted) return
    const path = base ? `${base}/${entry.name}` : entry.name
    if (entry.kind === 'directory') {
      if (recursive) await collectFiles(entry, path, out, recursive, prefix, signal)
    } else if (getExtension(entry.name) === 'lrc') {
      // 同名歌词：记进文件索引，播放时按 `<歌曲名>.lrc` 查
      rememberFile(indexedPath(prefix, path), entry)
    } else if (isSupportedAudio(entry.name)) {
      out.push({ handle: entry, path })
    }
  }
}

/**
 * 递归扫描目录，解析 WAV/MP3/FLAC 的元数据。
 * 解析并发度固定，避免一次性读入过多文件；每解析一首让出一次主线程。
 */
export async function scanLocalDirectory(
  root: PickedDirectoryHandle,
  options: ScanOptions = {},
): Promise<Track[]> {
  const { recursive = true, onProgress, signal } = options
  const prefix = await rememberRoot(root)
  const files: FoundFile[] = []

  await collectFiles(root, '', files, recursive, prefix, signal)

  const total = files.length
  const tracks: Array<Track | undefined> = new Array(total)
  let cursor = 0
  let parsed = 0

  async function worker(): Promise<void> {
    while (cursor < files.length) {
      if (signal?.aborted) return
      const index = cursor
      cursor += 1
      const item = files[index]
      if (!item) continue

      try {
        const file = await item.handle.getFile()
        const key = indexedPath(prefix, item.path)
        rememberFile(key, item.handle)
        const meta = await parseTrackMetadata(file)

        tracks[index] = {
          id: buildTrackId(key),
          sourceId: 'local',
          nativeId: item.path,
          title: meta.title ?? stripExtension(item.handle.name),
          artist: meta.artist ?? '未知艺术家',
          album: meta.album ?? '未知专辑',
          duration: meta.duration,
          format: getExtension(item.handle.name),
          coverUrl: meta.coverUrl,
          fileSize: file.size,
          meta: audioSpecs(meta),
        }
      } catch {
        // 单个文件失败（权限/损坏）不拖垮整次扫描
      }

      parsed += 1
      onProgress?.({ total, parsed, current: item.path })
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }

  const workerCount = Math.min(PARSE_CONCURRENCY, Math.max(files.length, 1))
  await Promise.all(Array.from({ length: workerCount }, () => worker()))

  return tracks.filter((track): track is Track => Boolean(track))
}

/**
 * 直接解析用户选中的文件（不经过目录句柄）。
 */
export async function scanFiles(
  input: File[],
  onProgress?: (progress: ScanProgress) => void,
  handles?: PickedFileHandle[],
): Promise<Track[]> {
  const tracks: Track[] = []

  for (const [index, file] of input.entries()) {
    if (!isSupportedAudio(file.name)) continue

    const handle = handles?.[index]
    const prefix = handle ? await rememberStandalone(handle) : '/' + crypto.randomUUID() + '/'
    const path = indexedPath(prefix, file.name)
    rememberFile(path, handle ?? { kind: 'file', name: file.name, getFile: async () => file })
    const meta = await parseTrackMetadata(file)

    tracks.push({
      id: buildTrackId(path),
      sourceId: 'local',
      nativeId: file.name,
      title: meta.title ?? stripExtension(file.name),
      artist: meta.artist ?? '未知艺术家',
      album: meta.album ?? '未知专辑',
      duration: meta.duration,
      format: getExtension(file.name),
      coverUrl: meta.coverUrl,
      fileSize: file.size,
      meta: audioSpecs(meta),
    })

    onProgress?.({ total: input.length, parsed: tracks.length, current: file.name })
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  return tracks
}
