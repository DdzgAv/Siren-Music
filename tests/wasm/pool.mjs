import { byteBudget, RANGE_MAX } from './budget.mjs'
import { parseTrackMetadata } from '../../src/services/metadata.ts'
const now = () => performance.now()
function request(worker, message) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => fail('Worker 超时'), 10000)
    function fail(reason) {
      clearTimeout(timeout)
      worker.terminate()
      reject(Error(reason))
    }
    worker.onerror = () => fail('Worker 异常')
    worker.onmessageerror = () => fail('消息异常')
    worker.onmessage = ({ data }) => {
      clearTimeout(timeout)
      if (data.error) reject(Error(data.error))
      else resolve(data)
    }
    worker.postMessage(message)
  })
}

export function pool(mode, code, binary, limitMiB = 32) {
  const workers = [],
    idle = []
  const capacity = mode === 'E' ? 4 * RANGE_MAX : 96 * 2 ** 20
  const budget = byteBudget(capacity)
  let crash = false
  const start = async () => {
    if (mode === 'A') return
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
    try {
      const module = mode === 'C' || mode === 'E' ? await WebAssembly.compile(binary) : undefined
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          const w = new Worker(url)
          workers.push(w)
          await request(w, { module })
          idle.push(w)
        }),
      )
    } catch {
      close()
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  function close() {
    workers.forEach((w) => w.terminate())
    idle.length = 0
    workers.length = 0
  }
  async function parse(file, stats) {
    const begin = now()
    const large = (mode === 'C' || mode === 'D') && file.size > limitMiB * 1024 * 1024
    const size = mode === 'E' ? Math.min(RANGE_MAX, file.size) : file.size
    const eligible = mode !== 'A' && !large && size <= capacity
    const token = eligible ? await budget.acquire(size) : null
    if (token) {
      stats.reserved = Math.max(stats.reserved ?? 0, token.reserved)
      stats.budget = capacity
    }
    try {
      const worker = token ? idle.pop() : undefined
      if (worker) {
        try {
          const pending = request(worker, { file, crash })
          crash = false
          const result = await pending
          if (result.unsupported) {
            stats.fallback++
            return parseTrackMetadata(file)
          }
          const { meta, read, elapsed, wasmBytes } = result
          if (meta.image) {
            const [a, b, type] = meta.image
            if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b > file.size || a >= b)
              throw Error('封面范围错误')
            meta.coverUrl = URL.createObjectURL(file.slice(a, b, type))
            delete meta.image
          } else if (meta.picture) {
            const { buffer, type } = meta.picture
            meta.coverUrl = URL.createObjectURL(new Blob([buffer], { type }))
            delete meta.picture
          }
          stats.bytes = (stats.bytes ?? 0) + result.loaded
          stats.calls = (stats.calls ?? 0) + result.calls
          stats.read += read
          stats.service += elapsed
          stats.bridge += now() - begin - elapsed
          stats.wasmBytes = Math.max(stats.wasmBytes, wasmBytes ?? 0)
          return meta
        } catch {
          // 不重用发生异常的实例。
          worker.terminate()
          const i = workers.indexOf(worker)
          if (i >= 0) workers.splice(i, 1)
        } finally {
          if (workers.includes(worker)) idle.push(worker)
        }
      }
      if (mode !== 'A') stats.fallback++
      const meta = await parseTrackMetadata(file)
      stats.service += now() - begin
      return meta
    } finally {
      token?.release()
    }
  }
  return {
    start,
    close,
    parse,
    failNext: () => {
      crash = true
    },
    count: () => idle.length,
  }
}
