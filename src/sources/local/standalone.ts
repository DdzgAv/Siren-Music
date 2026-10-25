import type { PickedFileHandle } from '@/types/fs'

const files: PickedFileHandle[] = []

export function rememberStandaloneFiles(handles: PickedFileHandle[]): void {
  for (const handle of handles) {
    if (files.some((item) => item.name === handle.name)) continue
    files.push(handle)
  }
}

export function getStandaloneFiles(): PickedFileHandle[] {
  return [...files]
}

export function restoreStandaloneFiles(handles: PickedFileHandle[]): void {
  files.length = 0
  for (const handle of handles) files.push(handle)
}
