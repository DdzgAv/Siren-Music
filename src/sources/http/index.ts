import type { Artist, MusicSource, StreamHandle, Track } from '@/core/source/types'

async function request<T>(
  path: string,
  params: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<T> {
  const url = new URL(path, window.location.origin)
  for (const [key, value] of Object.entries(params)) {
    if (value !== '') url.searchParams.set(key, value)
  }

  const response = await fetch(url, { signal, headers: { accept: 'application/json' } })
  const data = await response.json().catch(() => null)
  if (!data || typeof data !== 'object') throw new Error('在线服务返回的数据格式异常')

  if (!response.ok) {
    throw new Error(data.message || `请求失败（${response.status}）`)
  }
  return data as T
}

async function fetchSearchPage(
  query: string,
  page = 1,
): Promise<{ tracks: Track[]; total: number }> {
  const data = await request<{ tracks: Track[]; total?: number }>('/api/search', {
    q: query,
    limit: '50',
    page: String(page),
  })
  return { tracks: data.tracks, total: data.total ?? data.tracks.length }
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
    return (await fetchSearchPage(query, 1)).tracks
  },

  async searchPage(query: string, page = 1): Promise<{ tracks: Track[]; total: number }> {
    return fetchSearchPage(query, page)
  },

  async searchArtists(query: string): Promise<Artist[]> {
    const data = await request<{ artists: Artist[] }>('/api/search/artist', { q: query })
    return data.artists
  },

  async getArtistSongs(artistId: string): Promise<Track[]> {
    const data = await request<{ tracks: Track[] }>(
      `/api/artist/${encodeURIComponent(artistId)}/songs`,
      { limit: '50' },
    )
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

  async getStream(track: Track, signal?: AbortSignal): Promise<StreamHandle> {
    const albumAudioId = String(track.meta?.albumAudioId ?? '')
    const data = await request<{ url: string }>(
      `/api/track/${encodeURIComponent(track.id)}/url`,
      {
        albumAudioId,
        quality: '128',
      },
      signal,
    )
    if (typeof data.url !== 'string' || !data.url.trim()) throw new Error('未取得可用播放地址')
    return { url: data.url, mimeType: 'audio/mpeg' }
  },
}
