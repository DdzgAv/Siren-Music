import { getSource } from '@/core/source/registry'
import type { Track } from '@/core/source/types'
import { getFileHandle } from '@/sources/local/file-index'
import { fileKey } from '@/sources/local/origins'

export async function readTrackLyrics(track: Track) {
  if (track.sourceId === 'local') {
    const base = fileKey(track).replace(/\.[^./\\]+$/, '')
    for (const extension of ['.lrc', '.LRC']) {
      const handle = getFileHandle(base + extension)
      if (!handle) continue
      try {
        return await (await handle.getFile()).text()
      } catch {
        // 继续尝试另一种大小写。
      }
    }
  }
  return getSource(track.sourceId)
    ?.getLyrics?.(track)
    .catch(() => null)
}
