/* global __RUST__, __BULK__, __RANGES__, FileReaderSync */
import { parseTrackMetadata } from '../../src/services/metadata.ts'
import { RANGE_MAX } from './budget.mjs'
const now = () => performance.now()
let wasm, source, read, loaded, calls
const decoder = new TextDecoder()
const reader = __RANGES__ ? new FileReaderSync() : null

function read_at(pos, ptr, n) {
  if (
    pos < 0 ||
    n <= 0 ||
    n > 16384 ||
    pos + n > source.size ||
    loaded + n > RANGE_MAX ||
    calls >= 32
  )
    return 0
  const start = now()
  const bytes = reader.readAsArrayBuffer(source.slice(pos, pos + n))
  if (bytes.byteLength !== n) return 0
  new Uint8Array(wasm.memory.buffer, ptr, n).set(new Uint8Array(bytes))
  read += now() - start
  loaded += n
  calls++
  return 1
}

function rust(bytes) {
  let len
  if (__RANGES__) {
    if (source.size > 0x7fffffff) return null
    len = wasm.parse_ranges(source.size)
  } else {
    const ptr = wasm.reserve(bytes.length)
    if (!ptr) return null
    new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes)
    len = wasm.parse()
  }
  if (!len) return null
  const result = new Uint8Array(wasm.memory.buffer, wasm.output(), len)
  const end = __RANGES__ ? len : result.indexOf(0)
  const { mime, ...fields } = JSON.parse(decoder.decode(result.subarray(0, end)))
  for (const key of ['title', 'artist', 'album']) fields[key] = fields[key]?.trim() || undefined
  fields.bitsPerSample ??= undefined
  if (result.length > end + 1) fields.coverUrl = { data: result.subarray(end + 1), type: mime }
  return fields
}

// 封面字节已存在文件中时仅回传区间，避免 Worker 持有跨线程 Blob。
function attachImage(meta, bytes) {
  const picture = meta.coverUrl
  delete meta.coverUrl
  if (!picture) return []
  const { data, type } = picture
  if (bytes && data.length) {
    let from = 0
    for (let i = 0; i < 256; i++) {
      const at = bytes.indexOf(data[0], from)
      if (at < 0 || at + data.length > bytes.length) break
      let j = 1
      while (j < data.length && bytes[at + j] === data[j]) j++
      if (j === data.length) {
        meta.image = [at, at + j, type]
        return []
      }
      from = at + 1
    }
  }
  const buffer = new Uint8Array(data).buffer
  meta.picture = { buffer, type }
  return [buffer]
}

globalThis.onmessage = async ({ data: { file, module, crash } }) => {
  try {
    if (crash) throw Error('模拟异常')
    if (!file) {
      if (module) wasm = (await WebAssembly.instantiate(module, { env: { read_at } })).exports
      postMessage({ ready: true })
      return
    }
    source = file
    read = loaded = calls = 0
    const start = now()
    const bytes = __BULK__ ? new Uint8Array(await file.arrayBuffer()) : null
    if (bytes) {
      read = now() - start
      loaded = bytes.length
      calls = 1
    }
    const meta = __RUST__ ? rust(bytes) : await parseTrackMetadata(__BULK__ ? bytes : file)
    if (!meta) {
      postMessage({ unsupported: true })
      return
    }
    const transfer = attachImage(meta, bytes)
    postMessage(
      {
        meta,
        read,
        loaded,
        calls,
        elapsed: now() - start,
        wasmBytes: wasm?.memory.buffer.byteLength,
      },
      transfer,
    )
  } catch (e) {
    postMessage({ error: e.message })
  } finally {
    source = undefined
  }
}
