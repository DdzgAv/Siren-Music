import type { MusicSource, StreamHandle, Track } from '@/core/source/types'

async function request<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(path, window.location.origin)
  for (const [key, value] of Object.entries(params)) {
    if (value !== '') url.searchParams.set(key, value)
  }

  const response = await fetch(url, { headers: { accept: 'application/json' } })
  const data = (await response.json().catch(() => ({}))) as { message?: string }

  if (!response.ok) {
    throw new Error(data.message || `请求失败（${response.status}）`)
  }
  return data as T
}

/**
 * 在线音源：前端只认 BFF 的 /api，不关心上游是酷狗还是别的。
 */
export const kugouSource: MusicSource = {
  id: 'kugou',
  name: '酷狗音乐',
  capabilities: {
    search: true,
    stream: true,
    cover: true,
    persistent: false,
  },

  async init() {
    // 由页面在需要时探测 /api/health
  },

  async list(): Promise<Track[]> {
    return []
  },

  async getTrack() {
    return undefined
  },

  async search(query: string): Promise<Track[]> {
    const data = await request<{ tracks: Track[] }>('/api/search', {
      q: query,
      limit: '30',
    })
    return data.tracks
  },

  async getLyrics(track: Track): Promise<string | null> {
    try {
      const data = await request<{ lyric?: string }>(
        `/api/track/${encodeURIComponent(track.id)}/lyric`,
        {
          albumAudioId: String(track.meta?.albumAudioId ?? ''),
          duration: String(Math.round(track.duration * 1000)),
          keyword: track.title,
        },
      )
      return data.lyric || null
    } catch {
      return null
    }
  },

  async getStream(track: Track): Promise<StreamHandle> {
    const albumAudioId = String(track.meta?.albumAudioId ?? '')
    const data = await request<{ url: string }>(`/api/track/${encodeURIComponent(track.id)}/url`, {
      albumAudioId,
      quality: '128',
    })
    return { url: data.url, mimeType: 'audio/mpeg' }
  },
}
