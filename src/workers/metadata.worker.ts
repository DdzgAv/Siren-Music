import {
  READ_LIMIT,
  WINDOW_SIZE,
  type Request,
  type Reply,
  type RangeMetadata,
} from '../adapters/wasm/protocol'

interface RangeExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory
  parse_ranges: (length: number) => number
  output: () => number
}
// 主工程只包含 DOM 类型，FileReaderSync 仅在独立 Worker 提供。
const { FileReaderSync } = globalThis as unknown as {
  FileReaderSync: new () => { readAsArrayBuffer(blob: Blob): ArrayBuffer }
}
const reader = new FileReaderSync()
const decoder = new TextDecoder('utf-8', { fatal: true })
let wasm: RangeExports
let current: File | undefined
let reads = 0

function readAt(pos: number, ptr: number, n: number) {
  if (
    !current ||
    pos < 0 ||
    n <= 0 ||
    n > WINDOW_SIZE ||
    pos + n > current.size ||
    reads >= READ_LIMIT
  )
    return 0
  reads++
  const bytes = reader.readAsArrayBuffer(current.slice(pos, pos + n))
  if (bytes.byteLength !== n) return 0
  new Uint8Array(wasm.memory.buffer, ptr, n).set(new Uint8Array(bytes))
  return 1
}

function decode(file: File): RangeMetadata | null {
  current = file
  reads = 0
  const len = wasm.parse_ranges(file.size)
  if (!len) return null
  const view = new Uint8Array(wasm.memory.buffer, wasm.output(), len)
  return JSON.parse(decoder.decode(view)) as RangeMetadata
}

globalThis.onmessage = async ({ data: { module, file } }: MessageEvent<Request>) => {
  let reply: Reply
  try {
    if (module) {
      const instance = await WebAssembly.instantiate(module, { env: { read_at: readAt } })
      wasm = instance.exports as RangeExports
    }
    reply = { result: decode(file) }
  } catch {
    reply = { failed: true }
  } finally {
    current = undefined
  }
  globalThis.postMessage(reply)
}
