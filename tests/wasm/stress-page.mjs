import { scanLocalDirectory } from '../../src/sources/local/scanner.ts'
import { restoreRoots } from '../../src/sources/local/roots.ts'
import { pool } from './pool.mjs'
let expectedWorkers, session, root, tracks, stats, observer
const tasks = []
const now = () => performance.now()
globalThis.route = (file) => session.parse(file, stats)
globalThis.prepare = (mode, limit) => {
  expectedWorkers = mode === 'A' ? 0 : 4
  const files = Array.from(document.querySelector('input').files)
  root = {
    name: 'stress',
    kind: 'directory',
    async *values() {
      for (const file of files) yield { kind: 'file', name: file.name, getFile: async () => file }
    },
  }
  restoreRoots([root], ['/stress/'])
  session = pool(mode, globalThis.workerCode, globalThis.binary, limit)
  if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) throw Error('未支持长任务')
  observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()))
  observer.observe({ type: 'longtask' })
  return files.map((f) => f.size)
}
globalThis.scan = async (cold, digest) => {
  if (tracks) for (const track of tracks) if (track.coverUrl) URL.revokeObjectURL(track.coverUrl)
  stats = { service: 0, bridge: 0, read: 0, fallback: 0, wasmBytes: 0 }
  const start = now()
  if (cold) await session.start()
  const ready = now()
  tracks = await scanLocalDirectory(root)
  const parsed = now()
  if (digest) {
    let verified = 0
    for (const track of tracks) {
      if (!track.coverUrl) throw Error('封面缺失')
      const blob = await (await fetch(track.coverUrl)).blob()
      const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
      if (blob.type !== 'image/jpeg' || new Uint8Array(hash).toHex() !== digest)
        throw Error('封面内容不符')
      verified++
    }
    stats.verified = verified
    stats.parseMs = parsed - start
  }
  const end = now()
  if (session.count() !== expectedWorkers) throw Error('Worker 意外失效')
  return {
    start,
    end,
    init: ready - start,
    total: end - start,
    scan: end - ready,
    count: tracks.length,
    ...stats,
  }
}
globalThis.results = async () => {
  tasks.push(...observer.takeRecords())
  observer.disconnect()
  const rows = []
  for (const track of tracks) {
    const { meta, ...fields } = track
    delete fields.coverUrl
    if (track.coverUrl) {
      let blob
      try {
        blob = await (await fetch(track.coverUrl)).blob()
      } catch {
        fields.fetchRetry = true
        await new Promise((resolve) => setTimeout(resolve, 250))
        try {
          blob = await (await fetch(track.coverUrl)).blob()
        } catch {
          fields.fetchFailed = true
        }
      }
      URL.revokeObjectURL(track.coverUrl)
      if (blob) {
        const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
        fields.cover = new Uint8Array(digest).toHex()
        fields.mime = blob.type
      }
    }
    rows.push({ ...fields, ...meta })
  }
  session.close()
  return { rows, tasks: tasks.map((t) => [t.startTime, t.duration]) }
}
