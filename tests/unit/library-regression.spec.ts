import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useLibraryStore } from '@/stores/library'
import { withCoverDataUrls } from '@/services/cover-cache'
import { scanFiles, scanLocalDirectory } from '@/sources/local/scanner'
import { getRootKeys, getRoots, restoreRoots } from '@/sources/local/roots'
import { getFileKeys, getStandaloneFiles, restoreStandaloneFiles } from '@/sources/local/standalone'
import { clearFileIndex, getFileHandle } from '@/sources/local/file-index'
import { restoreAccessIndex } from '@/sources/local/restore'
import { fileKey } from '@/sources/local/origins'
import type { PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'

function file(contents: string, name = 'same.mp3'): PickedFileHandle {
  return {
    name,
    kind: 'file',
    getFile: async () => new File([contents], name),
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
  }
}

function dir(song: PickedFileHandle): PickedDirectoryHandle {
  return {
    name: 'Music',
    kind: 'directory',
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    async *values() {
      yield song
      yield file('lyrics', 'same.lrc')
    },
  }
}

describe('曲库保存与文件身份', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    clearFileIndex()
    restoreRoots([])
    restoreStandaloneFiles([])
  })

  it('无封面、已恢复封面和响应式 meta 均可结构化克隆', async () => {
    const store = useLibraryStore()
    const [track] = await scanLocalDirectory(dir(file('A')))
    store.setTracks([track, { ...track, meta: { a: 1 }, coverUrl: 'data:image/png;base64,AA==' }])
    const plain = await withCoverDataUrls(store.tracks)
    expect(structuredClone(plain)).toEqual(plain)
    expect(plain[1].meta?.a).toBe(1)
  })

  it('同名目录按句柄区分，重选同一目录保留 ID，歌词和单文件可独立恢复', async () => {
    const a = file('A'),
      b = file('B'),
      c = file('C'),
      d = file('D')
    const first = dir(a)
    const again = dir(a)
    first.isSameEntry = async (other) => other === again
    const songs = [...(await scanLocalDirectory(first)), ...(await scanLocalDirectory(dir(b)))]
    expect((await scanLocalDirectory(again))[0].id).toBe(songs[0].id)
    songs.push(...(await scanFiles([await c.getFile(), await d.getFile()], undefined, [c, d])))
    expect(new Set(songs.map((t) => t.id)).size).toBe(4)
    const roots = getRoots(),
      files = getStandaloneFiles()
    expect(roots).toHaveLength(2)
    restoreRoots(roots, structuredClone(getRootKeys()))
    restoreStandaloneFiles(files, structuredClone(getFileKeys()))
    clearFileIndex()
    await restoreAccessIndex(roots, files, songs)
    expect(songs.map((t) => getFileHandle(fileKey(t)))).toEqual([a, b, c, d])
    expect(getFileHandle(fileKey(songs[0]).replace('.mp3', '.lrc'))).toBeDefined()
  })

  it('跳过拒绝授权和失效目录，后续目录仍能恢复', async () => {
    const blocked = dir(file('A')),
      broken = dir(file('B')),
      ok = dir(file('C'))
    const songs = [
      ...(await scanLocalDirectory(blocked)),
      ...(await scanLocalDirectory(broken)),
      ...(await scanLocalDirectory(ok)),
    ]
    clearFileIndex()
    blocked.queryPermission = async () => 'denied'
    blocked.requestPermission = async () => 'denied'
    const read = vi.spyOn(blocked, 'values')
    broken.values = () => {
      throw new Error('missing')
    }
    const result = await restoreAccessIndex(getRoots(), [], songs)
    expect(read).not.toHaveBeenCalled()
    expect(result.denied).toBe(2)
    expect(getFileHandle(fileKey(songs[2]))).toBeDefined()
    expect(getFileHandle(fileKey(songs[1]))).toBeUndefined()
  })

  it('旧快照有多个同名候选时不自动改绑', async () => {
    const [sample] = await scanLocalDirectory(dir(file('test')))
    const track = { ...sample, id: 'local:same.mp3' }
    const roots = [dir(file('A')), dir(file('B'))]
    restoreRoots(roots)
    const result = await restoreAccessIndex(roots, [], [track])
    expect(result.ambiguous).toBeGreaterThan(0)
    expect(getFileHandle('same.mp3')).toBeUndefined()
    const [a] = await scanLocalDirectory(roots[0])
    const [b] = await scanLocalDirectory(roots[1])
    expect(a.id).not.toBe(b.id)
    expect(getFileHandle('same.mp3')).toBeUndefined()
  })

  it('旧版记录唯一匹配时保留收藏和歌单中的 ID', async () => {
    const [sample] = await scanLocalDirectory(dir(file('test')))
    const track = { ...sample, id: 'local:same.mp3' }
    const roots = [dir(file('A'))]
    restoreRoots(roots)
    await restoreAccessIndex(roots, [], [track])
    expect((await scanLocalDirectory(roots[0]))[0].id).toBe(track.id)
  })
})
