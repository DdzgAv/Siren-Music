import type { Track } from '@/core/source/types'
import type { PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'
import { rememberFile } from './file-index'

/**
 * 请求文件夹读取权限。query 已授权直接返回；否则触发浏览器授权弹窗（需用户手势）。
 */
export async function ensureReadPermission(
  handle: PickedDirectoryHandle | PickedFileHandle,
): Promise<boolean> {
  if (!handle.queryPermission || !handle.requestPermission) return false
  const options = { mode: 'read' as const }
  if ((await handle.queryPermission(options)) === 'granted') return true
  return (await handle.requestPermission(options)) === 'granted'
}

/**
 * 单文件导入：重新授权后把句柄按文件名放回索引。
 * 返回成功恢复的文件数。
 */
export async function restoreStandaloneHandles(files: PickedFileHandle[]): Promise<number> {
  let restored = 0
  for (const handle of files) {
    if (!(await ensureReadPermission(handle))) continue
    rememberFile(handle.name, handle)
    restored += 1
  }
  return restored
}

async function collectFiles(
  dir: PickedDirectoryHandle,
  base: string,
  out: Map<string, PickedFileHandle>,
): Promise<void> {
  for await (const entry of dir.values()) {
    const path = base ? `${base}/${entry.name}` : entry.name
    if (entry.kind === 'directory') await collectFiles(entry, path, out)
    else out.set(path, entry)
  }
}

/**
 * 重新授权后重建"路径 → 文件句柄"索引。
 * 返回恢复的文件数。
 */
export async function rebuildFileIndex(
  roots: PickedDirectoryHandle[],
  tracks: Track[],
): Promise<number> {
  const wanted = new Set<string>()
  for (const track of tracks) {
    wanted.add(track.nativeId)
    wanted.add(track.nativeId.replace(/\.[^./\\]+$/, '.lrc'))
    wanted.add(track.nativeId.replace(/\.[^./\\]+$/, '.LRC'))
  }

  let restored = 0
  for (const root of roots) {
    const files = new Map<string, PickedFileHandle>()
    await collectFiles(root, '', files)
    for (const [path, handle] of files) {
      if (!wanted.has(path)) continue
      rememberFile(path, handle)
      restored += 1
    }
  }
  return restored
}
