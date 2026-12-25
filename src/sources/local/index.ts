import type { MusicSource, StreamHandle, Track } from '@/core/source/types'
import { getExtension } from './audio-file'
import { fileKey } from './origins'
import { getFileHandle } from './file-index'

const MIME_BY_FORMAT: Record<string, string> = {
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
}

export const localSource: MusicSource = {
  id: 'local',
  name: '本地音乐',
  capabilities: {
    search: false,
    stream: true,
    cover: true,
    persistent: true,
  },

  async init() {
    // M2 的目录句柄恢复留到 IndexedDB 持久化时再接
  },

  async list(): Promise<Track[]> {
    return []
  },

  async getTrack() {
    return undefined
  },

  async getStream(track: Track): Promise<StreamHandle> {
    const handle = getFileHandle(fileKey(track))
    if (!handle) {
      throw new Error('文件句柄已失效，请重新导入文件夹')
    }

    const file = await handle.getFile()
    const url = URL.createObjectURL(file)
    const format = getExtension(track.nativeId)

    return {
      url,
      mimeType: MIME_BY_FORMAT[format] ?? file.type ?? 'audio/mpeg',
      revoke: () => URL.revokeObjectURL(url),
    }
  },
}
