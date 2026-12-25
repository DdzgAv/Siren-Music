import type { Track } from '@/core/source/types'
import { getRootKeys, getRoots } from '@/sources/local/roots'
import { getFileKeys, getStandaloneFiles } from '@/sources/local/standalone'
import { withCoverDataUrls } from './cover-cache'
import { saveLibrarySnapshot } from './library-db'

let previous = Promise.resolve()

export function persistLibraryChanges(tracks: Track[]): Promise<void> {
  const current = tracks.slice()
  const origins = {
    roots: getRoots(),
    rootKeys: getRootKeys(),
    files: getStandaloneFiles(),
    fileKeys: getFileKeys(),
  }
  // 转换缩略图耗时不定，必须按用户操作顺序落盘，避免旧快照覆盖最新删除。
  const write = previous.then(async () => {
    await saveLibrarySnapshot({
      ...origins,
      tracks: await withCoverDataUrls(current),
      savedAt: Date.now(),
    })
  })
  previous = write.catch(() => {})
  return write
}
