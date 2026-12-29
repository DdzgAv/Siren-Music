import type { Track } from '@/core/source/types'
import { parseTrackMetadata } from '@/services/metadata'

const THUMB_SIZE = 320
const MAX_CHARS = 16 * 1024 * 1024
const MAX_ENTRIES = 512
const MAX_HASH_BYTES = 8 * 1024 * 1024
const thumbnails = new Map<string, string>()
const pending = new Map<string, Promise<string>>()
let characters = 0

// blob URL 每次重扫都会变化，缓存只保存有界的内容指纹和缩略图。
function remember(key: string, value: string) {
  if (value.length > MAX_CHARS) return
  while (thumbnails.size >= MAX_ENTRIES || characters + value.length > MAX_CHARS) {
    const first = thumbnails.entries().next().value
    if (!first) break
    characters -= first[1].length
    thumbnails.delete(first[0])
  }
  thumbnails.set(key, value)
  characters += value.length
}

async function fingerprint(blob: Blob) {
  if (blob.size > MAX_HASH_BYTES || !globalThis.crypto?.subtle) return
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return (
    blob.type +
    ':' +
    Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
  )
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('封面解码失败'))
    image.src = url
  })
}

// 画布仅在同步裁切与编码期间使用，复用单个画布，避免每首都新建画布。
let canvas: HTMLCanvasElement | undefined
function encode(image: HTMLImageElement) {
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.width = canvas.height = THUMB_SIZE
  }
  const context = canvas.getContext('2d')
  if (!context) throw Error('无法创建画布')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, THUMB_SIZE, THUMB_SIZE)
  const scale = Math.max(THUMB_SIZE / image.width, THUMB_SIZE / image.height)
  const width = image.width * scale
  const height = image.height * scale
  try {
    context.drawImage(image, (THUMB_SIZE - width) / 2, (THUMB_SIZE - height) / 2, width, height)
    const data = canvas.toDataURL('image/jpeg', 0.82)
    if (!data.startsWith('data:image/jpeg')) throw Error('缩略图编码失败')
    return data
  } finally {
    context.clearRect(0, 0, THUMB_SIZE, THUMB_SIZE)
  }
}

async function thumbnail(url: string, blob?: Blob) {
  // 使用与原版一致的 HTMLImageElement 色彩转换。临时地址与播放器封面地址独立释放。
  const temporary = blob ? URL.createObjectURL(blob) : undefined
  let image: HTMLImageElement | undefined
  try {
    image = await loadImage(temporary ?? url)
    return encode(image)
  } finally {
    image?.removeAttribute('src')
    if (temporary) URL.revokeObjectURL(temporary)
  }
}

export async function makeCoverDataUrl(url: string): Promise<string | undefined> {
  if (url.startsWith('data:')) return url
  if (!url.startsWith('blob:')) return undefined
  try {
    // 本地 Blob 不可 fetch 时（例如 CSP 限制）保留原有 Image 解码路径。
    let blob: Blob | undefined
    let key: string | undefined
    try {
      const response = await fetch(url)
      if (response.ok) {
        blob = await response.blob()
        key = await fingerprint(blob)
      }
    } catch {
      /* 对未能计算指纹的封面跳过缓存。 */
    }
    if (!key) return await thumbnail(url, blob)
    const cached = thumbnails.get(key)
    if (cached) {
      thumbnails.delete(key)
      thumbnails.set(key, cached)
      return cached
    }
    const outstanding = pending.get(key)
    if (outstanding) return await outstanding
    const job = thumbnail(url, blob)
    pending.set(key, job)
    try {
      const value = await job
      remember(key, value)
      return value
    } finally {
      pending.delete(key)
    }
  } catch {
    return undefined
  }
}

export async function withCoverDataUrls(tracks: Track[]): Promise<Track[]> {
  const result: Track[] = []
  // 同一批量写入只保留两份正在解码的原图，避免并发大图占用过多显存。
  let lastYield = performance.now()
  for (let start = 0; start < tracks.length; start += 2) {
    const converted = await Promise.all(
      tracks.slice(start, start + 2).map(async (track) => {
        const plain = { ...track }
        if (track.meta) plain.meta = { ...track.meta }
        if (track.coverUrl?.startsWith('blob:'))
          plain.coverUrl = await makeCoverDataUrl(track.coverUrl)
        return plain
      }),
    )
    result.push(...converted)
    // 无图片或命中缓存的批次也需要让出主线程。
    if (performance.now() - lastYield > 8) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      lastYield = performance.now()
    }
  }
  return result
}

export async function extractCoverDataUrl(file: File): Promise<string | undefined> {
  const metadata = await parseTrackMetadata(file)
  if (!metadata.coverUrl) return undefined
  try {
    return await makeCoverDataUrl(metadata.coverUrl)
  } finally {
    URL.revokeObjectURL(metadata.coverUrl)
  }
}
