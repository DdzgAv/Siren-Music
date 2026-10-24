import type { DirectoryPicker, PickedDirectoryHandle } from '@/types/fs'

function getPicker(): DirectoryPicker | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker
}

export function isDirectoryPickerSupported(): boolean {
  return typeof getPicker() === 'function'
}

/**
 * 弹出系统目录选择器。
 * 不支持时返回 null（由调用方提示用户换 Chrome/Edge）。
 */
export async function pickMusicDirectory(): Promise<PickedDirectoryHandle | null> {
  const picker = getPicker()
  if (!picker) return null
  return picker({ mode: 'read' })
}
