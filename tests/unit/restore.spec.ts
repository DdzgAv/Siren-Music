import { beforeEach, describe, expect, it } from 'vitest'
import type { Track } from '@/core/source/types'
import type { PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'
import { clearFileIndex, getFileHandle } from '@/sources/local/file-index'
import {
  ensureReadPermission,
  rebuildFileIndex,
  restoreStandaloneHandles,
} from '@/sources/local/restore'

function fileHandle(name: string, permission: PermissionState = 'granted'): PickedFileHandle {
  return {
    kind: 'file',
    name,
    getFile: async () => new File(['x'], name),
    queryPermission: async () => permission,
    requestPermission: async () => permission,
  }
}

function dir(
  name: string,
  entries: Array<PickedFileHandle | PickedDirectoryHandle>,
  permission: PermissionState = 'granted',
): PickedDirectoryHandle {
  return {
    kind: 'directory',
    name,
    async *values() {
      for (const entry of entries) yield entry
    },
    queryPermission: async () => permission,
    requestPermission: async () => permission,
  }
}

const track: Track = {
  id: 'local:song.flac',
  sourceId: 'local',
  nativeId: 'song.flac',
  title: 'song',
  artist: '未知艺术家',
  album: '未知专辑',
  duration: 1,
  format: 'flac',
}

describe('restore helpers', () => {
  beforeEach(() => clearFileIndex())

  it('accepts an already granted folder', async () => {
    expect(await ensureReadPermission(dir('music', []))).toBe(true)
  })

  it('returns false when permission is denied', async () => {
    expect(await ensureReadPermission(dir('music', [], 'denied'))).toBe(false)
  })

  it('returns false when the handle has no permission API', async () => {
    const legacy: PickedDirectoryHandle = {
      kind: 'directory',
      name: 'legacy',
      async *values() {},
    }
    expect(await ensureReadPermission(legacy)).toBe(false)
  })

  it('restores standalone file handles after permission', async () => {
    const count = await restoreStandaloneHandles([fileHandle('standalone.flac')])
    expect(count).toBe(1)
    expect(getFileHandle('standalone.flac')).toBeDefined()
  })

  it('skips standalone files without permission', async () => {
    const count = await restoreStandaloneHandles([fileHandle('denied.flac', 'denied')])
    expect(count).toBe(0)
    expect(getFileHandle('denied.flac')).toBeUndefined()
  })

  it('rebuilds the file index for tracks and lyrics', async () => {
    const root = dir('music', [fileHandle('song.flac'), fileHandle('song.lrc'), fileHandle('x.txt')])
    const count = await rebuildFileIndex([root], [track])

    expect(count).toBe(2)
    expect(getFileHandle('song.flac')).toBeDefined()
    expect(getFileHandle('song.lrc')).toBeDefined()
  })
})
