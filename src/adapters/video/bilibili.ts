import type {
  BilibiliVideo,
  BilibiliTrack,
  BilibiliAccountAction,
  BilibiliAccountResponse,
} from '@/types/video'

export function videoLink(input: string): string {
  const value = input.trim()
  const match = value.match(/https?:\/\/[^\s，。】]+/i)
  return match?.[0] ?? value
}

export async function resolveBilibili(input: string, signal: AbortSignal): Promise<BilibiliVideo> {
  const query = new URLSearchParams({ link: videoLink(input) })
  const response = await fetch('/api/video/bilibili?' + query, { signal })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.cid || !(data.duration > 0)) {
    throw new Error(data?.message || '解析失败，请检查视频链接和本地网关')
  }
  return data
}

const base = '/api/video/bilibili/'
const headers = { 'X-WMP-Video': '1', 'Content-Type': 'application/json' }

export async function bilibiliAccount(
  action: BilibiliAccountAction,
  signal: AbortSignal,
  remember = false,
) {
  const query = action === 'poll' && remember ? '?remember=true' : ''
  const response = await fetch(base + action + query, {
    method: action === 'session' ? 'GET' : 'POST',
    headers,
    signal,
  })
  const data: BilibiliAccountResponse | null = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.message || 'B 站登录服务不可用')
  return data
}

export async function downloadBilibili(
  video: BilibiliVideo,
  signal: AbortSignal,
  progress: (percent: number, track: BilibiliTrack) => void,
  quality?: number,
): Promise<File> {
  const response = await fetch(base + 'file', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({ id: video.id, cid: video.cid, quality }),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(data?.message || '视频下载失败，请重新解析')
  }
  const total = Number(response.headers.get('content-length'))
  const width = Number(response.headers.get('x-video-width'))
  const height = Number(response.headers.get('x-video-height'))
  const track = {
    width,
    height,
    quality: Number(response.headers.get('x-video-quality')),
    options: response.headers.get('x-video-options')?.split(',').map(Number) ?? [],
  }
  if (
    !response.body ||
    !track.quality ||
    !total ||
    !width ||
    !height ||
    !response.headers.get('content-type')?.startsWith('video/mp4')
  ) {
    throw new Error('无效的视频文件')
  }
  const reader = response.body.getReader()
  let size = 0
  const parts: BlobPart[] = []
  progress(0, track)
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      signal.throwIfAborted()
      size += value.byteLength
      parts.push(value as Uint8Array<ArrayBuffer>)
      progress(Math.floor((size * 100) / total), track)
    }
  } finally {
    reader.releaseLock()
  }
  if (size !== total) throw new Error('视频下载不完整，请重新解析')
  return new File(parts, video.id + '-P' + video.page + '.mp4', { type: 'video/mp4' })
}
