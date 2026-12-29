import { scanLocalDirectory } from '../../src/sources/local/scanner.ts'
import { restoreRoots } from '../../src/sources/local/roots.ts'
import { pool } from './pool.mjs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const now = () => performance.now()
let client, stats
const empty = () => ({ read: 0, service: 0, bridge: 0, fallback: 0, wasmBytes: 0 })
globalThis.route = (file) => client.parse(file, stats)
async function snapshot(tracks) {
  const rows = []
  for (const t of tracks) {
    let cover
    if (t.coverUrl) {
      try {
        const blob = await (await fetch(t.coverUrl)).blob()
        const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
        cover = blob.type + ':' + new Uint8Array(digest).toHex()
      } finally {
        URL.revokeObjectURL(t.coverUrl)
      }
    }
    const { meta, ...rest } = t
    delete rest.coverUrl
    rows.push({ ...rest, ...meta, cover })
  }
  return rows
}
async function guardedScan(root, signal, onProgress) {
  const tracks = await scanLocalDirectory(root, { signal, onProgress })
  if (!signal.aborted) return tracks
  for (const t of tracks) if (t.coverUrl) URL.revokeObjectURL(t.coverUrl)
  return []
}
globalThis.bench = async (mode, cold) => {
  const { fixture, workerCode, binary } = globalThis
  if (cold) {
    restoreRoots([fixture], ['/benchmark/'])
    client = pool(mode, workerCode, binary)
  }
  stats = empty()
  let progress = 0
  const tasks = []
  if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) throw Error('无法采集长任务')
  const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()))
  observer.observe({ type: 'longtask' })
  await sleep(60)
  const start = now()
  if (cold) await client.start()
  const ready = now()
  const tracks = await scanLocalDirectory(fixture, {
    onProgress: (p) => {
      progress = p.parsed
    },
  })
  const end = now()
  await sleep(80)
  tasks.push(...observer.takeRecords())
  observer.disconnect()
  const longTasks = tasks
    .filter((t) => t.startTime < end && t.startTime + t.duration > start)
    .map((t) => t.duration)
  if (progress !== 1000 || tracks.length !== 1000 || stats.fallback)
    throw Error(JSON.stringify({ progress, count: tracks.length, stats }))
  return {
    mode,
    cold,
    init: ready - start,
    scan: end - ready,
    total: end - start,
    longTasks,
    ...stats,
    rows: await snapshot(tracks),
  }
}
globalThis.edges = async (mode) => {
  const { workerCode, binary, memoryFiles } = globalThis
  stats = empty()
  const abort = new AbortController()
  const cancelled = await guardedScan(globalThis.fixture, abort.signal, () => abort.abort())
  const entry = (file) => ({ name: file.name, kind: 'file', getFile: async () => file })
  function dir(name, items) {
    return {
      kind: 'directory',
      name,
      async *values() {
        yield* items
      },
    }
  }
  const dup = (i) => entry(new File([memoryFiles[i]], 'same.mp3'))
  const root = dir('edges', [
    dir('left', [dup(0)]),
    entry(new File(['bad'], 'bad.flac')),
    dir('right', [dup(3)]),
  ])
  const rows = await snapshot(await scanLocalDirectory(root))
  const corruptFallback = stats.fallback
  if (mode !== 'A' && client.count() !== 4) throw Error('损坏样本耗尽 Worker')
  if (mode === 'C' || mode === 'D') {
    const extra = empty()
    const large = new File(Array(34).fill(new Uint8Array(1024 * 1024)), 'oversize.wav')
    await client.parse(large, extra)
    if (client.count() !== 4 || extra.fallback !== 1) throw Error('大小限制未生效')
  }
  client.close()
  if (mode !== 'A') {
    client = pool(mode, workerCode, binary)
    await client.start()
    client.failNext()
    const recovered = await client.parse(memoryFiles[3], stats)
    if (recovered.title !== '合成测试3' || stats.fallback !== corruptFallback + 1)
      throw Error('异常回退失败')
    client.close()
  }
  if (mode === 'C' || mode === 'E') {
    client = pool(mode, workerCode, new Uint8Array([0]))
    await client.start()
    const recovered = await client.parse(memoryFiles[3], stats)
    if (recovered.title !== '合成测试3' || stats.fallback !== corruptFallback + 2)
      throw Error('加载回退失败')
    client.close()
  }
  return { cancelled: cancelled.length, corruptFallback, rows }
}
