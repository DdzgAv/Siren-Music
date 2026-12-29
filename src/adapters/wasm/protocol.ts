import type { ParsedMetadata } from '@/services/metadata'

export const WINDOW_SIZE = 16 * 1024
export const READ_LIMIT = 32
export const WORKER_LIMIT = 4

export type RangeMetadata = Omit<ParsedMetadata, 'coverUrl'> & {
  image?: [number, number, string]
}
export type Request = { module?: WebAssembly.Module; file: File }
export type Reply = { result: RangeMetadata | null } | { failed: true }

export function materialize(file: File, meta: RangeMetadata): ParsedMetadata {
  const { duration, bitrate, sampleRate, bitsPerSample, image } = meta
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !sampleRate ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0 ||
    !bitrate ||
    !Number.isFinite(bitrate) ||
    bitrate <= 0 ||
    (bitsPerSample !== undefined && (!Number.isInteger(bitsPerSample) || bitsPerSample <= 0))
  )
    throw Error('无效音频参数')
  const result: ParsedMetadata = {
    duration,
    bitrate,
    sampleRate,
    bitsPerSample,
    title: meta.title?.trim() || undefined,
    artist: meta.artist?.trim() || undefined,
    album: meta.album?.trim() || undefined,
  }
  if (image) {
    const [start, end, mime] = image
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end <= start ||
      end > file.size ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(mime)
    )
      throw Error('无效封面')
    result.coverUrl = URL.createObjectURL(file.slice(start, end, mime))
  }
  return result
}
