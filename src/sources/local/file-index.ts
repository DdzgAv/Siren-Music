import type { PickedFileHandle } from '@/types/fs'

/**
 * 扫描时记住的相对路径 → 文件句柄。
 * 只存在内存里；刷新页面后需要重新导入文件夹（浏览器安全模型）。
 */
const files = new Map<string, PickedFileHandle>()

export function clearFileIndex(): void {
  files.clear()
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
