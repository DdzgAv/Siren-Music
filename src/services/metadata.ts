import { parseBlob, type IAudioMetadata } from 'music-metadata'

export interface ParsedMetadata {
  title?: string
  artist?: string
  album?: string
  duration: number
  coverUrl?: string
  sampleRate?: number
  bitrate?: number
  bitsPerSample?: number
}

function clean(value?: string | null): string | undefined {
  const text = value?.trim()
  return text ? text : undefined
}

function coverUrlFrom(meta: IAudioMetadata): string | undefined {
  const picture = meta.common.picture?.[0]
  if (!picture) return undefined
  const blob = new Blob([new Uint8Array(picture.data)], { type: picture.format })
  return URL.createObjectURL(blob)
}

/**
 * 解析单个音频文件的标签与封面。
 * 失败时返回最小信息，不抛错（单文件失败不应影响整批扫描）。
 */
export async function parseTrackMetadata(file: File): Promise<ParsedMetadata> {
  try {
    const meta = await parseBlob(file, { duration: true })
    const artists = meta.common.artists?.filter(Boolean).join(' / ')
    return {
      title: clean(meta.common.title),
      artist: clean(meta.common.artist ?? artists),
      album: clean(meta.common.album),
      duration: meta.format.duration ?? 0,
      coverUrl: coverUrlFrom(meta),
      sampleRate: meta.format.sampleRate,
      bitrate: meta.format.bitrate,
      bitsPerSample: meta.format.bitsPerSample,
    }
  } catch {
    return { duration: 0 }
  }
}
