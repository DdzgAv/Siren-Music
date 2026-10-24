import type { MusicSource, Track } from '@/core/source/types'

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
    // M2：恢复上次选择的目录句柄（IndexedDB）
  },

  async list(): Promise<Track[]> {
    // M2：扫描本地目录
    return []
  },

  async getTrack() {
    return undefined
  },

  async getStream(): Promise<never> {
    throw new Error('本地音源播放将在 M2/M3 实现')
  },
}
