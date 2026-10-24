import { afterEach, describe, expect, it, vi } from 'vitest'
import { kugouSource } from '@/sources/http'

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('kugou http source', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('searches through the BFF', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        tracks: [{ id: 'abc', sourceId: 'kugou', nativeId: 'abc', title: '歌' }],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const tracks = await kugouSource.search?.('周杰伦')
    expect(tracks).toHaveLength(1)
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/search')
  })

  it('requests a stream url with albumAudioId', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ url: 'https://cdn/song.mp3' }))
    vi.stubGlobal('fetch', fetchMock)

    const stream = await kugouSource.getStream({
      id: 'hash',
      sourceId: 'kugou',
      nativeId: 'hash',
      title: '歌',
      artist: '人',
      album: '专辑',
      duration: 10,
      format: 'mp3',
      meta: { albumAudioId: 123 },
    })

    expect(stream.url).toBe('https://cdn/song.mp3')
    const called = String(fetchMock.mock.calls[0]?.[0])
    expect(called).toContain('/api/track/hash/url')
    expect(called).toContain('albumAudioId=123')
  })

  it('surfaces BFF error messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ message: '需要登录酷狗账号' }, 401)),
    )

    await expect(kugouSource.search?.('x')).rejects.toThrow('需要登录酷狗账号')
  })
})
