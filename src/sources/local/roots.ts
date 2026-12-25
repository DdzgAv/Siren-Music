import type { PickedDirectoryHandle } from '@/types/fs'
import { createOrigins } from './origins'

const roots = createOrigins<PickedDirectoryHandle>()
export const rememberRoot = roots.remember
export const getRoots = roots.handles
export const getRootKeys = roots.keys
export const rootPrefix = roots.prefix
export const restoreRoots = roots.restore

export function clearRoots(): void {
  restoreRoots([])
}
