import type { PickedFileHandle } from '@/types/fs'

/**
 * 扫描时记住的相对路径 → 文件句柄。
 * 只存在内存里；刷新页面后需要重新导入文件夹（浏览器安全模型）。
 */
const files = new Map<string, PickedFileHandle>()
const legacyOwners = new Map<string, string>()

export function clearFileIndex(): void {
  files.clear()
  legacyOwners.clear()
}

export function rememberFile(path: string, handle: PickedFileHandle): void {
  files.set(path, handle)
}

export function getFileHandle(path: string): PickedFileHandle | undefined {
  return files.get(path)
}

export function fileIndexSize(): number {
  return files.size
}

export function forgetFile(path: string): void {
  files.delete(path)
  legacyOwners.delete(path)
}

// 仅在旧快照中确认了唯一来源的文件才保留旧 ID，兼容已有歌单和收藏。
export function bindLegacyPath(path: string, prefix: string) {
  legacyOwners.set(path, prefix)
}

export function indexedPath(prefix: string, path: string) {
  return legacyOwners.get(path) === prefix ? path : prefix + path
}
