import type { Track } from '@/core/source/types'
import { parseTrackMetadata } from '@/services/metadata'

const THUMB_SIZE = 320
const thumbnailCache = new Map<string, string>()

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('cover load failed'))
    image.src = url
  })
}

/**
 * 把封面裁成方形缩略图并转成 data URL，便于存进 IndexedDB 快照。
 * 320px 足够播放页显示，体积远小于原图。
 */
export async function makeCoverDataUrl(url: string): Promise<string | undefined> {
  if (url.startsWith('data:')) return url
  if (!url.startsWith('blob:')) return undefined

  const cached = thumbnailCache.get(url)
  if (cached) return cached

  try {
    const image = await loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = THUMB_SIZE
    canvas.height = THUMB_SIZE
    const context = canvas.getContext('2d')
    if (!context) return undefined

    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, THUMB_SIZE, THUMB_SIZE)

    const scale = Math.max(THUMB_SIZE / image.width, THUMB_SIZE / image.height)
    const width = image.width * scale
    const height = image.height * scale
    context.drawImage(image, (THUMB_SIZE - width) / 2, (THUMB_SIZE - height) / 2, width, height)

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82)
    thumbnailCache.set(url, dataUrl)
    return dataUrl
  } catch {
    return undefined
  }
}

/**
 * 保存快照前把 blob 封面换成 data URL，刷新后封面不会失效。
 */
export async function withCoverDataUrls(tracks: Track[]): Promise<Track[]> {
  const result: Track[] = []
  const concurrency = 4

  for (let start = 0; start < tracks.length; start += concurrency) {
    const slice = tracks.slice(start, start + concurrency)
    const converted = await Promise.all(
      slice.map(async (track) => {
        // Pinia 的曲目和嵌套 meta 都可能是 Proxy，IndexedDB 只能克隆普通数据。
        const plain = { ...track }
        if (track.meta) plain.meta = { ...track.meta }
        if (track.coverUrl?.startsWith('blob:')) {
          plain.coverUrl = await makeCoverDataUrl(track.coverUrl)
        }
        return plain
      }),
    )
    result.push(...converted)
  }

  return result
}

/**
 * 旧快照没有封面时，从本地文件重新读取一次封面。
 */
export async function extractCoverDataUrl(file: File): Promise<string | undefined> {
  const metadata = await parseTrackMetadata(file)
  if (!metadata.coverUrl) return undefined

  const dataUrl = await makeCoverDataUrl(metadata.coverUrl)
  URL.revokeObjectURL(metadata.coverUrl)
  return dataUrl
}
