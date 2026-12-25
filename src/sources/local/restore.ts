import type { Track } from '@/core/source/types'
import type { PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'
import { bindLegacyPath, forgetFile, rememberFile } from './file-index'
import { fileKey } from './origins'
import { rootPrefix } from './roots'
import { filePrefix } from './standalone'

export async function ensureReadPermission(
  handle: PickedDirectoryHandle | PickedFileHandle,
): Promise<boolean> {
  if (!handle.queryPermission || !handle.requestPermission) return false
  const options = { mode: 'read' as const }
  try {
    if ((await handle.queryPermission(options)) === 'granted') return true
    return (await handle.requestPermission(options)) === 'granted'
  } catch {
    return false
  }
}

async function collectFiles(
  dir: PickedDirectoryHandle,
  base: string,
  wanted: (path: string) => boolean,
  found: Map<string, PickedFileHandle>,
): Promise<void> {
  for await (const entry of dir.values()) {
    const path = base + entry.name
    if (entry.kind === 'directory') await collectFiles(entry, path + '/', wanted, found)
    else if (wanted(path)) found.set(path, entry)
  }
}

export async function restoreAccessIndex(
  roots: PickedDirectoryHandle[],
  files: PickedFileHandle[],
  tracks: Track[],
) {
  const wanted = new Set<string>()
  for (const track of tracks) {
    const key = fileKey(track)
    wanted.add(key)
    wanted.add(key.replace(/\.[^./\\]+$/, '.lrc'))
    wanted.add(key.replace(/\.[^./\\]+$/, '.LRC'))
  }
  const matches = new Map<string, { entry: PickedFileHandle; prefix: string } | null>()
  let denied = 0
  let legacyIncomplete = false
  let granted = 0
  for (const handle of [...roots, ...files]) {
    const prefix = handle.kind === 'directory' ? rootPrefix(handle) : filePrefix(handle)
    const legacy = !prefix || prefix.startsWith('/legacy-')
    const isWanted = (path: string) => wanted.has(prefix + path) || (legacy && wanted.has(path))
    const found = new Map<string, PickedFileHandle>()
    try {
      if (!(await ensureReadPermission(handle))) throw new Error('未授权')
      if (handle.kind === 'directory') {
        await collectFiles(handle, '', isWanted, found)
        granted++
      } else {
        found.set(handle.name, handle)
      }
    } catch {
      denied++
      if (legacy) legacyIncomplete = true
      continue
    }
    for (const [path, entry] of found) {
      if (legacy && wanted.has(path)) {
        matches.set(path, matches.has(path) ? null : { entry, prefix })
      }
      if ((prefix && wanted.has(prefix + path)) || !tracks.length) {
        matches.set(prefix + path, { entry, prefix })
      }
    }
  }

  // 遍历完成后再替换索引，等待授权时保留仍能读取的文件。
  for (const path of wanted) {
    if (!matches.has(path)) forgetFile(path)
  }
  let restored = 0
  let ambiguous = 0
  for (const [path, match] of matches) {
    // 旧版没有根目录标识。候选不唯一时不能用最后一个文件覆盖前一个。
    if (!match || (legacyIncomplete && !path.startsWith('/'))) {
      forgetFile(path)
      ambiguous++
      continue
    }
    if (!path.startsWith('/')) bindLegacyPath(path, match.prefix)
    rememberFile(path, match.entry)
    restored++
  }
  return { granted, denied, restored, ambiguous }
}

export async function restoreStandaloneHandles(files: PickedFileHandle[]): Promise<number> {
  return (await restoreAccessIndex([], files, [])).restored
}

export async function rebuildFileIndex(roots: PickedDirectoryHandle[], tracks: Track[]) {
  return (await restoreAccessIndex(roots, [], tracks)).restored
}
