import { parseTrackMetadata, type ParsedMetadata } from '@/services/metadata'
import { materialize, WORKER_LIMIT, type Reply, type Request } from './protocol'

const KEY = 'siren.experimental.wasmMetadata'
const TIMEOUT = 5000
// 允许未打包可选产物的源码树照常构建和播放。
const assets = import.meta.glob<string>('./metadata.wasm', {
  eager: true,
  query: '?url',
  import: 'default',
})

function enabled() {
  try {
    const preference = localStorage.getItem(KEY)
    return (
      (preference === null || preference === '1') &&
      typeof Worker !== 'undefined' &&
      typeof WebAssembly !== 'undefined' &&
      Boolean(assets['./metadata.wasm'])
    )
  } catch {
    return false
  }
}

interface Slot {
  worker: Worker
  initialized: boolean
  cancel?: () => void
}

function request(slot: Slot, file: File, module: WebAssembly.Module) {
  return new Promise<Reply>((resolve, reject) => {
    const fail = () => reject(Error('解析线程不可用'))
    slot.cancel = fail
    slot.worker.onerror = fail
    slot.worker.onmessageerror = fail
    slot.worker.onmessage = ({ data }: MessageEvent<Reply>) => resolve(data)
    const message: Request = { file, module: slot.initialized ? undefined : module }
    slot.worker.postMessage(message)
    slot.initialized = true
  })
}

async function load(controller: AbortController) {
  const response = await fetch(assets['./metadata.wasm'], { signal: controller.signal })
  if (!response.ok) throw Error('解析模块不可用')
  return WebAssembly.compile(await response.arrayBuffer())
}

export function createMetadataSession(signal?: AbortSignal) {
  const slots = new Set<Slot>()
  const control = new AbortController()
  let compiled: Promise<WebAssembly.Module> | undefined
  let active = enabled()
  let closed = false

  function disable() {
    active = false
    control.abort()
    for (const slot of slots) {
      slot.cancel?.()
      slot.worker.terminate()
    }
    slots.clear()
  }
  function close() {
    if (closed) return
    closed = true
    signal?.removeEventListener('abort', close)
    disable()
  }
  if (signal?.aborted) close()
  else signal?.addEventListener('abort', close, { once: true })

  async function parse(file: File): Promise<ParsedMetadata> {
    if (closed) throw new DOMException('扫描已取消', 'AbortError')
    if (active && file.size <= 0x7fffffff) {
      const timer = setTimeout(disable, TIMEOUT)
      try {
        const module = await (compiled ??= load(control))
        if (active) {
          let slot = [...slots].find((entry) => !entry.cancel)
          // 每槽独占一个 16 KiB 窗口和最多 512 KiB 的请求额度。
          if (!slot && slots.size < WORKER_LIMIT) {
            slot = {
              worker: new Worker(new URL('../../workers/metadata.worker.ts', import.meta.url), {
                type: 'module',
              }),
              initialized: false,
            }
            slots.add(slot)
          }
          if (slot) {
            const reply = await request(slot, file, module)
            slot.cancel = undefined
            if ('failed' in reply) disable()
            else if (!closed && reply.result) return materialize(file, reply.result)
          }
        }
      } catch {
        disable()
      } finally {
        clearTimeout(timer)
      }
    }
    if (closed) throw new DOMException('扫描已取消', 'AbortError')
    return parseTrackMetadata(file)
  }
  return { parse, close }
}
