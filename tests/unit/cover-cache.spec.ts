import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import type { Track } from '@/core/source/types'
import { makeCoverDataUrl, withCoverDataUrls } from '@/services/cover-cache'

const release = vi.fn()
const issue = vi.fn()
const encode = vi.fn()
const fetched = vi.fn()
const content = new Map<string, string>()
let serial = 0
let failed = false
let active = 0
let peak = 0

function url(value: string) {
  const name = 'blob:fake-' + serial++
  content.set(name, value)
  return name
}
class TestImage {
  width = 600
  height = 600
  value = ''
  onload?: () => void
  set src(name: string) {
    this.value = content.get(name) ?? name
    active++
    peak = Math.max(peak, active)
    queueMicrotask(() => this.onload?.())
  }
  removeAttribute() {
    active--
  }
}

beforeEach(() => {
  failed = false
  peak = active = 0
  issue.mockImplementation((blob: { value: string }) => url(blob.value))
  fetched.mockImplementation(async (name: string) => {
    const value = content.get(name) ?? name
    const buffer = new TextEncoder().encode(value)
    return {
      ok: true,
      blob: async () => ({
        type: 'image/jpeg',
        value,
        size: buffer.byteLength,
        arrayBuffer: async () => buffer.buffer,
      }),
    }
  })
  vi.stubGlobal('crypto', webcrypto)
  vi.stubGlobal('Image', TestImage)
  vi.stubGlobal('URL', { createObjectURL: issue, revokeObjectURL: release })
  vi.stubGlobal('fetch', fetched)
  const pixels = new WeakMap<HTMLCanvasElement, string>()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return {
      fillRect: () => {},
      clearRect: () => {},
      drawImage: (image: TestImage) => pixels.set(this, image.value),
    } as unknown as CanvasRenderingContext2D
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
    this: HTMLCanvasElement,
    type,
    quality,
  ) {
    encode(this.width, this.height, type, quality)
    if (failed) throw Error('编码失败')
    return 'data:image/jpeg;base64,' + btoa(pixels.get(this) ?? '')
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  content.clear()
})

it('在并发和刷新之间复用相同内容，区分不同内容', async () => {
  const [first, second] = await Promise.all([
    makeCoverDataUrl(url('album')),
    makeCoverDataUrl(url('album')),
  ])
  expect(first).toMatch(/^data:image\/jpeg;base64,/)
  expect(second).toBe(first)
  expect(await makeCoverDataUrl(url('album'))).toBe(first)
  expect(await makeCoverDataUrl(url('other'))).not.toBe(first)
  expect(encode).toHaveBeenCalledTimes(2)
  expect(encode).toHaveBeenCalledWith(320, 320, 'image/jpeg', 0.82)
  expect(release).toHaveBeenCalledTimes(2)
  expect(active).toBe(0)
})
it('编码失败后释放临时地址，下次可重试，播放器原地址不被释放', async () => {
  const original = url('retry')
  failed = true
  expect(await makeCoverDataUrl(original)).toBeUndefined()
  expect(release).toHaveBeenCalledTimes(1)
  expect(release).not.toHaveBeenCalledWith(original)
  failed = false
  expect(await makeCoverDataUrl(original)).toBeDefined()
  expect(encode).toHaveBeenCalledTimes(2)
  expect(active).toBe(0)
})
it('持久化限制并行解码，保持曲目顺序，原对象不变', async () => {
  const source = Array.from(
    { length: 10 },
    (_, i) => ({ id: String(i), coverUrl: url('group-' + i) }) as Track,
  )
  const result = await withCoverDataUrls(source)
  expect(result.map((t) => t.id)).toEqual(source.map((t) => t.id))
  expect(result.every((t) => t.coverUrl?.startsWith('data:'))).toBe(true)
  expect(source.every((t) => t.coverUrl?.startsWith('blob:'))).toBe(true)
  expect(peak).toBeLessThanOrEqual(2)
  expect(active).toBe(0)
})
it('不请求远端，保留历史数据，Blob 取流受限时可以加载原图', async () => {
  expect(await makeCoverDataUrl('https://example.invalid/art')).toBeUndefined()
  expect(await makeCoverDataUrl('data:image/jpeg;base64,YQ==')).toBe('data:image/jpeg;base64,YQ==')
  expect(fetched).not.toHaveBeenCalled()
  fetched.mockRejectedValueOnce(Error('blocked'))
  expect(await makeCoverDataUrl(url('fallback'))).toBeDefined()
  expect(issue).not.toHaveBeenCalled()
})
it('超过缓存条数上限后淘汰旧图，最近访问项仍可复用', async () => {
  for (let i = 0; i <= 512; i++) await makeCoverDataUrl(url('evict-' + i))
  const before = encode.mock.calls.length
  await makeCoverDataUrl(url('evict-512'))
  expect(encode).toHaveBeenCalledTimes(before)
  await makeCoverDataUrl(url('evict-0'))
  expect(encode).toHaveBeenCalledTimes(before + 1)
})
