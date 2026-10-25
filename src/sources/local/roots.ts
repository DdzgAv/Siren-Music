import type { PickedDirectoryHandle } from '@/types/fs'

const roots: PickedDirectoryHandle[] = []

export function rememberRoot(handle: PickedDirectoryHandle): void {
  if (roots.some((item) => item.name === handle.name)) return
  roots.push(handle)
}

export function getRoots(): PickedDirectoryHandle[] {
  return [...roots]
}

export function restoreRoots(handles: PickedDirectoryHandle[]): void {
  roots.length = 0
  for (const handle of handles) roots.push(handle)
}

export function clearRoots(): void {
  roots.length = 0
}
